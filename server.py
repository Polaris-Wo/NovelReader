# -*- coding: utf-8 -*-
"""小说精读器 · 本地服务

启动: python server.py [--port 8765] [--no-browser]
纯 Python 标准库，无第三方依赖。数据全部保存在 ./data 目录。
"""
import base64
import collections
import copy
import functools
import hashlib
import json
import os
import re
import shutil
import sqlite3
import sys
import threading
import time
import traceback
import unicodedata
import uuid
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import urllib.parse
from urllib.parse import urlparse

import ai
import dict_service
import importer
import online

APP_VERSION = "1.3.1"   # 与 package.json / installer.iss 保持一致
RELEASES_API = os.environ.get("NOVELREADER_RELEASES_API") or "https://api.github.com/repos/Polaris-Wo/NovelReader/releases/latest"
RELEASES_PAGE = "https://github.com/Polaris-Wo/NovelReader/releases"

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.environ.get("NOVELREADER_DATA") or os.path.join(ROOT, "data")
BOOKS_DIR = os.path.join(DATA_DIR, "books")
CHAPTERS_DIR = os.path.join(DATA_DIR, "chapters")
COVERS_DIR = os.path.join(DATA_DIR, "covers")
STATIC_DIR = os.path.join(ROOT, "static")
CONFIG_PATH = os.path.join(DATA_DIR, "config.json")
VOCAB_PATH = os.path.join(DATA_DIR, "vocab.json")
STATS_PATH = os.path.join(DATA_DIR, "stats.json")
NOTES_PATH = os.path.join(DATA_DIR, "notes.json")
PROGRESS_PATH = os.path.join(DATA_DIR, "progress.json")
BOOKMARKS_PATH = os.path.join(DATA_DIR, "bookmarks.json")
LIBRARY_INDEX_PATH = os.path.join(DATA_DIR, "library_index.json")
SEARCH_DB_PATH = os.path.join(DATA_DIR, "search_index.sqlite")
LIBRARY_INDEX_VERSION = 1
BOOK_STORAGE_VERSION = 2   # 2 = 书籍 meta 与分章文件分开存储
DICT_PATH = os.path.join(DATA_DIR, "dictionary.sqlite")
if not os.path.exists(DICT_PATH):
    DICT_PATH = os.path.join(ROOT, "data", "dictionary.sqlite")

DEFAULT_CONFIG = {"exam": "cet4", "beyond_policy": "allow", "services": [], "active_service": None}

# 常见服务商域名 -> 预设 key（用于把旧配置迁移成服务时识别服务商）
PROVIDER_BASES = [
    ("deepseek", "deepseek.com"),
    ("siliconflow", "siliconflow.cn"),
    ("qwen", "dashscope.aliyuncs.com"),
    ("moonshot", "moonshot.cn"),
    ("openai", "api.openai.com"),
    ("openrouter", "openrouter.ai"),
    ("ollama", "127.0.0.1:11434"),
]

PROVIDER_NAMES = {
    "deepseek": "深度求索 DeepSeek", "siliconflow": "硅基流动 SiliconFlow", "qwen": "阿里云百炼 · 通义千问",
    "moonshot": "月之暗面 Kimi", "openai": "OpenAI", "openrouter": "OpenRouter", "ollama": "Ollama 本地模型",
}

LOCK = threading.RLock()
BOOKS = collections.OrderedDict()  # book_id -> book dict（LRU 内存缓存，只缓存实际打开/用到的书）
try:
    MAX_BOOK_CACHE = max(1, int(os.environ.get("NOVELREADER_BOOK_CACHE") or 4))
except ValueError:
    MAX_BOOK_CACHE = 4
PROGRESS = None   # book_id -> {last_chapter, last_scroll, last_read_at}（轻量进度文件）
BOOKMARKS = None  # book_id -> [{id, chapter, para, title, snippet, created_at}]（书签文件）
LIBRARY_INDEX = None  # 书库摘要索引（按书籍文件 mtime/size 校验）
JOBS = {}         # book_id -> 最近一次任务状态
ACTIVE_JOB = {"book_id": None}
ONLINE_JOBS = {}  # book_id -> 公版书库章节下载进度
_SEARCH_META_CACHE = {}   # book_id -> ((mtime_ns, size), meta)  搜索用轻量元数据缓存
EXPLAIN_CACHE = {}
DICT = None
DICT_COUNT = 0
_CONFIG_CACHE = {"key": None, "raw": None}   # config.json 解析缓存（按 mtime_ns/size 失效）
_CONFIG_LOCK = threading.Lock()


def now():
    return time.time()


# ---------------- 配置（模型服务可配置多个） ----------------

def guess_provider(base_url: str) -> str:
    b = (base_url or "").lower()
    for key, token in PROVIDER_BASES:
        if token in b:
            return key
    return "custom"


def _normalize_service(s: dict) -> dict:
    raw_models = s.get("models")
    models = [str(x).strip() for x in raw_models if isinstance(x, str) and x.strip()][:200] if isinstance(raw_models, list) else []
    model = str(s.get("model") or "").strip()
    if model and model not in models:
        models.insert(0, model)
    if not model:
        model = models[0] if models else ai.DEFAULT_MODEL
        if model not in models:
            models.insert(0, model)
    return {
        "id": str(s.get("id") or ("s" + uuid.uuid4().hex[:10])),
        "name": str(s.get("name") or "模型服务")[:40],
        "provider": str(s.get("provider") or "custom")[:20],
        "base_url": str(s.get("base_url") or ai.DEFAULT_BASE).strip(),
        "api_key": str(s.get("api_key") or "").strip(),
        "model": model,
        "models": models,
        "temperature": s.get("temperature", 0.3),
        "timeout": s.get("timeout", 180),
        "created_at": s.get("created_at") or now(),
        "updated_at": s.get("updated_at") or now(),
    }


def _normalize_config(saved) -> dict:
    cfg = {"exam": "cet4", "beyond_policy": "allow", "services": [], "active_service": None}
    if not isinstance(saved, dict):
        return cfg
    if saved.get("exam") in dict_service.EXAMS:
        cfg["exam"] = saved["exam"]
    if saved.get("beyond_policy") in ("allow", "disallow"):
        cfg["beyond_policy"] = saved["beyond_policy"]
    if isinstance(saved.get("services"), list):
        for s in saved["services"]:
            if isinstance(s, dict) and s.get("id"):
                cfg["services"].append(_normalize_service(s))
        aid = saved.get("active_service")
        ids = [s["id"] for s in cfg["services"]]
        cfg["active_service"] = aid if aid in ids else (ids[0] if ids else None)
    elif isinstance(saved.get("api"), dict):
        # 旧版单接口配置 -> 迁移成一个模型服务（只保留填了 Key 的）
        api = saved["api"]
        key = str(api.get("api_key") or "").strip()
        if key:
            base = str(api.get("base_url") or ai.DEFAULT_BASE).strip()
            prov = guess_provider(base)
            svc = _normalize_service({
                "id": "s_migrated", "name": PROVIDER_NAMES.get(prov, "默认服务"), "provider": prov,
                "base_url": base, "api_key": key, "model": str(api.get("model") or ai.DEFAULT_MODEL).strip(),
                "temperature": api.get("temperature", 0.3), "timeout": api.get("timeout", 180),
            })
            cfg["services"].append(svc)
            cfg["active_service"] = svc["id"]
    return cfg


def load_config() -> dict:
    try:
        st = os.stat(CONFIG_PATH)
        key = (st.st_mtime_ns, st.st_size)
    except OSError:
        key = None
    with _CONFIG_LOCK:
        if key is not None and _CONFIG_CACHE["key"] == key:
            raw = _CONFIG_CACHE["raw"]
        else:
            try:
                with open(CONFIG_PATH, encoding="utf-8") as f:
                    raw = json.load(f)
            except (OSError, ValueError):
                raw = None
            _CONFIG_CACHE["key"] = key
            _CONFIG_CACHE["raw"] = raw
    # 每次都从原始 JSON 重新归一化（返回全新的 dict，调用方随便改）
    return _normalize_config(raw)


def save_config(cfg: dict):
    os.makedirs(DATA_DIR, exist_ok=True)
    out = {
        "exam": cfg.get("exam", "cet4"),
        "beyond_policy": cfg.get("beyond_policy", "allow"),
        "active_service": cfg.get("active_service"),
        "services": cfg.get("services", []),
    }
    tmp = CONFIG_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    os.replace(tmp, CONFIG_PATH)
    with _CONFIG_LOCK:
        _CONFIG_CACHE["key"] = None
        _CONFIG_CACHE["raw"] = None


def find_service(cfg: dict, sid):
    if not sid:
        return None
    for s in cfg.get("services", []):
        if s.get("id") == sid:
            return s
    return None


def resolve_service(cfg: dict, sid=None):
    """按指定 id → 默认服务 → 第一个服务 的顺序取一个模型服务。"""
    s = find_service(cfg, sid)
    if s is not None:
        return s
    s = find_service(cfg, cfg.get("active_service"))
    if s is not None:
        return s
    svcs = cfg.get("services") or []
    return svcs[0] if svcs else None


def public_service(s: dict) -> dict:
    key = (s.get("api_key") or "").strip()
    out = {k: s.get(k) for k in ("id", "name", "provider", "base_url", "model")}
    out["models"] = list(s.get("models") or [s.get("model")])
    out["has_key"] = bool(key)
    if key:
        out["key_hint"] = key[:3] + "…" + key[-4:] if len(key) > 8 else "已设置"
    out["endpoint"] = ai.normalize_url(s.get("base_url", ""))
    return out


def public_config(cfg: dict) -> dict:
    services = [public_service(s) for s in cfg.get("services", [])]
    active = next((s for s in services if s["id"] == cfg.get("active_service")), None)
    return {
        "services": services,
        "active_service": cfg.get("active_service"),
        "active": active,          # 默认服务的公开信息（没有则为 None / null）
        "exam": cfg["exam"],
        "beyond_policy": cfg.get("beyond_policy", "allow"),
    }


# ---------------- 书籍存取 ----------------

def _book_path(book_id: str) -> str:
    return os.path.join(BOOKS_DIR, book_id + ".json")


def _atomic_write_json(path: str, obj):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False)
    os.replace(tmp, path)


# ---------------- 书籍存储 v2：书籍 meta + 分章文件 ----------------

CHAPTER_CHUNK_SIZE = 32   # 分块存放章节正文，每块 32 章
CHUNK_CACHE = collections.OrderedDict()   # (book_id, chunk_idx) -> chapters list
MAX_CHUNK_CACHE = 32


def _chapter_dir(book_id: str) -> str:
    return os.path.join(CHAPTERS_DIR, book_id)


def _clear_chunk_cache(book_id: str = ""):
    if not book_id:
        CHUNK_CACHE.clear()
        return
    for key in [k for k in CHUNK_CACHE.keys() if k[0] == book_id]:
        CHUNK_CACHE.pop(key, None)


def _cache_chunk(book_id: str, chunk_idx: int, arr: list):
    key = (book_id, chunk_idx)
    CHUNK_CACHE[key] = arr
    CHUNK_CACHE.move_to_end(key)
    while len(CHUNK_CACHE) > MAX_CHUNK_CACHE:
        CHUNK_CACHE.popitem(last=False)


def _chunk_path(book_id: str, chunk_idx: int) -> str:
    return os.path.join(_chapter_dir(book_id), f"chunk-{int(chunk_idx):05d}.json")


def _chapter_body(idx: int, ch: dict) -> dict:
    return {
        "index": idx,
        "title": (ch.get("title") or f"第{idx + 1}章")[:80],
        "paragraphs": ch.get("paragraphs") or [],
        "en": ch.get("en"),
        "en_title": ch.get("en_title"),
    }


def _placeholder_chapter(idx: int, header: dict = None) -> dict:
    h = header if isinstance(header, dict) else {}
    return {"index": idx, "title": h.get("title") or f"第{idx + 1}章", "paragraphs": [],
            "en": None, "en_title": h.get("en_title")}


def _is_split_book(book: dict) -> bool:
    return book.get("storage") == BOOK_STORAGE_VERSION


def _read_chunk(book_id: str, chunk_idx: int):
    key = (book_id, chunk_idx)
    if key in CHUNK_CACHE:
        CHUNK_CACHE.move_to_end(key)
        return CHUNK_CACHE[key]
    try:
        with open(_chunk_path(book_id, chunk_idx), encoding="utf-8") as f:
            arr = json.load(f)
    except (OSError, ValueError):
        return None
    if not isinstance(arr, list):
        return None
    _cache_chunk(book_id, chunk_idx, arr)
    return arr


def _write_chunk(book_id: str, chunk_idx: int, arr: list):
    cdir = _chapter_dir(book_id)
    if not os.path.isdir(cdir):
        os.makedirs(cdir, exist_ok=True)
    _atomic_write_json(_chunk_path(book_id, chunk_idx), arr)
    _cache_chunk(book_id, chunk_idx, arr)


def _write_chunks(book_id: str, bodies: list):
    """把正文按块写入；全空块可跳过（读取时会按 header 补空章节）。"""
    for ci in range(0, len(bodies), CHAPTER_CHUNK_SIZE):
        part = bodies[ci:ci + CHAPTER_CHUNK_SIZE]
        if any((p.get("paragraphs") or p.get("en")) for p in part if isinstance(p, dict)):
            _write_chunk(book_id, ci // CHAPTER_CHUNK_SIZE, part)


def _read_chapter_file(book_id: str, idx: int):
    ci, off = divmod(idx, CHAPTER_CHUNK_SIZE)
    arr = _read_chunk(book_id, ci)
    if arr is None or off >= len(arr) or not isinstance(arr[off], dict):
        return None
    return arr[off]


def _load_chunk_for_write(book: dict, chunk_idx: int) -> list:
    arr = _read_chunk(book["id"], chunk_idx)
    if isinstance(arr, list):
        return list(arr)
    headers = book.get("chapters") or []
    start = chunk_idx * CHAPTER_CHUNK_SIZE
    end = min(start + CHAPTER_CHUNK_SIZE, len(headers))
    return [_placeholder_chapter(i, headers[i]) for i in range(start, end)]


def _put_chapter_in_chunk(arr: list, chunk_idx: int, idx: int, ch: dict, headers: list):
    off = idx - chunk_idx * CHAPTER_CHUNK_SIZE
    while len(arr) <= off:
        i = chunk_idx * CHAPTER_CHUNK_SIZE + len(arr)
        h = headers[i] if 0 <= i < len(headers) else None
        arr.append(_placeholder_chapter(i, h))
    arr[off] = _chapter_body(idx, ch)


def _write_chapter_body(book: dict, idx: int, ch: dict):
    ci = idx // CHAPTER_CHUNK_SIZE
    arr = _load_chunk_for_write(book, ci)
    _put_chapter_in_chunk(arr, ci, idx, ch, book.get("chapters") or [])
    _write_chunk(book["id"], ci, arr)


def _para_key(paras: list) -> str:
    if not paras:
        return ""
    return hashlib.sha1(_norm_para(paras[0]).encode("utf-8")).hexdigest()[:20]


CHAPTER_FP_VERSION = 1          # 章节内容指纹版本（老书追更时按需回填；算法变了就 +1，回填时会重算）
CHAPTER_FP_PARAS = 4            # 指纹头部取前几段
CHAPTER_FP_CHARS = 200          # 指纹头部累计字数上限
CHAPTER_FP_TAIL_PARAS = 2       # 指纹尾部取最后几段（头部不够区分时再兜底）
CHAPTER_FP_TAIL_CHARS = 100     # 指纹尾部累计字数上限


def _chapter_fp(paras: list) -> str:
    """章节内容指纹：头部前几段（约 200 字）+ 尾部最后几段（约 100 字）归一化后算哈希。

    - 只取首段前 80 字太容易撞车：网文常见以「傍晚」「第二天」这类短句作为首段，
      不同章节的指纹会相同，追更去重时就会把新章误判成已有章节而丢掉；
    - 加上尾部几段，避免「开头套话相同、正文不同」的两章再次撞车。
    指纹只用于追更去重，撞车会丢章（严重），漏判只会多出一章可手动删，所以宁可严格。
    """
    ps = [re.sub(r"\s+", "", p or "") for p in (paras or [])]
    ps = [p for p in ps if p]
    if not ps:
        return ""
    head, n = [], 0
    for s in ps[:CHAPTER_FP_PARAS]:
        take = s[: max(0, CHAPTER_FP_CHARS - n)]
        if not take:
            break
        head.append(take)
        n += len(take)
        if n >= CHAPTER_FP_CHARS:
            break
    tail = ""
    if len(ps) > CHAPTER_FP_PARAS:
        tail = "".join(ps[-CHAPTER_FP_TAIL_PARAS:])[-CHAPTER_FP_TAIL_CHARS:]
    return hashlib.sha1(("\x1f".join(head) + "\x1e" + tail).encode("utf-8")).hexdigest()[:20]


def _chapter_header(idx: int, ch: dict, lang: str = "zh") -> dict:
    ps = ch.get("paragraphs") or []
    return {
        "index": idx,
        "title": (ch.get("title") or f"第{idx + 1}章")[:80],
        "en_title": ch.get("en_title"),
        "status": chapter_status(ch, lang),
        "para_count": len(ps),
        "total_chars": sum(len(p or "") for p in ps),
        "first_key": _para_key(ps),
        "fp": _chapter_fp(ps),
    }


def _header_to_compact(h: dict) -> list:
    h = h if isinstance(h, dict) else {}
    return [
        h.get("title") or "",
        h.get("en_title") or "",
        h.get("status") or "none",
        int(h.get("para_count") or 0),
        int(h.get("total_chars") or 0),
        h.get("first_key") or "",
        h.get("fp") or "",
    ]


def _header_from_compact(row, idx: int = 0) -> dict:
    if isinstance(row, dict):
        row.setdefault("index", idx)
        return row
    row = row if isinstance(row, list) else []
    def g(i, default):
        return row[i] if i < len(row) and row[i] is not None else default
    return {
        "index": idx,
        "title": g(0, "") or "",
        "en_title": g(1, "") or None,
        "status": g(2, "none") or "none",
        "para_count": int(g(3, 0) or 0),
        "total_chars": int(g(4, 0) or 0),
        "first_key": g(5, "") or "",
        "fp": g(6, "") or "",
    }


def _book_meta_payload(book: dict) -> dict:
    if not _is_split_book(book):
        return book
    out = dict(book)
    out["chapters"] = [_header_to_compact(h) for h in (book.get("chapters") or [])]
    return out


def _write_book_meta(book: dict):
    _atomic_write_json(_book_path(book["id"]), _book_meta_payload(book))


def _entry_status(ch: dict, lang: str = "zh") -> str:
    if isinstance(ch, dict) and "status" in ch and "paragraphs" not in ch and "en" not in ch:
        return ch.get("status") or "none"
    return chapter_status(ch, lang)


def _entry_para_count(ch: dict) -> int:
    if isinstance(ch, dict) and "para_count" in ch and "paragraphs" not in ch:
        return int(ch.get("para_count") or 0)
    return len((ch or {}).get("paragraphs") or [])


def _entry_total_chars(ch: dict) -> int:
    if isinstance(ch, dict) and "total_chars" in ch and "paragraphs" not in ch:
        return int(ch.get("total_chars") or 0)
    return sum(len(p or "") for p in ((ch or {}).get("paragraphs") or []))


def _entry_first_key(ch: dict) -> str:
    if isinstance(ch, dict) and "first_key" in ch and "paragraphs" not in ch:
        return ch.get("first_key") or ""
    ps = (ch or {}).get("paragraphs") or []
    return _para_key(ps)


def _entry_fp(ch: dict) -> str:
    """章节 header 的内容指纹；旧 header 没有 fp 时返回空串（由 _ensure_chapter_fps 回填）。"""
    if isinstance(ch, dict) and "fp" in ch and "paragraphs" not in ch:
        return ch.get("fp") or ""
    return _chapter_fp((ch or {}).get("paragraphs") or [])


def _ensure_chapter_fps(book: dict) -> bool:
    """确保本书所有章节 header 都按当前版本算法带内容指纹 fp（直接读块文件，不污染块缓存）。

    - 老书（无 fp / 无 fp_version）→ 首次追更时回填一次；
    - fp_version 与 CHAPTER_FP_VERSION 不一致 → 全量重算（以后改指纹算法也能自动升级）。
    """
    if book.get("fp_version") == CHAPTER_FP_VERSION:
        return False
    headers = book.get("chapters") or []
    if not _is_split_book(book):
        for h in headers:
            if isinstance(h, dict):
                h["fp"] = _chapter_fp(h.get("paragraphs") or [])
        book["fp_version"] = CHAPTER_FP_VERSION
        return True
    bid = book["id"]
    n = len(headers)
    for ci in range(0, (n + CHAPTER_CHUNK_SIZE - 1) // CHAPTER_CHUNK_SIZE):
        try:
            with open(_chunk_path(bid, ci), encoding="utf-8") as f:
                arr = json.load(f)
        except (OSError, ValueError):
            arr = None
        for off in range(CHAPTER_CHUNK_SIZE):
            idx = ci * CHAPTER_CHUNK_SIZE + off
            if idx >= n:
                break
            h = headers[idx]
            if not isinstance(h, dict):
                continue
            body = arr[off] if isinstance(arr, list) and off < len(arr) and isinstance(arr[off], dict) else None
            h["fp"] = _chapter_fp((body or {}).get("paragraphs") or [])
    book["fp_version"] = CHAPTER_FP_VERSION
    return True


def get_chapter(book: dict, idx: int) -> dict:
    """读取章节正文；分章存储的书只读这一章的文件。"""
    chapters = book.get("chapters") or []
    if idx < 0 or idx >= len(chapters):
        raise KeyError("章节不存在")
    if not _is_split_book(book):
        return chapters[idx]
    ch = _read_chapter_file(book["id"], idx)
    if ch is not None:
        out = dict(ch)
        out["index"] = idx
        out["paragraphs"] = list(ch.get("paragraphs") or [])
        if isinstance(ch.get("en"), list):
            out["en"] = list(ch["en"])
        return out
    h = chapters[idx] if isinstance(chapters[idx], dict) else {}
    return _placeholder_chapter(idx, h)


def save_chapter(book: dict, idx: int, ch: dict):
    """写回一章（分章存储只写所属章节块和变化后的 header，不重写整本书）。"""
    with LOCK:
        if not _is_split_book(book):
            book.setdefault("chapters", [])[idx] = ch
            save_book(book)
            return
        headers = book.setdefault("chapters", [])
        _write_chapter_body(book, idx, ch)
        old = headers[idx] if 0 <= idx < len(headers) else {}
        new = _chapter_header(idx, ch, book_lang(book))
        headers[idx] = new
        if new != old:
            save_book(book)


def save_chapters(book: dict, pairs: list):
    """批量写回多章，只在 header 有变化时写一次书籍 meta 和摘要索引。"""
    if not pairs:
        return
    with LOCK:
        if not _is_split_book(book):
            for idx, ch in pairs:
                book.setdefault("chapters", [])[idx] = ch
            save_book(book)
            return
        headers = book.setdefault("chapters", [])
        changed = False
        by_chunk = {}
        for idx, ch in pairs:
            ci = idx // CHAPTER_CHUNK_SIZE
            if ci not in by_chunk:
                by_chunk[ci] = _load_chunk_for_write(book, ci)
            _put_chapter_in_chunk(by_chunk[ci], ci, idx, ch, headers)
            old = headers[idx] if 0 <= idx < len(headers) else {}
            new = _chapter_header(idx, ch, book_lang(book))
            headers[idx] = new
            if new != old:
                changed = True
        for ci, arr in by_chunk.items():
            _write_chunk(book["id"], ci, arr)
        if changed:
            save_book(book)


def _append_chapter(book: dict, ch: dict) -> int:
    chapters = book.setdefault("chapters", [])
    idx = len(chapters)
    if _is_split_book(book):
        body = _chapter_body(idx, {"title": ch.get("title"), "paragraphs": ch.get("paragraphs") or []})
        if body["paragraphs"]:
            _write_chapter_body(book, idx, body)
        chapters.append(_chapter_header(idx, body, book_lang(book)))
    else:
        chapters.append({"index": idx, "title": (ch.get("title") or f"第{idx + 1}章")[:80],
                         "paragraphs": ch.get("paragraphs") or [], "en": None, "en_title": None})
    return idx


def _read_all_bodies(book: dict) -> list:
    """按 header 顺序读出整本书的章节正文（直接读块文件，不经过块缓存）。"""
    bid = book["id"]
    headers = book.get("chapters") or []
    n = len(headers)
    out = []
    for ci in range(0, (n + CHAPTER_CHUNK_SIZE - 1) // CHAPTER_CHUNK_SIZE):
        try:
            with open(_chunk_path(bid, ci), encoding="utf-8") as f:
                arr = json.load(f)
        except (OSError, ValueError):
            arr = None
        for off in range(CHAPTER_CHUNK_SIZE):
            idx = ci * CHAPTER_CHUNK_SIZE + off
            if idx >= n:
                break
            body = arr[off] if isinstance(arr, list) and off < len(arr) and isinstance(arr[off], dict) else None
            h = headers[idx] if isinstance(headers[idx], dict) else {}
            out.append(body or {"index": idx, "title": h.get("title") or "", "paragraphs": [],
                                "en": None, "en_title": None})
    return out


def reimport_book_content(book: dict, incoming: list) -> dict:
    """用重新解析出的章节整本替换正文（同一本书、同一个 book_id，不删书）。

    - 正文逐段一致的旧章节，把英文翻译 / 英文标题带过来（译文与段落一一对应，内容变了就不能硬套）；
    - 阅读进度、读书笔记、生词本里的章节号按「内容指纹 → 标题」映射到新序号。
    调用方需持有 LOCK。
    """
    bid = book["id"]
    lang = book_lang(book)
    old_bodies = _read_all_bodies(book)
    old_headers = book.get("chapters") or []

    old_by_fp, old_by_title = {}, {}
    for i, ob in enumerate(old_bodies):
        paras = ob.get("paragraphs") or []
        fp = _chapter_fp(paras)
        if fp:
            old_by_fp.setdefault(fp, []).append(i)
        oh = old_headers[i] if i < len(old_headers) and isinstance(old_headers[i], dict) else {}
        tk = _title_key(ob.get("title") or oh.get("title") or "")
        if tk:
            old_by_title.setdefault(tk, []).append(i)

    used_old, old_to_new = set(), {}
    bodies, headers = [], []
    kept_translated = 0
    for i, c in enumerate(incoming):
        paras = c.get("paragraphs") or []
        title = (c.get("title") or f"第{i + 1}章")[:80]
        body = {"index": i, "title": title, "paragraphs": paras, "en": None, "en_title": None}
        old_i = None
        for cand in old_by_fp.get(_chapter_fp(paras), []):
            if cand not in used_old and (old_bodies[cand].get("paragraphs") or []) == paras:
                old_i = cand
                break
        if old_i is None:
            for cand in old_by_title.get(_title_key(title), []):
                if cand not in used_old:
                    old_i = cand
                    break
        if old_i is not None:
            used_old.add(old_i)
            old_to_new[old_i] = i
            ob = old_bodies[old_i]
            old_en = ob.get("en")
            if ((ob.get("paragraphs") or []) == paras and isinstance(old_en, list)
                    and len(old_en) == len(paras)):
                body["en"] = list(old_en)
                body["en_title"] = ob.get("en_title")
                if any(isinstance(x, str) and x.strip() for x in old_en):
                    kept_translated += 1
        bodies.append(body)
        headers.append(_chapter_header(i, body, lang))

    new_by_title = {}
    for i, h in enumerate(headers):
        tk = _title_key(h.get("title") or "")
        if tk:
            new_by_title.setdefault(tk, []).append(i)

    # 写章节块：先清掉旧块，避免残留多余的 chunk 文件（写盘成功前不动内存里的 book）
    _clear_chunk_cache(bid)
    cdir = _chapter_dir(bid)
    if os.path.isdir(cdir):
        shutil.rmtree(cdir)
    os.makedirs(cdir, exist_ok=True)
    _write_chunks(bid, bodies)

    book["chapters"] = headers
    book["storage"] = BOOK_STORAGE_VERSION
    book["fp_version"] = CHAPTER_FP_VERSION

    # 阅读进度映射
    prog = _load_progress()
    ent = prog.get(bid) if isinstance(prog.get(bid), dict) else {}
    try:
        old_prog = int(ent.get("last_chapter", book.get("last_chapter", 0)) or 0)
    except (TypeError, ValueError):
        old_prog = 0
    new_prog = old_to_new.get(old_prog)
    if new_prog is None:
        new_prog = min(max(old_prog, 0), max(0, len(bodies) - 1))
    book["last_chapter"] = new_prog
    if isinstance(prog.get(bid), dict):
        prog[bid]["last_chapter"] = new_prog
        _save_progress()

    # 读书笔记：章节序号重指
    notes = load_notes()
    notes_moved, notes_changed = 0, False
    for item in notes.get("items") or []:
        if not isinstance(item, dict) or item.get("book_id") != bid:
            continue
        try:
            och = int(item.get("chapter") or 0)
        except (TypeError, ValueError):
            och = 0
        nch = old_to_new.get(och)
        if nch is None:
            cands = new_by_title.get(_title_key(item.get("chapter_title") or "")) or []
            nch = cands[0] if cands else None
        if nch is None:
            continue
        changed = False
        if nch != och:
            item["chapter"] = nch
            notes_moved += 1
            changed = True
        if 0 <= nch < len(headers):
            new_title = headers[nch].get("title") or ""
            if new_title and item.get("chapter_title") != new_title:
                item["chapter_title"] = new_title
                changed = True
        if changed:
            item["updated_at"] = now()
            notes_changed = True
    if notes_changed:
        save_notes(notes)

    # 生词本：章节序号重指
    vocab = load_vocab()
    vocab_moved = 0
    for w in vocab:
        if not isinstance(w, dict) or w.get("book_id") != bid:
            continue
        try:
            och = int(w.get("chapter") or 0)
        except (TypeError, ValueError):
            continue
        nch = old_to_new.get(och)
        if nch is not None and nch != och:
            w["chapter"] = nch
            vocab_moved += 1
    if vocab_moved:
        save_vocab(vocab)

    # 书签：章节序号重指
    bms = _load_bookmarks().get(bid)
    bookmarks_moved, bm_changed = 0, False
    if isinstance(bms, list):
        for x in bms:
            if not isinstance(x, dict):
                continue
            try:
                och = int(x.get("chapter") or 0)
            except (TypeError, ValueError):
                continue
            nch = old_to_new.get(och)
            if nch is None:
                cands = new_by_title.get(_title_key(x.get("title") or "")) or []
                nch = cands[0] if cands else None
            if nch is None:
                continue
            if nch != och:
                x["chapter"] = nch
                bookmarks_moved += 1
                bm_changed = True
            if 0 <= nch < len(headers):
                new_title = headers[nch].get("title") or ""
                if new_title and x.get("title") != new_title:
                    x["title"] = new_title
                    bm_changed = True
                # 重新导入后段落数可能变了：把段落下标夹在有效范围内，并刷新摘要
                try:
                    px = max(0, int(x.get("para") or 0))
                except (TypeError, ValueError):
                    px = 0
                paras_new = bodies[nch].get("paragraphs") or []
                if paras_new and px >= len(paras_new):
                    px = len(paras_new) - 1
                    x["para"] = px
                    bm_changed = True
                if 0 <= px < len(paras_new):
                    sn = str(paras_new[px] or "")[:70]
                    if sn and x.get("snippet") != sn:
                        x["snippet"] = sn
                        bm_changed = True
        if bm_changed:
            _save_bookmarks()

    return {
        "chapter_count": len(bodies),
        "kept_translated": kept_translated,
        "notes_moved": notes_moved,
        "vocab_moved": vocab_moved,
        "bookmarks_moved": bookmarks_moved,
        "last_chapter": new_prog,
    }


def _parse_incoming_chapters(body: dict) -> list:
    """追更 / 重新导入共用：解析请求体里的 files / text 为 [{title, paragraphs}]。"""
    incoming = []
    files_in = body.get("files") or []
    if files_in:
        files = []
        for f in files_in[:500]:
            name = str(f.get("name") or "未命名")
            rel = str(f.get("path") or "") or None
            try:
                data = base64.b64decode(f.get("data_b64") or "")
            except Exception:
                raise ValueError(f"文件 {name} 读取失败")
            if len(data) > 120 * 1024 * 1024:
                raise ValueError(f"文件 {name} 太大了")
            files.append((name, rel, data))
        parsed = importer.parse_upload(files)
        incoming.extend([c for c in parsed.get("chapters", []) if c.get("paragraphs")])
    text = str(body.get("text") or "").replace("\r\n", "\n").replace("\r", "\n")
    if len(text.strip()) >= 10:
        incoming.extend([c for c in importer.split_text_into_chapters(text) if c.get("paragraphs")])
    return incoming


def _migrate_book_to_split(book: dict) -> dict:
    """旧版整本书 JSON 自动迁移为 meta + 章节块文件（先写全部章节块，最后原子替换 meta）。"""
    bid = book["id"]
    old_chapters = book.get("chapters") or []
    _clear_chunk_cache(bid)
    cdir = _chapter_dir(bid)
    if os.path.isdir(cdir):
        shutil.rmtree(cdir)
    os.makedirs(cdir, exist_ok=True)
    lang = book_lang(book)
    headers = []
    bodies = []
    for i, raw in enumerate(old_chapters):
        ch = dict(raw) if isinstance(raw, dict) else {}
        ch["index"] = i
        ch.setdefault("title", f"第{i + 1}章")
        ch.setdefault("paragraphs", [])
        ch.setdefault("en", None)
        ch.setdefault("en_title", None)
        bodies.append(_chapter_body(i, ch))
        headers.append(_chapter_header(i, ch, lang))
    _write_chunks(bid, bodies)
    meta = {k: v for k, v in book.items() if k != "chapters"}
    meta["storage"] = BOOK_STORAGE_VERSION
    meta["fp_version"] = CHAPTER_FP_VERSION
    meta["chapters"] = headers
    _write_book_meta(meta)
    try:
        _update_index_entry(meta)
    except Exception:  # noqa: BLE001
        traceback.print_exc()
    return meta


# ---------------- 全文搜索索引（SQLite LIKE 扫描，随章节块增量同步） ----------------

_SEARCH_LOCAL = threading.local()
_SEARCH_DB_LOCK = threading.Lock()
_FTS_BUILD_LOCK = threading.Lock()
_SYNC_LOCK = threading.RLock()   # 序列化索引同步/预热，避免多线程同时写 SQLite 撞锁
_FTS_WARMUP_STARTED = False
_FTS_WARMUP_DONE = threading.Event()   # 预热线程结束后置位（失败时也置位，之后请求线程可重试）


def _fts_state(conn) -> str:
    try:
        row = conn.execute("SELECT value FROM search_meta WHERE key='fts'").fetchone()
    except sqlite3.Error:
        return ""
    return str(row[0]) if row else ""


def _fts_ready(conn) -> bool:
    return _fts_state(conn) == "trigram"


def _build_fts(conn):
    """建立 FTS5 trigram 索引（首次 / 升级时从已有 paras 回填）；不支持时标记 none 降级 LIKE。
    调用方需持有 _FTS_BUILD_LOCK 并负责 commit。"""
    if _fts_state(conn) in ("trigram", "none"):
        return
    try:
        conn.execute("DROP TABLE IF EXISTS paras_fts")
        conn.execute("""CREATE VIRTUAL TABLE paras_fts USING fts5(
            zh, en, content='paras', content_rowid='rowid', tokenize='trigram')""")
        conn.execute("INSERT INTO paras_fts(rowid, zh, en) SELECT rowid, zh, en FROM paras")
        conn.execute("INSERT OR REPLACE INTO search_meta (key, value) VALUES ('fts', 'trigram')")
    except sqlite3.Error:
        try:
            conn.execute("DROP TABLE IF EXISTS paras_fts")
        except sqlite3.Error:
            pass
        conn.execute("INSERT OR REPLACE INTO search_meta (key, value) VALUES ('fts', 'none')")


def _ensure_fts_on_conn(conn, blocking: bool = False):
    """确保连接所在库的 FTS 索引状态已确定（首次 / 升级时建一次）。

    - 后台预热线程用 blocking=True（大书可能要十几到几十秒，但只在启动后台跑一次）；
    - 请求线程用 blocking=False：预热线程在忙就直接返回（本次走 LIKE，绝不在请求里干等）；
      没有预热线程时（直接导入模块调用的小脚本/测试）非阻塞抢锁自己建。
    """
    if _fts_state(conn) in ("trigram", "none"):
        return
    if blocking:
        _FTS_BUILD_LOCK.acquire()
    else:
        if _FTS_WARMUP_STARTED and not _FTS_WARMUP_DONE.is_set():
            return
        if not _FTS_BUILD_LOCK.acquire(blocking=False):
            return
    try:
        _build_fts(conn)
        conn.commit()
    except Exception:  # noqa: BLE001
        traceback.print_exc()
    finally:
        _FTS_BUILD_LOCK.release()


def _search_conn():
    conn = getattr(_SEARCH_LOCAL, "conn", None)
    if conn is not None:
        return conn
    os.makedirs(DATA_DIR, exist_ok=True)
    conn = sqlite3.connect(SEARCH_DB_PATH, timeout=15)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.execute("PRAGMA busy_timeout=15000")
    try:
        with _SEARCH_DB_LOCK:
            conn.execute("""CREATE TABLE IF NOT EXISTS paras (
                book_id TEXT NOT NULL, chapter INTEGER NOT NULL, para INTEGER NOT NULL,
                zh TEXT NOT NULL, en TEXT NOT NULL DEFAULT '',
                PRIMARY KEY (book_id, chapter, para))""")
            conn.execute("""CREATE TABLE IF NOT EXISTS chunk_state (
                book_id TEXT NOT NULL, chunk INTEGER NOT NULL,
                mtime_ns INTEGER NOT NULL, size INTEGER NOT NULL,
                PRIMARY KEY (book_id, chunk))""")
            conn.execute("""CREATE TABLE IF NOT EXISTS search_meta (
                key TEXT PRIMARY KEY, value TEXT NOT NULL)""")
            conn.commit()
    except Exception:
        try:
            conn.close()
        except Exception:
            pass
        raise
    _SEARCH_LOCAL.conn = conn
    _ensure_fts_on_conn(conn, blocking=False)
    return conn


def _book_meta_for_search(book_id: str) -> dict:
    """搜索用的轻量书籍元数据：只读 meta 文件（展开后的 header），不占用 BOOKS 缓存。

    之前搜索会把所有书 get_book 一遍，书多时会互相把正在读的书挤出 LRU 缓存。
    按 meta 文件 mtime/size 缓存在 _SEARCH_META_CACHE 里，避免每次搜索重读 250KB JSON。
    """
    path = _book_path(book_id)
    st = os.stat(path)
    key = (st.st_mtime_ns, st.st_size)
    ent = _SEARCH_META_CACHE.get(book_id)
    if ent is not None and ent[0] == key:
        return ent[1]
    with open(path, encoding="utf-8") as f:
        book = json.load(f)
    if not _is_split_book(book):
        return get_book(book_id)   # 旧格式书需要 get_book 触发迁移
    if isinstance(book.get("chapters"), list):
        book["chapters"] = [_header_from_compact(h, i) for i, h in enumerate(book["chapters"])]
    _SEARCH_META_CACHE[book_id] = (key, book)
    while len(_SEARCH_META_CACHE) > 32:
        _SEARCH_META_CACHE.pop(next(iter(_SEARCH_META_CACHE)))
    return book


def _fts_delete_where(conn, where: str, params):
    """删 paras 前先同步从 FTS 索引里移除对应行（external content 表需用 'delete' 命令带原值）。"""
    if not _fts_ready(conn):
        return
    try:
        rows = conn.execute(f"SELECT rowid, zh, en FROM paras WHERE {where}", params).fetchall()
        if rows:
            conn.executemany("INSERT INTO paras_fts(paras_fts, rowid, zh, en) VALUES('delete', ?, ?, ?)", rows)
    except sqlite3.Error:
        traceback.print_exc()


def _fts_insert_where(conn, where: str, params):
    if not _fts_ready(conn):
        return
    try:
        rows = conn.execute(f"SELECT rowid, zh, en FROM paras WHERE {where}", params).fetchall()
        if rows:
            conn.executemany("INSERT INTO paras_fts(rowid, zh, en) VALUES(?,?,?)", rows)
    except sqlite3.Error:
        traceback.print_exc()


def _sync_search_index(books: list, wait: bool = True) -> bool:
    """增量同步搜索索引：书籍块文件 mtime/size 没变就跳过，变了重建该块。

    wait=False（请求线程用）：若后台预热/另一个搜索正在同步（锁被占），最多等 0.5 秒就返回 False，
    绝不让搜索请求干等大书的首次建索引。
    """
    if wait:
        _SYNC_LOCK.acquire()
    elif not _SYNC_LOCK.acquire(timeout=0.5):
        return False
    try:
        _sync_search_index_locked(books)
        return True
    finally:
        _SYNC_LOCK.release()


def _sync_search_index_locked(books: list):
    conn = _search_conn()
    present = {b["id"] for b in books}
    old_ids = set()
    for table in ("paras", "chunk_state"):
        try:
            old_ids.update(r[0] for r in conn.execute(f"SELECT DISTINCT book_id FROM {table}").fetchall())
        except Exception:  # noqa: BLE001
            pass
    for bid in old_ids - present:
        _fts_delete_where(conn, "book_id=?", (bid,))
        conn.execute("DELETE FROM paras WHERE book_id=?", (bid,))
        conn.execute("DELETE FROM chunk_state WHERE book_id=?", (bid,))
    for book in books:
        bid = book["id"]
        cdir = _chapter_dir(bid)
        try:
            names = os.listdir(cdir) if os.path.isdir(cdir) else []
        except OSError:
            names = []
        chunk_files = {}
        for name in names:
            m = re.match(r"^chunk-(\d+)\.json$", name)
            if m:
                chunk_files[int(m.group(1))] = name
        known = {r[0]: (r[1], r[2]) for r in conn.execute(
            "SELECT chunk, mtime_ns, size FROM chunk_state WHERE book_id=?", (bid,)).fetchall()}
        for ci in list(known.keys()):
            if ci not in chunk_files:
                conn.execute("DELETE FROM chunk_state WHERE book_id=? AND chunk=?", (bid, ci))
                start = ci * CHAPTER_CHUNK_SIZE
                _fts_delete_where(conn, "book_id=? AND chapter>=? AND chapter<?",
                                  (bid, start, start + CHAPTER_CHUNK_SIZE))
                conn.execute("DELETE FROM paras WHERE book_id=? AND chapter>=? AND chapter<?",
                             (bid, start, start + CHAPTER_CHUNK_SIZE))
        for ci, name in chunk_files.items():
            path = os.path.join(cdir, name)
            try:
                st = os.stat(path)
            except OSError:
                continue
            if known.get(ci) == (st.st_mtime_ns, st.st_size):
                continue
            try:
                with open(path, encoding="utf-8") as f:
                    arr = json.load(f)
            except (OSError, ValueError):
                continue
            if not isinstance(arr, list):
                arr = []
            start = ci * CHAPTER_CHUNK_SIZE
            _fts_delete_where(conn, "book_id=? AND chapter>=? AND chapter<?",
                              (bid, start, start + CHAPTER_CHUNK_SIZE))
            conn.execute("DELETE FROM paras WHERE book_id=? AND chapter>=? AND chapter<?",
                         (bid, start, start + CHAPTER_CHUNK_SIZE))
            rows = []
            for off, ch in enumerate(arr):
                if not isinstance(ch, dict):
                    continue
                cidx = start + off
                paras = ch.get("paragraphs") or []
                en_list = ch.get("en") if isinstance(ch.get("en"), list) else []
                for pi, zh in enumerate(paras):
                    en = en_list[pi] if pi < len(en_list) and isinstance(en_list[pi], str) else ""
                    rows.append((bid, cidx, pi, zh or "", en or ""))
            if rows:
                conn.executemany(
                    "INSERT OR REPLACE INTO paras (book_id, chapter, para, zh, en) VALUES (?,?,?,?,?)", rows)
                _fts_insert_where(conn, "book_id=? AND chapter>=? AND chapter<?",
                                  (bid, start, start + CHAPTER_CHUNK_SIZE))
            conn.execute(
                "INSERT OR REPLACE INTO chunk_state (book_id, chunk, mtime_ns, size) VALUES (?,?,?,?)",
                (bid, ci, st.st_mtime_ns, st.st_size))
    conn.commit()


def _search_warmup():
    """启动时后台预热搜索索引：老库升级建一次 FTS、并把书库章节块增量同步进索引。

    大书首次可能要几秒~几十秒，放后台跑；预热期间搜索不会阻塞（已有索引直接用、没索引退逐章扫描）。
    预热结束（包括失败）后置 `_FTS_WARMUP_DONE`，之后请求线程仍可非阻塞重试建 FTS。
    """
    try:
        with _SYNC_LOCK:
            try:
                conn = _search_conn()
            except Exception:  # noqa: BLE001
                traceback.print_exc()
                return
            _ensure_fts_on_conn(conn, blocking=True)
            try:
                with LOCK:
                    books = []
                    for bid in list_book_ids():
                        try:
                            books.append(_book_meta_for_search(bid))
                        except Exception:  # noqa: BLE001
                            continue
                _sync_search_index_locked(books)
            except Exception:  # noqa: BLE001
                traceback.print_exc()
    finally:
        _FTS_WARMUP_DONE.set()


def _like_pattern(term: str) -> str:
    s = term.replace("!", "!!").replace("%", "!%").replace("_", "!_")
    return f"%{s}%"


CHAPTER_SEARCH_HITS = 12   # 每章最多保留多少条命中（与展示上限一致）


def _collect_hits(rows, terms: list, sql_matched: bool = False):
    """游标流式处理命中行：每章只保留前 CHAPTER_SEARCH_HITS 条用于展示，其余只计数。

    sql_matched=True（LIKE 路径）表示 SQL 的 WHERE 已经保证这些行命中，跳过大批量命中行的逐行
    lower() 重算（单字搜索可能命中十几万行）；zh_hit/en_hit 留给展示层只为真正显示的几行计算。
    """
    hits = {}
    matched = 0
    last_key = None
    kept = 0
    for bid, ci, pi, zh, en in rows:
        if sql_matched:
            matched += 1
        else:
            zh_l = (zh or "").lower()
            en_l = (en or "").lower()
            zh_hit = all(t in zh_l for t in terms)
            en_hit = bool(en) and all(t in en_l for t in terms)
            if not (zh_hit or en_hit):
                continue
            matched += 1
        key = (bid, ci)
        if key != last_key:
            last_key = key
            kept = 0
        if kept < CHAPTER_SEARCH_HITS:
            if sql_matched:
                hits.setdefault(key, []).append((pi, zh or "", en or "", None, None))
            else:
                hits.setdefault(key, []).append((pi, zh or "", en or "", zh_hit, en_hit))
            kept += 1
    return hits, matched


def _search_hits_like(conn, terms: list, book_id: str = None):
    pats = [_like_pattern(t) for t in terms]
    zh_cond = " AND ".join("zh LIKE ? ESCAPE '!'" for _ in terms)
    en_cond = " AND ".join("en LIKE ? ESCAPE '!'" for _ in terms)
    cond = f"({zh_cond}) OR ({en_cond})"
    params = pats + pats
    if book_id:
        sql = (f"SELECT book_id, chapter, para, zh, en FROM paras "
               f"WHERE book_id = ? AND ({cond}) ORDER BY chapter, para")
        params = [book_id] + params
    else:
        sql = (f"SELECT book_id, chapter, para, zh, en FROM paras "
               f"WHERE {cond} ORDER BY book_id, chapter, para")
    return _collect_hits(conn.execute(sql, params), terms, sql_matched=True)


def _search_hits_fts(conn, terms: list, long_terms: list, book_id: str = None):
    """用 FTS5 trigram 索引快速取出包含长词（≥ 3 字）的候选行，再由 Python 校验全部词。"""
    match = " AND ".join('"' + t.replace('"', '""') + '"' for t in long_terms)
    params = [match]
    cond = "paras_fts MATCH ?"
    if book_id:
        cond += " AND p.book_id = ?"
        params.append(book_id)
    sql = (f"SELECT p.book_id, p.chapter, p.para, p.zh, p.en FROM paras_fts f "
           f"JOIN paras p ON p.rowid = f.rowid WHERE {cond} "
           f"ORDER BY p.book_id, p.chapter, p.para")
    return _collect_hits(conn.execute(sql, params), terms, sql_matched=False)


def _search_hits_db(conn, terms: list, book_id: str = None):
    """返回 (hits_by_chapter, matched_rows)。有 ≥ 3 字的词且 FTS 索引可用时走 FTS5 trigram；
    全是短词（如单字「的」、两个汉字的词）或 FTS 不可用时降级 LIKE 扫描。"""
    long_terms = [t for t in terms if len(t) >= 3]
    if long_terms and _fts_ready(conn):
        try:
            return _search_hits_fts(conn, terms, long_terms, book_id)
        except sqlite3.Error:
            traceback.print_exc()
    return _search_hits_like(conn, terms, book_id)


def _search_hits_scan(books: list, terms: list) -> dict:
    hits = {}
    for book in books:
        bid = book["id"]
        for ci in range(len(book.get("chapters") or [])):
            ch = get_chapter(book, ci)
            paras = ch.get("paragraphs") or []
            en_list = ch.get("en") if isinstance(ch.get("en"), list) else []
            for pi, zh in enumerate(paras):
                en = en_list[pi] if pi < len(en_list) and isinstance(en_list[pi], str) else ""
                zh_l = (zh or "").lower()
                en_l = (en or "").lower()
                zh_hit = all(t in zh_l for t in terms)
                en_hit = bool(en) and all(t in en_l for t in terms)
                if zh_hit or en_hit:
                    hits.setdefault((bid, ci), []).append((pi, zh or "", en or "", zh_hit, en_hit))
    return hits


def _search_build_results(books: list, terms: list, limit: int, q_ascii: bool, hits: dict, matched: int = None):
    results = []
    title_total = 0
    shown_hits = 0

    def add(item):
        nonlocal title_total
        title_total += 1
        if len(results) < limit:
            results.append(item)

    for book in books:
        bid = book["id"]
        b_title = book.get("title", "")
        b_l = b_title.lower()
        if all(t in b_l for t in terms):
            add({"book_id": bid, "book_title": b_title, "chapter_index": -1, "chapter_title": "",
                 "para_index": -1, "field": "book", "snippet": b_title, "snippet_zh": ""})
        for ci, hdr in enumerate(book.get("chapters", [])):
            c_title = hdr.get("title", "")
            c_l = c_title.lower()
            if all(t in c_l for t in terms):
                add({"book_id": bid, "book_title": b_title, "chapter_index": ci, "chapter_title": c_title,
                     "para_index": -1, "field": "chapter", "snippet": c_title, "snippet_zh": ""})
            per_book = 0
            for pi, zh, en, zh_hit, en_hit in hits.get((bid, ci), []):
                shown_hits += 1
                if len(results) >= limit or per_book >= CHAPTER_SEARCH_HITS:
                    continue
                if zh_hit is None or en_hit is None:
                    zh_l = (zh or "").lower()
                    en_l = (en or "").lower()
                    zh_hit = all(t in zh_l for t in terms)
                    en_hit = bool(en) and all(t in en_l for t in terms)
                per_book += 1
                prefer_en = en_hit and (not zh_hit or q_ascii)
                if prefer_en:
                    results.append({"book_id": bid, "book_title": b_title, "chapter_index": ci,
                                    "chapter_title": c_title, "para_index": pi, "field": "en",
                                    "snippet": _make_snippet(en, terms), "snippet_zh": zh[:90]})
                else:
                    results.append({"book_id": bid, "book_title": b_title, "chapter_index": ci,
                                    "chapter_title": c_title, "para_index": pi, "field": "zh",
                                    "snippet": _make_snippet(zh, terms), "snippet_zh": ""})
    total = title_total + (matched if matched is not None else shown_hits)
    return total, results


def _load_library_index() -> dict:
    global LIBRARY_INDEX
    if LIBRARY_INDEX is None:
        data = None
        try:
            with open(LIBRARY_INDEX_PATH, encoding="utf-8") as f:
                data = json.load(f)
        except (OSError, ValueError):
            data = None
        if (not isinstance(data, dict) or data.get("version") != LIBRARY_INDEX_VERSION
                or not isinstance(data.get("books"), dict)):
            data = {"version": LIBRARY_INDEX_VERSION, "books": {}}
        LIBRARY_INDEX = data
    return LIBRARY_INDEX


def _save_library_index():
    if LIBRARY_INDEX is not None:
        try:
            _atomic_write_json(LIBRARY_INDEX_PATH, LIBRARY_INDEX)
        except Exception:  # noqa: BLE001
            traceback.print_exc()


def _summary_for_index(book: dict) -> dict:
    """摘要索引里只存静态摘要，任务运行态每次读取时再叠加。"""
    s = book_summary(book)
    s.pop("job_running", None)
    s.pop("online_job", None)
    return s


def _summary_with_live(book_id: str, summary: dict) -> dict:
    s = dict(summary)
    job = JOBS.get(book_id)
    ojob = ONLINE_JOBS.get(book_id)
    s["job_running"] = bool(job and job.get("status") == "running")
    s["online_job"] = ojob if (ojob and ojob.get("status") == "running") else None
    return s


def _book_title_fast(book_id: str) -> str:
    """取书名：优先用摘要索引，索引失效时再读书籍 meta，不加载章节。"""
    try:
        st = os.stat(_book_path(book_id))
        ent = _load_library_index()["books"].get(book_id)
        if (isinstance(ent, dict) and ent.get("mtime_ns") == st.st_mtime_ns
                and ent.get("size") == st.st_size and isinstance(ent.get("summary"), dict)):
            return str(ent["summary"].get("title") or "")
    except (OSError, KeyError):
        pass
    try:
        return str(get_book(book_id).get("title") or "")
    except Exception:  # noqa: BLE001
        return ""


def _update_index_entry(book: dict, write: bool = True):
    """用内存中的书更新摘要索引（书籍文件已存在）。"""
    try:
        bid = book.get("id")
        if not bid:
            return
        st = os.stat(_book_path(bid))
        idx = _load_library_index()
        idx["books"][bid] = {
            "mtime_ns": st.st_mtime_ns,
            "size": st.st_size,
            "summary": _summary_for_index(book),
        }
        if write:
            _save_library_index()
    except Exception:  # noqa: BLE001
        traceback.print_exc()


def save_book(book: dict):
    with LOCK:
        book["updated_at"] = now()
        _write_book_meta(book)
        _update_index_entry(book)


def _load_progress() -> dict:
    global PROGRESS
    if PROGRESS is None:
        data = None
        try:
            with open(PROGRESS_PATH, encoding="utf-8") as f:
                data = json.load(f)
        except (OSError, ValueError):
            data = None
        PROGRESS = data if isinstance(data, dict) else {}
    return PROGRESS


def _save_progress():
    if PROGRESS is not None:
        try:
            _atomic_write_json(PROGRESS_PATH, PROGRESS)
        except Exception:  # noqa: BLE001
            traceback.print_exc()


def _apply_progress(book: dict) -> dict:
    ent = _load_progress().get(book.get("id"))
    if isinstance(ent, dict):
        for k in ("last_chapter", "last_scroll", "last_read_at"):
            if k in ent:
                book[k] = ent[k]
    return book


def _load_bookmarks() -> dict:
    global BOOKMARKS
    if BOOKMARKS is None:
        data = None
        try:
            with open(BOOKMARKS_PATH, encoding="utf-8") as f:
                data = json.load(f)
        except (OSError, ValueError):
            data = None
        BOOKMARKS = data if isinstance(data, dict) else {}
    return BOOKMARKS


def _save_bookmarks():
    if BOOKMARKS is not None:
        try:
            _atomic_write_json(BOOKMARKS_PATH, BOOKMARKS)
        except Exception:  # noqa: BLE001
            traceback.print_exc()


def _book_bookmarks(book_id: str) -> list:
    lst = _load_bookmarks().get(book_id)
    return [dict(x) for x in lst if isinstance(x, dict)] if isinstance(lst, list) else []


def _evict_books(keep_id: str = ""):
    """BOOKS 是 LRU 缓存：超过上限时淘汰最久没用的书；正在翻译/下载的书不淘汰。"""
    if len(BOOKS) <= MAX_BOOK_CACHE:
        return
    protected = set()
    for bid, job in list(JOBS.items()):
        if job and job.get("status") == "running":
            protected.add(bid)
    for bid, job in list(ONLINE_JOBS.items()):
        if job and job.get("status") == "running":
            protected.add(bid)
    if ACTIVE_JOB.get("book_id"):
        protected.add(ACTIVE_JOB["book_id"])
    for bid in list(BOOKS.keys()):
        if len(BOOKS) <= MAX_BOOK_CACHE:
            break
        if bid == keep_id or bid in protected:
            continue
        BOOKS.pop(bid, None)
        _clear_chunk_cache(bid)


def get_book(book_id: str) -> dict:
    if not re.match(r"^b[0-9a-f]{6,}$", book_id or ""):
        raise KeyError("书籍不存在")
    if book_id in BOOKS:
        BOOKS.move_to_end(book_id)
        return BOOKS[book_id]
    path = _book_path(book_id)
    if not os.path.exists(path):
        raise KeyError("书籍不存在")
    with open(path, encoding="utf-8") as f:
        book = json.load(f)
    _apply_progress(book)
    if not _is_split_book(book):
        try:
            book = _migrate_book_to_split(book)
        except Exception:  # noqa: BLE001
            traceback.print_exc()
    elif isinstance(book.get("chapters"), list):
        book["chapters"] = [_header_from_compact(h, i) for i, h in enumerate(book["chapters"])]
    BOOKS[book_id] = book
    _evict_books(book_id)
    return book


COVER_EXTS = {"png": "image/png", "jpg": "image/jpeg", "webp": "image/webp", "gif": "image/gif"}


def cover_ext_of(data: bytes, mime: str = "") -> str:
    """按文件头识别封面图片格式，只接受 png / jpg / webp / gif。"""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "gif"
    m = (mime or "").lower()
    if "png" in m:
        return "png"
    if "jpeg" in m or "jpg" in m:
        return "jpg"
    if "webp" in m:
        return "webp"
    if "gif" in m:
        return "gif"
    raise ValueError("封面只支持 png / jpg / webp / gif 图片")


def cover_path(book_id: str, ext: str) -> str:
    return os.path.join(COVERS_DIR, f"{book_id}.{ext}")


def remove_cover_files(book_id: str):
    for ext in COVER_EXTS:
        try:
            os.remove(cover_path(book_id, ext))
        except FileNotFoundError:
            pass


def list_book_ids():
    if not os.path.isdir(BOOKS_DIR):
        return []
    ids = []
    for name in os.listdir(BOOKS_DIR):
        if name.startswith("b") and name.endswith(".json"):
            ids.append(name[:-5])
    return ids


def book_lang(book: dict) -> str:
    """zh = 中文书（可翻译）；en = 英文原版书（直接精读，不翻译）。"""
    return "en" if book.get("lang") == "en" else "zh"


def chapter_status(ch: dict, lang: str = "zh") -> str:
    if lang == "en":
        return "done" if (ch.get("paragraphs") or []) else "none"
    en = ch.get("en")
    ps = ch.get("paragraphs") or []
    if not isinstance(en, list) or len(en) != len(ps) or all(e is None for e in en):
        return "none"
    if all(isinstance(e, str) and e.strip() for e in en):
        return "done"
    return "partial"


def book_summary(book: dict) -> dict:
    chapters = book.get("chapters", [])
    lang = book_lang(book)
    done = partial = 0
    for ch in chapters:
        st = _entry_status(ch, lang)
        if st == "done":
            done += 1
        elif st == "partial":
            partial += 1
    job = JOBS.get(book["id"])
    job_running = bool(job and job.get("status") == "running")
    ojob = ONLINE_JOBS.get(book["id"])
    return {
        "id": book["id"],
        "title": book.get("title", ""),
        "author": book.get("author", ""),
        "lang": lang,
        "exam": book.get("exam", "cet4"),
        "beyond_policy": book.get("beyond_policy", ""),
        "chapter_count": len(chapters),
        "translated_count": done,
        "partial_count": partial,
        "last_chapter": book.get("last_chapter", 0),
        "last_scroll": book.get("last_scroll", 0.0),
        "last_read_at": book.get("last_read_at", 0),
        "created_at": book.get("created_at", 0),
        "updated_at": book.get("updated_at", 0),
        "source_type": book.get("source_type", ""),
        "glossary": book.get("glossary", ""),
        "service_id": book.get("service_id", ""),
        "has_cover": bool(book.get("cover_ext")),
        "cover_updated_at": book.get("cover_updated_at", 0),
        "job_running": job_running,
        "online_job": ojob if (ojob and ojob.get("status") == "running") else None,
        "total_chars": sum(_entry_total_chars(c) for c in chapters),
    }


def chapter_view(book: dict, idx: int) -> dict:
    chapters = book.get("chapters", [])
    if idx < 0 or idx >= len(chapters):
        raise KeyError("章节不存在")
    ch = get_chapter(book, idx)
    lang = book_lang(book)
    paras = ch.get("paragraphs", [])
    return {
        "index": idx,
        "title": ch.get("title", ""),
        "en_title": ch.get("en_title"),
        "paragraphs": paras,
        "en": ch.get("en") if isinstance(ch.get("en"), list) and len(ch.get("en") or []) == len(paras) else None,
        "status": chapter_status(ch, lang),
        "exam": book.get("exam", "cet4"),
        "lang": lang,
    }


# ---------------- 生词本 ----------------

def load_vocab() -> list:
    try:
        with open(VOCAB_PATH, encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, list) else []
    except (OSError, ValueError):
        return []


def save_vocab(words: list):
    os.makedirs(DATA_DIR, exist_ok=True)
    _atomic_write_json(VOCAB_PATH, words)


# ---------------- 读书笔记 ----------------

def load_notes() -> dict:
    try:
        with open(NOTES_PATH, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        data = {}
    if not isinstance(data, dict):
        data = {}
    if not isinstance(data.get("items"), list):
        data["items"] = []
    if not isinstance(data.get("books"), dict):
        data["books"] = {}
    return data


def save_notes(data: dict):
    os.makedirs(DATA_DIR, exist_ok=True)
    _atomic_write_json(NOTES_PATH, data)


# ---------------- 查词统计 ----------------

def today_str(ts=None) -> str:
    return time.strftime("%Y-%m-%d", time.localtime(ts if ts is not None else time.time()))


def load_stats() -> dict:
    try:
        with open(STATS_PATH, encoding="utf-8") as f:
            st = json.load(f)
        if not isinstance(st, dict):
            raise ValueError
    except (OSError, ValueError):
        st = {}
    st.setdefault("total_clicks", 0)
    st.setdefault("lookups", {})
    st.setdefault("daily", {})
    rd = st.setdefault("reading", {"total": 0, "daily": {}, "books": {}})
    if not isinstance(rd, dict):
        st["reading"] = {"total": 0, "daily": {}, "books": {}}
    else:
        rd.setdefault("total", 0)
        rd.setdefault("daily", {})
        rd.setdefault("books", {})
    return st


def save_stats(st: dict):
    os.makedirs(DATA_DIR, exist_ok=True)
    _atomic_write_json(STATS_PATH, st)


def stats_on_vocab_change(word: str, added: bool = False, saved=None):
    """生词本变化时同步到查词统计：新增记入当日新增数、标记 saved。调用方需持有 LOCK。"""
    st = load_stats()
    ent = st["lookups"].get(word)
    if ent is None:
        if saved is None:
            return
        ent = {"word": word, "display": word, "count": 0, "first": now(), "last": 0, "saved": False}
        st["lookups"][word] = ent
    if saved is not None:
        ent["saved"] = bool(saved)
    if added:
        day = today_str()
        d = st["daily"].setdefault(day, {"clicks": 0, "added": 0})
        d["added"] = int(d.get("added") or 0) + 1
    save_stats(st)


def _make_snippet(text: str, terms: list, width: int = 44) -> str:
    tl = text.lower()
    pos = -1
    for t in terms:
        p = tl.find(t)
        if p != -1 and (pos == -1 or p < pos):
            pos = p
    if pos == -1:
        pos = 0
    start = max(0, pos - width)
    end = min(len(text), pos + width + len(terms[0]) + 12 if terms else pos + width)
    s = text[start:end].replace("\n", " ").strip()
    return ("…" if start > 0 else "") + s + ("…" if end < len(text) else "")


def fetch_url_html(url: str, timeout: int = 25, max_bytes: int = 4 * 1024 * 1024):
    """抓取网页 HTML（自动识别 utf-8 / gbk 等编码），返回 (最终地址, html 文本)。"""
    req = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    })
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read(max_bytes)
        ctype = resp.headers.get("Content-Type", "") or ""
        final_url = resp.geturl()
    enc = None
    m = re.search(r"charset=([\w\-]+)", ctype, re.I)
    if m:
        enc = m.group(1)
    if not enc:
        m = re.search(rb"charset=[\"']?([\w\-]+)", raw[:4096], re.I)
        if m:
            enc = m.group(1).decode("ascii", "ignore")
    html_text = None
    if enc:
        try:
            html_text = raw.decode(enc, errors="replace")
        except LookupError:
            html_text = None
    if html_text is None:
        html_text = importer.decode_bytes(raw)
    return final_url, html_text


def _norm_title(s: str) -> str:
    return re.sub(r"\s+", "", s or "").lower()


_TITLE_NUM_RE = re.compile(r"^第\s*([0-9零〇一二两三四五六七八九十百千万]+)\s*[章回节卷集部篇]\s*(.*)$")
_TITLE_PUNCT_RE = re.compile(r"[\s:：,，.。!！?？~～\-—_·、'\"“”()（）\[\]【】]+")


def _title_key(s: str) -> str:
    """章节标题去重用的归一化 key：全半角统一、中文数字章号转阿拉伯数字、去空白与标点。

    例：「第一章 甲」「第１章　甲」「第一回：甲！」→ 同一个 key；
    「第3065章 上」与「第3065章 下」仍然是不同的 key（不会把上/下篇误判成重复）。
    """
    t = unicodedata.normalize("NFKC", s or "").strip().lower()
    m = _TITLE_NUM_RE.match(t)
    if m:
        num = importer.cn_to_int(m.group(1))
        rest = _TITLE_PUNCT_RE.sub("", m.group(2))
        if num:
            return f"#{num}:{rest}"
    return _TITLE_PUNCT_RE.sub("", t)


def _norm_para(s: str) -> str:
    return re.sub(r"\s+", "", s or "")[:80]


def _download_wikisource(book_id: str, subs: list):
    """后台逐章下载维基文库的章节内容，写入书籍。"""
    job = ONLINE_JOBS.get(book_id)
    try:
        for i, sub in enumerate(subs):
            try:
                paras = online.fetch_wikisource_chapter(sub["page"])
            except Exception as e:  # noqa: BLE001
                paras = []
                if job is not None:
                    job["last_error"] = str(e)
            with LOCK:
                try:
                    book = get_book(book_id)
                    if 0 <= i < len(book.get("chapters", [])):
                        ch = get_chapter(book, i)
                        ch["paragraphs"] = paras
                        ch["title"] = sub["title"]
                        save_chapter(book, i, ch)
                except Exception:  # noqa: BLE001
                    pass
                if job is not None:
                    job["done"] = i + 1
                    job["message"] = f"正在下载章节 {i + 1}/{len(subs)}"
            time.sleep(0.12)
        with LOCK:
            try:
                book = get_book(book_id)
                empty = sum(1 for c in book.get("chapters", []) if _entry_para_count(c) == 0)
            except Exception:  # noqa: BLE001
                empty = 0
        if job is not None:
            job["status"] = "done"
            job["message"] = f"已下载 {len(subs)} 章" + (f"（其中 {empty} 章没抓到正文）" if empty else "")
            job["finished"] = now()
    except Exception as e:  # noqa: BLE001
        traceback.print_exc()
        if job is not None:
            job["status"] = "error"
            job["error"] = f"下载失败：{e}"
            job["finished"] = now()


def create_book(title: str, source_type: str, chapters: list, author: str = "", lang: str = "zh") -> dict:
    """chapters: [{title, paragraphs}] -> 新建并保存一本书（调用方需持有 LOCK）。"""
    cfg = load_config()
    bid = "b" + uuid.uuid4().hex[:12]
    book_lang_ = "en" if lang == "en" else "zh"
    headers = []
    bodies = []
    os.makedirs(BOOKS_DIR, exist_ok=True)
    for i, c in enumerate(chapters):
        body = {
            "index": i, "title": (c.get("title") or f"第{i + 1}章")[:80],
            "paragraphs": c.get("paragraphs") or [], "en": None, "en_title": None,
        }
        bodies.append(body)
        headers.append(_chapter_header(i, body, book_lang_))
    _write_chunks(bid, bodies)
    book = {
        "id": bid, "title": (title or "未命名书籍").strip()[:80], "author": author or "",
        "lang": book_lang_,
        "source_type": source_type,
        "exam": cfg.get("exam", "cet4"), "beyond_policy": "", "glossary": "", "service_id": "",
        "created_at": now(), "updated_at": now(),
        "last_chapter": 0, "last_scroll": 0.0, "last_read_at": 0,
        "storage": BOOK_STORAGE_VERSION,
        "fp_version": CHAPTER_FP_VERSION,
        "chapters": headers,
    }
    BOOKS[bid] = book
    BOOKS.move_to_end(bid)
    _evict_books(bid)
    save_book(book)
    return book


# ---------------- 超纲词扫描 / 清理 ----------------
_TOKEN_RE = re.compile(r"[A-Za-z]+(?:['’\-][A-Za-z]+)*")


def _word_key(w: str) -> str:
    k = (w or "").lower().replace("’", "'")
    k = re.sub(r"'s$", "", k)
    k = re.sub(r"['\-]+$", "", k)
    return k


@functools.lru_cache(maxsize=64)
def _glossary_terms(glossary: str) -> tuple:
    """术语表拆成词序列（按 glossary 文本缓存：超纲词清理时每段都会调用）。"""
    terms = []
    for line in (glossary or "").splitlines():
        if "=" not in line:
            continue
        en = line.split("=", 1)[1].strip()
        if not en:
            continue
        toks = [_word_key(m.group(0)) for m in _TOKEN_RE.finditer(en)]
        toks = [t for t in toks if t]
        if toks:
            terms.append(tuple(toks))
    return tuple(terms)


def _at_sentence_start(text: str, pos: int) -> bool:
    """text[pos] 是否处于句首（前面是空白或一句话的结尾标点 + 可选引号/括号）。

    逐字符往回扫，避免旧写法 text[:pos].rstrip() 对每个词做一次前缀切片（O(n²)）。
    """
    j = pos - 1
    while j >= 0 and text[j].isspace():
        j -= 1
    if j < 0:
        return True
    while j >= 0 and text[j] in "\"”’')]":
        j -= 1
    return j >= 0 and text[j] in ".!?…"


def _analyze_en(text: str, glossary: str = ""):
    """分词 + 判断专有名词（与前端 renderEnTokens 相同规则） + 术语表命中索引。"""
    text = text or ""
    toks = []
    for m in _TOKEN_RE.finditer(text):
        at_start = _at_sentence_start(text, m.start())
        toks.append({"s": m.group(0), "start": m.start(), "end": m.end(), "at_start": at_start, "proper": False})
    for i, t in enumerate(toks):
        if not t["s"][:1].isupper():
            continue
        nx = toks[i + 1] if i + 1 < len(toks) else None
        follows_cap = False
        if nx is not None and nx["s"][:1].isupper():
            gap = text[t["end"]:nx["start"]]
            follows_cap = bool(re.match(r"^\s+$", gap))
        t["proper"] = (not t["at_start"]) or follows_cap
    keys = [_word_key(t["s"]) for t in toks]
    ignored = set()
    for term in _glossary_terms(glossary):
        n = len(term)
        for i in range(0, len(toks) - n + 1):
            if all(keys[i + j] == term[j] for j in range(n)):
                for j in range(n):
                    ignored.add(i + j)
    return toks, keys, ignored


def find_beyond_tokens(text: str, exam: str, glossary: str = "") -> list:
    """返回一段英文里被标记为超纲的词（已排除人名/专有名词与术语表词）。"""
    if not text or DICT is None:
        return []
    toks, keys, ignored = _analyze_en(text, glossary)
    cache = {}
    out = []
    for i, t in enumerate(toks):
        if t["proper"] or i in ignored:
            continue
        key = keys[i]
        if not key:
            continue
        if key not in cache:
            cache[key] = DICT.lookup(key, exam)
        if (cache[key] or {}).get("level") == "beyond":
            out.append({"key": key, "display": t["s"], "start": t["start"], "end": t["end"]})
    return out


def find_beyond_words(text: str, exam: str, glossary: str = "") -> list:
    seen, out = set(), []
    for t in find_beyond_tokens(text, exam, glossary):
        if t["key"] not in seen:
            seen.add(t["key"])
            out.append(t["key"])
    return out


def clean_chapter(api_cfg, exam, book, ch, job, ch_idx=None):
    """把本章译文里的超纲词交给 AI 对照中文重写。返回 (changed, before, after, failed)。"""
    ch_title = ch.get("title", "")
    paras = ch.get("paragraphs") or []
    en = ch.get("en")
    if not isinstance(en, list) or len(en) != len(paras):
        return 0, 0, 0, 0
    glossary = book.get("glossary", "") or ""
    book_title = book.get("title", "")
    todo = []
    for i, e in enumerate(en):
        if not isinstance(e, str) or not e.strip():
            continue
        words = find_beyond_words(e, exam, glossary)
        if words:
            todo.append({"id": i, "zh": paras[i] if i < len(paras) else "", "en": e, "beyond": words})
    before_total = sum(len(it["beyond"]) for it in todo)
    if not todo:
        return 0, 0, 0, 0
    job["cleanup_total"] = int(job.get("cleanup_total") or 0) + len(todo)
    job["message"] = f"正在清理超纲词：{ch_title}"
    batches, cur, size = [], [], 0
    for it in todo:
        ln = len(it["en"]) + len(it["zh"])
        if cur and (size + ln > 2600 or len(cur) >= 5):
            batches.append(cur)
            cur, size = [], 0
        cur.append(it)
        size += ln
    if cur:
        batches.append(cur)
    changed = failed = 0
    for batch in batches:
        if job.get("cancel"):
            break
        got = {}
        for attempt in range(2):
            if job.get("cancel"):
                break
            try:
                msgs = ai.rewrite_messages(exam, book_title, ch_title, glossary, batch)
                raw = ai.chat(api_cfg, msgs, max_tokens=4096)
                _, got = ai.parse_translation_response(raw, [it["id"] for it in batch])
                break
            except Exception as e:  # noqa: BLE001
                job["last_error"] = str(e) or e.__class__.__name__
                if attempt == 0:
                    time.sleep(0.8)
        for it in batch:
            job["cleanup_done"] = int(job.get("cleanup_done") or 0) + 1
            if job.get("cancel"):
                continue
            new_en = got.get(it["id"])
            if not isinstance(new_en, str) or not new_en.strip():
                failed += 1
                continue
            new_en = new_en.strip()
            old_len = max(1, len(it["en"]))
            if len(new_en) < old_len * 0.45 or len(new_en) > old_len * 1.8:
                failed += 1
                continue
            new_words = find_beyond_words(new_en, exam, glossary)
            if len(new_words) < len(it["beyond"]):
                with LOCK:
                    ch["en"][it["id"]] = new_en
                    if ch_idx is None:
                        save_book(book)
                    else:
                        save_chapter(book, ch_idx, ch)
                changed += 1
            else:
                failed += 1
    after_total = 0
    for e in ch.get("en") or []:
        if isinstance(e, str) and e.strip():
            after_total += len(find_beyond_words(e, exam, glossary))
    return changed, before_total, after_total, failed


# ---------------- 翻译任务 ----------------


def make_batches(ids: list, paras: list, max_chars: int = 1400, max_items: int = 12) -> list:
    batches, cur, size = [], [], 0
    for i in ids:
        ln = len(paras[i])
        if cur and (size + ln > max_chars or len(cur) >= max_items):
            batches.append(cur)
            cur, size = [], 0
        cur.append(i)
        size += ln
    if cur:
        batches.append(cur)
    return batches


def translate_items(api_cfg, exam, book_title, ch_title, glossary, prev_tail, items, want_title, job):
    """把一批段落交给 AI 翻译。失败的段落自动重试、拆小再试。返回 (results, title_en, errors)。"""
    queue = collections.deque([list(items)])
    results, errors = {}, []
    title_en = None
    while queue and not job.get("cancel"):
        batch = queue.popleft()
        remaining = [it for it in batch if it["id"] not in results]
        last_err = None
        for attempt in range(3):
            if job.get("cancel") or not remaining:
                break
            try:
                msgs = ai.translation_messages(exam, book_title, ch_title, glossary, prev_tail,
                                               remaining, bool(want_title and not title_en))
                raw = ai.chat(api_cfg, msgs, max_tokens=4096)
                t_en, got = ai.parse_translation_response(raw, [it["id"] for it in remaining])
                if t_en and not title_en:
                    title_en = t_en
                results.update(got)
                remaining = [it for it in remaining if it["id"] not in results]
                last_err = None
                if not remaining:
                    break
            except Exception as e:  # noqa: BLE001
                last_err = str(e) or e.__class__.__name__
                job["last_error"] = last_err
                if job.get("cancel"):
                    break
                time.sleep(0.8 + attempt * 0.9)
        if remaining:
            if len(remaining) > 1 and not job.get("cancel"):
                mid = len(remaining) // 2
                queue.appendleft(remaining[mid:])
                queue.appendleft(remaining[:mid])
                job["total_batches"] = job.get("total_batches", 0) + 1
            else:
                for it in remaining:
                    errors.append({"id": it["id"], "error": last_err or "AI 没有返回这一段"})
        job["done_batches"] = job.get("done_batches", 0) + 1
        if job.get("chapter_progress") is not None:
            job["chapter_progress"]["done_batches"] = job["done_batches"]
    return results, title_en, errors


def run_job(book_id: str, chapter_idxs: list, force: bool, cleanup_only: bool = False):
    job = JOBS[book_id]
    try:
        cfg = load_config()
        svc = resolve_service(cfg, job.get("service_id"))
        if not svc or not (svc.get("api_key") or "").strip():
            raise ai.AIError("还没有配置模型服务，请先到「设置 → 模型服务」里添加。")
        api_cfg = dict(svc)
        job["service_name"] = svc.get("name", "")
        job["service_model"] = svc.get("model", "")
        with LOCK:
            book = get_book(book_id)
            exam = book.get("exam") or cfg.get("exam") or "cet4"
            book_title = book.get("title", "")
            glossary = book.get("glossary", "") or ""
            policy = book.get("beyond_policy") or cfg.get("beyond_policy") or "allow"
            if cleanup_only:
                plan = []
                job["total_batches"] = 0
                job["total_chapters"] = 0
                job["phase"] = "cleanup"
                job["message"] = "准备清理超纲词…"
            else:
                loaded = {}
                touched = []
                for idx in chapter_idxs:
                    ch = get_chapter(book, idx)
                    loaded[idx] = ch
                    changed = False
                    paras = ch.get("paragraphs") or []
                    if force or not isinstance(ch.get("en"), list) or len(ch.get("en") or []) != len(paras):
                        ch["en"] = [None] * len(paras)
                        changed = True
                    if force and ch.get("en_title") is not None:
                        ch["en_title"] = None
                        changed = True
                    if changed:
                        touched.append((idx, ch))
                plan = []
                for idx in chapter_idxs:
                    ch = loaded[idx]
                    need = [i for i, e in enumerate(ch.get("en") or []) if not (isinstance(e, str) and e.strip())]
                    if need:
                        plan.append((idx, make_batches(need, ch.get("paragraphs") or [])))
                job["total_batches"] = sum(len(b) for _, b in plan)
                job["total_chapters"] = len(plan)
                if touched:
                    save_chapters(book, touched)

        if not plan and not cleanup_only:
            job["status"] = "done"
            job["message"] = "所有章节都已经翻译好了"
            return

        for idx, batches in plan:
            if job.get("cancel"):
                break
            with LOCK:
                ch = get_chapter(book, idx)
                zh = list(ch.get("paragraphs") or [])
                ch_title = ch.get("title", "")
                want_title = not ch.get("en_title")
                if not isinstance(ch.get("en"), list) or len(ch["en"]) != len(zh):
                    ch["en"] = [None] * len(zh)
            job["current_chapter"] = idx
            job["chapter_progress"] = {"index": idx, "done_batches": 0, "total_batches": len(batches)}
            job["message"] = f"正在翻译：{ch_title}"

            prev_tail = None
            for b in batches:
                if job.get("cancel"):
                    break
                items = [{"id": i, "zh": zh[i]} for i in b]
                res, t_en, errs = translate_items(api_cfg, exam, book_title, ch_title, glossary,
                                                  prev_tail, items, want_title, job)
                with LOCK:
                    for i, en in res.items():
                        if 0 <= i < len(zh):
                            ch["en"][i] = en
                    if t_en and not ch.get("en_title"):
                        ch["en_title"] = t_en
                    job["failed"] = job.get("failed", 0) + len(errs)
                    if errs and not job.get("last_error"):
                        job["last_error"] = errs[0]["error"]
                    for i in reversed(b):
                        if res.get(i):
                            prev_tail = res[i][-500:]
                            break
                    save_chapter(book, idx, ch)
            with LOCK:
                st = chapter_status(ch, book_lang(book))
                if st == "done":
                    job["completed_chapters"] = job.get("completed_chapters", 0) + 1
                job["chapter_progress"] = None

        # 超纲词清理：清理模式总是执行；普通翻译在「不允许超纲词」时对刚翻译的章节自动执行
        cleanup_idxs = []
        if not job.get("cancel"):
            if cleanup_only:
                cleanup_idxs = list(chapter_idxs)
            elif policy == "disallow":
                cleanup_idxs = [idx for idx, _ in plan]
        if cleanup_idxs:
            job["phase"] = "cleanup"
            for idx in cleanup_idxs:
                if job.get("cancel"):
                    break
                if book_lang(book) == "en":
                    continue
                with LOCK:
                    ch = get_chapter(book, idx)
                    ch_title = ch.get("title", "")
                job["current_chapter"] = idx
                job["message"] = f"正在清理超纲词：{ch_title}"
                changed, before, after, failed_c = clean_chapter(api_cfg, exam, book, ch, job, ch_idx=idx)
                job["cleaned_paragraphs"] = int(job.get("cleaned_paragraphs") or 0) + changed
                job["cleaned_before"] = int(job.get("cleaned_before") or 0) + before
                job["cleaned_after"] = int(job.get("cleaned_after") or 0) + after
                job["cleanup_failed"] = int(job.get("cleanup_failed") or 0) + failed_c
            job["phase"] = "done"

        if job.get("cancel"):
            job["status"] = "cancelled"
            job["message"] = "已取消，已处理的改动已保存，可随时继续"
        else:
            job["status"] = "done"
            failed = job.get("failed", 0)
            cleaned = int(job.get("cleaned_paragraphs") or 0)
            cbefore = int(job.get("cleaned_before") or 0)
            cafter = int(job.get("cleaned_after") or 0)
            if cleanup_only:
                msg = f"超纲词清理完成：改写 {cleaned} 段"
                if cbefore:
                    msg += f"（超纲词 {cbefore} → {cafter} 个）"
                if job.get("cleanup_failed"):
                    msg += f"，{job['cleanup_failed']} 段未采用改写"
                if job.get("last_error"):
                    msg += f"。原因：{job['last_error']}"
                job["message"] = msg
            else:
                msg = f"翻译完成：共 {job.get('completed_chapters', 0)} 章"
                if failed:
                    msg += f"，有 {failed} 段失败（可再次点击翻译重试）"
                    if job.get("last_error"):
                        msg += f"。原因：{job['last_error']}"
                if cleanup_idxs:
                    msg += f"；超纲词清理改写 {cleaned} 段" + (f"（{cbefore} → {cafter} 个）" if cbefore else "")
                job["message"] = msg
    except ai.AIError as e:
        job["status"] = "error"
        job["error"] = str(e)
        job["message"] = str(e)
    except Exception as e:  # noqa: BLE001
        traceback.print_exc()
        job["status"] = "error"
        job["error"] = f"内部错误：{e}"
        job["message"] = job["error"]
    finally:
        job["finished"] = now()
        job["chapter_progress"] = None
        if ACTIVE_JOB.get("book_id") == book_id:
            ACTIVE_JOB["book_id"] = None


def start_job(book_id: str, chapter_idxs: list, force: bool, service_id=None, cleanup_only: bool = False) -> dict:
    with LOCK:
        if ACTIVE_JOB.get("book_id"):
            other = ACTIVE_JOB["book_id"]
            j = JOBS.get(other)
            if j and j.get("status") == "running":
                raise RuntimeError("已有一个翻译任务在进行中，请等它结束或先取消")
        book = get_book(book_id)
        n = len(book.get("chapters", []))
        idxs = sorted({int(i) for i in chapter_idxs if 0 <= int(i) < n})
        if not idxs:
            raise RuntimeError("没有需要处理的章节")
        job = {
            "book_id": book_id, "status": "running", "total_batches": 0, "done_batches": 0,
            "total_chapters": 0, "completed_chapters": 0, "current_chapter": None,
            "chapter_progress": None, "message": "准备中…", "error": "", "last_error": "",
            "failed": 0, "cancel": False, "started": now(), "finished": None,
            "chapter_idxs": idxs, "service_id": service_id, "service_name": "", "service_model": "",
            "phase": "cleanup" if cleanup_only else "translate", "cleanup_only": bool(cleanup_only),
            "cleanup_total": 0, "cleanup_done": 0, "cleaned_paragraphs": 0,
            "cleaned_before": 0, "cleaned_after": 0, "cleanup_failed": 0,
        }
        JOBS[book_id] = job
        ACTIVE_JOB["book_id"] = book_id
    t = threading.Thread(target=run_job, args=(book_id, idxs, force, cleanup_only), daemon=True)
    t.start()
    return job


# ---------------- HTTP ----------------

class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "NovelReader/1.0"

    def log_message(self, fmt, *args):  # 安静一点，只打印错误
        pass

    # ---- helpers ----
    def _send(self, code: int, body: bytes, ctype: str, extra=None):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if extra:
            for k, v in extra.items():
                self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def json_out(self, obj, code: int = 200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self._send(code, body, "application/json; charset=utf-8")

    def error(self, msg: str, code: int = 400):
        self.json_out({"error": msg}, code)

    def read_json(self) -> dict:
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0:
            return {}
        if length > 300 * 1024 * 1024:
            raise ValueError("文件太大了")
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except ValueError:
            raise ValueError("请求格式错误")
        return data if isinstance(data, dict) else {}

    # ---- routing ----
    def do_GET(self):
        try:
            path = urlparse(self.path).path
            if path.startswith("/api/"):
                self.handle_api_get(path)
            else:
                self.serve_static(path)
        except BrokenPipeError:
            pass
        except KeyError as e:
            self.error(str(e).strip("'"), 404)
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            try:
                self.error(f"服务器内部错误：{e}", 500)
            except Exception:
                pass

    def do_POST(self):
        try:
            path = urlparse(self.path).path
            if path.startswith("/api/"):
                self.handle_api_post(path)
            else:
                self.error("Not found", 404)
        except BrokenPipeError:
            pass
        except KeyError as e:
            self.error(str(e).strip("'"), 404)
        except ValueError as e:
            self.error(str(e), 400)
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            try:
                self.error(f"服务器内部错误：{e}", 500)
            except Exception:
                pass

    def serve_static(self, path: str):
        if path in ("/", ""):
            path = "/index.html"
        rel = path.lstrip("/")
        full = os.path.normpath(os.path.join(STATIC_DIR, rel))
        if not full.startswith(STATIC_DIR + os.sep) and full != STATIC_DIR:
            return self.error("Forbidden", 403)
        if not os.path.isfile(full):
            # SPA 回退
            full = os.path.join(STATIC_DIR, "index.html")
        ext = os.path.splitext(full)[1].lower()
        ctype = {
            ".html": "text/html; charset=utf-8",
            ".js": "application/javascript; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".json": "application/json; charset=utf-8",
            ".svg": "image/svg+xml",
            ".png": "image/png",
            ".ico": "image/x-icon",
        }.get(ext, "application/octet-stream")
        with open(full, "rb") as f:
            body = f.read()
        self._send(200, body, ctype)

    # ---- GET API ----
    def handle_api_get(self, path: str):
        m = re.match(r"^/api/book/(b[0-9a-f]+)/chapter/(\d+)$", path)
        if m:
            with LOCK:
                book = get_book(m.group(1))
                view = chapter_view(book, int(m.group(2)))
            return self.json_out(view)

        m = re.match(r"^/api/book/(b[0-9a-f]+)/job$", path)
        if m:
            job = JOBS.get(m.group(1))
            return self.json_out({"job": job})

        m = re.match(r"^/api/book/(b[0-9a-f]+)/cover$", path)
        if m:
            with LOCK:
                book = get_book(m.group(1))
                ext = book.get("cover_ext") or ""
            if ext not in COVER_EXTS:
                return self.error("这本书还没有封面", 404)
            fp = cover_path(m.group(1), ext)
            if not os.path.isfile(fp):
                return self.error("封面图片不存在", 404)
            with open(fp, "rb") as f:
                data = f.read()
            return self._send(200, data, COVER_EXTS[ext])

        m = re.match(r"^/api/book/(b[0-9a-f]+)$", path)
        if m:
            with LOCK:
                book = get_book(m.group(1))
                summary = book_summary(book)
                lang_ = book_lang(book)
                chapters = [{
                    "index": i,
                    "title": ch.get("title", ""),
                    "en_title": ch.get("en_title"),
                    "status": _entry_status(ch, lang_),
                    "para_count": _entry_para_count(ch),
                } for i, ch in enumerate(book.get("chapters", []))]
                bookmarks = _book_bookmarks(m.group(1))
            return self.json_out({"book": summary, "chapters": chapters, "bookmarks": bookmarks,
                                  "online_job": ONLINE_JOBS.get(m.group(1))})

        m = re.match(r"^/api/book/(b[0-9a-f]+)/failed$", path)
        if m:
            # 失败段落汇总：哪些章有未翻成的段落（en 为 null）各多少段
            with LOCK:
                book = get_book(m.group(1))
                lang_ = book_lang(book)
                out = []
                total_failed = 0
                for i, h in enumerate(book.get("chapters") or []):
                    if _entry_status(h, lang_) != "partial":
                        continue
                    ch = get_chapter(book, i)
                    paras = ch.get("paragraphs") or []
                    en = ch.get("en") if isinstance(ch.get("en"), list) else []
                    missing = 0
                    for pi in range(len(paras)):
                        e = en[pi] if pi < len(en) else None
                        if not (isinstance(e, str) and e.strip()):
                            missing += 1
                    if missing:
                        out.append({"index": i, "title": h.get("title") or f"第{i + 1}章",
                                    "failed": missing, "total": len(paras)})
                        total_failed += missing
            return self.json_out({"count": len(out), "failed_paragraphs": total_failed, "chapters": out})

        m = re.match(r"^/api/online/job/(b[0-9a-f]+)$", path)
        if m:
            return self.json_out({"job": ONLINE_JOBS.get(m.group(1))})

        if path == "/api/job_status":
            # 翻译轮询专用轻量接口：只返回当前任务状态，不读书库摘要/配置/生词本
            with LOCK:
                job = None
                if ACTIVE_JOB.get("book_id"):
                    job = JOBS.get(ACTIVE_JOB["book_id"])
            return self.json_out({"active_job": job})

        if path == "/api/state":
            cfg = load_config()
            with LOCK:
                books = []
                idx = _load_library_index()
                idx_books = idx["books"]
                ids = list_book_ids()
                present = set(ids)
                changed = False
                for old_id in list(idx_books.keys()):
                    if old_id not in present:
                        idx_books.pop(old_id, None)
                        changed = True
                for bid in ids:
                    try:
                        st = os.stat(_book_path(bid))
                        ent = idx_books.get(bid)
                        if (isinstance(ent, dict) and ent.get("mtime_ns") == st.st_mtime_ns
                                and ent.get("size") == st.st_size
                                and isinstance(ent.get("summary"), dict)):
                            summary = dict(ent["summary"])
                        else:
                            summary = _summary_for_index(get_book(bid))
                            try:
                                st = os.stat(_book_path(bid))
                            except OSError:
                                pass
                            idx_books[bid] = {
                                "mtime_ns": st.st_mtime_ns,
                                "size": st.st_size,
                                "summary": dict(summary),
                            }
                            changed = True
                        books.append(_summary_with_live(bid, summary))
                    except Exception:
                        if bid in idx_books:
                            idx_books.pop(bid, None)
                            changed = True
                        continue
                if changed:
                    _save_library_index()
                books.sort(key=lambda b: b.get("last_read_at") or b.get("created_at") or 0, reverse=True)
                job = None
                if ACTIVE_JOB.get("book_id"):
                    job = JOBS.get(ACTIVE_JOB["book_id"])
                vocab = load_vocab()
            return self.json_out({
                "config": public_config(cfg),
                "exams": dict_service.public_exams(),
                "books": books,
                "vocab_count": len(vocab),
                "active_job": job,
                "dict_count": DICT_COUNT if DICT else 0,
                "data_dir": DATA_DIR,
                "app_version": APP_VERSION,
            })

        if path == "/api/check_update":
            cur = APP_VERSION

            def _ver_tuple(v):
                return tuple(int(x) for x in re.findall(r"\d+", str(v or ""))[:4]) or (0,)

            def _from_api():
                req = urllib.request.Request(RELEASES_API, headers={"User-Agent": "NovelReader/" + cur, "Accept": "application/vnd.github+json"})
                with urllib.request.urlopen(req, timeout=10) as resp:
                    data = json.loads(resp.read().decode("utf-8", "replace"))
                tag = str(data.get("tag_name") or "").strip()
                latest = tag.lstrip("vV")
                if not latest:
                    raise ValueError("发布信息里没有版本号")
                asset = None
                for a in data.get("assets") or []:
                    if not isinstance(a, dict) or not a.get("name"):
                        continue
                    cand = {"name": str(a.get("name")), "url": str(a.get("browser_download_url") or ""), "size": int(a.get("size") or 0)}
                    if asset is None or (cand["name"].startswith("NovelReader-Setup") and not asset["name"].startswith("NovelReader-Setup")):
                        asset = cand
                return {"latest": latest, "tag": tag or ("v" + latest), "name": data.get("name") or tag,
                        "html_url": data.get("html_url") or (RELEASES_PAGE + "/tag/" + urllib.parse.quote(tag)),
                        "notes": str(data.get("body") or "")[:4000], "published_at": data.get("published_at") or "", "asset": asset}

            def _from_atom():
                # 备用方案二：GitHub API 匿名限流（403）时改用 releases.atom 订阅源，
                # 按发布时间倒序，取第一条即最新版本（比 releases/latest 跳转的缓存更及时稳定）
                req = urllib.request.Request(RELEASES_PAGE + ".atom", headers={"User-Agent": "NovelReader/" + cur, "Accept": "application/atom+xml"})
                with urllib.request.urlopen(req, timeout=12) as resp:
                    t = resp.read().decode("utf-8", "replace")
                m = re.search(r"<entry>.*?<link[^>]*href=\"([^\"]+)\"", t, re.S)
                tag = ""
                if m:
                    tag = urllib.parse.unquote(m.group(1).rstrip("/").rsplit("/", 1)[-1]).strip()
                if not tag:
                    raise ValueError("没有从订阅源拿到版本号")
                latest = tag.lstrip("vV")
                if not latest:
                    raise ValueError("发布信息里没有版本号")
                return {"latest": latest, "tag": tag, "name": tag,
                        "html_url": RELEASES_PAGE + "/tag/" + urllib.parse.quote(tag), "notes": "", "published_at": "", "asset": None}

            def _from_web():
                # GitHub API 对匿名请求有每小时 60 次的限流（共用出口 IP 容易 403）；
                # 改用 releases/latest 的网页跳转取版本号，不受 API 限流影响
                req = urllib.request.Request(RELEASES_PAGE + "/latest", headers={"User-Agent": "NovelReader/" + cur, "Accept": "text/html"})
                with urllib.request.urlopen(req, timeout=12) as resp:
                    final = resp.geturl()
                    resp.read(2048)
                m = re.search(r"/releases/tag/([^/?#]+)", final or "")
                if not m:
                    raise ValueError("没有从发布页拿到版本号")
                tag = urllib.parse.unquote(m.group(1)).strip()
                latest = tag.lstrip("vV")
                if not latest:
                    raise ValueError("发布信息里没有版本号")
                return {"latest": latest, "tag": tag, "name": tag,
                        "html_url": RELEASES_PAGE + "/tag/" + urllib.parse.quote(tag), "notes": "", "published_at": "", "asset": None}

            err1 = None
            info = None
            try:
                info = _from_api()
            except urllib.error.HTTPError as e:
                err1 = f"GitHub 返回 HTTP {e.code}" + ("（仓库还没有发布版本）" if e.code == 404 else "")
            except Exception as e:  # noqa: BLE001
                err1 = str(e) or "连不上 GitHub"
            if info is None and not (err1 and "404" in err1):
                for fn in (_from_atom, _from_web):
                    try:
                        info = fn()
                        break
                    except Exception:  # noqa: BLE001
                        info = None
            if info is None:
                return self.json_out({"ok": False, "current": cur, "releases_url": RELEASES_PAGE, "error": err1 or "连不上 GitHub"})
            latest = info["latest"]
            if not info.get("asset"):
                setup_name = f"NovelReader-Setup-{latest}.exe"
                info["asset"] = {"name": setup_name, "size": 0,
                                 "url": f"{RELEASES_PAGE}/download/{urllib.parse.quote(info['tag'])}/{setup_name}"}
            has_update = _ver_tuple(latest) > _ver_tuple(cur)
            return self.json_out({
                "ok": True, "current": cur, "latest": latest, "has_update": has_update,
                "name": info["name"], "html_url": info["html_url"], "releases_url": RELEASES_PAGE,
                "notes": info["notes"], "published_at": info["published_at"], "asset": info["asset"],
            })

        if path == "/api/vocab":
            with LOCK:
                words = load_vocab()
            return self.json_out({"words": words})

        if path == "/api/notes":
            with LOCK:
                data = load_notes()
                books = []
                for bid in list_book_ids():
                    try:
                        books.append({"id": bid, "title": _book_title_fast(bid)})
                    except Exception:
                        continue
                items = sorted(data["items"], key=lambda x: x.get("updated_at") or x.get("created_at") or 0, reverse=True)
                book_notes = sorted(data["books"].values(), key=lambda x: x.get("updated_at") or 0, reverse=True)
            return self.json_out({"items": items, "book_notes": book_notes, "books": books})

        if path == "/api/stats":
            exam = load_config()["exam"]
            with LOCK:
                st = load_stats()
                words = load_vocab()
                known_books = {bid_: _book_title_fast(bid_) for bid_ in list_book_ids()}
            vocab_map = {w.get("word"): w for w in words}
            lookups = st.get("lookups") or {}

            def enrich(e, count=None):
                w = e.get("word", "")
                info = info_cache.get(w)
                if info is None:
                    info = DICT.lookup(w, exam)
                    info_cache[w] = info
                v = vocab_map.get(w)
                trans = (info.get("translation") or "").split("\n")[0][:44]
                return {
                    "word": w, "display": e.get("display") or w,
                    "count": int(count if count is not None else (e.get("count") or 0)),
                    "total": int(e.get("count") or 0),
                    "last": e.get("last", 0), "first": e.get("first", 0),
                    "saved": bool(v), "familiarity": v["familiarity"] if v else None,
                    "phonetic": info.get("phonetic", ""), "translation": trans,
                    "tag_names": info.get("tag_names", []),
                }

            nowt = time.time()
            today = today_str(nowt)
            info_cache = {}
            all_entries = list(lookups.values())

            def range_count(e, cutoff):
                if cutoff is None:
                    return int(e.get("count") or 0)
                dd = e.get("daily") if isinstance(e.get("daily"), dict) else {}
                return sum(int(v or 0) for d, v in dd.items() if d >= cutoff)

            top = {}
            for key, cutoff in (("all", None), ("30d", today_str(nowt - 30 * 86400)), ("7d", today_str(nowt - 7 * 86400))):
                items = [(range_count(e, cutoff), e) for e in all_entries]
                items = [x for x in items if x[0] > 0]
                items.sort(key=lambda x: (-x[0], -float(x[1].get("last") or 0)))
                top[key] = [enrich(e, cnt) for cnt, e in items[:60]]
            recent = sorted(all_entries, key=lambda e: -float(e.get("last") or 0))[:30]

            reading = st.get("reading") if isinstance(st.get("reading"), dict) else {}
            rd_total = int(reading.get("total") or 0)
            rd_daily = reading.get("daily") if isinstance(reading.get("daily"), dict) else {}
            rd_books = reading.get("books") if isinstance(reading.get("books"), dict) else {}
            daily = []
            for i in range(13, -1, -1):
                day = today_str(nowt - i * 86400)
                dd = (st.get("daily") or {}).get(day) or {}
                daily.append({"date": day, "clicks": int(dd.get("clicks") or 0), "added": int(dd.get("added") or 0),
                              "seconds": int(rd_daily.get(day) or 0)})

            def active(day):
                dd = (st.get("daily") or {}).get(day) or {}
                return int(dd.get("clicks") or 0) > 0 or int(rd_daily.get(day) or 0) >= 60

            streak = 0
            i = 0 if active(today) else 1
            while active(today_str(nowt - i * 86400)):
                streak += 1
                i += 1
            week_ago = nowt - 7 * 86400
            vstat = {"total": len(words), "new": 0, "fuzzy": 0, "known": 0, "added_today": 0, "added_7d": 0, "reviewed": 0}
            for w in words:
                fam = w.get("familiarity", "new")
                if fam in vstat:
                    vstat[fam] += 1
                added_at = w.get("added_at") or 0
                if added_at and today_str(added_at) == today:
                    vstat["added_today"] += 1
                if added_at >= week_ago:
                    vstat["added_7d"] += 1
                if (w.get("review_count") or 0) > 0:
                    vstat["reviewed"] += 1
            rd_books_list = sorted(
                [{"book_id": bid_, "title": known_books.get(bid_, "（已删除的书）"), "seconds": int(sec or 0)}
                 for bid_, sec in rd_books.items()],
                key=lambda x: -x["seconds"])[:6]
            return self.json_out({
                "total_clicks": int(st.get("total_clicks") or 0),
                "unique_words": len(lookups),
                "today_clicks": daily[-1]["clicks"],
                "streak_days": streak,
                "daily": daily,
                "top_words": top["all"],
                "top": top,
                "recent": [enrich(e) for e in recent],
                "vocab": vstat,
                "reading": {"total": rd_total, "today": int(rd_daily.get(today) or 0),
                            "daily": [{"date": d["date"], "seconds": d["seconds"]} for d in daily],
                            "books": rd_books_list},
            })

        if path == "/api/storage":
            def dir_size(path_):
                if os.path.isfile(path_):
                    try:
                        return os.path.getsize(path_), 1
                    except OSError:
                        return 0, 0
                total = 0
                count = 0
                if os.path.isdir(path_):
                    for root, _dirs, files in os.walk(path_):
                        for fn in files:
                            try:
                                total += os.path.getsize(os.path.join(root, fn))
                                count += 1
                            except OSError:
                                pass
                return total, count

            books_bytes, books_files = dir_size(BOOKS_DIR)
            chapters_bytes, _ = dir_size(CHAPTERS_DIR)
            books_bytes += chapters_bytes
            vocab_bytes, _ = dir_size(VOCAB_PATH)
            stats_bytes, _ = dir_size(STATS_PATH)
            config_bytes, _ = dir_size(CONFIG_PATH)
            return self.json_out({
                "data_dir": DATA_DIR,
                "books_count": books_files, "books_bytes": books_bytes,
                "vocab_bytes": vocab_bytes, "stats_bytes": stats_bytes, "config_bytes": config_bytes,
                "dict_bytes": os.path.getsize(DICT_PATH) if os.path.exists(DICT_PATH) else 0,
                "dict_count": DICT_COUNT if DICT else 0,
            })

        return self.error("Not found", 404)

    # ---- POST API ----
    def handle_api_post(self, path: str):
        if path == "/api/services/sync_models":
            body = self.read_json()
            with LOCK:
                cfg = load_config()
                base = find_service(cfg, body.get("service_id")) if body.get("service_id") else None
            api_cfg = dict(base) if base else {}
            if body.get("base_url"):
                api_cfg["base_url"] = str(body["base_url"]).strip()
            if body.get("api_key"):
                api_cfg["api_key"] = str(body["api_key"]).strip()
            if not api_cfg.get("base_url"):
                return self.json_out({"ok": False, "error": "请先填写接口地址"})
            if not (api_cfg.get("api_key") or "").strip():
                return self.json_out({"ok": False, "error": "请先填写 API 密钥"})
            try:
                models = ai.list_models(api_cfg)
                return self.json_out({"ok": True, "models": models, "url": ai.models_url(api_cfg["base_url"])})
            except ai.AIError as e:
                return self.json_out({"ok": False, "error": str(e)})

        if path == "/api/services/save":
            body = self.read_json()
            with LOCK:
                cfg = load_config()
                sid = str(body.get("id") or "").strip()
                name = str(body.get("name") or "").strip()[:40]
                provider = str(body.get("provider") or "custom").strip()[:20] or "custom"
                base_url = str(body.get("base_url") or "").strip()
                model = str(body.get("model") or "").strip()
                key = str(body.get("api_key") or "").strip()
                raw_models = body.get("models")
                cleaned_models = None
                if isinstance(raw_models, list):
                    cleaned_models = [str(x).strip() for x in raw_models if isinstance(x, str) and x.strip()][:200]
                if not base_url:
                    return self.error("请填写接口地址")
                if not re.match(r"^https?://", base_url, re.I):
                    return self.error("接口地址需要以 http:// 或 https:// 开头")
                existing = find_service(cfg, sid)
                if existing is not None:
                    if name:
                        existing["name"] = name
                    existing["provider"] = provider
                    existing["base_url"] = base_url
                    if cleaned_models:
                        existing["models"] = cleaned_models
                    if model:
                        existing["model"] = model
                    if not existing.get("model") and existing.get("models"):
                        existing["model"] = existing["models"][0]
                    if existing.get("model") and existing["model"] not in existing["models"]:
                        existing["models"].insert(0, existing["model"])
                    if key:
                        existing["api_key"] = key
                    existing["updated_at"] = now()
                    svc = existing
                else:
                    models_list = cleaned_models or ([model] if model else [])
                    model_final = model or (models_list[0] if models_list else "")
                    if not model_final:
                        return self.error("请先点「同步模型」并勾选至少一个模型，或手动输入模型名")
                    if model_final not in models_list:
                        models_list.insert(0, model_final)
                    local = bool(re.match(r"^https?://(127\.0\.0\.1|localhost)(:\d+)?(/|$)", base_url, re.I))
                    if not key:
                        if not local:
                            return self.error("请填写 API 密钥")
                        key = "ollama"
                    svc = _normalize_service({
                        "id": "s" + uuid.uuid4().hex[:10], "name": name or "模型服务", "provider": provider,
                        "base_url": base_url, "api_key": key, "model": model_final, "models": models_list,
                    })
                    cfg["services"].append(svc)
                if body.get("make_active") or not cfg.get("active_service"):
                    cfg["active_service"] = svc["id"]
                save_config(cfg)
                pub = public_config(cfg)
            return self.json_out({"ok": True, "service": public_service(svc), "config": pub})

        if path == "/api/services/delete":
            body = self.read_json()
            sid = str(body.get("id") or "")
            with LOCK:
                cfg = load_config()
                if find_service(cfg, sid) is None:
                    return self.error("模型服务不存在", 404)
                cfg["services"] = [x for x in cfg["services"] if x["id"] != sid]
                if cfg.get("active_service") == sid:
                    cfg["active_service"] = cfg["services"][0]["id"] if cfg["services"] else None
                save_config(cfg)
                pub = public_config(cfg)
            return self.json_out({"ok": True, "config": pub})

        if path == "/api/services/active":
            body = self.read_json()
            sid = str(body.get("id") or "")
            with LOCK:
                cfg = load_config()
                if find_service(cfg, sid) is None:
                    return self.error("模型服务不存在", 404)
                cfg["active_service"] = sid
                save_config(cfg)
                pub = public_config(cfg)
            return self.json_out({"ok": True, "config": pub})

        if path == "/api/config":
            # 现在只用来改默认考纲；同时兼容旧版 {"api": {...}} 写法（迁移为默认模型服务）
            body = self.read_json()
            with LOCK:
                cfg = load_config()
                api = body.get("api")
                if isinstance(api, dict):
                    svc = find_service(cfg, cfg.get("active_service"))
                    if svc is None:
                        key = str(api.get("api_key") or "").strip()
                        if key:
                            base = str(api.get("base_url") or ai.DEFAULT_BASE).strip()
                            svc = _normalize_service({
                                "id": "s" + uuid.uuid4().hex[:10], "name": "默认服务",
                                "provider": guess_provider(base), "base_url": base, "api_key": key,
                                "model": str(api.get("model") or ai.DEFAULT_MODEL).strip(),
                            })
                            cfg["services"].append(svc)
                            cfg["active_service"] = svc["id"]
                    else:
                        for k in ("base_url", "model", "temperature", "timeout"):
                            if k in api and api[k] is not None and str(api[k]).strip() != "":
                                svc[k] = api[k]
                        if api.get("api_key"):
                            svc["api_key"] = str(api["api_key"]).strip()
                        if api.get("clear_key"):
                            svc["api_key"] = ""
                        svc["updated_at"] = now()
                if body.get("exam") in dict_service.EXAMS:
                    cfg["exam"] = body["exam"]
                if body.get("beyond_policy") in ("allow", "disallow"):
                    cfg["beyond_policy"] = body["beyond_policy"]
                save_config(cfg)
                pub = public_config(cfg)
            return self.json_out({"ok": True, "config": pub})

        if path == "/api/test_api":
            body = self.read_json()
            with LOCK:
                cfg = load_config()
                base = find_service(cfg, body.get("service_id")) if body.get("service_id") else resolve_service(cfg)
            api_cfg = dict(base) if base else {}
            for k in ("base_url", "model"):
                if body.get(k):
                    api_cfg[k] = str(body[k]).strip()
            if body.get("api_key"):
                api_cfg["api_key"] = str(body["api_key"]).strip()
            if not api_cfg.get("base_url") or not api_cfg.get("model"):
                return self.json_out({"ok": False, "error": "请先填好接口地址和模型名称"})
            if not (api_cfg.get("api_key") or "").strip():
                return self.json_out({"ok": False, "error": "请填写 API 密钥"})
            try:
                reply = ai.chat(api_cfg, ai.TEST_MESSAGES, max_tokens=20, temperature=0, timeout=40)
                return self.json_out({"ok": True, "reply": reply.strip()[:40], "url": ai.normalize_url(api_cfg.get("base_url", ""))})
            except ai.AIError as e:
                return self.json_out({"ok": False, "error": str(e), "url": ai.normalize_url(api_cfg.get("base_url", ""))})

        if path == "/api/import":
            body = self.read_json()
            files_in = body.get("files") or []
            if not files_in:
                raise ValueError("没有收到文件")
            files = []
            for f in files_in[:500]:
                name = str(f.get("name") or "未命名")
                rel = str(f.get("path") or "") or None
                try:
                    data = base64.b64decode(f.get("data_b64") or "")
                except Exception:
                    raise ValueError(f"文件 {name} 读取失败")
                if len(data) > 120 * 1024 * 1024:
                    raise ValueError(f"文件 {name} 太大了")
                files.append((name, rel, data))
            parsed = importer.parse_upload(files)
            chapters = [c for c in parsed.get("chapters", []) if c.get("paragraphs")]
            if not chapters:
                raise ValueError("没有从文件里解析出章节。请确认是 .txt / .md / .epub，且包含正文文字。")
            with LOCK:
                book = create_book(parsed.get("title") or "未命名书籍",
                                   files[0][0].rsplit(".", 1)[-1].lower(), chapters, parsed.get("author", ""))
                summary = book_summary(book)
            return self.json_out({"ok": True, "book": summary})

        if path == "/api/import_text":
            body = self.read_json()
            text = str(body.get("text") or "").replace("\r\n", "\n").replace("\r", "\n")
            if len(text.strip()) < 10:
                raise ValueError("内容太短了，至少粘贴一段正文")
            if len(text) > 3000000:
                raise ValueError("内容太长了（超过 300 万字符），请分次粘贴")
            chapters = importer.split_text_into_chapters(text)
            chapters = [c for c in chapters if c.get("paragraphs")]
            if not chapters:
                raise ValueError("没有解析出正文内容")
            title = str(body.get("title") or "").strip()[:80] or ("粘贴文本 " + time.strftime("%m-%d %H:%M"))
            with LOCK:
                book = create_book(title, "paste", chapters)
                summary = book_summary(book)
            return self.json_out({"ok": True, "book": summary})

        if path == "/api/search":
            body = self.read_json()
            q = str(body.get("query") or "").strip()[:80]
            try:
                limit = max(1, min(120, int(body.get("limit") or 60)))
            except (TypeError, ValueError):
                limit = 60
            terms = [t for t in q.lower().split() if t][:5]
            if not terms:
                return self.json_out({"query": q, "total": 0, "results": []})
            q_ascii = all(ord(c) < 128 for c in q)
            only_bid = str(body.get("book_id") or "").strip()
            if only_bid and not re.match(r"^b[0-9a-f]{6,}$", only_bid):
                only_bid = ""
            with LOCK:
                books = []
                for bid in list_book_ids():
                    try:
                        books.append(_book_meta_for_search(bid))
                    except Exception:
                        continue
            scope_books = [b for b in books if b["id"] == only_bid] if only_bid else books
            # 索引同步 + 查询不持全局 LOCK：全文搜索是毫秒到百毫秒级的扫描，
            # 持锁期间会阻塞翻译轮询、翻章等所有其他请求
            try:
                synced = _sync_search_index(books, wait=False)
                conn = _search_conn()
                if not synced:
                    # 后台预热 / 另一个搜索正在同步：不干等。已有索引就直接查（可能略旧，下次搜索会补同步），
                    # 索引还没建过（全新安装）就退回去逐章扫描（慢但结果完整）
                    has_idx = False
                    try:
                        has_idx = conn.execute("SELECT 1 FROM chunk_state LIMIT 1").fetchone() is not None
                    except sqlite3.Error:
                        has_idx = False
                    if not has_idx:
                        raise RuntimeError("search index is warming up")
                hits, matched = _search_hits_db(conn, terms, only_bid or None)
                total, results = _search_build_results(scope_books, terms, limit, q_ascii, hits, matched)
            except Exception:  # noqa: BLE001
                traceback.print_exc()
                with LOCK:
                    books_full = []
                    for bid in list_book_ids():
                        try:
                            books_full.append(get_book(bid))
                        except Exception:
                            continue
                    scope_full = [b for b in books_full if b["id"] == only_bid] if only_bid else books_full
                    hits = _search_hits_scan(scope_full, terms)
                    total, results = _search_build_results(scope_full, terms, limit, q_ascii, hits)
            return self.json_out({"query": q, "total": total, "results": results})

        if path == "/api/import_url":
            body = self.read_json()
            url = str(body.get("url") or "").strip()
            if not re.match(r"^https?://[^\s]+$", url, re.I):
                raise ValueError("请输入以 http:// 或 https:// 开头的网页地址")
            try:
                final_url, html_text = fetch_url_html(url)
            except urllib.error.HTTPError as e:
                raise ValueError(f"网页打不开（HTTP {e.code}），请确认链接是否正确、是否需要登录")
            except Exception as e:  # noqa: BLE001
                raise ValueError(f"网页打不开：{e}")
            art = importer.extract_article(html_text)
            paras = [p for p in art["paragraphs"] if p.strip()]
            if not paras:
                raise ValueError("没有从该网页提取到正文（可能需要登录，或内容由 JavaScript 动态加载）。可以试试在浏览器里复制正文，用「粘贴文本」导入")
            book_title = (str(body.get("title") or "").strip() or art.get("h1") or art.get("title") or urlparse(final_url).netloc)[:80]
            chapter_title = (art.get("h1") or book_title or "正文")[:80]
            with LOCK:
                book = create_book(book_title, "url", [{"title": chapter_title, "paragraphs": paras}])
                summary = book_summary(book)
            return self.json_out({"ok": True, "book": summary, "paragraphs": len(paras), "source_url": final_url})

        if path == "/api/online/search":
            body = self.read_json()
            q = str(body.get("query") or "").strip()[:60]
            source = str(body.get("source") or "all")
            if not q:
                return self.json_out({"query": q, "results": [], "errors": {}})
            results, errors = [], {}
            if source in ("all", "wikisource"):
                try:
                    results.extend(online.search_wikisource(q, 10))
                except Exception as e:  # noqa: BLE001
                    errors["wikisource"] = str(e) or "搜索失败"
            if source in ("all", "gutenberg"):
                try:
                    results.extend(online.search_gutenberg(q, 10))
                except Exception as e:  # noqa: BLE001
                    errors["gutenberg"] = str(e) or "搜索失败"
            return self.json_out({"query": q, "results": results, "errors": errors})

        if path == "/api/online/add":
            body = self.read_json()
            source = str(body.get("source") or "")
            rid = str(body.get("id") or "").strip()[:200]
            if not rid:
                return self.error("缺少作品标识")
            if source == "wikisource":
                try:
                    work = online.fetch_wikisource(rid)
                except online.OnlineError as e:
                    return self.error(f"维基文库抓取失败：{e}")
                if work["pending"]:
                    subs = work["pending"]
                    with LOCK:
                        book = create_book(work["title"], "wikisource", [{"title": x["title"], "paragraphs": []} for x in subs])
                        bid_ = book["id"]
                        ONLINE_JOBS[bid_] = {"status": "running", "done": 0, "total": len(subs), "error": "",
                                             "message": "正在从维基文库下载章节…", "started": now(), "finished": None}
                        summary = book_summary(book)
                    threading.Thread(target=_download_wikisource, args=(bid_, subs), daemon=True).start()
                    return self.json_out({"ok": True, "book": summary, "job": dict(ONLINE_JOBS[bid_]), "async": True})
                chapters = [c for c in work["chapters"] if c.get("paragraphs")]
                if not chapters:
                    return self.error("维基文库这个页面没有提取到正文，换一个搜索结果试试")
                with LOCK:
                    book = create_book(work["title"], "wikisource", chapters)
                    summary = book_summary(book)
                return self.json_out({"ok": True, "book": summary, "job": None, "async": False})
            if source == "gutenberg":
                if not re.match(r"^\d+$", rid):
                    return self.error("作品编号无效")
                try:
                    gb = online.fetch_gutenberg(rid)
                except online.OnlineError as e:
                    return self.error(f"Project Gutenberg 抓取失败：{e}")
                if not gb["chapters"]:
                    return self.error("没有从这本书里解析出正文")
                with LOCK:
                    book = create_book(gb["title"], "gutenberg", gb["chapters"], gb.get("author", ""), lang=gb.get("lang", "en"))
                    summary = book_summary(book)
                return self.json_out({"ok": True, "book": summary, "job": None, "async": False})
            return self.error("未知的书库来源")

        m = re.match(r"^/api/book/(b[0-9a-f]+)/update$", path)
        if m:
            body = self.read_json()
            with LOCK:
                book = get_book(m.group(1))
                if isinstance(body.get("title"), str) and body["title"].strip():
                    book["title"] = body["title"].strip()[:80]
                if body.get("exam") in dict_service.EXAMS:
                    book["exam"] = body["exam"]
                if "beyond_policy" in body and body.get("beyond_policy") in ("", "allow", "disallow"):
                    if body.get("beyond_policy"):
                        book["beyond_policy"] = body["beyond_policy"]
                    else:
                        book.pop("beyond_policy", None)
                if isinstance(body.get("author"), str):
                    book["author"] = body["author"].strip()[:80]
                if isinstance(body.get("glossary"), str):
                    book["glossary"] = body["glossary"][:8000]
                if "service_id" in body:
                    sid = str(body.get("service_id") or "")
                    book["service_id"] = sid if find_service(load_config(), sid) else ""
                save_book(book)
                summary = book_summary(book)
            return self.json_out({"ok": True, "book": summary})

        m = re.match(r"^/api/book/(b[0-9a-f]+)/cover$", path)
        if m:
            body = self.read_json()
            bid = m.group(1)
            with LOCK:
                book = get_book(bid)
                if body.get("clear"):
                    old_ext = book.pop("cover_ext", None)
                    book.pop("cover_updated_at", None)
                    if old_ext in COVER_EXTS:
                        try:
                            os.remove(cover_path(bid, old_ext))
                        except FileNotFoundError:
                            pass
                    save_book(book)
                    return self.json_out({"ok": True, "book": book_summary(book)})
                try:
                    data = base64.b64decode(body.get("data_b64") or "")
                except Exception:
                    raise ValueError("封面图片读取失败")
                if not data:
                    raise ValueError("封面图片是空的")
                if len(data) > 8 * 1024 * 1024:
                    raise ValueError("封面图片太大了（最大 8MB）")
                ext = cover_ext_of(data, str(body.get("mime") or ""))
                os.makedirs(COVERS_DIR, exist_ok=True)
                old_ext = book.get("cover_ext")
                if old_ext in COVER_EXTS and old_ext != ext:
                    try:
                        os.remove(cover_path(bid, old_ext))
                    except FileNotFoundError:
                        pass
                with open(cover_path(bid, ext), "wb") as f:
                    f.write(data)
                book["cover_ext"] = ext
                book["cover_updated_at"] = int(now() * 1000)
                save_book(book)
                return self.json_out({"ok": True, "book": book_summary(book)})

        m = re.match(r"^/api/book/(b[0-9a-f]+)/append$", path)
        if m:
            # 追更：给连载中的书追加新章节（粘贴文本 或 文件），自动分章并跳过已有章节
            body = self.read_json()
            bid = m.group(1)
            incoming = _parse_incoming_chapters(body)
            if not incoming:
                raise ValueError("没有解析出新的章节内容（粘贴一段正文或选择文件）")
            with LOCK:
                book = get_book(bid)
                chapters = book.setdefault("chapters", [])
                fps_backfilled = _ensure_chapter_fps(book)
                ex_titles, ex_fps = set(), set()
                for ch in chapters:
                    raw_title = str(ch.get("title", "") or "").strip()
                    # 自动生成的「第N节」（无标题正文按长度切出来的）不作为标题去重依据
                    if raw_title and not re.match(r"^第\d+节$", raw_title):
                        t = _title_key(raw_title)
                        if t:
                            ex_titles.add(t)
                    fp_ex = _entry_fp(ch)
                    if fp_ex:
                        ex_fps.add(fp_ex)
                added, skipped, added_titles = 0, 0, []
                for c in incoming:
                    title = (c.get("title") or "").strip()[:80]
                    paras = c["paragraphs"]
                    norm_t = _title_key(title)
                    fp = _chapter_fp(paras)
                    auto_title = bool(re.match(r"^第\d+节$", title))
                    dup = bool(fp and fp in ex_fps)
                    if not dup and not auto_title and norm_t and norm_t in ex_titles:
                        dup = True
                    if dup:
                        skipped += 1
                        continue
                    idx = _append_chapter(book, {"title": title or f"第{len(chapters) + 1}章", "paragraphs": paras})
                    if norm_t and not auto_title:
                        ex_titles.add(norm_t)
                    if fp:
                        ex_fps.add(fp)
                    added += 1
                    added_titles.append(title or f"第{idx + 1}章")
                if added or fps_backfilled:
                    save_book(book)
                summary = book_summary(book)
            return self.json_out({"ok": True, "added": added, "skipped": skipped,
                                  "added_titles": added_titles, "book": summary})

        m = re.match(r"^/api/book/(b[0-9a-f]+)/reimport$", path)
        if m:
            # 重新导入正文：用完整的新文件/文本替换整本书（不删书），
            # 内容一致的章节带走译文，笔记 / 进度 / 生词本按章节映射到新序号
            bid = m.group(1)
            body = self.read_json()
            incoming = _parse_incoming_chapters(body)
            if not incoming:
                raise ValueError("没有解析出章节内容（粘贴一段正文或选择文件）")
            with LOCK:
                book = get_book(bid)
                info = reimport_book_content(book, incoming)
                save_book(book)
                summary = book_summary(book)
            return self.json_out({"ok": True, **info, "book": summary})

        m = re.match(r"^/api/book/(b[0-9a-f]+)/delete$", path)
        if m:
            bid = m.group(1)
            with LOCK:
                if bid not in BOOKS and not os.path.exists(_book_path(bid)):
                    raise KeyError("书籍不存在")
                job = JOBS.get(bid)
                if job and job.get("status") == "running":
                    job["cancel"] = True
                    return self.error("这本书正在翻译，请先取消翻译任务再删除", 409)
                BOOKS.pop(bid, None)
                try:
                    os.remove(_book_path(bid))
                except FileNotFoundError:
                    pass
                remove_cover_files(bid)
                _clear_chunk_cache(bid)
                _SEARCH_META_CACHE.pop(bid, None)
                shutil.rmtree(_chapter_dir(bid), ignore_errors=True)
                prog = _load_progress()
                if prog.pop(bid, None) is not None:
                    _save_progress()
                if _load_bookmarks().pop(bid, None) is not None:
                    _save_bookmarks()
                idx = _load_library_index()
                if idx["books"].pop(bid, None) is not None:
                    _save_library_index()
            return self.json_out({"ok": True})

        m = re.match(r"^/api/book/(b[0-9a-f]+)/translate$", path)
        if m:
            body = self.read_json()
            bid = m.group(1)
            force = bool(body.get("force"))
            with LOCK:
                book = get_book(bid)
                chapters = book.get("chapters", [])
                n = len(chapters)
                mode = body.get("mode") or "list"
                cleanup_only = (mode == "cleanup")
                lang_ = book_lang(book)
                if cleanup_only:
                    if body.get("chapters"):
                        idxs = [int(i) for i in (body.get("chapters") or [])]
                    else:
                        idxs = [i for i, c in enumerate(chapters) if _entry_status(c, lang_) in ("done", "partial")]
                elif mode == "remaining":
                    idxs = [i for i, c in enumerate(chapters) if _entry_status(c, lang_) != "done"]
                elif mode == "failed":
                    idxs = [i for i, c in enumerate(chapters) if _entry_status(c, lang_) == "partial"]
                    if not idxs:
                        return self.error("这本书没有失败段落需要重试")
                elif mode == "all":
                    idxs = list(range(n))
                elif mode == "from":
                    start = int(body.get("start") or 0)
                    count = int(body.get("count") or 5)
                    idxs = list(range(max(0, start), min(n, start + max(1, count))))
                else:
                    idxs = [int(i) for i in (body.get("chapters") or [])]
                sid = None
                if body.get("service_id"):
                    sid = str(body["service_id"])
                    if find_service(load_config(), sid):
                        book["service_id"] = sid
                        save_book(book)
                    else:
                        sid = None
                if not sid:
                    sid = book.get("service_id") or None
            try:
                job = start_job(bid, idxs, force, sid, cleanup_only=cleanup_only)
            except RuntimeError as e:
                return self.error(str(e), 409)
            return self.json_out({"ok": True, "job": dict(job)})

        m = re.match(r"^/api/book/(b[0-9a-f]+)/cancel$", path)
        if m:
            job = JOBS.get(m.group(1))
            if job and job.get("status") == "running":
                job["cancel"] = True
                return self.json_out({"ok": True})
            return self.json_out({"ok": True, "message": "没有正在进行的任务"})

        m = re.match(r"^/api/book/(b[0-9a-f]+)/bookmark$", path)
        if m:
            bid = m.group(1)
            body = self.read_json()
            action = body.get("action") or "add"
            ent = None
            with LOCK:
                book = get_book(bid)
                bm_all = _load_bookmarks()
                bms = bm_all.get(bid)
                if not isinstance(bms, list):
                    bms = []
                    bm_all[bid] = bms
                if action == "delete":
                    bmid = str(body.get("id") or "")
                    before = len(bms)
                    bms[:] = [x for x in bms if isinstance(x, dict) and x.get("id") != bmid]
                    if len(bms) != before:
                        _save_bookmarks()
                    return self.json_out({"ok": True, "bookmarks": list(bms)})
                try:
                    chapter = int(body.get("chapter") or 0)
                except (TypeError, ValueError):
                    chapter = 0
                try:
                    para = int(body.get("para") or 0)
                except (TypeError, ValueError):
                    para = 0
                n = len(book.get("chapters") or [])
                if not n:
                    return self.error("这本书还没有章节")
                chapter = max(0, min(n - 1, chapter))
                ch = get_chapter(book, chapter)
                paras = ch.get("paragraphs") or []
                para = max(0, min(max(0, len(paras) - 1), para))
                for x in bms:
                    if isinstance(x, dict) and x.get("chapter") == chapter and x.get("para") == para:
                        return self.json_out({"ok": True, "bookmark": x, "bookmarks": list(bms), "exists": True})
                ent = {
                    "id": "bm" + uuid.uuid4().hex[:10],
                    "chapter": chapter,
                    "para": para,
                    "title": str(ch.get("title") or f"第{chapter + 1}章")[:80],
                    "snippet": str((paras[para] if para < len(paras) else "") or "")[:70],
                    "created_at": now(),
                }
                bms.append(ent)
                _save_bookmarks()
            return self.json_out({"ok": True, "bookmark": ent, "bookmarks": list(bms)})

        m = re.match(r"^/api/book/(b[0-9a-f]+)/progress$", path)
        if m:
            body = self.read_json()
            with LOCK:
                book = get_book(m.group(1))
                n = len(book.get("chapters", []))
                if "chapter" in body:
                    book["last_chapter"] = max(0, min(n - 1, int(body["chapter"]))) if n else 0
                if "scroll" in body:
                    try:
                        book["last_scroll"] = round(max(0.0, min(1.0, float(body["scroll"]))), 4)
                    except (TypeError, ValueError):
                        pass
                book["last_read_at"] = now()
                # 阅读进度单独写轻量 progress.json，不重写整本书 JSON
                _load_progress()[book["id"]] = {
                    "last_chapter": book.get("last_chapter", 0),
                    "last_scroll": book.get("last_scroll", 0.0),
                    "last_read_at": book["last_read_at"],
                }
                _save_progress()
                idx = _load_library_index()
                ent = idx["books"].get(book["id"])
                if isinstance(ent, dict) and isinstance(ent.get("summary"), dict):
                    sm = ent["summary"]
                    sm["last_chapter"] = book.get("last_chapter", 0)
                    sm["last_scroll"] = book.get("last_scroll", 0.0)
                    sm["last_read_at"] = book["last_read_at"]
                    _save_library_index()
                else:
                    _update_index_entry(book)
            return self.json_out({"ok": True})

        if path == "/api/dict":
            body = self.read_json()
            words = body.get("words") or []
            exam = body.get("exam") if body.get("exam") in dict_service.EXAMS else load_config()["exam"]
            out = {}
            for w in words[:20000]:
                if not isinstance(w, str):
                    continue
                key = w.lower()
                if key in out:
                    continue
                out[key] = DICT.lookup(key, exam)
            return self.json_out({"exam": exam, "words": out})

        if path == "/api/explain":
            body = self.read_json()
            kind = body.get("kind") if body.get("kind") in ("word", "sentence") else "word"
            sentence = str(body.get("sentence") or "").strip()[:600]
            word = str(body.get("word") or "").strip().lower()[:60]
            exam = body.get("exam") if body.get("exam") in dict_service.EXAMS else load_config()["exam"]
            if not sentence:
                return self.error("缺少句子")
            cache_key = (exam, kind, word, sentence)
            with LOCK:
                if cache_key in EXPLAIN_CACHE:
                    return self.json_out({"text": EXPLAIN_CACHE[cache_key], "cached": True})
            cfg = load_config()
            svc = resolve_service(cfg, body.get("service_id"))
            if not svc or not (svc.get("api_key") or "").strip():
                return self.error("还没有配置模型服务，请先到「设置 → 模型服务」里添加。", 400)
            try:
                msgs = ai.explain_messages(exam, kind, {"word": word, "sentence": sentence})
                text = ai.chat(dict(svc), msgs, max_tokens=500, temperature=0.3).strip()
            except ai.AIError as e:
                return self.error(str(e), 502)
            with LOCK:
                if len(EXPLAIN_CACHE) > 3000:
                    EXPLAIN_CACHE.clear()
                EXPLAIN_CACHE[cache_key] = text
            return self.json_out({"text": text})

        if path == "/api/stats/lookup":
            body = self.read_json()
            word = str(body.get("word") or "").strip().lower()[:60]
            if not word:
                return self.error("缺少单词")
            display = str(body.get("display") or word)[:60]
            with LOCK:
                st = load_stats()
                ent = st["lookups"].get(word)
                nowt = now()
                if ent is None:
                    ent = {"word": word, "display": display, "count": 0, "first": nowt, "last": nowt, "saved": False}
                    st["lookups"][word] = ent
                ent["count"] = int(ent.get("count") or 0) + 1
                ent["last"] = nowt
                if display:
                    ent["display"] = display
                st["total_clicks"] = int(st.get("total_clicks") or 0) + 1
                day = today_str(nowt)
                d = st["daily"].setdefault(day, {"clicks": 0, "added": 0})
                d["clicks"] = int(d.get("clicks") or 0) + 1
                wd = ent.get("daily") if isinstance(ent.get("daily"), dict) else {}
                wd[day] = int(wd.get(day) or 0) + 1
                ent["daily"] = wd
                save_stats(st)
                cnt = ent["count"]
            return self.json_out({"ok": True, "count": cnt})

        if path == "/api/stats/reading":
            body = self.read_json()
            try:
                sec = int(round(float(body.get("seconds") or 0)))
            except (TypeError, ValueError):
                sec = 0
            sec = max(0, min(900, sec))
            if sec <= 0:
                return self.json_out({"ok": True, "added": 0})
            bid = str(body.get("book_id") or "")
            with LOCK:
                st = load_stats()
                rd = st.get("reading") or {"total": 0, "daily": {}, "books": {}}
                rd["total"] = int(rd.get("total") or 0) + sec
                day = today_str()
                rd["daily"][day] = int(rd["daily"].get(day) or 0) + sec
                if re.match(r"^b[0-9a-f]{6,}$", bid):
                    rd["books"][bid] = int(rd["books"].get(bid) or 0) + sec
                st["reading"] = rd
                save_stats(st)
                total = rd["total"]
            return self.json_out({"ok": True, "added": sec, "total": total})

        if path == "/api/notes":
            body = self.read_json()
            action = body.get("action") or "list"
            with LOCK:
                data = load_notes()
                if action == "add":
                    ent = {
                        "id": "n" + uuid.uuid4().hex[:12],
                        "book_id": str(body.get("book_id") or "")[:40],
                        "book_title": str(body.get("book_title") or "")[:80],
                        "chapter": max(0, int(body.get("chapter") or 0)),
                        "chapter_title": str(body.get("chapter_title") or "")[:80],
                        "para": max(0, int(body.get("para") or 0)),
                        "quote_en": str(body.get("quote_en") or "")[:2000],
                        "quote_zh": str(body.get("quote_zh") or "")[:2000],
                        "note": str(body.get("note") or "")[:20000],
                        "created_at": now(), "updated_at": now(),
                    }
                    data["items"].append(ent)
                    save_notes(data)
                    return self.json_out({"ok": True, "item": ent})
                if action == "update":
                    nid = str(body.get("id") or "")
                    ent = next((x for x in data["items"] if x.get("id") == nid), None)
                    if ent is None:
                        return self.error("笔记不存在", 404)
                    if "note" in body:
                        ent["note"] = str(body.get("note") or "")[:20000]
                    if "quote_en" in body:
                        ent["quote_en"] = str(body.get("quote_en") or "")[:2000]
                    if "quote_zh" in body:
                        ent["quote_zh"] = str(body.get("quote_zh") or "")[:2000]
                    ent["updated_at"] = now()
                    save_notes(data)
                    return self.json_out({"ok": True, "item": ent})
                if action == "delete":
                    nid = str(body.get("id") or "")
                    before = len(data["items"])
                    data["items"] = [x for x in data["items"] if x.get("id") != nid]
                    if len(data["items"]) != before:
                        save_notes(data)
                    return self.json_out({"ok": True, "count": len(data["items"])})
                if action == "save_book":
                    bid = str(body.get("book_id") or "")[:40]
                    if not bid:
                        return self.error("缺少书籍")
                    content = str(body.get("content") or "")[:100000]
                    if content.strip():
                        data["books"][bid] = {
                            "book_id": bid,
                            "book_title": str(body.get("book_title") or "")[:80],
                            "content": content,
                            "updated_at": now(),
                        }
                    else:
                        data["books"].pop(bid, None)
                    save_notes(data)
                    return self.json_out({"ok": True, "book_note": data["books"].get(bid)})
                if action == "delete_book":
                    bid = str(body.get("book_id") or "")
                    data["books"].pop(bid, None)
                    save_notes(data)
                    return self.json_out({"ok": True})
                return self.error("未知操作")

        if path == "/api/vocab":
            body = self.read_json()
            action = body.get("action") or "add"
            word = str(body.get("word") or "").strip().lower()[:60]
            if not word:
                return self.error("缺少单词")
            with LOCK:
                words = load_vocab()
                idx = next((i for i, w in enumerate(words) if w.get("word") == word), None)
                if action == "delete":
                    if idx is not None:
                        words.pop(idx)
                        save_vocab(words)
                        stats_on_vocab_change(word, saved=False)
                    return self.json_out({"ok": True, "count": len(words)})
                if action in ("add", "update"):
                    fam = body.get("familiarity")
                    if fam not in ("new", "fuzzy", "known"):
                        fam = None
                    created = False
                    if idx is None:
                        if action == "update":
                            return self.error("生词本里没有这个词", 404)
                        created = True
                        entry = {
                            "word": word,
                            "display": str(body.get("display") or word)[:60],
                            "phonetic": str(body.get("phonetic") or "")[:80],
                            "translation": str(body.get("translation") or "")[:2000],
                            "tags": [str(t) for t in (body.get("tags") or [])][:8],
                            "tag_names": [str(t) for t in (body.get("tag_names") or [])][:8],
                            "context_en": str(body.get("context_en") or "")[:800],
                            "context_zh": str(body.get("context_zh") or "")[:800],
                            "book_id": str(body.get("book_id") or ""),
                            "book_title": str(body.get("book_title") or ""),
                            "chapter": int(body.get("chapter") or 0),
                            "familiarity": fam or "new",
                            "added_at": now(), "updated_at": now(),
                            "review_count": 0, "wrong_count": 0,
                        }
                        words.append(entry)
                        idx = len(words) - 1
                    else:
                        entry = words[idx]
                        if fam:
                            entry["familiarity"] = fam
                        if body.get("context_en") and not entry.get("context_en"):
                            entry["context_en"] = str(body["context_en"])[:800]
                        if body.get("context_zh") and not entry.get("context_zh"):
                            entry["context_zh"] = str(body["context_zh"])[:800]
                        entry["updated_at"] = now()
                    if body.get("review"):
                        entry["review_count"] = int(entry.get("review_count") or 0) + 1
                        if fam == "new":
                            entry["wrong_count"] = int(entry.get("wrong_count") or 0) + 1
                    save_vocab(words)
                    stats_on_vocab_change(word, added=created, saved=True if created else None)
                    return self.json_out({"ok": True, "entry": entry, "count": len(words)})
                return self.error("未知操作")

        return self.error("Not found", 404)


def pick_port(preferred: int) -> int:
    import socket
    for p in range(preferred, preferred + 30):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", p))
                return p
            except OSError:
                continue
    raise RuntimeError("找不到可用端口")


def main():
    global DICT, DICT_COUNT, _FTS_WARMUP_STARTED
    args = sys.argv[1:]
    port = 8765
    for i, a in enumerate(args):
        if a == "--port" and i + 1 < len(args):
            port = int(args[i + 1])
        # 兼容旧参数：--no-browser 现在无作用（服务只给桌面窗口用，不会打开浏览器）
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    os.makedirs(BOOKS_DIR, exist_ok=True)
    if not os.path.exists(CONFIG_PATH):
        save_config(copy.deepcopy(DEFAULT_CONFIG))
    DICT = dict_service.Dictionary(DICT_PATH)
    try:
        DICT_COUNT = DICT.count()
    except Exception:  # noqa: BLE001
        DICT_COUNT = 0
    # 后台预热搜索索引（FTS 首次建表 / 增量同步），不阻塞服务启动和首次搜索
    _FTS_WARMUP_STARTED = True
    threading.Thread(target=_search_warmup, daemon=True).start()
    port = pick_port(port)
    httpd = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    httpd.daemon_threads = True
    url = f"http://127.0.0.1:{port}/"
    print("=" * 46)
    print("  小说精读器 本地服务已启动")
    print(f"  本地接口: {url}（仅供桌面窗口使用）")
    print(f"  数据目录: {DATA_DIR}")
    print("=" * 46)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n已退出")


if __name__ == "__main__":
    main()

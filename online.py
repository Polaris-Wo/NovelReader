# -*- coding: utf-8 -*-
"""公版书库在线搜索与抓取。

- 维基文库 zh.wikisource.org（MediaWiki API）：中文公版古典小说、史书等，走「翻译成英文」的精读流程
- Project Gutenberg（OPDS 目录 + 纯文本）：英文公版书，直接作为「英文原版」精读（不翻译）

只收录公有领域 / 开放许可的作品。两个来源的地址可用环境变量覆盖（方便测试 / 镜像）：
  NOVELREADER_WIKISOURCE_API  默认 https://zh.wikisource.org/w/api.php
  NOVELREADER_GUTENBERG_BASE  默认 https://www.gutenberg.org
"""
import html as html_lib
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request

import importer

UA = {"User-Agent": "NovelReader/1.2 (personal reading app)"}
WIKISOURCE_API = os.environ.get("NOVELREADER_WIKISOURCE_API") or "https://zh.wikisource.org/w/api.php"
GUTENBERG_BASE = (os.environ.get("NOVELREADER_GUTENBERG_BASE") or "https://www.gutenberg.org").rstrip("/")


class OnlineError(Exception):
    pass


def _http_get(url, timeout=20, max_bytes=12 * 1024 * 1024):
    req = urllib.request.Request(url, headers={**UA, "Accept": "*/*"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            data = r.read(max_bytes)
            ctype = r.headers.get("Content-Type", "") or ""
            final = r.geturl()
    except urllib.error.HTTPError as e:
        raise OnlineError(f"HTTP {e.code}")
    except urllib.error.URLError as e:
        raise OnlineError(f"连不上（{getattr(e, 'reason', e)}）")
    except Exception as e:  # noqa: BLE001
        raise OnlineError(str(e))
    return data, ctype, final


def _strip_tags(s) -> str:
    return re.sub(r"\s+", " ", html_lib.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


# ================= 维基文库 =================

def _ws_api(params: dict) -> dict:
    p = dict(params)
    p.update({"format": "json", "utf8": 1})
    url = WIKISOURCE_API + "?" + urllib.parse.urlencode(p)
    data, _ctype, _final = _http_get(url, timeout=25)
    try:
        return json.loads(data.decode("utf-8", "replace"))
    except ValueError:
        raise OnlineError("维基文库返回的不是 JSON")


def search_wikisource(q: str, limit: int = 10) -> list:
    j = _ws_api({"action": "query", "list": "search", "srsearch": q, "srlimit": limit, "srprop": "snippet|wordcount"})
    out = []
    for it in (j.get("query") or {}).get("search") or []:
        wc = int(it.get("wordcount") or 0)
        out.append({
            "source": "wikisource", "id": it.get("title", ""), "title": it.get("title", ""),
            "subtitle": (f"约 {wc:,} 词" if wc >= 50 else ""),
            "snippet": _strip_tags(it.get("snippet", ""))[:170], "lang": "zh",
        })
    return out


def wikisource_page(title: str):
    j = _ws_api({"action": "parse", "page": title, "prop": "text", "formatversion": 2, "redirects": 1})
    if "error" in j:
        raise OnlineError((j.get("error") or {}).get("info") or "页面不存在")
    p = j.get("parse") or {}
    return p.get("title") or title, p.get("text") or ""


def wikisource_subpages(title: str, html_text: str, work_paras: list) -> list:
    """找作品页下挂着的一回回子页面（形如 西遊記/第001回），用目录里的完整回目做标题。"""
    prefix = title.replace("_", " ").strip() + "/"
    links = re.findall(r'<a[^>]+href="(/wiki/[^"#?]+)"[^>]*>(.*?)</a>', html_text, re.S)
    seen, out = set(), []
    for href, label in links:
        if not href.startswith("/wiki/"):
            continue
        page = urllib.parse.unquote(href[len("/wiki/"):]).replace("_", " ").strip()
        if not page.startswith(prefix):
            continue
        if page in seen:
            continue
        seen.add(page)
        lbl = _strip_tags(label) or page.rsplit("/", 1)[-1]
        full = None
        for p in work_paras or []:
            if p.startswith(lbl) and lbl != p and len(p) <= len(lbl) + 44:
                full = p
                break
        out.append({"page": page, "title": (full or lbl)[:60]})
    return out


def fetch_wikisource(title: str) -> dict:
    """返回 {"title", "chapters":[{title, paragraphs}], "pending":[{title, page}]}。
    pending 非空表示这是一部多回作品，章节需要逐页下载。"""
    real_title, html_text = wikisource_page(title)
    art = importer.extract_article(html_text)
    subs = wikisource_subpages(real_title, html_text, art["paragraphs"])
    if len(subs) >= 2:
        return {"title": real_title, "chapters": [], "pending": subs}
    return {"title": real_title, "chapters": [{"title": real_title, "paragraphs": art["paragraphs"]}], "pending": []}


def fetch_wikisource_chapter(page: str) -> list:
    _t, html_text = wikisource_page(page)
    return importer.extract_article(html_text)["paragraphs"]


# ================= Project Gutenberg =================

def search_gutenberg(q: str, limit: int = 10) -> list:
    url = f"{GUTENBERG_BASE}/ebooks/search.opds/?" + urllib.parse.urlencode({"query": q})
    data, _ctype, _final = _http_get(url, timeout=25)
    raw = data.decode("utf-8", "replace")
    out = []
    for e in re.findall(r"<entry>(.*?)</entry>", raw, re.S):
        m = re.search(r"/ebooks/(\d+)\.opds", e)
        t = re.search(r"<title>(.*?)</title>", e, re.S)
        if not m or not t:
            continue
        author = ""
        c = re.search(r"<content[^>]*>(.*?)</content>", e, re.S) or re.search(r"<summary[^>]*>(.*?)</summary>", e, re.S)
        if c:
            author = _strip_tags(c.group(1))
        out.append({
            "source": "gutenberg", "id": m.group(1), "title": _strip_tags(t.group(1)),
            "subtitle": author, "snippet": "", "lang": "en",
        })
        if len(out) >= limit:
            break
    return out


def gutenberg_detail(gid: str) -> dict:
    data, _ctype, _final = _http_get(f"{GUTENBERG_BASE}/ebooks/{gid}.opds", timeout=25)
    raw = data.decode("utf-8", "replace")
    m = re.search(r"<dcterms:language>([^<]+)</dcterms:language>", raw)
    lang = (m.group(1).strip().lower() if m else "en")
    txt_url = None
    for tag in re.findall(r"<link\b[^>]*>", raw):
        tm = re.search(r'type="([^"]+)"', tag)
        hm = re.search(r'href="([^"]+)"', tag)
        if not tm or not hm:
            continue
        typ = tm.group(1).lower()
        if typ.startswith("text/plain"):
            if "utf-8" in typ or "charset" not in typ:
                txt_url = hm.group(1)
                break
            txt_url = txt_url or hm.group(1)
    if not txt_url:
        txt_url = f"{GUTENBERG_BASE}/ebooks/{gid}.txt.utf-8"
    t = re.search(r"<title>(.*?)</title>", raw, re.S)
    title = _strip_tags(t.group(1)) if t else f"Gutenberg {gid}"
    authors = [_strip_tags(x) for x in re.findall(r"<author>\s*<name>(.*?)</name>", raw, re.S)]
    authors = [x for x in authors if x and x.lower() != "project gutenberg"]
    author = authors[0] if authors else ""
    if author and " by " in title:
        title = title.split(" by ")[0].strip()
    return {"title": title or f"Gutenberg {gid}", "author": author, "lang": lang, "text_url": txt_url}


_GUT_CHAP_RE = re.compile(r"^\s{0,3}(?:CHAPTER|Chapter|CHAP\.|BOOK|Book|PART|Part)\s+(?:[IVXLCDM]+|\d+|[A-Za-z]+)\b[^\n]{0,70}$")


def _text_to_paragraphs(lines: list) -> list:
    paras, cur = [], []

    def flush():
        nonlocal cur
        if cur:
            s = " ".join(" ".join(x.split()) for x in cur if x.strip()).strip()
            if s:
                paras.append(s)
        cur = []

    for ln in lines:
        if ln.strip() == "":
            flush()
        else:
            cur.append(ln)
    flush()
    return paras


def parse_gutenberg_text(text: str) -> list:
    """把 Gutenberg 纯文本切成 [{title, paragraphs}]：去许可头尾、按 CHAPTER/BOOK 标题分章、空行分段。"""
    t = (text or "").replace("\r\n", "\n").replace("\r", "\n").replace("\ufeff", "")
    m = re.search(r"\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK.*?\*\*\*", t, re.I)
    if m:
        t = t[m.end():]
    m = re.search(r"\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK", t, re.I)
    if m:
        t = t[:m.start()]
    lines = t.split("\n")
    heads = [i for i, ln in enumerate(lines) if _GUT_CHAP_RE.match(ln)]
    chapters = []
    if len(heads) >= 2:
        for k, hi in enumerate(heads):
            end = heads[k + 1] if k + 1 < len(heads) else len(lines)
            head = " ".join(lines[hi].split())[:80].strip(" .:-—")
            body_start = hi + 1
            # 标题行后面紧跟的短行（如 "Down the Rabbit-Hole"）当作回目副标题，并入章节标题
            j = hi + 1
            blanks = 0
            while j < end and blanks <= 2:
                cand = lines[j].strip()
                if not cand:
                    blanks += 1
                    j += 1
                    continue
                if (blanks <= 1 and len(cand) <= 60 and not cand.endswith((".", "。", "!", "?", "”", '"', "’"))
                        and not cand.startswith(("“", "\"", "‘", "'", "[", "(", "—"))):
                    head = (head + " " + " ".join(cand.split()))[:90]
                    body_start = j + 1
                break
            paras = _text_to_paragraphs(lines[body_start:end])
            if sum(len(p) for p in paras) < 40:
                continue  # 目录里的章节行（后面没有正文），跳过
            chapters.append({"title": head or f"Chapter {len(chapters) + 1}", "paragraphs": paras})
    if not chapters:
        paras = _text_to_paragraphs(lines)
        if paras:
            chapters = [{"title": "Full Text", "paragraphs": paras}]
    return chapters


def fetch_gutenberg(gid: str) -> dict:
    det = gutenberg_detail(gid)
    data, _ctype, _final = _http_get(det["text_url"], timeout=40, max_bytes=12 * 1024 * 1024)
    text = None
    for enc in ("utf-8-sig", "utf-8"):
        try:
            text = data.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        text = data.decode("cp1252", errors="replace")
    chapters = parse_gutenberg_text(text)
    if not chapters:
        raise OnlineError("没有解析出正文内容")
    return {"title": det["title"], "author": det["author"], "lang": "en" if det["lang"].startswith("en") else "zh", "chapters": chapters}

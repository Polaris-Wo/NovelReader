# -*- coding: utf-8 -*-
"""本地词典查询 + 考纲难度判定（基于 ECDICT）。

每个单词返回：
  level:  "in"      考纲内（或高频基础词 / 牛津 3000）
          "beyond"  超纲词（大纲外、且不常用）→ 阅读时带中文注释
          "unknown" 词典里查不到（多半是人名、自造词）
  target: 是否属于本次考纲的"目标词"（比低一级考试多出来的那部分词）
"""
import collections
import os
import re
import sqlite3
import threading

EXAM_ORDER = ["gk", "cet4", "cet6", "ky", "ielts", "toefl"]

EXAMS = {
    "gk": {
        "name": "高考",
        "tags": ["zk", "gk"],
        "lower": ["zk"],
        "target": ["gk"],
        "desc": "约 3500 词（初中 + 高中课标）",
        "hint": "词汇量约 3500（初中 + 高中课标词汇），句式以简单句、并列句和基础从句（定语从句、状语从句、宾语从句）为主，时态以常见时态为主。",
    },
    "cet4": {
        "name": "四级",
        "tags": ["zk", "gk", "cet4"],
        "lower": ["zk", "gk"],
        "target": ["cet4"],
        "desc": "约 4500 词（高中 + 四级新增）",
        "hint": "词汇量约 4500（高中课标 + 大学英语四级词汇），可使用常见的定语从句、状语从句、名词性从句和并列结构，避免生僻词。",
    },
    "cet6": {
        "name": "六级",
        "tags": ["zk", "gk", "cet4", "cet6"],
        "lower": ["zk", "gk", "cet4"],
        "target": ["cet6"],
        "desc": "约 6000 词（四级 + 六级新增）",
        "hint": "词汇量约 6000（四级 + 六级词汇），句式可以更丰富（非谓语动词、倒装、强调句、较长的复合句），但整体仍以清楚易懂为准。",
    },
    "ky": {
        "name": "考研",
        "tags": ["zk", "gk", "cet4", "cet6", "ky"],
        "lower": ["zk", "gk", "cet4", "cet6"],
        "target": ["ky"],
        "desc": "约 5500 词（考研英语大纲词汇）",
        "hint": "词汇量约 5500（考研英语大纲词汇），允许出现考研阅读中常见的抽象名词、熟词生义和较长的复合句，但要保证上下文能帮助理解。",
    },
    "ielts": {
        "name": "雅思",
        "tags": ["zk", "gk", "cet4", "cet6", "ielts"],
        "lower": ["zk", "gk", "cet4", "cet6"],
        "target": ["ielts"],
        "desc": "约 6000–7000 词（含雅思生活与学术词汇）",
        "hint": "词汇量约 6000–7000，可使用雅思常见的生活场景词汇和基础学术词汇，表达自然地道，句式多样但清晰。",
    },
    "toefl": {
        "name": "托福",
        "tags": ["zk", "gk", "cet4", "cet6", "toefl"],
        "lower": ["zk", "gk", "cet4", "cet6"],
        "target": ["toefl"],
        "desc": "约 8000 词（含托福学术词汇）",
        "hint": "词汇量约 8000，可使用托福常见的学术词汇（自然科学、人文社科话题相关）和较复杂的句式，表达准确、正式。",
    },
}

TAG_NAMES = {
    "zk": "中考", "gk": "高考", "cet4": "四级", "cet6": "六级",
    "ky": "考研", "ielts": "雅思", "toefl": "托福", "gre": "GRE",
}
TAG_ORDER = ["zk", "gk", "cet4", "cet6", "ky", "ielts", "toefl", "gre"]

BASIC_FREQ = 2500          # 词频排名前 2500 视为基础词，不算超纲
_POS_RE = re.compile(r"^(?:[a-z]{1,5}\.\s*)+", re.I)
_CJK_RE = re.compile(r"[\u4e00-\u9fff]")
_CONTRACTION_SPECIAL = {"won't": "will", "can't": "can", "shan't": "shall"}
_CONTRACTION_RE = re.compile(r"^([a-z]+)'(?:s|re|ve|ll|d|m)$")


def _contraction_base(w: str):
    """couldn't → could；wasn't → was；it's → it；返回 (base, 是否缩略形式)。"""
    if "'" not in w:
        return None, False
    if w.endswith("n't"):
        return _CONTRACTION_SPECIAL.get(w, w[:-3]), True
    m = _CONTRACTION_RE.match(w)
    if m:
        return m.group(1), True
    return None, False


def _clean_multiline(text: str) -> str:
    return (text or "").strip().replace("\\r\\n", "\n").replace("\\n", "\n").replace("\r\n", "\n")


def make_gloss(translation: str) -> str:
    """把 ECDICT 的长释义压成一小段行间注释，例如 'adv. 不情愿地, 勉强地' -> '不情愿地；勉强地'。"""
    if not translation:
        return ""
    for line in translation.replace("\\n", "\n").split("\n"):
        line = line.strip()
        if not line or line.startswith("[") or line.startswith("网络"):
            continue
        line = _POS_RE.sub("", line).strip()
        if not _CJK_RE.search(line):
            continue
        senses = [s.strip() for s in re.split(r"[,，;；]", line) if s.strip()]
        out = "；".join(senses[:2])
        if len(out) > 16:
            out = out[:15] + "…"
        return out
    return ""


class Dictionary:
    def __init__(self, path: str):
        self.path = path
        self._local = threading.local()
        self._cache = collections.OrderedDict()
        self._cache_lock = threading.Lock()
        try:
            self._cache_limit = max(0, int(os.environ.get("NOVELREADER_DICT_CACHE") or 20000))
        except ValueError:
            self._cache_limit = 20000

    def _cache_get(self, key):
        if self._cache_limit <= 0:
            return None
        with self._cache_lock:
            val = self._cache.get(key)
            if val is not None:
                self._cache.move_to_end(key)
            return val

    def _cache_put(self, key, val):
        if self._cache_limit <= 0:
            return
        with self._cache_lock:
            self._cache[key] = val
            self._cache.move_to_end(key)
            while len(self._cache) > self._cache_limit:
                self._cache.popitem(last=False)

    def _conn(self) -> sqlite3.Connection:
        conn = getattr(self._local, "conn", None)
        if conn is None:
            conn = sqlite3.connect(self.path)
            conn.row_factory = sqlite3.Row
            self._local.conn = conn
        return conn

    def _row(self, word: str):
        return self._conn().execute(
            "SELECT word, phonetic, translation, definition, tag, frq, bnc, exchange, collins, oxford "
            "FROM dict WHERE word = ?", (word,)
        ).fetchone()

    def _lemma(self, word: str):
        r = self._conn().execute("SELECT lemma FROM forms WHERE form = ?", (word,)).fetchone()
        return r["lemma"] if r else None

    def count(self) -> int:
        return self._conn().execute("SELECT COUNT(*) FROM dict").fetchone()[0]

    def lookup(self, raw_word: str, exam_key: str) -> dict:
        w = re.sub(r"\s+", " ", (raw_word or "").strip().lower().replace("’", "'"))
        exam_key = exam_key if exam_key in EXAMS else "cet4"
        ckey = (exam_key, w)
        cached = self._cache_get(ckey)
        if cached is not None:
            return cached
        exam = EXAMS[exam_key]
        is_phrase = " " in w
        row = self._row(w)
        lemma = None
        is_contraction = False
        if is_phrase:
            lemma = None
        else:
            if row is not None:
                for part in (row["exchange"] or "").split("/"):
                    if part.startswith("0:"):
                        lemma = part[2:].strip().lower()
                        break
            # 行里没写原形时，再查 forms 表（was → be 等；之前只在查不到整行时才查）
            if not lemma:
                lemma = self._lemma(w)
            # 缩略形式（couldn't / wasn't / it's …）：按展开后的词判定难度
            if not lemma:
                cb, is_c = _contraction_base(w)
                if is_c and cb and cb != w:
                    is_contraction = True
                    lemma = self._lemma(cb)
                    if not lemma:
                        rb = self._row(cb)
                        if rb is not None:
                            for part in (rb["exchange"] or "").split("/"):
                                if part.startswith("0:"):
                                    lemma = part[2:].strip().lower()
                                    break
                    if not lemma:
                        lemma = cb

        base = row
        if lemma and lemma != w:
            base = self._row(lemma) or row

        if base is None and row is None:
            res = {"word": w, "found": False, "phrase": is_phrase, "level": "unknown", "target": False,
                   "tags": [], "tag_names": [], "lemma": None, "phonetic": "",
                   "translation": "", "definition": "", "gloss": "", "frq": 0}
            self._cache_put(ckey, res)
            return res

        # 缩略形式优先用自己那一行的释义（couldn't → (=could not)不能），普通词形变化优先用原形释义
        tr_order = (row, base) if is_contraction else (base, row)
        tr = ""
        for r in tr_order:
            if r is not None and (r["translation"] or "").strip():
                # ECDICT 的释义里词性分行是字面量的 \n（反斜杠+n），统一转成真实换行
                tr = _clean_multiline(r["translation"])
                break
        definition = ""
        for r in tr_order:
            if r is not None and (r["definition"] or "").strip():
                definition = _clean_multiline(r["definition"])
                break
        phonetic = ""
        for r in (row, base):
            if r is not None and (r["phonetic"] or "").strip():
                phonetic = r["phonetic"].strip()
                break
        tag_str = (base["tag"] if base is not None else "") or ""
        tags = [t for t in tag_str.split() if t]
        frq_vals = [v for v in ((base["frq"] if base is not None else 0) or 0,
                                (base["bnc"] if base is not None else 0) or 0) if v and v > 0]
        frq = min(frq_vals) if frq_vals else 0
        oxford = bool(base["oxford"]) if base is not None else False

        # --- 难度判定 ---
        allowed = set(exam["tags"])
        target_tags = set(exam["target"])
        lower = set(exam["lower"])
        tagset = set(tags)
        in_syllabus = bool(tagset & allowed)
        is_target = bool(tagset & target_tags) and not bool(tagset & lower)
        is_basic = (0 < frq <= BASIC_FREQ) or oxford
        if is_phrase:
            level = "phrase"
        elif in_syllabus or is_basic:
            level = "in"
        elif tr:
            level = "beyond"
        else:
            level = "unknown"

        res = {
            "word": w,
            "found": True,
            "phrase": is_phrase,
            "lemma": None if is_contraction else (lemma if lemma and lemma != w else None),
            "phonetic": phonetic,
            "translation": tr,
            "definition": definition,
            "gloss": make_gloss(tr),
            "tags": [t for t in TAG_ORDER if t in tagset],
            "tag_names": [TAG_NAMES[t] for t in TAG_ORDER if t in tagset],
            "level": level,
            "target": is_target,
            "frq": frq,
        }
        self._cache_put(ckey, res)
        return res


def public_exams():
    return [{"key": k, "name": EXAMS[k]["name"], "desc": EXAMS[k]["desc"]} for k in EXAM_ORDER]

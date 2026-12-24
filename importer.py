# -*- coding: utf-8 -*-
"""把 txt / md / epub 解析成 [{title, paragraphs}] 章节列表。"""
import html as html_lib
import io
import os
import posixpath
import re
import zipfile
from html.parser import HTMLParser
from urllib.parse import unquote
from xml.etree import ElementTree as ET

MAX_CHAPTER_CHARS = 6000          # txt 没法分章时，每节大约这么多字

CH_HEAD_RE = re.compile(
    r"^\s{0,4}("
    r"第[0-9０-９零〇一二两三四五六七八九十百千万]+[章回节卷集部篇篇][^\n]{0,40}"
    r"|序章[^\n]{0,30}|序言[^\n]{0,30}|楔子[^\n]{0,30}|引子[^\n]{0,30}|前言[^\n]{0,30}"
    r"|尾声[^\n]{0,30}|后记[^\n]{0,30}|番外[^\n]{0,40}"
    r"|(?:Chapter|CHAPTER)\s+\d+[^\n]{0,50}"
    r")\s*$"
)

CN_NUM = {"零": 0, "〇": 0, "一": 1, "二": 2, "两": 2, "三": 3, "四": 4, "五": 5,
          "六": 6, "七": 7, "八": 8, "九": 9}
CN_UNIT = {"十": 10, "百": 100, "千": 1000, "万": 10000}


def decode_bytes(data: bytes) -> str:
    if data.startswith(b"\xff\xfe") or data.startswith(b"\xfe\xff"):
        try:
            return data.decode("utf-16")
        except UnicodeDecodeError:
            pass
    for enc in ("utf-8-sig", "utf-8", "gb18030", "big5"):
        try:
            return data.decode(enc)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="replace")


def cn_to_int(s: str) -> int:
    """把 '一百二十三' / '12' 转成整数；无法解析时返回 0。"""
    s = s.strip()
    if s.isdigit():
        return int(s)
    total, num = 0, 0
    for ch in s:
        if ch in CN_NUM:
            num = CN_NUM[ch]
        elif ch in CN_UNIT:
            unit = CN_UNIT[ch]
            if num == 0:
                num = 1
            total += num * unit
            num = 0
        else:
            return 0
    return total + num


def _clean_line(line: str) -> str:
    line = line.replace("\u3000", " ").replace("\ufeff", "").replace("\u200b", "").replace("\xa0", " ")
    return line.strip()


def lines_to_paragraphs(lines) -> list:
    out = []
    for ln in lines:
        ln = _clean_line(ln)
        if ln:
            out.append(ln)
    return out


def split_by_length(paragraphs: list, title_prefix: str = "第{}节") -> list:
    chapters, cur, size = [], [], 0
    for p in paragraphs:
        cur.append(p)
        size += len(p)
        if size >= MAX_CHAPTER_CHARS:
            chapters.append(cur)
            cur, size = [], 0
    if cur:
        chapters.append(cur)
    return [{"title": title_prefix.format(i + 1), "paragraphs": ps} for i, ps in enumerate(chapters)]


def split_text_into_chapters(text: str) -> list:
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    heads = [i for i, ln in enumerate(lines) if CH_HEAD_RE.match(ln)]
    if len(heads) == 0:
        paras = lines_to_paragraphs(lines)
        return split_by_length(paras) if paras else []
    chapters = []
    pre = lines_to_paragraphs(lines[: heads[0]])
    if sum(len(p) for p in pre) >= 60:
        chapters.append({"title": "前言", "paragraphs": pre})
    for n, start in enumerate(heads):
        end = heads[n + 1] if n + 1 < len(heads) else len(lines)
        title = _clean_line(lines[start])[:60]
        paras = lines_to_paragraphs(lines[start + 1:end])
        if paras:
            chapters.append({"title": title, "paragraphs": paras})
    return chapters


def parse_txt(data: bytes, filename: str) -> dict:
    text = decode_bytes(data)
    chapters = split_text_into_chapters(text)
    title = os.path.splitext(os.path.basename(filename))[0]
    return {"title": title, "author": "", "chapters": chapters}


MD_LINK_RE = re.compile(r"!?\[([^\]]*)\]\([^)]*\)")
MD_EMPH_RE = re.compile(r"(\*\*|__|\*|_|~~|`)")
HTML_TAG_RE = re.compile(r"<[^>]+>")


def strip_markdown(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    out = []
    in_code = False
    for ln in text.split("\n"):
        if ln.strip().startswith("```"):
            in_code = not in_code
            continue
        if in_code:
            continue
        ln = re.sub(r"^\s{0,3}#{1,6}\s*", "", ln)
        ln = re.sub(r"^\s{0,3}>\s?", "", ln)
        ln = re.sub(r"^\s{0,3}[-*+]\s+", "", ln)
        ln = MD_LINK_RE.sub(r"\1", ln)
        ln = MD_EMPH_RE.sub("", ln)
        ln = HTML_TAG_RE.sub("", ln)
        out.append(ln)
    return "\n".join(out)


def _chapter_no(name: str) -> int:
    m = re.search(r"第\s*([0-9零〇一二两三四五六七八九十百千万]+)\s*[章回节卷集部篇]", name)
    if m:
        return cn_to_int(m.group(1))
    m = re.search(r"(\d+)", name)
    if m:
        return int(m.group(1))
    return 0


def parse_md(files: list) -> dict:
    """files: [(相对路径或文件名, bytes)]。多个 md 视为同一本书的多个章节；单个 md 按文本分章。"""
    if len(files) == 1:
        name, data = files[0]
        text = strip_markdown(decode_bytes(data))
        chapters = split_text_into_chapters(text)
        title = os.path.splitext(os.path.basename(name))[0]
        return {"title": title, "author": "", "chapters": chapters}

    def key(item):
        p = item[0].replace("\\", "/")
        base = os.path.basename(p)
        return (_chapter_no(base), base)

    files = sorted(files, key=key)
    chapters = []
    for name, data in files:
        base = os.path.splitext(os.path.basename(name.replace("\\", "/")))[0]
        paras = lines_to_paragraphs(strip_markdown(decode_bytes(data)).split("\n"))
        if not paras:
            continue
        # 如果正文第一行就是章节标题，去掉重复
        if paras and paras[0].lstrip("# ").strip() == base.strip():
            paras = paras[1:]
        if paras:
            chapters.append({"title": base[:60], "paragraphs": paras})
    # 用共同目录名作书名
    dirs = {os.path.dirname(p.replace("\\", "/")) for p, _ in files}
    title = ""
    if len(dirs) == 1:
        d = dirs.pop()
        if d:
            title = os.path.basename(d)
    if not title:
        title = "未命名书籍"
    return {"title": title, "author": "", "chapters": chapters}


# ---------------- 网页文章正文提取 ----------------

ARTICLE_SKIP = {"script", "style", "noscript", "svg", "nav", "footer", "header", "aside", "form",
                "button", "select", "iframe", "template", "canvas", "dialog", "menu", "head", "figure", "figcaption"}
ARTICLE_BLOCKS = {"p", "li", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6", "pre", "td", "th",
                  "div", "section", "article", "main"}
HEAD_TAGS_A = {"h1", "h2", "h3", "h4", "h5", "h6"}
_NOISE_RE = re.compile(r"^(分享到|分享|收藏|打印|关闭|返回顶部|上一篇|下一篇|相关阅读|相关文章|广告|责任编辑|本文来源|来源[:：]|原标题|点击|扫描|微信|扫一扫|登录|注册|评论|热门推荐|猜你喜欢|网友评论|延伸阅读)")


class _ArticleParser(HTMLParser):
    """把网页正文切成文本块：记录每个文本块所在的块级标签（p / div / h1 …），跳过导航、页脚、脚本等。"""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.skip = 0
        self.stack = []          # 当前打开的块级标签
        self.buf = []
        self.blocks = []         # (tag, text)
        self.first_h1 = ""

    def _flush(self):
        txt = " ".join("".join(self.buf).split())
        self.buf = []
        if not txt:
            return
        tag = self.stack[-1] if self.stack else "p"
        if tag in HEAD_TAGS_A:
            if tag == "h1" and not self.first_h1 and len(txt) >= 2:
                self.first_h1 = txt
            self.blocks.append((tag, txt))
        else:
            self.blocks.append((tag, txt))

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        if tag in ARTICLE_SKIP:
            self.skip += 1
            return
        if self.skip:
            return
        if tag == "br" or tag == "hr":
            self._flush()
        elif tag in ARTICLE_BLOCKS:
            self._flush()
            self.stack.append(tag)

    def handle_startendtag(self, tag, attrs):
        if tag.lower() in ("br", "hr"):
            self._flush()

    def handle_endtag(self, tag):
        tag = tag.lower()
        if tag in ARTICLE_SKIP:
            self.skip = max(0, self.skip - 1)
            return
        if self.skip:
            return
        if tag in ARTICLE_BLOCKS:
            self._flush()
            if self.stack:
                if self.stack[-1] == tag:
                    self.stack.pop()
                elif tag in self.stack:
                    # 容错：HTML 没闭合好，弹到最近的同名标签
                    while self.stack and self.stack[-1] != tag:
                        self.stack.pop()
                    if self.stack:
                        self.stack.pop()

    def handle_data(self, data):
        if self.skip:
            return
        self.buf.append(data)


def extract_article(html_text: str) -> dict:
    """从网页 HTML 提取正文段落。返回 {title, h1, paragraphs}。"""
    m = re.search(r"<title[^>]*>(.*?)</title>", html_text or "", re.S | re.I)
    doc_title = ""
    if m:
        doc_title = html_lib.unescape(re.sub(r"<[^>]+>", "", m.group(1)))
        doc_title = re.sub(r"\s+", " ", doc_title).strip()
    parser = _ArticleParser()
    try:
        parser.feed(html_text or "")
        parser.close()
    except Exception:
        pass
    parser._flush()
    blocks = parser.blocks
    h1 = parser.first_h1.strip()

    def ok(t):
        return len(t) >= 2 and not _NOISE_RE.match(t)

    ps = [t for tag, t in blocks if tag == "p" and len(t) >= 8 and ok(t)]
    if sum(len(x) for x in ps) >= 120:
        paras = ps
    else:
        # 不少中文站点把正文放在 <div> + <br> 里
        paras = [t for tag, t in blocks
                 if tag in ("p", "div", "li", "blockquote", "pre", "td", "section", "article", "main")
                 and len(t) >= 12 and t != h1 and ok(t)]
    out = []
    for t in paras:
        if not out or out[-1] != t:
            out.append(t)
    return {"title": doc_title, "h1": h1, "paragraphs": out}


# ---------------- EPUB ----------------

BLOCK_TAGS = {"p", "div", "section", "article", "blockquote", "li", "ul", "ol", "tr", "td", "th",
              "table", "h1", "h2", "h3", "h4", "h5", "h6", "br", "hr", "pre", "figcaption", "header", "footer"}
SKIP_TAGS = {"script", "style", "head", "title", "svg", "noscript"}
HEAD_TAGS = {"h1", "h2", "h3"}


class _HTMLText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.paras = []
        self.buf = []
        self.skip = 0
        self.in_body = False
        self.has_body = False
        self.heading = None
        self.in_heading = None

    def _flush(self):
        txt = " ".join("".join(self.buf).split())
        self.buf = []
        if txt:
            self.paras.append(txt)

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        if tag == "body":
            self.in_body = True
            self.has_body = True
            return
        if tag in SKIP_TAGS:
            self.skip += 1
            return
        if tag in BLOCK_TAGS:
            self._flush()
            if tag in HEAD_TAGS and self.in_heading is None:
                self.in_heading = tag

    def handle_startendtag(self, tag, attrs):
        if tag.lower() in ("br", "hr"):
            self._flush()

    def handle_endtag(self, tag):
        tag = tag.lower()
        if tag in SKIP_TAGS:
            self.skip = max(0, self.skip - 1)
            return
        if tag in BLOCK_TAGS:
            if tag in HEAD_TAGS and self.in_heading == tag:
                txt = " ".join("".join(self.buf).split())
                self.in_heading = None
                if txt and self.heading is None:
                    self.heading = txt
                    self.buf = []
                    return
            self._flush()

    def handle_data(self, data):
        if self.skip:
            return
        if self.has_body and not self.in_body:
            return
        self.buf.append(data)

    def result(self):
        self._flush()
        return self.paras, self.heading


def html_to_paragraphs(html: str):
    p = _HTMLText()
    try:
        p.feed(html)
        p.close()
    except Exception:
        pass
    return p.result()


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1] if "}" in tag else tag


def _find(zf: zipfile.ZipFile, path: str):
    """在 zip 里按路径找文件（大小写不敏感、兼容 URL 编码）。"""
    names = zf.namelist()
    if path in names:
        return path
    target = path.lower()
    for n in names:
        if n.lower() == target:
            return n
    dec = unquote(path)
    if dec in names:
        return dec
    for n in names:
        if n.lower() == dec.lower():
            return n
    return None


def _read_text(zf: zipfile.ZipFile, name: str) -> str:
    raw = zf.read(name)
    return decode_bytes(raw)


def parse_epub(data: bytes, filename: str) -> dict:
    zf = zipfile.ZipFile(io.BytesIO(data))
    container_name = _find(zf, "META-INF/container.xml")
    opf_path = None
    if container_name:
        try:
            root = ET.fromstring(zf.read(container_name))
            for el in root.iter():
                if _local(el.tag) == "rootfile":
                    opf_path = el.attrib.get("full-path")
                    if opf_path:
                        break
        except ET.ParseError:
            pass
    if not opf_path:
        for n in zf.namelist():
            if n.lower().endswith(".opf"):
                opf_path = n
                break
    if not opf_path:
        raise ValueError("无法解析 EPUB：找不到 OPF 文件")
    actual_opf = _find(zf, opf_path) or opf_path
    opf_dir = posixpath.dirname(actual_opf)
    opf = ET.fromstring(zf.read(actual_opf))

    title, author = "", ""
    manifest, spine, ncx_id = {}, [], None
    for el in opf.iter():
        tag = _local(el.tag)
        if tag == "title" and not title:
            title = (el.text or "").strip()
        elif tag == "creator" and not author:
            author = (el.text or "").strip()
        elif tag == "item":
            manifest[el.attrib.get("id", "")] = {
                "href": el.attrib.get("href", ""),
                "type": el.attrib.get("media-type", ""),
                "props": el.attrib.get("properties", ""),
            }
        elif tag == "spine":
            ncx_id = el.attrib.get("toc")
        elif tag == "itemref":
            spine.append(el.attrib.get("idref", ""))

    def resolve(href: str) -> str:
        href = href.split("#")[0]
        return posixpath.normpath(posixpath.join(opf_dir, unquote(href))) if opf_dir else unquote(href)

    # 目录标题（NCX 或 nav）
    toc_titles = {}
    for iid, it in manifest.items():
        if it["type"] == "application/x-dtbncx+xml" or iid == ncx_id:
            p = _find(zf, resolve(it["href"]))
            if not p:
                continue
            try:
                ncx = ET.fromstring(zf.read(p))
                for el in ncx.iter():
                    if _local(el.tag) == "navPoint":
                        label, src = "", ""
                        for ch in el.iter():
                            if _local(ch.tag) == "text" and not label:
                                label = (ch.text or "").strip()
                            elif _local(ch.tag) == "content":
                                src = ch.attrib.get("src", "")
                        if src:
                            key = posixpath.normpath(posixpath.join(posixpath.dirname(p), unquote(src.split("#")[0])))
                            toc_titles[key.lower()] = label
            except Exception:
                pass

    chapters = []
    for idref in spine:
        it = manifest.get(idref)
        if not it:
            continue
        if "html" not in it["type"] and "xml" not in it["type"] and not it["href"].lower().endswith((".xhtml", ".html", ".htm", ".xml")):
            continue
        p = _find(zf, resolve(it["href"]))
        if not p:
            continue
        paras, heading = html_to_paragraphs(_read_text(zf, p))
        if not paras:
            continue
        total = sum(len(x) for x in paras)
        is_nav = "nav" in (it.get("props") or "").split()
        if is_nav or total < 4:
            continue
        idx = len(chapters) + 1
        ch_title = heading or toc_titles.get(p.lower()) or toc_titles.get(resolve(it["href"]).lower()) or f"第{idx}章"
        chapters.append({"title": ch_title[:80], "paragraphs": paras})

    if not title:
        title = os.path.splitext(os.path.basename(filename))[0]
    return {"title": title, "author": author, "chapters": chapters}


def parse_upload(files: list) -> dict:
    """files: [(name, path_or_none, bytes)] -> 一本书。"""
    if not files:
        raise ValueError("没有收到文件")
    # 多个 md 合并成一本书
    if len(files) > 1 and all(f[0].lower().endswith((".md", ".markdown", ".txt")) for f in files):
        paths = [(f[1] or f[0], f[2]) for f in files]
        if any(f[0].lower().endswith(".md") for f in files):
            return parse_md(paths)
        # 多个 txt：按文件名排序，各当一个章节
        return parse_md(paths)
    name, path, data = files[0]
    low = name.lower()
    if low.endswith(".epub"):
        return parse_epub(data, name)
    if low.endswith((".md", ".markdown")):
        return parse_md([(path or name, data)])
    if low.endswith(".txt"):
        return parse_txt(data, name)
    raise ValueError("只支持 .txt / .md / .epub 文件")

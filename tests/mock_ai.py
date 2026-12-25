# -*- coding: utf-8 -*-
"""测试用的假 OpenAI 兼容接口。用法: python tests/mock_ai.py <port> [key]"""
import json
import re
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

KEY = sys.argv[2] if len(sys.argv) > 2 else "test-key"

TEMPLATES = [
    "After all, Lin Feng held the old logbook and whispered reluctantly. The System gave him a vivid task, and he could not abandon it.",
    "A faint golden light shone over the quiet mountain. He stared at the floating words and took a deep breath.",
    "The wind moved through the trees. Somewhere in the distance, a calm voice called his name.",
]


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _send(self, code, body, ctype):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _ws(self, path, query):
        if path == "/ws_api":
            action = (query.get("action") or [""])[0]
            if action == "query":
                payload = {"query": {"search": [
                    {"title": "測試作品", "wordcount": 1, "snippet": "一部<class=\"searchmatch\">測試</class>用的多回作品"},
                    {"title": "單頁文章", "wordcount": 320, "snippet": "一篇<searchmatch>測試</searchmatch>用的單頁文章"},
                ]}}
                return self._send(200, json.dumps(payload, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")
            if action == "parse":
                page = (query.get("page") or [""])[0]
                html_pages = {
                    "測試作品": '<div class="mw-parser-output"><p>第一回 開天闢地 萬物初始</p><p>第二回 風雲再起 波瀾壯闊</p>'
                                '<a href="/wiki/%E6%B8%AC%E8%A9%A6%E4%BD%9C%E5%93%81/%E7%AC%AC001%E5%9B%9E">第一回</a>'
                                '<a href="/wiki/%E6%B8%AC%E8%A9%A6%E4%BD%9C%E5%93%81/%E7%AC%AC002%E5%9B%9E">第二回</a></div>',
                    "測試作品/第001回": '<html><body><div class="mw-parser-output"><p>第一章正文内容，足够长的一段中文测试文字，用来验证章节下载是否正常。</p><p>第一章第二段内容，同样足够长，可以当作一段正文。</p></div></body></html>',
                    "測試作品/第002回": '<html><body><div class="mw-parser-output"><p>第二章正文内容，故事继续往下发展，一切都很顺利。</p><p>第二章第二段内容，作为结尾。</p></div></body></html>',
                    "單頁文章": '<html><body><div class="mw-parser-output"><p>这是一篇单页文章的第一段正文，长度足够成为一个段落。</p><p>这是单页文章的第二段正文，内容也比较完整。</p></div></body></html>',
                }
                if page in html_pages:
                    return self._send(200, json.dumps({"parse": {"title": page, "text": html_pages[page]}}, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")
                return self._send(200, json.dumps({"error": {"info": "页面不存在"}}, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")
        return self._send(404, b"not found", "text/plain")

    def _gt(self, path, query):
        if path == "/gutenberg/ebooks/search.opds/":
            xml = ('<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom">'
                   '<title>Books: alice</title>'
                   '<entry><id>https://www.gutenberg.org/ebooks/11.opds</id><title>Alice\'s Adventures in Wonderland</title><content type="text">Lewis Carroll</content></entry>'
                   '</feed>')
            return self._send(200, xml.encode("utf-8"), "application/atom+xml; charset=utf-8")
        if path == "/gutenberg/ebooks/11.opds":
            base = f"http://{self.headers.get('Host')}/gutenberg"
            xml = ('<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:dcterms="http://purl.org/dc/terms/">'
                   '<title>Alice\'s Adventures in Wonderland by Lewis Carroll</title>'
                   '<author><name>Project Gutenberg</name></author>'
                   '<dcterms:language>en</dcterms:language>'
                   '<entry><title>Alice\'s Adventures in Wonderland</title><author><name>Carroll, Lewis</name></author>'
                   f'<link type="text/plain; charset=utf-8" rel="http://opds-spec.org/acquisition" href="{base}/11.txt"/>'
                   '</entry></feed>')
            return self._send(200, xml.encode("utf-8"), "application/atom+xml; charset=utf-8")
        if path == "/gutenberg/11.txt":
            txt = ("The Project Gutenberg eBook of Alice\n\n"
                   "*** START OF THE PROJECT GUTENBERG EBOOK ALICE\'S ADVENTURES IN WONDERLAND ***\n\n"
                   "Contents\n\n CHAPTER I.     Down the Rabbit-Hole\n CHAPTER II.    The Pool of Tears\n\n\n"
                   "CHAPTER I.\n\nDown the Rabbit-Hole\n\n"
                   "Alice was beginning to get very tired of sitting by her sister on the bank, and of having nothing to do.\n\n"
                   "So she was considering in her own mind whether the pleasure of making a daisy-chain would be worth the trouble.\n\n"
                   "CHAPTER II.\n\nThe Pool of Tears\n\n"
                   "Curiouser and curiouser! cried Alice, for she was opening out like the largest telescope that ever was.\n\n"
                   "*** END OF THE PROJECT GUTENBERG EBOOK ALICE\'S ADVENTURES IN WONDERLAND ***\n\nLicense text here.\n")
            return self._send(200, txt.encode("utf-8"), "text/plain; charset=utf-8")
        return self._send(404, b"not found", "text/plain")

    def do_GET(self):
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if u.path == "/github/releases/latest":
            payload = {"tag_name": "v9.9.9", "name": "v9.9.9",
                       "html_url": "https://github.com/Polaris-Wo/NovelReader/releases/tag/v9.9.9",
                       "body": "更新说明：测试新版本\n- 新功能 A\n- 修复 B", "published_at": "2026-12-24T00:00:00Z",
                       "assets": [{"name": "NovelReader-Setup-9.9.9.exe", "size": 123456,
                                   "browser_download_url": "https://github.com/Polaris-Wo/NovelReader/releases/download/v9.9.9/NovelReader-Setup-9.9.9.exe"}]}
            return self._send(200, json.dumps(payload, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")
        if u.path == "/ws_api":
            return self._ws(u.path, q)
        if u.path.startswith("/gutenberg/"):
            return self._gt(u.path, q)
        if self.path == "/article.html":
            page = ('<!DOCTYPE html><html><head><meta charset="utf-8"><title>网页文章标题 - 测试站</title></head><body>'
                    '<nav>首页 分类 导航</nav><article><h1>网页文章测试</h1>'
                    '<p>第一段正文：这是从网页导入的测试内容，长度足够作为一个段落。</p>'
                    '<p>第二段正文：读完网页之后可以像普通书一样翻译和点词学习。</p>'
                    '</article><footer>页脚版权</footer><script>var a=1;</script></body></html>').encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(page)))
            self.end_headers()
            self.wfile.write(page)
            return
        if self.path.rstrip("/").endswith("/models"):
            if self.headers.get("Authorization") != f"Bearer {KEY}":
                return self._json(401, {"error": {"message": "invalid api key"}})
            return self._json(200, {"object": "list", "data": [{"id": "mock-model", "object": "model"}, {"id": "mock-model-pro", "object": "model"}]})
        self._json(404, {"error": {"message": "not found"}})

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(n).decode("utf-8"))
        if self.headers.get("Authorization") != f"Bearer {KEY}":
            return self._json(401, {"error": {"message": "invalid api key"}})
        msgs = body["messages"]
        sys_msg = msgs[0]["content"] if msgs[0]["role"] == "system" else ""
        user_msg = msgs[-1]["content"]
        if "分级读物译者" in sys_msg:
            payload = json.loads(user_msg[user_msg.index("```json") + 7: user_msg.rindex("```")].strip())
            out = []
            for p in payload["paragraphs"]:
                base = TEMPLATES[p["id"] % len(TEMPLATES)]
                out.append({"id": p["id"], "en": base + " (" + p["zh"][:16] + ")"})
            content = json.dumps({"title_en": "Chapter: " + payload["chapter_title"], "paragraphs": out}, ensure_ascii=False)
        elif "英文分级读物编辑" in sys_msg:
            payload = json.loads(user_msg[user_msg.index("```json") + 7: user_msg.rindex("```")].strip())
            rep = {"logbook": "diary", "reluctantly": "unwillingly"}
            out = []
            for p in payload["paragraphs"]:
                en = p.get("en") or ""
                for w in p.get("beyond_words") or []:
                    if w in rep:
                        en = re.sub(r"\b" + re.escape(w) + r"\b", rep[w], en, flags=re.I)
                out.append({"id": p["id"], "en": en})
            content = json.dumps({"paragraphs": out}, ensure_ascii=False)
        elif "只回复两个字母" in user_msg:
            content = "OK"
        elif "点开的词是" in user_msg:
            content = "1. 词义：不情愿地，勉强地\n2. 用法：reluctantly agree / reluctantly accept，常用来修饰动作\n3. 记忆：re-（相反）+ luct（挣扎）→ 内心挣扎着不愿意"
        else:
            content = "1. 翻译：林风拿着旧日志，不情愿地低声说话。\n2. 主干：Lin Feng held the logbook and whispered.\n3. 疑点：reluctantly 是副词，修饰 whispered；logbook 是超纲词，指航海/飞行日志。"
        self._json(200, {"choices": [{"message": {"role": "assistant", "content": content}}]})


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()

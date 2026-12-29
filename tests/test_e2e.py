# -*- coding: utf-8 -*-
"""端到端测试：起一个假的 OpenAI 兼容接口 + 真正的 server.py，走完导入→翻译→查词→生词本全流程。
运行: python tests/test_e2e.py
"""
import base64
import hashlib
import io
import json
import os
import shutil
import socket
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PASS = 0
FAIL = 0
MOCK_CALLS = {"translate": 0, "rewrite": 0, "rewrite_zh": False, "chat": 0, "auth_ok": 0, "auth_bad": 0}


def check(cond, name):
    global PASS, FAIL
    if cond:
        PASS += 1
    else:
        FAIL += 1
        print("  FAIL:", name)


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class MockAI(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/v1/models":
            if self.headers.get("Authorization") != "Bearer test-key":
                return self._json(401, {"error": {"message": "invalid api key"}})
            return self._json(200, {"object": "list", "data": [{"id": "mock-model"}, {"id": "mock-model-pro"}, {"id": "math-1"}]})
        self._json(404, {"error": {"message": "not found"}})

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n)
        if self.path != "/v1/chat/completions":
            return self._json(404, {"error": {"message": "bad path " + self.path}})
        if self.headers.get("Authorization") != "Bearer test-key":
            MOCK_CALLS["auth_bad"] += 1
            return self._json(401, {"error": {"message": "invalid api key"}})
        MOCK_CALLS["auth_ok"] += 1
        body = json.loads(raw.decode("utf-8"))
        msgs = body["messages"]
        sys_msg = msgs[0]["content"] if msgs[0]["role"] == "system" else ""
        user_msg = msgs[-1]["content"]
        if "分级读物译者" in sys_msg:
            MOCK_CALLS["translate"] += 1
            js = user_msg[user_msg.index("```json") + 7: user_msg.rindex("```")].strip()
            payload = json.loads(js)
            # 模拟：含 BAD 的段落漏返回；含 ERR500 的段落接口报错
            paras = payload["paragraphs"]
            if any("ERR500" in p["zh"] for p in paras):
                return self._json(500, {"error": {"message": "mock overloaded"}})
            out = [{"id": p["id"], "en": "EN[" + p["zh"] + "] They walked reluctantly."} for p in paras if "BAD" not in p["zh"]]
            content = json.dumps({"title_en": "Mock " + payload["chapter_title"], "paragraphs": out}, ensure_ascii=False)
        elif "英文分级读物编辑" in sys_msg:
            MOCK_CALLS["rewrite"] += 1
            js = user_msg[user_msg.index("```json") + 7: user_msg.rindex("```")].strip()
            payload = json.loads(js)
            paras = payload.get("paragraphs") or []
            if paras and all(p.get("zh") for p in paras):
                MOCK_CALLS["rewrite_zh"] = True
            out = []
            for p in paras:
                en = p.get("en") or ""
                en = en.replace("reluctantly", "unwillingly").replace("logbook", "diary")
                out.append({"id": p["id"], "en": en})
            content = json.dumps({"paragraphs": out}, ensure_ascii=False)
        elif "只回复两个字母" in user_msg:
            MOCK_CALLS["chat"] += 1
            content = "OK"
        else:
            MOCK_CALLS["chat"] += 1
            content = "1. 词义：测试讲解\n2. 用法：reluctantly do sth"
        self._json(200, {"choices": [{"message": {"role": "assistant", "content": content}}]})


class WebPage(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, code, body, ctype):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _ws(self, query):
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
        self._send(400, b"bad action", "text/plain")

    def _gt(self, path):
        if path == "/gutenberg/ebooks/search.opds/":
            xml = ('<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Books: alice</title>'
                   '<entry><id>https://www.gutenberg.org/ebooks/11.opds</id><title>Alice\'s Adventures in Wonderland</title><content type="text">Lewis Carroll</content></entry>'
                   '</feed>')
            return self._send(200, xml.encode("utf-8"), "application/atom+xml; charset=utf-8")
        if path == "/gutenberg/ebooks/11.opds":
            base = f"http://{self.headers.get('Host')}/gutenberg"
            xml = ('<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom" xmlns:dcterms="http://purl.org/dc/terms/">'
                   '<title>Alice\'s Adventures in Wonderland by Lewis Carroll</title><author><name>Project Gutenberg</name></author>'
                   '<dcterms:language>en</dcterms:language>'
                   '<entry><title>Alice\'s Adventures in Wonderland</title><author><name>Carroll, Lewis</name></author>'
                   f'<link type="text/plain; charset=utf-8" rel="http://opds-spec.org/acquisition" href="{base}/11.txt"/></entry></feed>')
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
        self._send(404, b"not found", "text/plain")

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
            return self._ws(q)
        if u.path.startswith("/gutenberg/"):
            return self._gt(u.path)
        if self.path == "/article.html":
            page = ('<!DOCTYPE html><html><head><meta charset="utf-8"><title>网页文章标题 - 测试站</title></head><body>'
                    '<nav>首页 分类 导航</nav><article><h1>网页文章测试</h1>'
                    '<p>第一段正文：这是从网页导入的测试内容，长度足够作为一个段落。</p>'
                    '<p>第二段正文：读完网页之后可以像普通书一样翻译和点词学习。</p>'
                    '</article><footer>页脚版权</footer><script>var a=1;</script></body></html>').encode("utf-8")
            self._send(200, page, "text/html; charset=utf-8")
        elif self.path == "/gbk.html":
            page = ('<html><head><meta charset="gbk"><title>GBK 页面</title></head><body><div id="content">第一段用 GBK 编码写的中文内容，测试编码识别是否正常。<br><br>第二段也是 GBK 编码的中文内容，应该能正确提取出来。</div></body></html>').encode("gbk")
            self._send(200, page, "text/html")
        elif self.path == "/empty.html":
            self._send(200, b"<html><body><nav>nav only</nav><script>x()</script></body></html>", "text/html; charset=utf-8")
        else:
            self._send(404, b"not found", "text/plain")


WEB = {"port": 0}


def make_epub():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("META-INF/container.xml", '<container><rootfiles><rootfile full-path="c.opf"/></rootfiles></container>')
        z.writestr("c.opf", """<package xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>EPUB测试</dc:title></metadata>
<manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/><item id="b" href="b.xhtml" media-type="application/xhtml+xml"/></manifest>
<spine><itemref idref="a"/><itemref idref="b"/></spine></package>""")
        z.writestr("a.xhtml", "<html><body><h1>第一章</h1><p>电子书第一段。</p></body></html>")
        z.writestr("b.xhtml", "<html><body><h1>第二章</h1><p>电子书第二段。</p></body></html>")
    return buf.getvalue()


def run():
    tmp = tempfile.mkdtemp(prefix="nr_test_")
    mock_port = free_port()
    srv_port = free_port()
    mock = ThreadingHTTPServer(("127.0.0.1", mock_port), MockAI)
    threading.Thread(target=mock.serve_forever, daemon=True).start()
    web_port = free_port()
    WEB["port"] = web_port
    web = ThreadingHTTPServer(("127.0.0.1", web_port), WebPage)
    threading.Thread(target=web.serve_forever, daemon=True).start()
    env = dict(os.environ, NOVELREADER_DATA=tmp, PYTHONIOENCODING="utf-8",
               NOVELREADER_BOOK_CACHE="2",
               NOVELREADER_WIKISOURCE_API=f"http://127.0.0.1:{web_port}/ws_api",
               NOVELREADER_GUTENBERG_BASE=f"http://127.0.0.1:{web_port}/gutenberg",
               NOVELREADER_RELEASES_API=f"http://127.0.0.1:{web_port}/github/releases/latest")
    proc = subprocess.Popen([sys.executable, os.path.join(ROOT, "server.py"), "--port", str(srv_port), "--no-browser"],
                            cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    base = f"http://127.0.0.1:{srv_port}"

    def call(path, body=None, raw=False):
        data = None if body is None else json.dumps(body).encode("utf-8")
        req = urllib.request.Request(base + path, data=data, method="POST" if body is not None else "GET")
        if body is not None:
            req.add_header("Content-Type", "application/json")
        with urllib.request.urlopen(req, timeout=60) as r:
            content = r.read().decode("utf-8")
            return content if raw else json.loads(content)

    def wait_server():
        for _ in range(100):
            try:
                return call("/api/state")
            except Exception:
                time.sleep(0.15)
        raise RuntimeError("server did not start")

    try:
        st = wait_server()
        print("== 初始状态 ==")
        check(st["config"]["active"] is None and st["config"]["services"] == [], "no service initially")
        check(len(st["exams"]) == 6, "6 exams")
        check(st["dict_count"] > 300000, "dict loaded")
        check(st["books"] == [], "no books")

        check(isinstance(st.get("app_version"), str) and len(st["app_version"].split(".")) == 3, f"app_version in state: {st.get('app_version')}")
        print("== 静态文件 ==")
        html = call("/", raw=True)
        check("小说精读器" in html and "/app.js" in html, "index served")
        js = call("/app.js", raw=True)
        check("showReader" in js, "app.js served")

        print("== 模型服务（多个）& 测试连接 ==")
        # 同步模型列表（填 Key 后点「同步模型」）
        r = call("/api/services/sync_models", {"base_url": f"http://127.0.0.1:{mock_port}/v1", "api_key": "test-key"})
        check(r["ok"] and r["models"] == ["mock-model", "mock-model-pro", "math-1"] and r["url"].endswith("/v1/models"), f"sync models: {r}")
        r = call("/api/services/sync_models", {"base_url": f"http://127.0.0.1:{mock_port}/v1", "api_key": "wrong"})
        check(r["ok"] is False and "API Key" in r["error"], f"sync models bad key: {r}")
        r = call("/api/services/sync_models", {"base_url": f"http://127.0.0.1:{mock_port}/v1"})
        check(r["ok"] is False and "密钥" in r["error"], f"sync models no key: {r}")
        r = call("/api/services/save", {"name": "主服务", "provider": "deepseek", "base_url": f"http://127.0.0.1:{mock_port}/v1", "api_key": "test-key", "model": "mock-model", "models": ["mock-model", "mock-model-pro"]})
        sid_a = r["service"]["id"]
        check(r["ok"] and r["config"]["active"]["id"] == sid_a and r["config"]["active"]["has_key"] is True and r["service"]["name"] == "主服务", f"service A saved: {r.get('service')}")
        check(r["service"]["models"] == ["mock-model", "mock-model-pro"] and r["service"]["model"] == "mock-model", f"service models saved: {r['service'].get('models')} / {r['service'].get('model')}")
        # 已保存的服务可以直接用 service_id 同步模型（不需要再传 Key）
        r = call("/api/services/sync_models", {"service_id": sid_a})
        check(r["ok"] and len(r["models"]) == 3, f"sync models with saved service: {r}")
        # 没勾选任何模型、也没填模型名 → 不能保存
        try:
            call("/api/services/save", {"name": "空模型", "base_url": "https://api.example.com/v1", "api_key": "k"})
            check(False, "service without model should fail")
        except urllib.error.HTTPError as e:
            check(e.code == 400, f"service without model 400 got {e.code}")
        r = call("/api/services/save", {"name": "备用服务", "provider": "custom", "base_url": "http://127.0.0.1:9/v1", "api_key": "bad-key", "model": "backup-model"})
        sid_b = r["service"]["id"]
        check(len(r["config"]["services"]) == 2 and r["config"]["active"]["id"] == sid_a, "second service saved, active still A")
        st_raw = call("/api/state", raw=True)
        check("test-key" not in st_raw and "bad-key" not in st_raw, "api keys not leaked in state")
        r = call("/api/test_api", {})
        check(r["ok"] is True and r["reply"] == "OK", f"test active service ok: {r}")
        r = call("/api/test_api", {"api_key": "wrong"})
        check(r["ok"] is False and "API Key" in r["error"], f"test api bad key: {r}")
        r = call("/api/test_api", {"service_id": sid_b})
        check(r["ok"] is False, f"test backup service fails: {r}")
        r = call("/api/services/active", {"id": sid_b})
        check(r["config"]["active"]["id"] == sid_b, "set active B")
        r = call("/api/services/active", {"id": sid_a})
        check(r["config"]["active"]["id"] == sid_a, "set active back to A")
        r = call("/api/services/save", {"name": "本地无密钥", "base_url": "http://127.0.0.1:11434/v1", "model": "qwen2.5:7b"})
        check(r["ok"] and r["service"]["has_key"] is True, "local service saved without key")
        call("/api/services/delete", {"id": r["service"]["id"]})
        try:
            call("/api/services/save", {"name": "缺Key", "base_url": "https://api.example.com/v1", "model": "x"})
            check(False, "remote service without key should fail")
        except urllib.error.HTTPError as e:
            check(e.code == 400, f"no key 400 got {e.code}")

        print("== 导入 TXT ==")
        txt = ("第一章 开头\n这是第一段。\n中间有一段 [[BAD]] 会失败。\n这一段会触发 [[ERR500]] 报错。\n\n"
               "第二章 继续\n第二段落。\nI am ready.\n\n"
               "第三章 结尾\n最后一段。\n")
        r = call("/api/import", {"files": [{"name": "测试小说.txt", "data_b64": base64.b64encode(txt.encode("utf-8")).decode()}]})
        bid = r["book"]["id"]
        check(r["book"]["title"] == "测试小说" and r["book"]["chapter_count"] == 3, f"import txt: {r['book']}")
        bk = call(f"/api/book/{bid}")
        check([c["status"] for c in bk["chapters"]] == ["none", "none", "none"], "all none")
        ch0 = call(f"/api/book/{bid}/chapter/0")
        check(ch0["en"] is None and len(ch0["paragraphs"]) == 3, "chapter 0 untranslated")
        with open(os.path.join(tmp, "books", bid + ".json"), encoding="utf-8") as f:
            split_meta = json.load(f)
        split_dir = os.path.join(tmp, "chapters", bid)
        check(split_meta.get("storage") == 2 and "paragraphs" not in split_meta
              and all("paragraphs" not in c for c in split_meta["chapters"])
              and sorted(os.listdir(split_dir)) == ["chunk-00000.json"],
              "new book stored as meta + chapter chunk files")
        with open(os.path.join(split_dir, "chunk-00000.json"), encoding="utf-8") as f:
            split_chunk = json.load(f)
        split_ch0 = split_chunk[0]
        check(split_ch0["paragraphs"][0] == "这是第一段。" and split_ch0["title"] == "第一章 开头", "chapter file content")

        print("== 翻译 (含失败段落处理) ==")
        t0 = time.time()
        r = call(f"/api/book/{bid}/translate", {"mode": "list", "chapters": [0, 1]})
        check(r["ok"] is True and r["job"]["status"] == "running", "job started")
        js = call("/api/job_status")
        check(isinstance(js.get("active_job"), dict) and js["active_job"]["book_id"] == bid, "lightweight job status endpoint")
        job = None
        while time.time() - t0 < 60:
            job = call(f"/api/book/{bid}/job")["job"]
            if job["status"] != "running":
                break
            time.sleep(0.4)
        check(job and job["status"] == "done", f"job done: {job and job['status']} {job and job.get('error')}")
        check(job["completed_chapters"] == 1, f"1 chapter completed (ch1) got {job['completed_chapters']}")
        check(job["failed"] == 2, f"2 failed paragraphs got {job['failed']}")
        check("失败" in job["message"], f"job message warns: {job['message']}")
        ch0 = call(f"/api/book/{bid}/chapter/0")
        check(ch0["status"] == "partial", f"ch0 partial got {ch0['status']}")
        check(ch0["en_title"] == "Mock 第一章 开头", f"en_title got {ch0['en_title']}")
        check(ch0["en"][0].startswith("EN[这是第一段。]") and ch0["en"][1] is None and ch0["en"][2] is None, f"ch0 en: {ch0['en']}")
        ch1 = call(f"/api/book/{bid}/chapter/1")
        check(ch1["status"] == "done" and ch1["en"][1] == "EN[I am ready.] They walked reluctantly.", f"ch1 en: {ch1['en']}")
        bk = call(f"/api/book/{bid}")
        check(bk["book"]["translated_count"] == 1 and bk["book"]["partial_count"] == 1, "counts")
        check(MOCK_CALLS["translate"] >= 8, f"translate calls={MOCK_CALLS['translate']}")
        # 失败段落汇总 + 只重试失败段落（mode: failed）
        fs = call(f"/api/book/{bid}/failed")
        check(fs["count"] == 1 and fs["failed_paragraphs"] == 2 and fs["chapters"][0]["index"] == 0
              and fs["chapters"][0]["failed"] == 2 and fs["chapters"][0]["total"] == 3, f"failed summary: {fs}")
        r = call(f"/api/book/{bid}/translate", {"mode": "failed"})
        check(r["ok"] and r["job"]["chapter_idxs"] == [0], f"translate mode failed picks partial chapter: {r['job']['chapter_idxs']}")
        call(f"/api/book/{bid}/cancel", {})
        t0 = time.time()
        while time.time() - t0 < 25:
            j = call(f"/api/book/{bid}/job")["job"]
            if j["status"] != "running":
                break
            time.sleep(0.3)
        # 翻译第 3 章
        r = call(f"/api/book/{bid}/translate", {"mode": "list", "chapters": [2]})
        t0 = time.time()
        while time.time() - t0 < 30:
            job = call(f"/api/book/{bid}/job")["job"]
            if job["status"] != "running":
                break
            time.sleep(0.3)
        check(job["status"] == "done", "ch2 job done")
        ch2 = call(f"/api/book/{bid}/chapter/2")
        check(ch2["status"] == "done" and ch2["en"][0].startswith("EN[最后一段。]"), "ch2 translated")

        print("== 按书 / 按任务选择模型服务 ==")
        call(f"/api/book/{bid}/update", {"service_id": sid_b})
        r = call(f"/api/book/{bid}/translate", {"mode": "list", "chapters": [0]})
        t0 = time.time()
        while time.time() - t0 < 40:
            job = call(f"/api/book/{bid}/job")["job"]
            if job["status"] != "running":
                break
            time.sleep(0.3)
        check(job["status"] == "done" and job["failed"] >= 2 and "连不上" in (job.get("last_error") or ""),
              f"book-level service B fails: {job['status']} failed={job.get('failed')} {job.get('last_error', '')[:40]}")
        check(job.get("service_name") == "备用服务", f"job records which service was used: {job.get('service_name')}")
        # 显式指定主服务 → 覆盖并记住
        r = call(f"/api/book/{bid}/translate", {"mode": "list", "chapters": [2], "force": True, "service_id": sid_a})
        t0 = time.time()
        while time.time() - t0 < 40:
            job = call(f"/api/book/{bid}/job")["job"]
            if job["status"] != "running":
                break
            time.sleep(0.3)
        check(job["status"] == "done" and job.get("service_name") == "主服务" and job.get("service_model") == "mock-model", f"explicit service A works: {job['status']} {job.get('service_name')}")
        bk = call(f"/api/book/{bid}")
        check(bk["book"]["service_id"] == sid_a, "book service updated to explicit choice")
        ch2 = call(f"/api/book/{bid}/chapter/2")
        check(ch2["status"] == "done" and ch2["en"][0].startswith("EN["), "ch2 retranslated with A")
        # 删除备用服务
        r = call("/api/services/delete", {"id": sid_b})
        check(len(r["config"]["services"]) == 1 and r["config"]["active"]["id"] == sid_a, "delete service B")
        # 旧版 /api/config {"api": ...} 写法仍兼容：更新默认服务
        r = call("/api/config", {"api": {"model": "mock-model-2"}})
        check(r["config"]["active"]["model"] == "mock-model-2", "legacy /api/config api patch still works")
        call("/api/config", {"api": {"model": "mock-model"}})

        print("== 书库搜索 / 网页链接导入 ==")
        r = call("/api/search", {"query": "reluctantly"})
        check(os.path.exists(os.path.join(tmp, "search_index.sqlite")), "search index sqlite created")
        # FTS 由启动后台预热线程/增量同步建立，这里最多等几秒让它就绪
        fts_meta, fts_n = None, 0
        for _ in range(60):
            fc = sqlite3.connect(os.path.join(tmp, "search_index.sqlite"))
            try:
                row = fc.execute("SELECT value FROM search_meta WHERE key='fts'").fetchone()
                fts_meta = row[0] if row else None
                if fts_meta == "trigram":
                    fts_n = fc.execute("SELECT COUNT(*) FROM paras_fts").fetchone()[0]
            except sqlite3.Error:
                pass
            finally:
                fc.close()
            if fts_meta in ("trigram", "none") and (fts_meta != "trigram" or fts_n > 0):
                break
            time.sleep(0.1)
        check(fts_meta in ("trigram", "none") and (fts_meta != "trigram" or fts_n > 0),
              f"search fts index ready: {fts_meta} rows={fts_n}")
        hit = [x for x in r["results"] if x["field"] == "en" and x["para_index"] == 1 and x["chapter_index"] == 1]
        check(r["total"] >= 2 and len(hit) == 1 and hit[0]["book_id"] == bid and "reluctantly" in hit[0]["snippet"], f"search en: {r['total']} {r['results'][:2]}")
        check(hit[0]["snippet_zh"].startswith("I am ready"), "en hit carries zh source")
        r = call("/api/search", {"query": "第一段"})
        check(any(x["field"] == "zh" and x["para_index"] == 0 for x in r["results"]), f"search zh: {r['results'][:2]}")
        r = call("/api/search", {"query": "继续"})
        check(any(x["field"] == "chapter" and x["chapter_index"] == 1 for x in r["results"]), f"search chapter title: {r['results'][:3]}")
        r = call("/api/search", {"query": "测试小说"})
        check(any(x["field"] == "book" for x in r["results"]), "search book title")
        r = call("/api/search", {"query": "reluctantly EN"})
        check(any(x["field"] == "en" and x["para_index"] == 1 for x in r["results"]), "multi-term AND search")
        r = call("/api/search", {"query": "不存在的词xyz"})
        check(r["total"] == 0 and r["results"] == [], "search no result")
        # 限定单本书搜索（阅读器内「在本书内搜索」用）
        r = call("/api/search", {"query": "reluctantly", "book_id": bid})
        check(r["total"] >= 1 and all(x["book_id"] == bid for x in r["results"]), f"search scoped to book: {r['total']}")
        r = call("/api/search", {"query": "第一段", "book_id": "b000000000000"})
        check(r["total"] == 0 and r["results"] == [], "search scoped to missing book empty")
        r = call("/api/search", {"query": "第一段"})
        check(r["total"] >= 1, "unscoped search still works after scoped search")
        # 命中流式处理：单章命中超过 12 段时只展示 12 条，但总数仍准确（FTS 与 LIKE 两条路径都测）
        many_txt = "第一章 很多\n" + "\n".join(f"第{i}段 keywordabc 内容。" for i in range(15)) + "\n"
        mres = call("/api/import_text", {"title": "搜索上限测试", "text": many_txt})
        mid2 = mres["book"]["id"]
        r = call("/api/search", {"query": "keywordabc", "book_id": mid2})
        ch_hits = [x for x in r["results"] if x["field"] == "zh"]
        check(r["total"] == 15 and len(ch_hits) == 12, f"search caps per-chapter hits but keeps total (fts): {r['total']} {len(ch_hits)}")
        r = call("/api/search", {"query": "内容", "book_id": mid2})
        ch_hits = [x for x in r["results"] if x["field"] == "zh"]
        check(r["total"] == 15 and len(ch_hits) == 12, f"search caps per-chapter hits but keeps total (like): {r['total']} {len(ch_hits)}")
        call(f"/api/book/{mid2}/delete", {})
        # 网页链接导入
        wp = WEB["port"]
        r = call("/api/import_url", {"url": f"http://127.0.0.1:{wp}/article.html"})
        uid = r["book"]["id"]
        check(r["ok"] and r["book"]["title"] == "网页文章测试" and r["book"]["chapter_count"] == 1 and r["paragraphs"] == 2 and r["book"]["source_type"] == "url", f"import url: {r}")
        uch = call(f"/api/book/{uid}/chapter/0")
        check(uch["title"] == "网页文章测试" and len(uch["paragraphs"]) == 2 and uch["paragraphs"][0].startswith("第一段正文")
              and all("导航" not in p and "页脚" not in p for p in uch["paragraphs"]), f"url paragraphs: {uch['paragraphs']}")
        r = call("/api/import_url", {"url": f"http://127.0.0.1:{wp}/gbk.html", "title": "GBK 书"})
        gch = call(f"/api/book/{r['book']['id']}/chapter/0")
        check(r["book"]["title"] == "GBK 书" and len(gch["paragraphs"]) == 2 and gch["paragraphs"][0].startswith("第一段用 GBK"), f"gbk url: {gch['paragraphs']}")
        r = call("/api/search", {"query": "网页导入"})
        check(any(x["book_id"] == uid for x in r["results"]), "imported url book searchable")
        for bad_url, kw in (("ftp://x", "http"), (f"http://127.0.0.1:{wp}/empty.html", "正文"), (f"http://127.0.0.1:{wp}/nope.html", "HTTP 404")):
            try:
                call("/api/import_url", {"url": bad_url})
                check(False, f"import_url {bad_url} should fail")
            except urllib.error.HTTPError as e:
                body = e.read().decode("utf-8", "ignore")
                check(e.code == 400 and kw in body, f"import_url {bad_url} -> {e.code} {body[:60]}")

        print("== 检查更新 ==")
        r = call("/api/check_update")
        check(r["ok"] is True and r["current"] == st["app_version"] and r["latest"] == "9.9.9" and r["has_update"] is True, f"check_update: { {k: r.get(k) for k in ('ok', 'current', 'latest', 'has_update')} }")
        check(r["asset"] and r["asset"]["name"] == "NovelReader-Setup-9.9.9.exe" and "Setup-9.9.9.exe" in r["asset"]["url"], f"check_update asset: {r.get('asset')}")
        check("更新说明" in r["notes"] and "releases/tag/v9.9.9" in r["html_url"] and r["releases_url"].endswith("/NovelReader/releases"), f"check_update notes/urls: {r['html_url']}")

        print("== 词典 / AI 讲解 ==")


        r = call("/api/dict", {"words": ["reluctantly", "went", "abandon", "Qxzzv"], "exam": "cet4"})
        w = r["words"]
        check(w["reluctantly"]["level"] == "beyond" and w["reluctantly"]["gloss"], "reluctantly beyond")
        check(w["went"]["lemma"] == "go" and w["went"]["level"] == "in", "went lemma")
        check(w["abandon"]["level"] == "in" and w["abandon"]["target"] is False, "abandon in")
        check(w["qxzzv"]["found"] is False, "qxzzv unknown")
        r = call("/api/dict", {"words": ["after all", "in fact", "he is"], "exam": "cet4"})
        pw = r["words"]
        check(pw["after all"]["found"] and pw["after all"].get("phrase") and "毕竟" in pw["after all"]["translation"], f"phrase dict: {pw.get('after all')}")
        check(pw["in fact"]["found"] and pw["in fact"].get("phrase"), "phrase in fact")
        check(pw["he is"]["found"] is False, "junk phrase skipped")
        r = call("/api/dict", {"words": ["abandon"], "exam": "gk"})
        check(r["words"]["abandon"]["target"] is True, "abandon target for gk")
        r = call("/api/explain", {"kind": "word", "word": "reluctantly", "sentence": "They walked reluctantly.", "exam": "cet4"})
        check("测试讲解" in r["text"], f"explain word: {r}")
        r = call("/api/explain", {"kind": "word", "word": "reluctantly", "sentence": "They walked reluctantly.", "exam": "cet4"})
        check(r.get("cached") is True, "explain cached")
        r = call("/api/explain", {"kind": "sentence", "sentence": "They walked reluctantly.", "exam": "cet4"})
        check("测试讲解" in r["text"], "explain sentence")

        print("== 查词统计 / 粘贴导入 / 存储信息 ==")
        r = call("/api/dict", {"words": ["abandon"], "exam": "cet4"})
        check(len(r["words"]["abandon"].get("definition", "")) > 10, "dict includes english definition")
        call("/api/stats/lookup", {"word": "reluctantly", "display": "reluctantly"})
        call("/api/stats/lookup", {"word": "reluctantly", "display": "reluctantly"})
        call("/api/stats/lookup", {"word": "abandon", "display": "abandon"})
        stt = call("/api/stats")
        check(stt["total_clicks"] == 3 and stt["unique_words"] == 2 and stt["today_clicks"] == 3,
              f"stats totals: {stt['total_clicks']},{stt['unique_words']},{stt['today_clicks']}")
        check(stt["top_words"][0]["word"] == "reluctantly" and stt["top_words"][0]["count"] == 2, f"top words: {stt['top_words'][:2]}")
        check(stt["recent"][0]["word"] == "abandon", "recent order")
        check(len(stt["daily"]) == 14 and stt["daily"][-1]["clicks"] == 3, "daily chart")
        check(stt["streak_days"] == 1, f"streak {stt['streak_days']}")
        check(stt["top_words"][0]["translation"] and stt["top_words"][0]["phonetic"], "stats enriched from dict")
        # 粘贴文本导入：带章节标题
        r = call("/api/import_text", {"title": "粘贴测试", "text": "第一章 甲\n粘贴内容一。\n\n第二章 乙\n粘贴内容二。\n"})
        pid = r["book"]["id"]
        check(r["book"]["title"] == "粘贴测试" and r["book"]["chapter_count"] == 2 and r["book"]["source_type"] == "paste",
              f"import_text chapters: {r['book']}")
        pch = call(f"/api/book/{pid}/chapter/0")
        check(pch["paragraphs"] == ["粘贴内容一。"] and pch["title"] == "第一章 甲", f"paste chapter: {pch}")
        # 无章节标题 → 一章
        r = call("/api/import_text", {"text": "没有章节标题的一段正文，直接作为一章来处理。"})
        check(r["book"]["chapter_count"] == 1 and r["book"]["title"].startswith("粘贴文本"), f"import_text single: {r['book']}")
        try:
            call("/api/import_text", {"text": "短"})
            check(False, "short paste should fail")
        except urllib.error.HTTPError as e:
            check(e.code == 400, f"short paste 400 got {e.code}")
        # 存储信息
        sr = call("/api/storage")
        check(sr["data_dir"] == tmp and sr["books_count"] >= 3 and sr["dict_count"] > 300000 and sr["dict_bytes"] > 30 * 1024 * 1024, f"storage: {sr}")

        print("== 公版书库 / 英文原版 / 阅读时长 / 排行 ==")
        r = call("/api/online/search", {"query": "測試", "source": "all"})
        srcs = [(x["source"], x["id"]) for x in r["results"]]
        check(("wikisource", "測試作品") in srcs and ("gutenberg", "11") in srcs and len(srcs) == 3 and r["errors"] == {}, f"online search all: {srcs} {r['errors']}")
        check(r["results"][1]["subtitle"] == "约 320 词" and r["results"][0]["subtitle"] == "", f"online subtitle: {[x['subtitle'] for x in r['results']]}")
        r = call("/api/online/search", {"query": "測試", "source": "gutenberg"})
        check(len(r["results"]) == 1 and r["results"][0]["source"] == "gutenberg", "online search source filter")
        check(r["results"][0]["title"] == "Alice's Adventures in Wonderland" and r["results"][0]["subtitle"] == "Lewis Carroll", f"gutenberg result: {r['results'][0]}")
        # 维基文库多回作品：先建书，再后台逐章下载
        r = call("/api/online/add", {"source": "wikisource", "id": "測試作品"})
        wbid = r["book"]["id"]
        check(r["ok"] and r["async"] is True and r["book"]["chapter_count"] == 2 and r["book"]["source_type"] == "wikisource" and r["book"]["lang"] == "zh" and r["job"]["status"] == "running", f"wiki multi add: {r.get('book')} job={r.get('job')}")
        t0 = time.time()
        job = None
        while time.time() - t0 < 30:
            job = call(f"/api/online/job/{wbid}")["job"]
            if job and job["status"] != "running":
                break
            time.sleep(0.2)
        check(job and job["status"] == "done" and job["done"] == 2, f"wiki download job: {job}")
        wbk = call(f"/api/book/{wbid}")
        check([c["title"] for c in wbk["chapters"]] == ["第一回 開天闢地 萬物初始", "第二回 風雲再起 波瀾壯闊"] and [c["para_count"] for c in wbk["chapters"]] == [2, 2], f"wiki chapters: {wbk['chapters']}")
        wch = call(f"/api/book/{wbid}/chapter/0")
        check(wch["paragraphs"][0].startswith("第一章正文内容") and wch["status"] == "none" and wch["lang"] == "zh", f"wiki chapter content: {wch['paragraphs'][:1]}")
        # 维基文库单页作品
        r = call("/api/online/add", {"source": "wikisource", "id": "單頁文章"})
        sbid = r["book"]["id"]
        check(r["ok"] and r["async"] is False and r["book"]["chapter_count"] == 1, f"wiki single add: {r.get('book')}")
        sch = call(f"/api/book/{sbid}/chapter/0")
        check(len(sch["paragraphs"]) == 2 and sch["paragraphs"][0].startswith("这是一篇单页文章"), f"wiki single paras: {sch['paragraphs']}")
        # Project Gutenberg 英文原版
        r = call("/api/online/add", {"source": "gutenberg", "id": "11"})
        gbid = r["book"]["id"]
        check(r["ok"] and r["book"]["lang"] == "en" and r["book"]["title"] == "Alice's Adventures in Wonderland" and r["book"]["author"] == "Carroll, Lewis" and r["book"]["chapter_count"] == 2 and r["book"]["translated_count"] == 2, f"gutenberg add: {r.get('book')}")
        gch = call(f"/api/book/{gbid}/chapter/0")
        check(gch["lang"] == "en" and gch["status"] == "done" and gch["en"] is None and gch["title"] == "CHAPTER I Down the Rabbit-Hole" and len(gch["paragraphs"]) == 2 and gch["paragraphs"][0].startswith("Alice was beginning"), f"gutenberg chapter: {gch}")
        try:
            call(f"/api/book/{gbid}/translate", {"mode": "remaining"})
            check(False, "translate remaining on en book should 409")
        except urllib.error.HTTPError as e:
            check(e.code == 409, f"en book translate 409 got {e.code}")
        try:
            call("/api/online/add", {"source": "wikisource", "id": "不存在的頁面"})
            check(False, "missing wiki page should fail")
        except urllib.error.HTTPError as e:
            check(e.code == 400, f"missing wiki page 400 got {e.code}")
        # 阅读时长
        r = call("/api/stats/reading", {"seconds": 420, "book_id": bid})
        check(r["ok"] and r["total"] == 420, f"reading add: {r}")
        r = call("/api/stats/reading", {"seconds": 30, "book_id": bid})
        check(r["total"] == 450, f"reading add 2: {r}")
        r = call("/api/stats/reading", {"seconds": 99999, "book_id": bid})
        check(r["added"] == 900 and r["total"] == 1350, f"reading clamp: {r}")
        r = call("/api/stats/reading", {"seconds": 0})
        check(r["added"] == 0, "reading zero ignored")
        stt = call("/api/stats")
        check(stt["reading"]["total"] == 1350 and stt["reading"]["today"] == 1350 and stt["reading"]["daily"][-1]["seconds"] == 1350, f"stats reading: {stt['reading']}")
        check(any(x["book_id"] == bid and x["seconds"] == 1350 for x in stt["reading"]["books"]), f"stats reading books: {stt['reading']['books']}")
        check(stt["daily"][-1]["clicks"] == 3, "stats daily still has clicks")
        # 排行榜时间范围
        top = stt.get("top") or {}
        check(set(top.keys()) == {"all", "30d", "7d"} and top["7d"][0]["word"] == "reluctantly" and top["7d"][0]["count"] == 2 and len(top["7d"]) == 2, f"stats top ranges: {[(x['word'], x['count']) for x in top.get('7d', [])]}")
        check(top["all"][0]["total"] == 2 and top["all"][1]["word"] == "abandon" and top["all"][1]["count"] == 1, f"stats top tie order: {[(x['word'], x['count']) for x in top['all']]}")
        check(stt["streak_days"] >= 1, "streak with reading")

        print("== 生词本 ==")
        r = call("/api/vocab", {"action": "add", "word": "reluctantly", "display": "reluctantly", "translation": "adv. 不情愿地",
                                "context_en": "They walked reluctantly.", "context_zh": "他们不情愿地走着。",
                                "book_id": bid, "book_title": "测试小说", "chapter": 1, "familiarity": "new"})
        check(r["ok"] and r["entry"]["familiarity"] == "new", "vocab add")
        stt2 = call("/api/stats")
        check(any(e["word"] == "reluctantly" and e["saved"] for e in stt2["top_words"]) and stt2["vocab"]["total"] == 1 and stt2["daily"][-1]["added"] == 1,
              f"stats hooked to vocab add: {stt2['vocab']}")
        r = call("/api/vocab", {"action": "update", "word": "reluctantly", "familiarity": "fuzzy", "review": True})
        check(r["entry"]["familiarity"] == "fuzzy" and r["entry"]["review_count"] == 1, "vocab update+review")
        v = call("/api/vocab")
        check(len(v["words"]) == 1 and v["words"][0]["word"] == "reluctantly", "vocab list")
        r = call("/api/vocab", {"action": "delete", "word": "reluctantly"})
        check(r["ok"] and r["count"] == 0, "vocab delete")

        print("== 超纲词处理 ==")
        r = call("/api/config", {"beyond_policy": "disallow"})
        check(r["config"]["beyond_policy"] == "disallow", f"config beyond_policy disallow: {r['config'].get('beyond_policy')}")
        ch2_before = call(f"/api/book/{bid}/chapter/2")
        check("reluctantly" in ch2_before["en"][0], f"before cleanup: {ch2_before['en']}")
        r = call(f"/api/book/{bid}/translate", {"mode": "cleanup", "chapters": [2]})
        t0 = time.time()
        while time.time() - t0 < 30:
            job = call(f"/api/book/{bid}/job")["job"]
            if job["status"] != "running":
                break
            time.sleep(0.3)
        ch2 = call(f"/api/book/{bid}/chapter/2")
        check(job["status"] == "done" and job.get("cleanup_only") and "超纲词清理" in job["message"] and job.get("cleaned_paragraphs", 0) >= 1,
              f"cleanup job: {job['status']} {job['message']} cleaned={job.get('cleaned_paragraphs')}")
        check("unwillingly" in ch2["en"][0] and "reluctantly" not in ch2["en"][0], f"beyond word replaced: {ch2['en']}")
        check(MOCK_CALLS["rewrite"] >= 1 and MOCK_CALLS["rewrite_zh"], f"rewrite called with zh source: {MOCK_CALLS}")
        # 每本书单独设为「允许」：强行重译后不应自动清理
        call(f"/api/book/{bid}/update", {"beyond_policy": "allow"})
        bk = call(f"/api/book/{bid}")
        check(bk["book"]["beyond_policy"] == "allow", f"book beyond override: {bk['book'].get('beyond_policy')}")
        call(f"/api/book/{bid}/translate", {"mode": "list", "chapters": [2], "force": True})
        t0 = time.time()
        while time.time() - t0 < 30:
            job = call(f"/api/book/{bid}/job")["job"]
            if job["status"] != "running":
                break
            time.sleep(0.3)
        ch2 = call(f"/api/book/{bid}/chapter/2")
        check(job["status"] == "done" and "reluctantly" in ch2["en"][0], f"book override allow skips cleanup: {ch2['en']}")
        # 全局设为不允许 + 书籍跟随全局 → 翻译后自动清理
        call(f"/api/book/{bid}/update", {"beyond_policy": ""})
        r = call(f"/api/book/{bid}/translate", {"mode": "list", "chapters": [2], "force": True})
        t0 = time.time()
        while time.time() - t0 < 30:
            job = call(f"/api/book/{bid}/job")["job"]
            if job["status"] != "running":
                break
            time.sleep(0.3)
        ch2 = call(f"/api/book/{bid}/chapter/2")
        check(job["status"] == "done" and "unwillingly" in ch2["en"][0] and "reluctantly" not in ch2["en"][0] and "超纲词清理" in job["message"],
              f"auto cleanup after translation: {job['message']} / {ch2['en']}")
        call("/api/config", {"beyond_policy": "allow"})

        print("== 读书笔记 ==")
        r = call("/api/notes", {"action": "add", "book_id": bid, "book_title": "测试小说", "chapter": 1, "chapter_title": "第二章 继续",
                                "para": 1, "quote_en": "They walked reluctantly.", "quote_zh": "我准备好了。", "note": "**重点**\n\n- 记一下"})
        nid = r["item"]["id"]
        check(r["ok"] and nid.startswith("n") and r["item"]["quote_en"] == "They walked reluctantly.", f"note add: {r.get('item')}")
        r = call("/api/notes", {"action": "update", "id": nid, "note": "# 更新后的笔记"})
        check(r["ok"] and r["item"]["note"] == "# 更新后的笔记", "note update")
        r = call("/api/notes", {"action": "save_book", "book_id": bid, "book_title": "测试小说", "content": "# 书评\n\n**很好**"})
        check(r["ok"] and "**很好**" in r["book_note"]["content"], "book note save")
        r = call("/api/notes")
        check(any(x["id"] == nid and x["note"] == "# 更新后的笔记" for x in r["items"])
              and any(x["book_id"] == bid and "**很好**" in x["content"] for x in r["book_notes"])
              and any(b["id"] == bid for b in r["books"]), f"notes list: {r}")
        check(os.path.exists(os.path.join(tmp, "notes.json")), "notes file on disk")
        r = call("/api/notes", {"action": "delete", "id": nid})
        check(r["ok"] and len(call("/api/notes")["items"]) == 0, "note delete")
        r = call("/api/notes", {"action": "delete_book", "book_id": bid})
        check(r["ok"] and len(call("/api/notes")["book_notes"]) == 0, "book note delete")

        print("== 进度 / 设置 / 持久化 ==")
        book_path_bid = os.path.join(tmp, "books", bid + ".json")
        stat_before_progress = os.stat(book_path_bid)
        call(f"/api/book/{bid}/progress", {"chapter": 1, "scroll": 0.42})
        bk = call(f"/api/book/{bid}")
        bid_chapter_count = len(bk["chapters"])
        check(bk["book"]["last_chapter"] == 1 and abs(bk["book"]["last_scroll"] - 0.42) < 1e-3, "progress saved")
        stat_after_progress = os.stat(book_path_bid)
        check(stat_after_progress.st_mtime_ns == stat_before_progress.st_mtime_ns
              and stat_after_progress.st_size == stat_before_progress.st_size,
              "progress does not rewrite the whole book json")
        check(os.path.exists(os.path.join(tmp, "progress.json")), "progress sidecar written")
        index_path = os.path.join(tmp, "library_index.json")
        check(os.path.exists(index_path), "library summary index written")
        with open(index_path, encoding="utf-8") as f:
            idx_disk = json.load(f)
        ent_bid = idx_disk.get("books", {}).get(bid) or {}
        check(ent_bid.get("summary", {}).get("chapter_count") == bid_chapter_count
              and ent_bid.get("summary", {}).get("last_chapter") == 1
              and isinstance(ent_bid.get("mtime_ns"), int) and ent_bid.get("size") == stat_after_progress.st_size,
              "summary index keeps book summary and progress in sync")
        call(f"/api/book/{bid}/update", {"title": "改名了", "exam": "cet6", "glossary": "林峰=Lin Feng"})
        bk = call(f"/api/book/{bid}")
        check(bk["book"]["title"] == "改名了" and bk["book"]["exam"] == "cet6" and bk["book"]["glossary"] == "林峰=Lin Feng", "book update")
        check(os.path.exists(os.path.join(tmp, "books", bid + ".json")), "book file on disk")
        check(os.path.exists(os.path.join(tmp, "config.json")) and os.path.exists(os.path.join(tmp, "vocab.json")), "config/vocab files")

        print("== 导入 EPUB / 多个 MD ==")
        r = call("/api/import", {"files": [{"name": "t.epub", "data_b64": base64.b64encode(make_epub()).decode()}]})
        check(r["book"]["title"] == "EPUB测试" and r["book"]["chapter_count"] == 2, f"import epub: {r['book']}")
        eid = r["book"]["id"]
        ech = call(f"/api/book/{eid}/chapter/0")
        check(ech["paragraphs"] == ["电子书第一段。"] and ech["title"] == "第一章", f"epub chapter: {ech}")
        r = call("/api/import", {"files": [
            {"name": "第二章 乙.md", "path": "我的书/第二章 乙.md", "data_b64": base64.b64encode("乙的正文。".encode()).decode()},
            {"name": "第一章 甲.md", "path": "我的书/第一章 甲.md", "data_b64": base64.b64encode("# 第一章 甲\n\n甲的正文。".encode()).decode()},
        ]})
        check(r["book"]["title"] == "我的书" and r["book"]["chapter_count"] == 2, f"import md: {r['book']}")
        mid = r["book"]["id"]
        mch = call(f"/api/book/{mid}/chapter/0")
        check(mch["title"] == "第一章 甲" and mch["paragraphs"] == ["甲的正文。"], f"md order/content: {mch}")

        print("== 追更：给已有书追加章节 ==")
        base_txt = "第一章 甲\n甲的第一段内容。\n\n第二章 乙\n乙的第一段内容。\n"
        r = call("/api/import", {"files": [{"name": "追更测试.txt", "data_b64": base64.b64encode(base_txt.encode("utf-8")).decode()}]})
        abid = r["book"]["id"]
        check(r["book"]["chapter_count"] == 2, "append book created with 2 chapters")
        add_txt = "第二章 乙\n乙的第一段内容（重新复制了一遍）。\n\n第三章 丙\n丙的新内容第一段，写得更长一点方便测试。\n\n第四章 丁\n丁的新内容第一段。\n"
        r = call(f"/api/book/{abid}/append", {"text": add_txt})
        check(r["ok"] and r["added"] == 2 and r["skipped"] == 1 and r["added_titles"] == ["第三章 丙", "第四章 丁"] and r["book"]["chapter_count"] == 4, f"append by text: { {k: r[k] for k in ('added', 'skipped', 'added_titles')} }")
        bk = call(f"/api/book/{abid}")
        check([c["title"] for c in bk["chapters"]] == ["第一章 甲", "第二章 乙", "第三章 丙", "第四章 丁"] and [c["status"] for c in bk["chapters"]] == ["none"] * 4, f"append order/status: {[c['title'] for c in bk['chapters']]}")
        ch_dup = call(f"/api/book/{abid}/chapter/1")
        check(ch_dup["paragraphs"] == ["乙的第一段内容。"], "existing chapter untouched after append")
        ch_new = call(f"/api/book/{abid}/chapter/2")
        check(ch_new["paragraphs"] == ["丙的新内容第一段，写得更长一点方便测试。"] and ch_new["en"] is None, f"appended chapter content: {ch_new['paragraphs']}")
        r = call(f"/api/book/{abid}/append", {"text": add_txt})
        check(r["ok"] and r["added"] == 0 and r["skipped"] == 3 and r["book"]["chapter_count"] == 4, f"append duplicate only: {r['added']} {r['skipped']}")
        r = call(f"/api/book/{abid}/append", {"text": "丙的新内容第一段，写得更长一点方便测试。"})
        check(r["ok"] and r["added"] == 0 and r["skipped"] == 1, f"append duplicate by content: {r['added']} {r['skipped']}")
        r = call(f"/api/book/{abid}/append", {"files": [{"name": "第五章 戊.md", "path": "追更/第五章 戊.md", "data_b64": base64.b64encode("# 第五章 戊\n\n戊的新内容。".encode("utf-8")).decode()}]})
        check(r["ok"] and r["added"] == 1 and r["book"]["chapter_count"] == 5 and "戊的新内容。" in call(f"/api/book/{abid}/chapter/4")["paragraphs"], f"append by md file: {r['added']}")
        for bad in ({"text": "短"}, {"text": ""}):
            try:
                call(f"/api/book/{abid}/append", bad)
                check(False, "bad append should fail")
            except urllib.error.HTTPError as e:
                check(e.code == 400, f"bad append 400 got {e.code}")
        try:
            call("/api/book/b000000000000/append", {"text": "一段足够长的正文内容用来测试不存在的书。"})
            check(False, "append missing book should 404")
        except urllib.error.HTTPError as e:
            check(e.code == 404, f"append missing 404 got {e.code}")
        # 已翻译章节在追更后保持不变
        call(f"/api/book/{abid}/translate", {"mode": "list", "chapters": [2]})
        t0 = time.time()
        while time.time() - t0 < 30:
            job = call(f"/api/book/{abid}/job")["job"]
            if job["status"] != "running":
                break
            time.sleep(0.3)
        call(f"/api/book/{abid}/append", {"text": "第六章 己\n己的新内容。"})
        c2 = call(f"/api/book/{abid}/chapter/2")
        c5 = call(f"/api/book/{abid}/chapter/5")
        check(c2["status"] == "done" and c2["en"][0].startswith("EN[") and c5["paragraphs"] == ["己的新内容。"] and c5["status"] == "none", f"translated chapter kept after append: {c2['status']} / new {c5['status']}")
        # 整本书文件追更：保留已有章节，只追加新章，跨 32 章分块边界也能正确写入
        parts = ["第一章 甲\n甲的第一段内容。", "第二章 乙\n乙的第一段内容。",
                 "第三章 丙\n丙的新内容第一段，写得更长一点方便测试。", "第四章 丁\n丁的新内容第一段。",
                 "第五章 戊\n戊的新内容。", "第六章 己\n己的新内容。"]
        for i in range(7, 41):
            parts.append(f"第{i}章 新章{i}\n新章节正文内容第{i}段。")
        r = call(f"/api/book/{abid}/append", {"text": "\n\n".join(parts)})
        ab_dir = os.path.join(tmp, "chapters", abid)
        ab_chunks = sorted(os.listdir(ab_dir))
        with open(os.path.join(ab_dir, "chunk-00000.json"), encoding="utf-8") as f:
            ch0_len = len(json.load(f))
        with open(os.path.join(ab_dir, "chunk-00001.json"), encoding="utf-8") as f:
            ch1_len = len(json.load(f))
        check(r["added"] == 34 and r["skipped"] == 6 and r["book"]["chapter_count"] == 40
              and ab_chunks == ["chunk-00000.json", "chunk-00001.json"] and ch0_len == 32 and ch1_len == 8,
              f"whole-book append across chunk boundary: {r['added']}/{r['skipped']} chunks={ab_chunks} {ch0_len}/{ch1_len}")
        c39 = call(f"/api/book/{abid}/chapter/39")
        c2b = call(f"/api/book/{abid}/chapter/2")
        check(c39["title"] == "第40章 新章40" and c39["paragraphs"] == ["新章节正文内容第40段。"]
              and c2b["status"] == "done" and c2b["en"][0].startswith("EN["),
              "appended chapters across chunks readable, translated chapter preserved")
        r = call("/api/search", {"query": "新章节正文内容第40段"})
        check(any(x["book_id"] == abid and x["chapter_index"] == 39 for x in r["results"]),
              "search index picks up appended chunk incrementally")
        # 连续多章都以同一个短句开头（网文常见）时，追更不能把新章误判成重复丢掉
        def short_chapter(i):
            return f"第{i}章 短句开头{i}\n\n傍晚\n\n这是第{i}章的独有正文内容，用来区分不同章节。"
        short_txt = "\n\n".join(short_chapter(i) for i in range(1, 6))
        r = call("/api/import", {"files": [{"name": "短句开头.txt", "data_b64": base64.b64encode(short_txt.encode("utf-8")).decode()}]})
        sbid = r["book"]["id"]
        check(r["book"]["chapter_count"] == 5, f"short-opening book created: {r['book']['chapter_count']}")
        add_short = "\n\n".join(short_chapter(i) for i in range(4, 9))
        r = call(f"/api/book/{sbid}/append", {"text": add_short})
        check(r["ok"] and r["added"] == 3 and r["skipped"] == 2 and r["book"]["chapter_count"] == 8,
              f"append keeps chapters with same short opening: added={r.get('added')} skipped={r.get('skipped')}")
        r = call(f"/api/book/{sbid}/append", {"text": add_short})
        check(r["ok"] and r["added"] == 0 and r["skipped"] == 5, f"re-append short-opening all skipped: {r['added']}/{r['skipped']}")
        # 老版本分块书（header 无 fp / 无 fp_version）：追更时按需回填指纹，去重仍正确
        old_id = "b01d000f0a01"
        old_body = [{"index": i, "title": f"第{i + 1}章 短句开头{i + 1}", "paragraphs": ["傍晚", f"这是第{i + 1}章的独有正文内容，用来区分不同章节。"],
                     "en": None, "en_title": None} for i in range(3)]
        os.makedirs(os.path.join(tmp, "chapters", old_id), exist_ok=True)
        with open(os.path.join(tmp, "chapters", old_id, "chunk-00000.json"), "w", encoding="utf-8") as f:
            json.dump(old_body, f, ensure_ascii=False)
        old_meta = {
            "id": old_id, "title": "老书无指纹", "author": "", "lang": "zh", "source_type": "txt",
            "exam": "cet4", "created_at": 1, "updated_at": 1, "last_chapter": 0, "last_scroll": 0.0, "last_read_at": 0,
            "storage": 2,
            "chapters": [[c["title"], "", "none", len(c["paragraphs"]), sum(len(p) for p in c["paragraphs"]),
                          hashlib.sha1("傍晚".encode("utf-8")).hexdigest()[:20]] for c in old_body],
        }
        with open(os.path.join(tmp, "books", old_id + ".json"), "w", encoding="utf-8") as f:
            json.dump(old_meta, f, ensure_ascii=False)
        old_add = "\n\n".join(short_chapter(i) for i in range(4, 6))
        r = call(f"/api/book/{old_id}/append", {"text": old_add})
        check(r["ok"] and r["added"] == 2 and r["skipped"] == 0 and r["book"]["chapter_count"] == 5,
              f"old book backfills fp and keeps short-opening chapters: {r.get('added')}/{r.get('skipped')}")
        r = call(f"/api/book/{old_id}/append", {"text": old_add})
        check(r["ok"] and r["added"] == 0 and r["skipped"] == 2, f"old book re-append skipped by fp: {r['added']}/{r['skipped']}")
        with open(os.path.join(tmp, "books", old_id + ".json"), encoding="utf-8") as f:
            old_saved = json.load(f)
        check(old_saved.get("fp_version") == 1 and all(h[6] for h in old_saved["chapters"]),
              "old book meta persisted fp + fp_version")
        # 标题归一化去重：全角数字 / 中文数字章号 / 标点差异的同一章不会被重复追加
        for dup_title in ("第１章　甲\n完全不同的另一版正文内容。", "第一回：甲！\n又是不同的正文内容。"):
            r = call(f"/api/book/{abid}/append", {"text": dup_title})
            check(r["ok"] and r["added"] == 0 and r["skipped"] == 1 and r["book"]["chapter_count"] == 40,
                  f"append dedupes normalized title variant: {r.get('added')}/{r.get('skipped')}")
        # 开头四段相同、结尾不同 → 不能误判为重复（尾部分指纹参与去重）
        head4 = "\n\n".join(["第一段相同。", "第二段相同。", "第三段相同。", "第四段相同。"])
        r = call(f"/api/book/{sbid}/append", {"text": head4 + "\n\n甲章结尾。"})
        sb1 = r["book"]["chapter_count"]
        r = call(f"/api/book/{sbid}/append", {"text": head4 + "\n\n乙章结尾。"})
        check(r["ok"] and r["added"] == 1 and r["book"]["chapter_count"] == sb1 + 1,
              f"append keeps chapters with same head but different tail: {r.get('added')}/{r.get('skipped')}")
        r = call(f"/api/book/{sbid}/append", {"text": head4 + "\n\n乙章结尾。"})
        check(r["ok"] and r["added"] == 0 and r["skipped"] == 1, f"append same head+tail still deduped: {r['added']}/{r['skipped']}")

        print("== 重新导入正文（同书替换，保留翻译 / 笔记 / 进度） ==")
        rb_txt = ("第一章 甲\n甲的第一段内容。\n\n"
                  "第二章 乙\n乙的第一段内容。\n\n"
                  "第三章 丙\n丙的第一段内容。\n")
        r = call("/api/import", {"files": [{"name": "重导测试.txt", "data_b64": base64.b64encode(rb_txt.encode("utf-8")).decode()}]})
        rbid = r["book"]["id"]
        call(f"/api/book/{rbid}/translate", {"mode": "list", "chapters": [0]})
        t0 = time.time()
        while time.time() - t0 < 30:
            job = call(f"/api/book/{rbid}/job")["job"]
            if job["status"] != "running":
                break
            time.sleep(0.3)
        call(f"/api/book/{rbid}/progress", {"chapter": 2, "scroll": 120})
        n_res = call("/api/notes", {"action": "add", "book_id": rbid, "book_title": "重导测试", "chapter": 2,
                                    "chapter_title": "第三章 丙", "para": 0, "quote_zh": "丙的第一段内容。", "note": "好句"})
        call("/api/vocab", {"action": "add", "word": "testword", "familiarity": "new", "book_id": rbid,
                            "book_title": "重导测试", "chapter": 2, "context_en": "x", "context_zh": "y"})
        bm_res = call(f"/api/book/{rbid}/bookmark", {"chapter": 2, "para": 0})
        rb_bmid = bm_res["bookmark"]["id"]
        # 新文本在第二章前插了一章：第一、二、三章的位置变为 0、2、3
        rb_new = ("第一章 甲\n甲的第一段内容。\n\n"
                  "番外 补章\n补章的正文内容。\n\n"
                  "第二章 乙\n乙的第一段内容。\n\n"
                  "第三章 丙\n丙的第一段内容。\n")
        r = call(f"/api/book/{rbid}/reimport", {"text": rb_new})
        check(r["ok"] and r["chapter_count"] == 4 and r["kept_translated"] == 1 and r["book"]["chapter_count"] == 4,
              f"reimport keeps translated chapter: { {k: r.get(k) for k in ('chapter_count', 'kept_translated', 'notes_moved', 'vocab_moved')} }")
        rc0 = call(f"/api/book/{rbid}/chapter/0")
        rc1 = call(f"/api/book/{rbid}/chapter/1")
        rc2 = call(f"/api/book/{rbid}/chapter/2")
        check(rc0["status"] == "done" and rc0["en"] and rc0["en"][0].startswith("EN[") and rc0["paragraphs"] == ["甲的第一段内容。"],
              f"reimport carries over translation by content: {rc0['status']} {rc0.get('en')}")
        check(rc1["title"] == "番外 补章" and rc1["paragraphs"] == ["补章的正文内容。"] and rc2["title"] == "第二章 乙"
              and rc2["paragraphs"] == ["乙的第一段内容。"] and rc2["status"] == "none",
              "reimport rewrites chapter content/order")
        notes_after = call("/api/notes")
        nitem = next(x for x in notes_after["items"] if x["id"] == n_res["item"]["id"])
        check(nitem["chapter"] == 3 and nitem["chapter_title"] == "第三章 丙" and r["notes_moved"] == 1,
              f"reimport remaps note chapter index: {nitem['chapter']} moved={r.get('notes_moved')}")
        vocab_after = call("/api/vocab")["words"]
        vitem = next(x for x in vocab_after if x["word"] == "testword")
        check(vitem["chapter"] == 3 and r["vocab_moved"] == 1, f"reimport remaps vocab chapter index: {vitem['chapter']}")
        rb_sum = call(f"/api/book/{rbid}")["book"]
        check(rb_sum["last_chapter"] == 3 and r["last_chapter"] == 3, f"reimport remaps reading progress: {rb_sum['last_chapter']}")
        rb_full = call(f"/api/book/{rbid}")
        check(r.get("bookmarks_moved") == 1 and rb_full.get("bookmarks") and rb_full["bookmarks"][0]["id"] == rb_bmid
              and rb_full["bookmarks"][0]["chapter"] == 3, f"reimport remaps bookmark: {r.get('bookmarks_moved')} {rb_full.get('bookmarks')}")
        check(call("/api/search", {"query": "补章的正文内容"})["results"] and
              any(x["book_id"] == rbid and x["chapter_index"] == 1 for x in call("/api/search", {"query": "补章的正文内容"})["results"]),
              "search index picks up reimported content")
        # 增量同步（重写 chunk 后删旧行 + 插新行）后 FTS 索引必须与 paras 表一致
        fc = sqlite3.connect(os.path.join(tmp, "search_index.sqlite"))
        fts_int_ok = True
        try:
            fc.execute("INSERT INTO paras_fts(paras_fts) VALUES('integrity-check')")
        except sqlite3.Error:
            fts_int_ok = False
        fc.close()
        check(fts_int_ok, "fts index integrity after incremental chunk rewrite")
        # 重新导入后章节变少：多余的 chunk 文件要清掉，旧章节读不到
        shrink_txt = "".join(f"第{i}章 章{i}\n这是第{i}章的正文。\n\n" for i in range(1, 35))
        r = call("/api/import", {"files": [{"name": "缩水.txt", "data_b64": base64.b64encode(shrink_txt.encode("utf-8")).decode()}]})
        shid = r["book"]["id"]
        check(r["book"]["chapter_count"] == 34, f"shrink book created: {r['book']['chapter_count']}")
        r = call(f"/api/book/{shid}/reimport", {"text": "第一章 甲\n新正文一。\n\n第二章 乙\n新正文二。\n"})
        sh_chunks = sorted(os.listdir(os.path.join(tmp, "chapters", shid)))
        check(r["ok"] and r["chapter_count"] == 2 and sh_chunks == ["chunk-00000.json"] and r["book"]["chapter_count"] == 2,
              f"reimport removes stale chunks: {sh_chunks}")
        try:
            call(f"/api/book/{shid}/chapter/33")
            check(False, "reimport removed chapter should 404")
        except urllib.error.HTTPError as e:
            check(e.code == 404, f"removed chapter 404 got {e.code}")
        for bad in ({"text": "短"}, {"text": ""}):
            try:
                call(f"/api/book/{rbid}/reimport", bad)
                check(False, "bad reimport should fail")
            except urllib.error.HTTPError as e:
                check(e.code == 400, f"bad reimport 400 got {e.code}")

        print("== 书签 ==")
        r = call(f"/api/book/{bid}/bookmark", {"chapter": 0, "para": 1})
        check(r["ok"] and r["bookmark"]["chapter"] == 0 and r["bookmark"]["para"] == 1 and r["bookmark"]["title"] == "第一章 开头"
              and "中间有一段" in r["bookmark"]["snippet"], f"bookmark add: {r.get('bookmark')}")
        bmid = r["bookmark"]["id"]
        r = call(f"/api/book/{bid}/bookmark", {"chapter": 0, "para": 1})
        check(r.get("exists") is True and len(r["bookmarks"]) == 1, "bookmark same position dedupes")
        r = call(f"/api/book/{bid}/bookmark", {"chapter": 5, "para": 99})
        check(r["bookmark"]["chapter"] == 2 and r["bookmark"]["para"] == 0, f"bookmark clamps chapter/para: {r['bookmark']}")
        bk = call(f"/api/book/{bid}")
        check(len(bk.get("bookmarks") or []) == 2, "bookmarks listed in book meta")
        r = call(f"/api/book/{bid}/bookmark", {"action": "delete", "id": bmid})
        check(r["ok"] and len(r["bookmarks"]) == 1, "bookmark delete")
        r = call(f"/api/book/{eid}/bookmark", {"chapter": 0, "para": 0})
        check(r["ok"] and len(r["bookmarks"]) == 1 and r["bookmark"]["snippet"], "bookmark on epub book")

        print("== 书籍信息 / 封面 ==")
        png_b64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
        upd = call(f"/api/book/{eid}/update", {"author": "测试作者"})
        check(upd["book"]["author"] == "测试作者", "book author saved")
        r = call(f"/api/book/{eid}/cover", {"data_b64": png_b64, "mime": "image/png"})
        check(r["book"]["has_cover"] is True and r["book"]["cover_updated_at"] > 0, f"cover uploaded: {r['book'].get('has_cover')}")
        with urllib.request.urlopen(f"{base}/api/book/{eid}/cover", timeout=30) as cr:
            body = cr.read()
            check(cr.status == 200 and cr.headers.get("Content-Type") == "image/png" and body.startswith(b"\x89PNG"), "cover served as png")
        try:
            call(f"/api/book/{eid}/cover", {"data_b64": base64.b64encode(b"not an image").decode(), "mime": "text/plain"})
            check(False, "bad cover should fail")
        except urllib.error.HTTPError as e:
            check(e.code == 400, f"bad cover 400 got {e.code}")
        r = call(f"/api/book/{eid}/cover", {"data_b64": png_b64, "mime": "image/png"})
        r = call(f"/api/book/{eid}/cover", {"clear": True})
        check(r["book"]["has_cover"] is False, "cover cleared")
        try:
            call(f"/api/book/{eid}/cover")
            check(False, "cleared cover should 404")
        except urllib.error.HTTPError as e:
            check(e.code == 404, f"cleared cover 404 got {e.code}")
        call(f"/api/book/{eid}/cover", {"data_b64": png_b64, "mime": "image/png"})
        cover_file = os.path.join(tmp, "covers", f"{eid}.png")
        check(os.path.isfile(cover_file), "cover file written")

        print("== 删除 ==")
        r = call(f"/api/book/{eid}/delete", {})
        check(r["ok"], "delete epub book")
        check(not os.path.exists(cover_file), "cover file removed with book")
        check(not os.path.exists(os.path.join(tmp, "chapters", eid)), "chapter files removed with book")
        with open(os.path.join(tmp, "bookmarks.json"), encoding="utf-8") as f:
            bm_raw = json.load(f)
        check(eid not in bm_raw, "bookmarks removed with deleted book")
        r = call("/api/search", {"query": "电子书第一段"})
        check(not any(x["book_id"] == eid for x in r["results"]), "deleted book removed from search index")
        with open(index_path, encoding="utf-8") as f:
            idx_del = json.load(f)
        check(eid not in idx_del.get("books", {}), "deleted book removed from summary index")
        st = call("/api/state")
        ids = [b["id"] for b in st["books"]]
        check(eid not in ids and bid in ids and mid in ids, "books after delete")
        # 删除不存在的书返回 404 JSON
        try:
            call("/api/book/b000000000000/delete", {})
            check(False, "delete missing should 404")
        except urllib.error.HTTPError as e:
            check(e.code == 404, f"delete missing 404 got {e.code}")

        print("== 旧格式书籍自动迁移 ==")
        legacy_id = "bdeadbeef0001"
        legacy = {
            "id": legacy_id, "title": "旧格式书", "author": "", "lang": "zh", "source_type": "txt",
            "exam": "cet4", "created_at": 1, "updated_at": 1, "last_chapter": 0, "last_scroll": 0.0, "last_read_at": 0,
            "chapters": [
                {"index": 0, "title": "第一章 旧", "paragraphs": ["旧格式正文一。", "旧格式正文二。"], "en": None, "en_title": None},
                {"index": 1, "title": "第二章 旧", "paragraphs": ["第二章旧正文。"], "en": ["Old English."], "en_title": "Old Chapter"},
            ],
        }
        legacy_path = os.path.join(tmp, "books", legacy_id + ".json")
        with open(legacy_path, "w", encoding="utf-8") as f:
            json.dump(legacy, f, ensure_ascii=False)
        lb = call(f"/api/book/{legacy_id}")
        check(lb["book"]["chapter_count"] == 2 and lb["chapters"][0]["title"] == "第一章 旧"
              and lb["chapters"][1]["status"] == "done", f"legacy book readable before migration: {lb}")
        lch0 = call(f"/api/book/{legacy_id}/chapter/0")
        lch1 = call(f"/api/book/{legacy_id}/chapter/1")
        check(lch0["paragraphs"] == ["旧格式正文一。", "旧格式正文二。"] and lch1["en"] == ["Old English."]
              and lch1["en_title"] == "Old Chapter" and lch1["status"] == "done", "legacy chapter content preserved")
        with open(legacy_path, encoding="utf-8") as f:
            migrated = json.load(f)
        legacy_dir = os.path.join(tmp, "chapters", legacy_id)
        check(migrated.get("storage") == 2 and all("paragraphs" not in c for c in migrated["chapters"])
              and os.path.isfile(os.path.join(legacy_dir, "chunk-00000.json")), "legacy book migrated to meta + chapter chunk files")
        r = call(f"/api/book/{legacy_id}/append", {"text": "第一章 旧\n旧格式正文一。\n\n第三章 新\n新追加正文。"})
        check(r["added"] == 1 and r["skipped"] == 1 and r["book"]["chapter_count"] == 3
              and len(json.load(open(os.path.join(legacy_dir, "chunk-00000.json"), encoding="utf-8"))) == 3,
              f"append after migration dedupes by header: {r['added']}/{r['skipped']}")
        check(call(f"/api/book/{legacy_id}/chapter/2")["paragraphs"] == ["新追加正文。"], "appended chapter readable")

        print("== 重启后持久化 ==")
        proc.terminate()
        proc.wait(timeout=10)
        # 故意改旧索引里的摘要和文件指纹，验证启动时能按 mtime/size 校验并自动重建
        with open(index_path, encoding="utf-8") as f:
            idx_tamper = json.load(f)
        idx_tamper["books"][bid]["mtime_ns"] = 0
        idx_tamper["books"][bid]["summary"]["chapter_count"] = 999
        with open(index_path, "w", encoding="utf-8") as f:
            json.dump(idx_tamper, f, ensure_ascii=False)
        # 搜索索引是缓存：删掉整份，验证重启后预热/搜索能自动重建
        for suf in ("", "-wal", "-shm"):
            try:
                os.remove(os.path.join(tmp, "search_index.sqlite" + suf))
            except OSError:
                pass
        proc = subprocess.Popen([sys.executable, os.path.join(ROOT, "server.py"), "--port", str(srv_port), "--no-browser"],
                                cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        st = wait_server()
        ids = [b["id"] for b in st["books"]]
        check(bid in ids and mid in ids, "books persisted after restart")
        b_bid = next(b for b in st["books"] if b["id"] == bid)
        check(b_bid["chapter_count"] == bid_chapter_count, f"stale summary index rebuilt after restart: {b_bid['chapter_count']} vs {bid_chapter_count}")
        with open(index_path, encoding="utf-8") as f:
            idx_fixed = json.load(f)
        check(idx_fixed["books"][bid]["mtime_ns"] > 0 and idx_fixed["books"][bid]["summary"]["chapter_count"] == bid_chapter_count,
              "summary index repaired on disk")
        check(st["config"]["active"]["has_key"] is True and st["config"]["exam"] == "cet4" and len(st["config"]["services"]) == 1, "config persisted")
        bk_after = call(f"/api/book/{bid}")
        check(bk_after["book"]["last_chapter"] == 1 and abs(bk_after["book"]["last_scroll"] - 0.42) < 1e-3,
              "progress persisted after restart (sidecar)")
        ch1 = call(f"/api/book/{bid}/chapter/1")
        check(ch1["status"] == "done" and ch1["en"][0].startswith("EN["), "translation persisted")
        r = call("/api/search", {"query": "reluctantly"})
        check(any(x["book_id"] == bid for x in r["results"]), "search works after restart with rebuilt index")
    finally:
        try:
            proc.terminate()
            proc.wait(timeout=5)
        except Exception:
            pass
        try:
            web.shutdown()
            web.server_close()
        except Exception:
            pass
        mock.shutdown()
        mock.server_close()
        time.sleep(0.3)
        shutil.rmtree(tmp, ignore_errors=True)

    print(f"\n{PASS} passed, {FAIL} failed")
    return 1 if FAIL else 0


if __name__ == "__main__":
    sys.exit(run())

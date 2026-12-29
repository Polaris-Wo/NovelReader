# -*- coding: utf-8 -*-
"""核心模块单元测试：导入解析 / 提示词与返回解析 / 词典。运行: python tests/test_core.py"""
import io
import json
import os
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import ai  # noqa: E402
import dict_service  # noqa: E402
import importer  # noqa: E402

PASS = 0
FAIL = 0


def check(cond, name):
    global PASS, FAIL
    if cond:
        PASS += 1
    else:
        FAIL += 1
        print("  FAIL:", name)


def make_epub():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("mimetype", "application/epub+zip")
        z.writestr("META-INF/container.xml", """<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>""")
        z.writestr("OEBPS/content.opf", """<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>测试之书</dc:title><dc:creator>某人</dc:creator></metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="c1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/>
    <item id="img" href="img/a.jpg" media-type="image/jpeg"/>
  </manifest>
  <spine><itemref idref="nav"/><itemref idref="c1"/><itemref idref="c2"/></spine>
</package>""")
        z.writestr("OEBPS/nav.xhtml", "<html><body><nav><a href='text/ch1.xhtml'>目录</a></nav></body></html>")
        z.writestr("OEBPS/text/ch1.xhtml", """<html xmlns="http://www.w3.org/1999/xhtml"><head><title>t</title><style>p{color:red}</style></head>
<body><h1>第一章 开始</h1><p>这是第一段&amp;内容。</p><p>第二段
换行。</p><script>bad()</script></body></html>""")
        z.writestr("OEBPS/text/ch2.xhtml", "<html><body><h2>第二章 继续</h2><p>第二章的正文。</p><p>又一段。</p></body></html>")
    return buf.getvalue()


def test_importer():
    print("== importer ==")
    # TXT 分章
    txt = "书名\n\n第一章 初入\n段落一。\n\n段落二。\n第二章 再会\n段落三。\n第三章 终局\n段落四。\n"
    data = txt.encode("gb18030")
    book = importer.parse_txt(data, "我的书.txt")
    check(book["title"] == "我的书", "txt title")
    check(len(book["chapters"]) == 3, f"txt chapters=3 got {len(book['chapters'])}")
    check(book["chapters"][0]["title"] == "第一章 初入", "txt ch title")
    check(book["chapters"][0]["paragraphs"] == ["段落一。", "段落二。"], "txt ch paragraphs")
    # 没有章节标记的 TXT 按长度切
    long_txt = "\n".join(["这是一个很长的句子。" * 20] * 100)
    b2 = importer.parse_txt(long_txt.encode("utf-8"), "无章.txt")
    check(len(b2["chapters"]) >= 3, f"txt split by length got {len(b2['chapters'])}")
    check(b2["chapters"][0]["title"].startswith("第"), "auto title")
    # 多个 md 文件
    files = [("我在洪荒造系统/第二章 第一个人.md", None, "# 第二章 第一个人\n\n正文二。\n\n**加粗**内容。".encode()),
             ("我在洪荒造系统/第一章 穿越.md", None, "正文一。".encode()),
             ("我在洪荒造系统/第十章 收尾.md", None, "正文十。".encode())]
    b3 = importer.parse_upload(files)
    check(b3["title"] == "我在洪荒造系统", f"md book title got {b3['title']}")
    check([c["title"] for c in b3["chapters"]] == ["第一章 穿越", "第二章 第一个人", "第十章 收尾"],
          f"md order got {[c['title'] for c in b3['chapters']]}")
    check(b3["chapters"][1]["paragraphs"][1] == "加粗内容。", f"md strip got {b3['chapters'][1]['paragraphs']}")
    # 单个 md
    b4 = importer.parse_md([("短篇.md", "## 第一章 甲\n内容甲\n\n## 第二章 乙\n内容乙\n".encode())])
    check(len(b4["chapters"]) == 2 and b4["title"] == "短篇", "single md split")
    # EPUB
    b5 = importer.parse_epub(make_epub(), "x.epub")
    check(b5["title"] == "测试之书" and b5["author"] == "某人", "epub meta")
    check(len(b5["chapters"]) == 2, f"epub chapters got {len(b5['chapters'])}")
    check(b5["chapters"][0]["title"] == "第一章 开始", f"epub ch title got {b5['chapters'][0]['title']}")
    check(b5["chapters"][0]["paragraphs"] == ["这是第一段&内容。", "第二段 换行。"], f"epub paras got {b5['chapters'][0]['paragraphs']}")
    check(b5["chapters"][1]["paragraphs"] == ["第二章的正文。", "又一段。"], "epub ch2 paras")


def test_article():
    print("== article ==")
    html = """<html><head><title>标题 - 站点</title><script>var x=1;</script></head><body>
    <nav><a href="/">首页</a> 导航链接</nav>
    <article><h1>真正的标题</h1><p>第一段足够长的正文内容，包含一些文字。</p><p>第二段正文内容，也同样足够长。</p></article>
    <footer>页脚版权信息，不应出现</footer></body></html>"""
    a = importer.extract_article(html)
    check(a["title"] == "标题 - 站点" and a["h1"] == "真正的标题", f"article title/h1: {a['title']} / {a['h1']}")
    check(a["paragraphs"] == ["第一段足够长的正文内容，包含一些文字。", "第二段正文内容，也同样足够长。"], f"article paras: {a['paragraphs']}")
    html2 = '<html><body><div id="content">第一段中文小说正文内容在这里<br><br>第二段中文小说正文内容在这里<br>第三段内容也在同一个div里面</div></body></html>'
    a2 = importer.extract_article(html2)
    check(len(a2["paragraphs"]) == 3 and a2["paragraphs"][1].startswith("第二段") and a2["paragraphs"][2].startswith("第三段"), f"div+br paras: {a2['paragraphs']}")
    check(importer.extract_article("<html><body><nav>只有导航</nav><script>x()</script></body></html>")["paragraphs"] == [], "empty article")


def test_online_parse():
    print("== online ==")
    import online
    txt = ("Header stuff\n*** START OF THE PROJECT GUTENBERG EBOOK TEST ***\n"
           "Contents\n CHAPTER I.     Down the Rabbit-Hole\n CHAPTER II.    The Pool of Tears\n\n"
           "CHAPTER I.\n\nDown the Rabbit-Hole\n\n"
           "First paragraph of chapter one, which is long enough to be kept as a real paragraph.\n\n"
           "Second paragraph of chapter one, also long enough to matter here.\n\n"
           "CHAPTER II.\n\nThe Pool of Tears\n\n"
           "Curiouser and curiouser! cried Alice, opening out like the largest telescope.\n\n"
           "*** END OF THE PROJECT GUTENBERG EBOOK TEST ***\nLicence text should be removed.\n")
    chs = online.parse_gutenberg_text(txt)
    check(len(chs) == 2, f"gutenberg chapters=2 got {len(chs)}")
    check(chs[0]["title"] == "CHAPTER I Down the Rabbit-Hole", f"gutenberg title: {chs[0]['title']}")
    check(len(chs[0]["paragraphs"]) == 2 and chs[0]["paragraphs"][0].startswith("First paragraph"), f"gutenberg paras: {chs[0]['paragraphs']}")
    check(all("Licence" not in p for c in chs for p in c["paragraphs"]), "footer removed")
    plain = online.parse_gutenberg_text("Only one block of text without chapter headings.\n\nSecond paragraph here.\n")
    check(len(plain) == 1 and plain[0]["title"] == "Full Text" and len(plain[0]["paragraphs"]) == 2, f"plain text fallback: {plain}")


def test_ai_parse():
    print("== ai ==")
    # URL 归一化
    check(ai.normalize_url("https://api.deepseek.com/v1") == "https://api.deepseek.com/v1/chat/completions", "url v1")
    check(ai.normalize_url("https://api.deepseek.com") == "https://api.deepseek.com/v1/chat/completions", "url root")
    check(ai.normalize_url("https://x.com/v1/chat/completions") == "https://x.com/v1/chat/completions", "url full")
    # 解析各种返回
    t, got = ai.parse_translation_response('{"title_en":"Ch 1","paragraphs":[{"id":0,"en":"Hello"},{"id":1,"en":"World"}]}', [0, 1])
    check(t == "Ch 1" and got == {0: "Hello", 1: "World"}, "parse object")
    t, got = ai.parse_translation_response('好的，结果如下：\n```json\n[{"id": 2, "en": "Two"}, {"id": "3", "translation": "Three"}]\n```', [2, 3])
    check(got == {2: "Two", 3: "Three"} and t is None, f"parse list w/ fences got {got}")
    t, got = ai.parse_translation_response('{"paragraphs":[{"id":0,"en":"A"},{"id":9,"en":"X"}]}', [0])
    check(got == {0: "A"}, "filter unexpected ids")
    try:
        ai.parse_translation_response("sorry, I cannot do that", [0])
        check(False, "should raise on garbage")
    except ValueError:
        check(True, "raise on garbage")
    # 提示词里包含考纲名和术语表
    msgs = ai.translation_messages("cet4", "书名", "第一章", "林峰=Lin Feng", None, [{"id": 0, "zh": "你好"}], True)
    check("四级" in msgs[0]["content"], "prompt has exam")
    check("Lin Feng" in msgs[1]["content"] and '"zh": "你好"' in msgs[1]["content"], "prompt has glossary & payload")
    msgs = ai.rewrite_messages("cet4", "书名", "第一章", "林峰=Lin Feng",
                               [{"id": 0, "zh": "他拿着旧日志。", "en": "He held the old logbook.", "beyond": ["logbook"]}])
    check("四级" in msgs[0]["content"] and "对照中文原文" in msgs[0]["content"] and "只替换" in msgs[0]["content"], "rewrite prompt exam rules")
    check('"zh": "他拿着旧日志。"' in msgs[1]["content"] and '"en": "He held the old logbook."' in msgs[1]["content"]
          and '"beyond_words": ["logbook"]' in msgs[1]["content"] and "林峰=Lin Feng" in msgs[1]["content"], "rewrite payload has zh+en+beyond")
    check("id" in msgs[0]["content"] and "JSON" in msgs[0]["content"], "prompt asks JSON")


def test_dict():
    print("== dict ==")
    d = dict_service.Dictionary(os.path.join(ROOT, "data", "dictionary.sqlite"))
    r = d.lookup("went", "cet4")
    check(r["lemma"] == "go" and r["level"] == "in", f"went got {r['lemma']},{r['level']}")
    r = d.lookup("children", "gk")
    check(r["lemma"] == "child" and r["level"] == "in", "children")
    r = d.lookup("reluctantly", "cet4")
    check(r["level"] == "beyond" and r["gloss"] == "不情愿地；勉强地", f"reluctantly got {r}")
    r = d.lookup("abandon", "gk")
    check(r["target"] is True and r["level"] == "in", "abandon target gk")
    r = d.lookup("abandon", "cet4")
    check(r["target"] is False and r["level"] == "in", "abandon not target cet4")
    check(len(r.get("definition", "")) > 10, f"english definition present: {r.get('definition','')[:30]}")
    check(d.lookup("reluctantly", "cet4")["definition"] == "r. with reluctance", "definition for reluctantly")
    g = d.lookup("great", "gk")
    check("\n" in g["translation"] and "\\n" not in g["translation"], f"multi-line translation normalized: {g['translation']!r}")
    check("\n" in g["definition"] and "\\n" not in g["definition"], "multi-line definition normalized")
    r = d.lookup("zzzznotaword", "cet4")
    check(r["found"] is False and r["level"] == "unknown", "unknown word")
    r = d.lookup("after all", "cet4")
    check(r["found"] and r.get("phrase") and r["level"] == "phrase" and "毕竟" in r["translation"], f"phrase after all: {r}")
    r = d.lookup("After  All", "cet4")
    check(r["found"] and r.get("phrase") and r["word"] == "after all", "phrase normalized spaces/case")
    r = d.lookup("he is", "cet4")
    check(r["found"] is False, "stop-word-only phrase not in dict")
    for w in ("was", "were", "couldn't", "didn't", "don't", "wasn't", "isn't", "won't", "can't", "it's"):
        r = d.lookup(w, "cet4")
        check(r["level"] != "beyond" and r["level"] != "unknown", f"inflection/contraction not beyond: {w} got {r['level']}")
    check(d.lookup("was", "cet4")["lemma"] == "be", "was lemma be")
    check("不能" in d.lookup("couldn't", "cet4")["translation"], "couldn't keeps its own meaning")
    # 超纲词扫描：人名/专有名词与术语表词不算超纲
    import server as srv
    srv.DICT = d
    words = srv.find_beyond_words("Lin Feng held the old logbook and whispered reluctantly.", "cet4", "")
    check(words == ["logbook", "reluctantly"], f"beyond scan skips proper names: {words}")
    words = srv.find_beyond_words("Lin Feng held the old logbook and whispered reluctantly.", "cet4", "林峰=Lin Feng\n日志=logbook")
    check(words == ["reluctantly"], f"beyond scan skips glossary terms: {words}")
    check(dict_service.make_gloss("n. 苹果, 家伙\n[医] 苹果") == "苹果；家伙", "gloss pos strip")
    check(len(dict_service.public_exams()) == 6, "6 exams")
    # 章节内容指纹：首段是短句时不能只看首段，否则不同章节会撞车
    a = srv._chapter_fp(["傍晚", "甲章独有的正文内容，写长一点保证足以区分。"])
    b = srv._chapter_fp(["傍晚", "乙章独有的正文内容，写长一点保证足以区分。"])
    check(a and b and a != b, f"chapter fp separates same short opening: {a} {b}")
    same = srv._chapter_fp(["傍晚", "甲章独有的正文内容，写长一点保证足以区分。"])
    check(a == same, "chapter fp stable for same content")
    check(srv._chapter_fp(["  傍晚\n", "甲章独有的正文内容，写长一点保证足以区分。"]) == a, "chapter fp ignores whitespace")
    check(srv._chapter_fp([]) == "", "chapter fp empty for no paragraphs")
    # 开头四段完全相同、结尾不同：靠尾部指纹区分
    head4 = ["第一段内容。", "第二段内容。", "第三段内容。", "第四段内容。"]
    c1 = srv._chapter_fp(head4 + ["甲章结尾。"])
    c2 = srv._chapter_fp(head4 + ["乙章结尾。"])
    check(c1 != c2, "chapter fp tail separates same head")
    check(c1 == srv._chapter_fp(head4 + ["甲章结尾。"]), "chapter fp tail stable")
    # 章节标题归一化：全半角 / 中文数字章号 / 标点空白差异→同一个 key；上/下篇不合并
    k1 = srv._title_key("第一章 甲")
    check(k1 == srv._title_key("第１章　甲") == srv._title_key("第一回：甲！") == "#1:甲", f"title key variants: {k1}")
    check(srv._title_key("第3065章 实现愿望") == srv._title_key("第三千零六十五章 实现愿望！") == "#3065:实现愿望", "title key cn numerals")
    check(srv._title_key("第3065章 上") != srv._title_key("第3065章 下"), "title key keeps shang/xia distinct")
    check(srv._title_key("序章") != srv._title_key("楔子"), "title key non-numbered")
    # 句首判断（专有名词规则用）：与旧的前缀正则逻辑一致（含引号/括号结尾的句子）
    sample = 'He said, "hello." Lin Feng nodded (yes!) Then Tom ran.'
    check(srv._at_sentence_start(sample, 0) is True, "sentence start at 0")
    check(srv._at_sentence_start(sample, sample.index("Lin")) is True, "sentence start after quote")
    check(srv._at_sentence_start(sample, sample.index("Feng")) is False, "not sentence start mid-name")
    check(srv._at_sentence_start(sample, sample.index("Then")) is True, "sentence start after paren")
    check(srv._at_sentence_start(sample, sample.index("hello")) is False, "not sentence start inside quote")
    toks, _keys, _ig = srv._analyze_en('Lin Feng went home. "Why?" She asked.')
    flags = {t["s"]: (t["at_start"], t["proper"]) for t in toks}
    check(flags["Lin"] == (True, True) and flags["Feng"] == (False, True)
          and flags["Why"] == (False, True) and flags["She"] == (True, False), f"analyze_en proper flags: {flags}")
    # 搜索索引：FTS 不可用时降级 LIKE；FTS 可用时与 LIKE 结果一致
    import sqlite3
    c = sqlite3.connect(":memory:")
    c.execute("CREATE TABLE paras (book_id TEXT, chapter INTEGER, para INTEGER, zh TEXT, en TEXT)")
    c.execute("CREATE TABLE search_meta (key TEXT PRIMARY KEY, value TEXT)")
    c.execute("INSERT INTO search_meta VALUES ('fts', 'none')")
    c.executemany("INSERT INTO paras VALUES (?,?,?,?,?)", [
        ("b1", 0, 0, "四合院的故事", "The courtyard story"),
        ("b1", 1, 0, "另一个章节", "another chapter")])
    h, n = srv._search_hits_db(c, ["courtyard"])
    check(n == 1 and ("b1", 0) in h, f"search falls back to LIKE when fts disabled: {n}")
    h, n = srv._search_hits_db(c, ["四合院"])
    check(n == 1, "search fallback works for short zh term")
    c.close()
    try:
        c2 = sqlite3.connect(":memory:")
        c2.execute("CREATE TABLE paras (book_id TEXT NOT NULL, chapter INTEGER NOT NULL, para INTEGER NOT NULL, zh TEXT NOT NULL, en TEXT NOT NULL DEFAULT '', PRIMARY KEY (book_id, chapter, para))")
        c2.execute("CREATE TABLE search_meta (key TEXT PRIMARY KEY, value TEXT)")
        c2.execute("INSERT INTO search_meta VALUES ('fts', 'trigram')")
        c2.execute("CREATE VIRTUAL TABLE paras_fts USING fts5(zh, en, content='paras', content_rowid='rowid', tokenize='trigram')")
        c2.executemany("INSERT INTO paras VALUES (?,?,?,?,?)", [
            ("b1", 0, 0, "四合院的故事", "The courtyard story"),
            ("b1", 1, 0, "另一个章节", "another chapter")])
        c2.execute("INSERT INTO paras_fts(rowid, zh, en) SELECT rowid, zh, en FROM paras")
        h1, n1 = srv._search_hits_db(c2, ["courtyard"])
        h2, n2 = srv._search_hits_like(c2, ["courtyard"])
        check(n1 == n2 == 1 and set(h1.keys()) == set(h2.keys()), f"fts and like agree: {n1}/{n2}")
        h3, n3 = srv._search_hits_db(c2, ["四合院", "院"])
        check(n3 == 1, f"fts path with long+short terms: {n3}")
        c2.close()
    except sqlite3.OperationalError:
        pass  # 老版本 SQLite 没有 trigram tokenizer，自动跳过


if __name__ == "__main__":
    test_importer()
    test_article()
    test_online_parse()
    test_ai_parse()
    test_dict()
    print(f"\n{PASS} passed, {FAIL} failed")
    sys.exit(1 if FAIL else 0)

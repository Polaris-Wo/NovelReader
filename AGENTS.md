# AGENTS.md · 小说精读器（NovelReader）开发手册

给后续接手这个仓库的 AI 助手 / 开发者看的速查手册。**新会话先读本文件 + `README.md`，不需要把全部代码重读一遍。**

- 仓库：https://github.com/Polaris-Wo/NovelReader （GitHub 用户 `Polaris-Wo`）
- 本机项目路径：`D:\Workspace\NovelReader`（Windows 11，Python 3.13，Node 22）
- 技术栈：Electron 桌面壳（`main.js` / `preload.js`）+ Python 标准库本地服务（`server.py`）+ 原生 JS 单页前端（`static/app.js`，无构建步骤）+ Inno Setup 安装包
- 当前版本：见 `server.py` 的 `APP_VERSION`（`package.json`、`installer.iss` 同步）

## 文件地图

| 文件 | 职责 |
|---|---|
| `main.js` | Electron 主进程：找 Python、起 `server.py`（随机空闲端口，日志 `%APPDATA%\NovelReader\server.log`）、无边框窗口 + 系统标题栏叠加、单实例、数据目录解析、`storage:*` IPC（选目录/迁移/切换后重启服务）、`toggle-fullscreen`、`set-theme`、外链用系统浏览器打开 |
| `preload.js` | `contextBridge` 暴露 `window.novelDesktop = { isDesktop, setTheme, version, toggleFullscreen, prefs:{load,save}, storage:{choose,switchTo,openFolder} }` |
| `server.py` | HTTP 服务（`127.0.0.1`）：静态文件 + 所有 `/api/*`。常量 `APP_VERSION`、`RELEASES_API`、`EXAMS`（在 dict_service）。核心函数：`load_config/save_config/public_config`（多模型服务）、`safe` 数据读写 `_atomic_write_json`、`get_book/save_book/book_summary/chapter_view/create_book/book_lang/chapter_status`、翻译任务 `start_job/run_job/translate_items`、`ONLINE_JOBS` + `_download_wikisource`、`load_vocab`、`load_stats/save_stats/today_str`、`fetch_url_html`、`_make_snippet` |
| `ai.py` | OpenAI 兼容接口：`chat()`（错误友好化）、`normalize_url()`、`translation_messages()` + `parse_translation_response()`（JSON 解析容错）、`explain_messages()`、`list_models()` + `models_url()`（同步模型） |
| `importer.py` | `parse_txt/parse_md/parse_epub/parse_upload`、`split_text_into_chapters`（0 个章节标题→按长度切；≥1 个→按「第X章」标题分章）、`extract_article()`（网页正文）、`decode_bytes` |
| `online.py` | 公版书库：`search_wikisource/fetch_wikisource/wikisource_subpages/fetch_wikisource_chapter`、`search_gutenberg/gutenberg_detail/fetch_gutenberg/parse_gutenberg_text`。地址可用环境变量覆盖（测试用）：`NOVELREADER_WIKISOURCE_API`、`NOVELREADER_GUTENBERG_BASE`、`NOVELREADER_RELEASES_API` |
| `dict_service.py` | `Dictionary.lookup(word, exam)`（ECDICT sqlite：音标/中英释义/tag/frq/bnc/exchange 词形还原/collins/oxford；词组 key 含空格，返回 `phrase:true`、`level:"phrase"`；内置 20000 条 LRU 查询缓存，可用 `NOVELREADER_DICT_CACHE` 调整）；`EXAMS` 考纲定义（tags / lower / target / hint）；`make_gloss()` |
| `static/index.html` | 外壳：`.titlebar`、左侧 `.rail`（首页 `#/`、书库 `#/library`、读书笔记 `#/notes`、生词本 `#/vocab`，设置 `#/settings` 在底部）、`#app`、`#word-pop`、`#sel-chip`、`#modal-root`、`#toast-root` |
| `static/app.js` | 全部前端逻辑（单文件）：状态 `S`（全局/偏好）/`R`（阅读器）/`V`（生词本）；路由 `route()`（hash）；视图 `showHome/showLibrary/showNotes/showReader/showVocab/showSettings`；阅读器 `renderReaderShell/renderReader/renderToc/renderChapterArea/renderEnTokens/showWordPopup`；选词浮动条 `#sel-chip`（记笔记 / 查词组 / AI 解析）；读书笔记 `showNotes/renderNotes/mdToHtml/openNoteEditor/openBookNoteEditor`；超纲词清理按钮 / 任务卡片；TTS `ttsSpeakList/ttsChapter/ttsStop`；全屏 `toggleFullscreen()`（body.fs）；`checkUpdate()`；全局点击分发（`[data-act]`、`[data-fam]`、`.w`、`.search-item`、`.add-option`…）。**所有拼进 innerHTML 的动态文本必须过 `esc()`** |
| `static/style.css` | 全部样式（CSS 变量主题、响应式）；历史更新以 `/* v1.x 新增 */` 区块追加在末尾 |
| `installer.iss` | Inno Setup 6 脚本：`MyAppVersion`、`VersionInfoVersion`、`AppId={{8E3B7A36-…}`；`[Code]` 里有：探测上次安装位置 `DetectPreviousRoot()`（注册表 InstallLocation → 桌面快捷方式「小说精读器.lnk」）、`KillOrphanServers()`（清理残留 python server.py，否则词典被占用覆盖失败）、迁移旧数据 `MigrateData()`（%APPDATA%\NovelReader\data 与旧安装 data → 新 `data`，只补缺不覆盖）、向导自定义页选「上级文件夹」、`/PARENT=` 参数 |
| `tools/build_dict.py` | `ecdict.csv` → `data/dictionary.sqlite`（`python tools/build_dict.py <csv> data/dictionary.sqlite`）；`tools/make_icon.py` 生成图标；`tools/ChineseSimplified.isl` Inno 中文语言包 |
| `tests/` | `test_core.py`（纯函数）、`test_e2e.py`（假 AI + 假维基文库/Gutenberg/GitHub + 真 server 子进程）、`mock_ai.py`（UI/Electron 测试用 mock 服务，含 `/v1/models`、`/article.html`、`/ws_api`、`/gutenberg/*`、`/github/releases/latest`）、`ui_check.mjs`（无头 Edge + CDP 操作前端界面）、`electron_check.mjs`（启动真实 Electron/打包 exe + CDP，`NR_EXE=...` 测打包版） |

## 数据与配置格式

- 词典释义：ECDICT 原始 `translation`/`definition` 里的分行是字面量 `\n`，`dict_service._clean_multiline()` 在 lookup 时统一转成真实换行；前端 `transHtml()`（static/app.js）按行并以 `a.` / `adv.` / `n.` 等词性小标签渲染（点词弹窗、生词本、复习、排行）。新增显示释义的地方请复用 `transHtml()`。
- 应用只作为桌面客户端使用：`server.py` 不再自动打开浏览器，也不提供网页版入口。

- **数据目录解析（main.js `loadDataDir()`）**：`NOVELREADER_DATA` 环境变量 > `%APPDATA%\NovelReader\storage.json`（设置里改过位置才有，`{"data_dir": "..."}`）> 安装版布局（exe 在 `<A>\app\` 下时用同级 `<A>\data`）> `%APPDATA%\NovelReader\data`
- `%APPDATA%\NovelReader\` 另有：`window.json`（窗口位置）、`prefs.json`（阅读偏好/主题，由 Electron 主进程 `prefs-load/prefs-save` IPC 读写；不要依赖 localStorage，窗口每次随机端口会导致 origin 变化）、`server.log`、Electron 自身的 Cache
- 超纲词清理：`server.find_beyond_words()` / `find_beyond_tokens()` 按与前端 `renderEnTokens` 相同的专有名词规则扫描，跳过术语表里的词；`clean_chapter()` 把「中文原文 + 当前英文 + 超纲词列表」交给 `ai.rewrite_messages()`，只接受让超纲词数量减少的改写；`mode:"cleanup"` 任务手动清理，`beyond_policy=disallow` 时翻译 `run_job` 末尾自动清理刚翻译的章节。
- **`config.json`（数据目录内）**：`{"exam": "cet4", "active_service": "s…", "services": [{"id","name","provider","base_url","api_key","model","models":[…],"temperature","timeout","created_at","updated_at"}]}`。旧格式 `{"api": {...}}` 在 `_normalize_config()` 里迁移成 id 固定为 `s_migrated` 的服务；`/api/config` 仍兼容旧 `api` 写法（配置里另有 `beyond_policy: allow|disallow`：`disallow` 时翻译后自动清理超纲词；书籍 JSON 可写 `beyond_policy` 覆盖全局，空/缺省=跟随全局）
- **`books/<book_id>.json`（存储 v2：元数据）**：`{"id","title","author","cover_ext",...,"storage":2,"fp_version":1,"chapters":[header...]}`；每章 header 在内存里是 `{"index","title","en_title","status":"none|partial|done","para_count","total_chars","first_key","fp"}`（`first_key` 是旧版首段前 80 字的短哈希，仅保留兼容；`fp` 是追更去重用的内容指纹——前 4 段累计约 200 字 + 最后 2 段约 100 字的归一化哈希，避免「傍晚」这类短首段、开头套话相同的章节撞车导致追更丢章；标题去重另用 `_title_key()`（NFKC、中文数字章号转阿拉伯数字、去空白标点）；老书无 `fp`/`fp_version` 时在追更时 `_ensure_chapter_fps` 按需回填一次，指纹算法升级（`CHAPTER_FP_VERSION` 变化）时全量重算），落盘时压缩成数组 `[title,en_title,status,para_count,total_chars,first_key,fp]`，`get_book` 时展开。旧版整书 JSON（章节直接含 `paragraphs`/`en`）在 `get_book` 时自动迁移：正文写入 `chapters/<book_id>/chunk-00000.json` 等块文件（每块 `CHAPTER_CHUNK_SIZE=32` 章，每块是章节 body 数组：`{index,title,paragraphs,en,en_title}`），元数据原子写回并更新摘要索引
- **`chapters/<book_id>/chunk-*.json`**：分块章节正文；`get_chapter/save_chapter/save_chapters` 是唯一入口（内存有 32 块 LRU 缓存 `CHUNK_CACHE`；写一章只重写所属块及变化后的 header，不改整本书；删除书时整个 `chapters/<book_id>/` 一并删除）
- **`books/<book_id>.json` 旧格式兼容**：`lang=="en"`（Gutenberg 原版）时 `paragraphs` 即英文正文、不翻译；章节 `en` 与 `paragraphs` 等长、按段对齐（翻译失败的段为 `null`）
- **`vocab.json`**：`[{word, display, phonetic, translation, tags[], tag_names[], context_en, context_zh, book_id, book_title, chapter, familiarity:"new|fuzzy|known", added_at, updated_at, review_count, wrong_count}]`
- **`stats.json`**：`{"total_clicks", "lookups": {word: {word, display, count, first, last, saved, daily:{date:count}}}, "daily": {date: {clicks, added}}, "reading": {"total": sec, "daily": {date: sec}, "books": {book_id: sec}}}`
- **`progress.json`**：`{book_id: {last_chapter, last_scroll, last_read_at}}`。阅读进度单独写这个轻量文件，避免翻章/滚动时重写整本 `books/<id>.json`；`get_book` 载入时覆盖书籍 JSON 里的同名字段，缺失时回退书籍 JSON
- **`bookmarks.json`**：`{book_id: [{id, chapter, para, title, snippet, created_at}]}`（书签单独存文件；同一 chapter+para 不重复添加；删书 / 重新导入时跟随章节映射清理）
- 后端 `BOOKS` 是 `OrderedDict` 实现的 LRU 缓存（默认最多 4 本，可用 `NOVELREADER_BOOK_CACHE` 覆盖；正在翻译/下载的书不淘汰）；词典词条数 `DICT_COUNT` 启动时统计一次并缓存
- **`search_index.sqlite`**：全文搜索索引（SQLite `paras` + `chunk_state` + `paras_fts`(FTS5 trigram，外部内容表，与 paras 同步增删) + `search_meta`(fts=trigram/none)；按块文件 mtime/size 增量同步，删掉后可自动重建；有 ≥ 3 字的搜索词走 FTS5，短词或 FTS 不可用时降级 LIKE，失败时回退逐章扫描；命中按游标流式处理、每章只存前 12 条；FTS 建表/同步在启动时 `_search_warmup` 后台线程里做（`_SYNC_LOCK` 串行化，请求线程不等锁：有旧索引直接用、没有则退逐章扫描））。属可重建缓存，切换数据目录时跳过
- **`library_index.json`**：书库摘要索引 `{"version":1, "books": {book_id: {mtime_ns, size, summary}}}`。启动 `/api/state` 优先读索引，按书籍文件 `mtime_ns/size` 校验，不一致/缺失/损坏自动重算并回写；`save_book`、阅读进度、删书会同步更新（任务运行态 `job_running/online_job` 不落盘，读取时叠加）
- **`notes.json`**：`{"items": [{id, book_id, book_title, chapter, chapter_title, para, quote_en, quote_zh, note, created_at, updated_at}], "books": {book_id: {book_id, book_title, content, updated_at}}}`（`note`/`content` 为 Markdown）

## 关键 API（server.py /api/*）

- 状态/配置：`GET /api/state`（config 公开版、books 摘要、vocab_count、active_job、dict_count、data_dir、app_version）、`GET /api/job_status`（翻译轮询专用，仅返回 `active_job`）、`POST /api/config`（exam、旧式 api）、`POST /api/services/save|delete|active`、`POST /api/test_api {service_id?, base_url, model, api_key?}`、`POST /api/services/sync_models {service_id?, base_url, api_key?}`
- 导入：`POST /api/import {files:[{name,path,data_b64}]}`（txt/md/epub，多 md 合并）、`POST /api/import_text {title,text}`、`POST /api/import_url {url,title?}`、`POST /api/book/<id>/append {text?|files?}`（追更：按内容指纹 `fp` / 归一化标题 `_title_key` 去重后追加，返回 added/skipped/added_titles）、`POST /api/book/<id>/reimport {text?|files?}`（重新导入正文：不删书、同 book_id 整本替换章节；正文逐段一致的旧章节带走 `en`/`en_title`，读书笔记 / 进度 / 生词本的章节号按「指纹→标题」映射到新序号；书籍设置里有入口）
- 书：`GET /api/book/<id>`（含 `bookmarks` 列表）、`POST /api/book/<id>/update {title,author,exam,glossary,service_id,beyond_policy}`、`POST /api/book/<id>/cover {data_b64,mime}|{clear:true}`、`GET /api/book/<id>/cover`（封面存在 `<data>/covers/<book_id>.<ext>`，png/jpg/webp/gif，≤8MB；删书一并删封面）、`POST /api/book/<id>/delete`、`GET /api/book/<id>/chapter/<n>`、`GET /api/book/<id>/failed`（失败段落汇总：partial 章各缺多少段）、`POST /api/book/<id>/bookmark {chapter, para}` / `{action:"delete", id}`、`POST /api/book/<id>/translate {mode:"list|from|remaining|failed|all|cleanup", chapters, start, count, force, service_id?}`（`mode:"cleanup"` 只清理超纲词；`failed` 只重试 partial 章的缺失段落；全局同时只允许一个任务 `ACTIVE_JOB`）、`POST /api/book/<id>/cancel`、`GET /api/book/<id>/job`、`POST /api/book/<id>/progress {chapter, scroll}`
- 词典/讲解：`POST /api/dict {words[], exam}`、`POST /api/explain {kind:"word|sentence", word?, sentence, exam, service_id?}`（内存缓存 `EXPLAIN_CACHE`）
- 生词/统计：`GET /api/vocab`、`POST /api/vocab {action:"add|update|delete", word, familiarity?, review?, context_*…}`、`POST /api/stats/lookup {word, display}`、`POST /api/stats/reading {seconds, book_id}`、`GET /api/stats`（含 `top: {all, 30d, 7d}` 排行、`recent`、`daily`(14 天, 含 seconds)、`reading`、`vocab`、`streak_days`）
- 读书笔记：`GET /api/notes`（`items` + `book_notes` + `books`）、`POST /api/notes {action:"add|update|delete|save_book|delete_book", …}`
- 公版书库：`POST /api/online/search {query, source:"all|wikisource|gutenberg"}`、`POST /api/online/add {source, id}`（维基多回作品异步：返回 `async:true, job`）、`GET /api/online/job/<book_id>`
- 其他：`POST /api/search {query, limit, book_id?}`（书库全文搜索，中英/标题/书名；带 `book_id` 限定单本书，阅读器内 Ctrl+F 书内搜用）、`GET /api/storage`（占用空间）、`GET /api/check_update`（查 GitHub 最新 Release：`{ok, current, latest, has_update, name, html_url, releases_url, notes, published_at, asset}`）

## 前端约定

- 路由：`#/`（首页总览）、`#/home/overview`、`#/home/stats`、`#/library`、`#/book/<id>/<idx>`、`#/vocab`、`#/settings/ai|exam|storage|about`；旧 `#/vocab/stats` 兼容到首页统计
- `S.view`：`home | library | reader | vocab | settings`；`updateNav()` 里 reader 归到「书库」高亮
- 读者偏好 `S.prefs`（桌面版存 `%APPDATA%\NovelReader\prefs.json`，浏览器/测试环境回退 localStorage `nr_prefs`）：`theme("light|dark|system"), fontSize, lineHeight, fontFamily("serif|sans"), pageWidth("narrow|normal|wide"), mode("en|bi|zh"), showGloss, markBeyond, tocOpen`（设置→阅读偏好可改阅读默认偏好，设置→外观只放主题；阅读器 Aa 快捷调字号/行距/字体/版心/模式/超纲词标注与注释）；`applyReaderVars()` 写 CSS 变量 `--reader-font/--reader-lh/--reader-font-family/--chapter-max`
- 弹窗：`#word-pop`（单词/句子）、`#reader-pop`（Aa 外观）、`#modal-root`（通用 modal，样式 `.modal-mask>.modal`）；点外面关闭用 `composedPath()` 判断（弹窗内容重绘后 target 会脱离 DOM）
- 图标：`ICONS` 对象 + `ic(name, size?)` 返回 `<svg>` 字符串
- 动态渲染模板里写正则/反斜杠注意：模板字符串内 `\d` 会变成 `d`，写 `\\d`

## 开发 / 测试 / 构建

```bash
# 测试（根目录执行；改动后四套都要过）
python tests/test_core.py
python tests/test_e2e.py
node tests/ui_check.mjs
node tests/electron_check.mjs                                   # 开发版 Electron
NR_EXE="dist/NovelReader-win32-x64/NovelReader.exe" node tests/electron_check.mjs   # 打包后的 exe
```

- 本 agent shell 环境里带着 `ELECTRON_RUN_AS_NODE=1`（Cherry Studio 注入）：**直接起 electron/打包 exe 会被当成 node 跑而失败**；命令行启动前要 `set ELECTRON_RUN_AS_NODE=` 或 `env.pop('ELECTRON_RUN_AS_NODE')`（测试脚本已处理；`启动.bat` 里有 `set ELECTRON_RUN_AS_NODE=`）
- 无头 Edge 没有可用语音引擎：TTS 测试只验证「有语音时进入播放态 / 无语音时优雅提示不报错」；真机朗读需人工听
- 内嵌网站在测试里用环境变量改到本地 mock：`NOVELREADER_WIKISOURCE_API`、`NOVELREADER_GUTENBERG_BASE`、`NOVELREADER_RELEASES_API`

```bash
# 打包免安装目录（忽略列表保持与 README 一致）
npm install                        # 国内可加 ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
npx @electron/packager . NovelReader --platform=win32 --arch=x64 --icon=assets/icon.ico --out=dist --overwrite --asar=false ^
  --ignore="^/(dist|tmp|tests|tools|node_modules|__pycache__|docs|data/books|data/config\.json|data/vocab\.json|data/stats\.json|data/progress\.json|data/library_index\.json|data/search_index\.sqlite|data/chapters|data/covers|data/bookmarks\.json|README\.md|LICENSE|AGENTS\.md|installer\.iss|NovelReader-Setup.*|package-lock\.json|\.gitignore|.*\.bat)"

# 编译安装程序（Inno Setup 6：winget install JRSoftware.InnoSetup；本机路径 C:\Users\Polar\AppData\Local\Programs\Inno Setup 6\ISCC.exe）
"…\ISCC.exe" installer.iss        # → dist\installer\NovelReader-Setup-<版本>.exe（约 138MB，~90-140 秒）

# 静默更新本机已安装版（会自动识别上次安装位置；先 taskkill NovelReader.exe）
NovelReader-Setup-<版本>.exe /VERYSILENT /SUPPRESSMSGBOXES /NORESTART
```

## 发布一个新版本（清单）

1. 改代码 → 跑四套测试
2. **版本号四处同步**：`package.json "version"`、`installer.iss` 的 `#define MyAppVersion` 与 `VersionInfoVersion=x.y.z.0`、`server.py` 的 `APP_VERSION`、`README.md` 里所有 `NovelReader-Setup-x.y.z.exe` 引用；测试数（README 测试段）同步
3. packager 打包 + `ISCC` 编译 → 把 Setup exe 拷到项目根、删旧版根目录 exe（Setup exe 已在 `.gitignore`，不能进 Git：>100MB）
4. 静默安装更新本机（`D:\Software\Education\NovelReader`），启动已安装版验证；根目录 `启动.bat` 跑的是 `dist\` 免安装版
5. `git add -A && git commit && git push origin main`（提交信息末尾带 `Co-Authored-By: Claude Code <noreply@anthropic.com>`）
6. 建 GitHub Release 并上传安装包（没有 gh CLI，用 API；token 从本机 git 凭据取，**不要打印 token**）：
   - `git credential fill`（`protocol=https\nhost=github.com\n\n`）拿 `password`
   - `POST https://api.github.com/repos/Polaris-Wo/NovelReader/releases` `{tag_name:"vX.Y.Z", target_commitish:"main", name:"vX.Y.Z", body:更新说明}`
   - 资产上传：`POST <upload_url 去掉 {…}>?name=NovelReader-Setup-X.Y.Z.exe`，`Content-Type: application/octet-stream`，约 40 秒
   - `GET /releases/tags/vX.Y.Z` 校验 asset `state=uploaded`、size 一致；`curl -sIL <browser_download_url>` 应 200
7. 同步更新本文件/README 中版本相关描述与系统记忆（FACT.md）

## 本机环境 & 需要注意的坑

- 真实用户数据在 `%APPDATA%\NovelReader\data`（免安装版）和 `D:\Software\Education\NovelReader\data`（安装版，当前用户实际在用，`config.json` 里有真实 DeepSeek API Key + 考研考纲——**不要读出来展示、不要提交**）；项目里的 `data/` 只保留 `dictionary.sqlite`
- 安装版布局：`<A>\NovelReader\app\NovelReader.exe` + `<A>\NovelReader\data`；registry 卸载项 `HKCU\…\Uninstall\{8E3B7A36-5C5B-4E63-9F53-4E3A6A1B9C2D}_is1`
- Inno 安装注意：`DisableDirPage=yes` 导致 `/DIR=` 无效，测试请用 `/PARENT=<上级文件夹>`；覆盖失败最常见原因是旧版残留的 `python …server.py` 占着 `dictionary.sqlite`（`KillOrphanServers` 已处理）
- 翻译任务：失败段落会自动重试 3 次后对半拆分再试，单段仍失败则留 `null`、任务 `status` 仍为 `done` 并带 `failed` 计数与 `last_error`；测试中假 AI 会漏返回含 `[[BAD]]` 的段落、对含 `[[ERR500]]` 的段落报 500
- 公版书库：维基文库作品页可能只是目录（含 `/wiki/<作品>/第001回` 子页链接），`fetch_wikisource` 用 `pending` 表示多回作品，由 `_download_wikisource` 线程逐页抓；Gutenberg 走 OPDS 搜索 + 详情 OPDS 找 `text/plain` 链接 + `parse_gutenberg_text` 去许可头尾/按 CHAPTER 分章/标题后短行并入回目
- 已有意不做：内置第三方/盗版书源；自定义书源暂未实现
- 上传大文件/推送若卡住：该环境走系统代理；GitHub API 匿名调用容易 403 限流，带 token 即可

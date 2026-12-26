<div align="center">

# 小说精读器 · NovelReader

**看小说学英语的 Windows 桌面阅读器**

导入中文小说 → 用你自己的模型按考纲难度翻成英文 → 点词精读、生词本、学习统计
也可以在首页直接搜公版书库（维基文库 / Project Gutenberg），或把英文原版书当精读材料

`Windows 10 / 11 x64` · `Electron + Python 3.10+` · `MIT License`

</div>

![首页](docs/screenshots/home.png)

## 功能特性

**翻译**
- 按考纲难度翻译：**高考 / 四级 / 六级 / 考研 / 雅思 / 托福**——把考纲词表范围写进提示词，让译文尽量只用考纲内的常用词和句式
- 用自己的模型服务：任何 OpenAI 兼容接口（DeepSeek、硅基流动、通义千问、Kimi、OpenAI、OpenRouter、Ollama 本地、自定义）；内置 8 个服务商预设，选服务商 → 填 API 密钥 → 点「同步模型」勾选要用的模型
- 可配置**多个**模型服务，标「默认」的用于翻译和 AI 解读，也可以为某本书单独指定；支持术语表（人名/术语译名全书统一）
- 逐章 / 本章及后 4 章 / 全书翻译，可取消；失败段落自动重试、拆小再试、下次续翻；译文按段落缓存，不重复扣费

**阅读**
- 三种模式：英文精读 / 双语对照（新用户默认）/ 中文原文；阅读偏好写入 `prefs.json`，重启后保留
- **阅读外观（Aa）**：字号滑块（15–28px）、行距滑块、衬线 / 无衬线字体、版心宽度 窄 / 标准 / 宽，设置自动保存
- **朗读**：工具栏 ▶ 从当前视点开始逐段朗读本页/本章英文（当前段高亮、自动翻到下一段）；每段悬停还有 🔊 单独朗读该段
- 章节**阅读进度条**（顶部细条随滚动更新）、工具栏显示「第 N / M 章」、**全屏阅读**（F11 或工具栏按钮，全屏时隐藏顶部标题栏与左侧导航栏；离开阅读器自动退出全屏）
- 点词弹窗：音标、中文释义、**可展开的英英释义**、考纲标签、原句 + 原文、朗读；「AI 语境解读」讲本句中的词义、搭配、词根；点弹窗外面自动关闭
- 拖选英文句子 →「AI 解析这句」：翻译 + 句子主干 + 语法难点
- 段落悬停「译」直接展开/收起该段中文原文（不重绘整章、不跳位置）
- **超纲词**橙色虚线下划线 + 行间中文小注释（可关）；**目标词**（本考纲比低一级多出来的词）蓝色虚线
- **英文原版**书（如 Gutenberg 小说）不翻译，直接英文精读：点词查中文、超纲词照样标注、点词计入统计

**首页与统计**
- 阅读总览：藏书数、累计阅读时长（阅读器内自动计时）、连续学习天数、最近 7 天阅读时长、继续阅读卡片、快捷入口
- 学习统计：累计点词、查过的不同单词、14 天点词柱状图、**点击最多的词**（按次数降序排行：名次 / 次数条 / 区间筛选 近7天·近30天·全部 / 可展开全部）、最近查过的词

**书库**
- 右上角「＋ 添加书籍」→ 选择方式：选择文件（`.txt` / `.md` / `.epub`，多个 `.md` 章节文件可合并成一本）/ 选择章节文件夹 / 粘贴文本 / 网页链接提取正文；文件也可以直接拖到书库页面
- **追更 / 追加章节**：连载中的书，点卡片上的「追加章节」把新写的章节粘贴或选文件加进去——自动分章、**跳过书里已有的章节**，只把新章追加到末尾，已翻译的章节和阅读进度不受影响
- 书库内全文搜索（书名、章节标题、中文原文、英文译文），点结果跳到对应段落并高亮
- 首页公版书库搜索：**维基文库**（中文古典，多回作品后台逐章下载）、**Project Gutenberg**（英文原版）

**其他**
- 生词本：陌生 / 模糊 / 掌握 + 原句挖空复习，支持按单词 / 释义 / 例句搜索
- 设置四个子页：模型服务 / 考纲 / 存储（可更改数据目录）/ 关于
- 日间 / 夜间主题、阅读进度与窗口状态自动保存、快捷键 `←` `→` 切章、`F11` 全屏、`Esc` 关闭弹窗/退出全屏

## 截图

| 英文精读（超纲词行间注释） | 英文原版直接精读 |
|---|---|
| ![阅读](docs/screenshots/reader.png) | ![英文原版](docs/screenshots/english-original.png) |

| 学习统计（点词排行） | 模型服务（同步模型、勾选） |
|---|---|
| ![学习统计](docs/screenshots/stats.png) | ![模型服务](docs/screenshots/models.png) |

![书库](docs/screenshots/library.png)

## 安装

推荐使用标准安装程序（带向导、桌面快捷方式、卸载项）：

1. 到本仓库的 **Releases** 下载 `NovelReader-Setup-1.3.0.exe` 并双击（安装包约 138 MB，不放进 Git 仓库）
2. 向导里选「上级文件夹」（默认 `D:\Software\Tools`，可点浏览修改）——安装程序会在里面创建 `NovelReader` 文件夹：

```
D:\Software\Tools\
└─ NovelReader\          ← A：软件自己的总目录
   ├─ app\               ← B：软件本体（NovelReader.exe、unins000.exe 等，约 400 MB）
   └─ data\              ← C：默认存储空间（书库、生词本、统计、config.json 含 API 密钥）
```

- 自动创建桌面快捷方式「小说精读器」；在 Windows「设置 → 应用」里可以卸载（卸载只删 `app`，**保留 `data`**）
- 安装时会把 `%APPDATA%\NovelReader\data` 里已有的书库、生词本、统计、设置复制到新的 `data`（旧位置保留作备份）
- **更新 / 重装**：再运行一次安装程序即可——会自动识别上次的安装位置并默认沿用，只替换 `app`，`data` 里的书和生词不动；程序正在运行时会提示先关闭
- 静默安装（脚本用）：`NovelReader-Setup-1.3.0.exe /VERYSILENT /MERGETASKS=!desktopicon /PARENT="D:\Software\Tools"`

**免安装方式**：克隆本仓库后运行根目录的 `启动.bat`（优先启动 `dist\NovelReader-win32-x64\NovelReader.exe`，否则用开发版 Electron）。这种方式数据在 `%APPDATA%\NovelReader\data`。

**运行要求**：Windows 10/11 x64；本机需要 **Python 3.10+**（桌面壳会在后台启动 `server.py`，隐藏窗口、随机空闲端口，只监听 `127.0.0.1`）。使用发布版不需要 Node.js。

## 快速上手

1. 左下角「设置 → 模型服务」→「添加模型服务」：点一个服务商卡片（API 地址自动填好）→「获取密钥」去官网拿 Key 粘贴进来 →「⟳ 同步模型」→ 勾选要添加的模型 →「测试连接」→「保存服务」
2. 「设置 → 考纲」选默认考纲
3. 「书库」导入书籍（本地文件 / 粘贴文本 / 网页链接）；或在「首页」顶部搜索公版书库，直接「加入书库」
4. 打开书，未翻译的章节点「翻译本章」；翻好后就可以在英文精读里点词、选句、记生词了

## 使用指南

### 首页

- **阅读总览**：阅读器内自动计时（每 20 秒上报一次，切走或最小化暂停，离开阅读器时补记）；「继续阅读」卡片点击直接回到上次读到的章节
- **学习统计**：每点一次单词计一次数（同一个词点几次记几次）；「点击最多的词」按点击次数降序，可切 近 7 天 / 近 30 天 / 全部
- **公版书库搜索**：只收录公有领域 / 开放许可作品
  - 维基文库（zh.wikisource.org）：中文古典小说、史书、诗文等；多回作品先建书架，后台逐章下载（带进度条）
  - Project Gutenberg：英文公版书，加入后标记「英文原版」，直接精读不翻译
  - 这两个站在国内可能需要开启系统代理；某个来源连不上时会在搜索框下方提示

### 书库

- 顶部搜索框只搜**书架上已有的书**（书名 / 章节 / 中文 / 英文，空格分隔多词 = 同时出现），点结果跳到对应段落并高亮
- 「＋ 添加书籍」菜单：选择文件 / 选择章节文件夹 / 粘贴文本 / 网页链接；直接点击书籍卡片即可继续阅读；卡片上「追加章节」用于追更，「翻译设置」可改考纲、翻译用的模型服务、术语表，「书籍设置」可改书名、作者、上传/移除封面

### 阅读界面

- 目录显示每章 未译 / 部分 / 已译 / 下载中，支持按章节标题筛选（长篇小说快速找章）；「翻译章节…」可选择翻译未完成章节、指定章节范围（只翻某一章 / 从第 A 章到第 B 章，可跳过已译完的）或重译全部章节；超纲词注释、字号可在工具栏调整
- 英文模式下段落左侧悬停出现「译」按钮显示该段中文原文
- 点弹窗里的「陌生 / 模糊 / 掌握」→ 单词进生词本，正文里留下黄 / 橙 / 绿高亮
- 拖选文字后的浮动条可「记笔记」：摘录原文（中英文都支持）并写想法，支持 Markdown 预览
- **词组查询**：点单词时弹窗会列出包含它的常见词组（如 after → After all），点一下查看词组释义；拖选多个词后也能点「查词组」
- **弹窗里继续查词**：弹窗的「原句」和「英英释义」里的英文单词都可以直接点开查
- **本句释义标记**：一个词有多个词性/意思时，会按它在句中的位置（如 could not **abandon** → 动词义）给最符合本句的一行标上「本句」（规则推测，不调用 AI）

### 读书笔记

左侧导航「书库」和「生词本」之间的**读书笔记**页：

- **摘录笔记**：阅读时拖选文字 → 点「记笔记」，保存英文原句 / 中文原文、章节位置和想法；列表支持搜索、按书筛选、编辑、删除，点「回到原文」跳回对应章节段落并高亮
- **书评笔记**：每本书一篇总的 Markdown 笔记，可写读后感、人物、结构等
- 笔记内容支持 Markdown（标题、粗体/斜体、列表、引用、代码、链接、代码块）

### 设置

- **模型服务**：服务卡片列表（测试 / 设为默认 / 编辑 / 删除）+ 表单；API 密钥只保存在本机
- **考纲**：默认考纲 + 超纲词 / 目标词 / 生词高亮的图例 + **超纲词处理**（允许 / 不允许两档）
  - **允许超纲词**：照常翻译，阅读时标出超纲词，不额外调用 AI
  - **不允许超纲词**：翻译完成后自动让 AI 对照中文原文重写含超纲词的段落，尽量替换成考纲内表达；选择时会弹出提示（额外 AI 调用费用、英文可能重复/平铺、可能损失原文语气）。人名、地名、术语表专有名词固定不替换；每本书可在「翻译设置」里单独覆盖；已译章节可在标题旁点「清理超纲词」手动清理
- **阅读偏好**：单独一页设置字号、行距、字体、版心、默认阅读模式、超纲词显示（标注 + 注释 / 仅标注 / 不标注）；阅读器里的「Aa」浮层也能直接调这些
- **外观**：主题设置（日间 / 夜间 / 跟随系统）
- **复习**：卡片正面显示单词 + 音标 + 例句（例句过短或只剩标点时改用中文上下文提示），点「显示释义」查看中文释义，再评「不认识 / 模糊 / 认识」
- **存储**：显示数据目录与占用空间；桌面版可「打开文件夹」「更改位置…」（把数据**复制**到新文件夹，旧位置保留作备份，随后自动重启后台服务）
- **关于**：版本号 +「**检查更新**」（向 GitHub 查询最新 Release：有新版时显示版本说明和「下载安装包 / 打开发布页」链接，已是最新则提示；检查失败也会有提示和手动链接）、项目主页、词典来源、数据目录、快捷键

## 考纲难度是怎么做的

- **翻译时**：把考纲词表范围写进系统提示词，要求模型优先用考纲内的常用词和句式
- **阅读时**：用本地 ECDICT 词典（40 万词条 + 约 6 万常用词组，含词形还原，如 went → go）对照考纲标签、词频前 2500、牛津 3000 逐词检查：超出考纲且不属于高频基础词的标成**超纲词**并给出简短中文注释；考纲新增词汇标成**目标词**
- 提示词对模型是"软约束"，所以阅读端用词表逐词检查兜底——模型偶尔写出的超纲词会被自动标出来

## 数据与目录

| 位置 | 内容 |
|---|---|
| `<安装位置>\NovelReader\data\`（安装版）或 `%APPDATA%\NovelReader\data\`（免安装版） | `books\*.json`（书籍元数据与目录）、`chapters\<id>\chunk-*.json`（分块章节正文 + 译文，旧版整书 JSON 打开时自动迁移）、`progress.json`（阅读进度）、`library_index.json`（书库摘要索引，自动维护）、`search_index.sqlite`（全文搜索索引缓存，可自动重建）、`vocab.json`（生词本）、`notes.json`（读书笔记与每本书评）、`stats.json`（点词与阅读时长统计）、`config.json`（模型服务、考纲/超纲词设置与 API 密钥，明文存本机，请勿分享） |
| `%APPDATA%\NovelReader\` | `window.json`（窗口位置）、`server.log`（后台服务日志）、`storage.json`（改过存储位置才有） |

## 项目结构

```
NovelReader/
├─ main.js / preload.js      Electron 桌面壳：启动 Python 服务、无边框窗口、系统标题栏叠加、单实例、存储位置切换
├─ server.py                 本地服务（只监听 127.0.0.1，随机端口）：书籍/章节/翻译任务/词典/生词本/统计/在线书库接口
├─ ai.py                     OpenAI 兼容接口调用：翻译 / 讲解提示词、模型列表同步
├─ importer.py               txt / md / epub 解析、网页正文提取
├─ online.py                 公版书库：维基文库（MediaWiki API）、Project Gutenberg（OPDS + 纯文本）
├─ dict_service.py           词典查询 + 考纲难度判定（单字词 + 常用词组）
├─ static/                   前端单页应用（index.html / style.css / app.js，原生 JS 无构建）
├─ data/dictionary.sqlite    ECDICT 词典（MIT，40 万词条 + 约 6.4 万常用词组；由 tools/build_dict.py 从 ecdict.csv 生成）
├─ assets/                   应用图标（tools/make_icon.py 生成）
├─ installer.iss             Inno Setup 安装脚本（编译出 NovelReader-Setup-*.exe）
├─ tools/                    build_dict.py / make_icon.py / ChineseSimplified.isl
├─ tests/                    自动化测试（Python + Node 脚本，不依赖第三方测试框架）
├─ 启动.bat                  免安装方式启动
├─ AGENTS.md                 开发手册（给后续接手的 AI 助手 / 开发者：结构地图、接口、发布清单、踩坑记录）
└─ docs/screenshots/         README 截图
```

## 开发与打包

```bash
# 环境：Node.js 20+、Python 3.10+（Windows）
npm install                                        # 安装 Electron（国内可加 ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/）
npx electron .                                     # 开发模式直接跑（桌面窗口）

# 重新生成词典（可选）：下载 https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.csv
python tools/build_dict.py <ecdict.csv> data/dictionary.sqlite

# 1) 打包成免安装目录 dist\NovelReader-win32-x64
npx @electron/packager . NovelReader --platform=win32 --arch=x64 --icon=assets/icon.ico --out=dist --overwrite --asar=false ^
  --ignore="^/(dist|tmp|tests|tools|node_modules|__pycache__|docs|data/books|data/config\.json|data/vocab\.json|data/stats\.json|data/progress\.json|data/library_index\.json|data/search_index\.sqlite|data/chapters|data/covers|README\.md|LICENSE|AGENTS\.md|installer\.iss|NovelReader-Setup.*|package-lock\.json|\.gitignore|.*\.bat)"

# 2) 编译安装程序（需要 Inno Setup 6：winget install JRSoftware.InnoSetup）→ dist\installer\NovelReader-Setup-<版本>.exe
"C:\Users\<你>\AppData\Local\Programs\Inno Setup 6\ISCC.exe" installer.iss

# 3) 上传到 GitHub Release：把 Setup.exe 作为附件上传（>100MB 不能进 Git 仓库）
```

## 测试

不需要额外测试框架，在项目根目录运行：

```bash
python tests/test_core.py        # 65 项：导入解析、网页正文提取、Gutenberg 文本解析、提示词解析、词典难度与英文释义、词组、超纲词扫描
python tests/test_e2e.py         # 185 项：假 AI 接口 + 假维基文库/Gutenberg/GitHub + 真服务全流程（含追更追加/去重、摘要索引/进度文件、分块存储与旧格式迁移、检查更新、超纲词清理、读书笔记）
                                 #   （模型服务/同步模型/按书选择/翻译/失败重试/书库搜索/网页链接导入/公版书库下载/
                                 #    英文原版/阅读时长/词频排行/词典/统计/粘贴导入/存储/重启持久化）
node tests/ui_check.mjs          # 124 项：无头 Edge 实际操作界面（首页总览与统计/公版书库搜索加入/英文原版精读/追更追加/目录筛选/生词本搜索/检查更新/
                                 #   阅读器导航/全屏样式/模型服务/考纲与超纲词设置/外观主题/存储/翻译/点词/词组查询/弹窗内点词/本句释义标记/英英释义/
                                 #   阅读外观/朗读/进度条/复习/读书笔记与 Markdown/超纲词清理/添加书籍菜单/书库搜索跳段/网页链接导入/书籍设置与封面/翻译章节选择）
node tests/electron_check.mjs    # 22 项：真实桌面窗口（外壳、桥接、标题栏、主题、默认双语对照、阅读偏好持久化、设置子页、存储位置切换、导入、阅读器）
NR_EXE="dist/NovelReader-win32-x64/NovelReader.exe" node tests/electron_check.mjs   # 测打包后的 exe
```

## 已知限制

- 只有 Windows 桌面版；只支持 OpenAI 兼容的 `chat/completions` 接口
- 扫描版 PDF 不支持、不解析；EPUB 里的图片、脚注不显示
- 朗读用系统自带的英文语音；机器翻译仍有出错可能，AI 讲解仅供参考
- 服务商预设里的默认模型名可能随服务商更新而过时，可在界面里手动改或「同步模型」
- 公版书库只收录维基文库 / Project Gutenberg：部分页面可能提取不全；需要登录或 JS 动态渲染的网页抓不到正文
- 有意**不内置**任何第三方书源 / 盗版书源；自定义书源暂未实现

## 版权与第三方说明

- 翻译、粘贴文本、网页链接导入只处理**使用者自己提供的内容**；请只导入你有权阅读、保存的内容
- 公版书库只接入两个公有领域 / 开放许可来源：[维基文库](https://zh.wikisource.org/)（公版 / CC BY-SA）与 [Project Gutenberg](https://www.gutenberg.org/)（其 License 条款）；搜索抓取遵守各站点的公开接口与使用规范
- 本地词典来自 [ECDICT](https://github.com/skywind3000/ECDICT)（MIT License），由 `tools/build_dict.py` 从 `ecdict.csv` 精简生成
- 运行时依赖 [Electron](https://www.electronjs.org/)（MIT）、[Python](https://www.python.org/)；安装包使用 [Inno Setup](https://jrsoftware.org/isinfo.php) 编译

## License

[MIT](LICENSE)

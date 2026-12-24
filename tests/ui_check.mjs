// 前端界面端到端检查：无头 Edge + CDP，走完 设置 → 导入 → 翻译 → 点词 → 查词 → 生词本 → 复习。
// 用法: node tests/ui_check.mjs   （需要本机有 Edge；Windows）
import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(__dirname);
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PY = process.env.PYTHON || 'python';
const SHOT_DIR = path.join(ROOT, 'tmp', 'screens');
fs.mkdirSync(SHOT_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? '  ok  ' : '  FAIL'} ${name}${ok || !info ? '' : ' :: ' + info}`); };

function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.on('error', rej);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); });
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.events = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      } else if (msg.method) this.events.push(msg);
    });
  }
  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
}

const procs = [];
let tmpDir = '';
let exitCode = 0;

async function main() {
  const mockPort = await freePort();
  const srvPort = await freePort();
  const dbgPort = await freePort();
  const base = `http://127.0.0.1:${srvPort}`;
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nr_ui_'));
  const edgeProfile = path.join(tmpDir, 'edge-profile');

  // 1) 启动假 AI 接口 + 精读器服务
  procs.push(spawn(PY, [path.join(ROOT, 'tests', 'mock_ai.py'), String(mockPort), 'test-key'], { stdio: 'ignore' }));
  procs.push(spawn(PY, [path.join(ROOT, 'server.py'), '--port', String(srvPort), '--no-browser'], {
    cwd: ROOT, env: { ...process.env, NOVELREADER_DATA: tmpDir, PYTHONIOENCODING: 'utf-8',
      NOVELREADER_WIKISOURCE_API: `http://127.0.0.1:${mockPort}/ws_api`, NOVELREADER_GUTENBERG_BASE: `http://127.0.0.1:${mockPort}/gutenberg`,
      NOVELREADER_RELEASES_API: `http://127.0.0.1:${mockPort}/github/releases/latest` }, stdio: 'ignore',
  }));
  let st = null;
  for (let i = 0; i < 80; i++) {
    try { st = await (await fetch(base + '/api/state')).json(); break; } catch (e) { await sleep(150); }
  }
  if (!st) throw new Error('server 未能启动');
  console.log('server & mock AI started');

  // 2) 启动无头 Edge
  procs.push(spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--hide-scrollbars', `--remote-debugging-port=${dbgPort}`, `--user-data-dir=${edgeProfile}`, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' }));
  let target = null;
  for (let i = 0; i < 80 && !target; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json();
      target = list.find((t) => t.type === 'page');
    } catch (e) { /* retry */ }
    if (!target) await sleep(200);
  }
  if (!target) throw new Error('Edge DevTools 未就绪');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  const cdp = new CDP(ws);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  async function ev(expr) {
    const r = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('JS error: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result ? r.result.value : undefined;
  }
  async function waitFor(expr, timeout = 30000, label = expr) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      try { if (await ev(expr)) return true; } catch (e) { /* retry */ }
      await sleep(200);
    }
    throw new Error('超时: ' + label);
  }
  async function shot(name) {
    const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, name), Buffer.from(r.data, 'base64'));
  }
  const setVal = (sel, v) => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.value = ${JSON.stringify(v)}; el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);

  try {
    // 3) 打开首页（默认首页）→ 再切到书库
    await cdp.send('Page.navigate', { url: base + '/' });
    await waitFor(`!!document.querySelector('.home-head') && !!document.querySelector('#online-search')`, 15000, 'home');
    check('首页：问候语 + 公版书库搜索框 + 导航 4 项（首页/书库/生词本/设置）', await ev(`document.querySelectorAll('#rail [data-nav]').length === 4 && document.querySelector('#rail [data-nav="home"]').classList.contains('active') && !!document.querySelector('#online-search-btn') && document.body.innerText.includes('阅读总览')`));
    check('首页空状态：4 个总览卡片 + 空书架提示 + 快捷入口', await ev(`document.querySelectorAll('.stats-grid .stat-card').length === 4 && !!document.querySelector('.cont-empty') && document.querySelectorAll('.quick-card').length === 4`));
    await shot('00-home-empty.png');
    await ev(`location.hash = '#/library'`);
    await waitFor(`document.querySelector('.book-grid') && document.body.innerText.includes('我的书架')`, 15000, 'library');
    check('书库页渲染（空状态 + 未配置提示 +「＋ 添加书籍」入口）', await ev(`!!document.querySelector('.banner') && !!document.querySelector('#btn-add-book') && !!document.querySelector('#book-grid .empty-shelf') && !document.querySelector('.import-zone')`));
    await shot('01-library-empty.png');

    // 4) 设置页（模型服务）：添加服务 → 测试连接 → 保存 → 再添加一个 → 删除
    await ev(`location.hash = '#/settings'`);
    await waitFor(`!!document.querySelector('#svc-add')`, 8000, 'settings page');
    check('设置页二级目录（模型服务 / 考纲 / 存储 / 关于）', await ev(`document.querySelectorAll('.subnav .subnav-item').length === 4 && document.querySelector('.subnav-item.on').innerText.includes('模型服务')`));
    check('未配置时显示空状态与「添加模型服务」按钮', await ev(`!!document.querySelector('.svc-empty') && document.querySelectorAll('.svc-card').length === 0`));
    await shot('02-settings-services-empty.png');
    await ev(`document.querySelector('#svc-add').click()`);
    await waitFor(`!!document.querySelector('#svc-base') && !!document.querySelector('#svc-form-card')`, 5000, 'service form');
    const settingInfo = await ev(`({ provs: document.querySelectorAll('.prov[data-prov]').length, link: (() => { const a = document.querySelector('#key-link'); return a ? { target: a.target, href: a.href, hidden: a.hidden } : null; })() })`);
    check(`添加服务表单：${settingInfo.provs} 个服务商预设 + 获取密钥外链`, settingInfo.provs === 8 && settingInfo.link && settingInfo.link.target === '_blank' && settingInfo.link.href.includes('platform.deepseek.com'));
    await ev(`document.querySelector('.prov[data-prov="siliconflow"]').click()`);
    const provPick = await ev(`({ base: document.querySelector('#svc-base').value, href: document.querySelector('#key-link').href, on: document.querySelector('.prov.on').dataset.prov, name: document.querySelector('#svc-name').value })`);
    check('点服务商自动填接口地址/默认模型/服务名并切换密钥链接', provPick.base === 'https://api.siliconflow.cn/v1' && provPick.href.includes('siliconflow') && provPick.on === 'siliconflow' && provPick.name.includes('硅基流动'), JSON.stringify(provPick));
    await shot('02-settings-service-form.png');
    await ev(`document.querySelector('.prov[data-prov="deepseek"]').click()`);
    await setVal('#svc-name', '主服务');
    await setVal('#svc-base', `http://127.0.0.1:${mockPort}/v1`);
    await setVal('#svc-key', 'test-key');
    await sleep(100);
    check('模型区是「同步模型」+ 勾选，而不是手填模型名', await ev(`!document.querySelector('#svc-model') && !!document.querySelector('#svc-models .model-empty')`));
    await ev(`document.querySelector('[data-act="svc-sync"]').click()`);
    await waitFor(`document.querySelectorAll('#svc-models .model-row').length === 2`, 8000, 'models synced');
    check('点「⟳ 同步模型」从服务商拉取模型列表（2 个）', await ev(`document.querySelector('#svc-model-status').textContent.includes('已获取 2 个模型') && document.querySelector('#svc-models').innerText.includes('mock-model-pro')`));
    await shot('02b1-settings-models-synced.png');
    await ev(`document.querySelector('[data-model-toggle="mock-model"]').click()`);
    await waitFor(`!!document.querySelector('#svc-models .model-row.on') && document.querySelector('#svc-models .model-row.on').innerText.includes('当前使用')`, 5000, 'model checked');
    check('勾选模型后自动设为「当前使用」', await ev(`document.querySelector('[data-model-toggle="mock-model"]').checked`));
    // 再勾选一个；切换当前使用；取消勾选
    await ev(`document.querySelector('[data-model-toggle="mock-model-pro"]').click()`);
    await sleep(150);
    await ev(`(() => { const r = [...document.querySelectorAll('#svc-models .model-row')].find((x) => x.innerText.includes('mock-model-pro')); r.querySelector('[data-act="svc-pick-default"]').click(); })()`);
    await sleep(150);
    check('可同时勾选多个模型并切换「当前使用」', await ev(`document.querySelectorAll('#svc-models [data-model-toggle]:checked').length === 2 && !!document.querySelector('#svc-models .model-row.on') && document.querySelector('#svc-models .model-row.on').innerText.includes('mock-model-pro') && document.querySelector('#svc-models .model-row.on').innerText.includes('当前使用')`));
    await ev(`(() => { const r = [...document.querySelectorAll('#svc-models .model-row')].find((x) => x.innerText.includes('mock-model-pro')); r.querySelector('[data-model-toggle]').click(); })()`);
    await sleep(150);
    await ev(`document.querySelector('[data-act="svc-test-form"]').click()`);
    await waitFor(`document.querySelector('#svc-status').textContent.includes('连接成功')`, 10000, 'test connection');
    await shot('02b-settings-service-filled.png');
    await ev(`document.querySelector('[data-act="svc-save"]').click()`);
    await waitFor(`!!document.querySelector('.svc-card') && !document.querySelector('#svc-form-card')`, 8000, 'service saved');
    st = await (await fetch(base + '/api/state')).json();
    check('保存后：服务卡片出现、成为默认、Key 未回传明文', !!(st.config.active && st.config.active.has_key === true && st.config.active.name === '主服务') && !JSON.stringify(st).includes('test-key') && await ev(`document.querySelector('.svc-card.default .svc-name').innerText.includes('主服务')`));
    // 再加一个备用服务，验证可配置多个
    await ev(`document.querySelector('#svc-add').click()`);
    await waitFor(`!!document.querySelector('#svc-base')`, 5000, 'second form');
    await setVal('#svc-name', '备用服务');
    await setVal('#svc-base', 'http://127.0.0.1:9/v1');
    await setVal('#svc-key', 'bad-key');
    // 服务商不支持同步/想直接填模型名 → 手动输入
    await ev(`document.querySelector('[data-act="svc-manual-toggle"]').click()`);
    await waitFor(`!document.querySelector('#svc-manual-row').hidden`, 3000, 'manual input shown');
    await setVal('#svc-manual-input', 'backup-model');
    await ev(`document.querySelector('[data-act="svc-manual-add"]').click()`);
    await waitFor(`document.querySelector('#svc-models .model-row.on') && document.querySelector('#svc-models').innerText.includes('backup-model')`, 4000, 'manual model added');
    await ev(`document.querySelector('[data-act="svc-save"]').click()`);
    await waitFor(`document.querySelectorAll('.svc-card').length === 2 && !document.querySelector('#svc-form-card')`, 8000, 'two services');
    check('可配置多个模型服务，默认仍是第一个', await ev(`document.querySelector('.svc-card.default .svc-name').innerText.includes('主服务') && document.querySelectorAll('.svc-card').length === 2`));
    await shot('02c-settings-services.png');
    await ev(`window.confirm = () => true`);
    await ev(`(() => { const c = [...document.querySelectorAll('.svc-card')].find((x) => x.innerText.includes('备用服务')); c.querySelector('[data-act="svc-del"]').click(); })()`);
    await waitFor(`document.querySelectorAll('.svc-card').length === 1`, 6000, 'service deleted');
    check('删除备用服务后只剩默认服务', await ev(`document.querySelector('.svc-card.default .svc-name').innerText.includes('主服务')`));

    // 存储页
    await ev(`location.hash = '#/settings/storage'`);
    await waitFor(`!!document.querySelector('#storage-path')`, 6000, 'storage page');
    const stg = await ev(`({ path: document.querySelector('#storage-path').textContent, text: document.querySelector('#settings-content').innerText })`);
    check('存储页面显示数据目录与占用空间（网页版无更改按钮）', stg.path.length > 3 && stg.text.includes('占用空间') && stg.text.includes('本地词典') && await ev(`!document.querySelector('[data-act="storage-change"]')`), stg.text.slice(0, 80));
    await shot('02e-settings-storage.png');
    // 考纲单独一页：默认考纲选四级
    await ev(`location.hash = '#/settings/exam'`);
    await waitFor(`!!document.querySelector('.exam-opt[data-exam="cet4"]')`, 6000, 'exam page');
    check('考纲页面：6 个考纲 + 标注说明', await ev(`document.querySelectorAll('.exam-opt').length === 6 && !!document.querySelector('.legend')`));
    await shot('02d-settings-exam.png');
    await ev(`document.querySelector('.exam-opt[data-exam="cet4"]').click()`);
    await sleep(400);

    // 4.5) 设置 → 关于：版本号 + 检查更新（GitHub 最新 Release）
    await ev(`location.hash = '#/settings/about'`);
    await waitFor(`!!document.querySelector('#btn-check-update') && !!document.querySelector('#app-version')`, 6000, 'about page');
    check(`关于页：版本号 v${await ev(`document.querySelector('#app-version').textContent.replace(/^v/, '')`)} + 检查更新按钮`, await ev(`/^v\\d+\\.\\d+\\.\\d+$/.test(document.querySelector('#app-version').textContent) && document.querySelector('#btn-check-update').textContent.includes('检查更新')`));
    await ev(`document.querySelector('#btn-check-update').click()`);
    await waitFor(`!!document.querySelector('.update-box.new')`, 8000, 'update found');
    const upd = await ev(`({ text: document.querySelector('.update-box.new').innerText, links: [...document.querySelectorAll('.update-box.new a')].map((a) => ({ href: a.href, target: a.target })) })`);
    check('检查更新：发现新版本 v9.9.9，给出安装包下载和发布页链接', upd.text.includes('发现新版本') && upd.text.includes('v9.9.9') && upd.text.includes('更新说明') && upd.links.some((l) => l.href.includes('Setup-9.9.9.exe') && l.target === '_blank') && upd.links.some((l) => l.href.includes('/releases/tag/v9.9.9')), JSON.stringify(upd).slice(0, 220));
    await shot('02f-settings-about-update.png');

    // 5) 导入用户的 md 小说（5 章）
    const novelDir = 'D:/Workspace/xiaoshuo/我在洪荒造系统';
    let files = [];
    try { files = fs.readdirSync(novelDir).filter((f) => /^第.+章.*\.md$/.test(f)); } catch (e) { /* ignore */ }
    let payloadFiles;
    if (files.length) {
      payloadFiles = files.map((f) => ({ name: f, path: '我在洪荒造系统/' + f, data_b64: fs.readFileSync(path.join(novelDir, f)).toString('base64') }));
    } else {
      payloadFiles = [1, 2, 3].map((i) => ({ name: `第${i}章 测试.md`, path: '测试小说/第' + i + '章 测试.md', data_b64: Buffer.from(`# 第${i}章 测试\n\n林风站在山巅，手里握着旧日志。系统浮现一行金字。这一章的第 ${i} 段正文。\n\n第二段正文，风很轻。`).toString('base64') }));
    }
    const imp = await (await fetch(base + '/api/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ files: payloadFiles }) })).json();
    check('导入 md 章节成书', imp.book && imp.book.chapter_count >= 3, JSON.stringify(imp).slice(0, 200));
    const bookId = imp.book.id;
    const ch0 = await (await fetch(`${base}/api/book/${bookId}/chapter/0`)).json();

    // 6) 书库页
    await ev(`location.hash = '#/library'`);
    await waitFor(`!!document.querySelector('.book-card')`, 8000, 'library with book');
    check('书库显示书籍卡片与考纲标签', await ev(`document.querySelector('.book-card .book-title').textContent.length > 0 && document.querySelector('.book-card .tag').textContent.includes('四级')`));
    await shot('03-library.png');

    // 3.5) 追更：给连载中的书追加章节（粘贴文本，自动跳过已有章节）
    await ev(`document.querySelector('.book-card [data-act="append"]').click()`);
    await waitFor(`!!document.querySelector('#a-text')`, 5000, 'append modal');
    await setVal('#a-text', '第一章 穿越\n重复的第一章内容。\n\n第六章 追更新章\n这是追更追加的新章节正文。\n');
    await shot('03b-append-modal.png');
    await ev(`document.querySelector('#a-submit').click()`);
    await waitFor(`!document.querySelector('#a-text') && document.querySelector('.book-card .book-meta').innerText.includes('6 章')`, 8000, 'appended');
    check('追更：粘贴新章节 → 跳过已有章节，只追加新章（5 → 6 章）', await ev(`document.querySelector('.book-card .book-meta').innerText.includes('6 章') && !!document.querySelector('.book-card [data-act="append"]')`));

    // 7) 翻译设置弹窗（术语表）
    await ev(`document.querySelector('.book-card [data-act="manage"]').click()`);
    await waitFor(`!!document.querySelector('#m-glossary')`, 5000, 'manage modal');
    await setVal('#m-glossary', '系统=the System\n林峰=Lin Feng');
    await shot('04-manage-modal.png');
    await ev(`document.querySelector('#m-save').click()`);
    await waitFor(`!document.querySelector('#m-glossary')`, 5000, 'modal closed');
    const bk1 = await (await fetch(`${base}/api/book/${bookId}`)).json();
    check('术语表已保存', bk1.book.glossary.includes('林峰=Lin Feng'));

    // 8) 进入阅读器：未翻译状态
    await ev(`document.querySelector('.book-card [data-act="read"]').click()`);
    await waitFor(`!!document.querySelector('#chapter .untranslated-card')`, 8000, 'reader untranslated');
    check('阅读器骨架 + 目录 + 未翻译面板', await ev(`document.querySelectorAll('.toc-item').length === ${ch0 !== null ? 'document.querySelectorAll(".toc-item").length' : 0} && document.querySelectorAll('.toc-item').length >= 3 && !!document.querySelector('.reader-toolbar')`));
    await shot('05-reader-untranslated.png');
    check('阅读器：左侧导航高亮「书库」而非「首页」，「← 书库」链接指向 #/library', await ev(`document.querySelector('#rail [data-nav="library"]').classList.contains('active') && !document.querySelector('#rail [data-nav="home"]').classList.contains('active') && document.querySelector('#reader-back').getAttribute('href') === '#/library'`));
    const fsCss = await ev(`(() => { document.body.classList.add('fs'); const a = getComputedStyle(document.querySelector('.titlebar')).display; const b = getComputedStyle(document.querySelector('#rail')).display; const c = getComputedStyle(document.querySelector('#reader-back')).display; document.body.classList.remove('fs'); return { a, b, c }; })()`);
    check('全屏（body.fs）时顶部标题栏和左侧导航栏隐藏，阅读工具仍在', fsCss.a === 'none' && fsCss.b === 'none' && fsCss.c !== 'none', JSON.stringify(fsCss));

    // 9) 翻译本章
    await ev(`document.querySelector('[data-act="tr-chapter"]').click()`);
    await waitFor(`!!document.querySelector('.job-card') || !!document.querySelector('.en-text')`, 8000, 'job started');
    await waitFor(`!!document.querySelector('.en-text') && !document.querySelector('.job-card')`, 45000, 'chapter translated');
    await sleep(300);
    const info = await ev(`(() => {
      const q = (s) => document.querySelectorAll(s).length;
      const g = document.querySelector('.gloss');
      return { paras: q('.para'), en: q('.en-text'), words: q('.w'), beyond: q('.w.beyond'), target: q('.w.target'), gloss: q('.gloss'),
               glossText: g ? g.textContent : '', title: document.querySelector('.ch-title').textContent, sub: (document.querySelector('.ch-sub') || {}).textContent || '',
               tocDone: document.querySelector('#toc-done').textContent };
    })()`);
    check(`译文段落数与原文一致 (${info.paras} 段)`, info.paras === ch0.paragraphs.length && info.en === ch0.paragraphs.length, JSON.stringify(info));
    check('英文标题已翻译且保留中文副标题', info.title.startsWith('Chapter:') && info.sub.length > 0, JSON.stringify(info));
    check(`超纲词标出并带行间中文注释 (${info.beyond} 个超纲词, ${info.gloss} 条注释, 示例: ${info.glossText})`, info.beyond > 0 && info.gloss > 0 && info.glossText.length > 0);
    check('目录进度更新为 1 章已译', info.tocDone === '1');
    await shot('06-reader-en.png');

    // 10) 点超纲词 → 弹窗 → AI 解读 → 加入生词本
    const hasRel = await ev(`!![...document.querySelectorAll('.w.beyond')].find((el) => el.dataset.w === 'reluctantly')`);
    check('超纲词 reluctantly 被标记（人名 Lin 不误标）', hasRel && !(await ev(`!![...document.querySelectorAll('.w.beyond')].find((el) => el.dataset.w === 'lin')`)));
    await ev(`[...document.querySelectorAll('.w.beyond')].find((el) => el.dataset.w === 'reluctantly').click()`);
    await waitFor(`!document.querySelector('#word-pop').hidden && !!document.querySelector('#word-pop .pop-word')`, 5000, 'word popup');
    const pop = await ev(`(() => { const p = document.querySelector('#word-pop'); return { word: p.querySelector('.pop-word').textContent, text: p.innerText }; })()`);
    check(`点词弹窗：${pop.word}（含超纲徽章、释义、原句）`, pop.text.includes('超纲词') && pop.text.includes('原句') && pop.text.includes('不情愿'), pop.text.slice(0, 160));
    const trLayout = await ev(`(() => { const d = document.createElement('div'); d.innerHTML = transHtml('a. 大的, 崇高的\\nadv. 顺利地\\nn. 全部'); return { lines: d.querySelectorAll('.tr-line').length, pos: [...d.querySelectorAll('.tr-pos')].map((x) => x.textContent).join(','), raw: d.textContent.includes('\\n') }; })()`);
    check('释义按词性分行排版（不再一溜到底）', trLayout.lines === 3 && trLayout.pos === 'a.,adv.,n.' && !trLayout.raw, JSON.stringify(trLayout));
    const def = await ev(`(() => { const d = document.querySelector('.pop-def'); return d ? { open: d.open, text: d.textContent } : null; })()`);
    check('弹窗有折叠的「英英释义」', !!def && !def.open && def.text.includes('英英释义'), JSON.stringify(def));
    if (def) {
      await ev(`document.querySelector('.pop-def summary').click()`);
      await sleep(150);
      const def2 = await ev(`({ open: document.querySelector('.pop-def').open, body: (document.querySelector('.pop-def-body') || {}).textContent || '' })`);
      check(`展开英英释义：${(def2.body || '').slice(0, 40)}`, def2.open && def2.body.toLowerCase().includes('reluctance'));
    }
    await shot('07-word-popup.png');
    await ev(`document.querySelector('[data-act="ai-word"]').click()`);
    await sleep(2000);
    const aiDbg = await ev(`(() => { const p = document.querySelector('#pop-ai'); return { exists: !!p, hidden: p ? p.hidden : null, text: p ? p.textContent.slice(0, 200) : '', popText: document.querySelector('#word-pop').innerText.slice(0, 300) }; })()`);
    console.log('  [debug] ai state:', JSON.stringify(aiDbg));
    await waitFor(`document.querySelector('#pop-ai') && document.querySelector('#pop-ai').textContent.includes('词义') && !document.querySelector('#pop-ai').textContent.includes('正在思考')`, 10000, 'ai explain');
    check('AI 语境解读返回内容', true);
    await shot('08-word-ai.png');
    await ev(`document.querySelector('.popup .fam-group [data-fam="fuzzy"]').click()`);
    await waitFor(`document.querySelector('#vocab-badge').textContent.trim() === '1'`, 5000, 'vocab added');
    const pop2 = await ev(`document.querySelector('#word-pop').innerText`);
    check('标记「模糊」后加入生词本并高亮正文单词', pop2.includes('已在生词本') && await ev(`document.querySelectorAll('.w.saved-fuzzy').length > 0`));
    await ev(`document.querySelector('#pop-close').click()`);
    // 点弹窗外面自动关闭
    await ev(`[...document.querySelectorAll('.w')].find((el) => el.dataset.w === 'reluctantly').click()`);
    await waitFor(`!document.querySelector('#word-pop').hidden`, 4000, 'popup reopen');
    await ev(`document.querySelector('.chapter-head').click()`);
    await waitFor(`document.querySelector('#word-pop').hidden`, 3000, 'popup closed by outside click');
    check('点弹窗外面 → 单词弹窗自动关闭', true);

    // 11) 三种模式切换
    await ev(`document.querySelector('#mode-seg [data-mode="bi"]').click()`);
    await waitFor(`document.querySelectorAll('.zh-orig:not([hidden])').length === document.querySelectorAll('.para').length`, 5000, 'bilingual');
    check('双语对照：每段原文都显示', true);
    await shot('09-reader-bi.png');
    await ev(`document.querySelector('#mode-seg [data-mode="zh"]').click()`);
    await waitFor(`document.querySelectorAll('.zh-text').length >= 1`, 5000, 'zh mode');
    check('中文原文模式', await ev(`!document.querySelector('.en-text')`));
    await shot('10-reader-zh.png');
    await ev(`document.querySelector('#mode-seg [data-mode="en"]').click()`);
    await waitFor(`!!document.querySelector('.en-text') && document.querySelectorAll('.zh-orig:not([hidden])').length === 0`, 5000, 'back to en');
    // 「译」按钮逐段显示中文
    await ev(`document.querySelector('.para-btn').click()`);
    await waitFor(`document.querySelectorAll('.zh-orig:not([hidden])').length === 1`, 5000, 'toggle zh');
    check('英文模式下点「译」逐段显示中文原文', true);
    // 字号
    await ev(`document.querySelector('[data-act="font-inc"]').click()`);
    await sleep(150);
    check('A+ 放大字号', (await ev(`getComputedStyle(document.documentElement).getPropertyValue('--reader-font').trim()`)) === '21px');

    // 阅读外观浮层（Aa）：字号/行距滑块 + 字体/版心
    await ev(`document.querySelector('#btn-aa').click()`);
    await waitFor(`!document.querySelector('#reader-pop').hidden`, 3000, 'appearance popover');
    check('Aa 外观浮层：字号/行距滑块 + 字体/版心选项', await ev(`!!document.querySelector('#set-font') && !!document.querySelector('#set-lh') && document.querySelectorAll('#rp-font button').length === 2 && document.querySelectorAll('#rp-width button').length === 3 && document.querySelector('#val-font').textContent === '21px'`));
    await shot('10b-reader-appearance.png');
    await ev(`document.querySelector('#rp-font [data-set-font="sans"]').click()`);
    await sleep(150);
    check('字体切换为「无衬线」生效', (await ev(`getComputedStyle(document.querySelector('.en-text')).fontFamily`)).includes('Segoe UI'));
    await ev(`document.querySelector('#rp-font [data-set-font="serif"]').click()`);
    await ev(`document.querySelector('#rp-width [data-set-width="wide"]').click()`);
    await sleep(150);
    check('版心切换为「宽」：章节最大宽度 960px', (await ev(`getComputedStyle(document.querySelector('.chapter')).maxWidth`)) === '960px');
    await ev(`document.querySelector('#rp-width [data-set-width="normal"]').click()`);
    await ev(`(() => { const el = document.querySelector('#set-lh'); el.value = '2.1'; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await sleep(150);
    check('行距滑块调整生效（2.10）', (await ev(`getComputedStyle(document.documentElement).getPropertyValue('--reader-lh').trim()`)) === '2.1');
    await ev(`document.querySelector('.chapter-head').click()`);
    await waitFor(`document.querySelector('#reader-pop').hidden`, 3000, 'popover closes on outside click');
    check('点外面关闭外观浮层', true);

    // 章节阅读进度条
    const prog = await ev(`(() => { const sc = document.querySelector('#reader-scroll'); sc.scrollTop = sc.scrollHeight; sc.dispatchEvent(new Event('scroll')); return new Promise((res) => requestAnimationFrame(() => res(document.querySelector('#read-progress-fill').style.width))); })()`);
    check(`章节阅读进度条随滚动更新（滚到底部 → ${prog}）`, parseFloat(prog) >= 99);
    await ev(`(() => { const sc = document.querySelector('#reader-scroll'); sc.scrollTop = 0; sc.dispatchEvent(new Event('scroll')); })()`);
    await sleep(150);

    // 朗读（整章 / 单段）：有可用语音时验证播放态与高亮；无可用语音（如无头环境）时验证优雅提示
    const hasTts = await ev(`'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function'`);
    if (hasTts) {
      await ev(`document.querySelector('#btn-tts').click()`);
      await sleep(350);
      const ttsState = await ev(`({ active: document.querySelector('#btn-tts').classList.contains('active'), playing: document.querySelectorAll('.para.playing').length, notice: [...document.querySelectorAll('.toast')].some((x) => x.textContent.includes('朗读')) })`);
      if (ttsState.active) {
        check('点朗读按钮：进入播放态并高亮当前段', ttsState.playing === 1, JSON.stringify(ttsState));
        await ev(`document.querySelector('#btn-tts').click()`);
        await sleep(250);
        check('再点停止朗读：播放态取消、高亮消失', await ev(`!document.querySelector('#btn-tts').classList.contains('active') && document.querySelectorAll('.para.playing').length === 0`));
        await ev(`document.querySelector('.para [data-act="speak-para"]').click()`);
        await sleep(250);
        const sp = await ev(`({ playing: document.querySelectorAll('.para.playing').length, active: document.querySelector('#btn-tts').classList.contains('active') })`);
        check('段落朗读按钮：只高亮该段', sp.playing === 1 && sp.active, JSON.stringify(sp));
        await ev(`document.querySelector('#btn-tts').click()`);
        await sleep(200);
      } else {
        check('当前环境无可用语音：点朗读后给出提示且不报错', ttsState.notice && ttsState.playing === 0, JSON.stringify(ttsState));
      }
    } else {
      check('当前环境不支持语音合成，跳过朗读检查', true);
    }

    // 12) 刷新页面：状态恢复 + 已保存生词高亮
    await cdp.send('Page.reload');
    await sleep(600);
    await waitFor(`!!document.querySelector('.en-text')`, 12000, 'reload reader');
    check('刷新后仍在原章节，译文和生词高亮保留', await ev(`document.querySelectorAll('.w.saved-fuzzy').length > 0 && document.querySelectorAll('.en-text').length > 0`));

    // 12.5) 首页 → 学习统计（点词次数排行，按次数降序）
    await ev(`location.hash = '#/home/stats'`);
    await waitFor(`!!document.querySelector('.stats-grid') && document.querySelectorAll('.subnav').length === 0`, 8000, 'home stats');
    await waitFor(`document.querySelector('#rank-top') && document.querySelector('#rank-top').innerText.includes('reluctantly')`, 6000, 'lookup recorded');
    const stt = await ev(`({ nums: [...document.querySelectorAll('.sc-num')].map((e) => e.textContent), bars: document.querySelectorAll('.bar-col').length, top: document.querySelector('#rank-top').innerText, recent: document.querySelector('#rank-recent').innerText, ranges: document.querySelectorAll('#stats-range .chip').length, hasBar: !!document.querySelector('#rank-top .rank-bar i'), no: document.querySelector('#rank-top .rank-no') ? document.querySelector('#rank-top .rank-no').textContent : '', tabs: document.querySelectorAll('.page-tabs a').length })`);
    check('学习统计（首页）：点词次数被记录，点击最多按次数排行（名次 + 次数条 + 时间范围）', /[1-9]\d*\s*次/.test(stt.top) && stt.recent.includes('reluctantly') && stt.bars === 14 && stt.ranges === 3 && stt.hasBar && stt.no === '1' && stt.tabs === 2, JSON.stringify(stt).slice(0, 220));
    check('统计卡片：累计点词 / 不同单词 / 生词本 / 近 7 天新增', stt.nums.length === 4 && parseInt(stt.nums[0]) >= 1 && parseInt(stt.nums[1]) >= 1 && parseInt(stt.nums[2]) >= 1, JSON.stringify(stt.nums));
    await ev(`document.querySelector('#stats-range [data-range="7d"]').click()`);
    await waitFor(`!!document.querySelector('#stats-range .chip.on') && document.querySelector('#stats-range .chip.on').dataset.range === '7d'`, 4000, 'range 7d');
    check('时间范围切换（近 7 天）后排行仍显示 reluctantly', await ev(`document.querySelector('#rank-top').innerText.includes('reluctantly')`));
    await shot('11b-stats.png');

    // 13) 生词本 + 复习
    await ev(`location.hash = '#/vocab'`);
    await waitFor(`!!document.querySelector('.vocab-card')`, 8000, 'vocab page');
    check('生词本卡片显示单词、例句与来源', await ev(`document.querySelector('.vocab-card').innerText.includes('reluctantly') && document.querySelector('.vocab-card .vc-ctx') !== null`));
    await shot('11-vocab.png');
    await ev(`document.querySelector('[data-act="review-start"]').click()`);
    await waitFor(`!!document.querySelector('.rv-reveal')`, 5000, 'review front');
    await shot('12-review-front.png');
    await ev(`document.querySelector('[data-act="rv-reveal"]').click()`);
    await waitFor(`!!document.querySelector('.rv-grade')`, 5000, 'review back');
    await shot('13-review-back.png');
    await ev(`document.querySelector('.rv-grade [data-fam="known"]').click()`);
    await waitFor(`!!document.querySelector('.rv-summary')`, 5000, 'review done');
    await shot('14-review-done.png');
    await ev(`document.querySelector('.rv-summary [data-act="rv-close"]').click()`);
    await waitFor(`!!document.querySelector('.vocab-card.fam-known')`, 5000, 'vocab updated');
    check('复习评分「认识」→ 生词本熟悉度更新为掌握', true);

    // 14) 深色主题 + 书库
    await ev(`document.querySelector('#theme-btn').click()`);
    await ev(`location.hash = '#/library'`);
    await waitFor(`!!document.querySelector('.book-card')`, 8000, 'library again');
    await sleep(300);
    check('书库显示已译 1 章', await ev(`document.querySelector('.book-card .progress-line').innerText.includes('1/')`));
    await shot('15-library-dark.png');
    await ev(`document.querySelector('#theme-btn').click()`);
    await sleep(200);

    // 14.4) 首页总览：阅读时长已累计、继续阅读卡片、快捷入口
    await ev(`location.hash = '#/'`);
    await waitFor(`!!document.querySelector('.home-head') && !!document.querySelector('.cont-card')`, 8000, 'home overview');
    await sleep(400);
    const homeInfo = await ev(`({ nums: [...document.querySelectorAll('.stat-card .sc-num')].map((e) => e.textContent), cards: document.querySelectorAll('.cont-card').length, quick: document.querySelectorAll('.quick-card').length, rd: document.querySelectorAll('.stat-card .sc-num')[1].textContent })`);
    check(`首页总览：藏书 ${homeInfo.nums[0]}、阅读时长「${homeInfo.rd.trim()}」、继续阅读卡片、快捷入口`, homeInfo.cards >= 1 && homeInfo.quick === 4 && !homeInfo.rd.startsWith('0 秒'), JSON.stringify(homeInfo).slice(0, 220));
    await shot('15b-home-overview.png');
    await ev(`document.querySelector('.cont-card').click()`);
    await waitFor(`!!document.querySelector('#mode-seg') && location.hash.startsWith('#/book/')`, 8000, 'continue reading');
    check('点「继续阅读」卡片直接进入上次读到的章节', await ev(`document.querySelector('.toc-item.active') !== null`));
    check('从首页进书后左侧导航高亮的是「书库」', await ev(`document.querySelector('#rail [data-nav="library"]').classList.contains('active') && !document.querySelector('#rail [data-nav="home"]').classList.contains('active')`));
    await ev(`document.querySelector('#reader-back').click()`);
    await waitFor(`location.hash === '#/library' && !!document.querySelector('#lib-search')`, 8000, 'back link -> library');
    check('阅读器里点「← 书库」回到书库页（不再跳到首页）', await ev(`document.querySelector('#rail [data-nav="library"]').classList.contains('active')`));
    await ev(`location.hash = '#/'`);
    await waitFor(`!!document.querySelector('.home-head')`, 8000, 'home again');

    // 14.5) 书库：粘贴文本导入
    await ev(`location.hash = '#/library'`);
    await waitFor(`!!document.querySelector('#btn-add-book')`, 8000, 'library for paste');
    await ev(`document.querySelector('#btn-add-book').click()`);
    await waitFor(`document.querySelectorAll('.add-option').length === 4`, 4000, 'add-book menu');
    await shot('17a-add-book-menu.png');
    await ev(`document.querySelector('.add-option[data-add="paste"]').click()`);
    await waitFor(`!!document.querySelector('#p-text')`, 5000, 'paste modal');
    await setVal('#p-title', '粘贴的短篇');
    await setVal('#p-text', '第一章 开端\n\n他推开木门，屋里一片寂静。\n\n第二章 转折\n\n远处传来钟声，他慢慢抬起了头。\n');
    await sleep(150);
    await shot('16-paste-modal.png');
    await ev(`document.querySelector('#p-submit').click()`);
    await waitFor(`!!document.querySelector('#mode-seg') && document.querySelectorAll('.toc-item').length === 2`, 8000, 'paste imported reader');
    check('粘贴文本导入：自动按「第X章」分成 2 章并进入阅读器', await ev(`document.querySelector('#tb-title').textContent.includes('粘贴的短篇') && document.querySelector('.toc-item.active .toc-name').textContent.includes('第一章')`));
    await shot('17-paste-reader.png');

    // 14.55) 首页公版书库搜索：Gutenberg 英文原版 + 维基文库多回作品
    await ev(`location.hash = '#/'`);
    await waitFor(`!!document.querySelector('#online-search') && !!document.querySelector('.home-head')`, 8000, 'home for online search');
    await setVal('#online-search', 'alice');
    await ev(`document.querySelector('#online-search-btn').click()`);
    await waitFor(`document.querySelectorAll('.online-item').length >= 3`, 8000, 'online results');
    const ores = await ev(`({ n: document.querySelectorAll('.online-item').length, srcs: [...document.querySelectorAll('.online-item .ol-src')].map((e) => e.textContent), gt: [...document.querySelectorAll('.online-item')].some((e) => e.innerText.includes('Gutenberg') && e.innerText.includes('Alice')) })`);
    check(`首页公版书库搜索：同时搜到维基文库与 Project Gutenberg（${ores.n} 条）`, ores.n === 3 && ores.gt && ores.srcs.includes('维基文库'), JSON.stringify(ores));
    await shot('23-online-results.png');
    await ev(`(() => { const it = [...document.querySelectorAll('.online-item')].find((e) => e.innerText.includes('Alice')); it.querySelector('[data-act="online-add"]').click(); })()`);
    await waitFor(`!!document.querySelector('#mode-seg') && document.querySelector('#tb-book').textContent.includes('Alice')`, 10000, 'gutenberg reader');
    await waitFor(`!!document.querySelector('#chapter .w')`, 8000, 'gutenberg rendered');
    const ginfo = await ev(`({ biHidden: getComputedStyle(document.querySelector('#mode-seg [data-mode="bi"]')).display === 'none', trHidden: document.querySelector('#toc-tr-all').hidden, words: document.querySelectorAll('#chapter .w').length, paras: document.querySelectorAll('.para').length, eyebrow: document.querySelector('.ch-eyebrow').textContent, title: document.querySelector('.ch-title').textContent, noPanel: !document.querySelector('.untranslated-card') })`);
    check(`Gutenberg 英文原版：直接英文精读（${ginfo.title}，无翻译面板、隐藏双语/翻译按钮、点词可用）`, ginfo.biHidden && ginfo.trHidden && ginfo.words > 20 && ginfo.paras === 2 && ginfo.eyebrow.includes('英文原版') && ginfo.noPanel, JSON.stringify(ginfo).slice(0, 220));
    await shot('24-en-original.png');
    await ev(`document.querySelector('#chapter .w').click()`);
    await waitFor(`!document.querySelector('#word-pop').hidden && !!document.querySelector('.pop-word')`, 5000, 'orig popup');
    const gpop = await ev(`({ word: document.querySelector('.pop-word').textContent, hasCtx: !!document.querySelector('#word-pop .pop-ctx'), hasZh: !!document.querySelector('#word-pop .ctx-zh'), text: document.querySelector('#word-pop').innerText.slice(0, 120) })`);
    check(`英文原版点词弹窗：${gpop.word}（有原句、没有中文原文区块）`, gpop.hasCtx && !gpop.hasZh, JSON.stringify(gpop).slice(0, 160));
    await ev(`document.querySelector('#pop-close') && document.querySelector('#pop-close').click()`);
    // 维基文库：多回作品 → 加入书库 → 后台下载章节
    await ev(`location.hash = '#/'`);
    await waitFor(`!!document.querySelector('#online-search')`, 8000, 'home again');
    await ev(`document.querySelector('[data-osrc="wikisource"]').click()`);
    await setVal('#online-search', '測試');
    await ev(`document.querySelector('#online-search-btn').click()`);
    await waitFor(`document.querySelectorAll('.online-item').length === 2 && !!document.querySelector('.online-item .ol-src.wikisource')`, 8000, 'wiki results');
    await ev(`(() => { const it = [...document.querySelectorAll('.online-item')].find((e) => e.innerText.includes('測試作品')); it.querySelector('[data-act="online-add"]').click(); })()`);
    await waitFor(`!!document.querySelector('#mode-seg') && document.querySelector('#tb-book').textContent.includes('測試作品')`, 10000, 'wiki reader');
    await waitFor(`document.querySelectorAll('.toc-item').length === 2 && [...document.querySelectorAll('#chapter .zh-text')].some((e) => e.textContent.includes('第一章正文内容'))`, 15000, 'wiki chapters downloaded');
    check('维基文库多回作品：加入书库 → 后台逐章下载 → 自动显示回目与正文（可接着翻译）', await ev(`document.querySelectorAll('.toc-item')[0].innerText.includes('第一回 開天闢地') && !document.querySelector('#toc-tr-all').hidden`));
    await shot('25-wiki-downloaded.png');

    // 14.6) 书库搜索：搜英文译文 → 点结果跳到对应段落并高亮
    await ev(`location.hash = '#/library'`);
    await waitFor(`!!document.querySelector('#lib-search') && !!document.querySelector('.book-card')`, 8000, 'library with search bar');
    await shot('18-library-searchbar.png');
    await setVal('#lib-search', 'reluctantly');
    await waitFor(`document.querySelectorAll('.search-item').length >= 1 && document.querySelector('.search-item .si-field.en')`, 6000, 'search results');
    const srch = await ev(`({ meta: document.querySelector('.search-meta').innerText, first: document.querySelector('.search-item').innerText, hiddenShelf: document.querySelector('#book-grid').hidden, mark: (document.querySelector('.si-snippet mark') || {}).textContent || '' })`);
    check('书库搜索：英文译文命中并高亮关键词', srch.mark.toLowerCase() === 'reluctantly' && srch.first.includes('英文译文') && srch.first.includes('原句') === false && srch.hiddenShelf, JSON.stringify(srch).slice(0, 200));
    await shot('19-search-results.png');
    await ev(`document.querySelector('.search-item').click()`);
    await waitFor(`!!document.querySelector('.para.para-flash') && location.hash.includes('/book/')`, 8000, 'jump to paragraph');
    const jump = await ev(`({ hash: location.hash, idx: document.querySelector('.para.para-flash').dataset.i, en: document.querySelector('.para.para-flash .en-text').textContent })`);
    check('点搜索结果 → 跳到对应章节并把命中段落高亮', /^#\/book\/b[0-9a-f]+\/\d+$/.test(jump.hash) && jump.idx !== undefined && jump.en.includes('reluctantly'), JSON.stringify(jump).slice(0, 160));
    await shot('20-search-jump.png');
    // 无结果 + 清空
    await ev(`location.hash = '#/library'`);
    await waitFor(`!!document.querySelector('#lib-search')`, 8000, 'library again');
    await setVal('#lib-search', '完全不存在的词xyz');
    await waitFor(`!!document.querySelector('#search-area .empty')`, 6000, 'no results');
    check('搜索无结果时显示提示', await ev(`document.querySelector('#search-area .empty').innerText.includes('没有找到')`));
    await ev(`document.querySelector('#lib-search-clear').click()`);
    await waitFor(`!document.querySelector('#book-grid').hidden && document.querySelector('#search-area').hidden`, 4000, 'search cleared');
    check('清空搜索后恢复书架', true);

    // 14.7) 网页链接导入
    await ev(`document.querySelector('#btn-add-book').click()`);
    await waitFor(`document.querySelectorAll('.add-option').length === 4`, 4000, 'add-book menu 2');
    await ev(`document.querySelector('.add-option[data-add="url"]').click()`);
    await waitFor(`!!document.querySelector('#u-url')`, 5000, 'url modal');
    await setVal('#u-url', `http://127.0.0.1:${mockPort}/article.html`);
    await shot('21-url-modal.png');
    await ev(`document.querySelector('#u-submit').click()`);
    await waitFor(`!!document.querySelector('#mode-seg') && document.querySelector('#tb-title').textContent.includes('网页文章测试')`, 10000, 'url imported reader');
    check('网页链接导入：提取正文成一章并进入阅读器', await ev(`document.querySelectorAll('.toc-item').length === 1 && document.querySelector('.toc-item').innerText.includes('网页文章测试')`));
    await ev(`document.querySelector('#mode-seg [data-mode="zh"]').click()`);
    await waitFor(`document.querySelectorAll('.zh-text').length === 2`, 4000, 'url article paragraphs');
    check('网页正文提取正确（2 段，不含导航/页脚）', await ev(`[...document.querySelectorAll('.zh-text')].every((el) => !el.textContent.includes('导航') && !el.textContent.includes('页脚')) && document.querySelector('.zh-text').textContent.includes('第一段正文')`));
    await shot('22-url-imported.png');

    // 15) JS 报错检查
    const errs = cdp.events.filter((m) =>
      (m.method === 'Runtime.exceptionThrown') ||
      (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') ||
      (m.method === 'Log.entryAdded' && m.params.entry.level === 'error'));
    check(`浏览器控制台无 JS 报错（${errs.length} 条）`, errs.length === 0, errs.map((m) => JSON.stringify(m.params).slice(0, 300)).join(' | '));
  } catch (e) {
    check('流程异常', false, e.message);
  }

  try { ws.close(); } catch (e) { /* ignore */ }
  const failed = results.filter((r) => !r.ok);
  console.log(`\nUI 检查: ${results.length - failed.length}/${results.length} 通过`);
  if (failed.length) { exitCode = 1; console.log('失败项:', failed.map((f) => f.name).join('; ')); }
}

main().catch((e) => { console.error('FATAL', e); exitCode = 1; }).finally(async () => {
  for (const p of procs) { try { p.kill(); } catch (e) { /* ignore */ } }
  await sleep(400);
  try { if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  console.log('screens ->', SHOT_DIR);
  process.exit(exitCode);
});

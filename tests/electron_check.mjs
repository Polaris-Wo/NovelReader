// 桌面客户端（Electron）检查：启动真实窗口（独立临时 user-data-dir），经 CDP 检查外壳、桥接、页面与截图。
// 用法: node tests/electron_check.mjs
import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(__dirname);
const ELECTRON = process.env.NR_EXE || path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const APP_ARGS = process.env.NR_EXE ? [] : [ROOT];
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

let proc = null;
let tmpDir = '';
let exitCode = 0;

async function main() {
  if (!fs.existsSync(ELECTRON)) throw new Error('没有找到 Electron: ' + ELECTRON);
  const dbg = await freePort();
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nr_electron_'));
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_NO_ATTACH_CONSOLE;
  proc = spawn(ELECTRON, [...APP_ARGS, `--remote-debugging-port=${dbg}`, `--user-data-dir=${tmpDir}`], { cwd: process.env.NR_EXE ? path.dirname(ELECTRON) : ROOT, env, stdio: 'ignore' });

  let target = null;
  for (let i = 0; i < 150 && !target; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${dbg}/json/list`)).json();
      target = list.find((t) => t.type === 'page' && /^http:\/\/127\.0\.0\.1:/.test(t.url));
    } catch (e) { /* retry */ }
    if (!target) await sleep(200);
  }
  if (!target) throw new Error('Electron 窗口没有加载出页面（超时）');
  console.log('electron page:', target.url, '|', target.title);

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  const cdp = new CDP(ws);
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await cdp.send('Log.enable');

  async function ev(expr) {
    const r = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('JS error: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result ? r.result.value : undefined;
  }
  async function waitFor(expr, timeout = 15000, label = expr) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      try { if (await ev(expr)) return true; } catch (e) { /* retry */ }
      await sleep(150);
    }
    throw new Error('超时: ' + label);
  }
  async function shot(name) {
    const r = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOT_DIR, name), Buffer.from(r.data, 'base64'));
  }

  try {
    await waitFor(`!!document.querySelector('.home-head') && !!document.querySelector('#online-search')`, 20000, 'home rendered');
    check('桌面窗口加载页面成功（首页已渲染）', true);
    check('首页总览：统计卡片 + 公版书库搜索框 + 快捷入口', await ev(`document.querySelectorAll('.stats-grid .stat-card').length === 4 && !!document.querySelector('#online-search-btn') && document.querySelectorAll('.quick-card').length === 4`));
    const env2 = await ev(`({ desktop: window.novelDesktop ? window.novelDesktop.isDesktop : false, ver: window.novelDesktop ? window.novelDesktop.version : '', bodyCls: document.body.className, w: window.innerWidth, h: window.innerHeight })`);
    check(`preload 桥接可用（window.novelDesktop.isDesktop，Electron ${env2.ver}）`, env2.desktop === true && env2.bodyCls.includes('desktop'), JSON.stringify(env2));
    check('界面运行在应用窗口内，不是浏览器标签页', await ev(`navigator.userAgent.includes('Electron') && location.protocol === 'http:' && location.hostname === '127.0.0.1'`));
    const rb = await ev(`(() => { const r = document.querySelector('.titlebar').getBoundingClientRect(); return { h: r.height, top: r.top, rightPad: getComputedStyle(document.querySelector('.titlebar')).paddingRight }; })()`);
    check(`自定义标题栏高度 ${rb.h}px，右侧为系统窗口按钮留白 ${rb.rightPad}`, rb.h === 44 && rb.top === 0 && rb.rightPad === '152px', JSON.stringify(rb));
    await shot('e01-desktop-library.png');

    // 切深色主题（设置 → 外观，同时触发 setTitleBarOverlay IPC）
    await ev(`location.hash = '#/settings/appearance'`);
    await waitFor(`!!document.querySelector('[data-theme-set="dark"]')`, 5000, 'appearance');
    await ev(`document.querySelector('[data-theme-set="dark"]').click()`);
    await sleep(350);
    check('设置 → 外观切深色主题 + 标题栏叠加层更新 IPC 无报错', (await ev(`document.documentElement.dataset.theme`)) === 'dark');
    await shot('e02-desktop-settings-dark.png');
    await ev(`document.querySelector('[data-theme-set="light"]').click()`);
    await sleep(200);

    // 阅读偏好持久化：桌面版写入 userData/prefs.json，不依赖随机端口下的 localStorage
    await ev(`location.hash = '#/settings/reading'`);
    await waitFor(`!!document.querySelector('#pref-mode [data-pref-mode]')`, 5000, 'reading prefs');
    check('新用户默认阅读模式为双语对照', await ev(`(document.querySelector('#pref-mode .on') || {}).dataset?.prefMode === 'bi'`));
    await ev(`document.querySelector('#pref-mode [data-pref-mode="bi"]').click()`);
    await sleep(200);
    const prefsFile = path.join(tmpDir, 'prefs.json');
    const prefsDisk = fs.existsSync(prefsFile) ? JSON.parse(fs.readFileSync(prefsFile, 'utf-8')) : null;
    const prefsBridge = await ev(`window.novelDesktop.prefs.load()`);
    check('阅读偏好写入 prefs.json，重启后不随随机端口丢失（main 进程预加载读写）', !!(prefsDisk && prefsDisk.mode === 'bi') && !!(prefsBridge && prefsBridge.mode === 'bi'), JSON.stringify({ prefsDisk, prefsBridge, prefsFile }));
    await ev(`document.querySelector('#pref-mode [data-pref-mode="en"]').click()`);
    await sleep(150);

    // 设置页：二级目录 + AI 服务商 + 关于 + 存储
    await ev(`location.hash = '#/settings'`);
    await waitFor(`!!document.querySelector('#svc-add')`, 5000, 'settings');
    check('设置二级目录 6 项，默认进「模型服务」页', await ev(`document.querySelectorAll('.subnav-item').length === 6 && document.querySelector('.subnav-item.on').innerText.includes('模型服务')`));
    await ev(`document.querySelector('#svc-add').click()`);
    await waitFor(`!!document.querySelector('#svc-base')`, 5000, 'service form');
    check('模型服务表单：8 个服务商预设 +「获取密钥」外链（新窗口打开）', await ev(`document.querySelectorAll('.prov[data-prov]').length === 8 && document.querySelector('#key-link').target === '_blank'`));
    await shot('e03-desktop-settings-ai.png');
    await ev(`document.querySelector('[data-act="svc-cancel"]').click()`);
    await sleep(200);
    await ev(`location.hash = '#/settings/about'`);
    await waitFor(`!!document.querySelector('.settings-content') && document.body.innerText.includes('关于 小说精读器')`, 5000, 'about');
    check('关于页显示运行方式为桌面客户端 + 词典来源链接', await ev(`document.body.innerText.includes('桌面客户端') && !!document.querySelector('a[href*="skywind3000/ECDICT"]')`));
    check('关于页有版本号与「检查更新」按钮', await ev(`/^v\\d+\\.\\d+\\.\\d+$/.test(document.querySelector('#app-version').textContent) && !!document.querySelector('#btn-check-update')`));
    await shot('e03b-desktop-settings-about.png');

    await ev(`location.hash = '#/settings/storage'`);
    await waitFor(`!!document.querySelector('#storage-path')`, 6000, 'storage tab');
    check('存储页：桌面上有「更改位置…」「打开文件夹」按钮', await ev(`document.querySelector('#storage-path').textContent.length > 5 && !!document.querySelector('[data-act="storage-change"]') && !!document.querySelector('[data-act="storage-open"]')`));
    await shot('e03c-desktop-settings-storage.png');
    const newDir = path.join(tmpDir, 'newdata');
    const sw = await ev(`window.novelDesktop.storage.switchTo(${JSON.stringify(newDir)})`);
    check('调用存储切换（复制数据 → 重启后台服务 → 刷新页面）', !!(sw && sw.ok), JSON.stringify(sw));
    await waitFor(`document.querySelector('#storage-path') && document.querySelector('#storage-path').textContent.includes('newdata')`, 20000, 'reloaded after storage switch');
    check('切换后页面显示新目录，数据已迁移到新位置', await ev(`document.querySelector('#storage-path').textContent.length > 5`) && fs.existsSync(path.join(newDir, 'config.json')) && fs.existsSync(path.join(newDir, 'books')));
    await shot('e03d-desktop-storage-switched.png');

    // 导入一本小书（写入的是临时 user-data-dir，不影响真实数据）
    const imp = await ev(`(async () => {
      const enc = new TextEncoder();
      const b64 = (s) => { const b = enc.encode(s); let bin = ''; for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]); return btoa(bin); };
      const r = await fetch('/api/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ files: [{ name: '桌面测试.txt', data_b64: b64('第一章 开始\\n林风站在山巅，手里握着旧日志。\\n\\n系统浮现一行金字。\\n\\n第二章 继续\\n第二天，风很轻。\\n') }] }) });
      return r.json();
    })()`);
    check('桌面客户端内导入书籍', imp.book && imp.book.chapter_count === 2, JSON.stringify(imp).slice(0, 160));
    await ev(`location.hash = '#/library'`);
    await waitFor(`!!document.querySelector('.book-card')`, 8000, 'book card');
    await sleep(250);
    check('书库卡片渲染（封面 / 考纲 / 进度 / 按钮）', await ev(`!!document.querySelector('.book-cover .bc-char') && !!document.querySelector('.book-card .tag') && document.querySelectorAll('.book-card .btn').length === 4 && !!document.querySelector('.book-card [data-act="append"]')`));
    await shot('e04-desktop-library-book.png');

    await ev(`document.querySelector('.book-card .book-title').click()`);
    await waitFor(`!!document.querySelector('.untranslated-card')`, 8000, 'reader untranslated');
    await sleep(250);
    check('阅读器：目录面板 + 工具栏 + 未翻译面板', await ev(`document.querySelectorAll('.toc-item').length === 2 && !!document.querySelector('#mode-seg') && !!document.querySelector('.reader-scroll')`));
    await shot('e05-desktop-reader.png');

    // 目录按钮收起/展开
    await ev(`document.querySelector('#btn-toc').click()`);
    await sleep(350);
    check('点 ☰ 可收起目录', await ev(`document.querySelector('#toc').classList.contains('collapsed')`));
    await shot('e06-desktop-reader-notoc.png');
    await ev(`document.querySelector('#btn-toc').click()`);
    await sleep(300);

    // 中文原文模式
    await ev(`document.querySelector('#mode-seg [data-mode="zh"]').click()`);
    await waitFor(`document.querySelectorAll('.zh-text').length >= 1`, 5000, 'zh mode');
    check('中文原文模式可读', true);
    await shot('e07-desktop-reader-zh.png');
    await ev(`document.querySelector('#mode-seg [data-mode="en"]').click()`);
    await sleep(300);

    // 生词本 / 设置空态检查
    await ev(`location.hash = '#/vocab'`);
    await waitFor(`!!document.querySelector('.vocab-list')`, 5000, 'vocab');
    check('生词本空状态', await ev(`document.body.innerText.includes('生词本还是空的')`));
    await shot('e08-desktop-vocab-empty.png');

    const errs = cdp.events.filter((m) => (m.method === 'Runtime.exceptionThrown') || (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') || (m.method === 'Log.entryAdded' && m.params.entry.level === 'error'));
    check(`桌面窗口控制台无报错（${errs.length} 条）`, errs.length === 0, errs.map((m) => JSON.stringify(m.params).slice(0, 240)).join(' | '));
  } catch (e) {
    check('流程异常', false, e.message);
  }

  try { ws.close(); } catch (e) { /* ignore */ }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n桌面客户端检查: ${results.length - failed.length}/${results.length} 通过`);
  if (failed.length) exitCode = 1;
}

main().catch((e) => { console.error('FATAL', e); exitCode = 1; }).finally(async () => {
  try { if (proc) { spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); } } catch (e) { /* ignore */ }
  await sleep(800);
  try { if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  process.exit(exitCode);
});

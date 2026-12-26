// 小说精读器 · Electron 桌面壳：启动本地 Python 服务（隐藏窗口）+ 打开无边框现代化窗口 + 数据存储位置管理
'use strict';
const { app, BrowserWindow, ipcMain, Menu, dialog, shell } = require('electron');
const { spawn, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');
const net = require('net');

app.setName('NovelReader');
app.setAppUserModelId('com.polar.novelreader');

let win = null;
let pyProc = null;
let serverPort = 0;
let quitting = false;
let restarting = false;

const USER_DIR = app.getPath('userData');
const STORAGE_CFG = path.join(USER_DIR, 'storage.json');
const LOG_PATH = path.join(USER_DIR, 'server.log');
const STATE_PATH = path.join(USER_DIR, 'window.json');
const PREFS_PATH = path.join(USER_DIR, 'prefs.json');
const SERVER_LOG_LIMIT = 200 * 1024;

function loadDataDir() {
  if (process.env.NOVELREADER_DATA) return process.env.NOVELREADER_DATA;
  try {
    const j = JSON.parse(fs.readFileSync(STORAGE_CFG, 'utf-8'));
    if (j && typeof j.data_dir === 'string' && j.data_dir.trim()) return j.data_dir;
  } catch (e) { /* 首次启动没有配置文件 */ }
  // 安装版布局：<A>\app\NovelReader.exe + <A>\data —— 默认数据目录用同级的 data（默认存储空间）
  try {
    const exeDir = path.dirname(process.execPath);
    if (path.basename(exeDir).toLowerCase() === 'app') {
      return path.join(path.dirname(exeDir), 'data');
    }
  } catch (e) { /* ignore */ }
  return path.join(USER_DIR, 'data');
}
let dataDir = loadDataDir();

function logLine(s) {
  try {
    fs.mkdirSync(USER_DIR, { recursive: true });
    fs.appendFileSync(LOG_PATH, s, 'utf-8');
    const st = fs.statSync(LOG_PATH);
    if (st.size > SERVER_LOG_LIMIT) {
      const buf = fs.readFileSync(LOG_PATH);
      fs.writeFileSync(LOG_PATH, buf.subarray(buf.length - SERVER_LOG_LIMIT / 2));
    }
  } catch (e) { /* ignore */ }
}

function findPython() {
  const candidates = process.platform === 'win32'
    ? [{ cmd: 'python', args: [] }, { cmd: 'py', args: ['-3'] }]
    : [{ cmd: 'python3', args: [] }, { cmd: 'python', args: [] }];
  for (const c of candidates) {
    try {
      const r = spawnSync(c.cmd, [...c.args, '--version'], { encoding: 'utf-8', timeout: 8000, windowsHide: true });
      if (r.status === 0 && /Python 3\./.test((r.stdout || '') + (r.stderr || ''))) return c;
    } catch (e) { /* next */ }
  }
  return null;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}

function ping(port) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/api/state', timeout: 1200 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function startServer() {
  const py = findPython();
  if (!py) {
    dialog.showErrorBox('缺少 Python', '没有找到 Python 3.10 或更高版本。\n请先安装 Python（https://www.python.org/downloads/ ，安装时勾选 “Add python.exe to PATH”），然后再打开本程序。');
    app.quit();
    return 0;
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const serverScript = path.join(__dirname, 'server.py');
  const port = await freePort();
  logLine(`\n[${new Date().toISOString()}] start server, port=${port}, data=${dataDir}\n`);
  pyProc = spawn(py.cmd, [...py.args, serverScript, '--port', String(port), '--no-browser'], {
    cwd: __dirname,
    env: { ...process.env, NOVELREADER_DATA: dataDir, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  pyProc.stdout.on('data', (d) => { const s = d.toString(); out += s; logLine(s); });
  pyProc.stderr.on('data', (d) => { logLine('[err] ' + d.toString()); });
  const mine = pyProc;
  pyProc.on('exit', (code) => {
    logLine(`[${new Date().toISOString()}] server exited code=${code}\n`);
    if (pyProc === mine) pyProc = null;
    if (!quitting && !restarting && pyProc === null) {
      dialog.showErrorBox('本地服务意外退出', `后台服务（Python）已退出，错误码 ${code}。\n日志：${LOG_PATH}`);
      app.quit();
    }
  });

  // 等 Python 打印出真正监听的端口（端口被占用时 server.py 会自动往后找）
  let realPort = 0;
  for (let i = 0; i < 200; i++) {
    const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)\//);
    if (m) { realPort = parseInt(m[1], 10); break; }
    if (!pyProc) return 0;
    await sleep(80);
  }
  if (!realPort) realPort = port;
  for (let i = 0; i < 120; i++) {
    if (await ping(realPort)) return realPort;
    if (!pyProc) return 0;
    await sleep(150);
  }
  dialog.showErrorBox('启动超时', `本地服务启动超时。\n日志：${LOG_PATH}`);
  return 0;
}

function loadWinState() {
  try {
    const s = JSON.parse(fs.readFileSync(STATE_PATH, 'utf-8'));
    if (s && Number.isFinite(s.width) && Number.isFinite(s.height)) return s;
  } catch (e) { /* ignore */ }
  return { width: 1360, height: 900, maximized: false };
}

function saveWinState() {
  if (!win || win.isDestroyed()) return;
  try {
    const maximized = win.isMaximized();
    const b = maximized ? (win.__normalBounds || win.getBounds()) : win.getBounds();
    fs.mkdirSync(USER_DIR, { recursive: true });
    fs.writeFileSync(STATE_PATH, JSON.stringify({ x: b.x, y: b.y, width: b.width, height: b.height, maximized }), 'utf-8');
  } catch (e) { /* ignore */ }
}

function overlayColors(theme) {
  return theme === 'dark'
    ? { color: '#0b0d12', symbolColor: '#c9d1dd', height: 44 }
    : { color: '#f4f5f9', symbolColor: '#344054', height: 44 };
}

function createWindow(port) {
  const st = loadWinState();
  const isMac = process.platform === 'darwin';
  win = new BrowserWindow({
    width: st.width || 1360,
    height: st.height || 900,
    x: Number.isFinite(st.x) ? st.x : undefined,
    y: Number.isFinite(st.y) ? st.y : undefined,
    minWidth: 1020,
    minHeight: 680,
    show: false,
    title: '小说精读器',
    backgroundColor: '#f4f5f9',
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    titleBarStyle: 'hidden',
    ...(isMac ? {} : { titleBarOverlay: overlayColors('light') }),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  Menu.setApplicationMenu(null);

  win.once('ready-to-show', () => {
    win.show();
    if (st.maximized) win.maximize();
  });
  win.on('maximize', () => { try { win.__normalBounds = win.getNormalBounds(); } catch (e) { /* ignore */ } saveWinState(); });
  win.on('unmaximize', saveWinState);
  win.on('resize', () => { clearTimeout(win.__t); win.__t = setTimeout(saveWinState, 400); });
  win.on('move', () => { clearTimeout(win.__t2); win.__t2 = setTimeout(saveWinState, 400); });
  win.on('close', saveWinState);
  win.on('closed', () => { win = null; });

  // 外链（如“获取 API Key”）用系统浏览器打开
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  win.loadURL(`http://127.0.0.1:${port}/`);
}

function killServer() {
  if (!pyProc) return;
  const p = pyProc;
  pyProc = null;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true, timeout: 5000 });
    } else {
      p.kill('SIGTERM');
    }
  } catch (e) { /* ignore */ }
}

ipcMain.on('toggle-fullscreen', () => {
  if (!win || win.isDestroyed()) return;
  try { win.setFullScreen(!win.isFullScreen()); } catch (err) { /* ignore */ }
});

ipcMain.on('set-theme', (e, theme) => {
  if (!win || win.isDestroyed() || process.platform === 'darwin') return;
  try { win.setTitleBarOverlay(overlayColors(theme)); } catch (err) { /* ignore */ }
});

// ---------------- 阅读偏好（保存到 userData/prefs.json，不依赖随机端口下的 localStorage） ----------------
ipcMain.on('prefs-load', (e) => {
  try {
    const j = JSON.parse(fs.readFileSync(PREFS_PATH, 'utf-8'));
    e.returnValue = (j && typeof j === 'object' && !Array.isArray(j)) ? j : null;
  } catch (err) { e.returnValue = null; }
});

ipcMain.on('prefs-save', (e, prefs) => {
  try {
    if (prefs && typeof prefs === 'object' && !Array.isArray(prefs)) {
      fs.mkdirSync(USER_DIR, { recursive: true });
      const tmp = PREFS_PATH + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(prefs), 'utf-8');
      fs.renameSync(tmp, PREFS_PATH);
    }
  } catch (err) { /* ignore */ }
  e.returnValue = true;
});

// ---------------- 数据存储位置 ----------------
function copyMissing(src, dst) {
  let st;
  try { st = fs.statSync(src); } catch (e) { return; }
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const name of fs.readdirSync(src)) copyMissing(path.join(src, name), path.join(dst, name));
  } else {
    if (fs.existsSync(dst)) return;          // 目标位置已有同名文件：保留目标的
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

ipcMain.handle('storage:choose', async () => {
  if (!win) return null;
  const r = await dialog.showOpenDialog(win, {
    title: '选择数据存储位置',
    defaultPath: dataDir,
    properties: ['openDirectory', 'createDirectory'],
    buttonLabel: '存到这里',
  });
  if (r.canceled || !r.filePaths || !r.filePaths.length) return null;
  return r.filePaths[0];
});

ipcMain.handle('storage:open', async () => {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    const err = await shell.openPath(dataDir);
    return err || '';
  } catch (e) { return String(e); }
});

ipcMain.handle('storage:switch', async (e, target) => {
  try {
    if (typeof target !== 'string' || !target.trim()) return { ok: false, error: '路径无效' };
    const newDir = path.resolve(target);
    const oldDir = path.resolve(dataDir);
    if (newDir.toLowerCase() === oldDir.toLowerCase()) return { ok: true, same: true, data_dir: newDir };
    if (newDir.toLowerCase().startsWith(oldDir.toLowerCase() + path.sep.toLowerCase())) {
      return { ok: false, error: '不能选当前数据目录里面的子文件夹' };
    }
    if (oldDir.toLowerCase().startsWith(newDir.toLowerCase() + path.sep.toLowerCase())) {
      return { ok: false, error: '不能选当前数据目录的上级文件夹' };
    }
    fs.mkdirSync(newDir, { recursive: true });
    // 复制迁移整个数据目录（不删除旧位置的数据，相当于多留一份备份）
    let oldEntries = [];
    try { oldEntries = fs.readdirSync(oldDir); } catch (err) { oldEntries = []; }
    for (const name of oldEntries) {
      if (name.endsWith('.tmp') || name.startsWith('search_index.sqlite')) continue;   // 搜索索引是可重建缓存
      copyMissing(path.join(oldDir, name), path.join(newDir, name));
    }
    fs.mkdirSync(USER_DIR, { recursive: true });
    fs.writeFileSync(STORAGE_CFG, JSON.stringify({ data_dir: newDir }, null, 2), 'utf-8');
    logLine(`[${new Date().toISOString()}] storage switched: ${oldDir} -> ${newDir}\n`);
    // 稍后重启后台服务并重新载入页面
    setTimeout(async () => {
      restarting = true;
      try {
        killServer();
        await sleep(500);
        dataDir = newDir;
        const p = await startServer();
        restarting = false;
        if (p && win && !win.isDestroyed()) win.loadURL(`http://127.0.0.1:${p}/#/settings/storage`);
      } catch (err) {
        restarting = false;
        logLine('[err] storage restart failed: ' + err + '\n');
      }
    }, 300);
    return { ok: true, data_dir: newDir };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    serverPort = await startServer();
    if (serverPort) createWindow(serverPort);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0 && serverPort) createWindow(serverPort);
    });
  });

  app.on('before-quit', () => { quitting = true; killServer(); });
  app.on('window-all-closed', () => { app.quit(); });
  process.on('exit', () => { try { killServer(); } catch (e) { /* ignore */ } });
}

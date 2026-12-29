'use strict';
/* 小说精读器 · 前端（原生 JS，无依赖） */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const escAttr = esc;

// ---------------- 图标（24x24 线性图标） ----------------
const ICONS = {
  book: '<path d="M12 6.6C10.4 5 8.2 4.2 4.3 4.5v13c3.9-.3 6.1.5 7.7 2.1 1.6-1.6 3.8-2.4 7.7-2.1v-13c-3.9-.3-6.1.5-7.7 2.1z"/><path d="M12 6.6v13"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/>',
  upload: '<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5"/><path d="M4.5 15.5v3a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-3"/>',
  folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  pen: '<path d="M4 20l1-4.2L15.8 5a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.2 19 4 20z"/><path d="M13.8 7l3.2 3.2"/>',
  sparkles: '<path d="M11 3.5l1.9 4.9 4.9 1.9-4.9 1.9L11 17.1l-1.9-4.9-4.9-1.9 4.9-1.9z"/><path d="M18.6 14.6l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8z"/>',
  volume: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12"/>',
  chevL: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  chevR: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
  list: '<path d="M8.5 6.5h11M8.5 12h11M8.5 17.5h11"/><circle cx="4.5" cy="6.5" r=".9" fill="currentColor"/><circle cx="4.5" cy="12" r=".9" fill="currentColor"/><circle cx="4.5" cy="17.5" r=".9" fill="currentColor"/>',
  play: '<path d="M7 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2.2" fill="currentColor" stroke="none"/>',
  expand: '<path d="M4.5 9.5v-5h5M19.5 9.5v-5h-5M4.5 14.5v5h5M19.5 14.5v5h-5"/>',
  bookmark: '<path d="M6.6 4.5h10.8a1 1 0 0 1 1 1V20l-6.4-4-6.4 4V5.5a1 1 0 0 1 1-1z"/>',
  home: '<path d="M4 11.2L12 4.5l8 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-4.2v-5.3H9.7v5.3H5.5A1.5 1.5 0 0 1 4 19z"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.3 3.8 5.2 3.8 8.5s-1.3 6.2-3.8 8.5c-2.5-2.3-3.8-5.2-3.8-8.5S9.5 5.8 12 3.5z"/>',
  paste: '<rect x="5.5" y="4.5" width="13" height="16" rx="2.4"/><path d="M9 4.5V3.8A1.3 1.3 0 0 1 10.3 2.5h3.4A1.3 1.3 0 0 1 15 3.8v.7"/><path d="M9 10.5h6M9 14h6M9 17.3h3.6"/>',
  chart: '<path d="M4.5 19.5h15"/><path d="M7.2 16v-4.6M12 16V7.2M16.8 16V9.6"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.6V12l3 1.9"/>',
  flame: '<path d="M12 3.4c.5 3 4.7 4.9 4.7 9.3a4.7 4.7 0 0 1-9.4 0c0-1.9.9-3.2 2-4.3.2 1.1.8 1.8 1.5 2.2 0-2.7.4-5.1 1.2-7.2z"/><path d="M12 20.6a7.2 7.2 0 0 0 6.1-3.2"/>',
  key: '<circle cx="8" cy="15.5" r="3.6"/><path d="M10.6 13L19 4.6M15.6 8l2.5 2.5M13.4 10.2l2 2"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11.2v5.3"/><circle cx="12" cy="7.8" r=".95" fill="currentColor" stroke="none"/>',
  external: '<path d="M14 4.5h5.5V10"/><path d="M19.5 4.5L11 13"/><path d="M18 14v4a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18V7a1.5 1.5 0 0 1 1.5-1.5h4"/>',
  bolt: '<path d="M13 3L5.5 13.2h5.4L10 21l7.5-10.2h-5.4z"/>',
  layers: '<path d="M12 3.8l8.5 4.5-8.5 4.5L3.5 8.3z"/><path d="M4.5 12.2L12 16.2l7.5-4M4.5 16L12 20l7.5-4"/>',
};

// AI 服务商预设（接口地址 / 默认模型 / 获取密钥链接）
const PROVIDERS = [
  { key: 'deepseek', name: '深度求索 DeepSeek', desc: '性价比高，推荐', base: 'https://api.deepseek.com/v1', model: 'deepseek-chat', keyUrl: 'https://platform.deepseek.com/api_keys', color: '#4d6bfe', logo: '深' },
  { key: 'siliconflow', name: '硅基流动 SiliconFlow', desc: '国内模型聚合平台', base: 'https://api.siliconflow.cn/v1', model: 'deepseek-ai/DeepSeek-V3', keyUrl: 'https://cloud.siliconflow.cn/account/ak', color: '#7c3aed', logo: '硅' },
  { key: 'qwen', name: '阿里云百炼 · 通义千问', desc: 'qwen-plus 等', base: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', keyUrl: 'https://bailian.console.aliyun.com/?apiKey=1', color: '#615ced', logo: '通' },
  { key: 'moonshot', name: '月之暗面 Kimi', desc: 'moonshot 模型', base: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k', keyUrl: 'https://platform.moonshot.cn/console/api-keys', color: '#16a34a', logo: 'K' },
  { key: 'openai', name: 'OpenAI', desc: 'GPT 系列模型', base: 'https://api.openai.com/v1', model: 'gpt-4o-mini', keyUrl: 'https://platform.openai.com/api-keys', color: '#10a37f', logo: 'O' },
  { key: 'openrouter', name: 'OpenRouter', desc: '海外模型聚合', base: 'https://openrouter.ai/api/v1', model: '', keyUrl: 'https://openrouter.ai/keys', color: '#64748b', logo: 'R' },
  { key: 'ollama', name: 'Ollama 本地模型', desc: '无需密钥，本机运行', base: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b', keyUrl: 'https://ollama.com/download', color: '#0f172a', logo: 'L' },
  { key: 'custom', name: '自定义', desc: '任意 OpenAI 兼容接口', base: '', model: '', keyUrl: '', color: '#94a3b8', logo: '+' },
];
const SETTING_TABS = [
  { key: 'ai', name: '模型服务', icon: 'layers' },
  { key: 'exam', name: '考纲', icon: 'book' },
  { key: 'reading', name: '阅读偏好', icon: 'bookmark' },
  { key: 'appearance', name: '外观', icon: 'sun' },
  { key: 'storage', name: '存储', icon: 'folder' },
  { key: 'about', name: '关于', icon: 'info' },
];

function formatBytes(n) {
  n = Number(n) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(1) + ' MB';
}

function timeAgo(ts) {
  if (!ts) return '';
  const diff = Date.now() / 1000 - ts;
  if (diff < 60) return '刚刚';
  if (diff < 3600) return Math.floor(diff / 60) + ' 分钟前';
  if (diff < 86400) return Math.floor(diff / 3600) + ' 小时前';
  const d = new Date(ts * 1000);
  return `${d.getMonth() + 1}-${String(d.getDate()).padStart(2, '0')}`;
}
function ic(name, size) {
  const s = size ? ` width="${size}" height="${size}"` : '';
  return `<svg viewBox="0 0 24 24"${s} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

const FAM_NAME = { new: '陌生', fuzzy: '模糊', known: '掌握' };
const DEFAULT_PREFS = { theme: 'light', fontSize: 20, lineHeight: 1.95, fontFamily: 'serif', pageWidth: 'normal', mode: 'bi', showGloss: true, markBeyond: true, tocOpen: true };

function loadPrefs() {
  try {
    let stored = null;
    if (window.novelDesktop && window.novelDesktop.prefs) {
      stored = window.novelDesktop.prefs.load();
    } else {
      stored = JSON.parse(localStorage.getItem('nr_prefs') || '{}');
    }
    return Object.assign({}, DEFAULT_PREFS, (stored && typeof stored === 'object') ? stored : {});
  } catch (e) { return Object.assign({}, DEFAULT_PREFS); }
}

const S = {
  state: null,
  view: '',
  prefs: loadPrefs(),
  dict: {},              // "exam|word" -> 词典信息
  vocabWords: [],
  vocabMap: {},
  trackingBookId: null,
  pollTimer: null,
  selText: '',
  selCtx: null,
  selNote: null,
  notes: null,
  notesTab: 'excerpts',
  notesQuery: '',
  notesBookFilter: '',
  noteDraft: null,
  homeTab: 'overview',
  stats: null,
  statsRange: 'all',
  statsExpand: false,
  onlineSource: 'all',
  onlineQuery: '',
  onlineResults: null,
  readBookId: null,
  readLastTick: 0,
  readTimer: null,
  tts: { playing: false, token: 0 },
  isFullscreen: false,
  updateInfo: null,
};
const R = {              // 阅读器状态
  bookId: null, idx: -1, meta: null, chapter: null, popup: null,
  zhState: new Map(), renderToken: 0, lastOpenedBook: null,
  onlineJob: null, onlinePollTimer: null, prefetch: null, tocQuery: '',
};
const V = { filter: 'all', query: '', review: null };   // 生词本状态

// ---------------- 基础工具 ----------------
async function api(path, body) {
  const opt = body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {};
  const res = await fetch(path, opt);
  let data = null;
  try { data = await res.json(); } catch (e) { /* ignore */ }
  if (!res.ok) throw new Error((data && data.error) || `请求失败（${res.status}）`);
  return data;
}

function toast(msg, type = '') {
  const root = $('#toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast ' + (type || '');
  el.textContent = msg;
  root.appendChild(el);
  while (root.children.length > 3) root.firstChild.remove();
  setTimeout(() => {
    el.style.transition = 'opacity .3s, transform .3s';
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 320);
  }, type === 'error' ? 5600 : 2800);
}

function showLoading(text) { $('#loading-text').textContent = text || '正在处理…'; $('#loading').hidden = false; }
function hideLoading() { $('#loading').hidden = true; }

function examName(key) {
  const list = (S.state && S.state.exams) || [];
  const e = list.find((x) => x.key === key);
  return e ? e.name : (key || '');
}

function formatChars(n) {
  n = n || 0;
  return n >= 10000 ? (n / 10000).toFixed(1) + '万' : String(n);
}

function hashHue(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 100000;
  const hues = [232, 258, 200, 160, 288, 22, 340, 190, 212, 42];
  return hues[h % hues.length];
}

function applyReaderVars() {
  const p = S.prefs;
  document.documentElement.style.setProperty('--reader-font', (p.fontSize || 20) + 'px');
  document.documentElement.style.setProperty('--reader-lh', String(p.lineHeight || 1.95));
  document.documentElement.style.setProperty('--reader-font-family', p.fontFamily === 'sans' ? 'var(--sans)' : 'var(--serif)');
  const widths = { narrow: '620px', normal: '780px', wide: '960px' };
  document.documentElement.style.setProperty('--chapter-max', widths[p.pageWidth] || widths.normal);
}
function savePrefs() {
  try { localStorage.setItem('nr_prefs', JSON.stringify(S.prefs)); } catch (e) { /* ignore */ }
  try {
    if (window.novelDesktop && window.novelDesktop.prefs) window.novelDesktop.prefs.save(S.prefs);
  } catch (e) { /* ignore */ }
  applyReaderVars();
}
const THEME_MQ = (window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null);
function isDarkTheme() {
  const t = S.prefs.theme || 'light';
  return t === 'dark' || (t === 'system' && !!(THEME_MQ && THEME_MQ.matches));
}
function initTheme() {
  const dark = isDarkTheme();
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  if (window.novelDesktop && window.novelDesktop.setTheme) window.novelDesktop.setTheme(dark ? 'dark' : 'light');
}
if (THEME_MQ && THEME_MQ.addEventListener) {
  THEME_MQ.addEventListener('change', () => { if (S.prefs.theme === 'system') initTheme(); });
}

function setTitlebar(text) {
  const el = $('#tb-title');
  if (el) el.textContent = text;
}

function updateNav() {
  // 阅读器属于「书库」这一支：左上角保持高亮书库，而不是首页
  const active = S.view === 'vocab' ? 'vocab' : S.view === 'notes' ? 'notes' : S.view === 'settings' ? 'settings' : S.view === 'home' ? 'home' : 'library';
  $$('#rail [data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === active));
}

// ---------------- 阅读计时（首页「阅读时长」） ----------------
function flushReading(useBeacon, force) {
  if (!S.readBookId) return;
  const nowMs = Date.now();
  const sec = Math.round((nowMs - S.readLastTick) / 1000);
  S.readLastTick = nowMs;
  if (sec < 3) return;
  if (!force && document.visibilityState !== 'visible') return;
  const payload = JSON.stringify({ seconds: Math.min(sec, 900), book_id: S.readBookId });
  try {
    if (useBeacon && navigator.sendBeacon) navigator.sendBeacon('/api/stats/reading', new Blob([payload], { type: 'application/json' }));
    else fetch('/api/stats/reading', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true }).catch(() => {});
  } catch (e) { /* ignore */ }
}
function startReadingClock(bookId) {
  stopReadingClock(false);
  S.readBookId = bookId;
  S.readLastTick = Date.now();
  if (!S.readTimer) S.readTimer = setInterval(() => flushReading(false, false), 20000);
}
function stopReadingClock(useBeacon) {
  if (S.readTimer) { clearInterval(S.readTimer); S.readTimer = null; }
  if (S.readBookId) {
    flushReading(useBeacon, true);
    S.readBookId = null;
    S.readLastTick = 0;
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushReading(false, true);
  else if (S.readBookId) S.readLastTick = Date.now();
});
window.addEventListener('pagehide', () => { if (S.readBookId) flushReading(true, true); });
function updateBadges() {
  const el = $('#vocab-badge');
  if (el) { el.textContent = (S.vocabWords || []).length; el.hidden = !(S.vocabWords || []).length; }
}

async function refreshState() {
  // 两个接口并行请求（原来串行：先等 /api/state 再发 /api/vocab）
  const stP = api('/api/state');
  let v = null;
  try { v = await api('/api/vocab'); } catch (e) { /* ignore */ }
  const st = await stP;
  S.state = st;
  if (v) {
    S.vocabWords = v.words || [];
    S.vocabMap = {};
    S.vocabWords.forEach((w) => { S.vocabMap[w.word] = w; });
  }
  updateBadges();
}

function speak(text) {
  try {
    if (!('speechSynthesis' in window)) { toast('当前浏览器不支持朗读', 'error'); return; }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = 0.92;
    window.speechSynthesis.speak(u);
  } catch (e) { /* ignore */ }
}

// ---------------- 书库 ----------------
async function showLibrary() {
  S.view = 'library';
  updateNav();
  setTitlebar('书库');
  closeReview();
  try { await refreshState(); } catch (e) { /* ignore */ }
  renderLibrary();
}

function renderLibrary() {
  const st = S.state;
  if (!st) { $('#app').innerHTML = '<main class="page"><div class="page-inner"><div class="empty">加载失败，请刷新页面重试。</div></div></main>'; return; }
  const hasSvc = ((st.config && st.config.services) || []).length > 0;
  $('#app').innerHTML = `
  <main class="page" id="library-page"><div class="page-inner">
    ${hasSvc ? '' : `<div class="banner"><span>还没有配置模型服务，翻译功能需要先在「设置 → 模型服务」里添加一个（阅读原文和查词不受影响）。</span><a class="btn small primary" href="#/settings/ai">去设置</a></div>`}
    <div class="lib-head">
      <div>
        <h1>书库</h1>
        <div class="lib-sub">导入中文小说，按考纲难度翻成英文，边读故事边学英语</div>
      </div>
      <div class="lib-head-right">
        <div class="lib-stats" id="lib-stats"></div>
        <button class="btn primary" id="btn-add-book" data-act="add-book">${ic('plus')} 添加书籍</button>
      </div>
    </div>
    <div class="search-bar">
      <span class="sb-ic">${ic('search')}</span>
      <input id="lib-search" type="text" placeholder="搜索书库：书名、章节标题、中文原文、英文译文…（空格分隔多个词表示同时出现）" autocomplete="off" spellcheck="false">
      <button class="icon-btn" id="lib-search-clear" hidden title="清空搜索">${ic('x')}</button>
    </div>
    <div class="shelf-head" id="shelf-head">
      <h2>我的书架</h2><span class="muted" id="books-count"></span>
      <span class="shelf-tip">${ic('upload')} 也可以把 .txt / .md / .epub 文件直接拖到本页导入</span>
    </div>
    <div class="book-grid" id="book-grid"></div>
    <div id="search-area" hidden></div>
    <input type="file" id="file-input" multiple accept=".txt,.md,.markdown,.epub" hidden>
    <input type="file" id="folder-input" webkitdirectory hidden>
  </div></main>`;
  renderBooksGrid();
  const fi = $('#file-input');
  const di = $('#folder-input');
  fi.onchange = () => { if (fi.files.length) importFiles(fi.files); fi.value = ''; };
  di.onchange = () => { if (di.files.length) importFiles(di.files); di.value = ''; };
  const ls = $('#lib-search');
  let searchTimer = null;
  ls.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => runLibrarySearch(ls.value), 260); });
  ls.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { clearTimeout(searchTimer); runLibrarySearch(ls.value); }
    else if (e.key === 'Escape') { ls.value = ''; runLibrarySearch(''); }
  });
  $('#lib-search-clear').onclick = () => { ls.value = ''; ls.focus(); runLibrarySearch(''); };
  // 整个书库页面都可以接收拖进来的文件
  const lp = $('#library-page');
  let dragDepth = 0;
  lp.addEventListener('dragenter', (e) => { if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) { e.preventDefault(); dragDepth++; lp.classList.add('drop-active'); } });
  lp.addEventListener('dragover', (e) => { if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) { e.preventDefault(); } });
  lp.addEventListener('dragleave', (e) => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) lp.classList.remove('drop-active'); });
  lp.addEventListener('drop', (e) => { e.preventDefault(); dragDepth = 0; lp.classList.remove('drop-active'); if (e.dataTransfer && e.dataTransfer.files.length) importFiles(e.dataTransfer.files); });
}

const ADD_METHODS = [
  { key: 'files', icon: 'folder', title: '选择文件', desc: '.txt / .md / .epub，可多选；多个 .md 章节文件可以一次全选，合并成一本书' },
  { key: 'folder', icon: 'layers', title: '选择章节文件夹', desc: '整个文件夹里的 .md / .txt 按章号排序，合并成一本书' },
  { key: 'paste', icon: 'paste', title: '粘贴文本', desc: '直接粘贴一章或多章正文，含「第X章 …」标题会自动分章' },
  { key: 'url', icon: 'globe', title: '网页链接', desc: '贴入文章页 / 小说章节页的网址，提取网页正文作为一章' },
];

function openAddMenu() {
  $('#modal-root').innerHTML = `
  <div class="modal-mask" id="modal-mask">
    <div class="modal">
      <div class="modal-head"><h3>添加书籍</h3><button class="icon-btn" id="am-close" title="关闭">${ic('x')}</button></div>
      <div class="modal-body">
        <div class="add-menu">
          ${ADD_METHODS.map((m) => `<button class="add-option" data-add="${m.key}">
            <span class="ao-icon">${ic(m.icon)}</span>
            <span class="ao-text"><b>${m.title}</b><i>${m.desc}</i></span>
            <span class="ao-arrow">${ic('chevR')}</span>
          </button>`).join('')}
        </div>
        <p class="hint" style="margin:2px 2px 0">提示：文件也可以直接拖到书库页面里导入。</p>
      </div>
    </div>
  </div>`;
  const close = () => { $('#modal-root').innerHTML = ''; };
  $('#am-close').onclick = close;
  $('#modal-mask').addEventListener('mousedown', (e) => { if (e.target.id === 'modal-mask') close(); });
}

function renderBooksGrid() {
  const grid = $('#book-grid');
  if (!grid) return;
  const books = (S.state && S.state.books) || [];
  const cnt = $('#books-count');
  if (cnt) cnt.textContent = `${books.length} 本`;
  const stats = $('#lib-stats');
  if (stats) {
    stats.innerHTML = `<span class="stat-chip">藏书 <b>${books.length}</b> 本</span>`;
  }
  if (!books.length) {
    grid.innerHTML = `<div class="empty empty-shelf">书架还是空的<br><span class="muted">点右上角「＋ 添加书籍」导入本地文件 / 粘贴文本 / 网页链接；也可以到首页搜索公版书库</span><br><button class="btn primary" data-act="add-book" style="margin-top:14px">${ic('plus')} 添加第一本书</button></div>`;
    return;
  }
  const activeJob = S.state.active_job;
  grid.innerHTML = books.map((b) => {
    const readDone = b.last_read_at ? Math.min(b.chapter_count || 0, (b.last_chapter || 0) + 1) : 0;
    const pct = b.chapter_count ? Math.round((readDone / b.chapter_count) * 100) : 0;
    const job = activeJob && activeJob.book_id === b.id && activeJob.status === 'running' ? activeJob : null;
    const statusText = job
      ? `翻译中 ${job.done_batches}/${job.total_batches || '…'} 批`
      : `已读 ${readDone}/${b.chapter_count} 章`;
    return `<article class="book-card" data-id="${b.id}" title="点击继续阅读">
      ${bookCoverHtml(b)}
      <div class="book-info">
        <h3 class="book-title" title="${escAttr(b.title)}">${esc(b.title)}</h3>
        <div class="book-meta"><span>${b.chapter_count} 章</span><span>·</span><span>${formatChars(b.total_chars)}字</span><span>·</span>${b.lang === 'en' ? '<span class="tag orig">英文原版</span>' : ''}<span class="tag">${esc(examName(b.exam))}</span></div>
        <div class="progress-line"><div class="bar"><i style="width:${pct}%"></i></div><span>${statusText}</span></div>
        <div class="book-actions">
          <button class="btn small" data-act="append" title="连载中的书：把新写的章节粘贴/导入进来，追加到这本书末尾">追加章节</button>
          <button class="btn small" data-act="manage">翻译设置</button>
          <button class="btn small" data-act="info">书籍设置</button>
          <button class="btn ghost small danger" data-act="delete">删除</button>
        </div>
      </div>
    </article>`;
  }).join('');
}

function bookCoverHtml(b, extraStyle = '') {
  if (b.has_cover) {
    return `<div class="book-cover has-img" style="${extraStyle}" ><img class="bc-img" src="/api/book/${b.id}/cover?v=${b.cover_updated_at || 0}" alt=""></div>`;
  }
  return `<div class="book-cover" style="--h:${hashHue(b.id + b.title)};${extraStyle}"><span class="bc-char">${esc((b.title || '书').trim().slice(0, 1))}</span></div>`;
}

function abToB64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(bin);
}

async function importFiles(fileList) {
  const all = Array.from(fileList);
  const files = all.filter((f) => /\.(txt|md|markdown|epub)$/i.test(f.name));
  if (!files.length) { toast('请选择 .txt / .md / .epub 文件', 'error'); return; }
  showLoading(`正在导入并解析章节（${files.length} 个文件）…`);
  try {
    const payload = [];
    for (const f of files) {
      const buf = await f.arrayBuffer();
      payload.push({ name: f.name, path: f.webkitRelativePath || '', data_b64: abToB64(buf) });
    }
    const res = await api('/api/import', { files: payload });
    hideLoading();
    toast(`已导入《${res.book.title}》，共 ${res.book.chapter_count} 章`, 'success');
    location.hash = `#/book/${res.book.id}/0`;
  } catch (e) {
    hideLoading();
    toast(e.message || '导入失败', 'error');
  }
}

function openAppendModal(bookId) {
  const b = ((S.state && S.state.books) || []).find((x) => x.id === bookId);
  if (!b) return;
  $('#modal-root').innerHTML = `
  <div class="modal-mask" id="modal-mask">
    <div class="modal modal-wide">
      <div class="modal-head"><h3>追加章节 · 《${esc(b.title)}》</h3><button class="icon-btn" id="a-close" title="关闭">${ic('x')}</button></div>
      <div class="modal-body">
        <p class="hint" style="margin-top:0">当前共 <b>${b.chapter_count}</b> 章。追连载时，把新写的章节粘贴到下面，或选择文件（.txt / .md / .epub，可多选）：会自动按「第X章」分章、<b>跳过书里已有的章节</b>，只把新章节追加到末尾；已经翻好的章节和阅读进度都不受影响。</p>
        <label class="field"><span>粘贴新章节 <span class="sub" id="a-count">0 字</span></span>
          <textarea id="a-text" class="paste-area" style="min-height:170px" placeholder="把最新章节的正文粘贴到这里（可以一次贴好几章，含「第X章 …」标题会自动分章）"></textarea>
        </label>
        <div class="row">
          <button class="btn" id="a-pick">${ic('folder')} 或者选择文件（.txt / .md / .epub）</button>
          <span class="hint" id="a-files" style="margin:0"></span>
          <input type="file" id="a-file-input" multiple accept=".txt,.md,.markdown,.epub" hidden>
        </div>
        <div class="row"><span id="a-status" class="status-text"></span></div>
      </div>
      <div class="modal-foot">
        <button class="btn ghost" id="a-cancel">取消</button>
        <button class="btn primary" id="a-submit">${ic('plus')} 追加到书里</button>
      </div>
    </div>
  </div>`;
  const close = () => { $('#modal-root').innerHTML = ''; };
  $('#a-close').onclick = close;
  $('#a-cancel').onclick = close;
  $('#modal-mask').addEventListener('mousedown', (e) => { if (e.target.id === 'modal-mask') close(); });
  const ta = $('#a-text');
  ta.addEventListener('input', () => { $('#a-count').textContent = `${ta.value.replace(/\s/g, '').length} 字`; });
  let pickedFiles = [];
  const fi = $('#a-file-input');
  $('#a-pick').onclick = () => fi.click();
  fi.onchange = () => {
    pickedFiles = Array.from(fi.files || []);
    $('#a-files').textContent = pickedFiles.length ? `已选 ${pickedFiles.length} 个文件：${pickedFiles.map((f) => f.name).join('、').slice(0, 56)}` : '';
    fi.value = '';
  };
  $('#a-submit').onclick = async () => {
    const status = $('#a-status');
    const text = ta.value.trim();
    if (!text && !pickedFiles.length) { status.textContent = '请粘贴新章节内容，或选择文件'; status.className = 'status-text err'; return; }
    $('#a-submit').disabled = true;
    status.textContent = '正在解析并追加…';
    status.className = 'status-text';
    try {
      const payload = {};
      if (text) payload.text = text;
      if (pickedFiles.length) {
        const files = [];
        for (const f of pickedFiles) files.push({ name: f.name, path: f.webkitRelativePath || '', data_b64: abToB64(await f.arrayBuffer()) });
        payload.files = files;
      }
      const res = await api(`/api/book/${bookId}/append`, payload);
      close();
      // 追更会改变目录：清掉阅读器里缓存的整书数据（若正开着这本书则直接刷新）
      if (R.bookId === bookId) {
        if (S.view === 'reader') {
          try { R.meta = await api(`/api/book/${bookId}`); renderToc(); } catch (e) { R.meta = null; }
        } else {
          R.meta = null;
        }
      }
      await refreshState();
      if (S.view === 'library') renderBooksGrid(); else if (S.view === 'home') renderHome();
      if (res.added > 0) {
        toast(`已追加 ${res.added} 章${res.skipped ? `（跳过 ${res.skipped} 章书里已有）` : ''}，现在共 ${res.book.chapter_count} 章`, 'success');
      } else {
        toast(`没有新章节：这 ${res.skipped} 章都是书里已有的内容`, '');
      }
    } catch (e) {
      status.textContent = '✗ ' + e.message;
      status.className = 'status-text err';
      $('#a-submit').disabled = false;
    }
  };
  ta.focus();
}

function openReimportModal(bookId) {
  const b = ((S.state && S.state.books) || []).find((x) => x.id === bookId);
  if (!b) return;
  $('#modal-root').innerHTML = `
  <div class="modal-mask" id="modal-mask">
    <div class="modal modal-wide">
      <div class="modal-head"><h3>重新导入正文 · 《${esc(b.title)}》</h3><button class="icon-btn" id="ri-close" title="关闭">${ic('x')}</button></div>
      <div class="modal-body">
        <p class="hint" style="margin-top:0">当前共 <b>${b.chapter_count}</b> 章（已译 <b>${b.translated_count}</b> 章）。选择这本书的<b>完整原文件</b>（或粘贴完整正文），会按「第X章」重新分章并整本替换章节：内容一致的章节会保留译文，读书笔记 / 阅读进度 / 生词本会按章节自动对应，书名 / 封面 / 考纲 / 术语表等设置不变。</p>
        <label class="field"><span>粘贴完整正文 <span class="sub" id="ri-count">0 字</span></span>
          <textarea id="ri-text" class="paste-area" style="min-height:170px" placeholder="把整本书的正文粘贴到这里（含「第X章 …」标题会自动分章）"></textarea>
        </label>
        <div class="row">
          <button class="btn" id="ri-pick">${ic('folder')} 或者选择文件（.txt / .md / .epub）</button>
          <span class="hint" id="ri-files" style="margin:0"></span>
          <input type="file" id="ri-file-input" multiple accept=".txt,.md,.markdown,.epub" hidden>
        </div>
        <div class="row"><span id="ri-status" class="status-text"></span></div>
      </div>
      <div class="modal-foot">
        <button class="btn ghost" id="ri-cancel">取消</button>
        <button class="btn primary" id="ri-submit">${ic('upload')} 解析并替换正文</button>
      </div>
    </div>
  </div>`;
  const close = () => { $('#modal-root').innerHTML = ''; };
  $('#ri-close').onclick = close;
  $('#ri-cancel').onclick = close;
  $('#modal-mask').addEventListener('mousedown', (e) => { if (e.target.id === 'modal-mask') close(); });
  const ta = $('#ri-text');
  ta.addEventListener('input', () => { $('#ri-count').textContent = `${ta.value.replace(/\s/g, '').length} 字`; });
  let pickedFiles = [];
  const fi = $('#ri-file-input');
  $('#ri-pick').onclick = () => fi.click();
  fi.onchange = () => {
    pickedFiles = Array.from(fi.files || []);
    $('#ri-files').textContent = pickedFiles.length ? `已选 ${pickedFiles.length} 个文件：${pickedFiles.map((f) => f.name).join('、').slice(0, 56)}` : '';
    fi.value = '';
  };
  $('#ri-submit').onclick = async () => {
    const status = $('#ri-status');
    const text = ta.value.trim();
    if (!text && !pickedFiles.length) { status.textContent = '请粘贴完整正文，或选择文件'; status.className = 'status-text err'; return; }
    if (!confirm(`将用新解析出的章节整本替换《${b.title}》现有的 ${b.chapter_count} 章正文。\n\n正文一致的章节会保留译文，笔记 / 进度 / 生词本会按章节自动对应；但章节列表会按新内容重建。确定继续吗？`)) return;
    $('#ri-submit').disabled = true;
    status.textContent = '正在解析并重新导入…';
    status.className = 'status-text';
    try {
      const payload = {};
      if (text) payload.text = text;
      if (pickedFiles.length) {
        const files = [];
        for (const f of pickedFiles) files.push({ name: f.name, path: f.webkitRelativePath || '', data_b64: abToB64(await f.arrayBuffer()) });
        payload.files = files;
      }
      const res = await api(`/api/book/${bookId}/reimport`, payload);
      close();
      await refreshState();
      if (R.bookId === bookId && S.view === 'reader') {
        R.meta = null;
        R.chapter = null;
        await showReader(bookId, res.last_chapter || 0);
      } else {
        R.meta = null;
        if (S.view === 'library') renderBooksGrid(); else if (S.view === 'home') renderHome();
      }
      toast(`已重新导入 ${res.chapter_count} 章${res.kept_translated ? `（保留 ${res.kept_translated} 章译文）` : ''}${res.notes_moved ? `，${res.notes_moved} 条笔记已对应到新章节` : ''}`, 'success');
    } catch (e) {
      status.textContent = '✗ ' + e.message;
      status.className = 'status-text err';
      $('#ri-submit').disabled = false;
    }
  };
  ta.focus();
}

function openManageModal(bookId) {
  const b = ((S.state && S.state.books) || []).find((x) => x.id === bookId);
  if (!b) return;
  const orig = b.lang === 'en';
  const exams = (S.state && S.state.exams) || [];
  const activeSvc = (S.state.config && S.state.config.active) || null;
  const remaining = b.chapter_count - b.translated_count;
  $('#modal-root').innerHTML = `
  <div class="modal-mask" id="modal-mask">
    <div class="modal">
      <div class="modal-head"><h3>${orig ? '书籍设置' : '翻译设置'}</h3><button class="icon-btn" id="m-close" title="关闭">${ic('x')}</button></div>
      <div class="modal-body">
        <label class="field"><span>书名</span><input id="m-title" type="text" value="${escAttr(b.title)}"></label>
        <label class="field"><span>目标考纲 <span class="sub">${orig ? '按这个考纲标注超纲词和目标词' : 'AI 会尽量只用这个考纲内的词'}</span></span>
          <select id="m-exam">${exams.map((e) => `<option value="${e.key}" ${e.key === b.exam ? 'selected' : ''}>${esc(e.name)} · ${esc(e.desc)}</option>`).join('')}</select>
        </label>
        ${orig ? '' : `<label class="field"><span>翻译用的模型服务 <span class="sub">默认用标了「默认」的那个；可以给这本书单独指定</span></span>
          <select id="m-service">
            <option value="">跟随默认${activeSvc ? `（${esc(activeSvc.name)} · ${esc(activeSvc.model)}）` : '（还没有配置模型服务）'}</option>
            ${((S.state.config && S.state.config.services) || []).map((sv) => `<option value="${sv.id}" ${b.service_id === sv.id ? 'selected' : ''}>${esc(sv.name)} · ${esc(sv.model)}${sv.id === S.state.config.active_service ? '（默认）' : ''}</option>`).join('')}
          </select>
        </label>
        <label class="field"><span>超纲词处理 <span class="sub">不选则跟随「设置 → 考纲」里的全局设置</span></span>
          <select id="m-beyond">
            <option value="" ${!b.beyond_policy ? 'selected' : ''}>跟随全局（${(((S.state.config || {}).beyond_policy === 'disallow') ? '不允许' : '允许')}超纲词）</option>
            <option value="allow" ${b.beyond_policy === 'allow' ? 'selected' : ''}>允许超纲词（只标注，不重写）</option>
            <option value="disallow" ${b.beyond_policy === 'disallow' ? 'selected' : ''}>不允许超纲词（翻译后让 AI 清理）</option>
          </select>
          <span class="sub" style="margin-top:4px;color:var(--amber)">不允许超纲词会额外消耗 AI 调用费用，替换后的英文可能变得重复、平铺，或损失一点原文语气。</span>
        </label>
        <label class="field"><span>术语表（可选） <span class="sub">每行一个：中文=English</span></span>
          <textarea id="m-glossary" placeholder="例如：&#10;林峰=Lin Feng&#10;洪荒=the Primordial World&#10;系统=the System&#10;翻译时会带给你 AI，让全书人名、术语译法一致。">${esc(b.glossary || '')}</textarea>
        </label>`}
        <p class="hint">${orig ? '这是英文原版书，不需要翻译：直接点词看释义、拖选句子看 AI 解析。换考纲只改变超纲词 / 目标词的标注。' : `修改考纲只影响之后新翻译的章节，已经翻好的章节保持原样。当前已译 ${b.translated_count} / ${b.chapter_count} 章${b.partial_count ? `，其中 ${b.partial_count} 章有失败段落` : ''}。`}</p>
      </div>
      <div class="modal-foot">
        <button class="btn ghost" id="m-cancel">取消</button>
        <button class="btn${orig ? ' primary' : ''}" id="m-save">${orig ? '保存' : '只保存'}</button>
        ${orig ? '' : `<button class="btn primary" id="m-save-translate">保存并翻译未完成章节${remaining > 0 ? `（${remaining} 章）` : ''}</button>`}
      </div>
    </div>
  </div>`;
  const close = () => { $('#modal-root').innerHTML = ''; };
  $('#modal-mask').addEventListener('mousedown', (e) => { if (e.target.id === 'modal-mask') close(); });
  $('#m-close').onclick = close;
  $('#m-cancel').onclick = close;
  const save = async () => {
    const payload = { title: $('#m-title').value.trim(), exam: $('#m-exam').value };
    if (!orig) {
      payload.glossary = $('#m-glossary').value;
      payload.service_id = ($('#m-service') || {}).value || '';
      payload.beyond_policy = ($('#m-beyond') || {}).value || '';
    }
    try {
      await api(`/api/book/${bookId}/update`, payload);
      return true;
    } catch (e) { toast(e.message, 'error'); return false; }
  };
  $('#m-save').onclick = async () => {
    if (!(await save())) return;
    close();
    await refreshState();
    if (S.view === 'library') renderBooksGrid(); else if (S.view === 'home') renderHome();
    toast('已保存', 'success');
  };
  const stBtn = $('#m-save-translate');
  if (stBtn) {
    stBtn.onclick = async () => {
      if (!(await save())) return;
      close();
      await refreshState();
      if (S.view === 'library') renderBooksGrid();
      await startTranslate(bookId, { mode: 'remaining' });
    };
  }
}

let bookSearchTimer = null;

// ----- 书签 -----
function bookmarkHerePos() {
  let para = 0;
  const sc = $('#reader-scroll');
  const paras = $$('#chapter .para');
  if (sc && paras.length) {
    const line = sc.getBoundingClientRect().top + 96;
    for (const el of paras) {
      if (el.getBoundingClientRect().top <= line) para = +el.dataset.i;
      else break;
    }
  }
  return { chapter: Math.max(0, R.idx || 0), para };
}

function updateBookmarkBtn() {
  const btn = $('#btn-bookmark');
  if (!btn) return;
  const n = ((R.meta && R.meta.bookmarks) || []).length;
  btn.title = n ? `书签（${n}）· 点击查看，Ctrl+B 添加当前位置书签` : '书签：暂无 · Ctrl+B 添加当前位置书签';
  btn.classList.toggle('has-bm', n > 0);
}

async function addBookmarkHere() {
  if (!R.meta || !R.bookId) return;
  const pos = bookmarkHerePos();
  try {
    const res = await api(`/api/book/${R.bookId}/bookmark`, pos);
    R.meta.bookmarks = res.bookmarks || [];
    updateBookmarkBtn();
    toast(res.exists ? '当前位置已经有书签了' : `已添加书签：第 ${pos.chapter + 1} 章`, res.exists ? '' : 'success');
    return res;
  } catch (e) {
    toast(e.message, 'error');
    return null;
  }
}

function jumpToBookmark(b) {
  const ch = Math.max(0, b.chapter || 0);
  const para = Math.max(0, b.para || 0);
  if (R.idx === ch) {
    const el = document.querySelector(`.para[data-i="${para}"]`);
    if (el) {
      el.scrollIntoView({ block: 'center' });
      el.classList.add('para-flash');
      setTimeout(() => el.classList.remove('para-flash'), 2600);
    }
    return;
  }
  S.pendingJump = { bookId: R.bookId, chapter: ch, para };
  const target = `#/book/${R.bookId}/${ch}`;
  if (location.hash === target) route(); else location.hash = target;
}

function openBookmarksModal() {
  if (!R.meta || !R.bookId) return;
  const bookmarks = ((R.meta.bookmarks) || []).slice().sort((a, b) => (a.chapter - b.chapter) || (a.para - b.para));
  const rows = bookmarks.map((b, i) => `<div class="bm-row">
      <button class="bm-jump" data-bmj="${i}">
        <span class="bm-ch">第 ${b.chapter + 1} 章 · ${esc(b.title || '')}</span>
        <span class="bm-sn">${esc((b.snippet || '').replace(/\s+/g, ' ').slice(0, 54))}</span>
      </button>
      <button class="icon-btn bm-del" data-bmd="${escAttr(b.id)}" title="删除书签">${ic('trash')}</button>
    </div>`).join('');
  $('#modal-root').innerHTML = `
  <div class="modal-mask" id="modal-mask">
    <div class="modal">
      <div class="modal-head"><h3>书签 · 《${esc(R.meta.book.title)}》</h3><button class="icon-btn" id="bm-close" title="关闭">${ic('x')}</button></div>
      <div class="modal-body">
        <div class="row" style="margin-bottom:10px">
          <button class="btn small primary" id="bm-add">${ic('bookmark')} 给当前阅读位置加书签</button>
          <span class="hint" style="margin:0">也可以按 Ctrl+B 快速添加</span>
        </div>
        <div class="bm-list" style="max-height:46vh;overflow:auto">${bookmarks.length ? rows : '<div class="hint">还没有书签。读到想回看的地方，点上面按钮或按 Ctrl+B 记一下。</div>'}</div>
      </div>
    </div>
  </div>`;
  const close = () => { $('#modal-root').innerHTML = ''; };
  $('#bm-close').onclick = close;
  $('#modal-mask').addEventListener('mousedown', (e) => { if (e.target.id === 'modal-mask') close(); });
  $('#bm-add').onclick = async () => {
    const ok = await addBookmarkHere();
    close();
    if (ok) openBookmarksModal();
  };
  $('.bm-list').addEventListener('click', async (e) => {
    const del = e.target.closest('[data-bmd]');
    if (del) {
      try {
        const res = await api(`/api/book/${R.bookId}/bookmark`, { action: 'delete', id: del.dataset.bmd });
        R.meta.bookmarks = res.bookmarks || [];
        updateBookmarkBtn();
        close();
        openBookmarksModal();
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    const jmp = e.target.closest('[data-bmj]');
    if (jmp) {
      const b = bookmarks[+jmp.dataset.bmj];
      if (!b) return;
      close();
      jumpToBookmark(b);
    }
  });
}

// ----- 失败段落汇总 -----
async function openFailedModal() {
  if (!R.meta || !R.bookId) return;
  const bookId = R.bookId;
  $('#modal-root').innerHTML = `
  <div class="modal-mask" id="modal-mask">
    <div class="modal">
      <div class="modal-head"><h3>失败段落 · 《${esc(R.meta.book.title)}》</h3><button class="icon-btn" id="fm-close" title="关闭">${ic('x')}</button></div>
      <div class="modal-body" id="fm-body"><div class="search-loading"><span class="spinner tiny"></span> 正在统计失败段落…</div></div>
      <div class="modal-foot">
        <button class="btn ghost" id="fm-cancel">关闭</button>
        <button class="btn primary" id="fm-retry" disabled>重试全部失败段落</button>
      </div>
    </div>
  </div>`;
  const close = () => { $('#modal-root').innerHTML = ''; };
  $('#fm-close').onclick = close;
  $('#fm-cancel').onclick = close;
  $('#modal-mask').addEventListener('mousedown', (e) => { if (e.target.id === 'modal-mask') close(); });
  const body = $('#fm-body');
  let info = null;
  try { info = await api(`/api/book/${bookId}/failed`); } catch (e) {
    if ($('#fm-body')) body.innerHTML = `<div class="empty">统计失败：${esc(e.message)}</div>`;
    return;
  }
  if (!$('#fm-body')) return;
  if (!info.count) {
    body.innerHTML = '<div class="empty">没有失败段落了，所有章节都翻译完整。<br><span class="muted" style="font-size:12.5px">之前失败的段落已重新翻译成功。</span></div>';
    return;
  }
  body.innerHTML = `
    <p class="hint" style="margin-top:0">共 <b>${info.count}</b> 章有 <b>${info.failed_paragraphs}</b> 个失败段落（AI 没返回或内容不可用的段落）。重试只重新翻译这些缺的段落，已翻好的段落不会重复扣费。</p>
    <div class="bm-list" style="max-height:42vh;overflow:auto">${info.chapters.map((c, i) => `<button class="fm-row" data-fmj="${i}">
      <span class="fm-ch">第 ${c.index + 1} 章 · ${esc(c.title)}</span>
      <span class="fm-bad">缺 ${c.failed} / ${c.total} 段</span>
    </button>`).join('')}</div>`;
  const retry = $('#fm-retry');
  retry.disabled = false;
  retry.textContent = `重试失败段落（${info.count} 章）`;
  retry.onclick = () => {
    close();
    startTranslate(bookId, { mode: 'failed' });
  };
  $('.bm-list', body).addEventListener('click', (e) => {
    const row = e.target.closest('[data-fmj]');
    if (!row) return;
    const c = info.chapters[+row.dataset.fmj];
    if (!c) return;
    close();
    if (R.idx === c.index) { toast(`当前就在第 ${c.index + 1} 章`); return; }
    const target = `#/book/${bookId}/${c.index}`;
    if (location.hash === target) route(); else location.hash = target;
  });
}

function openBookSearchModal() {
  if (!R.meta || !R.bookId) return;
  const title = (R.meta.book && R.meta.book.title) || '';
  $('#modal-root').innerHTML = `
  <div class="modal-mask" id="modal-mask">
    <div class="modal modal-wide">
      <div class="modal-head"><h3>在《${esc(title)}》内搜索</h3><button class="icon-btn" id="bs-close" title="关闭">${ic('x')}</button></div>
      <div class="modal-body">
        <label class="field"><span>关键词 <span class="sub">搜本书的书名 / 章节标题 / 中文原文 / 英文译文；空格分隔多个词 = 同时出现</span></span>
          <input id="bs-q" type="text" placeholder="输入关键词，回车搜索" autocomplete="off" spellcheck="false"></label>
        <div id="bs-res" style="max-height:46vh;overflow:auto"><div class="hint">输入关键词开始搜索</div></div>
      </div>
    </div>
  </div>`;
  const close = () => { $('#modal-root').innerHTML = ''; };
  $('#bs-close').onclick = close;
  $('#modal-mask').addEventListener('mousedown', (e) => { if (e.target.id === 'modal-mask') close(); });
  const input = $('#bs-q');
  const resEl = $('#bs-res');
  let seq = 0;
  const jump = (r) => {
    close();
    const ch = r.chapter_index >= 0 ? r.chapter_index : 0;
    const para = Math.max(0, r.para_index || 0);
    if (R.bookId === r.book_id && R.idx === ch) {
      const el = document.querySelector(`.para[data-i="${para}"]`);
      if (el) {
        el.scrollIntoView({ block: 'center' });
        el.classList.add('para-flash');
        setTimeout(() => el.classList.remove('para-flash'), 2600);
      }
      return;
    }
    S.pendingJump = { bookId: r.book_id, chapter: ch, para };
    const target = `#/book/${r.book_id}/${ch}`;
    if (location.hash === target) route(); else location.hash = target;
  };
  const run = async () => {
    const q = input.value.trim();
    if (!q) { resEl.innerHTML = '<div class="hint">输入关键词开始搜索</div>'; return; }
    const my = ++seq;
    resEl.innerHTML = '<div class="search-loading"><span class="spinner tiny"></span> 正在本书内搜索…</div>';
    try {
      const res = await api('/api/search', { query: q, limit: 80, book_id: R.bookId });
      if (my !== seq) return;
      const list = res.results || [];
      if (!list.length) {
        resEl.innerHTML = `<div class="empty">本书里没有找到「${esc(q)}」<br><span class="muted" style="font-size:12.5px">可以试试更短的关键词</span></div>`;
        return;
      }
      const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
      const fieldName = { en: '英文译文', zh: '中文原文', chapter: '章节标题', book: '书名' };
      S.bookSearchResults = list;
      resEl.innerHTML = `<div class="search-meta">找到 <b>${res.total}</b> 处${res.total > list.length ? `，显示前 ${list.length} 处` : ''}<span class="muted"> · 点结果跳到对应段落</span></div>
      <div class="search-list">${list.map((r, i) => `<button class="search-item" data-bsi="${i}">
          <div class="si-head">
            ${r.chapter_index >= 0 ? `<span class="si-ch">第 ${r.chapter_index + 1} 章 · ${esc(r.chapter_title)}</span>` : `<span class="si-book">${esc(r.book_title)}</span>`}
            <span class="si-field ${r.field}">${fieldName[r.field] || ''}</span>
          </div>
          <div class="si-snippet">${highlightTerms(r.snippet || '', terms)}</div>
          ${r.snippet_zh && r.field === 'en' ? `<div class="si-snippet zh">${esc(r.snippet_zh)}</div>` : ''}
        </button>`).join('')}</div>`;
    } catch (e) {
      if (my !== seq) return;
      resEl.innerHTML = `<div class="empty">搜索失败：${esc(e.message)}</div>`;
    }
  };
  input.addEventListener('input', () => { clearTimeout(bookSearchTimer); bookSearchTimer = setTimeout(run, 280); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(bookSearchTimer); run(); } });
  resEl.addEventListener('click', (e) => {
    const it = e.target.closest('[data-bsi]');
    if (!it) return;
    const r = (S.bookSearchResults || [])[+it.dataset.bsi];
    if (r) jump(r);
  });
  input.focus();
}

function openBookInfoModal(bookId) {
  const b = ((S.state && S.state.books) || []).find((x) => x.id === bookId);
  if (!b) return;
  let picked = null;        // { data_b64, mime, name }
  let clearCover = false;
  const initialCover = b.has_cover ? `/api/book/${b.id}/cover?v=${b.cover_updated_at || 0}` : '';
  $('#modal-root').innerHTML = `
  <div class="modal-mask" id="modal-mask">
    <div class="modal">
      <div class="modal-head"><h3>书籍设置</h3><button class="icon-btn" id="bi-close" title="关闭">${ic('x')}</button></div>
      <div class="modal-body">
        <div class="cover-edit">
          <div class="cover-preview" id="bi-cover-preview">${initialCover ? `<img src="${initialCover}" alt="">` : `<span>${esc((b.title || '书').trim().slice(0, 1))}</span>`}</div>
          <div class="cover-edit-main">
            <b>书籍封面</b>
            <span class="sub">支持 png / jpg / webp / gif，建议竖版（约 3:4），最大 8MB</span>
            <div class="row">
              <button class="btn small" id="bi-pick">${ic('upload')} 选择图片</button>
              <button class="btn ghost small danger" id="bi-clear" ${initialCover ? '' : 'hidden'}>移除封面</button>
            </div>
            <span class="hint" id="bi-cover-name"></span>
            <input type="file" id="bi-file" accept="image/png,image/jpeg,image/webp,image/gif" hidden>
          </div>
        </div>
        <label class="field"><span>书名</span><input id="bi-title" type="text" value="${escAttr(b.title)}"></label>
        <label class="field"><span>作者 <span class="sub">可选</span></span><input id="bi-author" type="text" value="${escAttr(b.author || '')}" placeholder="例如：鲁迅"></label>
        <div class="field"><span>正文 <span class="sub">用完整的原文件重新解析章节（例如补回追更漏掉 / 顺序不对的章节）：不删书，内容一致的章节保留已译译文，读书笔记、进度、生词本自动对应过去</span></span>
          <div class="row"><button class="btn small" id="bi-reimport">${ic('upload')} 重新导入正文…</button></div>
        </div>
        <p class="hint">翻译相关的设置（考纲、模型服务、术语表、超纲词）在「翻译设置」里修改。</p>
      </div>
      <div class="modal-foot">
        <button class="btn ghost" id="bi-cancel">取消</button>
        <button class="btn primary" id="bi-save">保存</button>
      </div>
    </div>
  </div>`;
  const close = () => { $('#modal-root').innerHTML = ''; };
  $('#modal-mask').addEventListener('mousedown', (e) => { if (e.target.id === 'modal-mask') close(); });
  $('#bi-close').onclick = close;
  $('#bi-cancel').onclick = close;
  const fi = $('#bi-file');
  const preview = $('#bi-cover-preview');
  const nameEl = $('#bi-cover-name');
  const clearBtn = $('#bi-clear');
  $('#bi-pick').onclick = () => fi.click();
  $('#bi-reimport').onclick = () => openReimportModal(bookId);
  clearBtn.onclick = () => {
    picked = null;
    clearCover = true;
    fi.value = '';
    preview.innerHTML = `<span>${esc(($('#bi-title').value || '书').trim().slice(0, 1))}</span>`;
    nameEl.textContent = '保存后将移除封面';
    clearBtn.hidden = true;
  };
  fi.onchange = () => {
    const f = (fi.files || [])[0];
    fi.value = '';
    if (!f) return;
    if (!/^image\/(png|jpeg|webp|gif)$/i.test(f.type) && !/\.(png|jpe?g|webp|gif)$/i.test(f.name)) { toast('请选择 png / jpg / webp / gif 图片', 'error'); return; }
    if (f.size > 8 * 1024 * 1024) { toast('图片太大了（最大 8MB）', 'error'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const buf = reader.result;
      picked = { data_b64: abToB64(buf), mime: f.type || '', name: f.name };
      clearCover = false;
      preview.innerHTML = `<img src="data:${esc(f.type || 'image/png')};base64,${picked.data_b64}" alt="">`;
      nameEl.textContent = `已选择：${f.name}`;
      clearBtn.hidden = false;
    };
    reader.onerror = () => toast('图片读取失败', 'error');
    reader.readAsArrayBuffer(f);
  };
  $('#bi-save').onclick = async () => {
    const btn = $('#bi-save');
    btn.disabled = true;
    try {
      await api(`/api/book/${bookId}/update`, {
        title: $('#bi-title').value.trim(),
        author: $('#bi-author').value.trim(),
      });
      if (picked) await api(`/api/book/${bookId}/cover`, picked);
      else if (clearCover) await api(`/api/book/${bookId}/cover`, { clear: true });
      close();
      await refreshState();
      if (S.view === 'library') {
        if (S.searchResults) { /* 搜索结果页不动 */ } else renderBooksGrid();
      } else if (S.view === 'home') renderHome();
      toast('书籍信息已保存', 'success');
    } catch (e) {
      toast(e.message, 'error');
      btn.disabled = false;
    }
  };
  $('#bi-title').focus();
}

function openTranslatePicker() {
  if (!R.meta || !R.bookId) return;
  if (isOrigBook()) { toast('英文原版书不需要翻译，直接点词精读即可'); return; }
  const chapters = R.meta.chapters || [];
  const n = chapters.length;
  if (!n) return;
  const doneCount = chapters.filter((c) => c.status === 'done').length;
  const remainingCount = n - doneCount;
  const cur = R.idx + 1;
  $('#modal-root').innerHTML = `
  <div class="modal-mask" id="modal-mask">
    <div class="modal">
      <div class="modal-head"><h3>翻译章节 · 《${esc(R.meta.book.title)}》</h3><button class="icon-btn" id="tp-close" title="关闭">${ic('x')}</button></div>
      <div class="modal-body">
        <div class="hint" style="margin:0">共 <b>${n}</b> 章 · 已译完 <b>${doneCount}</b> 章 · 未完成 <b>${remainingCount}</b> 章（未译 / 部分）</div>
        <div class="tr-opts">
          <button type="button" class="exam-opt tr-opt on" data-trmode="remaining">
            <b>翻译未完成章节</b><span>${remainingCount ? `把还没翻译完的 ${remainingCount} 章全部接着翻完` : '所有章节都已经翻译完了'}</span>
          </button>
          <button type="button" class="exam-opt tr-opt" data-trmode="range">
            <b>指定章节范围</b><span>只翻译某一章，或从第 A 章到第 B 章（可以跳过已译完的）</span>
          </button>
          <button type="button" class="exam-opt tr-opt" data-trmode="all">
            <b>重译全部章节</b><span>覆盖已有的译文，共 ${n} 章；会消耗更多 AI 额度</span>
          </button>
        </div>
        <div class="tr-range" id="tr-range-box" hidden>
          <div class="row tr-range-row">
            <label>从第 <input id="tr-start" type="number" min="1" max="${n}" value="${cur}"> 章</label>
            <label>到第 <input id="tr-end" type="number" min="1" max="${n}" value="${cur}"> 章</label>
            <button type="button" class="btn small ghost" id="tr-this">只翻当前章（第 ${cur} 章）</button>
          </div>
          <label class="tr-check"><input type="checkbox" id="tr-force"> 范围内已译完的也重新翻译（覆盖原译文）</label>
          <div class="hint" id="tr-range-hint"></div>
        </div>
        <p class="hint" id="tr-summary" style="margin:0"></p>
      </div>
      <div class="modal-foot">
        <button class="btn ghost" id="tp-cancel">取消</button>
        <button class="btn primary" id="tp-submit">开始翻译</button>
      </div>
    </div>
  </div>`;
  const close = () => { $('#modal-root').innerHTML = ''; };
  $('#modal-mask').addEventListener('mousedown', (e) => { if (e.target.id === 'modal-mask') close(); });
  $('#tp-close').onclick = close;
  $('#tp-cancel').onclick = close;
  let mode = 'remaining';
  const startEl = $('#tr-start');
  const endEl = $('#tr-end');
  const forceEl = $('#tr-force');
  const rangeBox = $('#tr-range-box');
  const hintEl = $('#tr-range-hint');
  const summaryEl = $('#tr-summary');
  const clampCh = (v, dflt) => {
    const x = Math.round(Number(v));
    if (!Number.isFinite(x)) return dflt;
    return Math.min(n, Math.max(1, x));
  };
  const rangeInfo = () => {
    let a = clampCh(startEl.value, 1);
    let z = clampCh(endEl.value, n);
    if (a > z) [a, z] = [z, a];
    const list = [];
    const inRange = chapters.slice(a - 1, z);
    const force = !!forceEl.checked;
    for (const c of inRange) {
      if (force || c.status !== 'done') list.push(c.index);
    }
    return { a, z, list, force, total: inRange.length, done: inRange.filter((c) => c.status === 'done').length };
  };
  const refresh = () => {
    $$('.tr-opt').forEach((b) => b.classList.toggle('on', b.dataset.trmode === mode));
    rangeBox.hidden = mode !== 'range';
    if (mode === 'remaining') {
      summaryEl.textContent = remainingCount
        ? `将翻译 ${remainingCount} 章未完成章节（未译 / 部分），已译完的 ${doneCount} 章会跳过。`
        : '所有章节都已经翻译完成了；可以选择「指定章节范围」或「重译全部章节」。';
    } else if (mode === 'all') {
      summaryEl.textContent = `将重译全部 ${n} 章，已有译文会被覆盖。`;
    } else {
      const ri = rangeInfo();
      hintEl.textContent = `第 ${ri.a}～${ri.z} 章共 ${ri.total} 章，其中已译完 ${ri.done} 章` + (ri.force ? '（已勾选重译）' : '，默认跳过');
      summaryEl.textContent = ri.list.length
        ? `将翻译 ${ri.list.length} 章。`
        : (ri.total ? '所选范围内的章节都已译完；勾选「范围内已译完的也重新翻译」可覆盖重译。' : '请输入有效的章节范围。');
    }
  };
  $$('.tr-opt').forEach((b) => { b.onclick = () => { mode = b.dataset.trmode; refresh(); }; });
  [startEl, endEl].forEach((el) => el.addEventListener('input', refresh));
  forceEl.addEventListener('change', refresh);
  $('#tr-this').onclick = () => { startEl.value = cur; endEl.value = cur; refresh(); };
  refresh();
  $('#tp-submit').onclick = () => {
    let payload;
    if (mode === 'remaining') {
      if (!remainingCount) { toast('所有章节都已经翻译完成了', ''); return; }
      payload = { mode: 'remaining' };
    } else if (mode === 'all') {
      payload = { mode: 'all', force: true };
    } else {
      const ri = rangeInfo();
      if (ri.list.length === 0) { toast('所选范围内没有需要翻译的章节', ''); return; }
      payload = { mode: 'list', chapters: ri.list, force: ri.force };
    }
    close();
    startTranslate(R.bookId, payload);
  };
}

let searchSeq = 0;

function highlightTerms(text, terms) {
  const ts = (terms || []).filter(Boolean).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!ts.length) return esc(text);
  let re;
  try { re = new RegExp('(' + ts.join('|') + ')', 'gi'); } catch (e) { return esc(text); }
  let out = '';
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index === re.lastIndex) re.lastIndex++;
    out += esc(text.slice(last, m.index)) + '<mark>' + esc(m[0]) + '</mark>';
    last = m.index + m[0].length;
  }
  out += esc(text.slice(last));
  return out;
}

async function runLibrarySearch(raw) {
  const q = String(raw || '').trim();
  const area = $('#search-area');
  const dz = $('#drop-zone');
  const sh = $('#shelf-head');
  const grid = $('#book-grid');
  const clr = $('#lib-search-clear');
  if (!area) return;
  if (clr) clr.hidden = !q;
  const searching = !!q;
  if (dz) dz.hidden = searching;
  sh.hidden = searching;
  grid.hidden = searching;
  if (!searching) {
    area.hidden = true;
    area.innerHTML = '';
    S.searchResults = null;
    return;
  }
  area.hidden = false;
  const seq = ++searchSeq;
  area.innerHTML = '<div class="search-loading"><span class="spinner tiny"></span> 正在搜索书库…</div>';
  try {
    const res = await api('/api/search', { query: q, limit: 80 });
    if (seq !== searchSeq) return;
    S.searchResults = res.results || [];
    renderSearchResults(res, q);
  } catch (e) {
    if (seq !== searchSeq) return;
    S.searchResults = [];
    area.innerHTML = `<div class="empty">搜索失败：${esc(e.message)}</div>`;
  }
}

function renderSearchResults(res, q) {
  const area = $('#search-area');
  if (!area) return;
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = res.results || [];
  if (!list.length) {
    area.innerHTML = `<div class="empty">没有找到包含「${esc(q)}」的内容<br><span class="muted" style="font-size:12.5px">可以试试更短的关键词；用空格分开多个词表示要同时出现。只能搜到书库里已有的书。</span></div>`;
    return;
  }
  const fieldName = { en: '英文译文', zh: '中文原文', chapter: '章节标题', book: '书名' };
  area.innerHTML = `<div class="search-meta">找到 <b>${res.total}</b> 处${res.total > list.length ? `，显示前 ${list.length} 处` : ''}<span class="muted"> · 点结果直接跳到对应段落</span></div>
    <div class="search-list">${list.map((r, i) => `<button class="search-item" data-si="${i}">
        <div class="si-head">
          <span class="si-book">${esc(r.book_title)}</span>
          ${r.chapter_index >= 0 ? `<span class="si-ch">第 ${r.chapter_index + 1} 章 · ${esc(r.chapter_title)}</span>` : ''}
          <span class="si-field ${r.field}">${fieldName[r.field] || ''}</span>
        </div>
        <div class="si-snippet">${highlightTerms(r.snippet || '', terms)}</div>
        ${r.snippet_zh && r.field === 'en' ? `<div class="si-snippet zh">${esc(r.snippet_zh)}</div>` : ''}
      </button>`).join('')}</div>`;
}

function openUrlModal() {
  $('#modal-root').innerHTML = `
  <div class="modal-mask" id="modal-mask">
    <div class="modal">
      <div class="modal-head"><h3>从网页链接导入</h3><button class="icon-btn" id="u-close" title="关闭">${ic('x')}</button></div>
      <div class="modal-body">
        <label class="field"><span>网页地址 <span class="sub">文章页或小说章节页的链接</span></span>
          <input id="u-url" type="text" placeholder="https://…" autocomplete="off" spellcheck="false"></label>
        <label class="field"><span>书名 <span class="sub">可不填，默认用网页标题</span></span>
          <input id="u-title" type="text" placeholder="不填就用网页的标题" maxlength="60"></label>
        <p class="hint">会把网页正文提取出来作为一章加入书库（适合单篇文章或某一章）。需要登录、或内容靠 JavaScript 动态加载的页面可能抓不到，这时可以在浏览器里复制正文用「粘贴文本」导入。请只导入你有权阅读、保存的内容。</p>
        <div class="row"><span id="u-status" class="status-text"></span></div>
      </div>
      <div class="modal-foot">
        <button class="btn ghost" id="u-cancel">取消</button>
        <button class="btn primary" id="u-submit">${ic('upload')} 导入并开始阅读</button>
      </div>
    </div>
  </div>`;
  const close = () => { $('#modal-root').innerHTML = ''; };
  $('#u-close').onclick = close;
  $('#u-cancel').onclick = close;
  $('#modal-mask').addEventListener('mousedown', (e) => { if (e.target.id === 'modal-mask') close(); });
  $('#u-url').focus();
  $('#u-submit').onclick = async () => {
    const url = $('#u-url').value.trim();
    const status = $('#u-status');
    if (!/^https?:\/\//i.test(url)) { status.textContent = '请输入以 http:// 或 https:// 开头的网页地址'; status.className = 'status-text err'; return; }
    $('#u-submit').disabled = true;
    status.textContent = '正在打开网页并提取正文…';
    status.className = 'status-text';
    try {
      const res = await api('/api/import_url', { url, title: $('#u-title').value.trim() });
      toast(`已导入《${res.book.title}》，提取到 ${res.paragraphs} 段`, 'success');
      location.hash = `#/book/${res.book.id}/0`;
    } catch (e) {
      status.textContent = '✗ ' + e.message;
      status.className = 'status-text err';
      $('#u-submit').disabled = false;
    }
  };
}

function openPasteModal() {
  $('#modal-root').innerHTML = `
  <div class="modal-mask" id="modal-mask">
    <div class="modal modal-wide">
      <div class="modal-head"><h3>粘贴文本导入</h3><button class="icon-btn" id="p-close" title="关闭">${ic('x')}</button></div>
      <div class="modal-body">
        <label class="field"><span>书名</span><input id="p-title" type="text" placeholder="不填的话叫「粘贴文本 月-日 时:分」" maxlength="60"></label>
        <label class="field"><span>正文 <span class="sub" id="p-count">0 字</span></span>
          <textarea id="p-text" class="paste-area" placeholder="把小说内容粘贴到这里：可以是一章，也可以是很多章。&#10;&#10;· 含「第一章 …」「第二章 …」这样的标题会自动分章&#10;· 没有章节标题就作为一章（太长时自动按长度分段）"></textarea>
        </label>
      </div>
      <div class="modal-foot">
        <button class="btn ghost" id="p-cancel">取消</button>
        <button class="btn primary" id="p-submit">${ic('upload')} 导入并开始阅读</button>
      </div>
    </div>
  </div>`;
  const close = () => { $('#modal-root').innerHTML = ''; };
  $('#p-close').onclick = close;
  $('#p-cancel').onclick = close;
  $('#modal-mask').addEventListener('mousedown', (e) => { if (e.target.id === 'modal-mask') close(); });
  const ta = $('#p-text');
  ta.addEventListener('input', () => { $('#p-count').textContent = `${ta.value.replace(/\s/g, '').length} 字`; });
  ta.focus();
  $('#p-submit').onclick = async () => {
    const text = ta.value.trim();
    if (text.length < 10) { toast('内容太短了，至少粘贴一段正文', 'error'); return; }
    showLoading('正在解析章节…');
    try {
      const res = await api('/api/import_text', { title: $('#p-title').value.trim(), text });
      hideLoading();
      toast(`已导入《${res.book.title}》，共 ${res.book.chapter_count} 章`, 'success');
      location.hash = `#/book/${res.book.id}/0`;
    } catch (e) { hideLoading(); toast(e.message || '导入失败', 'error'); }
  };
}

// ---------------- 翻译任务轮询 ----------------
function showJobChip(job) {
  const chip = $('#job-chip');
  if (!chip || !job) return;
  chip.hidden = false;
  const cleanup = job.phase === 'cleanup' || job.cleanup_only;
  const prog = cleanup
    ? (job.cleanup_total ? ` ${job.cleanup_done || 0}/${job.cleanup_total}` : '')
    : (job.total_batches ? ` ${job.done_batches}/${job.total_batches}` : '');
  $('#job-chip-text').textContent = `${cleanup ? '清理超纲词中' : '翻译中'}${prog} · ${(job.message || '').replace(/^正在(?:翻译|清理超纲词)：/, '')}`;
}
function hideJobChip() { const c = $('#job-chip'); if (c) c.hidden = true; }

function startPolling() { if (!S.pollTimer) S.pollTimer = setInterval(jobTick, 1200); }
function stopPolling() { if (S.pollTimer) { clearInterval(S.pollTimer); S.pollTimer = null; } }

async function startTranslate(bookId, payload) {
  try {
    const res = await api(`/api/book/${bookId}/translate`, payload);
    if (R.bookId === bookId) R.prefetch = null;
    S.trackingBookId = bookId;
    S.readerJobSig = '';
    S.readerJobOnThis = false;
    showJobChip(res.job);
    startPolling();
    setTimeout(jobTick, 400);
  } catch (e) {
    toast(e.message, 'error');
  }
}

let ticking = false;
async function jobTick() {
  if (ticking) return;
  ticking = true;
  try {
    const js = await api('/api/job_status');
    const job = js.active_job;
    if (S.state) S.state.active_job = job;
    if (job && job.status === 'running') {
      showJobChip(job);
      if (S.view === 'reader' && job.book_id === R.bookId) await refreshReaderDuringJob(job);
      else if (S.view === 'library') renderBooksGrid();
      return;
    }
    // 没有正在进行的任务
    hideJobChip();
    stopPolling();
    const tid = S.trackingBookId;
    S.trackingBookId = null;
    if (tid) {
      let j = null;
      try { j = (await api(`/api/book/${tid}/job`)).job; } catch (e) { /* ignore */ }
      if (j && j.status !== 'running') {
        if (j.status === 'error') toast(j.error || j.message || '翻译失败', 'error');
        else if (j.status === 'cancelled') toast(j.message || '已取消翻译');
        else toast(j.message || '翻译完成', j.failed ? '' : 'success');
      }
      if (S.view === 'library') {
        renderBooksGrid();
      } else if (S.view === 'home') {
        await refreshHomeData();
        renderHome();
      } else if (S.view === 'reader' && R.bookId === tid) {
        try {
          R.meta = await api(`/api/book/${tid}`);
          R.chapter = await api(`/api/book/${tid}/chapter/${R.idx}`);
        } catch (e) { /* ignore */ }
        S.readerJobSig = '';
        S.readerJobOnThis = false;
        renderReader();
        prefetchNextChapter(tid, R.idx, (R.meta.chapters || []).length);
      }
    }
  } catch (e) { /* 网络抖动忽略 */ }
  finally { ticking = false; }
}

function prefetchNextChapter(bookId, idx, total) {
  const next = idx + 1;
  if (next >= total) { R.prefetch = null; return; }
  const cur = R.prefetch;
  if (cur && cur.bookId === bookId && cur.idx === next) return;
  const item = { bookId, idx: next, promise: null };
  item.promise = api(`/api/book/${bookId}/chapter/${next}`).catch(() => null);
  R.prefetch = item;
}

async function refreshReaderDuringJob(job) {
  if (!R.meta || !R.bookId) return;
  // 1.2s 一次轮询：只有当前这章在翻译/清理、或刚翻完时才拉章节；
  // 只有任务进度（当前章 / 已完成章数 / 阶段）变了才拉目录并重绘目录，
  // 免得 3000 章的书每拍都传整本书 meta + 全量重绘 TOC。
  const curIdx = job.chapter_progress ? job.chapter_progress.index : job.current_chapter;
  const onThis = curIdx === R.idx || (job.phase === 'cleanup' && job.current_chapter === R.idx);
  const sig = `${job.phase || ''}|${curIdx}|${job.completed_chapters || 0}`;
  const prevSig = S.readerJobSig || '';
  const wasOnThis = !!S.readerJobOnThis;
  const needCh = onThis || wasOnThis;
  // 只有进度签名（当前章 / 已完成章数 / 阶段）变了才拉整书 meta 和重绘目录；
  // 当前章正在逐批翻译时每拍只拉这一章正文，不再重复拉 250KB 的整书 meta
  const needMeta = sig !== prevSig;
  if (!needCh && !needMeta) return;
  R.prefetch = null;   // 章节内容可能变化，作废下一章预加载
  try {
    const [ch, meta] = await Promise.all([
      needCh ? api(`/api/book/${R.bookId}/chapter/${R.idx}`) : Promise.resolve(null),
      needMeta ? api(`/api/book/${R.bookId}`) : Promise.resolve(null),
    ]);
    S.readerJobSig = sig;
    S.readerJobOnThis = onThis;
    if (meta) R.meta = meta;
    if (ch) {
      const changed = !R.chapter || JSON.stringify(ch.en) !== JSON.stringify(R.chapter.en)
        || ch.en_title !== R.chapter.en_title || ch.status !== R.chapter.status;
      if (changed) R.chapter = ch;
      if (changed || onThis) await renderChapterArea(true);
    }
    if (needMeta) renderToc();
  } catch (e) { /* ignore */ }
}

// ---------------- 阅读器 ----------------
async function showReader(bookId, idx) {
  const wasSameBook = S.view === 'reader' && R.bookId === bookId && !!R.chapter;
  S.view = 'reader';
  S.readerJobSig = '';
  S.readerJobOnThis = false;
  updateNav();
  hidePopup();
  hideChip();
  ttsStop();
  $('#modal-root').innerHTML = '';
  // 从书库 / 首页重新进入这本书时总是重新拉取目录，避免追更后仍用会话里缓存的旧章节列表
  if (!wasSameBook || R.bookId !== bookId || !R.meta) {
    try {
      const meta = await api(`/api/book/${bookId}`);
      const switching = R.bookId !== bookId || !R.meta;
      R.meta = meta;
      R.bookId = bookId;
      if (switching) {
        R.chapter = null;
        R.idx = -1;
        R.tocQuery = '';
      }
    } catch (e) {
      toast(e.message, 'error');
      location.hash = '#/';
      return;
    }
  }
  const chapters = R.meta.chapters || [];
  if (!chapters.length) { location.hash = '#/'; return; }
  if (isNaN(idx)) idx = 0;
  idx = Math.max(0, Math.min(chapters.length - 1, idx));
  let chData = null;
  const pf = R.prefetch;
  if (pf && pf.bookId === bookId && pf.idx === idx) {
    try { chData = await pf.promise; } catch (e) { chData = null; }
    if (R.prefetch === pf) R.prefetch = null;
  }
  if (!chData) {
    try {
      chData = await api(`/api/book/${bookId}/chapter/${idx}`);
    } catch (e) { toast(e.message, 'error'); return; }
  }
  R.chapter = chData;
  R.idx = idx;
  prefetchNextChapter(bookId, idx, chapters.length);
  R.zhState = new Map();
  stopOnlinePoll();
  R.onlineJob = R.meta.online_job || null;
  const restoreRatio = !wasSameBook && R.meta.book.last_chapter === idx && (R.meta.book.last_scroll || 0) > 0
    ? R.meta.book.last_scroll : 0;
  R.meta.book.last_chapter = idx;
  setTitlebar(R.meta.book.title);
  startReadingClock(bookId);
  if (!$('#reader')) renderReaderShell();
  const tocFilterEl = $('#toc-filter');
  if (tocFilterEl) tocFilterEl.value = R.tocQuery || '';
  await renderReader(false);
  requestAnimationFrame(() => {
    const sc = $('#reader-scroll');
    if (!sc) return;
    if (restoreRatio > 0) sc.scrollTop = (sc.scrollHeight - sc.clientHeight) * restoreRatio;
    else sc.scrollTop = 0;
  });
  const pj = S.pendingJump;
  S.pendingJump = null;
  if (pj && pj.bookId === bookId && pj.chapter === idx && pj.para >= 0) {
    requestAnimationFrame(() => {
      const el = document.querySelector(`.para[data-i="${pj.para}"]`);
      if (el) {
        el.scrollIntoView({ block: 'center' });
        el.classList.add('para-flash');
        setTimeout(() => el.classList.remove('para-flash'), 2600);
      }
    });
  }
  setTimeout(updateReadProgress, 150);
  api(`/api/book/${bookId}/progress`, { chapter: idx }).catch(() => {});
}

function renderReaderShell() {
  $('#app').innerHTML = `
  <div class="reader" id="reader">
    <aside class="toc" id="toc">
      <div class="toc-head">
        <div class="toc-title">目录</div>
        <div class="toc-progress">已译 <b id="toc-done">0</b> / <span id="toc-total">0</span> 章</div>
        <input id="toc-filter" class="toc-filter" type="text" placeholder="筛选章节标题…" autocomplete="off" spellcheck="false">
        <button class="btn small primary" id="toc-tr-all" data-act="tr-pick" title="选择要翻译的章节：未完成章节 / 指定范围 / 全部">翻译章节…</button>
      </div>
      <div class="toc-list" id="toc-list"></div>
    </aside>
    <section class="reader-main">
      <div class="read-progress"><i id="read-progress-fill"></i></div>
      <div class="reader-toolbar" id="reader-toolbar">
        <div class="tb-left">
          <button class="icon-btn" id="btn-toc" title="显示 / 隐藏目录">${ic('list')}</button>
          <a class="btn ghost small" href="#/library" id="reader-back">${ic('chevL')} 书库</a>
          <button class="icon-btn" id="btn-book-search" title="在本书内搜索（Ctrl+F）">${ic('search')}</button>
          <button class="icon-btn" id="btn-bookmark" title="书签（Ctrl+B 添加当前位置书签）">${ic('bookmark')}</button>
          <span class="tb-book" id="tb-book"></span>
        </div>
        <div class="tb-center">
          <div class="seg" id="mode-seg">
            <button data-mode="en">英文精读</button>
            <button data-mode="bi">双语对照</button>
            <button data-mode="zh">中文原文</button>
          </div>
        </div>
        <div class="tb-right">
          <button class="icon-btn" id="btn-tts" data-act="tts-chapter" title="朗读正文（英文）"></button>
          <div class="aa-wrap">
            <button class="icon-btn aa-btn" id="btn-aa" title="阅读外观：字号 / 行距 / 字体 / 页宽">Aa</button>
            <div class="reader-pop" id="reader-pop" hidden>
              <div class="rp-row"><label>字号</label><button class="rp-btn" data-act="font-dec" title="缩小字号">A-</button><input type="range" id="set-font" min="15" max="28" step="1" aria-label="字号"><button class="rp-btn" data-act="font-inc" title="放大字号">A+</button><span class="rp-val" id="val-font"></span></div>
              <div class="rp-row"><label>行距</label><input type="range" id="set-lh" min="1.6" max="2.3" step="0.05" aria-label="行距"><span class="rp-val" id="val-lh"></span></div>
              <div class="rp-row"><label>字体</label><div class="rp-seg" id="rp-font"><button data-set-font="serif">衬线</button><button data-set-font="sans">无衬线</button></div></div>
              <div class="rp-row"><label>版心</label><div class="rp-seg" id="rp-width"><button data-set-width="narrow">窄</button><button data-set-width="normal">标准</button><button data-set-width="wide">宽</button></div></div>
              <div class="rp-row" id="rp-mode-row"><label>模式</label><div class="rp-seg" id="rp-mode"><button data-set-mode="en">英文</button><button data-set-mode="bi">双语</button><button data-set-mode="zh">中文</button></div></div>
              <div class="rp-row"><label>超纲词</label><div class="rp-seg" id="rp-beyond"><button data-set-beyond="both">标注+注释</button><button data-set-beyond="mark">仅标注</button><button data-set-beyond="none">不标注</button></div></div>
            </div>
          </div>
          <button class="icon-btn" id="btn-full" data-act="toggle-fullscreen" title="全屏阅读（F11）">${ic('expand')}</button>
        </div>
      </div>
      <div class="reader-scroll" id="reader-scroll">
        <article class="chapter" id="chapter"></article>
        <div class="chapter-nav" id="chapter-nav"></div>
      </div>
    </section>
  </div>`;
  $('#btn-toc').onclick = () => {
    S.prefs.tocOpen = !S.prefs.tocOpen;
    savePrefs();
    const t = $('#toc');
    if (t) t.classList.toggle('collapsed', !S.prefs.tocOpen);
  };
  const bookSearchBtn = $('#btn-book-search');
  if (bookSearchBtn) bookSearchBtn.onclick = () => openBookSearchModal();
  const bookmarkBtn = $('#btn-bookmark');
  if (bookmarkBtn) bookmarkBtn.onclick = () => openBookmarksModal();
  const tocFilter = $('#toc-filter');
  if (tocFilter) {
    tocFilter.value = R.tocQuery || '';
    tocFilter.addEventListener('input', () => {
      R.tocQuery = tocFilter.value;
      renderToc();
    });
  }
  const tocListEl = $('#toc-list');
  if (tocListEl) {
    tocListEl.addEventListener('scroll', () => {
      if (tocScrollRaf) return;
      tocScrollRaf = requestAnimationFrame(() => { tocScrollRaf = null; renderTocWindow(false); });
    }, { passive: true });
  }
  const aaBtn = $('#btn-aa');
  if (aaBtn) aaBtn.onclick = (e) => {
    e.stopPropagation();
    const pop = $('#reader-pop');
    const willOpen = pop.hidden;
    pop.hidden = !willOpen;
    aaBtn.classList.toggle('active', willOpen);
    if (willOpen) syncReaderPop();
  };
  const setFontEl = $('#set-font');
  if (setFontEl) setFontEl.addEventListener('input', (e) => { S.prefs.fontSize = +e.target.value; savePrefs(); syncReaderPop(); });
  const setLhEl = $('#set-lh');
  if (setLhEl) setLhEl.addEventListener('input', (e) => { S.prefs.lineHeight = +e.target.value; savePrefs(); syncReaderPop(); });
  $$('#rp-mode [data-set-mode]').forEach((b) => b.addEventListener('click', () => setReadingMode(b.dataset.setMode)));
  $$('#rp-beyond [data-set-beyond]').forEach((b) => b.addEventListener('click', () => setBeyondState(b.dataset.setBeyond)));
  syncReaderPop();
  updateTtsBtn();
  updateReadProgress();
  const sc = $('#reader-scroll');
  let saveTimer = null;
  sc.addEventListener('scroll', () => {
    updateReadProgress();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveScroll, 900);
  }, { passive: true });
  sc.addEventListener('scroll', hideChip, { passive: true });
  sc.addEventListener('mousedown', () => { hideChip(); });
  $('#chapter').addEventListener('mouseup', () => setTimeout(onTextSelected, 10));
  const chip = $('#sel-chip');
  chip.innerHTML = `<button class="sel-btn" data-sel-act="note">${ic('pen')}<span>记笔记</span></button><span class="sel-sep" hidden></span><button class="sel-btn" data-sel-act="phrase" hidden>${ic('search')}<span>查词组</span></button><span class="sel-sep" hidden></span><button class="sel-btn" data-sel-act="ai">${ic('sparkles')}<span>AI 解析这句</span></button>`;
  chip.addEventListener('mousedown', (e) => e.preventDefault());
  chip.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sel-act]');
    if (!btn) return;
    const act = btn.dataset.selAct;
    if (act === 'note') { hideChip(); openNoteEditorFromSelection(); return; }
    if (act === 'phrase') { lookupSelectedPhrase(); return; }
    if (S.selText) { const t = S.selText; hideChip(); showSentencePopup(t); }
  });
}

function syncReaderPop() {
  const f = $('#set-font');
  const lh = $('#set-lh');
  if (f) f.value = S.prefs.fontSize || 20;
  if (lh) lh.value = S.prefs.lineHeight || 1.95;
  const vf = $('#val-font');
  if (vf) vf.textContent = (S.prefs.fontSize || 20) + 'px';
  const vl = $('#val-lh');
  if (vl) vl.textContent = Number(S.prefs.lineHeight || 1.95).toFixed(2);
  $$('#rp-font [data-set-font]').forEach((b) => b.classList.toggle('on', b.dataset.setFont === (S.prefs.fontFamily === 'sans' ? 'sans' : 'serif')));
  $$('#rp-width [data-set-width]').forEach((b) => b.classList.toggle('on', b.dataset.setWidth === (S.prefs.pageWidth || 'normal')));
  $$('#rp-mode [data-set-mode]').forEach((b) => b.classList.toggle('on', b.dataset.setMode === (S.prefs.mode || 'en')));
  const bs = beyondStateOfPrefs();
  $$('#rp-beyond [data-set-beyond]').forEach((b) => b.classList.toggle('on', b.dataset.setBeyond === bs));
  const mr = $('#rp-mode-row'); if (mr) mr.hidden = isOrigBook();
}

function beyondStateOfPrefs() {
  if (S.prefs.markBeyond === false) return 'none';
  if (S.prefs.showGloss === false) return 'mark';
  return 'both';
}

function setBeyondState(state) {
  const v = ['both', 'mark', 'none'].includes(state) ? state : 'both';
  S.prefs.markBeyond = v !== 'none';
  S.prefs.showGloss = v === 'both';
  savePrefs();
  if (S.view === 'reader') {
    syncReaderPop();
    renderChapterArea(true);
  }
}

function setReadingMode(mode) {
  const m = ['en', 'bi', 'zh'].includes(mode) ? mode : 'en';
  if (S.prefs.mode === m) return;
  S.prefs.mode = m;
  savePrefs();
  R.zhState = new Map();
  if (S.view === 'reader') renderReader(true);
}

function toggleFullscreen(exit) {
  const wantExit = exit === true;
  if (window.novelDesktop && window.novelDesktop.toggleFullscreen) {
    S.isFullscreen = wantExit ? false : !S.isFullscreen;
    window.novelDesktop.toggleFullscreen();
  } else if (document.fullscreenElement) {
    S.isFullscreen = false;
    if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
  } else if (!wantExit && document.documentElement.requestFullscreen) {
    S.isFullscreen = true;
    document.documentElement.requestFullscreen().catch(() => { S.isFullscreen = false; document.body.classList.toggle('fs', false); });
  } else {
    S.isFullscreen = false;
  }
  document.body.classList.toggle('fs', !!S.isFullscreen || !!document.fullscreenElement);
}
document.addEventListener('fullscreenchange', () => {
  if (!window.novelDesktop) S.isFullscreen = !!document.fullscreenElement;
  document.body.classList.toggle('fs', !!document.fullscreenElement || !!S.isFullscreen);
});

function updateReadProgress() {
  const sc = $('#reader-scroll');
  const fill = $('#read-progress-fill');
  if (!sc || !fill) return;
  const max = sc.scrollHeight - sc.clientHeight;
  const pct = max > 0 ? Math.min(100, Math.max(0, (sc.scrollTop / max) * 100)) : 100;
  fill.style.width = pct.toFixed(1) + '%';
}

// ----- 朗读（Electron / 浏览器自带的英文语音） -----
function ttsParaText(i) {
  const ch = R.chapter;
  if (!ch) return '';
  if (ch.lang === 'en' || isOrigBook()) return (ch.paragraphs || [])[i] || '';
  return (ch.en || [])[i] || '';
}
function splitForTts(text) {
  const parts = text.match(/[^.!?…]+[.!?…]+["”’')\]]*|[^.!?…]+$/g) || [text];
  const out = [];
  let cur = '';
  for (const raw of parts) {
    const s = raw.trim();
    if (!s) continue;
    if (cur && (cur + ' ' + s).length > 260) { out.push(cur); cur = s; }
    else cur = cur ? cur + ' ' + s : s;
  }
  if (cur) out.push(cur);
  return out.length ? out : [text];
}
function updateTtsBtn() {
  const b = $('#btn-tts');
  if (!b) return;
  const on = !!(S.tts && S.tts.playing);
  b.innerHTML = on ? ic('stop') : ic('play');
  b.classList.toggle('active', on);
  b.title = on ? '停止朗读' : '朗读正文（英文）';
}
function ttsStop() {
  if (!S.tts) return;
  S.tts.token = (S.tts.token || 0) + 1;
  S.tts.playing = false;
  try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
  $$('#chapter .para.playing').forEach((el) => el.classList.remove('playing'));
  updateTtsBtn();
}
function ttsSupported() {
  return typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance === 'function';
}
function ttsSpeakList(idxs) {
  if (!ttsSupported()) { toast('当前环境不支持朗读', 'error'); return; }
  const token = (S.tts.token = (S.tts.token || 0) + 1);
  S.tts.playing = true;
  updateTtsBtn();
  let k = 0;
  const next = () => {
    if (token !== S.tts.token) return;
    $$('#chapter .para.playing').forEach((el) => el.classList.remove('playing'));
    const i = idxs[k++];
    if (i === undefined) { ttsStop(); return; }
    const el = document.querySelector(`#chapter .para[data-i="${i}"]`);
    if (el) { el.classList.add('playing'); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    const chunks = splitForTts(ttsParaText(i));
    let ci = 0;
    const speakChunk = () => {
      if (token !== S.tts.token) return;
      if (ci >= chunks.length) { next(); return; }
      try {
        const u = new SpeechSynthesisUtterance(chunks[ci++]);
        u.lang = 'en-US';
        u.rate = 0.95;
        u.onend = () => { if (token === S.tts.token) speakChunk(); };
        u.onerror = (ev) => {
          if (token !== S.tts.token) return;
          const errName = ev && ev.error;
          if (errName === 'interrupted' || errName === 'canceled') return;   // 被主动停止，忽略
          ttsStop();
          toast('朗读失败：当前环境没有可用的英文语音', 'error');
        };
        window.speechSynthesis.speak(u);
      } catch (err) {
        if (token === S.tts.token) {
          ttsStop();
          toast('朗读失败：当前环境不支持语音合成', 'error');
        }
      }
    };
    speakChunk();
  };
  try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
  next();
}
function ttsChapter() {
  if (S.tts && S.tts.playing) { ttsStop(); return; }
  const paras = $$('#chapter .para[data-i]');
  if (!paras.length) { toast('这一章还没有可朗读的英文内容'); return; }
  // 从当前视口顶部附近的段落开始读
  let start = +paras[0].dataset.i;
  for (const el of paras) {
    const r = el.getBoundingClientRect();
    if (r.bottom > 120) { start = +el.dataset.i; break; }
  }
  const idxs = paras.map((el) => +el.dataset.i).filter((i) => i >= start && ttsParaText(i).trim());
  if (!idxs.length) { toast('这一章还没有可朗读的英文内容'); return; }
  ttsSpeakList(idxs);
}

async function renderReader(keepScroll = true) {
  if (S.view !== 'reader' || !R.chapter || !R.meta) return;
  if (!$('#mode-seg')) return;
  const orig = isOrigBook();
  const curMode = orig ? 'en' : S.prefs.mode;
  $$('#mode-seg button').forEach((b) => {
    b.style.display = orig && b.dataset.mode !== 'en' ? 'none' : '';
    b.classList.toggle('on', b.dataset.mode === curMode);
  });
  const tb = $('#tb-book');
  if (tb) {
    const total = (R.meta.chapters || []).length;
    tb.textContent = `《${R.meta.book.title}》 · 第 ${R.idx + 1}/${total} 章`;
    tb.title = R.meta.book.title;
  }
  syncReaderPop();
  const toc = $('#toc');
  if (toc) toc.classList.toggle('collapsed', !S.prefs.tocOpen);
  renderToc();
  updateBookmarkBtn();
  renderChapterNav();
  await renderChapterArea(keepScroll);
}

function isOrigBook() {
  return !!(R.meta && R.meta.book && R.meta.book.lang === 'en');
}

const TOC_ROW_H = 38;       // 目录行高：.toc-item 36px + 2px 间距
const TOC_OVERSCAN = 6;     // 可视区上下各多渲染几行
let tocScrollRaf = null;

function tocItemHtml(c, pos, ctx) {
  const running = ctx.job && ctx.curJobCh === c.index;
  let dotCls, st;
  if (ctx.orig) {
    const hasText = (c.para_count || 0) > 0;
    dotCls = hasText ? 'done' : (ctx.ojob && ctx.ojob.status === 'running' ? 'running' : 'none');
    st = hasText ? '' : (ctx.ojob && ctx.ojob.status === 'running' ? '下载中' : '空');
  } else {
    dotCls = running ? 'running' : c.status;
    st = running ? '翻译中' : c.status === 'done' ? '' : c.status === 'partial' ? '部分' : '未译';
  }
  return `<button class="toc-item ${c.index === R.idx ? 'active' : ''}" data-ch="${c.index}" style="top:${pos * TOC_ROW_H}px">
    <span class="dot ${dotCls}"></span>
    <span class="toc-name" title="${escAttr(c.title)}">${c.index + 1}. ${esc(c.title)}</span>
    <span class="toc-st">${st}</span>
  </button>`;
}

// 目录虚拟滚动：只渲染可视区附近的几十条，几千章的书也不会一次生成几千个 DOM 节点
function renderTocWindow(force, scrollTopOverride) {
  const list = $('#toc-list');
  const shown = R._tocShown;
  if (!list || !shown) return;
  const total = shown.length;
  if (!total) {
    if (R._tocWin !== 'empty') {
      list.innerHTML = `<div class="toc-empty">没有匹配「${esc(R.tocQuery || '')}」的章节</div>`;
      R._tocWin = 'empty';
    }
    return;
  }
  const vh = list.clientHeight || 600;
  const st = scrollTopOverride != null ? scrollTopOverride : list.scrollTop;
  const first = Math.max(0, Math.floor(st / TOC_ROW_H) - TOC_OVERSCAN);
  const last = Math.min(total, Math.ceil((st + vh) / TOC_ROW_H) + TOC_OVERSCAN);
  const winKey = `${R._tocSig || ''}\x01${first}\x01${last}\x01${R.idx}`;
  if (!force && R._tocWin === winKey) return;
  R._tocWin = winKey;
  const ctx = R._tocCtx || {};
  let html = `<div class="toc-spacer" style="height:${total * TOC_ROW_H}px">`;
  for (let i = first; i < last; i++) html += tocItemHtml(shown[i], i, ctx);
  html += '</div>';
  list.innerHTML = html;
  if (scrollTopOverride != null) list.scrollTop = scrollTopOverride;
}

function updateTocActive() {
  const list = $('#toc-list');
  const shown = R._tocShown || [];
  if (!list) return;
  const pos = shown.findIndex((c) => c.index === R.idx);
  if (pos < 0) {
    list.querySelectorAll('.toc-item.active').forEach((el) => el.classList.remove('active'));
    return;
  }
  const vh = list.clientHeight || 600;
  const top = pos * TOC_ROW_H;
  if (top < list.scrollTop || top + TOC_ROW_H > list.scrollTop + vh) {
    // 当前章不在可视区：滚过去（scroll 事件会重绘窗口并带上 active 类）
    list.scrollTop = Math.max(0, top - Math.max(0, (vh - TOC_ROW_H) / 2));
    return;
  }
  list.querySelectorAll('.toc-item.active').forEach((el) => el.classList.remove('active'));
  const cur = list.querySelector(`.toc-item[data-ch="${R.idx}"]`);
  if (cur) cur.classList.add('active');
}

function renderToc() {
  const list = $('#toc-list');
  if (!list || !R.meta) return;
  const chapters = R.meta.chapters || [];
  const orig = isOrigBook();
  let done = 0, partial = 0;
  for (const c of chapters) { if (c.status === 'done') done++; else if (c.status === 'partial') partial++; }
  const prog = $('.toc-progress');
  if (prog) {
    if (orig) {
      prog.textContent = `英文原版 · 共 ${chapters.length} 章`;
    } else {
      prog.innerHTML = `已译 <b id="toc-done">${done}</b> / <span id="toc-total">${chapters.length}</span> 章`
        + (partial ? ` · <button class="link-btn" data-act="failed-chapters" title="查看失败段落并重试">${partial} 章有失败段落</button>` : '');
    }
  }
  const trAll = $('#toc-tr-all');
  if (trAll) trAll.hidden = orig;
  const job = (!orig && S.state && S.state.active_job && S.state.active_job.book_id === R.bookId && S.state.active_job.status === 'running') ? S.state.active_job : null;
  const curJobCh = job && job.chapter_progress ? job.chapter_progress.index : (job ? job.current_chapter : null);
  const ojob = R.onlineJob;
  const q = (R.tocQuery || '').trim().toLowerCase();
  const tf = $('#toc-filter');
  if (tf) tf.placeholder = `筛选章节标题（共 ${chapters.length} 章）`;
  const shown = q ? chapters.filter((c) => String(c.title || '').toLowerCase().includes(q)) : chapters;
  R._tocShown = shown;
  R._tocCtx = { job, curJobCh, orig, ojob };
  // 章节导航时只改高亮项，不重建整个目录；只有状态/筛选/运行中章节等变了才重建
  const sig = [R.bookId, chapters.length, done, q, orig ? 'o' : 'n',
    job ? (curJobCh == null ? '' : curJobCh) : '', ojob ? ojob.status : '',
    chapters.map((c) => c.status).join(',')].join('\x01');
  if (R._tocSig === sig && list.firstElementChild) {
    updateTocActive();
    return;
  }
  R._tocSig = sig;
  R._tocWin = '';
  // 重建：把当前章滚到可视区中间
  const pos = shown.findIndex((c) => c.index === R.idx);
  const vh = list.clientHeight || 600;
  const target = pos > 0 ? Math.max(0, pos * TOC_ROW_H - Math.max(0, (vh - TOC_ROW_H) / 2)) : 0;
  renderTocWindow(true, target);
}

// ----- 公版书库：后台下载章节时的进度卡片与轮询 -----
function onlineDownloadHtml() {
  const job = R.onlineJob;
  const orig = isOrigBook();
  if (job && job.status === 'running') {
    const pct = job.total ? Math.round((job.done / job.total) * 100) : 5;
    return `<div class="job-card">
      <div class="spinner"></div>
      <div>
        <div class="jc-title">正在从维基文库下载章节内容…</div>
        <div class="jc-sub">${esc(job.message || '')} · 已下载 ${job.done} / ${job.total} 章，完成后会自动显示正文</div>
        <div class="bar"><i style="width:${pct}%"></i></div>
      </div>
    </div>`;
  }
  if (job && job.status === 'error') {
    return `<div class="untranslated-card"><div class="uc-icon">${ic('globe')}</div><h3>章节下载失败</h3><p>${esc(job.error || '未知错误')}</p><div class="uc-actions"><a class="btn primary" href="#/library">回书库</a></div></div>`;
  }
  return `<div class="untranslated-card">
    <div class="uc-icon">${ic(orig ? 'book' : 'pen')}</div>
    <h3>${orig ? '这一章还没有内容' : '这一章的内容还没下载完'}</h3>
    <p>如果刚从公版书库加入，请稍等片刻后刷新。</p>
    <div class="uc-actions"><button class="btn" data-act="online-refresh">刷新</button></div>
  </div>`;
}

function stopOnlinePoll() {
  if (R.onlinePollTimer) { clearInterval(R.onlinePollTimer); R.onlinePollTimer = null; }
}

async function onlineTick() {
  if (S.view !== 'reader' || !R.bookId) { stopOnlinePoll(); return; }
  let res = null;
  try { res = await api(`/api/online/job/${R.bookId}`); } catch (e) { return; }
  const job = (res && res.job) || null;
  const prevDone = R.onlineJob ? R.onlineJob.done : -1;
  R.onlineJob = job;
  if (job && job.status === 'running') {
    if (job.done !== prevDone) {
      try {
        R.meta = await api(`/api/book/${R.bookId}`);
        R.chapter = await api(`/api/book/${R.bookId}/chapter/${R.idx}`);
      } catch (e) { /* ignore */ }
      renderToc();
      await renderChapterArea(true);
    }
    return;
  }
  stopOnlinePoll();
  try {
    R.meta = await api(`/api/book/${R.bookId}`);
    R.chapter = await api(`/api/book/${R.bookId}/chapter/${R.idx}`);
  } catch (e) { /* ignore */ }
  if (job && job.status === 'done') toast(job.message || '章节下载完成', 'success');
  else if (job && job.status === 'error') toast(job.error || '章节下载失败', 'error');
  renderReader(true);
}

function maybeStartOnlinePoll() {
  if (S.view !== 'reader' || !R.meta || !R.chapter) return;
  const empty = !((R.chapter.paragraphs || []).length);
  if (!empty) { stopOnlinePoll(); return; }
  if (R.onlinePollTimer) return;
  api(`/api/online/job/${R.bookId}`).then((res) => {
    R.onlineJob = (res && res.job) || R.onlineJob || null;
    if (R.onlineJob && R.onlineJob.status === 'running' && !R.onlinePollTimer) {
      R.onlinePollTimer = setInterval(onlineTick, 1200);
      onlineTick();
    }
  }).catch(() => {});
}

function renderChapterNav() {
  const nav = $('#chapter-nav');
  if (!nav || !R.meta) return;
  const n = R.meta.chapters.length;
  nav.innerHTML = `
    <button class="btn" data-act="prev" ${R.idx === 0 ? 'disabled' : ''}>${ic('chevL')} 上一章</button>
    <span class="muted">${R.idx + 1} / ${n}</span>
    <button class="btn" data-act="next" ${R.idx === n - 1 ? 'disabled' : ''}>下一章 ${ic('chevR')}</button>`;
}

function currentJob() {
  const j = S.state && S.state.active_job;
  return j && j.status === 'running' ? j : null;
}

function jobCardHtml(job) {
  const cleanup = job.phase === 'cleanup' || job.cleanup_only;
  const cp = job.chapter_progress || {};
  const done = cleanup ? (job.cleanup_done || 0) : (job.done_batches || 0);
  const total = cleanup ? (job.cleanup_total || 0) : (job.total_batches || 0);
  const pct = total ? Math.min(100, Math.round(done / total * 100)) : 5;
  const title = cleanup
    ? `AI 正在对照中文清理超纲词${total ? `（${done}/${total} 段）` : '…'}`
    : `AI 正在翻译${cp.total_batches ? `（本章 ${cp.done_batches}/${cp.total_batches} 批）` : '…'}`;
  const sub = cleanup
    ? `${job.service_name ? `模型服务：${esc(job.service_name)}${job.service_model ? ' · ' + esc(job.service_model) : ''} · ` : ''}${esc(job.message || '')}`
    : `${job.service_name ? `模型服务：${esc(job.service_name)}${job.service_model ? ' · ' + esc(job.service_model) : ''} · ` : ''}全书进度 ${done}/${total || '…'} 批 · ${esc(job.message || '')}`;
  return `<div class="job-card">
    <div class="spinner"></div>
    <div>
      <div class="jc-title">${title}</div>
      <div class="jc-sub">${sub}</div>
      <div class="bar"><i style="width:${pct}%"></i></div>
    </div>
    <button class="btn ghost small" data-act="cancel-job">取消</button>
  </div>`;
}

function effectiveBeyondPolicy(book) {
  const b = book || (R.meta && R.meta.book) || {};
  if (b.beyond_policy === 'allow' || b.beyond_policy === 'disallow') return b.beyond_policy;
  const cfg = (S.state && S.state.config) || {};
  return cfg.beyond_policy === 'disallow' ? 'disallow' : 'allow';
}

function bookService() {
  const cfg = (S.state && S.state.config) || {};
  const svcs = cfg.services || [];
  const bid = (R.meta && R.meta.book && R.meta.book.service_id) || '';
  return svcs.find((s) => s.id === bid) || cfg.active || svcs[0] || null;
}

function untranslatedPanelHtml(runningThis, runningOther) {
  const exam = examName(R.chapter.exam);
  if (runningThis) return '';
  const svc = bookService();
  const cfg = (S.state && S.state.config) || {};
  const svcLine = svc
    ? `<div class="uc-svc">翻译服务：<b>${esc(svc.name)}</b> · ${esc(svc.model)}${svc.id === cfg.active_service ? '（默认）' : ''}<span class="muted"> — 可在书库「翻译设置」里更换</span></div>`
    : '<div class="uc-svc" style="color:var(--red)">还没有配置模型服务，请先到「设置 → 模型服务」添加</div>';
  return `<div class="untranslated-card">
    <div class="uc-icon">${ic('pen')}</div>
    <h3>本章还没有英文译文</h3>
    <p>按 <b>${esc(exam)}</b> 难度翻译本章：AI 会尽量只用考纲内的常用词，超纲词会被标出来。</p>
    ${svcLine}
    ${runningOther ? '<p class="muted">后台正在翻译其他章节，等它完成后再翻译本章。</p>' : ''}
    <div class="uc-actions">
      <button class="btn primary" data-act="tr-chapter" ${runningOther ? 'disabled' : ''}>翻译本章</button>
      <button class="btn" data-act="tr-next5" ${runningOther ? 'disabled' : ''}>翻译本章及后 4 章</button>
      <button class="btn ghost" data-act="tr-all" ${runningOther ? 'disabled' : ''}>翻译全书未完成章节</button>
    </div>
  </div>`;
}

async function renderChapterArea(keepScroll = true) {
  const token = (R.renderToken = (R.renderToken || 0) + 1);
  const ch = R.chapter;
  const area = $('#chapter');
  if (!area || !ch) return;
  const sc = $('#reader-scroll');
  let prevRatio = 0;
  if (sc && keepScroll) {
    const max = sc.scrollHeight - sc.clientHeight;
    prevRatio = max > 0 ? sc.scrollTop / max : 0;
  }
  const mode = S.prefs.mode;
  const examKey = ch.exam || 'cet4';
  const exam = examName(examKey);
  const job = currentJob();
  const jobHere = job && job.book_id === R.bookId;
  const runningThis = jobHere && (job.chapter_progress ? job.chapter_progress.index === R.idx : job.current_chapter === R.idx);
  const runningOther = jobHere && !runningThis && job.current_chapter !== R.idx && (!job.chapter_progress || job.chapter_progress.index !== R.idx);

  // ===== 英文原版书（Gutenberg 等）：直接英文精读，不翻译 =====
  if (ch.lang === 'en' || isOrigBook()) {
    const head = `<header class="chapter-head">
        <div class="ch-eyebrow">英文原版 · Chapter ${R.idx + 1}</div>
        <h1 class="ch-title">${esc(ch.title)}</h1>
        <div class="ch-meta">按「${esc(exam)}」考纲标注超纲词 · 点词看中文释义与英英释义 · 拖选句子看 AI 解析</div>
      </header>`;
    if (!(ch.paragraphs || []).length) {
      area.innerHTML = head + onlineDownloadHtml();
      applyScroll(area, sc, keepScroll, prevRatio);
      maybeStartOnlinePoll();
      return;
    }
    const keys0 = new Set();
    for (const t of ch.paragraphs) for (const p of tokenizeEn(t)) if (p.t === 'w') keys0.add(wordKey(p.s));
    await ensureDict(Array.from(keys0), examKey);
    if (token !== R.renderToken) return;
    let body0 = '';
    ch.paragraphs.forEach((enText, i) => {
      body0 += `<div class="para" data-i="${i}">
        <div class="para-tools"><button class="para-btn" data-act="speak-para" title="朗读这一段">${ic('volume')}</button></div>
        <div class="en-text">${renderEnTokens(enText, examKey)}</div>
      </div>`;
    });
    area.innerHTML = head + body0;
    applyScroll(area, sc, keepScroll, prevRatio);
    return;
  }

  const canClean = effectiveBeyondPolicy() === 'disallow' && !!ch.en && !isOrigBook();
  const head = `<header class="chapter-head">
      <div class="ch-eyebrow">Chapter ${R.idx + 1}</div>
      <h1 class="ch-title">${esc(ch.en_title || ch.title)}</h1>
      ${ch.en_title ? `<div class="ch-sub">${esc(ch.title)}</div>` : ''}
      <div class="ch-meta">考纲：${esc(exam)} · 共 ${ch.paragraphs.length} 段${canClean ? ` <button class="btn small ch-clean-btn" data-act="cleanup-chapter" ${jobHere ? 'disabled' : ''} title="让 AI 对照中文重写本章里的超纲词">清理超纲词</button>` : ''}</div>
    </header>`;

  // 刚从公版书库加入、章节内容还在后台下载
  if (!(ch.paragraphs || []).length) {
    area.innerHTML = head + onlineDownloadHtml();
    applyScroll(area, sc, keepScroll, prevRatio);
    maybeStartOnlinePoll();
    return;
  }

  // 中文原文模式，或者本章还没翻译
  if (mode === 'zh' || !ch.en) {
    let html = head;
    if (mode !== 'zh') {
      html += untranslatedPanelHtml(runningThis, runningOther);
      if (runningThis) html += jobCardHtml(job);
    }
    html += ch.paragraphs.map((p, i) => `<div class="para" data-i="${i}"><div class="zh-text">${esc(p)}</div></div>`).join('');
    area.innerHTML = html;
    applyScroll(area, sc, keepScroll, prevRatio);
    return;
  }

  // 收集生词并查本地词典
  const enList = ch.en;
  const keys = new Set();
  for (const t of enList) {
    if (!t) continue;
    for (const p of tokenizeEn(t)) if (p.t === 'w') keys.add(wordKey(p.s));
  }
  await ensureDict(Array.from(keys), examKey);
  if (token !== R.renderToken) return;

  let missing = 0;
  let body = '';
  ch.paragraphs.forEach((zh, i) => {
    const en = enList[i];
    if (!en) {
      missing++;
      body += `<div class="para-missing">⋯ 第 ${i + 1} 段尚未翻译${runningThis ? '（正在翻译中）' : ''}</div>`;
      return;
    }
    const open = R.zhState.has(i) ? R.zhState.get(i) : (mode === 'bi');
    body += `<div class="para ${open && mode === 'en' ? 'zh-open' : ''}" data-i="${i}">
      <div class="para-tools">
        <button class="para-btn" data-act="toggle-zh" title="${open ? '隐藏中文原文' : '显示中文原文'}">${open && mode === 'en' ? '原' : '译'}</button>
        <button class="para-btn" data-act="speak-para" title="朗读这一段">${ic('volume')}</button>
      </div>
      <div class="en-text">${renderEnTokens(en, examKey)}</div>
      <div class="zh-orig" ${open ? '' : 'hidden'}>${esc(zh)}</div>
    </div>`;
  });

  let top = '';
  if (runningThis) top += jobCardHtml(job);
  else if (missing) {
    top += `<div class="job-card"><div>
      <div class="jc-title">本章还有 ${missing} 段没有翻译</div>
      <div class="jc-sub">${runningOther ? '后台正在翻译其他章节，等它结束后可以继续。' : '点击继续翻译，只补翻缺失的段落。'}</div>
      ${runningOther ? '' : '<button class="btn small primary" data-act="continue-chapter">继续翻译本章</button>'}
    </div></div>`;
  }
  area.innerHTML = head + top + body;
  applyScroll(area, sc, keepScroll, prevRatio);
}

function applyScroll(area, sc, keepScroll, prevRatio) {
  if (!sc) return;
  if (keepScroll) {
    requestAnimationFrame(() => {
      const max = sc.scrollHeight - sc.clientHeight;
      sc.scrollTop = prevRatio * max;
      updateReadProgress();
    });
  } else {
    requestAnimationFrame(updateReadProgress);
  }
}

// ----- 英文分词渲染 -----
function isSentenceStart(text, pos) {
  // text[pos] 是否处于句首：前面是空白或句末标点（可带引号/括号）。
  // 逐字符往回扫，避免每个词都 text.slice(0, pos)（长段落 O(n²)）。
  let j = pos - 1;
  while (j >= 0 && /\s/.test(text[j])) j--;
  if (j < 0) return true;
  while (j >= 0 && `"”’')]`.includes(text[j])) j--;
  return j >= 0 && '.!?…'.includes(text[j]);
}

function tokenizeEn(text) {
  const re = /[A-Za-z]+(?:['’\-][A-Za-z]+)*/g;
  const out = [];
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ t: 'raw', s: text.slice(last, m.index) });
    const atStart = isSentenceStart(text, m.index);
    out.push({ t: 'w', s: m[0], start: m.index, atStart });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ t: 'raw', s: text.slice(last) });
  return out;
}

function wordKey(w) {
  return w.toLowerCase().replace(/’/g, "'").replace(/'s$/, '').replace(/['\-]+$/, '');
}

async function ensureDict(words, examKey) {
  const missing = [];
  const seen = new Set();
  for (const w of words) {
    if (!w || seen.has(w)) continue;
    seen.add(w);
    if (!((examKey + '|' + w) in S.dict)) missing.push(w);
  }
  for (let i = 0; i < missing.length; i += 8000) {
    const res = await api('/api/dict', { words: missing.slice(i, i + 8000), exam: examKey });
    for (const [k, v] of Object.entries(res.words || {})) S.dict[examKey + '|' + k] = v;
  }
}

function renderEnTokens(text, examKey) {
  const parts = tokenizeEn(text);
  // 预计算"下一个单词"：句首大写词如果后面紧跟着另一个大写词（如 Lin Feng），按人名/专名处理，不标超纲
  const nextWord = new Array(parts.length).fill(null);
  let nw = null;
  for (let i = parts.length - 1; i >= 0; i--) {
    nextWord[i] = nw;
    if (parts[i].t === 'w') nw = parts[i];
  }
  let html = '';
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.t === 'raw') { html += esc(p.s); continue; }
    const key = wordKey(p.s);
    const info = S.dict[examKey + '|' + key];
    const cap = /^[A-Z]/.test(p.s);
    const nx = nextWord[i];
    const followsCap = !!(nx && /^[A-Z]/.test(nx.s) && /^\s+$/.test(text.slice(p.start + p.s.length, nx.start)));
    const proper = cap && (!p.atStart || followsCap);
    let cls = 'w';
    let gloss = '';
    if (proper) cls += ' proper';
    else if (info) {
      if (info.level === 'beyond') {
        if (S.prefs.markBeyond !== false) {
          cls += ' beyond';
          if (S.prefs.showGloss !== false && info.gloss) gloss = `<span class="gloss">${esc(info.gloss)}</span>`;
        }
      } else if (info.target) cls += ' target';
    }
    const v = S.vocabMap[key];
    if (v) cls += ' saved saved-' + v.familiarity;
    html += `<span class="${cls}" data-w="${escAttr(key)}" data-off="${p.start}">${esc(p.s)}</span>${gloss}`;
  }
  return html;
}

function sentenceRange(text, start, end) {
  const stop = /[.!?…]["”’')\]]*\s/g;
  let s = 0, m;
  while ((m = stop.exec(text))) {
    if (m.index + m[0].length <= start) s = stop.lastIndex;
    else break;
  }
  stop.lastIndex = end;
  const n = stop.exec(text);
  let e = text.length;
  if (n) e = n.index + n[0].length;
  while (s < e && /\s/.test(text[s])) s++;
  while (e > s && /\s/.test(text[e - 1])) e--;
  return { text: text.slice(s, e), start: s, end: e };
}

function sentenceAround(text, start, end) {
  return sentenceRange(text, start, end).text;
}

function highlightWord(text, word) {
  const e = esc(text);
  if (!word) return e;
  const w = esc(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  try {
    const re = new RegExp('\\b' + w + '(?:s|es|ed|ing|d)?\\b', 'gi');
    return e.replace(re, (m) => `<mark>${m}</mark>`);
  } catch (err) { return e; }
}

// 从句子里的上下文推测词性（规则启发，不用 AI）：只用于在释义里给「本句」那行做标记，
// 结果不确定时宁可不标（见 renderWordPopup 里的唯一命中判断）。
const POS_MODALS = new Set(['can', 'could', 'will', 'would', 'shall', 'should', 'may', 'might', 'must', 'do', 'does', 'did', "can't", "couldn't", "won't", "wouldn't", "shouldn't", "mustn't", "don't", "doesn't", "didn't"]);
const POS_BE = new Set(['am', 'is', 'are', 'was', 'were', 'be', 'been', 'being', "'s", "'re", "'m"]);
const POS_DET = new Set(['a', 'an', 'the', 'this', 'that', 'these', 'those', 'my', 'your', 'his', 'her', 'its', 'our', 'their', 'some', 'any', 'no', 'every', 'each', 'another', 'other', 'such', 'both', 'either', 'neither']);
const POS_DEG = new Set(['very', 'so', 'too', 'quite', 'rather', 'extremely', 'really', 'pretty', 'fairly', 'highly', 'terribly', 'awfully']);
const POS_TO_LEAD = new Set(['want', 'wants', 'wanted', 'decide', 'decided', 'try', 'tries', 'tried', 'refuse', 'refused', 'manage', 'managed', 'plan', 'planned', 'hope', 'hoped', 'expect', 'expected', 'need', 'needs', 'needed', 'able', 'ready', 'eager', 'fail', 'failed', 'learn', 'learned', 'learnt', 'promise', 'promised', 'agree', 'agreed', 'ask', 'asked', 'tell', 'told', 'begin', 'began', 'start', 'started', 'continue', 'continued', 'pretend', 'pretended', 'offer', 'offered', 'choose', 'chose', 'wish', 'wished', 'like', 'love', 'hate', 'prefer', 'used', 'supposed', 'have', 'has', 'had']);

function guessPosFor(sentence, off) {
  const toks = tokenizeEn(sentence).filter((t) => t.t === 'w');
  const k = toks.findIndex((t) => t.start <= off && off < t.start + t.s.length);
  if (k < 0) return null;
  const low = (t) => t.s.toLowerCase().replace(/’/g, "'");
  const w = low(toks[k]);
  const at = (i) => (i >= 0 && i < toks.length ? low(toks[i]) : '');
  let pi = k - 1;
  while (pi >= 0 && /^(?:not|never)$/.test(at(pi))) pi--;
  const prev = at(pi);
  const prev2 = at(pi - 1);
  if (POS_MODALS.has(prev)) return ['verb'];
  if (prev === 'to' && POS_TO_LEAD.has(prev2)) return ['verb'];
  if (POS_DEG.has(prev)) return /^[a-z]{3,}ly$/.test(w) ? ['adv'] : ['adj'];
  if (POS_DET.has(prev)) return ['noun', 'adj'];
  if (POS_BE.has(prev)) return /(?:ed|ing)$/.test(w) ? ['verb', 'adj'] : ['adj', 'verb'];
  if (/^[a-z]{3,}ly$/.test(w)) return ['adv'];
  if (/(?:tion|sion|ment|ness|ity|ance|ence|ship|hood|ism)$/.test(w)) return ['noun'];
  if (/(?:ful|ous|ive|able|ible|less|ical|ic|ish|ary|ant|ent)$/.test(w)) return ['adj'];
  return null;
}

// 弹窗「原句」「英英释义」里的英文词也可以点：渲染成 .w 片段（带句子内偏移）
function renderClickableEn(text, hlStart = -1, hlEnd = -1) {
  const parts = tokenizeEn(text);
  let html = '';
  for (const p of parts) {
    if (p.t === 'raw') { html += esc(p.s); continue; }
    const key = wordKey(p.s);
    const hl = hlStart >= 0 && p.start >= hlStart && p.start < hlEnd;
    html += `<span class="w${hl ? ' hl' : ''}" data-w="${escAttr(key)}" data-off="${p.start}">${esc(p.s)}</span>`;
  }
  return html;
}

// 当前词所在的 2–4 词候选词组（要求词之间只有空格，不跨标点）
function phraseCandidates(sentence, off, len) {
  const toks = tokenizeEn(sentence).filter((t) => t.t === 'w');
  const k = toks.findIndex((t) => t.start <= off && off < t.start + t.s.length);
  if (k < 0) return [];
  const out = [];
  const seen = new Set();
  for (let n = 2; n <= 4; n++) {
    for (let a = Math.max(0, k - n + 1); a <= k; a++) {
      if (a + n > toks.length) break;
      const seg = toks.slice(a, a + n);
      let ok = true;
      for (let j = 0; j + 1 < seg.length; j++) {
        const gap = sentence.slice(seg[j].start + seg[j].s.length, seg[j + 1].start);
        if (!/^\s+$/.test(gap)) { ok = false; break; }
      }
      if (!ok) continue;
      const phrase = seg.map((t) => t.s).join(' ').toLowerCase().replace(/’/g, "'");
      if (seen.has(phrase)) continue;
      seen.add(phrase);
      const start = seg[0].start;
      const end = seg[n - 1].start + seg[n - 1].s.length;
      out.push({ phrase, start, end, words: n, display: sentence.slice(start, end) });
    }
  }
  return out;
}

function blankWord(text, word) {
  const w = String(word || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!w) return esc(text);
  try {
    const re = new RegExp('\\b' + w + '(?:s|es|ed|ing|d)?\\b', 'gi');
    return esc(text).replace(re, '<span class="blank">______</span>');
  } catch (err) { return esc(text); }
}

function saveScroll() {
  if (S.view !== 'reader' || !R.chapter) return;
  const sc = $('#reader-scroll');
  if (!sc) return;
  const max = sc.scrollHeight - sc.clientHeight;
  const ratio = max > 0 ? sc.scrollTop / max : 0;
  api(`/api/book/${R.bookId}/progress`, { chapter: R.idx, scroll: ratio }).catch(() => {});
}

function updateWordDom(key) {
  const v = S.vocabMap[key];
  let spans = [];
  try { spans = $$('.w[data-w="' + CSS.escape(key) + '"]'); } catch (e) { spans = []; }
  spans.forEach((el) => {
    el.classList.remove('saved', 'saved-new', 'saved-fuzzy', 'saved-known');
    if (v) el.classList.add('saved', 'saved-' + v.familiarity);
  });
}

// ----- 单词弹窗 -----
function hidePopup() {
  R.popup = null;
  const pop = $('#word-pop');
  if (pop) { pop.hidden = true; pop.innerHTML = ''; }
}

function showWordPopup(el) {
  if (!R.chapter) return;
  const paraEl = el.closest('.para');
  if (!paraEl) return;
  const i = +paraEl.dataset.i;
  const orig = R.chapter.lang === 'en';
  const enText = orig ? ((R.chapter.paragraphs || [])[i] || '') : ((R.chapter.en || [])[i] || '');
  const zhText = orig ? '' : ((R.chapter.paragraphs || [])[i] || '');
  openWordPopupData({
    key: el.dataset.w,
    display: el.textContent,
    enText,
    start: +(el.dataset.off || 0),
    zhText,
  });
}

function openWordPopupData({ key, display, enText = null, sentence = '', start = 0, zhText = '', isPhrase = false, noPos = false }) {
  const exam = (R.chapter && R.chapter.exam) || 'cet4';
  let sent = sentence, rel = Math.max(0, start);
  if (enText != null) {
    const sr = sentenceRange(enText, start, start + display.length);
    if (sr.text) { sent = sr.text; rel = Math.max(0, start - sr.start); }
    else sent = enText.slice(0, 300);
  } else {
    const sr = sentenceRange(sentence, start, start + display.length);
    if (sr.text) { sent = sr.text; rel = Math.max(0, start - sr.start); }
  }
  const phrase = !!isPhrase || String(key || '').includes(' ');
  const info = S.dict[exam + '|' + key] || null;
  R.popup = {
    kind: 'word', key, display, sentence: sent, relStart: rel, zhText: zhText || '', info,
    isPhrase: phrase, phraseList: [], phraseLoaded: phrase,
    posGuess: phrase || noPos ? null : guessPosFor(sent, rel),
    aiText: '', aiError: '', aiLoading: false,
  };
  const p = R.popup;
  renderWordPopup();
  recordLookup(key, display);
  if (!info) {
    ensureDict([key], exam).then(() => {
      if (R.popup === p) { p.info = S.dict[exam + '|' + key] || null; renderWordPopup(); }
    }).catch(() => {});
  }
  if (!phrase) loadPopupPhrases(p);
}

async function loadPopupPhrases(p) {
  const exam = (R.chapter && R.chapter.exam) || 'cet4';
  const cands = phraseCandidates(p.sentence, p.relStart, p.display.length);
  if (!cands.length) { p.phraseLoaded = true; return; }
  try { await ensureDict(cands.map((c) => c.phrase), exam); } catch (e) { p.phraseLoaded = true; return; }
  const found = [];
  const seen = new Set();
  for (const c of cands) {
    const info = S.dict[exam + '|' + c.phrase];
    if (info && info.found && info.phrase && info.translation && !seen.has(c.phrase)) {
      seen.add(c.phrase);
      found.push(Object.assign({}, c, { info }));
    }
  }
  found.sort((a, b) => b.words - a.words || a.start - b.start);
  p.phraseList = found.slice(0, 6);
  p.phraseLoaded = true;
  if (R.popup === p) renderWordPopup();
}

function recordLookup(word, display) {
  // 记录点词次数（用于「学习统计」，失败不影响阅读）
  api('/api/stats/lookup', { word, display }).catch(() => {});
}

// 拖选多个词 → 「查词组」
async function lookupSelectedPhrase() {
  const ctx = S.selCtx;
  if (!ctx) return;
  const display = (ctx.enText.slice(ctx.start, ctx.end) || S.selText || '').trim();
  if (!display) return;
  const key = display.toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ');
  const exam = (R.chapter && R.chapter.exam) || 'cet4';
  hideChip();
  try { await ensureDict([key], exam); } catch (e) { toast(e.message, 'error'); return; }
  const info = S.dict[exam + '|' + key];
  if (info && info.found && info.translation) {
    openWordPopupData({ key, display, enText: ctx.enText, start: ctx.start, zhText: ctx.zhText, isPhrase: true });
  } else {
    toast(`本地词典没有收录「${display}」这个词组`, 'info');
  }
}

// ----- 词典释义排版：按词性分行（ECDICT 里是字面量 \n 或真实换行） -----
function transLines(text) {
  return String(text || '').replace(/\\r\\n|\\n/g, '\n').replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
}
function posGroupsOf(prefix) {
  const p = String(prefix || '').toLowerCase();
  const out = [];
  if (/(?:^|\s)(?:n|pl)\./.test(p)) out.push('noun');
  if (/(?:^|\s)(?:v|vt|vi|aux)\./.test(p)) out.push('verb');
  if (/(?:^|\s)(?:a|adj)\./.test(p)) out.push('adj');
  if (/(?:^|\s)adv\./.test(p)) out.push('adv');
  if (/(?:^|\s)prep\./.test(p)) out.push('prep');
  if (/(?:^|\s)conj\./.test(p)) out.push('conj');
  if (/(?:^|\s)pron\./.test(p)) out.push('pron');
  if (/(?:^|\s)num\./.test(p)) out.push('num');
  return out;
}
function transHtml(text, fallback = '', hitPos = null) {
  const lines = transLines(text);
  if (!lines.length) return fallback;
  let matched = -1;
  if (hitPos && hitPos.length) {
    const posLineCount = lines.filter((l) => /^(?:[a-z]{1,5}\.\s*)+/i.test(l)).length;
    if (posLineCount > 1) {
      const hits = [];
      lines.forEach((line, idx) => {
        const m = line.match(/^((?:[a-z]{1,5}\.\s*)+)(.+)$/);
        if (!m) return;
        const groups = posGroupsOf(m[1]);
        if (hitPos.some((x) => groups.includes(x))) hits.push(idx);
      });
      // 只有唯一命中时标出来，避免把「可能」当「确定」
      if (hits.length === 1) matched = hits[0];
    }
  }
  return lines.map((line, idx) => {
    const m = line.match(/^((?:[a-z]{1,5}\.\s*)+|\[[^\]]+\]\s*)(.+)$/);
    const hit = idx === matched;
    if (m) return `<div class="tr-line${hit ? ' hit' : ''}"><span class="tr-pos">${esc(m[1].trim())}</span><span class="tr-body">${esc(m[2])}</span>${hit ? '<span class="tr-hit" title="根据句子位置推测">本句</span>' : ''}</div>`;
    return `<div class="tr-line${hit ? ' hit' : ''}"><span class="tr-body">${esc(line)}</span></div>`;
  }).join('');
}
function transOneLine(text) {
  return transLines(text).join('；') || '—';
}

function renderWordPopup() {
  const p = R.popup;
  const pop = $('#word-pop');
  if (!p || p.kind !== 'word') { if (pop) pop.hidden = true; return; }
  const info = p.info || {};
  const isPhrase = !!p.isPhrase || String(p.key || '').includes(' ');
  const vocab = S.vocabMap[p.key];
  const curFam = vocab ? vocab.familiarity : null;
  const examNm = examName(R.chapter ? R.chapter.exam : '');
  const badges = [];
  if (isPhrase) {
    badges.push('<span class="badge">词组</span>');
  } else {
    if (info.level === 'beyond') badges.push('<span class="badge beyond">超纲词</span>');
    if (info.target) badges.push(`<span class="badge target">${esc(examNm)}目标词</span>`);
    (info.tag_names || []).forEach((t) => { if (!(info.target && t === examNm)) badges.push(`<span class="badge">${esc(t)}</span>`); });
  }
  if (vocab) badges.push('<span class="badge ok">已在生词本</span>');
  const trans = info.translation
    ? transHtml(info.translation, '', p.posGuess)
    : '<span class="muted">本地词典没有收录这个词。点下面的「AI 语境解读」看看它在句子里的意思。</span>';
  const phHtml = (!isPhrase && p.phraseList && p.phraseList.length)
    ? `<div class="pop-phrases">
        <div class="ctx-label">相关词组</div>
        <div class="phrase-chips">${p.phraseList.map((ph) => `<button class="phrase-chip" data-phrase="${escAttr(ph.phrase)}" data-off="${ph.start}" data-display="${escAttr(ph.display)}"><span class="pc-word">${esc(ph.display)}</span><span class="pc-tr">${esc(transOneLine(ph.info.translation).slice(0, 32))}</span></button>`).join('')}</div>
      </div>`
    : '';
  const defText = (info.definition || '').replace(/\\n/g, '\n');
  const defHtml = defText
    ? `<details class="pop-def"><summary>英英释义</summary><div class="pop-def-body">${defText.split('\n').filter((l) => l.trim()).map((line) => `<div class="pop-def-line" data-ctx="${escAttr(line)}" data-kind="def">${renderClickableEn(line)}</div>`).join('')}</div></details>`
    : '';
  const sentenceHtml = renderClickableEn(p.sentence, p.relStart, p.relStart + p.display.length);
  const aiHtml = p.aiLoading
    ? '<span class="muted">AI 正在思考…</span>'
    : (p.aiError ? `<span style="color:var(--red)">${esc(p.aiError)}</span>` : esc(p.aiText));
  pop.innerHTML = `
    <button class="icon-btn pop-close" id="pop-close" title="关闭">${ic('x')}</button>
    <div class="pop-word-row">
      <span class="pop-word">${esc(p.display)}</span>
      <button class="icon-btn" data-say="${escAttr(p.key)}" title="朗读">${ic('volume')}</button>
      ${info.lemma ? `<span class="pop-lemma">原形：${esc(info.lemma)}</span>` : ''}
    </div>
    ${info.phonetic ? `<div class="pop-phon">/${esc(info.phonetic)}/</div>` : ''}
    <div class="pop-badges">${badges.join('')}</div>
    <div class="pop-trans">${trans}</div>
    ${phHtml}
    ${defHtml}
    <div class="pop-ctx">
      <div class="ctx-label">原句</div>
      <div class="ctx-en" data-ctx="${escAttr(p.sentence)}" data-kind="sent">${sentenceHtml}</div>
      ${p.zhText ? `<div class="ctx-zh muted">${esc(p.zhText)}</div>` : ''}
    </div>
    <div class="fam-group" data-word="${escAttr(p.key)}">
      <span class="fam-label">熟悉度</span>
      <button data-fam="new" class="${curFam === 'new' ? 'on' : ''}">陌生</button>
      <button data-fam="fuzzy" class="${curFam === 'fuzzy' ? 'on' : ''}">模糊</button>
      <button data-fam="known" class="${curFam === 'known' ? 'on' : ''}">掌握</button>
      ${vocab ? '' : '<span class="hint" style="margin:0 0 0 2px">点一下即加入生词本</span>'}
    </div>
    <button class="btn ai-btn" data-act="ai-word">${ic('sparkles')} AI 语境解读</button>
    <div class="pop-ai" id="pop-ai" ${p.aiLoading || p.aiText || p.aiError ? '' : 'hidden'}>${aiHtml}</div>`;
  pop.hidden = false;
}

async function runWordExplain() {
  const p = R.popup;
  if (!p || p.kind !== 'word') return;
  p.aiLoading = true;
  p.aiError = '';
  p.aiText = '';
  renderWordPopup();
  try {
    const res = await api('/api/explain', { kind: 'word', word: p.key, sentence: p.sentence, exam: (R.chapter && R.chapter.exam) || 'cet4' });
    p.aiText = res.text;
  } catch (e) { p.aiError = e.message; }
  p.aiLoading = false;
  if (R.popup === p) renderWordPopup();
}

function renderSentencePopup() {
  const p = R.popup;
  const pop = $('#word-pop');
  if (!p || p.kind !== 'sentence') { pop.hidden = true; return; }
  const aiHtml = p.aiLoading
    ? '<span class="muted">AI 正在思考…</span>'
    : (p.aiError ? `<span style="color:var(--red)">${esc(p.aiError)}</span>` : esc(p.aiText));
  pop.innerHTML = `
    <button class="icon-btn pop-close" id="pop-close" title="关闭">${ic('x')}</button>
    <div class="pop-badges"><span class="badge target">${ic('sparkles', 12)}&nbsp;AI 句子解析</span></div>
    <div class="pop-sentence">${esc(p.sentence)}</div>
    <div class="pop-ai">${aiHtml}</div>`;
  pop.hidden = false;
}

function showSentencePopup(sentence) {
  R.popup = { kind: 'sentence', sentence, aiText: '', aiError: '', aiLoading: true };
  renderSentencePopup();
  const p = R.popup;
  api('/api/explain', { kind: 'sentence', sentence, exam: (R.chapter && R.chapter.exam) || 'cet4' })
    .then((res) => { p.aiText = res.text; })
    .catch((e) => { p.aiError = e.message; })
    .finally(() => { p.aiLoading = false; if (R.popup === p) renderSentencePopup(); });
}

function onTextSelected() {
  const sel = window.getSelection();
  const chip = $('#sel-chip');
  if (!sel || sel.isCollapsed || !sel.rangeCount) { hideChip(); return; }
  const txt = sel.toString().trim();
  if (txt.length < 2 || txt.length > 350) { hideChip(); return; }
  const node = sel.anchorNode;
  const el = node && (node.nodeType === 1 ? node : node.parentElement);
  if (!el || !el.closest('.para') || !el.closest('#chapter')) { hideChip(); return; }
  const inEn = !!el.closest('.en-text');
  const range = sel.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  const sEl = range.startContainer && (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement);
  const eEl = range.endContainer && (range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement);
  const sw = sEl && sEl.closest ? sEl.closest('.w') : null;
  const ew = eEl && eEl.closest ? eEl.closest('.w') : null;
  const paraEl = el.closest('.para');
  const pi = paraEl && paraEl.dataset.i != null ? +paraEl.dataset.i : -1;
  let selCtx = null;
  if (inEn && paraEl && sw && ew && sw.dataset.off != null && ew.dataset.off != null && sw.closest('.para') === paraEl && ew.closest('.para') === paraEl) {
    const i = +paraEl.dataset.i;
    const orig = R.chapter.lang === 'en';
    const enText = orig ? ((R.chapter.paragraphs || [])[i] || '') : ((R.chapter.en || [])[i] || '');
    const zhText = orig ? '' : ((R.chapter.paragraphs || [])[i] || '');
    const sOff = +sw.dataset.off;
    const eOff = +ew.dataset.off + ew.textContent.length;
    if (enText && eOff > sOff && eOff - sOff <= 200) selCtx = { enText, start: sOff, end: eOff, zhText };
  }
  S.selCtx = selCtx;
  // 记笔记用：无论选的是英文还是中文，都记下对应段落和双语上下文
  let selNote = null;
  if (paraEl && pi >= 0 && R.chapter) {
    const orig = R.chapter.lang === 'en';
    let quoteEn = '';
    let quoteZh = '';
    if (inEn) {
      quoteEn = txt;
      quoteZh = orig ? '' : ((R.chapter.paragraphs || [])[pi] || '');
    } else {
      quoteZh = txt;
      quoteEn = orig ? ((R.chapter.paragraphs || [])[pi] || '') : ((R.chapter.en || [])[pi] || '');
    }
    selNote = { para: pi, lang: inEn ? 'en' : 'zh', text: txt, quoteEn, quoteZh };
  }
  S.selNote = selNote;
  const raw = txt.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '');
  const words = raw ? raw.match(/[A-Za-z]+(?:['’\-][A-Za-z]+)*/g) || [] : [];
  const phraseOk = !!selCtx && words.length >= 2 && words.length <= 5 && /^[A-Za-z][A-Za-z'’\- ]*$/.test(raw);
  const aiOk = inEn && /[A-Za-z]/.test(txt);
  const noteBtn = chip.querySelector('[data-sel-act="note"]');
  const pb = chip.querySelector('[data-sel-act="phrase"]');
  const ab = chip.querySelector('[data-sel-act="ai"]');
  const seps = chip.querySelectorAll('.sel-sep');
  if (noteBtn) noteBtn.hidden = false;
  if (pb) pb.hidden = !phraseOk;
  if (ab) ab.hidden = !aiOk;
  if (seps[0]) seps[0].hidden = !(phraseOk || aiOk);
  if (seps[1]) seps[1].hidden = !(phraseOk && aiOk);
  S.selText = txt;
  chip.hidden = false;
  const cw = chip.offsetWidth || 150;
  chip.style.left = Math.max(8, Math.min(window.innerWidth - cw - 8, rect.left + rect.width / 2 - cw / 2)) + 'px';
  chip.style.top = Math.max(54, rect.top - 42) + 'px';
}

function hideChip() { const chip = $('#sel-chip'); if (chip) chip.hidden = true; }

async function setFamiliarity(key, fam) {
  const p = R.popup;
  const info = (p && p.info) || (R.chapter && S.dict[(R.chapter.exam || 'cet4') + '|' + key]) || {};
  const vocab = S.vocabMap[key];
  const body = {
    action: vocab ? 'update' : 'add',
    word: key,
    familiarity: fam,
    display: p && p.display ? p.display : (vocab && vocab.display) || key,
    phonetic: info.phonetic || (vocab && vocab.phonetic) || '',
    translation: info.translation || (vocab && vocab.translation) || '',
    tags: info.tags || (vocab && vocab.tags) || [],
    tag_names: info.tag_names || (vocab && vocab.tag_names) || [],
    context_en: p && p.sentence ? p.sentence : (vocab && vocab.context_en) || '',
    context_zh: p && p.zhText ? p.zhText.slice(0, 400) : (vocab && vocab.context_zh) || '',
    book_id: R.bookId || '',
    book_title: (R.meta && R.meta.book && R.meta.book.title) || '',
    chapter: R.idx >= 0 ? R.idx : 0,
  };
  try {
    const res = await api('/api/vocab', body);
    S.vocabMap[key] = res.entry;
    const i = S.vocabWords.findIndex((w) => w.word === key);
    if (i >= 0) S.vocabWords[i] = res.entry; else S.vocabWords.push(res.entry);
    updateWordDom(key);
    updateBadges();
    if (R.popup && R.popup.kind === 'word' && R.popup.key === key) renderWordPopup();
    toast(`「${res.entry.display || key}」已标记为「${FAM_NAME[fam]}」`, 'success');
  } catch (e) { toast(e.message, 'error'); }
}

// ---------------- 读书笔记 ----------------
// 轻量 Markdown 渲染（先转义再解析，支持标题 / 粗体 / 斜体 / 代码 / 引用 / 列表 / 链接 / 分隔线 / 代码块）
function mdInline(text) {
  let s = esc(text || '');
  s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  return s;
}

function mdToHtml(src) {
  const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
  let html = '';
  let inCode = false;
  let codeBuf = [];
  let listType = '';
  const closeList = () => { if (listType) { html += `</${listType}>`; listType = ''; } };
  for (const line of lines) {
    if (/^```/.test(line.trim())) {
      if (inCode) {
        html += `<pre class="md-code"><code>${esc(codeBuf.join('\n'))}</code></pre>`;
        codeBuf = [];
        inCode = false;
      } else { closeList(); inCode = true; codeBuf = []; }
      continue;
    }
    if (inCode) { codeBuf.push(line); continue; }
    const t = line.trim();
    if (!t) { closeList(); continue; }
    let m;
    if ((m = t.match(/^(#{1,4})\s+(.+)$/))) {
      closeList();
      const lv = Math.min(4, m[1].length) + 1;
      html += `<h${lv} class="md-h">${mdInline(m[2])}</h${lv}>`;
      continue;
    }
    if (/^>\s?/.test(t)) { closeList(); html += `<blockquote class="md-quote">${mdInline(t.replace(/^>\s?/, ''))}</blockquote>`; continue; }
    if (/^[-*+]\s+/.test(t)) {
      if (listType !== 'ul') { closeList(); html += '<ul class="md-list">'; listType = 'ul'; }
      html += `<li>${mdInline(t.replace(/^[-*+]\s+/, ''))}</li>`;
      continue;
    }
    if (/^\d+[.)]\s+/.test(t)) {
      if (listType !== 'ol') { closeList(); html += '<ol class="md-list">'; listType = 'ol'; }
      html += `<li>${mdInline(t.replace(/^\d+[.)]\s+/, ''))}</li>`;
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(t)) { closeList(); html += '<hr class="md-hr">'; continue; }
    closeList();
    html += `<p class="md-p">${mdInline(t)}</p>`;
  }
  if (inCode) html += `<pre class="md-code"><code>${esc(codeBuf.join('\n'))}</code></pre>`;
  closeList();
  return html || '<span class="muted">（空）</span>';
}

function findNote(id) {
  return ((S.notes && S.notes.items) || []).find((x) => x.id === id) || null;
}

async function showNotes(tab) {
  S.view = 'notes';
  S.notesTab = tab === 'books' ? 'books' : 'excerpts';
  updateNav();
  hidePopup();
  closeReview();
  setTitlebar('读书笔记');
  try {
    const res = await api('/api/notes');
    S.notes = {
      items: Array.isArray(res.items) ? res.items : [],
      book_notes: Array.isArray(res.book_notes) ? res.book_notes : [],
      books: Array.isArray(res.books) ? res.books : [],
    };
  } catch (e) {
    S.notes = { items: [], book_notes: [], books: [] };
    toast(e.message, 'error');
  }
  renderNotes();
}

function noteCardHtml(ent) {
  const quote = ent.quote_en || ent.quote_zh || '';
  const other = ent.quote_en && ent.quote_zh ? ent.quote_zh : '';
  const loc = ent.chapter_title ? `第 ${(ent.chapter || 0) + 1} 章 · ${esc(ent.chapter_title)}` : `第 ${(ent.chapter || 0) + 1} 章`;
  return `<div class="note-card" data-nid="${escAttr(ent.id)}">
    <div class="nc-head">
      <span class="nc-book">《${esc(ent.book_title || '未知书籍')}》 · ${loc} · ${timeAgo(ent.updated_at || ent.created_at)}</span>
      <span class="nc-actions">
        ${ent.book_id ? `<button class="btn small" data-act="note-jump" data-nid="${escAttr(ent.id)}">回到原文</button>` : ''}
        <button class="btn small" data-act="note-edit" data-nid="${escAttr(ent.id)}">编辑</button>
        <button class="icon-btn" data-act="note-del" data-nid="${escAttr(ent.id)}" title="删除笔记">${ic('trash')}</button>
      </span>
    </div>
    ${quote ? `<blockquote class="nc-quote">${esc(quote)}${other ? `<div class="nc-quote-zh">${esc(other)}</div>` : ''}</blockquote>` : ''}
    <div class="md-body">${ent.note ? mdToHtml(ent.note) : '<span class="muted">（没有写想法）</span>'}</div>
  </div>`;
}

function bookNoteCardHtml(x) {
  const bn = x.note;
  return `<div class="note-card book-note-card" data-bid="${escAttr(x.id)}">
    <div class="nc-head">
      <span class="nc-book">${esc(x.title || '（未命名）')}${bn ? ` · ${timeAgo(bn.updated_at)}` : ''}</span>
      <span class="nc-actions">
        <button class="btn small" data-act="booknote-edit" data-bid="${escAttr(x.id)}" data-title="${escAttr(x.title || '')}">${bn ? '编辑书评' : '写书评'}</button>
        ${bn ? `<button class="icon-btn" data-act="booknote-del" data-bid="${escAttr(x.id)}" title="删除书评">${ic('trash')}</button>` : ''}
      </span>
    </div>
    ${bn ? `<div class="md-body">${mdToHtml(bn.content)}</div>` : '<div class="muted" style="margin-top:8px;font-size:13px">还没有写这本书的总笔记</div>'}
  </div>`;
}

function renderNotes() {
  const n = S.notes || { items: [], book_notes: [], books: [] };
  const tab = S.notesTab === 'books' ? 'books' : 'excerpts';
  $('#app').innerHTML = `<main class="page"><div class="page-inner">
    <div class="page-head">
      <div><h1>读书笔记 <span class="muted">摘录 ${n.items.length} 条 · 书评 ${n.book_notes.length} 篇</span></h1></div>
      <div class="vocab-tools">
        <div class="chips" id="notes-tabs">
          <button class="chip ${tab === 'excerpts' ? 'on' : ''}" data-notes-tab="excerpts">摘录笔记 ${n.items.length}</button>
          <button class="chip ${tab === 'books' ? 'on' : ''}" data-notes-tab="books">书评笔记 ${n.book_notes.length}</button>
        </div>
      </div>
    </div>
    <div class="notes-tools">
      <input id="notes-search" class="notes-search" type="search" placeholder="搜索笔记、摘录或书名…" value="${escAttr(S.notesQuery || '')}">
      ${tab === 'excerpts' ? `<select id="notes-book-filter" class="notes-select"><option value="">全部书籍</option>${n.books.map((b) => `<option value="${escAttr(b.id)}" ${S.notesBookFilter === b.id ? 'selected' : ''}>${esc(b.title)}</option>`).join('')}</select>` : ''}
    </div>
    <div id="notes-list"></div>
  </div></main>`;
  const si = $('#notes-search');
  if (si) si.addEventListener('input', () => { S.notesQuery = si.value; renderNotesList(); });
  const bf = $('#notes-book-filter');
  if (bf) bf.addEventListener('change', () => { S.notesBookFilter = bf.value; renderNotesList(); });
  renderNotesList();
}

function renderNotesList() {
  const root = $('#notes-list');
  if (!root) return;
  const n = S.notes || { items: [], book_notes: [], books: [] };
  const q = (S.notesQuery || '').trim().toLowerCase();
  if (S.notesTab === 'books') {
    const map = new Map();
    n.books.forEach((b) => map.set(b.id, { id: b.id, title: b.title, note: null }));
    n.book_notes.forEach((bn) => {
      const cur = map.get(bn.book_id) || { id: bn.book_id, title: bn.book_title || '未知书籍', note: null };
      cur.note = bn;
      map.set(bn.book_id, cur);
    });
    let list = Array.from(map.values());
    if (q) list = list.filter((x) => (x.title || '').toLowerCase().includes(q) || ((x.note && x.note.content) || '').toLowerCase().includes(q));
    if (!list.length) { root.innerHTML = '<div class="empty">没有匹配的书评笔记</div>'; return; }
    root.innerHTML = `<div class="booknote-list">${list.map(bookNoteCardHtml).join('')}</div>`;
    return;
  }
  let items = n.items.slice();
  if (S.notesBookFilter) items = items.filter((x) => x.book_id === S.notesBookFilter);
  if (q) items = items.filter((x) => [x.note, x.quote_en, x.quote_zh, x.book_title, x.chapter_title].some((s) => String(s || '').toLowerCase().includes(q)));
  if (!n.items.length) { root.innerHTML = '<div class="empty">还没有摘录笔记<br>阅读时拖选一句话，点浮动按钮里的「记笔记」就可以记下来</div>'; return; }
  if (!items.length) { root.innerHTML = '<div class="empty">没有匹配的笔记</div>'; return; }
  root.innerHTML = `<div class="note-list">${items.map(noteCardHtml).join('')}</div>`;
}

function openNoteEditor(ent, draft) {
  const editing = !!ent;
  const data = editing ? ent : (draft || {});
  const quoteEn = data.quote_en || '';
  const quoteZh = data.quote_zh || '';
  const loc = `《${esc(data.book_title || '未知书籍')}》 · 第 ${(data.chapter || 0) + 1} 章${data.chapter_title ? ` · ${esc(data.chapter_title)}` : ''}`;
  $('#modal-root').innerHTML = `
  <div class="modal-mask" id="modal-mask">
    <div class="modal modal-wide">
      <div class="modal-head"><h3>${editing ? '编辑笔记' : '记笔记'}</h3><button class="icon-btn" id="note-x" title="关闭">${ic('x')}</button></div>
      <div class="modal-body">
        <div class="note-src">${loc}</div>
        ${quoteEn || quoteZh ? `<blockquote class="nc-quote">${esc(quoteEn || quoteZh)}${quoteEn && quoteZh ? `<div class="nc-quote-zh">${esc(quoteZh)}</div>` : ''}</blockquote>` : ''}
        <label class="field"><span>想法 <span class="sub">支持 Markdown：**粗体**、*斜体*、- 列表、> 引用、# 标题、\`代码\`、[链接](https://…)</span></span>
          <textarea id="note-text" class="note-area" placeholder="写下你的想法…">${esc(data.note || '')}</textarea>
        </label>
        <div class="md-body note-preview" id="note-preview"></div>
      </div>
      <div class="modal-foot">
        ${editing ? `<button class="btn ghost danger" id="note-del">删除</button>` : ''}
        <span style="flex:1"></span>
        <button class="btn ghost" id="note-cancel">取消</button>
        <button class="btn primary" id="note-save">保存笔记</button>
      </div>
    </div>
  </div>`;
  const close = () => { $('#modal-root').innerHTML = ''; };
  const ta = $('#note-text');
  const pv = $('#note-preview');
  const sync = () => { pv.innerHTML = ta.value.trim() ? mdToHtml(ta.value) : '<span class="muted">预览区</span>'; };
  ta.addEventListener('input', sync);
  sync();
  $('#note-x').onclick = close;
  $('#note-cancel').onclick = close;
  $('#modal-mask').addEventListener('mousedown', (e) => { if (e.target.id === 'modal-mask') close(); });
  $('#note-save').onclick = async () => {
    try {
      if (editing) {
        await api('/api/notes', { action: 'update', id: ent.id, note: ta.value });
      } else {
        await api('/api/notes', {
          action: 'add', book_id: data.book_id || '', book_title: data.book_title || '',
          chapter: data.chapter || 0, chapter_title: data.chapter_title || '', para: data.para || 0,
          quote_en: quoteEn, quote_zh: quoteZh, note: ta.value,
        });
      }
      close();
      toast('笔记已保存', 'success');
      if (S.view === 'notes') await showNotes(S.notesTab);
    } catch (e) { toast(e.message, 'error'); }
  };
  const del = $('#note-del');
  if (del) del.onclick = async () => {
    if (!confirm('确定删除这条笔记吗？')) return;
    try {
      await api('/api/notes', { action: 'delete', id: ent.id });
      close();
      toast('笔记已删除');
      if (S.view === 'notes') await showNotes(S.notesTab);
    } catch (e) { toast(e.message, 'error'); }
  };
  ta.focus();
}

function openNoteEditorFromSelection() {
  const n = S.selNote;
  if (!n) { toast('请先选中一段文字', 'error'); return; }
  const book = (R.meta && R.meta.book) || {};
  openNoteEditor(null, {
    book_id: R.bookId || '',
    book_title: book.title || '',
    chapter: R.idx >= 0 ? R.idx : 0,
    chapter_title: R.chapter ? (R.chapter.title || '') : '',
    para: n.para >= 0 ? n.para : 0,
    quote_en: n.quoteEn || '',
    quote_zh: n.quoteZh || '',
    note: '',
  });
}

function openBookNoteEditor(bookId, title) {
  const n = S.notes || { book_notes: [], books: [] };
  const existing = (n.book_notes || []).find((x) => x.book_id === bookId);
  const bookTitle = title || (existing && existing.book_title) || '';
  $('#modal-root').innerHTML = `
  <div class="modal-mask" id="modal-mask">
    <div class="modal modal-wide">
      <div class="modal-head"><h3>书评 · ${esc(bookTitle)}</h3><button class="icon-btn" id="bn-x" title="关闭">${ic('x')}</button></div>
      <div class="modal-body">
        <label class="field"><span>这本书的总笔记 <span class="sub">支持 Markdown</span></span>
          <textarea id="bn-text" class="note-area" placeholder="读完这本书的感想、人物、结构…">${esc((existing && existing.content) || '')}</textarea>
        </label>
        <div class="md-body note-preview" id="bn-preview"></div>
      </div>
      <div class="modal-foot">
        ${existing ? '<button class="btn ghost danger" id="bn-del">删除书评</button>' : ''}
        <span style="flex:1"></span>
        <button class="btn ghost" id="bn-cancel">取消</button>
        <button class="btn primary" id="bn-save">保存书评</button>
      </div>
    </div>
  </div>`;
  const close = () => { $('#modal-root').innerHTML = ''; };
  const ta = $('#bn-text');
  const pv = $('#bn-preview');
  const sync = () => { pv.innerHTML = ta.value.trim() ? mdToHtml(ta.value) : '<span class="muted">预览区</span>'; };
  ta.addEventListener('input', sync);
  sync();
  $('#bn-x').onclick = close;
  $('#bn-cancel').onclick = close;
  $('#modal-mask').addEventListener('mousedown', (e) => { if (e.target.id === 'modal-mask') close(); });
  $('#bn-save').onclick = async () => {
    try {
      await api('/api/notes', { action: 'save_book', book_id: bookId, book_title: bookTitle, content: ta.value });
      close();
      toast('书评已保存', 'success');
      if (S.view === 'notes') await showNotes(S.notesTab);
    } catch (e) { toast(e.message, 'error'); }
  };
  const del = $('#bn-del');
  if (del) del.onclick = async () => {
    if (!confirm('确定删除这本书的书评吗？')) return;
    try {
      await api('/api/notes', { action: 'delete_book', book_id: bookId });
      close();
      toast('书评已删除');
      if (S.view === 'notes') await showNotes(S.notesTab);
    } catch (e) { toast(e.message, 'error'); }
  };
  ta.focus();
}

async function jumpToNote(id) {
  const ent = findNote(id);
  if (!ent) return;
  if (!ent.book_id) { toast('这条笔记没有关联书籍'); return; }
  const ch = Math.max(0, ent.chapter || 0);
  S.pendingJump = { bookId: ent.book_id, chapter: ch, para: Math.max(0, ent.para || 0) };
  const target = `#/book/${ent.book_id}/${ch}`;
  if (location.hash === target) route(); else location.hash = target;
}

async function deleteNoteById(id) {
  if (!confirm('确定删除这条笔记吗？')) return;
  try {
    await api('/api/notes', { action: 'delete', id });
    toast('笔记已删除');
    await showNotes(S.notesTab);
  } catch (e) { toast(e.message, 'error'); }
}

async function deleteBookNote(bookId) {
  if (!confirm('确定删除这本书的书评吗？')) return;
  try {
    await api('/api/notes', { action: 'delete_book', book_id: bookId });
    toast('书评已删除');
    await showNotes(S.notesTab);
  } catch (e) { toast(e.message, 'error'); }
}

// ---------------- 生词本 ----------------
// ---------------- 首页（阅读总览 + 学习统计 + 公版书库搜索） ----------------
function greeting() {
  const h = new Date().getHours();
  if (h < 5) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 13) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

function formatDuration(sec) {
  sec = Math.max(0, Math.round(Number(sec) || 0));
  if (sec < 60) return sec + ' 秒';
  const m = Math.floor(sec / 60);
  if (m < 60) return m + ' 分钟';
  return Math.floor(m / 60) + ' 小时 ' + (m % 60) + ' 分钟';
}

async function refreshHomeData() {
  try { await refreshState(); } catch (e) { /* ignore */ }
  try { S.stats = await api('/api/stats'); } catch (e) { /* 保留旧数据 */ }
}

async function showHome(tab) {
  S.view = 'home';
  S.homeTab = tab === 'stats' ? 'stats' : 'overview';
  updateNav();
  hidePopup();
  hideChip();
  closeReview();
  S.onlineResults = null;
  S.onlineQuery = '';
  setTitlebar(S.homeTab === 'stats' ? '首页 · 学习统计' : '首页');
  await refreshHomeData();
  renderHome();
}

function renderHome() {
  const st = S.state;
  if (!st) { $('#app').innerHTML = '<main class="page"><div class="page-inner"><div class="empty">加载失败，请刷新页面重试。</div></div></main>'; return; }
  const books = st.books || [];
  const cfg = st.config || {};
  const svcs = cfg.services || [];
  const tabs = `<div class="page-tabs">
    <a href="#/home/overview" class="${S.homeTab === 'overview' ? 'on' : ''}">${ic('home', 15)}阅读总览</a>
    <a href="#/home/stats" class="${S.homeTab === 'stats' ? 'on' : ''}">${ic('chart', 15)}学习统计</a>
  </div>`;
  const src = S.onlineSource || 'all';
  const search = `<div class="home-search">
    <div class="search-bar hs-bar">
      <span class="sb-ic">${ic('search')}</span>
      <input id="online-search" type="text" placeholder="搜索公版书库：中文古典（维基文库）· 英文原版（Project Gutenberg）…" value="${escAttr(S.onlineQuery || '')}" autocomplete="off" spellcheck="false">
      <button class="btn primary small" id="online-search-btn">搜索</button>
    </div>
    <div class="hs-sources">
      <span class="hs-hint">只收录公版 / 开放许可作品：维基文库（中文古典，加入后可翻译精读）· Project Gutenberg（英文原版，直接精读）</span>
      <div class="src-chips">
        <button class="src-chip ${src === 'all' ? 'on' : ''}" data-osrc="all">全部</button>
        <button class="src-chip ${src === 'wikisource' ? 'on' : ''}" data-osrc="wikisource">维基文库 · 中文古典</button>
        <button class="src-chip ${src === 'gutenberg' ? 'on' : ''}" data-osrc="gutenberg">Project Gutenberg · 英文原版</button>
      </div>
    </div>
    <div id="online-results" hidden></div>
  </div>`;
  const body = S.homeTab === 'overview' ? homeOverviewHtml(st, S.stats, books) : homeStatsHtml(S.stats);
  $('#app').innerHTML = `<main class="page"><div class="page-inner home">
    <div class="home-head">
      <div>
        <h1>${greeting()}，今天也读一点</h1>
        <div class="lib-sub">看小说学英语 · 读过的每一分钟和点过的每个词都会记下来</div>
      </div>
      <div class="lib-stats">
        <span class="stat-chip">模型服务 <b>${esc(svcs.length ? (cfg.active || svcs[0]).name : '未配置')}</b></span>
        <span class="stat-chip">考纲 <b>${esc(examName(cfg.exam))}</b></span>
      </div>
    </div>
    ${search}
    ${tabs}
    <div id="home-body">${body}</div>
  </div></main>`;
  bindHomeEvents();
  if (S.onlineQuery && S.onlineResults) renderOnlineResults();
  else if (S.onlineQuery) runOnlineSearch();
}

function bindHomeEvents() {
  const inp = $('#online-search');
  if (inp) inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runOnlineSearch(); } });
  const btn = $('#online-search-btn');
  if (btn) btn.onclick = runOnlineSearch;
}

function homeOverviewHtml(st, stats, books) {
  const v = (stats && stats.vocab) || {};
  const rd = (stats && stats.reading) || { total: 0, today: 0, daily: [], books: [] };
  const reading = books.filter((b) => b.last_read_at > 0).sort((a, b) => b.last_read_at - a.last_read_at);
  const recent = reading.length ? reading : books.slice().sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
  const cont = recent.slice(0, 3);
  const contHtml = cont.length ? `<div class="cont-grid">${cont.map((b) => {
    const pct = b.chapter_count ? Math.min(100, Math.round(((b.last_chapter + 1) / b.chapter_count) * 100)) : 0;
    const rdBook = (rd.books || []).find((x) => x.book_id === b.id);
    const readDoneHome = b.last_read_at ? Math.min(b.chapter_count || 0, (b.last_chapter || 0) + 1) : 0;
    const sub = b.lang === 'en' ? (rdBook && rdBook.seconds ? `已读 ${formatDuration(rdBook.seconds)}` : `已读 ${readDoneHome}/${b.chapter_count} 章`) : `已读 ${readDoneHome}/${b.chapter_count} 章`;
    return `<div class="cont-card" data-cont-id="${b.id}" data-cont-ch="${b.last_chapter || 0}" role="button" tabindex="0">
      ${bookCoverHtml(b)}
      <div class="cont-main">
        <div class="cont-title" title="${escAttr(b.title)}">${esc(b.title)}</div>
        <div class="cont-meta">第 ${(b.last_chapter || 0) + 1} / ${b.chapter_count} 章 · ${b.lang === 'en' ? '<span class="tag orig">英文原版</span>' : `<span class="tag">${esc(examName(b.exam))}</span>`}</div>
        <div class="progress-line"><div class="bar"><i style="width:${pct}%"></i></div><span>${sub}</span></div>
        <div class="cont-actions"><span class="btn primary small">${b.last_read_at ? '继续阅读' : '开始阅读'} ${ic('chevR')}</span></div>
      </div>
    </div>`;
  }).join('')}</div>` : '<div class="empty cont-empty">书架还是空的<br>到「书库」导入本地书籍，或在上面的搜索框里搜公版书库（维基文库 / Project Gutenberg）</div>';
  const totalCh = books.reduce((a, b) => a + (b.chapter_count || 0), 0);
  const rdDaily = (rd.daily || []).slice(-7);
  const rdMax = Math.max(1, ...rdDaily.map((d) => d.seconds || 0));
  const rdMini = (rd.total > 0) ? `<div class="rd-mini" title="最近 7 天阅读时长">${rdDaily.map((d) => {
    const [, m, dd] = d.date.split('-');
    return `<div class="rd-col" title="${d.date}：${formatDuration(d.seconds || 0)}"><i style="height:${Math.max(6, Math.round(((d.seconds || 0) / rdMax) * 100))}%" class="${d.seconds ? '' : 'zero'}"></i><span>${Number(dd)}</span></div>`;
  }).join('')}</div>` : '';
  return `
    <div class="stats-grid">
      <div class="stat-card"><div class="sc-top"><span class="sc-label">藏书</span><span class="sc-ic">${ic('book')}</span></div><div class="sc-num">${books.length}<span>本</span></div><div class="sc-sub">共 ${totalCh} 章</div></div>
      <div class="stat-card"><div class="sc-top"><span class="sc-label">阅读时长</span><span class="sc-ic">${ic('clock')}</span></div><div class="sc-num small">${esc(formatDuration(rd.total || 0))}</div><div class="sc-sub">今日 ${esc(formatDuration(rd.today || 0))} · 连续学习 <b>${(stats && stats.streak_days) || 0}</b> 天</div></div>
      <div class="stat-card"><div class="sc-top"><span class="sc-label">累计点词</span><span class="sc-ic">${ic('search')}</span></div><div class="sc-num">${(stats && stats.total_clicks) || 0}<span>次</span></div><div class="sc-sub">查过 ${(stats && stats.unique_words) || 0} 个不同的词</div></div>
      <div class="stat-card"><div class="sc-top"><span class="sc-label">生词本</span><span class="sc-ic">${ic('bookmark')}</span></div><div class="sc-num">${v.total || 0}<span>个</span></div><div class="sc-sub">陌生 ${v.new || 0} · 模糊 ${v.fuzzy || 0} · 掌握 ${v.known || 0}</div></div>
    </div>
    ${rdMini ? `<section class="card rd-card"><h2>${ic('clock')} 最近 7 天阅读时长 <span class="sub">今天 ${esc(formatDuration(rd.today || 0))}，累计 ${esc(formatDuration(rd.total || 0))}</span></h2>${rdMini}</section>` : ''}
    <div class="home-section-head"><h2>${reading.length ? '继续阅读' : '最近添加'}</h2><a class="link" href="#/library">全部书籍 ${ic('chevR')}</a></div>
    ${contHtml}
    <div class="home-section-head"><h2>快捷入口</h2></div>
    <div class="quick-row">
      <a class="quick-card" href="#/library">${ic('upload')}<b>导入书籍</b><span>本地文件 / 粘贴文本 / 网页链接</span></a>
      <button class="quick-card" data-act="focus-online-search">${ic('globe')}<b>搜索公版书库</b><span>维基文库 · Project Gutenberg</span></button>
      <a class="quick-card" href="#/vocab">${ic('bookmark')}<b>复习生词</b><span>${v.total ? `还有 ${Math.max(0, (v.total || 0) - (v.known || 0))} 个没掌握` : '生词本还是空的'}</span></a>
      <a class="quick-card" href="#/home/stats">${ic('chart')}<b>学习统计</b><span>点词次数与排行、最近查过的词</span></a>
    </div>`;
}

function topRowHtml(e, i, maxCount) {
  const pct = maxCount ? Math.max(4, Math.round((e.count / maxCount) * 100)) : 0;
  return `<div class="rank-item top-row">
      <span class="rank-no ${i < 3 ? 'top' : ''}">${i + 1}</span>
      <div class="rank-main">
        <div class="rank-word">${esc(e.display || e.word)} ${e.phonetic ? `<span class="rank-phon">/${esc(e.phonetic)}/</span>` : ''}</div>
        <div class="rank-trans">${esc(transOneLine(e.translation))}</div>
        <div class="rank-bar"><i style="width:${pct}%"></i></div>
      </div>
      <span class="rank-badge ${e.saved ? 'fam-' + (e.familiarity || 'new') : 'none'}">${e.saved ? '生词本 · ' + FAM_NAME[e.familiarity || 'new'] : '未收藏'}</span>
      <div class="rank-side"><div class="rank-count">${e.count} 次</div><div class="rank-time">${timeAgo(e.last)}</div></div>
    </div>`;
}

function recentRowHtml(e) {
  return `<div class="rank-item">
      <div class="rank-main">
        <div class="rank-word">${esc(e.display || e.word)} ${e.phonetic ? `<span class="rank-phon">/${esc(e.phonetic)}/</span>` : ''}</div>
        <div class="rank-trans">${esc(transOneLine(e.translation))}</div>
      </div>
      <span class="rank-badge ${e.saved ? 'fam-' + (e.familiarity || 'new') : 'none'}">${e.saved ? '生词本 · ' + FAM_NAME[e.familiarity || 'new'] : '未收藏'}</span>
      <div class="rank-side"><div class="rank-count">${e.count} 次</div><div class="rank-time">${timeAgo(e.last)}</div></div>
    </div>`;
}

function homeStatsHtml(stats) {
  if (!stats) return '<div class="empty">读取统计失败，请稍后重试。</div>';
  const v = stats.vocab || {};
  const maxDay = Math.max(1, ...stats.daily.map((d) => d.clicks));
  const chart = stats.daily.map((d, i) => {
    const h = Math.round((d.clicks / maxDay) * 100);
    const [, m, dd] = d.date.split('-');
    const showLbl = i === stats.daily.length - 1 || i % 2 === 0;
    const tip = `${d.date}：点词 ${d.clicks} 次${d.seconds ? ` · 阅读 ${formatDuration(d.seconds)}` : ''}${d.added ? ` · 新增生词 ${d.added} 个` : ''}`;
    return `<div class="bar-col" title="${tip}">
       <div class="bar-val">${d.clicks || ''}</div>
       <div class="bar-track"><div class="bar-fill ${d.clicks ? '' : 'zero'}" style="height:${d.clicks ? Math.max(7, h) : 3}%"></div></div>
       <div class="bar-lbl">${showLbl ? `${Number(m)}-${Number(dd)}` : ''}</div>
     </div>`;
  }).join('');
  const range = S.statsRange || 'all';
  const rangeLabel = { all: '全部', '30d': '近 30 天', '7d': '近 7 天' };
  const top = stats.top || { all: stats.top_words || [] };
  const rangeList = top[range] || [];
  const maxCnt = rangeList.length ? rangeList[0].count : 1;
  const shown = S.statsExpand ? rangeList : rangeList.slice(0, 10);
  const emptyTop = range === 'all'
    ? '还没有查询记录<br>阅读英文时点一下单词，这里就会开始统计'
    : `近 ${range === '7d' ? '7' : '30'} 天没有点词记录`;
  const topHtml = shown.length
    ? shown.map((e, i) => topRowHtml(e, i, maxCnt)).join('')
    : `<div class="rank-empty">${emptyTop}</div>`;
  return `
    <div class="stats-grid">
      <div class="stat-card"><div class="sc-top"><span class="sc-label">累计点词次数</span><span class="sc-ic">${ic('clock')}</span></div><div class="sc-num">${stats.total_clicks || 0}<span>次</span></div><div class="sc-sub">今天 ${stats.today_clicks || 0} 次</div></div>
      <div class="stat-card"><div class="sc-top"><span class="sc-label">查过的不同单词</span><span class="sc-ic">${ic('book')}</span></div><div class="sc-num">${stats.unique_words || 0}<span>个</span></div><div class="sc-sub">连续学习 <b>${stats.streak_days || 0}</b> 天</div></div>
      <div class="stat-card"><div class="sc-top"><span class="sc-label">生词本</span><span class="sc-ic">${ic('bookmark')}</span></div><div class="sc-num">${v.total || 0}<span>个</span></div><div class="sc-sub">陌生 ${v.new || 0} · 模糊 ${v.fuzzy || 0} · 掌握 ${v.known || 0}</div></div>
      <div class="stat-card"><div class="sc-top"><span class="sc-label">近 7 天新增</span><span class="sc-ic">${ic('flame')}</span></div><div class="sc-num">${v.added_7d || 0}<span>个</span></div><div class="sc-sub">今天 ${v.added_today || 0} 个 · 复习过 ${v.reviewed || 0} 个</div></div>
    </div>
    <section class="card chart-card">
      <h2>每日点词次数 <span class="sub">柱顶数字是当天点击次数；鼠标悬停可看当天点词、阅读时长与新增生词</span></h2>
      <div class="chart" id="click-chart">${chart}</div>
    </section>
    <div class="stats-cols">
      <section class="card">
        <div class="card-head-row">
          <h2>${ic('flame')} 点击最多的词</h2>
          <div class="chips range-chips" id="stats-range">
            ${['7d', '30d', 'all'].map((k) => `<button class="chip ${range === k ? 'on' : ''}" data-range="${k}">${rangeLabel[k]}</button>`).join('')}
          </div>
        </div>
        <div class="rank-list" id="rank-top">${topHtml}</div>
        ${rangeList.length > 10 ? `<button class="btn ghost small rank-more" data-act="stats-expand">${S.statsExpand ? '收起' : `展开全部（共 ${rangeList.length} 个词）`}</button>` : ''}
      </section>
      <section class="card">
        <div class="card-head-row"><h2>${ic('clock')} 最近查过的词</h2></div>
        <div class="rank-list" id="rank-recent">${stats.recent.length ? stats.recent.map((e) => recentRowHtml(e)).join('') : '<div class="rank-empty">还没有查询记录<br>阅读英文时点一下单词，这里就会开始统计</div>'}</div>
      </section>
    </div>`;
}

// ----- 公版书库搜索（维基文库 / Project Gutenberg） -----
let onlineSeq = 0;

async function runOnlineSearch() {
  const input = $('#online-search');
  const box = $('#online-results');
  if (!input || !box) return;
  const q = input.value.trim();
  S.onlineQuery = q;
  if (!q) { S.onlineResults = null; box.hidden = true; box.innerHTML = ''; return; }
  const seq = ++onlineSeq;
  box.hidden = false;
  box.innerHTML = '<div class="search-loading"><span class="spinner tiny"></span> 正在搜索公版书库（维基文库 · Project Gutenberg）…</div>';
  try {
    const res = await api('/api/online/search', { query: q, source: S.onlineSource || 'all' });
    if (seq !== onlineSeq) return;
    S.onlineResults = res;
    renderOnlineResults();
  } catch (e) {
    if (seq !== onlineSeq) return;
    S.onlineResults = null;
    box.innerHTML = `<div class="empty">搜索失败：${esc(e.message)}</div>`;
  }
}

function renderOnlineResults() {
  const box = $('#online-results');
  const res = S.onlineResults;
  if (!box || !res) return;
  box.hidden = false;
  const errors = res.errors || {};
  const errHtml = Object.entries(errors).map(([k, v]) => `<div class="online-err">⚠ ${k === 'wikisource' ? '维基文库' : 'Project Gutenberg'} 暂时搜不了：${esc(v)}（检查一下网络或系统代理）</div>`).join('');
  const list = res.results || [];
  if (!list.length) {
    box.innerHTML = `${errHtml}<div class="empty">没有搜到「${esc(res.query)}」相关的公版书<br><span class="muted" style="font-size:12.5px">换个关键词试试：中文古典用简体/繁体都行（如 红楼梦、西遊記），英文原版用英文搜（如 pride and prejudice）</span></div>`;
    return;
  }
  box.innerHTML = `${errHtml}
    <div class="search-meta">公版书库「${esc(res.query)}」找到 <b>${list.length}</b> 本<span class="muted"> · 点「加入书库」：中文古典按考纲翻译精读，英文原版直接精读</span></div>
    <div class="online-list">${list.map((r, i) => `<div class="online-item" data-oi="${i}">
        <span class="ol-src ${r.source}">${r.source === 'wikisource' ? '维基文库' : 'Gutenberg'}</span>
        <div class="ol-main">
          <div class="ol-title">${esc(r.title)}${r.lang === 'en' ? ' <span class="ol-tag">英文原版</span>' : ''}</div>
          ${r.subtitle ? `<div class="ol-sub">${esc(r.subtitle)}</div>` : ''}
          ${r.snippet ? `<div class="ol-snip">${esc(r.snippet)}</div>` : ''}
        </div>
        <button class="btn small primary" data-act="online-add">加入书库</button>
      </div>`).join('')}</div>`;
}

async function addOnlineBook(btn) {
  const item = btn.closest('.online-item');
  const res = S.onlineResults;
  if (!item || !res) return;
  const r = (res.results || [])[+item.dataset.oi];
  if (!r || btn.disabled) return;
  btn.disabled = true;
  btn.textContent = '加入中…';
  try {
    const out = await api('/api/online/add', { source: r.source, id: r.id });
    const b = out.book;
    if (out.async) toast(`《${b.title}》已加入书库，正在后台下载 ${out.job ? out.job.total : ''} 章…`, 'success');
    else toast(`《${b.title}》已加入书库${b.lang === 'en' ? '（英文原版，可直接精读）' : ''}，共 ${b.chapter_count} 章`, 'success');
    location.hash = `#/book/${b.id}/0`;
  } catch (e) {
    toast(e.message || '加入失败', 'error');
    btn.disabled = false;
    btn.textContent = '加入书库';
  }
}

// ---------------- 生词本 ----------------
async function showVocab() {
  S.view = 'vocab';
  updateNav();
  setTitlebar('生词本');
  hidePopup();
  closeReview();
  try {
    const v = await api('/api/vocab');
    S.vocabWords = v.words || [];
    S.vocabMap = {};
    S.vocabWords.forEach((w) => { S.vocabMap[w.word] = w; });
  } catch (e) { /* ignore */ }
  updateBadges();
  renderVocab();
}

function vocabCard(w) {
  return `<div class="vocab-card fam-${w.familiarity}" data-word="${escAttr(w.word)}">
    <div class="vc-head">
      <span class="vc-word">${esc(w.display || w.word)} <button class="icon-btn" data-say="${escAttr(w.word)}" title="朗读">${ic('volume')}</button></span>
      ${w.phonetic ? `<span class="vc-phon">/${esc(w.phonetic)}/</span>` : ''}
      <span class="vc-badges">${(w.tag_names || []).map((t) => `<span class="badge">${esc(t)}</span>`).join('')}</span>
      <button class="icon-btn vc-del" data-act="vocab-del" title="从生词本删除">${ic('trash')}</button>
    </div>
    <div class="vc-trans">${w.translation ? transHtml(w.translation) : '<span class="muted">（没有本地释义）</span>'}</div>
    ${w.context_en ? `<div class="vc-ctx">
      <p class="vc-en">${highlightWord(w.context_en, w.display || w.word)}</p>
      ${w.context_zh ? `<p class="vc-zh">${esc(w.context_zh)}</p>` : ''}
      ${w.book_title ? `<p class="vc-src">《${esc(w.book_title)}》 · 第 ${(w.chapter || 0) + 1} 章</p>` : ''}
    </div>` : ''}
    <div class="fam-group" data-word="${escAttr(w.word)}">
      <span class="fam-label">熟悉度</span>
      <button data-fam="new" class="${w.familiarity === 'new' ? 'on' : ''}">陌生</button>
      <button data-fam="fuzzy" class="${w.familiarity === 'fuzzy' ? 'on' : ''}">模糊</button>
      <button data-fam="known" class="${w.familiarity === 'known' ? 'on' : ''}">掌握</button>
      ${w.review_count ? `<span class="hint" style="margin:0 0 0 4px">复习过 ${w.review_count} 次</span>` : ''}
    </div>
  </div>`;
}

function vocabFiltered(words) {
  const f = V.filter;
  const q = (V.query || '').trim().toLowerCase();
  return words.filter((w) => {
    if (f !== 'all' && w.familiarity !== f) return false;
    if (!q) return true;
    const hay = [w.word, w.display, w.translation, w.context_en, w.context_zh, w.book_title].join(' ').toLowerCase();
    return hay.includes(q);
  }).sort((a, b) => (b.added_at || 0) - (a.added_at || 0));
}

function vocabListHtml(words, filtered) {
  if (!words.length) return '<div class="empty">生词本还是空的<br>阅读英文时点任意单词，再点「陌生 / 模糊 / 掌握」就会收藏到这里</div>';
  if (!filtered.length) return `<div class="empty">${(V.query || '').trim() ? `没有匹配「${esc(V.query.trim())}」的单词` : '这个分类下还没有单词'}</div>`;
  return filtered.map(vocabCard).join('');
}

function renderVocabList() {
  const words = S.vocabWords || [];
  const list = $('#vocab-list');
  if (list) list.innerHTML = vocabListHtml(words, vocabFiltered(words));
}

function renderVocab() {
  const words = S.vocabWords || [];
  const f = V.filter;
  const filtered = vocabFiltered(words);
  const counts = { all: words.length, new: 0, fuzzy: 0, known: 0 };
  words.forEach((w) => { counts[w.familiarity] = (counts[w.familiarity] || 0) + 1; });
  const listHtml = vocabListHtml(words, filtered);
  $('#app').innerHTML = `<main class="page"><div class="page-inner">
    <div class="page-head">
      <div><h1>生词本 <span class="muted">共 ${words.length} 个</span></h1></div>
      <div class="vocab-tools">
        <input id="vocab-search" class="vocab-search" type="text" value="${escAttr(V.query || '')}" placeholder="搜索单词 / 释义 / 例句…" autocomplete="off" spellcheck="false">
        <div class="chips" id="vocab-filter">
          ${[['all', '全部'], ['new', '陌生'], ['fuzzy', '模糊'], ['known', '掌握']].map(([k, n]) => `<button class="chip ${f === k ? 'on' : ''}" data-filter="${k}">${n} ${counts[k] || 0}</button>`).join('')}
        </div>
        <button class="btn primary" data-act="review-start" ${words.length ? '' : 'disabled'}>${ic('play')} 开始复习</button>
      </div>
    </div>
    <div class="vocab-list" id="vocab-list">${listHtml}</div>
  </div></main>`;
  const vs = $('#vocab-search');
  if (vs) vs.addEventListener('input', () => { V.query = vs.value; renderVocabList(); });
}

async function changeVocabFam(word, fam) {
  try {
    const res = await api('/api/vocab', { action: 'update', word, familiarity: fam });
    if (res.entry) {
      S.vocabMap[word] = res.entry;
      const i = S.vocabWords.findIndex((w) => w.word === word);
      if (i >= 0) S.vocabWords[i] = res.entry;
    }
    renderVocab();
  } catch (e) { toast(e.message, 'error'); }
}

async function deleteVocab(word) {
  try {
    await api('/api/vocab', { action: 'delete', word });
    S.vocabWords = S.vocabWords.filter((w) => w.word !== word);
    delete S.vocabMap[word];
    updateBadges();
    renderVocab();
    toast('已从生词本删除');
  } catch (e) { toast(e.message, 'error'); }
}

// ----- 复习 -----
function startReview() {
  let queue = (S.vocabWords || []).filter((w) => w.familiarity !== 'known');
  if (!queue.length) queue = (S.vocabWords || []).slice();
  queue = queue.slice().sort(() => Math.random() - 0.5);
  V.review = { queue, i: 0, revealed: false, stats: { new: 0, fuzzy: 0, known: 0 } };
  renderReview();
}

function renderReview() {
  const rv = V.review;
  if (!rv) return;
  const root = $('#modal-root');
  if (rv.i >= rv.queue.length) {
    root.innerHTML = `<div class="review-mask"><div class="review-card"><div class="rv-summary">
      <h2>本轮复习完成 🎉</h2>
      <p class="muted">共 ${rv.queue.length} 个词 · 认识 ${rv.stats.known} · 模糊 ${rv.stats.fuzzy} · 不认识 ${rv.stats.new}</p>
      <div class="row"><button class="btn primary" data-act="rv-close">返回生词本</button></div>
    </div></div></div>`;
    return;
  }
  const w = rv.queue[rv.i];
  const word = w.display || w.word;
  const pct = Math.round(((rv.i + 1) / rv.queue.length) * 100);
  let prompt = '';
  let weakCtx = false;
  if (w.context_en) {
    const blanked = blankWord(w.context_en, word);
    const rest = blanked.replace(/<[^>]+>/g, '').replace(/_+/g, '').replace(/[^A-Za-z]/g, '');
    if (rest.length >= 3) prompt = `<div class="rv-ctx">${blanked}</div>`;
    else if (w.context_zh) {
      weakCtx = true;
      prompt = `<div class="rv-ctx rv-ctx-zh">${esc(w.context_zh.slice(0, 140))}${w.context_zh.length > 140 ? '…' : ''}</div>`;
    }
  }
  if (!prompt) prompt = '<div class="rv-ctx muted">（没有保存例句，直接回忆它的意思）</div>';
  root.innerHTML = `<div class="review-mask"><div class="review-card">
    <div class="rv-top"><span>复习</span><span class="rv-progress"><i style="width:${pct}%"></i></span><span>${rv.i + 1} / ${rv.queue.length}</span><button class="icon-btn" data-act="rv-close" title="退出复习">${ic('x')}</button></div>
    <div class="rv-prompt">
      <div class="rv-hint">回忆这个词的意思</div>
      <div class="rv-word">${esc(word)} <button class="icon-btn" data-say="${escAttr(w.word)}" title="朗读">${ic('volume')}</button></div>
      ${w.phonetic ? `<div class="rv-phon">/${esc(w.phonetic)}/</div>` : ''}
      ${prompt}
    </div>
    ${rv.revealed ? `<div class="rv-answer">
        <div class="rv-trans">${transHtml(w.translation, '（无释义）')}</div>
        ${w.context_zh && !weakCtx ? `<div class="rv-zh">${esc(w.context_zh)}</div>` : ''}
      </div>
      <div class="rv-grade">
        <button class="btn danger-soft" data-fam="new">不认识</button>
        <button class="btn warn-soft" data-fam="fuzzy">模糊</button>
        <button class="btn ok-soft" data-fam="known">认识</button>
      </div>`
      : '<button class="btn primary rv-reveal" data-act="rv-reveal">显示释义</button>'}
  </div></div>`;
}

async function gradeReview(fam) {
  const rv = V.review;
  if (!rv || rv.i >= rv.queue.length) return;
  const w = rv.queue[rv.i];
  rv.stats[fam] = (rv.stats[fam] || 0) + 1;
  rv.i++;
  rv.revealed = false;
  renderReview();
  try {
    const res = await api('/api/vocab', { action: 'update', word: w.word, familiarity: fam, review: true });
    if (res.entry) {
      S.vocabMap[w.word] = res.entry;
      const i = S.vocabWords.findIndex((x) => x.word === w.word);
      if (i >= 0) S.vocabWords[i] = res.entry;
    }
  } catch (e) { /* ignore */ }
}

function closeReview() {
  if (!V.review) return;
  V.review = null;
  $('#modal-root').innerHTML = '';
  if (S.view === 'vocab') renderVocab();
  updateBadges();
}

// ---------------- 设置（二级目录：AI 接口 / 考纲 / 存储 / 关于） ----------------
async function showSettings(tab) {
  S.view = 'settings';
  S.settingsTab = SETTING_TABS.some((t) => t.key === tab) ? tab : 'ai';
  if (S.settingsTab !== 'about') S.updateInfo = null;
  updateNav();
  hidePopup();
  closeReview();
  try { S.state = await api('/api/state'); updateBadges(); } catch (e) { /* ignore */ }
  S.storage = null;
  if (S.settingsTab === 'storage') {
    try { S.storage = await api('/api/storage'); } catch (e) { /* ignore */ }
  }
  const t = SETTING_TABS.find((x) => x.key === S.settingsTab);
  setTitlebar('设置 · ' + t.name);
  renderSettings();
}

function renderSettings() {
  const st = S.state;
  if (!st) return;
  const tab = S.settingsTab || 'ai';
  const subnav = `<aside class="subnav">${SETTING_TABS.map((t) => `<a href="#/settings/${t.key}" class="subnav-item ${t.key === tab ? 'on' : ''}"><span class="sn-ic">${ic(t.icon)}</span><span>${t.name}</span></a>`).join('')}</aside>`;
  let body = '';
  if (tab === 'ai') body = aiTabHtml(st);
  else if (tab === 'exam') body = examTabHtml(st);
  else if (tab === 'reading') body = readingTabHtml(st);
  else if (tab === 'appearance') body = appearanceTabHtml(st);
  else if (tab === 'storage') body = storageTabHtml(st);
  else body = aboutTabHtml(st);
  $('#app').innerHTML = `<main class="page"><div class="page-inner">
    <div class="page-head"><h1>设置</h1></div>
    <div class="settings-layout">${subnav}<section class="settings-content" id="settings-content">${body}</section></div>
  </div></main>`;
  if (S.svcForm) renderModelPicker();
  if (tab === 'reading') bindReadingPrefs();
}

function activeService(st) {
  const cfg = ((st || S.state || {}).config) || {};
  return cfg.active || (cfg.services || [])[0] || null;
}

function serviceLogoHtml(svc) {
  const p = PROVIDERS.find((x) => x.key === svc.provider) || PROVIDERS[PROVIDERS.length - 1];
  return `<span class="prov-logo" style="background:${p.color}">${esc(p.logo)}</span>`;
}

function endpointPreview(base) {
  const b = String(base || '').trim().replace(/\/+$/, '');
  if (!b) return '（填好 API 地址后显示）';
  if (b.endsWith('/chat/completions')) return b;
  if (/\/v\d+(?:beta)?$/i.test(b)) return b + '/chat/completions';
  return b + '/v1/chat/completions';
}

function aiTabHtml(st) {
  const cfg = st.config;
  const svcs = cfg.services || [];
  const cards = svcs.map((s) => `<div class="svc-card ${s.id === cfg.active_service ? 'default' : ''}" data-sid="${s.id}">
      ${serviceLogoHtml(s)}
      <div class="svc-main">
        <div class="svc-name">${esc(s.name)} ${s.id === cfg.active_service ? '<span class="badge target">默认</span>' : ''}</div>
        <div class="svc-meta"><span>${esc(s.model)}</span><span>·</span><span class="svc-url" title="${escAttr(s.base_url)}">${esc(s.base_url)}</span></div>
        <div class="svc-key">API 密钥：${s.has_key ? esc(s.key_hint || '已设置') : '<span style="color:var(--red)">未填写</span>'}${(s.models || []).length > 1 ? ` · 已添加 ${(s.models || []).length} 个模型` : ''}</div>
      </div>
      <div class="svc-actions">
        <button class="btn small" data-act="svc-test" title="用这个服务当前选中的模型测试一次连接">测试</button>
        ${s.id === cfg.active_service ? '' : '<button class="btn small" data-act="svc-default">设为默认</button>'}
        <button class="btn small" data-act="svc-edit">编辑</button>
        <button class="btn ghost small danger" data-act="svc-del">删除</button>
      </div>
    </div>`).join('');

  let form = '';
  const f = S.svcForm;
  if (f) {
    const prov = PROVIDERS.find((p) => p.key === f.provider) || PROVIDERS[PROVIDERS.length - 1];
    const provCards = PROVIDERS.map((p) => `<button class="prov ${p.key === f.provider ? 'on' : ''}" data-prov="${p.key}">
        <span class="prov-logo" style="background:${p.color}">${esc(p.logo)}</span>
        <span class="prov-text"><b>${esc(p.name)}</b><i>${esc(p.desc)}</i></span>
      </button>`).join('');
    const keyLink = `<a class="link" id="key-link" href="${escAttr(prov.keyUrl || '#')}" target="_blank" rel="noopener" ${prov.keyUrl ? '' : 'hidden'}>获取密钥 ${ic('external')}</a>`;
    const keyPh = f.hasKey ? `已保存（${f.keyHint || '已设置'}），留空表示不修改` : (prov.key === 'ollama' ? '本地模型随便填，例如 ollama' : '粘贴你的 API 密钥，例如 sk-...');
    form = `<section class="card" id="svc-form-card">
      <h2>${f.id ? '编辑模型服务' : '添加模型服务'} <span class="muted" id="prov-current" style="font-weight:500;font-size:13px">当前：${esc(prov.name)}</span></h2>
      <p class="hint">选一个服务商（API 地址会自动填好），一般只要填 <b>API 密钥</b>，再点「同步模型」从服务商拉取模型列表、勾选要添加的模型即可。也可以选「自定义」手动填任意 OpenAI 兼容接口，或用「Ollama 本地模型」在本机离线跑。</p>
      <div class="prov-grid">${provCards}</div>
      <label class="field"><span>服务名称 <span class="sub">起个名字方便翻译时选择；留空就用服务商名</span></span>
        <input id="svc-name" type="text" maxlength="40" value="${escAttr(f.name)}" placeholder="${escAttr(prov.name)}"></label>
      <label class="field"><span class="f-label">API 密钥 ${keyLink}</span>
        <input id="svc-key" type="password" value="" placeholder="${escAttr(keyPh)}" autocomplete="new-password"></label>
      <label class="field"><span class="f-label">API 地址 <span class="sub">已按服务商自动填好，一般不用改${prov.key === 'ollama' ? '；需先在电脑上安装并运行 Ollama' : ''}</span></span>
        <input id="svc-base" type="text" value="${escAttr(f.base_url)}" placeholder="https://api.deepseek.com/v1" autocomplete="off" spellcheck="false"></label>
      <div class="field">
        <div class="f-label"><span>模型 <span class="sub" id="svc-model-status">${esc(f.modelStatus || '点右侧「同步模型」获取该服务商可用的模型，再勾选要添加的')}</span></span>
          <span class="model-tools">
            <button class="btn small" data-act="svc-manual-toggle">${f.manualMode ? '收起手动输入' : '手动输入'}</button>
            <button class="btn small primary" data-act="svc-sync">⟳ 同步模型</button>
          </span>
        </div>
        <div class="model-manual" id="svc-manual-row" ${f.manualMode ? '' : 'hidden'}>
          <input id="svc-manual-input" type="text" placeholder="手动输入模型名，例如 deepseek-chat" autocomplete="off" spellcheck="false">
          <button class="btn small" data-act="svc-manual-add">添加</button>
        </div>
        <div class="model-list" id="svc-models"></div>
      </div>
      <p class="hint">实际请求地址：<code id="svc-endpoint">${esc(endpointPreview(f.base_url))}</code></p>
      <div class="row">
        <button class="btn" data-act="svc-test-form">测试连接</button>
        <button class="btn primary" data-act="svc-save">${f.id ? '保存修改' : '保存服务'}</button>
        <button class="btn ghost" data-act="svc-cancel">取消</button>
        <span id="svc-status" class="status-text"></span>
      </div>
    </section>`;
  }
  return `<section class="card">
    <h2>模型服务 <span class="muted" style="font-weight:500;font-size:13px">已配置 ${svcs.length} 个</span></h2>
    <p class="hint">可以添加多个不同服务商 / 不同模型的配置。翻译和「AI 语境解读」默认用标了「默认」的服务；也可以为某本书在书库的「翻译设置」里单独指定翻译用哪个服务。API 密钥只保存在本机。</p>
    <div class="svc-list">${cards || '<div class="svc-empty">还没有模型服务。点下面的按钮添加第一个吧。</div>'}</div>
    ${f ? '' : `<div class="row"><button class="btn primary" id="svc-add" data-act="svc-add">${ic('plus')} 添加模型服务</button></div>`}
  </section>${form}`;
}

function renderModelPicker() {
  const box = $('#svc-models');
  const f = S.svcForm;
  if (!box || !f) return;
  const enabled = f.models || [];
  const ids = [...new Set([...(f.available || []), ...enabled])];
  let html = '';
  if (!ids.length) {
    html = '<div class="model-empty">还没有模型列表。<br>填好 API 密钥后点右上角「⟳ 同步模型」获取；如果服务商不支持自动获取，可以点「手动输入」。</div>';
  } else {
    if (ids.length > 8) html += `<input class="model-filter" id="svc-model-filter" type="text" placeholder="筛选模型…（共 ${ids.length} 个）" value="${escAttr(f.filter || '')}" autocomplete="off" spellcheck="false">`;
    const q = (f.filter || '').trim().toLowerCase();
    const shown = q ? ids.filter((id) => id.toLowerCase().includes(q)) : ids;
    html += shown.slice(0, 300).map((id) => {
      const on = enabled.includes(id);
      const cur = f.model === id;
      return `<div class="model-row ${cur ? 'on' : ''}">
        <label class="model-check"><input type="checkbox" data-model-toggle="${escAttr(id)}" ${on ? 'checked' : ''}><span class="model-name" title="${escAttr(id)}">${esc(id)}</span></label>
        ${on ? (cur ? '<span class="badge target">当前使用</span>' : `<button class="btn small" data-act="svc-pick-default" data-model="${escAttr(id)}">设为当前</button>`) : '<span class="model-off">未添加</span>'}
      </div>`;
    }).join('');
    if (!shown.length) html += `<div class="model-empty">没有匹配「${esc(f.filter)}」的模型</div>`;
    else if (shown.length > 300) html += '<div class="model-empty">仅显示前 300 个，可用上方筛选缩小范围。</div>';
  }
  box.innerHTML = html;
}

function openServiceForm(id) {
  const svcs = ((S.state && S.state.config && S.state.config.services) || []);
  const svc = id ? svcs.find((x) => x.id === id) : null;
  if (svc) {
    const models = (svc.models && svc.models.length) ? svc.models.slice() : [svc.model];
    S.svcForm = { id: svc.id, provider: svc.provider || 'custom', name: svc.name, base_url: svc.base_url, hasKey: svc.has_key, keyHint: svc.key_hint || '',
      models, model: svc.model, available: [], filter: '', manualMode: false, modelStatus: '' };
  } else {
    const p = PROVIDERS[0];
    S.svcForm = { id: null, provider: p.key, name: '', base_url: p.base, hasKey: false, keyHint: '',
      models: [], model: '', available: [], filter: '', manualMode: false, modelStatus: '' };
  }
  renderSettings();
  const card = $('#svc-form-card');
  if (card && card.scrollIntoView) card.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

function selectProvider(key) {
  const p = PROVIDERS.find((x) => x.key === key);
  if (!p || !S.svcForm) return;
  const f = S.svcForm;
  const prev = PROVIDERS.find((x) => x.key === f.provider);
  f.provider = key;
  // 换了服务商，之前同步/勾选的模型不再适用于新服务商
  f.available = [];
  f.models = [];
  f.model = '';
  f.filter = '';
  f.modelStatus = '';
  $$('.prov').forEach((el) => el.classList.toggle('on', el.dataset.prov === key));
  const b = $('#svc-base');
  const n = $('#svc-name');
  const k = $('#svc-key');
  if (p.key !== 'custom') {
    if (b) b.value = p.base;
  }
  if (n && (!n.value.trim() || (prev && n.value.trim() === prev.name))) n.value = p.key === 'custom' ? '' : p.name;
  if (k) k.placeholder = p.key === 'ollama' ? '本地模型随便填，例如 ollama' : '粘贴你的 API 密钥，例如 sk-...';
  const link = $('#key-link');
  if (link) { if (p.keyUrl) { link.href = p.keyUrl; link.hidden = false; } else { link.hidden = true; } }
  const cur = $('#prov-current');
  if (cur) cur.textContent = '当前：' + p.name;
  const ep = $('#svc-endpoint');
  if (ep && b) ep.textContent = endpointPreview(b.value);
  const ms = $('#svc-model-status');
  if (ms) ms.textContent = '点右侧「同步模型」获取该服务商可用的模型，再勾选要添加的';
  renderModelPicker();
}

function readServiceForm() {
  const f = S.svcForm || {};
  return {
    id: f.id || undefined,
    provider: f.provider || 'custom',
    name: (($('#svc-name') || {}).value || '').trim(),
    base_url: (($('#svc-base') || {}).value || '').trim(),
    api_key: (($('#svc-key') || {}).value || '').trim(),
    model: f.model || '',
    models: (f.models || []).slice(),
  };
}

async function syncServiceModels() {
  const f = S.svcForm;
  if (!f) return;
  const status = $('#svc-model-status');
  const base = (($('#svc-base') || {}).value || '').trim();
  const key = (($('#svc-key') || {}).value || '').trim();
  if (!base) { toast('请先填写 API 地址', 'error'); return; }
  if (!key && !(f.id && f.hasKey)) { toast('请先填写 API 密钥，再同步模型', 'error'); return; }
  if (status) status.textContent = '正在从服务商同步模型列表…';
  try {
    const res = await api('/api/services/sync_models', { service_id: f.id, base_url: base, api_key: key || undefined });
    if (!res.ok) {
      if (status) status.textContent = '✗ ' + res.error;
      toast(res.error, 'error');
      return;
    }
    f.available = res.models || [];
    f.filter = '';
    f.modelStatus = '';
    if (status) status.textContent = `已获取 ${f.available.length} 个模型：勾选要添加的（可多选），再选一个「当前使用」`;
    renderModelPicker();
    toast(`同步成功：获取到 ${f.available.length} 个模型`, 'success');
  } catch (e) {
    if (status) status.textContent = '✗ ' + e.message;
    toast(e.message, 'error');
  }
}

async function testServiceForm() {
  const status = $('#svc-status');
  const v = readServiceForm();
  if (status) { status.textContent = '正在测试连接…'; status.className = 'status-text'; }
  try {
    const res = await api('/api/test_api', { service_id: v.id, base_url: v.base_url, model: v.model, api_key: v.api_key || undefined });
    if (!res.ok) { if (status) { status.textContent = `✗ ${res.error}`; status.className = 'status-text err'; } return; }
    if (status) { status.textContent = `✓ 连接成功，模型回复：${res.reply || 'OK'}`; status.className = 'status-text ok'; }
  } catch (e) { if (status) { status.textContent = `✗ ${e.message}`; status.className = 'status-text err'; } }
}

async function saveServiceForm() {
  const status = $('#svc-status');
  const v = readServiceForm();
  if (!v.base_url) { toast('请填写 API 地址', 'error'); return; }
  if (!v.id && !v.api_key && !/^https?:\/\/(127\.0\.0\.1|localhost)/i.test(v.base_url)) { toast('请填写 API 密钥', 'error'); return; }
  if (!v.models.length || !v.model) { toast('请先点「同步模型」并勾选至少一个模型，或点「手动输入」填模型名', 'error'); return; }
  const payload = { id: v.id, provider: v.provider, name: v.name, base_url: v.base_url, model: v.model, models: v.models };
  if (v.api_key) payload.api_key = v.api_key;
  try {
    const res = await api('/api/services/save', payload);
    S.state.config = res.config;
    S.svcForm = null;
    renderSettings();
    toast(`模型服务「${res.service.name}」已保存（${res.service.model}）`, 'success');
  } catch (e) {
    if (status) { status.textContent = e.message; status.className = 'status-text err'; }
    toast(e.message, 'error');
  }
}

function manualAddModel() {
  const f = S.svcForm;
  const inp = $('#svc-manual-input');
  if (!f || !inp) return;
  const val = inp.value.trim();
  if (!val) { toast('请输入模型名', 'error'); return; }
  f.models = f.models || [];
  if (!f.models.includes(val)) f.models.push(val);
  f.model = val;
  f.filter = '';
  inp.value = '';
  renderModelPicker();
  toast(`已添加模型：${val}（设为当前使用）`, 'success');
}

async function serviceAction(act, id) {
  const svcs = ((S.state && S.state.config && S.state.config.services) || []);
  const svc = svcs.find((x) => x.id === id);
  if (!svc) return;
  if (act === 'svc-test') {
    toast(`正在测试「${svc.name}」…`);
    try {
      const res = await api('/api/test_api', { service_id: id });
      if (res.ok) toast(`「${svc.name}」连接成功，回复：${res.reply || 'OK'}`, 'success');
      else toast(`「${svc.name}」连接失败：${res.error}`, 'error');
    } catch (e) { toast(e.message, 'error'); }
  } else if (act === 'svc-default') {
    try {
      const res = await api('/api/services/active', { id });
      S.state.config = res.config;
      renderSettings();
      toast(`默认模型服务已设为「${svc.name}」`, 'success');
    } catch (e) { toast(e.message, 'error'); }
  } else if (act === 'svc-del') {
    if (!confirm(`确定删除模型服务「${svc.name}」吗？\n已翻译的内容和生词本不受影响，只是以后翻译不能再选它。`)) return;
    try {
      const res = await api('/api/services/delete', { id });
      S.state.config = res.config;
      if (S.svcForm && S.svcForm.id === id) S.svcForm = null;
      renderSettings();
      toast('已删除');
    } catch (e) { toast(e.message, 'error'); }
  }
}

function appearanceTabHtml(st) {
  const curTheme = (S.prefs && S.prefs.theme) || 'light';
  const themeOpts = [
    ['light', '日间', '浅色界面，适合白天阅读', 'sun'],
    ['dark', '夜间', '深色界面，适合晚上阅读', 'moon'],
    ['system', '跟随系统', '跟随 Windows 的浅色 / 深色设置自动切换', 'globe'],
  ];
  return `<section class="card">
    <h2>主题</h2>
    <p class="hint">切换后标题栏和整个界面会一起变色。阅读的字号、行距、字体、版心等在「阅读偏好」里单独设置。</p>
    <div class="exam-grid theme-grid">${themeOpts.map(([k, name, desc, icn]) => `<button class="exam-opt ${curTheme === k ? 'on' : ''}" data-theme-set="${k}"><b>${ic(icn, 16)} ${esc(name)}</b><span>${esc(desc)}</span></button>`).join('')}</div>
  </section>`;
}

function readingTabHtml(st) {
  const pref = S.prefs || {};
  const fontSz = Number(pref.fontSize || 20);
  const lh = Number(pref.lineHeight || 1.95);
  const fam = pref.fontFamily === 'sans' ? 'sans' : 'serif';
  const width = ['narrow', 'normal', 'wide'].includes(pref.pageWidth) ? pref.pageWidth : 'normal';
  const mode = ['en', 'bi', 'zh'].includes(pref.mode) ? pref.mode : 'bi';
  const beyondState = beyondStateOfPrefs();
  return `<section class="card">
    <h2>阅读默认偏好</h2>
    <p class="hint">作为所有书的默认阅读外观。阅读页右上角的「Aa」和顶部模式按钮也使用同一份偏好，可随时快捷调整。</p>
    <div class="pref-list">
      <div class="pref-row">
        <label for="pref-font">字号</label>
        <input type="range" id="pref-font" min="15" max="28" step="1" value="${fontSz}" aria-label="字号">
        <span class="pref-val" id="pref-font-val">${fontSz}px</span>
      </div>
      <div class="pref-row">
        <label for="pref-lh">行距</label>
        <input type="range" id="pref-lh" min="1.6" max="2.3" step="0.05" value="${lh}" aria-label="行距">
        <span class="pref-val" id="pref-lh-val">${lh.toFixed(2)}</span>
      </div>
      <div class="pref-row">
        <label>字体</label>
        <div class="rp-seg pref-seg" id="pref-font-family">
          <button type="button" data-pref-font="serif" class="${fam === 'serif' ? 'on' : ''}">衬线</button>
          <button type="button" data-pref-font="sans" class="${fam === 'sans' ? 'on' : ''}">无衬线</button>
        </div>
      </div>
      <div class="pref-row">
        <label>版心</label>
        <div class="rp-seg pref-seg" id="pref-width">
          ${[['narrow', '窄'], ['normal', '标准'], ['wide', '宽']].map(([k, n]) => `<button type="button" data-pref-width="${k}" class="${width === k ? 'on' : ''}">${n}</button>`).join('')}
        </div>
      </div>
      <div class="pref-row">
        <label>默认模式</label>
        <div class="rp-seg pref-seg" id="pref-mode">
          ${[['en', '英文精读'], ['bi', '双语对照'], ['zh', '中文原文']].map(([k, n]) => `<button type="button" data-pref-mode="${k}" class="${mode === k ? 'on' : ''}">${n}</button>`).join('')}
        </div>
      </div>
      <div class="pref-row">
        <label>超纲词</label>
        <div class="rp-seg pref-seg" id="pref-beyond">
          <button type="button" data-pref-beyond="both" class="${beyondState === 'both' ? 'on' : ''}">标注 + 注释</button>
          <button type="button" data-pref-beyond="mark" class="${beyondState === 'mark' ? 'on' : ''}">仅标注</button>
          <button type="button" data-pref-beyond="none" class="${beyondState === 'none' ? 'on' : ''}">不标注</button>
        </div>
      </div>
    </div>
  </section>`;
}

function bindReadingPrefs() {
  const f = $('#pref-font');
  if (!f) return;
  f.addEventListener('input', () => {
    S.prefs.fontSize = +f.value;
    savePrefs();
    const v = $('#pref-font-val'); if (v) v.textContent = f.value + 'px';
  });
  const lh = $('#pref-lh');
  lh.addEventListener('input', () => {
    S.prefs.lineHeight = +lh.value;
    savePrefs();
    const v = $('#pref-lh-val'); if (v) v.textContent = Number(lh.value).toFixed(2);
  });
  $$('#pref-font-family [data-pref-font]').forEach((b) => b.addEventListener('click', () => {
    S.prefs.fontFamily = b.dataset.prefFont === 'sans' ? 'sans' : 'serif';
    savePrefs();
    $$('#pref-font-family [data-pref-font]').forEach((x) => x.classList.toggle('on', x === b));
  }));
  $$('#pref-width [data-pref-width]').forEach((b) => b.addEventListener('click', () => {
    S.prefs.pageWidth = ['narrow', 'normal', 'wide'].includes(b.dataset.prefWidth) ? b.dataset.prefWidth : 'normal';
    savePrefs();
    $$('#pref-width [data-pref-width]').forEach((x) => x.classList.toggle('on', x === b));
  }));
  $$('#pref-mode [data-pref-mode]').forEach((b) => b.addEventListener('click', () => {
    S.prefs.mode = ['en', 'bi', 'zh'].includes(b.dataset.prefMode) ? b.dataset.prefMode : 'bi';
    savePrefs();
    $$('#pref-mode [data-pref-mode]').forEach((x) => x.classList.toggle('on', x === b));
  }));
  $$('#pref-beyond [data-pref-beyond]').forEach((b) => b.addEventListener('click', () => {
    setBeyondState(b.dataset.prefBeyond);
    $$('#pref-beyond [data-pref-beyond]').forEach((x) => x.classList.toggle('on', x === b));
  }));
}

async function setBeyondPolicy(policy) {
  const want = policy === 'disallow' ? 'disallow' : 'allow';
  const cfg = (S.state && S.state.config) || {};
  const cur = cfg.beyond_policy === 'disallow' ? 'disallow' : 'allow';
  if (want === cur) return;
  const apply = async () => {
    try {
      await api('/api/config', { beyond_policy: want });
      await refreshState();
      if (S.view === 'settings' && S.settingsTab === 'exam') renderSettings();
      toast(want === 'disallow' ? '已设为「不允许超纲词」：翻译后会自动清理超纲词' : '已设为「允许超纲词」', 'success');
    } catch (e) { toast(e.message, 'error'); }
  };
  if (want !== 'disallow') { await apply(); return; }
  $('#modal-root').innerHTML = `
  <div class="modal-mask" id="modal-mask">
    <div class="modal">
      <div class="modal-head"><h3>不允许超纲词？</h3><button class="icon-btn" id="bp-x" title="关闭">${ic('x')}</button></div>
      <div class="modal-body">
        <p>选择「不允许超纲词」后，翻译完成后会自动让 AI 对照中文原文重写含超纲词的段落。请注意：</p>
        <ul class="warn-list">
          <li>会额外消耗 AI 调用费用（只重写命中的段落，不是整本重翻）</li>
          <li>替换后的英文可能变得重复、平铺</li>
          <li>可能损失一点原文语气和味道</li>
        </ul>
        <p class="hint">人名、地名、门派、功法、法宝和术语表里的专有名词不会被替换；AI 无法在不损害原意时也可以保留原词。已经翻译好的章节可以到阅读页点「清理超纲词」手动处理。</p>
      </div>
      <div class="modal-foot">
        <button class="btn ghost" id="bp-cancel">取消</button>
        <button class="btn primary" id="bp-confirm">知道了，设为不允许</button>
      </div>
    </div>
  </div>`;
  const close = () => { $('#modal-root').innerHTML = ''; };
  $('#bp-x').onclick = close;
  $('#bp-cancel').onclick = close;
  $('#bp-confirm').onclick = async () => { close(); await apply(); };
}

function examTabHtml(st) {
  const cfg = st.config;
  const exams = st.exams || [];
  const bp = cfg.beyond_policy === 'disallow' ? 'disallow' : 'allow';
  return `<section class="card">
    <h2>默认考纲</h2>
    <p class="hint">新导入的书默认使用这个考纲。翻译时 AI 会尽量只用考纲内的词；阅读时按这个考纲标出超纲词和目标词。每本书的考纲可以在书库的「翻译设置」里单独改。</p>
    <div class="exam-grid">${exams.map((e) => `<button class="exam-opt ${e.key === cfg.exam ? 'on' : ''}" data-exam="${e.key}"><b>${esc(e.name)}</b><span>${esc(e.desc)}</span></button>`).join('')}</div>
  </section>
  <section class="card">
    <h2>超纲词处理</h2>
    <p class="hint">翻译提示词对 AI 只是软约束，译文中仍可能残留超出考纲的词。选「允许」就只在阅读时标注；选「不允许」则在翻译完成后，自动让 AI 对照中文原文把超纲词改写成考纲内的表达。</p>
    <div class="policy-grid">
      <button class="policy-opt ${bp === 'allow' ? 'on' : ''}" data-beyond-policy="allow">
        <span class="po-radio"></span>
        <span class="po-main"><b>允许超纲词</b><span class="po-desc">照常翻译，阅读时标出超纲词，不额外调用 AI</span></span>
      </button>
      <button class="policy-opt ${bp === 'disallow' ? 'on' : ''}" data-beyond-policy="disallow">
        <span class="po-radio"></span>
        <span class="po-main"><b>不允许超纲词</b><span class="po-desc">翻译后自动重写含超纲词的段落（会额外消耗 AI 调用）</span></span>
      </button>
    </div>
    <p class="hint">人名、地名、门派、功法、法宝和术语表里的专有名词固定不会被替换；每本书也可以在「翻译设置」里单独覆盖这个选项。</p>
  </section>
  <section class="card">
    <h2>阅读时的标注说明</h2>
    <div class="legend">
      <div class="legend-row"><span class="legend-sample"><span class="w beyond">reluctantly</span><span class="gloss">不情愿地；勉强地</span></span><span class="legend-text"><b>超纲词</b>：不在考纲词表里，也不是高频基础词。后面直接带中文小注释，可在「设置 → 外观」里关掉超纲词标注或中文注释。</span></div>
      <div class="legend-row"><span class="legend-sample"><span class="w target">abandon</span></span><span class="legend-text"><b>目标词</b>：你这个考纲比低一级考试多出来的词，建议重点留意。</span></div>
      <div class="legend-row"><span class="legend-sample"><span class="legend-saved s-fuzzy">whispered</span></span><span class="legend-text"><b>生词本里的词</b>：黄 = 陌生，橙 = 模糊，绿 = 掌握，读到时会被高亮。</span></div>
    </div>
    <p class="hint">判定依据：本地 ECDICT 词典的考纲标签 + 词频前 2500 + 牛津 3000 核心词。翻译提示词对 AI 是软约束，所以阅读端用词表逐词检查兜底。</p>
  </section>`;
}

function storageTabHtml(st) {
  const sr = S.storage;
  const desktop = !!window.novelDesktop;
  const dir = (sr && sr.data_dir) || st.data_dir;
  const usage = sr ? `
    <div class="usage-list">
      <div class="usage-row"><span>书籍文件</span><b>${sr.books_count} 个文件</b><em>${formatBytes(sr.books_bytes)}</em></div>
      <div class="usage-row"><span>生词本</span><b>vocab.json</b><em>${formatBytes(sr.vocab_bytes)}</em></div>
      <div class="usage-row"><span>学习统计</span><b>stats.json</b><em>${formatBytes(sr.stats_bytes)}</em></div>
      <div class="usage-row"><span>配置（含 API Key）</span><b>config.json</b><em>${formatBytes(sr.config_bytes)}</em></div>
      <div class="usage-row"><span>本地词典 ECDICT</span><b>${sr.dict_count} 词条</b><em>${formatBytes(sr.dict_bytes)}（随程序自带，只读）</em></div>
    </div>` : '<p class="hint">读取中…</p>';
  return `<section class="card">
    <h2>数据存储位置</h2>
    <p class="hint">书库、译文、生词本、学习统计、设置和 API Key 都保存在这一个总文件夹里。以后导入的书（包括粘贴文本创建的书）也都放到这里。</p>
    <div class="path-box"><span class="path-ic">${ic('folder')}</span><code id="storage-path">${esc(dir)}</code></div>
    <div class="row">
      ${desktop ? `<button class="btn primary" data-act="storage-change">${ic('folder')} 更改位置…</button><button class="btn" data-act="storage-open">${ic('external')} 打开文件夹</button>` : '<span class="hint" style="margin:0">数据目录由启动参数决定；用桌面客户端可以在这里更改位置。</span>'}
    </div>
    <p class="hint">更改位置时，会把现有的书库、生词本、统计和设置<b>复制</b>到新文件夹（旧位置的数据保留，相当于多一份备份；新位置已有同名文件时保留新位置的），之后后台服务自动重启并刷新页面。想换回去，再选回原来的文件夹即可。</p>
  </section>
  <section class="card">
    <h2>占用空间</h2>
    ${usage}
  </section>`;
}

function aboutTabHtml(st) {
  const runtime = window.novelDesktop ? `桌面客户端 · Electron ${esc(window.novelDesktop.version || '')}` : '本地桌面服务';
  const cur = st.app_version || '';
  const up = S.updateInfo;
  let upHtml = '';
  if (up && up.state === 'checking') {
    upHtml = '<div class="update-box checking"><span class="spinner tiny"></span> 正在检查更新…</div>';
  } else if (up && up.state === 'result') {
    const d = up.data || {};
    if (!d.ok) {
      upHtml = `<div class="update-box err">检查更新失败：${esc(d.error || '未知错误')}<br><a class="link" href="${escAttr(d.releases_url || 'https://github.com/Polaris-Wo/NovelReader/releases')}" target="_blank" rel="noopener">打开 Releases 页面手动查看 ${ic('external')}</a></div>`;
    } else if (d.has_update) {
      const notes = String(d.notes || '').trim();
      upHtml = `<div class="update-box new">
        <div class="ub-title">发现新版本 <b>v${esc(d.latest)}</b> <span class="muted">（当前 v${esc(d.current)}）</span></div>
        ${notes ? `<div class="ub-notes">${esc(notes)}</div>` : ''}
        <div class="row">
          ${d.asset && d.asset.url ? `<a class="btn small primary" href="${escAttr(d.asset.url)}" target="_blank" rel="noopener">下载安装包 ${ic('external')}</a>` : ''}
          <a class="btn small" href="${escAttr(d.html_url || d.releases_url)}" target="_blank" rel="noopener">打开发布页 ${ic('external')}</a>
        </div>
        <div class="hint" style="margin-top:8px">下载后直接运行安装包即可原地更新：只替换程序，书库和设置都保留。</div>
      </div>`;
    } else {
      upHtml = `<div class="update-box ok">✓ 已是最新版本（v${esc(d.current || cur)}）</div>`;
    }
  }
  return `<section class="card">
    <h2>关于 小说精读器</h2>
    <dl class="kv">
      <dt>版本</dt><dd><span id="app-version">v${esc(cur)}</span> <button class="btn small" data-act="check-update" id="btn-check-update" style="margin-left:6px" ${up && up.state === 'checking' ? 'disabled' : ''}>${up && up.state === 'checking' ? '检查中…' : '检查更新'}</button></dd>
      <dt>运行方式</dt><dd>${runtime}</dd>
      <dt>项目主页</dt><dd><a class="link" href="https://github.com/Polaris-Wo/NovelReader" target="_blank" rel="noopener">github.com/Polaris-Wo/NovelReader ${ic('external')}</a></dd>
      <dt>本地词典</dt><dd>ECDICT · ${st.dict_count} 词条（含中文释义、英文释义、音标、考纲标签、词频、词形变化；MIT 协议）
        <a class="link" href="https://github.com/skywind3000/ECDICT" target="_blank" rel="noopener">github.com/skywind3000/ECDICT ${ic('external')}</a></dd>
      <dt>数据目录</dt><dd>${esc(st.data_dir)}</dd>
    </dl>
    ${upHtml}
    <p class="hint">看小说学英语：导入或粘贴中文小说 → AI 按考纲难度翻成英文 → 点词查中英释义、拖选看 AI 解析、超纲词带中文注释、生词本 + 点词统计。</p>
  </section>
  <section class="card">
    <h2>快捷键</h2>
    <dl class="kv">
      <dt>← / →</dt><dd>上一章 / 下一章</dd>
      <dt>F11</dt><dd>全屏阅读 / 退出全屏</dd>
      <dt>Esc</dt><dd>关闭弹窗、退出复习、退出全屏</dd>
    </dl>
  </section>`;
}

async function checkUpdate() {
  S.updateInfo = { state: 'checking' };
  if (S.view === 'settings' && S.settingsTab === 'about') renderSettings();
  try {
    const d = await api('/api/check_update');
    S.updateInfo = { state: 'result', data: d };
  } catch (e) {
    S.updateInfo = { state: 'result', data: { ok: false, error: e.message, current: S.state && S.state.app_version, releases_url: 'https://github.com/Polaris-Wo/NovelReader/releases' } };
  }
  if (S.view === 'settings' && S.settingsTab === 'about') renderSettings();
}

async function changeStorage() {
  if (!window.novelDesktop || !window.novelDesktop.storage) return;
  const dir = await window.novelDesktop.storage.choose();
  if (!dir) return;
  const cur = (S.storage && S.storage.data_dir) || (S.state && S.state.data_dir) || '';
  if (dir.toLowerCase() === cur.toLowerCase()) { toast('已经在用这个位置了'); return; }
  if (!confirm(`把数据存储位置改到：\n${dir}\n\n现有的书库、生词本、统计和设置会复制过去（旧位置的数据保留）。改完会自动重启后台服务并刷新页面。`)) return;
  showLoading('正在复制数据并切换存储位置…');
  try {
    const res = await window.novelDesktop.storage.switchTo(dir);
    if (!res || !res.ok) { hideLoading(); toast((res && res.error) || '切换失败', 'error'); return; }
    toast('已切换存储位置，正在重启…', 'success');
  } catch (e) { hideLoading(); toast('切换失败：' + e.message, 'error'); }
}

async function openStorageFolder() {
  if (!window.novelDesktop || !window.novelDesktop.storage) return;
  const err = await window.novelDesktop.storage.openFolder();
  if (err) toast('打开失败：' + err, 'error');
}

// ---------------- 全局点击分发 ----------------
document.addEventListener('click', async (e) => {
  const t = e.target;
  if (!(t instanceof Element)) return;

  const say = t.closest('[data-say]');
  if (say) { e.preventDefault(); speak(say.dataset.say); return; }

  if (t.closest('#pop-close')) { hidePopup(); return; }

  const ntab = t.closest('[data-notes-tab]');
  if (ntab) {
    const tab = ntab.dataset.notesTab === 'books' ? 'books' : 'excerpts';
    if (S.view === 'notes') {
      S.notesTab = tab;
      const target = `#/notes/${tab}`;
      if (location.hash === target) renderNotes(); else location.hash = target;
    }
    return;
  }

  // 弹窗里的「相关词组」→ 打开词组释义
  const phBtn = t.closest('.phrase-chip');
  if (phBtn) {
    const cur = R.popup;
    if (cur && cur.kind === 'word') {
      openWordPopupData({
        key: phBtn.dataset.phrase,
        display: phBtn.dataset.display || phBtn.textContent,
        sentence: cur.sentence,
        start: +(phBtn.dataset.off || 0),
        zhText: cur.zhText,
        isPhrase: true,
      });
    }
    return;
  }

  // 弹窗「原句」「英英释义」里的英文词也能点开查
  const pwEl = t.closest('#word-pop .w');
  if (pwEl) {
    if (String(window.getSelection() || '').trim().length > 1) return;
    const host = pwEl.closest('[data-ctx]');
    const cur = R.popup;
    const kind = host && host.dataset.kind;
    openWordPopupData({
      key: pwEl.dataset.w,
      display: pwEl.textContent,
      sentence: host ? host.dataset.ctx : '',
      start: +(pwEl.dataset.off || 0),
      zhText: kind === 'def' ? '' : (cur && cur.zhText) || '',
      noPos: kind === 'def',
    });
    return;
  }

  // 首页「继续阅读」卡片
  const contCard = t.closest('.cont-card[data-cont-id]');
  if (contCard) {
    location.hash = `#/book/${contCard.dataset.contId}/${contCard.dataset.contCh || 0}`;
    return;
  }

  // 学习统计：时间范围切换 / 公版书库来源切换
  const rangeBtn = t.closest('#stats-range [data-range]');
  if (rangeBtn) { S.statsRange = rangeBtn.dataset.range; S.statsExpand = false; renderHome(); return; }
  const srcBtn = t.closest('.src-chip[data-osrc]');
  if (srcBtn) {
    S.onlineSource = srcBtn.dataset.osrc;
    $$('.src-chip').forEach((el) => el.classList.toggle('on', el.dataset.osrc === S.onlineSource));
    if (S.onlineQuery) runOnlineSearch();
    return;
  }

  // 「添加书籍」菜单里的四种方式
  const addOpt = t.closest('.add-option[data-add]');
  if (addOpt) {
    const k = addOpt.dataset.add;
    $('#modal-root').innerHTML = '';
    if (k === 'files') { const fi = $('#file-input'); if (fi) fi.click(); }
    else if (k === 'folder') { const di = $('#folder-input'); if (di) di.click(); }
    else if (k === 'paste') openPasteModal();
    else if (k === 'url') openUrlModal();
    return;
  }

  // 书库搜索结果 → 跳到对应段落
  const si = t.closest('.search-item');
  if (si && S.searchResults && S.view === 'library') {
    const r = S.searchResults[+si.dataset.si];
    if (r) {
      S.pendingJump = { bookId: r.book_id, chapter: Math.max(0, r.chapter_index), para: r.para_index };
      const target = `#/book/${r.book_id}/${Math.max(0, r.chapter_index)}`;
      if (location.hash === target) route(); else location.hash = target;
    }
    return;
  }

  // 点击超纲词的中文小注释，也打开这个词
  const glossEl = t.closest('.gloss');
  if (glossEl && glossEl.previousElementSibling && glossEl.previousElementSibling.classList.contains('w')) {
    if (!String(window.getSelection()).trim()) { showWordPopup(glossEl.previousElementSibling); return; }
  }

  // 点击英文单词
  const wEl = t.closest('#chapter .w');
  if (wEl) {
    if (String(window.getSelection() || '').trim().length > 1) return;   // 正在拖选文字
    showWordPopup(wEl);
    return;
  }

  // 生词本卡片里的熟悉度
  const famBtn = t.closest('.fam-group [data-fam]');
  if (famBtn) {
    const group = famBtn.closest('.fam-group');
    const word = group.dataset.word;
    const fam = famBtn.dataset.fam;
    if (t.closest('.vocab-card')) { changeVocabFam(word, fam); }
    else if (S.view === 'reader') { setFamiliarity(word, fam); }
    return;
  }

  // 复习评分
  const rvBtn = t.closest('.rv-grade [data-fam]');
  if (rvBtn) { gradeReview(rvBtn.dataset.fam); return; }

  // 目录
  const tocItem = t.closest('.toc-item');
  if (tocItem && S.view === 'reader') {
    const ch = +tocItem.dataset.ch;
    if (ch !== R.idx) location.hash = `#/book/${R.bookId}/${ch}`;
    return;
  }

  // 阅读模式切换
  const modeBtn = t.closest('#mode-seg [data-mode]');
  if (modeBtn) { setReadingMode(modeBtn.dataset.mode); return; }

  // AI 服务商预设
  const provBtn = t.closest('.prov[data-prov]');
  if (provBtn) { selectProvider(provBtn.dataset.prov); return; }

  // 阅读外观：字体 / 版心
  const setFontBtn = t.closest('#rp-font [data-set-font]');
  if (setFontBtn) { S.prefs.fontFamily = setFontBtn.dataset.setFont === 'sans' ? 'sans' : 'serif'; savePrefs(); syncReaderPop(); return; }
  const setWidthBtn = t.closest('#rp-width [data-set-width]');
  if (setWidthBtn) { S.prefs.pageWidth = setWidthBtn.dataset.setWidth || 'normal'; savePrefs(); syncReaderPop(); return; }

  // 生词本筛选
  const filterBtn = t.closest('#vocab-filter [data-filter]');
  if (filterBtn) { V.filter = filterBtn.dataset.filter; renderVocab(); return; }

  // 默认考纲
  const themeBtn = t.closest('[data-theme-set]');
  if (themeBtn) {
    const v = ['light', 'dark', 'system'].includes(themeBtn.dataset.themeSet) ? themeBtn.dataset.themeSet : 'light';
    S.prefs.theme = v;
    savePrefs();
    initTheme();
    if (S.view === 'settings' && S.settingsTab === 'appearance') renderSettings();
    return;
  }
  const beyondBtn = t.closest('[data-beyond-policy]');
  if (beyondBtn) { setBeyondPolicy(beyondBtn.dataset.beyondPolicy); return; }
  const examBtn = t.closest('.exam-opt[data-exam]');
  if (examBtn) {
    try {
      await api('/api/config', { exam: examBtn.dataset.exam });
      S.state = await api('/api/state');
      renderSettings();
      toast(`默认考纲已设为「${examName(examBtn.dataset.exam)}」`, 'success');
    } catch (err) { toast(err.message, 'error'); }
    return;
  }

  // 点击书库的书籍卡片 → 继续阅读（点卡片上的按钮不触发）
  const cardEl = t.closest('.book-card[data-id]');
  if (cardEl && S.view === 'library' && !t.closest('button, a, input, select, textarea')) {
    const b = ((S.state && S.state.books) || []).find((x) => x.id === cardEl.dataset.id);
    if (b) { location.hash = `#/book/${b.id}/${b.last_chapter || 0}`; return; }
  }

  // data-act 动作
  const actEl = t.closest('[data-act]');
  if (!actEl) return;
  const act = actEl.dataset.act;

  // --- 书库 ---
  if (act === 'read' || act === 'manage' || act === 'delete' || act === 'append' || act === 'info') {
    const card = actEl.closest('.book-card');
    if (!card) return;
    const id = card.dataset.id;
    const b = ((S.state && S.state.books) || []).find((x) => x.id === id);
    if (!b) return;
    if (act === 'read') { location.hash = `#/book/${id}/${b.last_chapter || 0}`; }
    else if (act === 'manage') { openManageModal(id); }
    else if (act === 'info') { openBookInfoModal(id); }
    else if (act === 'append') { openAppendModal(id); }
    else if (act === 'delete') {
      if (!confirm(`确定删除《${b.title}》吗？\n已翻译的译文、生词本里的关联记录不会跟着删，但这本书的进度和译文会被永久删除，无法恢复。`)) return;
      try {
        await api(`/api/book/${id}/delete`, {});
        toast('已删除');
        await refreshState();
        renderBooksGrid();
      } catch (err) { toast(err.message, 'error'); }
    }
    return;
  }

  // --- 其他页面 ---
  if (S.view !== 'reader') {
    const sidCarrier = actEl.closest('[data-sid]');
    const sid = sidCarrier ? sidCarrier.dataset.sid : '';
    if (act === 'svc-add') openServiceForm(null);
    else if (act === 'svc-edit') openServiceForm(sid);
    else if (act === 'svc-test' || act === 'svc-default' || act === 'svc-del') serviceAction(act, sid);
    else if (act === 'svc-test-form') testServiceForm();
    else if (act === 'svc-save') saveServiceForm();
    else if (act === 'svc-cancel') { S.svcForm = null; renderSettings(); }
    else if (act === 'svc-sync') syncServiceModels();
    else if (act === 'svc-pick-default') { if (S.svcForm) { S.svcForm.model = actEl.dataset.model || ''; renderModelPicker(); } }
    else if (act === 'svc-manual-add') manualAddModel();
    else if (act === 'svc-manual-toggle') {
      if (S.svcForm) {
        S.svcForm.manualMode = !S.svcForm.manualMode;
        const row = $('#svc-manual-row');
        if (row) row.hidden = !S.svcForm.manualMode;
        actEl.textContent = S.svcForm.manualMode ? '收起手动输入' : '手动输入';
        if (S.svcForm.manualMode) { const inp = $('#svc-manual-input'); if (inp) inp.focus(); }
      }
    }
    else if (act === 'storage-change') changeStorage();
    else if (act === 'storage-open') openStorageFolder();
    else if (act === 'add-book') openAddMenu();
    else if (act === 'check-update') checkUpdate();
    else if (act === 'online-add') addOnlineBook(actEl);
    else if (act === 'stats-expand') { S.statsExpand = !S.statsExpand; renderHome(); }
    else if (act === 'focus-online-search') { const el = $('#online-search'); if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); setTimeout(() => el.focus(), 250); } }
    else if (act === 'vocab-del') {
      const card = actEl.closest('.vocab-card');
      if (card) deleteVocab(card.dataset.word);
    } else if (act === 'note-edit') {
      const ent = findNote(actEl.dataset.nid);
      if (ent) openNoteEditor(ent);
    } else if (act === 'note-del') deleteNoteById(actEl.dataset.nid);
    else if (act === 'note-jump') jumpToNote(actEl.dataset.nid);
    else if (act === 'booknote-edit') openBookNoteEditor(actEl.dataset.bid, actEl.dataset.title || '');
    else if (act === 'booknote-del') deleteBookNote(actEl.dataset.bid);
    else if (act === 'review-start') startReview();
    else if (act === 'rv-reveal') { if (V.review) { V.review.revealed = true; renderReview(); } }
    else if (act === 'rv-close') closeReview();
    return;
  }

  switch (act) {
    case 'toggle-zh': {
      const para = actEl.closest('.para');
      const zhEl = para ? para.querySelector('.zh-orig') : null;
      if (!para || !zhEl) break;
      const opening = zhEl.hidden;
      zhEl.hidden = !opening;
      para.classList.toggle('zh-open', opening && S.prefs.mode === 'en');
      actEl.textContent = opening && S.prefs.mode === 'en' ? '原' : '译';
      actEl.title = opening ? '隐藏中文原文' : '显示中文原文';
      break;
    }
    case 'speak-para': {
      const para = actEl.closest('.para');
      if (!para) break;
      if (S.tts && S.tts.playing) { ttsStop(); break; }
      const i = +para.dataset.i;
      if (!ttsParaText(i).trim()) { toast('这一段还没有英文内容'); break; }
      ttsSpeakList([i]);
      break;
    }
    case 'tts-chapter':
      ttsChapter();
      break;
    case 'toggle-fullscreen':
      toggleFullscreen();
      break;
    case 'set-font-family': {
      S.prefs.fontFamily = actEl.dataset.value === 'sans' ? 'sans' : 'serif';
      savePrefs();
      syncReaderPop();
      break;
    }
    case 'set-page-width': {
      S.prefs.pageWidth = ['narrow', 'normal', 'wide'].includes(actEl.dataset.value) ? actEl.dataset.value : 'normal';
      savePrefs();
      syncReaderPop();
      break;
    }
    case 'tr-chapter':
    case 'continue-chapter':
      if (isOrigBook()) { toast('英文原版书不需要翻译，直接点词精读即可'); break; }
      startTranslate(R.bookId, { mode: 'list', chapters: [R.idx] });
      break;
    case 'tr-next5':
      if (isOrigBook()) { toast('英文原版书不需要翻译，直接点词精读即可'); break; }
      startTranslate(R.bookId, { mode: 'from', start: R.idx, count: 5 });
      break;
    case 'tr-all':
      if (isOrigBook()) { toast('英文原版书不需要翻译，直接点词精读即可'); break; }
      startTranslate(R.bookId, { mode: 'remaining' });
      break;
    case 'tr-pick':
      if (isOrigBook()) { toast('英文原版书不需要翻译，直接点词精读即可'); break; }
      openTranslatePicker();
      break;
    case 'failed-chapters':
      if (isOrigBook()) break;
      openFailedModal();
      break;
    case 'cleanup-chapter':
      if (isOrigBook()) break;
      startTranslate(R.bookId, { mode: 'cleanup', chapters: [R.idx] });
      break;
    case 'online-refresh':
      (async () => {
        try {
          R.meta = await api(`/api/book/${R.bookId}`);
          R.chapter = await api(`/api/book/${R.bookId}/chapter/${R.idx}`);
        } catch (err) { toast(err.message, 'error'); }
        renderReader(true);
      })();
      break;
    case 'cancel-job':
      try { await api(`/api/book/${R.bookId}/cancel`, {}); toast('正在取消翻译…'); } catch (err) { toast(err.message, 'error'); }
      break;
    case 'prev':
      if (R.idx > 0) location.hash = `#/book/${R.bookId}/${R.idx - 1}`;
      break;
    case 'next':
      if (R.meta && R.idx < R.meta.chapters.length - 1) location.hash = `#/book/${R.bookId}/${R.idx + 1}`;
      break;
    case 'font-dec':
      S.prefs.fontSize = Math.max(15, (S.prefs.fontSize || 20) - 1);
      savePrefs();
      syncReaderPop();
      break;
    case 'font-inc':
      S.prefs.fontSize = Math.min(28, (S.prefs.fontSize || 20) + 1);
      savePrefs();
      syncReaderPop();
      break;
    case 'ai-word':
      runWordExplain();
      break;
    default:
      break;
  }
});

document.addEventListener('input', (e) => {
  if (!e.target) return;
  if (e.target.id === 'svc-base') {
    const ep = $('#svc-endpoint');
    if (ep) ep.textContent = endpointPreview(e.target.value);
  } else if (e.target.id === 'svc-model-filter' && S.svcForm) {
    S.svcForm.filter = e.target.value;
    renderModelPicker();
    const el = $('#svc-model-filter');
    if (el) { el.focus(); try { el.setSelectionRange(el.value.length, el.value.length); } catch (err) { /* ignore */ } }
  }
});

document.addEventListener('change', (e) => {
  const cb = e.target;
  if (!cb || !cb.matches || !cb.matches('[data-model-toggle]')) return;
  const f = S.svcForm;
  if (!f) return;
  const id = cb.dataset.modelToggle;
  f.models = f.models || [];
  if (cb.checked) {
    if (!f.models.includes(id)) f.models.push(id);
    if (!f.model) f.model = id;
  } else {
    f.models = f.models.filter((x) => x !== id);
    if (f.model === id) f.model = f.models[0] || '';
  }
  renderModelPicker();
});

// 点外面关闭：阅读外观浮层 / 单词弹窗（用 composedPath，弹窗内容重绘后事件目标已脱离 DOM 也能正确判断）
document.addEventListener('click', (e) => {
  const t = e.target;
  const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
  const rpop = $('#reader-pop');
  const inAa = path.includes(rpop) || (t instanceof Element && !!t.closest('.aa-wrap'));
  if (rpop && !rpop.hidden && !inAa) {
    rpop.hidden = true;
    const b = $('#btn-aa');
    if (b) b.classList.remove('active');
  }
  const pop = $('#word-pop');
  const inPop = path.includes(pop) || (t instanceof Element && !!t.closest('#word-pop'));
  const inSkip = t instanceof Element && (t.closest('.w') || t.closest('.gloss') || t.closest('#sel-chip'));
  if (R.popup && !inPop && !inSkip) hidePopup();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target && e.target.id === 'svc-manual-input') {
    e.preventDefault();
    manualAddModel();
    return;
  }
  if (e.key === 'F11') {
    e.preventDefault();
    toggleFullscreen();
    return;
  }
  if (e.key === 'Escape') {
    if (R.popup) { hidePopup(); return; }
    const mask = $('#modal-mask');
    if (mask) { $('#modal-root').innerHTML = ''; return; }
    if (V.review) { closeReview(); return; }
    const rpop = $('#reader-pop');
    if (rpop && !rpop.hidden) { rpop.hidden = true; const b = $('#btn-aa'); if (b) b.classList.remove('active'); return; }
    if (S.isFullscreen || document.fullscreenElement) toggleFullscreen(true);
    return;
  }
  const tag = (e.target && e.target.tagName) || '';
  if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
  if (S.view !== 'reader' || !R.meta) return;
  if ((e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'F')) {
    e.preventDefault();
    openBookSearchModal();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'B')) {
    e.preventDefault();
    addBookmarkHere();
    return;
  }
  if (e.key === 'ArrowLeft' && R.idx > 0) { location.hash = `#/book/${R.bookId}/${R.idx - 1}`; }
  else if (e.key === 'ArrowRight' && R.idx < R.meta.chapters.length - 1) { location.hash = `#/book/${R.bookId}/${R.idx + 1}`; }
});

// 窗口尺寸变化：虚拟目录重新计算可视窗口
let tocResizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(tocResizeTimer);
  tocResizeTimer = setTimeout(() => {
    if (S.view === 'reader' && R.meta && $('#toc-list')) {
      R._tocWin = '';
      renderTocWindow(true);
    }
  }, 120);
});

// ---------------- 路由与启动 ----------------
async function route() {
  hidePopup();
  hideChip();
  $('#modal-root').innerHTML = '';
  V.review = null;
  S.svcForm = null;
  const h = location.hash.replace(/^#\/?/, '');
  if (!h.startsWith('book/') && S.view === 'reader') {
    stopReadingClock(true);   // 离开阅读器：把这次阅读时长记下来
    stopOnlinePoll();
    ttsStop();
    R.prefetch = null;
    if (S.isFullscreen || document.fullscreenElement) toggleFullscreen(true);   // 离开阅读器自动退出全屏，避免界面缺少导航
  }
  if (h.startsWith('book/')) {
    const parts = h.split('/');
    await showReader(parts[1], parts[2] !== undefined ? parseInt(parts[2], 10) : 0);
  } else if (h === 'library') {
    await showLibrary();
  } else if (h === 'notes' || h === 'notes/excerpts') {
    await showNotes('excerpts');
  } else if (h === 'notes/books') {
    await showNotes('books');
  } else if (h === 'vocab') {
    await showVocab();
  } else if (h === 'stats' || h === 'vocab/stats') {
    await showHome('stats');   // 兼容旧地址
  } else if (h === 'home/stats') {
    await showHome('stats');
  } else if (h === 'home/overview' || h === 'home') {
    await showHome('overview');
  } else if (h === 'settings' || h === 'settings/') {
    await showSettings('ai');
  } else if (h.startsWith('settings/')) {
    await showSettings(h.split('/')[1]);
  } else {
    await showHome('overview');
  }
}

(async function init() {
  if (window.novelDesktop) document.body.classList.add('desktop');
  applyReaderVars();
  initTheme();
  window.addEventListener('hashchange', route);
  try {
    await refreshState();
  } catch (e) {
    $('#app').innerHTML = '<main class="page"><div class="page-inner"><div class="empty">连不上本地服务，请重新打开「小说精读器」。</div></div></main>';
    return;
  }
  if (S.state.active_job && S.state.active_job.status === 'running') {
    S.trackingBookId = S.state.active_job.book_id;
    showJobChip(S.state.active_job);
    startPolling();
  }
  await route();
})();

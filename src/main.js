const { app, BrowserWindow, ipcMain, session, desktopCapturer, globalShortcut, screen, shell, Notification, Tray, Menu, nativeImage, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const net = require('net');
const { startServer } = require('./server');
const { Discovery } = require('./discovery');

// LAN'da gerçek IP adayları kullanılsın (mDNS gizleme kapalı), arka planda ses kısılmasın.
app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns,CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.setAppUserModelId('LanChat');

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

const configFile = () => path.join(app.getPath('userData'), 'config.json');
let config = {
  manualServer: '',
  closeToTray: true,
  autostart: false,
  overlay: { enabled: true, onlySpeaking: false, scale: 1, opacity: 0.85, display: 'primary', corner: 'tl' },
  ptt: { enabled: false, bind: null },
};
let tray = null;
let quitting = false;
const startHidden = process.argv.includes('--hidden');
let win = null;
let overlay = null;
let hosted = null; // { server, info }
let selectedSource = null;
const discovery = new Discovery();

function loadConfig() {
  try {
    const c = JSON.parse(fs.readFileSync(configFile(), 'utf8'));
    config = { ...config, ...c, overlay: { ...config.overlay, ...(c.overlay || {}) }, ptt: { ...config.ptt, ...(c.ptt || {}) } };
  } catch {}
}
function saveConfig() {
  try {
    fs.writeFileSync(configFile(), JSON.stringify(config, null, 2));
  } catch {}
}

function createWindow() {
  win = new BrowserWindow({
    width: 1240,
    height: 780,
    minWidth: 900,
    minHeight: 560,
    frame: false,
    backgroundColor: '#1e1f22',
    title: 'LanChat',
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    show: !startHidden,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.on('maximize', () => win.webContents.send('maximized', true));
  win.on('unmaximize', () => win.webContents.send('maximized', false));
  win.on('close', (e) => {
    if (!quitting && config.closeToTray && tray) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on('closed', () => {
    win = null;
    app.quit();
  });
}

function showWin() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}
function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'renderer', 'tray.png')).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('LanChat');
  tray.on('click', showWin);
  tray.on('right-click', toggleMini);
}

// ---- Tepsi mini paneli ----
let mini = null;
let miniState = null;
let miniHiddenAt = 0;
const MINI_W = 380;
const MINI_H = 580;
function ensureMini() {
  if (mini && !mini.isDestroyed()) return mini;
  mini = new BrowserWindow({
    width: MINI_W,
    height: MINI_H,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    backgroundColor: '#1e1f22',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
  });
  mini.loadFile(path.join(__dirname, 'renderer', 'mini.html'));
  mini.on('blur', () => {
    if (mini && !mini.isDestroyed() && mini.isVisible()) {
      mini.hide();
      miniHiddenAt = Date.now();
    }
  });
  mini.webContents.on('did-finish-load', () => miniState && mini.webContents.send('mini-state', miniState));
  return mini;
}
global.toggleMini = () => toggleMini();
function toggleMini() {
  const m = ensureMini();
  if (m.isVisible()) return m.hide();
  // Tepsi ikonuna tıklama pencereyi önce blur edip kapatıyor; hemen yeniden açmayalım.
  if (Date.now() - miniHiddenAt < 250) return;
  const tb = tray.getBounds();
  const wa = screen.getDisplayMatching(tb).workArea;
  let x = Math.round(tb.x + tb.width / 2 - MINI_W / 2);
  let y = tb.y > wa.y + wa.height / 2 ? tb.y - MINI_H - 8 : tb.y + tb.height + 8;
  x = Math.max(wa.x + 8, Math.min(x, wa.x + wa.width - MINI_W - 8));
  y = Math.max(wa.y + 8, Math.min(y, wa.y + wa.height - MINI_H - 8));
  m.setBounds({ x, y, width: MINI_W, height: MINI_H });
  if (win) win.webContents.send('mini-request');
  m.show();
  m.focus();
}
ipcMain.on('mini-state', (e, st) => {
  miniState = st;
  if (mini && !mini.isDestroyed()) mini.webContents.send('mini-state', st);
  if (tray && st) tray.setToolTip(`LanChat — ${st.connected ? `${st.onlineCount} çevrimiçi` : 'bağlanıyor…'}${st.voiceChName ? ` • ${st.voiceChName}` : ''}`);
});
ipcMain.on('mini-action', (e, a) => {
  if (!a) return;
  if (a.type === 'quit') {
    quitting = true;
    return app.quit();
  }
  if (a.type === 'hide') return mini && mini.hide();
  if (a.type === 'open' || a.type === 'settings' || a.type === 'openText') {
    if (mini) mini.hide();
    showWin();
  }
  if (win && a.type !== 'open') win.webContents.send('mini-action', a);
});

function applyAutostart() {
  try {
    app.setLoginItemSettings({ openAtLogin: !!config.autostart, args: ['--hidden'] });
  } catch {}
}

// ---- Oyun içi overlay (sol üst, tıklamalar içinden geçer) ----
function ensureOverlay() {
  if (overlay && !overlay.isDestroyed()) return overlay;
  overlay = new BrowserWindow({
    width: OV_W,
    height: OV_H,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setIgnoreMouseEvents(true);
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.loadFile(path.join(__dirname, 'renderer', 'overlay.html'));
  positionOverlay();
  return overlay;
}
const OV_W = 340;
const OV_H = 560;
function positionOverlay() {
  if (!overlay || overlay.isDestroyed()) return;
  const all = screen.getAllDisplays();
  const d = all.find((x) => String(x.id) === String(config.overlay.display)) || screen.getPrimaryDisplay();
  const b = d.bounds;
  const c = config.overlay.corner || 'tl';
  const x = c.endsWith('r') ? b.x + b.width - OV_W - 8 : b.x + 8;
  const y = c.startsWith('b') ? b.y + b.height - OV_H - 56 : b.y + 8;
  overlay.setBounds({ x, y, width: OV_W, height: OV_H });
}
ipcMain.handle('displays', () => {
  const primary = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, i) => ({ id: String(d.id), label: `Ekran ${i + 1}${d.id === primary ? ' (ana ekran)' : ''} — ${d.size.width}×${d.size.height}` }));
});
let lastOverlayState = null;
function updateOverlay(state) {
  lastOverlayState = state;
  const show = config.overlay.enabled && state && state.members && state.members.length;
  if (!show) {
    if (overlay && !overlay.isDestroyed()) overlay.hide();
    return;
  }
  const o = ensureOverlay();
  const push = () => o.webContents.send('overlay-state', { ...state, cfg: config.overlay });
  if (o.webContents.isLoading()) o.webContents.once('did-finish-load', push);
  else push();
  if (!o.isVisible()) o.showInactive();
}
setInterval(() => {
  if (overlay && !overlay.isDestroyed() && overlay.isVisible()) overlay.moveTop();
}, 4000);

// ---- Sunucu bulma / barındırma ----
async function becomeHost() {
  const dataFile = path.join(app.getPath('userData'), 'server-state.json');
  let port = 47801;
  let server;
  for (let i = 0; i < 20; i++) {
    try {
      server = await startServer({ port: port + i, dataFile });
      break;
    } catch (e) {
      if (e.code !== 'EADDRINUSE') throw e;
    }
  }
  const addrs = [];
  for (const list of Object.values(os.networkInterfaces())) for (const i of list || []) if (i.family === 'IPv4' && !i.internal) addrs.push(i.address);
  const info = { port: server.port, started: Date.now(), hostId: crypto.randomBytes(6).toString('hex'), name: os.hostname(), addrs };
  hosted = { server, info };
  await discovery.host(info);
  return server.port;
}
let conflictBusy = false;
discovery.onConflict = async (other) => {
  // Daha eski ve ULAŞILABİLİR bir sunucu varsa bizimkini kapat; istemciler onu bulur.
  if (!hosted || conflictBusy) return;
  conflictBusy = true;
  try {
    if (!(await reachable(other)) || !hosted) return;
    const h = hosted;
    hosted = null;
    discovery.stopHosting();
    h.server.close();
  } finally {
    conflictBusy = false;
  }
};
// Bir adrese TCP ile ulaşılabiliyor mu? (güvenlik duvarı / yanlış ağ kartı tespiti)
function probe(host, port, ms = 1500) {
  return new Promise((resolve) => {
    const sock = net.createConnection({ host, port });
    const done = (ok) => { sock.destroy(); resolve(ok); };
    sock.setTimeout(ms, () => done(false));
    sock.once('connect', () => done(true));
    sock.once('error', () => done(false));
  });
}
async function reachable(h) {
  const cands = [...new Set([h.address, ...(h.addrs || [])])];
  const results = await Promise.all(cands.map(async (a) => ((await probe(a, h.port)) ? a : null)));
  return results.find(Boolean) || null;
}
let forceHost = false;
ipcMain.handle('force-host', () => { forceHost = true; });
ipcMain.handle('find-server', async () => {
  if (config.manualServer) {
    const s = config.manualServer.trim();
    return { url: s.startsWith('ws') ? s : `ws://${s.includes(':') ? s : s + ':47801'}`, host: false, manual: true };
  }
  if (hosted) return { url: `ws://127.0.0.1:${hosted.server.port}`, host: true };
  if (!forceHost) {
    const hosts = await discovery.find(1200 + Math.random() * 1200);
    if (hosted) return { url: `ws://127.0.0.1:${hosted.server.port}`, host: true };
    for (const h of hosts) {
      const addr = await reachable(h);
      if (addr) return { url: `ws://${addr}:${h.port}`, host: false, hostName: h.name };
    }
    if (hosts.length) return { error: 'unreachable', hostName: hosts[0].name || '', hostIp: hosts[0].address };
  }
  if (!hosted) await becomeHost();
  return { url: `ws://127.0.0.1:${hosted.server.port}`, host: true };
});

ipcMain.handle('info', () => {
  const addrs = [];
  for (const list of Object.values(os.networkInterfaces()))
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) addrs.push(i.address);
  return { version: app.getVersion(), addrs, hosting: hosted ? hosted.server.port : 0, hostname: os.hostname() };
});

ipcMain.handle('get-config', () => config);
ipcMain.handle('set-config', (e, partial) => {
  const prevPtt = JSON.stringify(config.ptt);
  config = { ...config, ...partial };
  saveConfig();
  if (JSON.stringify(config.ptt) !== prevPtt) setupPtt();
  if (partial.overlay) {
    positionOverlay();
    updateOverlay(lastOverlayState);
  }
  if ('autostart' in partial) applyAutostart();
  return config;
});

ipcMain.on('win', (e, action) => {
  if (!win) return;
  if (action === 'min') win.minimize();
  else if (action === 'max') win.isMaximized() ? win.unmaximize() : win.maximize();
  else if (action === 'close') win.close();
  else if (action === 'flash' && !win.isFocused()) win.flashFrame(true);
});
ipcMain.on('overlay', (e, state) => updateOverlay(state));
ipcMain.on('notify', (e, { title, body }) => {
  if (win && win.isFocused()) return;
  if (Notification.isSupported()) {
    const n = new Notification({ title, body, silent: true, icon: path.join(__dirname, 'renderer', 'icon.png') });
    n.on('click', showWin);
    n.show();
  }
});

// ---- Ekran paylaşımı ----
ipcMain.handle('get-sources', async () => {
  const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 }, fetchWindowIcons: true });
  return sources
    .filter((s) => s.name && !/^LanChat/.test(s.name))
    .map((s) => ({ id: s.id, name: s.name, thumb: s.thumbnail.toDataURL(), icon: s.appIcon ? s.appIcon.toDataURL() : '', screen: s.id.startsWith('screen') }));
});
ipcMain.handle('select-source', (e, id, audio) => {
  selectedSource = { id, audio };
});

// ---- Bas-konuş (global, oyun içindeyken de çalışır) ----
let hook = null;
let pttDown = false;
let capturing = null;
function loadHook() {
  if (hook !== null) return hook;
  try {
    hook = require('uiohook-napi');
  } catch (e) {
    console.warn('uiohook yüklenemedi', e.message);
    hook = false;
  }
  return hook;
}
function keyName(code) {
  const h = loadHook();
  if (!h) return String(code);
  for (const [k, v] of Object.entries(h.UiohookKey)) if (v === code) return k;
  return `Tuş ${code}`;
}
let hookStarted = false;
function setupPtt() {
  const h = loadHook();
  if (!h) return;
  const need = (config.ptt.enabled && config.ptt.bind) || capturing;
  if (need && !hookStarted) {
    h.uIOhook.on('keydown', (e) => onInput('key', e.keycode, true));
    h.uIOhook.on('keyup', (e) => onInput('key', e.keycode, false));
    h.uIOhook.on('mousedown', (e) => onInput('mouse', e.button, true));
    h.uIOhook.on('mouseup', (e) => onInput('mouse', e.button, false));
    h.uIOhook.start();
    hookStarted = true;
  } else if (!need && hookStarted) {
    h.uIOhook.removeAllListeners();
    h.uIOhook.stop();
    hookStarted = false;
  }
}
function onInput(type, code, down) {
  if (capturing && down) {
    if (type === 'mouse' && code === 1) return; // sol tık atanmaz
    const c = capturing;
    capturing = null;
    c({ type, code, name: type === 'mouse' ? `Fare ${code}` : keyName(code) });
    setupPtt();
    return;
  }
  const b = config.ptt.bind;
  if (!config.ptt.enabled || !b || b.type !== type || b.code !== code) return;
  if (pttDown === down) return;
  pttDown = down;
  if (win) win.webContents.send('ptt', down);
}
ipcMain.handle('capture-bind', () => {
  if (!loadHook()) return null;
  return new Promise((resolve) => {
    capturing = resolve;
    setupPtt();
    setTimeout(() => {
      if (capturing === resolve) {
        capturing = null;
        setupPtt();
        resolve(null);
      }
    }, 10000);
  });
});
ipcMain.handle('hook-available', () => !!loadHook());

app.whenReady().then(() => {
  loadConfig();
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((wc, perm, cb) => cb(true));
  ses.setPermissionCheckHandler(() => true);
  ses.setDisplayMediaRequestHandler(async (req, cb) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
      const src = sources.find((s) => selectedSource && s.id === selectedSource.id) || sources[0];
      cb({ video: src, audio: selectedSource && selectedSource.audio ? 'loopback' : undefined });
    } catch {
      cb({});
    }
  });
  createWindow();
  createTray();
  applyAutostart();
  screen.on('display-removed', positionOverlay);
  screen.on('display-added', positionOverlay);
  setInterval(() => {
    if (win) win.webContents.send('idle', powerMonitor.getSystemIdleTime());
  }, 30000);
  globalShortcut.register('CommandOrControl+Shift+M', () => win && win.webContents.send('hotkey', 'mute'));
  globalShortcut.register('CommandOrControl+Shift+D', () => win && win.webContents.send('hotkey', 'deaf'));
  setupPtt();
});

app.on('second-instance', showWin);
app.on('before-quit', () => (quitting = true));

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (hookStarted) hook.uIOhook.stop();
  if (hosted) hosted.server.close();
});

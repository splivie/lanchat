const { app, BrowserWindow, ipcMain, session, desktopCapturer, globalShortcut, screen, shell, Notification, Tray, Menu, nativeImage, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const net = require('net');
const { startServer } = require('./server');
const { Discovery } = require('./discovery');
const { Hotkeys, validBind, sameCombo, sortKeys, normId } = require('./hotkeys');

// LAN'da gerçek IP adayları kullanılsın (mDNS gizleme kapalı), arka planda ses kısılmasın.
app.commandLine.appendSwitch('disable-features', 'WebRtcHideLocalIpsWithMdns,CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.setAppUserModelId('LanChat');
// Geliştirme: kurulu LanChat açıkken ayrı bir ayar klasörüyle test kopyası çalıştırmak için.
if (process.env.LANCHAT_PROFILE) app.setPath('userData', path.resolve(process.env.LANCHAT_PROFILE));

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
  binds: null, // eylem -> { keys: ['k29', 'k50'], label: 'Ctrl + M' } | null
};
const BIND_ACTIONS = ['mute', 'deaf', 'ptt', 'overlay'];
const defaultBinds = () => ({
  mute: { keys: ['k29', 'k42', 'k50'], label: 'Ctrl + Shift + M' },
  deaf: { keys: ['k29', 'k42', 'k32'], label: 'Ctrl + Shift + D' },
  ptt: null,
  overlay: null,
});
let tray = null;
let quitting = false;
const startHidden = process.argv.includes('--hidden');
let win = null;
let overlay = null;
let hosted = null; // { server, info }
let selectedSource = null;
const discovery = new Discovery();

// Yarım yazılmış dosya bırakmamak için önce geçici dosyaya yazıp yerine taşır.
function writeJsonAtomic(file, obj) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
  fs.renameSync(tmp, file);
}
function readJson(file) {
  for (const f of [file, `${file}.tmp`]) {
    try {
      return JSON.parse(fs.readFileSync(f, 'utf8'));
    } catch {}
  }
  return null;
}

function loadConfig() {
  const c = readJson(configFile()) || {};
  const { ptt: oldPtt, ...rest } = c;
  config = { ...config, ...rest, overlay: { ...config.overlay, ...(c.overlay || {}) } };
  if (!c.binds || typeof c.binds !== 'object') {
    // 1.2.0'dan geçiş: kısayollar sabitti, bas-konuş tuşu config.ptt.bind içindeydi.
    config.binds = defaultBinds();
    const b = oldPtt && oldPtt.bind;
    if (b && (b.type === 'key' || b.type === 'mouse') && Number.isFinite(b.code)) {
      const keys = [`${b.type === 'mouse' ? 'm' : 'k'}${b.code}`];
      config.binds.ptt = { keys, label: hotkeys.label(keys) };
    }
  }
  const binds = {};
  for (const a of BIND_ACTIONS) binds[a] = validBind(config.binds[a]) ? config.binds[a] : null;
  config.binds = binds;
  saveConfig();
}
function saveConfig() {
  try {
    writeJsonAtomic(configFile(), config);
  } catch (e) {
    console.warn('ayarlar kaydedilemedi', e.message);
  }
}

// ---- Arayüz ayarları (ses, profil, efektler…) dosyada tutulur ----
// localStorage, Windows kapanırken uygulama tepside açıkken diske yazılamayabiliyor; bu dosya hemen yazılır.
const storeFile = () => path.join(app.getPath('userData'), 'settings.json');
let uiStore = null;
let uiStoreTimer = null;
function loadUiStore() {
  if (!uiStore) uiStore = readJson(storeFile()) || {};
  return uiStore;
}
function flushUiStore() {
  clearTimeout(uiStoreTimer);
  uiStoreTimer = null;
  if (!uiStore) return;
  try {
    writeJsonAtomic(storeFile(), uiStore);
  } catch (e) {
    console.warn('arayüz ayarları kaydedilemedi', e.message);
  }
}
ipcMain.on('store-all', (e) => {
  e.returnValue = loadUiStore();
});
ipcMain.on('store-set', (e, key, value) => {
  if (typeof key !== 'string') return;
  const s = loadUiStore();
  if (value === undefined || value === null) delete s[key];
  else s[key] = value;
  clearTimeout(uiStoreTimer);
  uiStoreTimer = setTimeout(flushUiStore, 300);
});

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
  // Arka plan kısıtlaması kapalı olduğu için sayfa gizlendiğini kendisi anlayamaz; biz söyleyelim
  // (gizliyken ekran paylaşımı görüntüsü alınmaz, animasyonlar durur).
  const visible = () => win && !win.isDestroyed() && win.webContents.send('win-visible', win.isVisible() && !win.isMinimized());
  for (const ev of ['show', 'hide', 'minimize', 'restore']) win.on(ev, visible);
  win.webContents.on('did-finish-load', visible);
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
  // Windows kapanırken/oturum kapanırken bekleyen ayarları hemen diske yaz.
  win.on('session-end', () => {
    flushUiStore();
    saveConfig();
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
  // Panel kapalıyken ana pencere ona durum göndermesin (gizli panel boşuna yeniden çizilmesin).
  mini.on('show', () => miniVisible(true));
  mini.on('hide', () => miniVisible(false));
  mini.webContents.on('did-finish-load', () => miniState && mini.webContents.send('mini-state', miniState));
  return mini;
}
function miniVisible(v) {
  if (win) win.webContents.send('mini-visible', v);
  if (v && miniState && mini && !mini.webContents.isLoading()) mini.webContents.send('mini-state', miniState);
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
let trayTip = '';
ipcMain.on('mini-state', (e, st) => {
  miniState = st;
  if (mini && !mini.isDestroyed() && mini.isVisible()) mini.webContents.send('mini-state', st);
  const tip = st ? `LanChat — ${st.connected ? `${st.onlineCount} çevrimiçi` : 'bağlanıyor…'}${st.voiceChName ? ` • ${st.voiceChName}` : ''}` : 'LanChat';
  if (tray && tip !== trayTip) tray.setToolTip((trayTip = tip));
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
  const { binds, ptt, ...safe } = partial || {}; // kısayollar yalnızca set-bind ile değişir
  config = { ...config, ...safe };
  saveConfig();
  if (safe.overlay) {
    positionOverlay();
    updateOverlay(lastOverlayState);
  }
  if ('autostart' in safe) applyAutostart();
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

// ---- Kısayollar (global, oyun içindeyken de çalışır; kombinasyon ve fare tuşları) ----
let hook = null;
let hookStarted = false;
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
function keyNames() {
  const h = loadHook();
  const out = {};
  if (h) for (const [name, code] of Object.entries(h.UiohookKey)) if (!(code in out)) out[code] = name;
  return out;
}
const hotkeys = new Hotkeys({ onAction: onHotkeyAction });
function onHotkeyAction(action, down) {
  if (action === 'ptt') return win && win.webContents.send('ptt', down);
  if (!down) return;
  if (action === 'overlay') {
    config.overlay = { ...config.overlay, enabled: !config.overlay.enabled };
    saveConfig();
    updateOverlay(lastOverlayState);
    return win && win.webContents.send('hotkey', config.overlay.enabled ? 'overlay-on' : 'overlay-off');
  }
  if (win) win.webContents.send('hotkey', action);
}
function startHook() {
  const h = loadHook();
  if (!h || hookStarted) return;
  h.uIOhook.on('keydown', (e) => hotkeys.input('k', e.keycode, true));
  h.uIOhook.on('keyup', (e) => hotkeys.input('k', e.keycode, false));
  h.uIOhook.on('mousedown', (e) => hotkeys.input('m', e.button, true));
  h.uIOhook.on('mouseup', (e) => hotkeys.input('m', e.button, false));
  h.uIOhook.start();
  hookStarted = true;
}
function applyBinds() {
  hotkeys.setBinds(config.binds);
  globalShortcut.unregisterAll();
  if (loadHook()) return startHook();
  // Yedek: global dinleyici yüklenemezse eski sabit kısayollar çalışsın.
  globalShortcut.register('CommandOrControl+Shift+M', () => onHotkeyAction('mute', true));
  globalShortcut.register('CommandOrControl+Shift+D', () => onHotkeyAction('deaf', true));
}
ipcMain.handle('hook-available', () => !!loadHook());
ipcMain.handle('capture-bind', () => {
  if (!loadHook()) return null;
  startHook();
  return hotkeys.startCapture();
});
ipcMain.handle('cancel-capture', () => hotkeys.cancelCapture());
// combo: { keys, label } | null (kaldır). Aynı kombinasyon başka eylemdeyse oradan alınır.
ipcMain.handle('set-bind', (e, action, combo) => {
  if (!BIND_ACTIONS.includes(action)) return { binds: config.binds, moved: null };
  let moved = null;
  let next = null;
  if (combo && validBind(combo)) {
    const keys = sortKeys(combo.keys.map(normId));
    next = { keys, label: String(combo.label || hotkeys.label(keys)).slice(0, 80) };
    for (const a of BIND_ACTIONS) {
      if (a !== action && config.binds[a] && sameCombo(config.binds[a].keys, keys)) {
        config.binds[a] = null;
        moved = a;
      }
    }
  }
  config.binds = { ...config.binds, [action]: next };
  saveConfig();
  applyBinds();
  return { binds: config.binds, moved };
});
ipcMain.handle('reset-binds', () => {
  config.binds = defaultBinds();
  saveConfig();
  applyBinds();
  return config.binds;
});

// ---- Otomatik güncelleme (GitHub Releases: splivie/lanchat) ----
// Açılışta ve 3 saatte bir kontrol eder, yeni sürümü arka planda indirir (yalnızca değişen parçalar),
// kullanıcı "Güncelle"ye basınca ya da uygulama kapanınca kurar.
// Modül ilk denetime kadar yüklenmez: açılış hafif kalsın.
let updater = null;
let updaterEnabled = false;
let updateState = { state: 'idle' };
function sendUpdate(st) {
  updateState = { ...st, current: app.getVersion() };
  if (win) win.webContents.send('update-state', updateState);
}
function loadUpdater() {
  if (updater || !updaterEnabled) return updater;
  try {
    ({ autoUpdater: updater } = require('electron-updater'));
  } catch (e) {
    console.warn('güncelleyici yüklenemedi', e.message);
    updaterEnabled = false;
    return null;
  }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on('checking-for-update', () => sendUpdate({ state: 'checking' }));
  updater.on('update-not-available', () => sendUpdate({ state: 'none' }));
  updater.on('update-available', (i) => sendUpdate({ state: 'downloading', version: i.version, percent: 0 }));
  updater.on('download-progress', (p) => sendUpdate({ state: 'downloading', version: updateState.version, percent: Math.round(p.percent || 0) }));
  updater.on('update-downloaded', (i) => sendUpdate({ state: 'ready', version: i.version }));
  updater.on('error', (e) => sendUpdate({ state: 'error', message: String((e && e.message) || e).split('\n')[0].slice(0, 200) }));
  return updater;
}
// Denetim hafif yoldan yapılır: electron-updater her denetimde ayrı bir tarayıcı oturumu açıp ~35 MB
// bellek tutuyor. Sürüm dosyasını kendimiz okuyoruz; güncelleyici yalnızca yeni sürüm varsa yüklenir.
const LATEST_YML = 'https://github.com/splivie/lanchat/releases/latest/download/latest.yml';
function isNewer(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
}
async function remoteVersion() {
  // Node'un fetch'i değil Electron'unki: Node TLS'i ilk kullanımda ~35 MB tutuyor, net.fetch ~1 MB.
  const r = await require('electron').net.fetch(LATEST_YML, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`Sürüm bilgisi alınamadı (HTTP ${r.status})`);
  const m = (await r.text()).match(/^version:\s*['"]?(\d+\.\d+\.\d+)/m);
  if (!m) throw new Error('Sürüm bilgisi okunamadı');
  return m[1];
}
async function checkUpdates() {
  if (updateState.state === 'downloading' || updateState.state === 'ready' || updateState.state === 'checking') return;
  if (!updater) {
    sendUpdate({ state: 'checking' });
    try {
      if (!isNewer(await remoteVersion(), app.getVersion())) return sendUpdate({ state: 'none' });
    } catch (e) {
      return sendUpdate({ state: 'error', message: String(e.message || e).slice(0, 200) });
    }
    updateState = { state: 'idle' };
  }
  const u = loadUpdater();
  if (u) await u.checkForUpdates().catch(() => {});
}
function setupUpdater() {
  if (!app.isPackaged) return; // geliştirme kopyası güncellenmez
  updaterEnabled = true;
  setTimeout(checkUpdates, 30000);
  setInterval(checkUpdates, 3 * 60 * 60 * 1000);
}
ipcMain.handle('update-state', () => ({ ...updateState, current: app.getVersion(), enabled: updaterEnabled }));
ipcMain.handle('update-check', async () => {
  if (!updaterEnabled) return { ...updateState, enabled: false };
  await checkUpdates();
  return updateState;
});
ipcMain.handle('update-install', () => {
  if (!updater || updateState.state !== 'ready') return false;
  quitting = true; // tepsiye küçültme kapatmayı engellemesin
  flushUiStore();
  setImmediate(() => updater.quitAndInstall(true, true)); // sessiz kur, bitince yeniden aç
  return true;
});

app.whenReady().then(() => {
  hotkeys.keyNames = keyNames();
  loadConfig();
  loadUiStore();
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
  // Uykudan/kilitten dönünce kaçırılmış tuş bırakmaları yüzünden takılı kalmasın.
  // Uykudan dönünce sunucu bağlantısı ölmüş olabilir: arayüz hemen yoklasın.
  powerMonitor.on('resume', () => {
    hotkeys.releaseAll();
    if (win) win.webContents.send('resumed');
  });
  powerMonitor.on('unlock-screen', () => hotkeys.releaseAll());
  applyBinds();
  setupUpdater();
});

app.on('second-instance', showWin);
app.on('before-quit', () => (quitting = true));

app.on('will-quit', () => {
  flushUiStore();
  globalShortcut.unregisterAll();
  if (hookStarted) hook.uIOhook.stop();
  if (hosted) hosted.server.close();
});

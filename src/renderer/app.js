'use strict';
// ============ Yardımcılar ============
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const LAN = window.lan || null;
if (!LAN) document.body.classList.add('web');

function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value' || (k in e && typeof v !== 'string')) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmtDur = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const fmtTime = (ts) => new Date(ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
function fmtDay(ts) {
  const d = new Date(ts), n = new Date();
  const y = new Date(n); y.setDate(n.getDate() - 1);
  if (d.toDateString() === n.toDateString()) return `Bugün ${fmtTime(ts)}`;
  if (d.toDateString() === y.toDateString()) return `Dün ${fmtTime(ts)}`;
  return `${d.toLocaleDateString('tr-TR')} ${fmtTime(ts)}`;
}
function toast(text, ms = 2600) {
  const t = el('div', { class: 'toast' }, text);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), ms);
}
// Ayarlar ana süreçteki settings.json dosyasında tutulur (localStorage yalnızca yedek ve eski sürümden geçiş için).
const FILE_STORE = (() => { try { return LAN && LAN.storeAll ? LAN.storeAll() || {} : null; } catch { return null; } })();
const store = {
  get(k, d) {
    if (FILE_STORE && k in FILE_STORE) return FILE_STORE[k];
    let v;
    try { const raw = localStorage.getItem(k); v = raw ? JSON.parse(raw) : undefined; } catch {}
    if (v === undefined) return d;
    if (FILE_STORE) { FILE_STORE[k] = v; LAN.storeSet(k, v); } // 1.2.0 ayarlarını dosyaya taşı
    return v;
  },
  set(k, v) {
    if (FILE_STORE) { FILE_STORE[k] = v; LAN.storeSet(k, v); }
    try { localStorage.setItem(k, JSON.stringify(v)); } catch {}
  },
};

const ICONS = window.ICONS;
const ICON_ALIAS = { head: 'headphones', gear: 'settings', screen: 'monitor-up', hang: 'phone-off', vol: 'volume-2', plusc: 'circle-plus', trash: 'trash-2', min: 'minus', max: 'square', full: 'maximize-2', edit: 'pencil' };
function ic(name, size = 20, sw = 2) {
  name = ICON_ALIAS[name] || name;
  const fill = name === 'play' || name === 'pause' ? 'currentColor' : 'none';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
}
const icEl = (name, size, extra) => el('span', { html: ic(name, size, extra), style: { display: 'contents' } });
const COLORS = ['#5865f2', '#eb459e', '#ed4245', '#f0b232', '#57f287', '#23a55a', '#1abc9c', '#3498db', '#9b59b6', '#e67e22', '#99aab5', '#2c2f33'];

// ============ Durum ============
const DEFAULT_SETTINGS = {
  inputDevice: 'default', outputDevice: 'default', inputGain: 100, outputVolume: 100,
  echo: true, noise: true, agc: false, mode: 'vad', threshold: -55, autoThreshold: false,
  pttDelay: 200, bitrate: 96, userVolumes: {}, sounds: true, notify: true,
  screenQuality: '1080p30', screenAudio: false, hear: false,
};
const S = {
  me: store.get('lc_profile', null),
  settings: { ...DEFAULT_SETTINGS, ...store.get('lc_settings', {}) },
  ws: null, connected: false, host: false, serverName: 'LAN Sunucusu',
  channels: [], messages: {}, more: {}, users: {}, online: new Set(), voice: {},
  view: { type: 'text', ch: 'text-genel' }, lastText: 'text-genel', unread: {}, typing: {},
  muted: store.get('lc_muted', false), deaf: store.get('lc_deaf', false), voiceWant: null,
  binds: {},
};
const saveSettings = () => store.set('lc_settings', S.settings);
const user = (id) => S.users[id] || (id === S.me?.id ? S.me : { id, name: 'Bilinmeyen', color: '#80848e' });
const statusOf = (id) => (S.online.has(id) ? user(id).status || 'online' : 'offline');
const chan = (id) => S.channels.find((c) => c.id === id);
const STATUS_TR = { online: 'Çevrimiçi', idle: 'Boşta', dnd: 'Rahatsız etmeyin', offline: 'Çevrimdışı' };

// ============ Avatar ============
function avatar(uid, size = 32, opts = {}) {
  const w = el('div', { class: 'av', 'data-av': uid, style: { width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.42) + 'px' } });
  w.append(el('div', { class: 'inner' }));
  if (opts.status) w.append(el('span', { class: 'st', 'data-st': uid }));
  if (opts.speak) w.dataset.speak = uid;
  paintAvatar(w, opts.user);
  return w;
}
function paintAvatar(w, u) {
  u = u || user(w.dataset.av);
  const inner = w.firstChild;
  if (u.avatar) {
    inner.style.background = `center/cover url("${u.avatar}")`;
    inner.textContent = '';
  } else {
    inner.style.background = u.color || '#5865f2';
    inner.textContent = (u.name || '?').trim().charAt(0).toUpperCase();
  }
  const st = w.querySelector('.st');
  if (st) st.className = 'st ' + statusOf(w.dataset.av);
  if (w.dataset.speak) w.classList.toggle('speaking', !!S.voice[w.dataset.speak]?.speaking);
}
function refreshUserBits() {
  $$('[data-av]').forEach((w) => paintAvatar(w));
  $$('[data-name]').forEach((n) => {
    const u = user(n.dataset.name);
    n.textContent = u.name;
    if (n.classList.contains('author')) n.style.color = u.color;
  });
}

// ============ Bağlantı ============
function send(m) {
  if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(m));
}
function showConnecting(text, sub) {
  pushMini();
  $('#connecting').classList.remove('hidden');
  $('#connecting-text').textContent = text;
  if (sub) $('#connecting-sub').textContent = sub;
}
// Pencere tepsideyken/simge durumundayken: animasyonlar durur, ekran paylaşımı görüntüsü istenmez.
// (Arka plan kısıtlaması kapalı olduğundan document.hidden hep false; bilgiyi ana süreç verir.)
let winHidden = false;
function setWinHidden(h) {
  if (h === winHidden) return;
  winHidden = h;
  document.body.classList.toggle('bg', h);
  for (const id of V.peers.keys()) sendWatch(id);
}
let connectTry = 0;
async function connect() {
  showConnecting(connectTry ? 'Yeniden bağlanılıyor…' : 'Sunucu aranıyor…');
  let url;
  try {
    if (LAN) {
      const r = await LAN.findServer();
      if (r.error === 'unreachable') {
        showConnecting('Sunucu bulundu ama bağlanılamıyor',
          `${r.hostName || 'Diğer bilgisayar'} (${r.hostIp}) sunucuyu açmış ama bağlantıya izin vermiyor. O bilgisayarda LanChat'i kurulum dosyasıyla yeniden kurun ya da Windows Güvenlik Duvarı'nda LanChat'e izin verin.`);
        $('#connecting-host').classList.remove('hidden');
        connectTry++;
        return setTimeout(connect, 4000);
      }
      $('#connecting-host').classList.add('hidden');
      url = r.url;
      S.host = r.host;
      $('#connecting-sub').textContent = r.host ? 'Sunucu bu bilgisayarda başlatıldı.' : `Bağlanılıyor: ${r.hostName || ''} ${url.replace(/^ws:\/\//, '')}`;
    } else {
      url = new URLSearchParams(location.search).get('server') || 'ws://127.0.0.1:47801';
    }
  } catch (e) {
    console.error(e);
    return setTimeout(connect, 1500);
  }
  const ws = new WebSocket(url);
  S.ws = ws;
  const timeout = setTimeout(() => ws.readyState === 0 && ws.close(), 4000);
  ws.onopen = () => {
    clearTimeout(timeout);
    send({ t: 'hello', user: S.me });
  };
  ws.onmessage = (e) => {
    S.lastMsg = Date.now();
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    const h = ON[m.t];
    if (h) h(m);
  };
  ws.onclose = () => {
    clearTimeout(timeout);
    connectionLost(ws);
  };
}
function connectionLost(ws) {
  if (S.ws !== ws) return;
  S.connected = false;
  const want = V.ch;
  if (V.ch) leaveVoice(true);
  S.voiceWant = want || S.voiceWant;
  connectTry++;
  showConnecting('Bağlantı koptu, yeniden bağlanılıyor…');
  setTimeout(connect, 500 + Math.random() * 1000);
}
// Sunucu bilgisayarı aniden kapanır, uyur ya da ağdan düşerse TCP bunu kendiliğinden fark etmez;
// nabız gelmezse bağlantıyı bırakıp yeniden ara (yeni sunucuyu bul ya da sunucu ol).
// Nabız yalnızca 1.4.2+ sunucularda var; eski sunucuda bu denetim devreye girmez.
const HB_EVERY = 5000;
const HB_DEAD = 15000;
let hbTick = Date.now();
function dropConnection() {
  const ws = S.ws;
  if (!ws) return;
  ws.onclose = null;
  try { ws.close(); } catch {}
  connectionLost(ws);
}
setInterval(() => {
  const now = Date.now();
  const slept = now - hbTick > HB_EVERY * 2; // bilgisayar uyudu: önce bir şans ver
  hbTick = now;
  if (!S.connected || !S.hbOk || !S.ws || S.ws.readyState !== 1) return;
  if (slept) S.lastMsg = now;
  else if (now - S.lastMsg > HB_DEAD) return dropConnection();
  send({ t: 'hb' });
}, HB_EVERY);

const ON = {
  hb() {
    S.hbOk = true;
  },
  welcome(m) {
    S.connected = true;
    connectTry = 0;
    S.hbOk = false;
    S.lastMsg = Date.now();
    send({ t: 'hb' }); // sunucu nabzı destekliyor mu?
    S.serverName = m.name;
    S.channels = m.channels;
    S.messages = m.messages;
    S.more = {};
    for (const [ch, list] of Object.entries(m.messages)) S.more[ch] = list.length >= 60;
    S.users = m.users;
    S.online = new Set(m.online);
    S.voice = m.voice;
    $('#connecting').classList.add('hidden');
    $('#app').classList.remove('hidden');
    $('#server-name').textContent = S.serverName;
    if (!chan(S.lastText)) S.lastText = 'text-genel';
    if (S.view.type === 'text' && !chan(S.view.ch)) S.view = { type: 'text', ch: 'text-genel' };
    renderAll();
    if (S.voiceWant && chan(S.voiceWant)) joinVoice(S.voiceWant, true);
  },
  presence(m) {
    S.users = m.users;
    S.online = new Set(m.online);
    refreshUserBits();
    renderMembers();
    renderMe();
  },
  channels(m) {
    S.channels = m.channels;
    if (!chan(S.view.ch)) S.view = { type: 'text', ch: 'text-genel' };
    if (!chan(S.lastText)) S.lastText = 'text-genel';
    if (V.ch && !chan(V.ch)) leaveVoice();
    renderChannels();
    renderMain();
  },
  msg(m) {
    pushMini();
    const msg = m.msg;
    const list = (S.messages[msg.ch] ||= []);
    list.push(msg);
    const here = S.view.type === 'text' && S.view.ch === msg.ch && document.hasFocus();
    if (S.view.type === 'text' && S.view.ch === msg.ch) appendMessage(msg);
    if (msg.author !== S.me.id) {
      delete (S.typing[msg.ch] || {})[msg.author];
      renderTyping();
      const mention = mentionsMe(msg.text) || findMsg(msg.ch, msg.reply)?.author === S.me.id;
      if (!(S.view.type === 'text' && S.view.ch === msg.ch)) {
        S.unread[msg.ch] = (S.unread[msg.ch] || 0) + 1;
        renderChannels();
      }
      if (!here) {
        if (S.settings.sounds && user(S.me.id).status !== 'dnd') sfx(mention ? 'mention' : 'msg');
        if (S.settings.notify && LAN) LAN.notify({ title: `${user(msg.author).name} (#${chan(msg.ch)?.name || ''})`, body: msg.text ? msg.text.slice(0, 120) : { voice: 'Sesli mesaj gönderdi', image: 'Resim gönderdi', file: 'Dosya gönderdi: ' + msg.name }[msg.kind] || '' });
        if (LAN) LAN.win('flash');
      }
    }
  },
  react(m) {
    const msg = (S.messages[m.ch] || []).find((x) => x.id === m.id);
    if (!msg) return;
    msg.reactions = m.reactions;
    const node = $(`.msg[data-id="${m.id}"] .reactions`);
    if (node) node.replaceWith(renderReactions(msg));
  },
  edit(m) {
    const msg = findMsg(m.ch, m.id);
    if (!msg) return;
    msg.text = m.text;
    msg.edited = m.edited;
    const content = $(`.msg[data-id="${m.id}"] .content`);
    if (content && !content.querySelector('.edit-box')) {
      content.innerHTML = '';
      content.append(...messageContent(msg, $('#messages'), false));
    }
  },
  del(m) {
    const list = S.messages[m.ch] || [];
    const i = list.findIndex((x) => x.id === m.id);
    if (i >= 0) list.splice(i, 1);
    if (S.view.type === 'text' && S.view.ch === m.ch) renderMessages(true);
  },
  history(m) {
    const list = (S.messages[m.ch] ||= []);
    list.unshift(...m.messages);
    S.more[m.ch] = m.more;
    loadingHistory = false;
    if (S.view.type === 'text' && S.view.ch === m.ch) {
      const box = $('#messages');
      const before = box.scrollHeight - box.scrollTop;
      renderMessages(false);
      box.scrollTop = box.scrollHeight - before;
    }
  },
  typing(m) {
    (S.typing[m.ch] ||= {})[m.user] = Date.now();
    renderTyping();
  },
  voice(m) {
    const before = S.voice;
    S.voice = m.voice;
    if (V.ch) {
      for (const [id, v] of Object.entries(m.voice)) {
        if (id === S.me.id || v.ch !== V.ch) continue;
        if (before[id]?.ch !== V.ch) sfx('userJoin');
        else if (v.sharing && !before[id].sharing) sfx('streamStart');
        else if (!v.sharing && before[id].sharing) sfx('streamStop');
      }
      for (const [id, v] of Object.entries(before)) if (v.ch === V.ch && m.voice[id]?.ch !== V.ch && id !== S.me.id) sfx('userLeave');
    }
    const shape = (vm) => JSON.stringify(Object.entries(vm).map(([id, v]) => [id, v.ch, v.muted, v.deaf, v.sharing]));
    if (shape(before) !== shape(m.voice)) {
      renderChannels();
      voiceSync();
    } else {
      $$('[data-speak]').forEach((w) => w.classList.toggle('speaking', !!S.voice[w.dataset.speak]?.speaking));
    }
    renderStage();
    pushOverlay();
    pushMini();
  },
  signal(m) {
    onSignal(m.from, m.data);
  },
  voice_kicked() {
    leaveVoice(true);
    toast('Başka bir yerden ses kanalına bağlandın.');
  },
};

// ============ Kanallar / Kenar çubuğu ============
function renderAll() {
  renderChannels();
  renderMain();
  renderMembers();
  renderMe();
  renderVoicePanel();
}
function renderChannels() {
  pushMini();
  const box = $('#channels');
  const scroll = box.scrollTop;
  box.innerHTML = '';
  for (const type of ['text', 'voice']) {
    box.append(
      el('div', { class: 'cat' }, type === 'text' ? 'Yazı kanalları' : 'Ses kanalları', el('span', { class: 'spacer' }),
        el('button', { title: 'Kanal oluştur', html: ic('plus', 16), onclick: () => createChannelModal(type) }))
    );
    for (const c of S.channels.filter((x) => x.type === type)) {
      const active = S.view.ch === c.id;
      const unread = S.unread[c.id];
      const row = el('div', {
        class: `ch${active ? ' active' : ''}${unread ? ' unread' : ''}`,
        onclick: () => (type === 'text' ? openText(c.id) : joinVoice(c.id)),
        oncontextmenu: (e) => channelMenu(e, c),
      }, icEl(type === 'text' ? 'hash' : 'vol', 20), el('span', { class: 'name' }, c.name), unread ? el('span', { class: 'badge' }, unread > 99 ? '99+' : unread) : null);
      box.append(row);
      if (type === 'voice') {
        const members = Object.entries(S.voice).filter(([, v]) => v.ch === c.id);
        if (members.length) {
          const vm = el('div', { class: 'vmembers' });
          for (const [id, v] of members) {
            vm.append(el('div', { class: 'vm', onclick: (e) => profileCard(id, e) },
              avatar(id, 24, { speak: id }),
              el('span', { class: 'name', 'data-name': id }, user(id).name),
              v.sharing ? el('span', { class: 'live' }, 'CANLI') : null,
              el('span', { class: 'vm-icons', html: (v.deaf ? ic('headphone-off', 14) : v.muted ? ic('mic-off', 14) : '') })));
          }
          box.append(vm);
        }
      }
    }
  }
  box.scrollTop = scroll;
}
function channelMenu(e, c) {
  e.preventDefault();
  const items = [['Yeniden adlandır', () => promptModal('Kanalı yeniden adlandır', c.name, (name) => send({ t: 'channel_rename', id: c.id, name }))]];
  if (c.id !== 'text-genel' && c.id !== 'voice-genel')
    items.push(['Kanalı sil', () => confirmModal(`#${c.name} silinsin mi?`, 'Bu kanal ve içindeki mesajlar herkes için silinir.', () => send({ t: 'channel_delete', id: c.id })), 'danger']);
  contextMenu(e.clientX, e.clientY, items);
}
function openText(ch) {
  S.view = { type: 'text', ch };
  S.lastText = ch;
  delete S.unread[ch];
  renderChannels();
  renderMain();
  setTimeout(() => $('#input').focus(), 0);
}

function renderMe() {
  pushMini();
  const box = $('#up-me');
  box.innerHTML = '';
  box.append(avatar(S.me.id, 32, { status: true }), el('div', { style: { minWidth: 0 } },
    el('div', { class: 'n', 'data-name': S.me.id }, S.me.name),
    el('div', { class: 's' }, STATUS_TR[S.me.status || 'online'])));
  box.onclick = (e) => statusMenu(e);
  const eff = S.muted || S.deaf;
  $('#btn-mute').innerHTML = ic(eff ? 'mic-off' : 'mic', 20);
  $('#btn-mute').classList.toggle('red', eff);
  $('#btn-deaf').innerHTML = ic(S.deaf ? 'headphone-off' : 'headphones', 20);
  $('#btn-deaf').classList.toggle('red', S.deaf);
  $('#btn-settings').innerHTML = ic('gear', 20);
}
function statusMenu(e) {
  const r = e.currentTarget.getBoundingClientRect();
  const set = (status) => { S.me.status = status; saveProfile(); };
  contextMenu(r.left, r.top - 150, [
    [[el('span', { class: 'status-dot', style: { background: 'var(--green)' } }), 'Çevrimiçi'], () => set('online')],
    [[el('span', { class: 'status-dot', style: { background: 'var(--yellow)' } }), 'Boşta'], () => set('idle')],
    [[el('span', { class: 'status-dot', style: { background: 'var(--red)' } }), 'Rahatsız etmeyin'], () => set('dnd')],
    [[el('span', { html: ic('pencil', 16) }), 'Profili düzenle'], () => openSettings('profile')],
  ]);
}
function saveProfile() {
  store.set('lc_profile', S.me);
  S.users[S.me.id] = { ...S.me };
  send({ t: 'profile', user: S.me });
  refreshUserBits();
  renderMe();
  pushOverlay();
}

function renderMembers() {
  pushMini();
  const box = $('#members');
  box.innerHTML = '';
  const all = Object.values(S.users).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  const on = all.filter((u) => S.online.has(u.id));
  const off = all.filter((u) => !S.online.has(u.id));
  const row = (u, isOff) => el('div', { class: `member${isOff ? ' off' : ''}`, onclick: (e) => profileCard(u.id, e) },
    avatar(u.id, 32, { status: true }),
    el('div', {}, el('div', { class: 'n', 'data-name': u.id, style: { color: u.color } }, u.name), u.about ? el('div', { class: 'a' }, u.about) : null));
  box.append(el('div', { class: 'mgroup' }, `Çevrimiçi — ${on.length}`), ...on.map((u) => row(u)));
  if (off.length) box.append(el('div', { class: 'mgroup' }, `Çevrimdışı — ${off.length}`), ...off.map((u) => row(u, true)));
}

// ============ Mesajlar ============
function renderMain() {
  const header = $('#main-header');
  header.innerHTML = '';
  const c = chan(S.view.ch);
  if (!c) return;
  if (S.view.type === 'voice') {
    header.append(icEl('vol', 22), el('span', {}, c.name), el('span', { class: 'spacer' }),
      el('button', { class: 'btn subtle', onclick: () => openText(S.lastText) }, `# ${chan(S.lastText)?.name || 'genel'} sohbetine dön`));
    $('#stage').classList.remove('hidden');
    $('#chat').classList.add('hidden');
    renderStage();
  } else {
    header.append(icEl('hash', 22), el('span', {}, c.name));
    const inVoice = V.ch && chan(V.ch);
    if (inVoice) header.append(el('span', { class: 'spacer' }), el('button', { class: 'btn subtle', onclick: () => { S.view = { type: 'voice', ch: V.ch }; renderChannels(); renderMain(); } }, el('span', { html: ic('volume-2', 16), style: { display: 'inline-flex', verticalAlign: '-3px', marginRight: '6px' } }), inVoice.name));
    $('#stage').classList.add('hidden');
    $('#chat').classList.remove('hidden');
    $('#input').placeholder = `#${c.name} kanalına mesaj gönder`;
    renderMessages(true);
    renderTyping();
  }
}
let lastRendered = null;
function renderMessages(toBottom) {
  const box = $('#messages');
  const ch = S.view.ch;
  box.innerHTML = '';
  lastRendered = null;
  if (!S.more[ch]) {
    box.append(el('div', { class: 'welcome' }, el('div', { class: 'big', html: ic('hash', 40) }),
      el('h2', {}, `#${chan(ch)?.name} kanalına hoş geldin!`), el('div', { class: 'muted' }, 'Bu kanalın başlangıcı.')));
  }
  for (const m of S.messages[ch] || []) appendMessage(m, true);
  if (toBottom) box.scrollTop = box.scrollHeight;
}
function fileUrl(m, dl) {
  if (m.data) return m.data; // eski sürüm mesajları
  if (!m.file || !S.ws) return '';
  return S.ws.url.replace(/^ws/, 'http').replace(/\/?$/, '') + '/f/' + m.file + (dl ? '?dl=1' : '');
}
const fmtSize = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
function findMsg(ch, id) {
  return (S.messages[ch] || []).find((x) => x.id === id);
}
function snippet(m) {
  if (!m) return 'Orijinal mesaj silindi';
  if (m.text) return m.text.replace(/\s+/g, ' ').slice(0, 120);
  return { image: 'Resim', voice: 'Sesli mesaj', file: m.name || 'Dosya' }[m.kind] || '';
}
function jumpTo(id) {
  const row = $(`.msg[data-id="${id}"]`);
  if (!row) return toast('Mesaj daha eski geçmişte.');
  row.scrollIntoView({ block: 'center', behavior: 'smooth' });
  row.classList.add('flash');
  setTimeout(() => row.classList.remove('flash'), 1400);
}
function appendMessage(m, bulk) {
  const box = $('#messages');
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  const grouped = !m.reply && lastRendered && lastRendered.author === m.author && m.ts - lastRendered.ts < 5 * 60 * 1000 && new Date(m.ts).getDate() === new Date(lastRendered.ts).getDate();
  lastRendered = m;
  const u = user(m.author);
  const mentioned = m.author !== S.me.id && (mentionsMe(m.text) || findMsg(m.ch, m.reply)?.author === S.me.id);
  const body = el('div', { class: 'body' });
  if (!grouped) {
    body.append(el('div', { class: 'head' },
      el('span', { class: 'author', 'data-name': m.author, style: { color: u.color }, onclick: (e) => profileCard(m.author, e) }, u.name),
      el('span', { class: 'ts', title: new Date(m.ts).toLocaleString('tr-TR') }, fmtDay(m.ts))));
  }
  body.append(el('div', { class: 'content' }, messageContent(m, box, nearBottom)));
  body.append(renderReactions(m));
  const own = m.author === S.me.id;
  const tools = el('div', { class: 'tools' },
    ['👍', '😂', '❤️'].map((em) => el('button', { title: em, html: emojiHtml(em), onclick: () => send({ t: 'react', ch: m.ch, id: m.id, emoji: em }) })),
    el('button', { title: 'Tepki ekle', html: ic('smile-plus', 18), onclick: (e) => emojiPicker(e.currentTarget, (em) => send({ t: 'react', ch: m.ch, id: m.id, emoji: em })) }),
    el('button', { title: 'Yanıtla', html: ic('reply', 18), onclick: () => setReply(m) }),
    own && m.kind === 'text' ? el('button', { title: 'Düzenle', html: ic('pencil', 18), onclick: () => editMessage(m) }) : null,
    own ? el('button', { title: 'Sil', class: 'danger', html: ic('trash-2', 18), onclick: (e) => (e.shiftKey ? send({ t: 'del', ch: m.ch, id: m.id }) : confirmModal('Mesaj silinsin mi?', 'Bu mesaj herkes için silinir. (İpucu: Shift ile tıklarsan sormadan siler.)', () => send({ t: 'del', ch: m.ch, id: m.id }))) }) : null);
  const row = el('div', { class: `msg${grouped ? '' : ' first'}${mentioned ? ' mentioned' : ''}`, 'data-id': m.id });
  if (m.reply) {
    const r = findMsg(m.ch, m.reply);
    row.append(el('div', { class: 'reply-ref', onclick: () => jumpTo(m.reply) },
      el('span', { class: 'spine' }),
      r ? avatar(r.author, 16) : null,
      r ? el('span', { class: 'rname', 'data-name': r.author, style: { color: user(r.author).color } }, user(r.author).name) : null,
      el('span', { class: 'rtext', html: twemojify(esc(snippet(r))) })));
  }
  row.append(el('div', { class: 'gutter' }, grouped ? el('span', { class: 'time' }, fmtTime(m.ts)) : avatar(m.author, 40)), body, tools);
  row.addEventListener('dblclick', (e) => { if (!e.target.closest('a, img, video, audio, button, textarea')) setReply(m); });
  if (!grouped) row.querySelector('.gutter .av').onclick = (e) => profileCard(m.author, e);
  box.append(row);
  if (!bulk && (nearBottom || m.author === S.me.id)) box.scrollTop = box.scrollHeight;
  else if (!bulk) $('#jump').classList.remove('hidden');
}
function messageContent(m, box, nearBottom) {
  const out = [];
  if (m.text) {
    const jumbo = /^(\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️|\s){1,30}$/u.test(m.text) && !/\d/.test(m.text);
    out.push(el('div', { class: `text${jumbo ? ' jumbo' : ''}`, html: formatText(m.text) + (m.edited ? '<span class="edited" title="' + esc(new Date(m.edited).toLocaleString('tr-TR')) + '">(düzenlendi)</span>' : '') }));
  }
  const url = fileUrl(m);
  const keep = () => nearBottom && (box.scrollTop = box.scrollHeight);
  if (m.kind === 'image' && url) out.push(el('img', { class: 'shot', src: url, onclick: () => lightbox(url), onload: keep }));
  if (m.kind === 'voice' && url) out.push(voicePlayer(m));
  if (m.kind === 'file' && url) {
    const mime = m.mime || '';
    if (mime.startsWith('video/')) out.push(el('video', { class: 'shot', src: url, controls: true, preload: 'metadata', onloadedmetadata: keep }));
    else if (mime.startsWith('audio/')) out.push(el('audio', { src: url, controls: true, preload: 'metadata', style: { display: 'block', marginTop: '4px' } }));
    out.push(el('div', { class: 'filecard' }, el('span', { class: 'ficon', html: ic('file-text', 30, 1.6) }),
      el('div', { class: 'fmeta' }, el('a', { href: fileUrl(m, true), class: 'fname', title: m.name }, m.name || 'dosya'), el('div', { class: 'fsize' }, fmtSize(m.size || 0))),
      el('a', { href: fileUrl(m, true), class: 'icon-btn', title: 'İndir', html: ic('download', 20) })));
  }
  return out;
}
function renderReactions(m) {
  const wrap = el('div', { class: 'reactions' });
  for (const [em, users] of Object.entries(m.reactions || {})) {
    wrap.append(el('button', {
      class: `reaction${users.includes(S.me.id) ? ' mine' : ''}`,
      title: users.map((id) => user(id).name).join(', '),
      onclick: () => send({ t: 'react', ch: m.ch, id: m.id, emoji: em }),
    }, el('span', { class: 'rem', html: emojiHtml(em) }), el('span', {}, users.length)));
  }
  return wrap;
}
function mentionsMe(text) {
  if (!text) return false;
  // "@ali" yazınca "alican" etiketlenmiş sayılmasın: ismin ardından harf/rakam gelmemeli.
  return ['herkes', 'everyone', S.me.name].some((n) => new RegExp(`@${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\d])`, 'iu').test(text));
}
// ---- Twemoji ----
const EMOJI_RE = /(?:[\u{1F1E6}-\u{1F1FF}]{2}|[#*0-9]️?⃣|\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})?(?:‍\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})?)*)/gu;
function emojiCode(e) {
  let cps = [...e].map((c) => c.codePointAt(0).toString(16));
  if (!e.includes('‍')) cps = cps.filter((c) => c !== 'fe0f');
  let code = cps.join('-');
  if (!TWEMOJI.has(code)) code = cps.filter((c) => c !== 'fe0f').join('-');
  return TWEMOJI.has(code) ? code : null;
}
function emojiHtml(e, cls = 'emoji') {
  const code = emojiCode(e);
  return code ? `<img class="${cls}" draggable="false" alt="${e}" src="twemoji/${code}.svg">` : esc(e);
}
function twemojify(html) {
  // yalnızca etiket dışındaki metinde değiştir
  return html.replace(/(<[^>]+>)|([^<]+)/g, (all, tag, text) => (tag ? tag : text.replace(EMOJI_RE, (e) => emojiHtml(e))));
}
function formatText(text) {
  const blocks = [];
  let s = esc(text);
  s = s.replace(/```(?:[a-z]*\n)?([\s\S]*?)```/g, (x, code) => { blocks.push(`<pre>${code.replace(/^\n|\n$/g, '')}</pre>`); return `\u0000${blocks.length - 1}\u0000`; });
  s = s.replace(/`([^`\n]+)`/g, (x, code) => { blocks.push(`<code>${code}</code>`); return `\u0000${blocks.length - 1}\u0000`; });
  s = s.replace(/^&gt; (.*)$/gm, '<span class="quote">$1</span>');
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>');
  s = s.replace(/__([^_\n]+)__/g, '<u>$1</u>');
  s = s.replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
  s = s.replace(/\|\|([^|\n]+)\|\|/g, '<span class="spoiler">$1</span>');
  s = s.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank">$1</a>');
  const names = Object.values(S.users).map((u) => u.name).sort((a, b) => b.length - a.length);
  for (const n of ['herkes', 'everyone', ...names]) {
    const en = esc(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    s = s.replace(new RegExp(`@${en}(?![\\p{L}\\d])`, 'giu'), (x) => `<span class="mention">${x}</span>`);
  }
  s = twemojify(s);
  return s.replace(/\u0000(\d+)\u0000/g, (x, i) => blocks[i]);
}
// ---- Yanıtla / düzenle ----
function setReply(m) {
  S.replyTo = m;
  const bar = $('#replybar');
  bar.innerHTML = '';
  bar.append(el('span', {}, el('span', { class: 'muted' }, 'Yanıtlanıyor: '), el('b', { style: { color: user(m.author).color } }, user(m.author).name)),
    el('span', { class: 'spacer' }), el('button', { class: 'icon-btn', title: 'İptal (Esc)', html: ic('x', 16), onclick: clearReply }));
  bar.classList.remove('hidden');
  $('#input').focus();
}
function clearReply() {
  S.replyTo = null;
  $('#replybar').classList.add('hidden');
}
function editMessage(m) {
  const row = $(`.msg[data-id="${m.id}"]`);
  if (!row) return;
  const content = row.querySelector('.content');
  const ta = el('textarea', { class: 'edit-box', value: m.text, rows: 1 });
  const done = (save) => {
    if (save && ta.value.trim() && ta.value !== m.text) send({ t: 'edit', ch: m.ch, id: m.id, text: ta.value.trim() });
    content.innerHTML = '';
    content.append(...messageContent(m, $('#messages'), false));
    $('#input').focus();
  };
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); done(true); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
  });
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; });
  content.innerHTML = '';
  content.append(ta, el('div', { class: 'muted small' }, 'Kaydetmek için Enter • İptal için Esc'));
  ta.focus();
  ta.selectionStart = ta.value.length;
  ta.dispatchEvent(new Event('input'));
}
function lightbox(src) {
  const lb = el('div', { class: 'lightbox', onclick: () => lb.remove() }, el('img', { src }));
  $('#layer').append(lb);
}

// ---- Sesli mesaj oynatıcı ----
let playing = null; // { audio, id, update }
function voicePlayer(m) {
  const bars = 36;
  let seed = [...m.id].reduce((a, c) => a + c.charCodeAt(0), 0);
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const wave = el('div', { class: 'wave' });
  for (let i = 0; i < bars; i++) wave.append(el('i', { style: { height: `${20 + rnd() * 80}%` } }));
  const btn = el('button', { class: 'play', html: ic('play', 16) });
  const dur = el('span', { class: 'dur' }, fmtDur(m.dur || 0));
  const update = (t, d, isPlaying) => {
    btn.innerHTML = ic(isPlaying ? 'pause' : 'play', 16);
    const p = d ? t / d : 0;
    [...wave.children].forEach((b, i) => b.classList.toggle('on', i / bars < p));
    dur.textContent = fmtDur(isPlaying || t ? t : m.dur || d || 0);
  };
  const start = (at) => {
    if (playing && playing.id !== m.id) stopPlaying();
    if (!playing) {
      const audio = new Audio(fileUrl(m));
      if (S.settings.outputDevice !== 'default' && audio.setSinkId) audio.setSinkId(S.settings.outputDevice).catch(() => {});
      audio.volume = clamp(S.settings.outputVolume / 100, 0, 1);
      playing = { audio, id: m.id, update };
      audio.ontimeupdate = () => update(audio.currentTime, audio.duration || m.dur, !audio.paused);
      audio.onended = () => { update(0, 1, false); playing = null; };
    }
    const a = playing.audio;
    if (at != null) a.currentTime = at * (isFinite(a.duration) ? a.duration : m.dur);
    a.play();
    update(a.currentTime, a.duration || m.dur, true);
  };
  btn.onclick = () => {
    if (playing && playing.id === m.id && !playing.audio.paused) {
      playing.audio.pause();
      update(playing.audio.currentTime, playing.audio.duration, false);
    } else start();
  };
  wave.onclick = (e) => {
    const r = wave.getBoundingClientRect();
    start((e.clientX - r.left) / r.width);
  };
  return el('div', { class: 'vmsg' }, btn, wave, dur);
}
function stopPlaying() {
  if (!playing) return;
  playing.audio.pause();
  playing.update(0, 1, false);
  playing = null;
}

// ---- Yazıyor… ----
function renderTyping() {
  const box = $('#typing');
  if (S.view.type !== 'text') return;
  const now = Date.now();
  const t = S.typing[S.view.ch] || {};
  const ids = Object.keys(t).filter((id) => now - t[id] < 4000 && id !== S.me.id);
  const html = ids.length ? ids.map((id) => `<b>${esc(user(id).name)}</b>`).join(', ') + ' yazıyor…' : '';
  if (box.innerHTML !== html) box.innerHTML = html;
}
setInterval(renderTyping, 1500);

// ---- Mesaj yazma ----
let lastTypingSent = 0;
let loadingHistory = false;
const MAX_FILE = 25 * 1024 * 1024;
S.attachments = [];
function setupComposer() {
  const input = $('#input');
  const grow = () => { input.style.height = 'auto'; input.style.height = input.scrollHeight + 'px'; };
  input.addEventListener('input', () => {
    grow();
    updateMentionPop();
    if (Date.now() - lastTypingSent > 2500 && input.value.trim()) {
      lastTypingSent = Date.now();
      send({ t: 'typing', ch: S.view.ch });
    }
  });
  input.addEventListener('keydown', (e) => {
    if (mentionPop.open && ['ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Escape'].includes(e.key)) {
      e.preventDefault();
      if (e.key === 'Escape') return closeMentionPop();
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        mentionPop.sel = (mentionPop.sel + (e.key === 'ArrowDown' ? 1 : -1) + mentionPop.items.length) % mentionPop.items.length;
        return drawMentionPop();
      }
      return pickMention(mentionPop.items[mentionPop.sel]);
    }
    if (e.key === 'Escape' && S.replyTo) { e.preventDefault(); return clearReply(); }
    if (e.key === 'ArrowUp' && !input.value) {
      const mine = [...(S.messages[S.view.ch] || [])].reverse().find((m) => m.author === S.me.id && m.kind === 'text');
      if (mine) { e.preventDefault(); editMessage(mine); }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendComposer();
    }
  });
  input.addEventListener('blur', () => setTimeout(closeMentionPop, 150));
  input.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) { e.preventDefault(); addAttachments(files); }
  });
  const comp = $('#composer');
  const chat = $('#chat');
  let dragDepth = 0;
  chat.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; comp.classList.add('dragover'); });
  chat.addEventListener('dragover', (e) => e.preventDefault());
  chat.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; comp.classList.remove('dragover'); } });
  chat.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    comp.classList.remove('dragover');
    if (e.dataTransfer.files.length) addAttachments([...e.dataTransfer.files]);
  });
  $('#btn-upload').innerHTML = ic('circle-plus', 22);
  $('#btn-upload').onclick = () => $('#file').click();
  $('#file').onchange = (e) => { addAttachments([...e.target.files]); e.target.value = ''; };
  $('#btn-emoji').innerHTML = ic('smile', 22);
  $('#btn-emoji').onclick = (e) => emojiPicker(e.currentTarget, (em) => {
    const s = input.selectionStart, en = input.selectionEnd;
    input.value = input.value.slice(0, s) + em + input.value.slice(en);
    input.selectionStart = input.selectionEnd = s + em.length;
    input.focus();
  }, true);
  $('#btn-voice-msg').innerHTML = ic('mic', 22);
  $('#btn-voice-msg').onclick = startRecording;
  $('#rec-cancel').onclick = () => stopRecording(false);
  $('#rec-send').onclick = () => stopRecording(true);
  const box = $('#messages');
  box.addEventListener('scroll', () => {
    const ch = S.view.ch;
    if (box.scrollHeight - box.scrollTop - box.clientHeight < 80) $('#jump').classList.add('hidden');
    if (box.scrollTop < 60 && S.more[ch] && !loadingHistory && S.messages[ch]?.length) {
      loadingHistory = true;
      send({ t: 'history', ch, before: S.messages[ch][0].id });
    }
  });
  box.addEventListener('click', (e) => {
    const sp = e.target.closest('.spoiler');
    if (sp) sp.classList.add('open');
  });
  $('#jump').innerHTML = 'Yeni mesajlar ' + ic('arrow-down', 16);
  $('#jump').onclick = () => { box.scrollTop = box.scrollHeight; $('#jump').classList.add('hidden'); };
}
async function sendComposer() {
  const input = $('#input');
  let text = input.value.trim();
  if (!text && !S.attachments.length) return;
  // Bağlantı yokken gönderilen mesaj sessizce kayboluyordu; yazılanı koru ve haber ver.
  if (!S.ws || S.ws.readyState !== 1) return toast('Bağlantı yok, mesaj gönderilmedi. Yeniden bağlanınca tekrar dene.');
  const files = S.attachments.splice(0);
  text = text.replace(/(^|\s)(:-?\)|:D|:d|xD|XD|;\)|:\(|:'\(|:P|:p|:O|:o|<\/?3|:\*|B\)|:\|)(?=\s|$)/g, (x, pre, code) => pre + (EMOJI_SHORT[code] || code));
  const ch = S.view.ch;
  const reply = S.replyTo?.id || '';
  input.value = '';
  input.dispatchEvent(new Event('input'));
  clearReply();
  renderAttachments();
  lastTypingSent = 0;
  if (!files.length) return send({ t: 'msg', ch, kind: 'text', text, reply });
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const data = await prepareFile(f);
    if (!data) continue;
    send({ t: 'msg', ch, kind: f.type.startsWith('image/') && !f.type.includes('svg') ? 'image' : 'file', data, name: f.name || 'dosya', text: i === 0 ? text : '', reply: i === 0 ? reply : '' });
  }
}
function addAttachments(files) {
  for (const f of files) {
    if (f.size > MAX_FILE) { toast(`${f.name} çok büyük (en fazla 25 MB).`); continue; }
    if (S.attachments.length >= 10) break;
    f.preview = f.type.startsWith('image/') ? URL.createObjectURL(f) : '';
    S.attachments.push(f);
  }
  renderAttachments();
  $('#input').focus();
}
function renderAttachments() {
  const box = $('#attachments');
  box.innerHTML = '';
  box.classList.toggle('hidden', !S.attachments.length);
  S.attachments.forEach((f, i) => {
    box.append(el('div', { class: 'att' },
      f.preview ? el('img', { src: f.preview }) : el('div', { class: 'att-file', html: ic('file-text', 40, 1.5) }),
      el('div', { class: 'att-name', title: f.name }, f.name || 'resim'),
      el('div', { class: 'att-size' }, fmtSize(f.size)),
      el('button', { class: 'att-x', title: 'Kaldır', html: ic('trash-2', 16), onclick: () => { S.attachments.splice(i, 1); renderAttachments(); } })));
  });
}
async function prepareFile(file) {
  // büyük fotoğrafları küçült, diğerlerini olduğu gibi gönder
  if (file.type.startsWith('image/') && !/gif|svg/.test(file.type) && file.size > 2.5e6) {
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
      const scale = Math.min(1, 2560 / Math.max(img.width, img.height));
      const c = el('canvas', { width: Math.round(img.width * scale), height: Math.round(img.height * scale) });
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      return c.toDataURL('image/jpeg', 0.9);
    } catch {}
  }
  return readAsDataURL(file);
}
// ---- @ önerileri ----
const mentionPop = { open: false, items: [], sel: 0, start: 0 };
function updateMentionPop() {
  const input = $('#input');
  const before = input.value.slice(0, input.selectionStart);
  const m = /(^|\s)@([\p{L}\d_.-]*)$/u.exec(before);
  if (!m) return closeMentionPop();
  const q = m[2].toLowerCase();
  const items = [...Object.values(S.users).filter((u) => u.name.toLowerCase().includes(q)).sort((a, b) => (S.online.has(b.id) - S.online.has(a.id)) || a.name.localeCompare(b.name, 'tr')).slice(0, 8).map((u) => ({ id: u.id, name: u.name })),
    ...['herkes'].filter((x) => x.startsWith(q)).map((x) => ({ id: null, name: x }))];
  if (!items.length) return closeMentionPop();
  Object.assign(mentionPop, { open: true, items, sel: 0, start: before.length - m[2].length - 1 });
  drawMentionPop();
}
function drawMentionPop() {
  const pop = $('#mention-pop');
  pop.innerHTML = '';
  pop.append(el('div', { class: 'mp-title' }, 'Üyeler'));
  mentionPop.items.forEach((it, i) => pop.append(el('div', { class: `mp-item${i === mentionPop.sel ? ' on' : ''}`, onmousedown: (e) => { e.preventDefault(); pickMention(it); } },
    it.id ? avatar(it.id, 24, { status: true }) : el('span', { class: 'mp-at', html: ic('at-sign', 18) }), el('span', {}, it.name))));
  pop.classList.remove('hidden');
}
function pickMention(it) {
  const input = $('#input');
  const pos = input.selectionStart;
  input.value = input.value.slice(0, mentionPop.start) + '@' + it.name + ' ' + input.value.slice(pos);
  input.selectionStart = input.selectionEnd = mentionPop.start + it.name.length + 2;
  closeMentionPop();
  input.focus();
}
function closeMentionPop() {
  mentionPop.open = false;
  $('#mention-pop').classList.add('hidden');
}
const readAsDataURL = (blob) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });

// ---- Sesli mesaj kaydı ----
let rec = null;
async function startRecording() {
  if (rec) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints() });
    const mr = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 48000 });
    const chunks = [];
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec = { mr, stream, chunks, start: Date.now(), ch: S.view.ch, send: false };
    mr.onstop = async () => {
      const r = rec;
      rec = null;
      stream.getTracks().forEach((t) => t.stop());
      clearInterval(r.timer);
      $('#recording').classList.add('hidden');
      $('#composer').classList.remove('hidden');
      if (!r.send) return;
      const dur = (Date.now() - r.start) / 1000;
      if (dur < 0.6) return toast('Kayıt çok kısa.');
      if (!S.ws || S.ws.readyState !== 1) return toast('Bağlantı yok, sesli mesaj gönderilemedi.');
      const data = await readAsDataURL(new Blob(r.chunks, { type: 'audio/webm' }));
      send({ t: 'msg', ch: r.ch, kind: 'voice', data, dur, name: 'sesli-mesaj.webm', reply: S.replyTo?.id || '' });
      clearReply();
    };
    mr.start(250);
    $('#recording').classList.remove('hidden');
    $('#composer').classList.add('hidden');
    rec.timer = setInterval(() => {
      const s = (Date.now() - rec.start) / 1000;
      $('#rec-time').textContent = fmtDur(s);
      if (s >= 180) stopRecording(true);
    }, 200);
  } catch (e) {
    toast('Mikrofon açılamadı: ' + e.message);
  }
}
function stopRecording(sendIt) {
  if (!rec) return;
  rec.send = sendIt;
  rec.mr.stop();
}

// ============ Ses motoru ============
const V = {
  ctx: null, master: null, raw: null, src: null, gain: null, analyser: null, gate: null, dest: null, monitor: null,
  ch: null, peers: new Map(), remote: new Map(), screen: null, level: -100, speaking: false, open: false, lastLoud: 0,
  ptt: false, pttTimer: null, meterUsers: 0, focus: null,
};
function audioCtx() {
  if (V.ctx) return V.ctx;
  const ctx = new AudioContext({ latencyHint: 'interactive', sampleRate: 48000 });
  V.ctx = ctx;
  V.master = ctx.createGain();
  V.master.connect(ctx.destination);
  V.gain = ctx.createGain();
  V.analyser = ctx.createAnalyser();
  V.analyser.fftSize = 1024;
  V.gate = ctx.createGain();
  V.gate.gain.value = 0;
  V.dest = ctx.createMediaStreamDestination();
  V.monitor = ctx.createGain();
  V.monitor.gain.value = 0;
  V.gain.connect(V.analyser);
  V.gain.connect(V.gate);
  V.gate.connect(V.dest);
  V.gate.connect(V.monitor);
  V.monitor.connect(ctx.destination);
  V.meterBuf = new Float32Array(V.analyser.fftSize);
  applyAudioSettings();
  return ctx;
}
// Ses motoru yalnızca mikrofon açıkken (ses kanalı / mikrofon testi) çalışır;
// kanal dışındayken uyur ki boştayken işlemci ve ses aygıtı boşuna meşgul olmasın.
let meterTimer = null;
let suspendTimer = null;
function meterOn() {
  clearTimeout(suspendTimer);
  if (V.ctx.state !== 'running') V.ctx.resume().catch(() => {});
  if (!meterTimer) meterTimer = setInterval(meterTick, 40);
}
function meterOff() {
  clearInterval(meterTimer);
  meterTimer = null;
  V.level = -100;
  if (V.open) {
    V.open = false;
    V.gate.gain.setTargetAtTime(0, V.ctx.currentTime, 0.03);
  }
  if (V.speaking) {
    V.speaking = false;
    if (V.ch) send({ t: 'voice_state', speaking: false });
  }
  for (const fn of levelListeners) fn(-100, S.settings.threshold, false);
}
function audioIdleSoon() {
  clearTimeout(suspendTimer);
  suspendTimer = setTimeout(() => {
    if (V.ctx && !V.raw && !V.ch && V.ctx.state === 'running') V.ctx.suspend().catch(() => {});
  }, 4000);
}
function applyAudioSettings() {
  if (!V.ctx) return;
  const st = S.settings;
  V.gain.gain.value = st.inputGain / 100;
  V.master.gain.value = S.deaf ? 0 : st.outputVolume / 100;
  V.monitor.gain.value = st.hear && settingsOpen ? 1 : 0;
  if (V.ctx.setSinkId) V.ctx.setSinkId(st.outputDevice === 'default' ? '' : st.outputDevice).catch(() => {});
  for (const [id, r] of V.remote) r.els.forEach((a) => applyRemoteEl(id, a));
  for (const p of V.peers.values()) applyBitrates(p);
}
function micConstraints() {
  const st = S.settings;
  return {
    deviceId: st.inputDevice !== 'default' ? { exact: st.inputDevice } : undefined,
    echoCancellation: st.echo, noiseSuppression: st.noise, autoGainControl: st.agc, channelCount: 1, sampleRate: 48000,
  };
}
async function startMic() {
  const ctx = audioCtx();
  ctx.resume();
  stopMic();
  try {
    V.raw = await navigator.mediaDevices.getUserMedia({ audio: micConstraints() });
  } catch (e) {
    try {
      V.raw = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e2) {
      toast('Mikrofon açılamadı. Sadece dinleyebilirsin.');
      V.raw = null;
      return;
    }
  }
  V.src = ctx.createMediaStreamSource(V.raw);
  V.src.connect(V.gain);
  meterOn();
}
function stopMic() {
  if (V.src) V.src.disconnect();
  if (V.raw) V.raw.getTracks().forEach((t) => t.stop());
  V.raw = V.src = null;
  if (V.ctx) {
    meterOff();
    audioIdleSoon();
  }
}
const micTrack = () => (audioCtx(), V.dest.stream.getAudioTracks()[0]);

// Ses seviyesi, gürültü kapısı, konuşma algılama
const levelListeners = new Set();
function meterTick() {
  const buf = V.meterBuf;
  V.analyser.getFloatTimeDomainData(buf);
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
  const rms = Math.sqrt(sum / buf.length);
  const db = rms > 0 ? clamp(20 * Math.log10(rms), -100, 0) : -100;
  V.level = V.level * 0.5 + db * 0.5;
  const st = S.settings;
  const now = Date.now();
  let thr = st.threshold;
  if (st.autoThreshold) {
    V.floor = V.floor == null ? db : db < V.floor ? V.floor * 0.7 + db * 0.3 : V.floor * 0.995 + db * 0.005;
    thr = Math.min(-20, V.floor + 12);
  }
  if (db > thr) V.lastLoud = now;
  let open;
  if (S.muted || S.deaf || !V.raw) open = false;
  else if (st.mode === 'ptt') open = V.ptt;
  else open = now - V.lastLoud < 300;
  if (open !== V.open) {
    V.open = open;
    V.gate.gain.setTargetAtTime(open ? 1 : 0, V.ctx.currentTime, open ? 0.005 : 0.03);
  }
  const speaking = open && now - V.lastLoud < 300;
  if (speaking !== V.speaking) {
    V.speaking = speaking;
    if (V.ch) send({ t: 'voice_state', speaking });
  }
  for (const fn of levelListeners) fn(V.level, thr, open);
}

// ---- Ses kanalına katıl / ayrıl ----
async function joinVoice(ch, silent) {
  if (V.ch === ch) {
    S.view = { type: 'voice', ch };
    renderChannels();
    renderMain();
    return;
  }
  if (V.ch) leaveVoice(true);
  V.ch = ch;
  S.voiceWant = ch;
  S.view = { type: 'voice', ch };
  renderChannels();
  renderMain();
  await startMic();
  if (V.ch !== ch) return;
  send({ t: 'voice_join', ch, muted: S.muted, deaf: S.deaf });
  if (!silent) sfx('join');
  renderVoicePanel();
}
function leaveVoice(quiet) {
  if (!V.ch) return;
  send({ t: 'voice_leave' });
  stopShare(true);
  for (const id of [...V.peers.keys()]) closePeer(id);
  V.ch = null;
  S.voiceWant = null;
  if (!settingsOpen) stopMic();
  if (!quiet) sfx('disconnect');
  if (S.view.type === 'voice') S.view = { type: 'text', ch: S.lastText };
  renderVoicePanel();
  renderChannels();
  renderMain();
  pushOverlay();
}
setInterval(async () => {
  const el2 = $('#vp-ping');
  if (!V.ch || !el2) return;
  const rtts = [];
  for (const p of V.peers.values()) {
    try {
      const st = await p.pc.getStats();
      st.forEach((r) => { if (r.type === 'candidate-pair' && r.nominated && r.currentRoundTripTime != null) rtts.push(r.currentRoundTripTime * 1000); });
    } catch {}
  }
  if (!rtts.length) { el2.textContent = ''; return; }
  const ms = Math.round(Math.max(...rtts));
  el2.textContent = `${ms} ms`;
  el2.className = 'ping ' + (ms < 60 ? 'good' : ms < 150 ? 'mid' : 'bad');
  el2.title = 'En yavaş bağlantının gecikmesi';
}, 2000);
function renderVoicePanel() {
  pushMini();
  const p = $('#voice-panel');
  p.classList.toggle('hidden', !V.ch);
  if (!V.ch) return;
  $('#vp-ch').textContent = `${chan(V.ch)?.name || ''} / ${S.serverName}`;
  $('#vp-leave').innerHTML = ic('hang', 20);
  const sh = $('#vp-share');
  sh.innerHTML = ic('screen', 18) + (V.screen ? ' Paylaşımı durdur' : ' Ekran paylaş');
  sh.classList.toggle('live', !!V.screen);
}
function toggleMute() {
  if (S.deaf) { S.deaf = false; S.muted = false; }
  else S.muted = !S.muted;
  afterMuteChange();
  sfx(S.muted ? 'mute' : 'unmute');
}
function toggleDeaf() {
  S.deaf = !S.deaf;
  afterMuteChange();
  sfx(S.deaf ? 'deafen' : 'undeafen');
}
function afterMuteChange() {
  store.set('lc_muted', S.muted);
  store.set('lc_deaf', S.deaf);
  applyAudioSettings();
  if (V.ch) send({ t: 'voice_state', muted: S.muted, deaf: S.deaf });
  renderMe();
  renderStage();
}

// ---- WebRTC (mesh, perfect negotiation) ----
function sig(to, data) {
  send({ t: 'signal', to, data });
}
function voiceSync() {
  if (!V.ch) return;
  const want = new Set(Object.entries(S.voice).filter(([id, v]) => v.ch === V.ch && id !== S.me.id).map(([id]) => id));
  for (const id of want) if (!V.peers.has(id)) createPeer(id);
  for (const id of [...V.peers.keys()]) if (!want.has(id)) closePeer(id);
}
function createPeer(id) {
  const pc = new RTCPeerConnection({ iceServers: [], bundlePolicy: 'max-bundle' });
  const p = { id, pc, polite: S.me.id > id, makingOffer: false, ignoreOffer: false, audio: null, screen: [] };
  V.peers.set(id, p);
  p.audio = pc.addTrack(micTrack(), V.dest.stream);
  if (V.screen) for (const t of V.screen.getTracks()) p.screen.push(pc.addTrack(t, V.screen));
  pc.onnegotiationneeded = async () => {
    try {
      p.makingOffer = true;
      await pc.setLocalDescription();
      sig(id, { desc: pc.localDescription });
    } catch (e) {
      console.warn(e);
    } finally {
      p.makingOffer = false;
    }
  };
  pc.onicecandidate = (e) => e.candidate && sig(id, { cand: e.candidate });
  pc.ontrack = (e) => onRemoteTrack(id, e);
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connected') applyBitrates(p);
    if (pc.connectionState === 'failed') pc.restartIce();
  };
  return p;
}
function closePeer(id) {
  const p = V.peers.get(id);
  if (p) { p.pc.close(); V.peers.delete(id); }
  const r = V.remote.get(id);
  if (r) {
    r.els.forEach((a) => { a.pause(); a.srcObject = null; });
    V.remote.delete(id);
  }
  if (V.focus === id) V.focus = null;
  renderStage();
}
function mungeOpus(sdp) {
  const kbps = S.settings.bitrate * 1000;
  const m = sdp.match(/a=rtpmap:(\d+) opus\/48000/i);
  if (!m) return sdp;
  return sdp.replace(new RegExp(`a=fmtp:${m[1]} ([^\\r\\n]*)`), (line, params) => {
    const clean = params.split(';').filter((x) => !/^(maxaveragebitrate|useinbandfec|usedtx)=/.test(x)).join(';');
    return `a=fmtp:${m[1]} ${clean};maxaveragebitrate=${kbps};useinbandfec=1;usedtx=0`;
  });
}
async function onSignal(from, data) {
  let p = V.peers.get(from);
  if (!p) {
    if (!V.ch || S.voice[from]?.ch !== V.ch) return;
    p = createPeer(from);
  }
  const pc = p.pc;
  // İzleyicinin penceresi gizliyse ona ekran görüntüsü kodlamayı duraklat (ses akmaya devam eder).
  if ('watch' in data) {
    p.watch = !!data.watch;
    applyBitrates(p);
    return;
  }
  try {
    if (data.desc) {
      const desc = { type: data.desc.type, sdp: mungeOpus(data.desc.sdp) };
      const collision = desc.type === 'offer' && (p.makingOffer || pc.signalingState !== 'stable');
      p.ignoreOffer = !p.polite && collision;
      if (p.ignoreOffer) return;
      await pc.setRemoteDescription(desc);
      if (desc.type === 'offer') {
        await pc.setLocalDescription();
        sig(from, { desc: pc.localDescription });
      }
      applyBitrates(p);
    } else if (data.cand) {
      try {
        await pc.addIceCandidate(data.cand);
      } catch (e) {
        if (!p.ignoreOffer) console.warn(e);
      }
    }
  } catch (e) {
    console.warn('sinyal hatası', e);
  }
}
const SCREEN_Q = { '720p30': [1280, 720, 30, 2.5e6], '1080p30': [1920, 1080, 30, 5e6], '1080p60': [1920, 1080, 60, 8e6], '1440p60': [2560, 1440, 60, 12e6] };
async function applyBitrates(p) {
  const set = async (sender, bps, extra = {}) => {
    if (!sender || !sender.track) return;
    try {
      const params = sender.getParameters();
      if (!params.encodings || !params.encodings.length) return;
      params.encodings[0].maxBitrate = bps;
      Object.assign(params.encodings[0], extra);
      await sender.setParameters(params);
    } catch {}
  };
  set(p.audio, S.settings.bitrate * 1000, { priority: 'high', networkPriority: 'high' });
  const q = SCREEN_Q[S.settings.screenQuality] || SCREEN_Q['1080p30'];
  for (const s of p.screen) if (s.track?.kind === 'video') set(s, q[3], { active: p.watch !== false });
}
// Pencere gizlenince/açılınca ses kanalındakilere "izliyorum / izlemiyorum" de.
function sendWatch(id) {
  if (V.peers.has(id)) sig(id, { watch: !winHidden });
}
function applyRemoteEl(id, a) {
  const st = S.settings;
  a.muted = S.deaf || !!(st.localMute || {})[id];
  a.volume = clamp(((st.userVolumes[id] ?? 100) / 100) * (st.outputVolume / 100), 0, 1);
  if (a.setSinkId) a.setSinkId(st.outputDevice === 'default' ? '' : st.outputDevice).catch(() => {});
}
function onRemoteTrack(id, e) {
  let r = V.remote.get(id);
  if (!r) {
    r = { els: [], video: null };
    V.remote.set(id, r);
  }
  if (e.track.kind === 'audio') {
    // Uzak ses doğrudan medya öğesiyle çalınır (Chromium'da WebAudio yolu uzak akışı güvenilir çekmiyor).
    const a = new Audio();
    a.autoplay = true;
    a.srcObject = new MediaStream([e.track]);
    applyRemoteEl(id, a);
    a.play().catch(() => {});
    r.els.push(a);
  } else {
    if (winHidden) sendWatch(id);
    r.video = new MediaStream([e.track]);
    e.track.addEventListener('unmute', renderStage);
    renderStage();
  }
}

// ---- Ekran paylaşımı ----
async function startShare(preset) {
  if (!V.ch) return;
  if (V.screen) return stopShare();
  let audio = S.settings.screenAudio;
  if (LAN) {
    const choice = preset && preset.id ? preset : await screenPicker();
    if (!choice) return;
    audio = choice.audio;
    S.settings.screenQuality = choice.quality;
    saveSettings();
    await LAN.selectSource(choice.id, audio);
  }
  const [w, h, fps] = SCREEN_Q[S.settings.screenQuality] || SCREEN_Q['1080p30'];
  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: { width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: fps, max: fps } }, audio });
  } catch (e) {
    if (e.name !== 'NotAllowedError') toast('Ekran paylaşılamadı: ' + e.message);
    return;
  }
  if (!V.ch) return stream.getTracks().forEach((t) => t.stop());
  const vt = stream.getVideoTracks()[0];
  if (vt) {
    vt.contentHint = fps >= 60 ? 'motion' : 'detail';
    vt.applyConstraints({ width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: fps, max: fps } }).catch(() => {});
    vt.onended = () => stopShare();
  }
  V.screen = stream;
  for (const p of V.peers.values()) for (const t of stream.getTracks()) p.screen.push(p.pc.addTrack(t, stream));
  send({ t: 'voice_state', sharing: true });
  V.focus = S.me.id;
  renderVoicePanel();
  renderStage();
}
function stopShare(quiet) {
  if (!V.screen) return;
  for (const p of V.peers.values()) {
    for (const s of p.screen) try { p.pc.removeTrack(s); } catch {}
    p.screen = [];
  }
  V.screen.getTracks().forEach((t) => t.stop());
  V.screen = null;
  if (V.focus === S.me.id) V.focus = null;
  if (!quiet) send({ t: 'voice_state', sharing: false });
  renderVoicePanel();
  renderStage();
}
function screenPicker() {
  return new Promise(async (resolve) => {
    let sources = [];
    let tab = 'screen';
    let chosen = null;
    let quality = S.settings.screenQuality;
    let audio = S.settings.screenAudio;
    const grid = el('div', { class: 'sources' });
    const tabs = el('div', { class: 'tabs' });
    const draw = () => {
      tabs.innerHTML = '';
      for (const [k, label] of [['screen', 'Ekranlar'], ['window', 'Uygulamalar']])
        tabs.append(el('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; draw(); } }, label));
      grid.innerHTML = '';
      for (const s of sources.filter((x) => (tab === 'screen') === x.screen)) {
        grid.append(el('div', { class: `source${chosen === s.id ? ' on' : ''}`, onclick: () => { chosen = s.id; draw(); }, ondblclick: () => { chosen = s.id; go(); } },
          el('img', { class: 'th', src: s.thumb }), el('div', { class: 'sn' }, s.icon ? el('img', { src: s.icon }) : null, s.name)));
      }
    };
    const qsel = el('select', { onchange: (e) => (quality = e.target.value) },
      Object.keys(SCREEN_Q).map((k) => el('option', { value: k, selected: k === quality }, k.replace('p', 'p ') + ' FPS')));
    const m = modal('Ekran paylaş', [
      tabs, grid,
      el('div', { class: 'row' }, el('label', { class: 'field' }, 'KALİTE', qsel),
        toggleRow('Sistem sesini de paylaş', 'Oyun/video sesi gider. Kulaklık kullanmıyorsan yankı olabilir.', audio, (v) => (audio = v))),
    ], [
      ['İptal', () => { m.close(); resolve(null); }, 'subtle'],
      ['Yayına başla', () => go(), 'primary'],
    ], 'picker', () => resolve(null));
    const go = () => {
      if (!chosen) return toast('Bir ekran ya da pencere seç.');
      m.close(true);
      S.settings.screenAudio = audio;
      resolve({ id: chosen, audio, quality });
    };
    grid.append(el('div', { class: 'muted' }, 'Yükleniyor…'));
    sources = await LAN.getSources();
    chosen = sources.find((s) => s.screen)?.id || null;
    draw();
  });
}

// ---- Ses kanalı sahnesi ----
function renderStage() {
  const stage = $('#stage');
  if (S.view.type !== 'voice') return;
  const ch = S.view.ch;
  const members = Object.entries(S.voice).filter(([, v]) => v.ch === ch).map(([id]) => id);
  if (V.focus && !members.includes(V.focus)) V.focus = null;
  const videoOf = (id) => (id === S.me.id ? V.screen : S.voice[id]?.sharing ? V.remote.get(id)?.video : null);
  let focus = stage.querySelector('.focus');
  let tiles = stage.querySelector('.tiles');
  let bar = stage.querySelector('.stage-bar');
  if (!tiles) {
    stage.innerHTML = '';
    focus = el('div', { class: 'focus hidden' });
    tiles = el('div', { class: 'tiles' });
    bar = el('div', { class: 'stage-bar' });
    stage.append(focus, tiles, bar);
  }
  // odak (büyük ekran)
  const fv = V.focus && videoOf(V.focus);
  stage.classList.toggle('has-focus', !!fv);
  focus.classList.toggle('hidden', !fv);
  if (fv) {
    let v = focus.querySelector('video');
    if (!v) {
      v = el('video', { autoplay: true, playsInline: true, muted: true });
      focus.append(v, el('button', { class: 'fs', html: ic('full', 20), title: 'Tam ekran', onclick: () => v.requestFullscreen() }));
    }
    if (v.srcObject !== fv) v.srcObject = fv;
  } else focus.innerHTML = '';
  // kutucuklar
  const existing = new Map($$('.tile', tiles).map((t) => [t.dataset.id, t]));
  for (const [id, t] of existing) if (!members.includes(id)) t.remove();
  for (const id of members) {
    let t = existing.get(id);
    const v = S.voice[id];
    const vid = id !== V.focus ? videoOf(id) : null;
    if (!t) {
      t = el('div', { class: 'tile', 'data-id': id });
      tiles.append(t);
    }
    t.onclick = () => { if (videoOf(id)) { V.focus = V.focus === id ? null : id; renderStage(); } else profileCard(id, { clientX: innerWidth / 2, clientY: innerHeight / 2 }); };
    t.classList.toggle('speaking', !!v.speaking);
    const key = `${vid ? 'v' : 'a'}|${v.muted}|${v.deaf}|${v.sharing}|${user(id).name}|${user(id).avatar?.length}|${user(id).color}`;
    if (t.dataset.key !== key) {
      t.dataset.key = key;
      t.innerHTML = '';
      if (vid) t.append(el('video', { autoplay: true, playsInline: true, muted: true, srcObject: vid }));
      else t.append(avatar(id, 80));
      t.append(el('div', { class: 'label' }, el('span', { html: (v.deaf ? ic('headphone-off', 14) : v.muted ? ic('mic-off', 14) : '') }), user(id).name));
      if (v.sharing) t.append(el('div', { class: 'live' }, 'CANLI'));
    }
  }
  // alt çubuk
  const barKey = `${ch}|${V.ch === ch}|${S.muted}|${S.deaf}|${!!V.screen}`;
  if (bar.dataset.key === barKey) return;
  bar.dataset.key = barKey;
  bar.innerHTML = '';
  if (V.ch === ch) {
    const eff = S.muted || S.deaf;
    bar.append(
      el('button', { class: `round${eff ? ' red' : ''}`, title: 'Sustur', html: ic(eff ? 'mic-off' : 'mic', 24), onclick: toggleMute }),
      el('button', { class: `round${S.deaf ? ' red' : ''}`, title: 'Sağırlaştır', html: ic(S.deaf ? 'headphone-off' : 'headphones', 24), onclick: toggleDeaf }),
      el('button', { class: `round${V.screen ? ' on' : ''}`, title: 'Ekran paylaş', html: ic('screen', 24), onclick: startShare }),
      el('button', { class: 'round red', title: 'Ayrıl', html: ic('hang', 24), onclick: () => leaveVoice() }));
  } else {
    bar.append(el('button', { class: 'btn green', onclick: () => joinVoice(ch) }, 'Sese katıl'));
  }
}

// ---- Overlay ----
function pushOverlay() {
  if (!LAN) return;
  if (!V.ch) return LAN.overlay(null);
  const members = Object.entries(S.voice).filter(([, v]) => v.ch === V.ch).map(([id, v]) => {
    const u = user(id);
    return { id, name: u.name, avatar: u.avatar, color: u.color, speaking: v.speaking, muted: v.muted, deaf: v.deaf, sharing: v.sharing };
  });
  LAN.overlay({ channel: chan(V.ch)?.name || '', members });
}

// ============ Efekt sesleri ============
// Her olay için farklı, kısa ve yumuşak sentez sesleri.
// [başlangıç frekansı, bitiş frekansı, gecikme sn, süre sn, dalga, ses]
const SFX = {
  join: [[523, 523, 0, 0.12, 'triangle', 0.16], [659, 659, 0.08, 0.12, 'triangle', 0.16], [784, 784, 0.16, 0.22, 'triangle', 0.18]],
  disconnect: [[784, 784, 0, 0.12, 'triangle', 0.16], [659, 659, 0.08, 0.12, 'triangle', 0.16], [440, 440, 0.16, 0.25, 'triangle', 0.18]],
  userJoin: [[587, 587, 0, 0.1, 'sine', 0.18], [880, 880, 0.07, 0.18, 'sine', 0.18]],
  userLeave: [[880, 880, 0, 0.1, 'sine', 0.16], [587, 587, 0.07, 0.2, 'sine', 0.16]],
  mute: [[700, 420, 0, 0.09, 'sine', 0.2]],
  unmute: [[420, 700, 0, 0.09, 'sine', 0.2]],
  deafen: [[520, 330, 0, 0.09, 'sine', 0.2], [440, 262, 0.09, 0.12, 'sine', 0.2]],
  undeafen: [[262, 440, 0, 0.09, 'sine', 0.2], [330, 520, 0.09, 0.12, 'sine', 0.2]],
  msg: [[1046, 1046, 0, 0.07, 'sine', 0.12], [1568, 1568, 0.05, 0.12, 'sine', 0.1]],
  mention: [[1319, 1319, 0, 0.14, 'sine', 0.16], [1976, 1976, 0, 0.14, 'sine', 0.06], [1568, 1568, 0.11, 0.3, 'sine', 0.16], [2349, 2349, 0.11, 0.3, 'sine', 0.05]],
  streamStart: [[392, 784, 0, 0.25, 'triangle', 0.14], [587, 1175, 0.06, 0.25, 'sine', 0.08]],
  streamStop: [[784, 392, 0, 0.25, 'triangle', 0.14], [1175, 587, 0.06, 0.25, 'sine', 0.08]],
  pttOn: [[900, 900, 0, 0.035, 'sine', 0.06]],
  pttOff: [[650, 650, 0, 0.035, 'sine', 0.05]],
};
function sfx(kind) {
  if (!S.settings.sounds || (S.settings.sfxOff || {})[kind]) return;
  const list = SFX[kind];
  if (!list) return;
  const ctx = audioCtx();
  ctx.resume();
  const vol = (S.settings.sfxVolume ?? 70) / 100;
  for (const [f1, f2, t, d, type, v] of list) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    const at = ctx.currentTime + t + 0.01;
    o.frequency.setValueAtTime(f1, at);
    if (f2 !== f1) o.frequency.exponentialRampToValueAtTime(f2, at + d * 0.8);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(v * vol, at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, at + d);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(at);
    o.stop(at + d + 0.02);
  }
  audioIdleSoon();
}

// ============ Açılır pencereler ============
function closeLayer() { $('#layer').innerHTML = ''; }
function modal(title, body, buttons, cls = '', onDismiss) {
  const bd = el('div', { class: 'backdrop' });
  const m = el('div', { class: `modal ${cls}` }, el('div', { class: 'mh' }, title), el('div', { class: 'mb' }, body),
    el('div', { class: 'mf' }, buttons.map(([label, fn, style]) => el('button', { class: `btn ${style || 'subtle'}`, onclick: fn }, label))));
  const api = { close(ok) { bd.remove(); document.removeEventListener('keydown', onKey); if (!ok && onDismiss) onDismiss(); } };
  const onKey = (e) => e.key === 'Escape' && api.close();
  bd.addEventListener('mousedown', (e) => e.target === bd && api.close());
  document.addEventListener('keydown', onKey);
  bd.append(m);
  $('#layer').append(bd);
  return api;
}
function promptModal(title, value, cb) {
  const input = el('input', { value: value || '', maxlength: 32 });
  const ok = () => { const v = input.value.trim(); if (v) { cb(v); m.close(true); } };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && ok());
  const m = modal(title, [input], [['İptal', () => m.close(), 'subtle'], ['Kaydet', ok, 'primary']]);
  setTimeout(() => input.select(), 0);
}
function confirmModal(title, text, cb) {
  const m = modal(title, [el('div', { class: 'muted' }, text)], [['İptal', () => m.close(), 'subtle'], ['Sil', () => { cb(); m.close(true); }, 'danger']]);
}
function createChannelModal(type) {
  let t = type;
  const input = el('input', { placeholder: 'yeni-kanal', maxlength: 32 });
  const radios = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } });
  const draw = () => {
    radios.innerHTML = '';
    radios.append(
      el('div', { class: `radio${t === 'text' ? ' on' : ''}`, onclick: () => { t = 'text'; draw(); } }, icEl('hash', 22), el('div', {}, el('b', {}, 'Metin'), el('div', { class: 'muted small' }, 'Mesaj, resim, emoji, sesli mesaj'))),
      el('div', { class: `radio${t === 'voice' ? ' on' : ''}`, onclick: () => { t = 'voice'; draw(); } }, icEl('vol', 22), el('div', {}, el('b', {}, 'Ses'), el('div', { class: 'muted small' }, 'Sesli sohbet ve ekran paylaşımı'))));
  };
  draw();
  const ok = () => { const n = input.value.trim(); if (!n) return; send({ t: 'channel_create', name: n, type: t }); m.close(true); };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && ok());
  const m = modal('Kanal oluştur', [el('label', { class: 'field' }, 'KANAL TÜRÜ', radios), el('label', { class: 'field' }, 'KANAL ADI', input)], [['İptal', () => m.close(), 'subtle'], ['Oluştur', ok, 'primary']]);
  setTimeout(() => input.focus(), 0);
}
function place(node, x, y) {
  $('#layer').append(node);
  const r = node.getBoundingClientRect();
  node.style.left = clamp(x, 8, innerWidth - r.width - 8) + 'px';
  node.style.top = clamp(y, 36, innerHeight - r.height - 8) + 'px';
  setTimeout(() => {
    const off = (e) => { if (!node.contains(e.target)) { node.remove(); document.removeEventListener('mousedown', off, true); } };
    document.addEventListener('mousedown', off, true);
  }, 0);
}
function contextMenu(x, y, items) {
  closeLayer();
  const menu = el('div', { class: 'popover menu' }, items.map(([label, fn, cls]) => el('button', { class: cls || '', onclick: () => { menu.remove(); fn(); } }, label)));
  place(menu, x, y);
}
let recentEmoji = store.get('lc_recent_emoji', ['👍', '😂', '❤️', '🔥', '😭', '🎉', '👀', '💀', '😎']);
function emojiPicker(anchor, cb, keepOpen) {
  closeLayer();
  const grid = el('div', { class: 'ep-grid' });
  const cats = [{ icon: '🕘', name: 'Son kullanılanlar', list: recentEmoji }, ...EMOJI];
  const sections = [];
  const pick = (em) => {
    recentEmoji = [em, ...recentEmoji.filter((x) => x !== em)].slice(0, 18);
    store.set('lc_recent_emoji', recentEmoji);
    cb(em);
    if (!keepOpen) pop.remove();
  };
  for (const c of cats) {
    const t = el('div', { class: 't' }, c.name);
    sections.push(t);
    grid.append(t, ...c.list.map((em) => el('button', { title: em, onclick: () => pick(em), html: emojiHtml(em) })));
  }
  const tabs = el('div', { class: 'ep-tabs' }, cats.map((c, i) => el('button', { title: c.name, onclick: () => (grid.scrollTop = sections[i].offsetTop - grid.offsetTop), html: emojiHtml(c.icon) })));
  const pop = el('div', { class: 'popover emoji-picker' }, tabs, grid);
  const r = anchor.getBoundingClientRect();
  place(pop, r.right - 380, r.top - 410);
}
function profileCard(id, e) {
  closeLayer();
  const u = user(id);
  const v = S.voice[id];
  const kids = [
    el('div', { class: 'pn' }, u.name),
    el('div', { class: 'muted small' }, STATUS_TR[statusOf(id)]),
  ];
  if (u.about) kids.push(el('hr', { style: { border: 0, borderTop: '1px solid #ffffff14', width: '100%', margin: 0 } }), el('div', { class: 'pl' }, 'Hakkımda'), el('div', { style: { whiteSpace: 'pre-wrap', fontSize: '14px' } }, u.about));
  if (id !== S.me.id && V.ch && v?.ch === V.ch) {
    const val = S.settings.userVolumes[id] ?? 100;
    const lbl = el('span', {}, `${val}%`);
    const lm = (S.settings.localMute ||= {});
    kids.push(el('button', { class: `btn ${lm[id] ? 'danger' : 'subtle'}`, onclick: (ev) => { lm[id] = !lm[id]; saveSettings(); applyAudioSettings(); ev.target.textContent = lm[id] ? 'Sesini aç' : 'Sesini kapat (sadece bende)'; ev.target.className = `btn ${lm[id] ? 'danger' : 'subtle'}`; renderStage(); } }, lm[id] ? 'Sesini aç' : 'Sesini kapat (sadece bende)'));
    kids.push(el('div', { class: 'pl' }, 'Kullanıcı ses seviyesi ', lbl),
      el('input', { type: 'range', min: 0, max: 100, value: val, oninput: (ev) => { S.settings.userVolumes[id] = +ev.target.value; lbl.textContent = ev.target.value + '%'; saveSettings(); applyAudioSettings(); } }));
  }
  if (id === S.me.id) kids.push(el('button', { class: 'btn subtle', onclick: () => { closeLayer(); openSettings('profile'); } }, 'Profili düzenle'));
  else kids.push(el('button', { class: 'btn subtle', onclick: () => { closeLayer(); const i = $('#input'); if (S.view.type !== 'text') openText(S.lastText); i.value += `@${u.name} `; i.focus(); } }, 'Etiketle'));
  const card = el('div', { class: 'popover pcard' },
    el('div', { class: 'banner', style: { background: u.banner || u.color } }),
    el('div', { class: 'pav' }, avatar(id, 80, { status: true })),
    el('div', { class: 'pb' }, kids));
  place(card, (e.clientX || 300) + 12, (e.clientY || 200) - 60);
}

// ============ Ayarlar ============
let settingsOpen = false;
let settingsShow = null;
async function openSettings(tab = 'profile') {
  // Ayarlar zaten açıksa (ör. tepsi menüsünden) ikinci bir pencere açma, sadece sekmeyi değiştir.
  if (settingsOpen && settingsShow) return settingsShow(tab);
  settingsOpen = true;
  const wrap = el('div', { class: 'settings' });
  const nav = el('nav');
  const content = el('div', { class: 'content' });
  const tabs = [
    ['KULLANICI', null], ['profile', 'Profilim'],
    ['UYGULAMA', null], ['general', 'Genel'], ['voice', 'Ses ve Mikrofon'], ['keys', 'Tuş Atamaları'], ['screen', 'Ekran Paylaşımı'], ['overlay', 'Oyun İçi Overlay'], ['notif', 'Bildirimler ve Sesler'], ['conn', 'Bağlantı'],
  ];
  const cleanup = [];
  const show = async (k) => {
    if (capturingBind) LAN.cancelCapture();
    cleanup.splice(0).forEach((f) => f());
    tab = k;
    nav.innerHTML = '';
    for (const [key, label] of tabs) nav.append(label ? el('button', { class: key === k ? 'on' : '', onclick: () => show(key) }, label) : el('div', { class: 't' }, key));
    if (S.version) nav.append(el('div', { class: 's-version' }, `LanChat v${S.version}`));
    content.innerHTML = '';
    const page = el('div');
    content.append(page);
    await PAGES[k](page, cleanup);
  };
  const close = () => {
    if (capturingBind) LAN.cancelCapture();
    cleanup.splice(0).forEach((f) => f());
    settingsOpen = false;
    settingsShow = null;
    wrap.remove();
    applyAudioSettings();
    if (!V.ch) stopMic();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => e.key === 'Escape' && !capturingBind && !$('#layer').children.length && close();
  document.addEventListener('keydown', onKey);
  wrap.append(nav, content, el('button', { class: 'close-s', title: 'Kapat (Esc)', html: ic('x', 18), onclick: close }));
  document.body.append(wrap);
  settingsShow = show;
  show(tab);
}
function toggleRow(title, desc, value, onChange) {
  const sw = el('div', { class: `switch${value ? ' on' : ''}` });
  sw.onclick = () => { value = !value; sw.classList.toggle('on', value); onChange(value); };
  return el('div', { class: 'toggle' }, el('div', {}, el('div', {}, title), desc ? el('div', { class: 'd' }, desc) : null), sw);
}
function sliderRow(label, min, max, value, fmt, onInput) {
  const lbl = el('span', {}, fmt(value));
  return el('label', { class: 'field' }, el('span', {}, label, ' — ', lbl),
    el('input', { type: 'range', min, max, value, oninput: (e) => { lbl.textContent = fmt(+e.target.value); onInput(+e.target.value); } }));
}
const setS = (k, v) => { S.settings[k] = v; saveSettings(); applyAudioSettings(); };

const PAGES = {
  profile(page) {
    const draft = { ...S.me };
    const preview = el('div');
    const drawPreview = () => {
      preview.innerHTML = '';
      const saved = S.users[S.me.id];
      S.users[S.me.id] = draft;
      preview.append(el('div', { class: 'popover pcard', style: { position: 'static' } },
        el('div', { class: 'banner', style: { background: draft.banner || draft.color } }),
        el('div', { class: 'pav' }, avatar(S.me.id, 80, { status: true, user: draft })),
        el('div', { class: 'pb' }, el('div', { class: 'pn' }, draft.name || '—'), draft.about ? el('div', { style: { fontSize: '14px', whiteSpace: 'pre-wrap' } }, draft.about) : null)));
      S.users[S.me.id] = saved;
    };
    const swatches = (key) => {
      const box = el('div', { class: 'swatches', style: { justifyContent: 'flex-start' } });
      const draw = () => { box.innerHTML = ''; COLORS.forEach((c) => box.append(el('div', { class: `swatch${draft[key] === c ? ' on' : ''}`, style: { background: c }, onclick: () => { draft[key] = c; draw(); drawPreview(); } }))); };
      draw();
      return box;
    };
    const file = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async (e) => { const f = e.target.files[0]; if (f) { draft.avatar = await squareImage(f, 128); drawPreview(); } } });
    page.append(el('h2', {}, 'Profilim'),
      el('div', { class: 'prof-grid' },
        el('div', { style: { display: 'flex', flexDirection: 'column', gap: '18px' } },
          el('label', { class: 'field' }, 'GÖRÜNEN İSİM', el('input', { value: draft.name, maxlength: 32, oninput: (e) => { draft.name = e.target.value; drawPreview(); } })),
          el('div', { class: 'field' }, el('label', {}, 'AVATAR'), el('div', { style: { display: 'flex', gap: '8px' } },
            el('button', { class: 'btn primary', onclick: () => file.click() }, 'Fotoğraf yükle'),
            el('button', { class: 'btn subtle', onclick: () => { draft.avatar = ''; drawPreview(); } }, 'Kaldır')), file),
          el('div', { class: 'field' }, el('label', {}, 'AVATAR RENGİ'), swatches('color')),
          el('div', { class: 'field' }, el('label', {}, 'AFİŞ RENGİ'), swatches('banner')),
          el('label', { class: 'field' }, 'HAKKIMDA', el('textarea', { class: 'field-input', rows: 3, maxlength: 190, value: draft.about || '', oninput: (e) => { draft.about = e.target.value; drawPreview(); } })),
          el('label', { class: 'field' }, 'DURUM', el('select', { onchange: (e) => { draft.status = e.target.value; drawPreview(); } },
            ['online', 'idle', 'dnd'].map((s) => el('option', { value: s, selected: (draft.status || 'online') === s }, STATUS_TR[s])))),
          el('div', {}, el('button', { class: 'btn primary', onclick: () => { if (!draft.name.trim()) return toast('İsim boş olamaz.'); draft.name = draft.name.trim(); S.me = { ...draft }; saveProfile(); toast('Profil kaydedildi.'); } }, 'Değişiklikleri kaydet'))),
        preview));
    drawPreview();
  },

  async voice(page, cleanup) {
    const st = S.settings;
    await startMicIfIdle();
    const devs = await navigator.mediaDevices.enumerateDevices();
    const opts = (kind, cur) => [el('option', { value: 'default', selected: cur === 'default' }, 'Varsayılan'),
      devs.filter((d) => d.kind === kind && d.deviceId !== 'default' && d.deviceId !== 'communications').map((d) => el('option', { value: d.deviceId, selected: d.deviceId === cur }, d.label || 'Cihaz'))];
    const meter = el('div', { class: 'meter' }, el('div', { class: 'th' }), el('div', { class: 'lvl' }));
    const thrWrap = el('div', { class: 'threshold-box' }, meter);
    const thrInput = el('input', { type: 'range', min: -100, max: 0, value: st.threshold, oninput: (e) => setS('threshold', +e.target.value) });
    thrWrap.append(thrInput);
    const lvlBar = meter.querySelector('.lvl');
    const thBar = meter.querySelector('.th');
    const onLevel = (lvl, thr, open) => {
      lvlBar.style.width = `${lvl + 100}%`;
      lvlBar.style.background = open ? 'var(--green)' : 'var(--yellow)';
      thBar.style.width = `${thr + 100}%`;
      thrInput.disabled = st.autoThreshold;
    };
    levelListeners.add(onLevel);
    cleanup.push(() => levelListeners.delete(onLevel));
    const modeBox = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } });
    const drawMode = () => {
      modeBox.innerHTML = '';
      modeBox.append(
        el('div', { class: `radio${st.mode === 'vad' ? ' on' : ''}`, onclick: () => { setS('mode', 'vad'); drawMode(); } }, el('b', {}, 'Ses etkinliği'), el('span', { class: 'muted small' }, 'Konuşunca otomatik açılır')),
        el('div', { class: `radio${st.mode === 'ptt' ? ' on' : ''}`, onclick: () => { setS('mode', 'ptt'); drawMode(); } }, el('b', {}, 'Bas-konuş'), el('span', { class: 'muted small' }, 'Tuşa basılıyken açılır (oyun içinde de çalışır)')));
      if (st.mode === 'ptt') modeBox.append(bindRow('ptt', drawMode), sliderRow('Bas-konuş bırakma gecikmesi', 0, 1000, st.pttDelay, (v) => `${v} ms`, (v) => setS('pttDelay', v)));
    };
    drawMode();
    const reopen = async () => { await startMic(); };
    page.append(
      el('h2', {}, 'Ses ve Mikrofon'),
      el('div', { class: 'row' },
        el('label', { class: 'field' }, 'GİRİŞ CİHAZI', el('select', { onchange: (e) => { setS('inputDevice', e.target.value); reopen(); } }, opts('audioinput', st.inputDevice))),
        el('label', { class: 'field' }, 'ÇIKIŞ CİHAZI', el('select', { onchange: (e) => setS('outputDevice', e.target.value) }, opts('audiooutput', st.outputDevice)))),
      el('div', { class: 'row' },
        sliderRow('Giriş ses seviyesi (gain)', 0, 300, st.inputGain, (v) => `${v}%`, (v) => setS('inputGain', v)),
        sliderRow('Çıkış ses seviyesi', 0, 100, st.outputVolume, (v) => `${v}%`, (v) => setS('outputVolume', v))),
      el('h3', {}, 'Mikrofon testi'),
      toggleRow('Kendi sesimi duy', 'Mikrofonunu (gain ve gürültü kapısı dahil) hoparlörden dinle. Kulaklık kullan.', st.hear, (v) => setS('hear', v)),
      el('h3', {}, 'Giriş modu'), modeBox,
      el('h3', {}, 'Giriş hassasiyeti'),
      toggleRow('Hassasiyeti otomatik ayarla', 'Ortam gürültüsüne göre eşik kendini ayarlar.', st.autoThreshold, (v) => setS('autoThreshold', v)),
      el('div', { class: 'muted small' }, 'Çubuk yeşilken sesin gidiyor. Sarı alan eşiğin altı; sürükleyerek ayarla.'), thrWrap,
      el('hr'), el('h3', {}, 'Ses işleme'),
      toggleRow('Yankı engelleme', 'Hoparlörden gelen sesin mikrofona geri dönmesini önler.', st.echo, (v) => { setS('echo', v); reopen(); }),
      toggleRow('Gürültü bastırma', 'Fan, klavye gibi arka plan seslerini azaltır.', st.noise, (v) => { setS('noise', v); reopen(); }),
      toggleRow('Otomatik kazanç kontrolü', 'Ses seviyeni otomatik dengeler. Kapalıyken gain ayarı tamamen sende.', st.agc, (v) => { setS('agc', v); reopen(); }),
      el('label', { class: 'field' }, 'SES KALİTESİ (BİT HIZI)', el('select', { onchange: (e) => setS('bitrate', +e.target.value) },
        [32, 64, 96, 128, 256].map((b) => el('option', { value: b, selected: st.bitrate === b }, `${b} kbps${b === 96 ? ' (önerilen)' : ''}`)))));
  },

  keys(page) {
    const rows = el('div', { class: 'bind-list' });
    const draw = () => {
      rows.innerHTML = '';
      for (const action of Object.keys(BIND_ACTIONS)) rows.append(bindRow(action, draw));
    };
    draw();
    page.append(el('h2', {}, 'Tuş Atamaları'),
      el('div', { class: 'note' }, 'Kısayollar oyun içindeyken de çalışır. Kombinasyon atamak için tuşları birlikte basılı tut (ör. Ctrl + Shift + M) ve bırak. Fare yan tuşları da atanabilir. Atama sırasında Esc ile iptal edebilirsin.'),
      ...(hookOk ? [] : [el('div', { class: 'note warn' }, 'Global tuş dinleyici yüklenemedi. Kısayollar değiştirilemez; Sustur için Ctrl + Shift + M, Sağırlaştır için Ctrl + Shift + D çalışır.')]),
      rows,
      el('div', { style: { display: 'flex', gap: '8px', marginTop: '8px' } },
        el('button', { class: 'btn subtle', disabled: !hookOk, onclick: async () => { S.binds = await LAN.resetBinds(); draw(); toast('Kısayollar varsayılana döndü.'); } }, 'Varsayılanlara dön')));
  },

  screen(page) {
    page.append(el('h2', {}, 'Ekran Paylaşımı'),
      el('label', { class: 'field' }, 'VARSAYILAN KALİTE', el('select', { onchange: (e) => setS('screenQuality', e.target.value) },
        Object.keys(SCREEN_Q).map((k) => el('option', { value: k, selected: S.settings.screenQuality === k }, k.replace('p', 'p ') + ' FPS')))),
      toggleRow('Sistem sesini de paylaş', 'Kulaklık kullanmıyorsan diğerleri kendi seslerini yankı olarak duyabilir.', S.settings.screenAudio, (v) => setS('screenAudio', v)),
      el('div', { class: 'note' }, 'Yerel ağda 1080p 60 FPS rahat çalışır. Yavaş Wi-Fi varsa 720p seç.'));
  },

  async overlay(page) {
    const cfg = LAN ? (await LAN.getConfig()).overlay : { enabled: false };
    const displays = LAN ? await LAN.displays() : [];
    const upd = (k, v) => { cfg[k] = v; LAN && LAN.setConfig({ overlay: cfg }); pushOverlay(); };
    const corners = el('div', { class: 'corners' });
    const drawCorners = () => {
      corners.innerHTML = '';
      [['tl', 'Sol üst'], ['tr', 'Sağ üst'], ['bl', 'Sol alt'], ['br', 'Sağ alt']].forEach(([k, label]) =>
        corners.append(el('button', { class: (cfg.corner || 'tl') === k ? 'on' : '', onclick: () => { upd('corner', k); drawCorners(); } }, label)));
    };
    drawCorners();
    page.append(el('h2', {}, 'Oyun İçi Overlay'),
      toggleRow('Overlay\'i göster', 'Ses kanalındayken kimlerin olduğunu ve kimin konuştuğunu ekranın köşesinde gösterir.', cfg.enabled, (v) => upd('enabled', v)),
      toggleRow('Sadece konuşanları göster', '', cfg.onlySpeaking, (v) => upd('onlySpeaking', v)),
      el('label', { class: 'field' }, 'EKRAN', el('select', { onchange: (e) => upd('display', e.target.value) },
        el('option', { value: 'primary', selected: !cfg.display || cfg.display === 'primary' }, 'Ana ekran'),
        displays.map((d) => el('option', { value: d.id, selected: cfg.display === d.id }, d.label)))),
      el('div', { class: 'field' }, el('label', {}, 'KONUM'), corners),
      sliderRow('Boyut', 70, 160, Math.round((cfg.scale || 1) * 100), (v) => `${v}%`, (v) => upd('scale', v / 100)),
      sliderRow('Opaklık', 30, 100, Math.round((cfg.opacity || 0.85) * 100), (v) => `${v}%`, (v) => upd('opacity', v / 100)),
      el('div', { class: 'note' }, 'Overlay, oyun "Pencereli tam ekran / Kenarlıksız" modundayken görünür. Özel tam ekran (exclusive fullscreen) modunda Windows başka pencereleri oyunun üstüne çizemez.'));
  },

  notif(page) {
    const names = { join: 'Kanala katıldın', disconnect: 'Kanaldan ayrıldın', userJoin: 'Biri kanala katıldı', userLeave: 'Biri kanaldan ayrıldı', mute: 'Susturuldun', unmute: 'Susturma kalktı', deafen: 'Sağırlaştırıldın', undeafen: 'Sağırlaştırma kalktı', msg: 'Yeni mesaj', mention: 'Etiketlendin', streamStart: 'Yayın başladı', streamStop: 'Yayın bitti', pttOn: 'Bas-konuş açıldı', pttOff: 'Bas-konuş kapandı' };
    const off = (S.settings.sfxOff ||= {});
    const list = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } });
    for (const [k, label] of Object.entries(names)) {
      list.append(el('div', { class: 'toggle' },
        el('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
          el('button', { class: 'icon-btn', title: 'Dinle', html: ic('play', 14), onclick: () => { const was = off[k]; off[k] = false; sfx(k); off[k] = was; } }), label),
        (() => { const sw = el('div', { class: `switch${off[k] ? '' : ' on'}` }); sw.onclick = () => { off[k] = !off[k]; sw.classList.toggle('on', !off[k]); saveSettings(); }; return sw; })()));
    }
    page.append(el('h2', {}, 'Bildirimler ve Sesler'),
      toggleRow('Ses efektleri', 'Tüm uygulama seslerini açar/kapatır.', S.settings.sounds, (v) => setS('sounds', v)),
      sliderRow('Efekt ses seviyesi', 0, 100, S.settings.sfxVolume ?? 70, (v) => `${v}%`, (v) => setS('sfxVolume', v)),
      toggleRow('Masaüstü bildirimleri', 'Pencere arkadayken yeni mesajlar için bildirim.', S.settings.notify, (v) => setS('notify', v)),
      el('h3', {}, 'Sesler'), list);
  },

  async general(page, cleanup) {
    const cfg = LAN ? await LAN.getConfig() : {};
    const upd = el('div', { class: 'upd-row' });
    const drawUpd = (st) => {
      upd.innerHTML = '';
      const busy = st.state === 'checking' || st.state === 'downloading';
      upd.append(el('div', {}, el('div', {}, `Yüklü sürüm: v${st.current || S.version || '?'}`), el('div', { class: 'd muted small' }, updateText(st))));
      if (st.state === 'downloading') upd.append(el('div', { class: 'upd-bar' }, el('i', { style: { width: `${st.percent || 0}%` } })));
      if (st.state === 'ready') upd.append(el('button', { class: 'btn green', onclick: installUpdate }, 'Yeniden başlat ve güncelle'));
      else upd.append(el('button', { class: 'btn subtle', disabled: busy || st.enabled === false, onclick: async () => { drawUpd({ ...S.update, state: 'checking' }); drawUpd(await LAN.updateCheck()); } }, 'Güncellemeleri kontrol et'));
    };
    if (LAN) {
      drawUpd({ ...S.update, ...(await LAN.updateState()) });
      updateListeners.add(drawUpd);
      cleanup.push(() => updateListeners.delete(drawUpd));
    }
    page.append(el('h2', {}, 'Genel'),
      el('h3', {}, 'Güncellemeler'), upd,
      el('div', { class: 'muted small' }, 'Yeni sürümler açılışta ve 3 saatte bir kontrol edilir, arka planda indirilir. Hazır olunca sağ üstte "Güncelle" düğmesi çıkar; basmazsan LanChat\'ten tamamen çıkınca kurulur.'),
      el('hr'), el('h3', {}, 'Uygulama'),
      toggleRow('Kapatınca simge durumuna küçült', 'X\'e basınca uygulama kapanmaz, sağ alttaki tepside çalışmaya devam eder (sesli sohbet kopmaz).', cfg.closeToTray !== false, (v) => LAN && LAN.setConfig({ closeToTray: v })),
      toggleRow('Windows ile başlat', 'Bilgisayar açılınca LanChat arka planda başlar.', !!cfg.autostart, (v) => LAN && LAN.setConfig({ autostart: v })),
      toggleRow('Otomatik "Boşta" durumu', '10 dakika klavye/fare kullanılmazsa durumun Boşta olur.', S.settings.autoIdle !== false, (v) => setS('autoIdle', v)));
  },

  async conn(page) {
    const info = LAN ? await LAN.info() : { addrs: [], hosting: 0 };
    const cfg = LAN ? await LAN.getConfig() : { manualServer: '' };
    const input = el('input', { value: cfg.manualServer || '', placeholder: 'boş = otomatik bul (örn. 192.168.1.20)' });
    page.append(el('h2', {}, 'Bağlantı'),
      el('div', { class: 'note' }, S.host
        ? `Sunucu bu bilgisayarda çalışıyor (port ${info.hosting}). Arkadaşların uygulamayı açınca otomatik bağlanır.`
        : `Ağdaki sunucuya bağlısın: ${S.ws?.url || ''}`),
      el('div', { class: 'field' }, el('label', {}, 'BU BİLGİSAYARIN IP ADRESLERİ'), el('div', {}, info.addrs.join(', ') || '—')),
      el('label', { class: 'field' }, 'SUNUCU ADRESİ (ELLE)', input),
      el('div', { class: 'muted small' }, 'Otomatik bulma çalışmazsa (farklı alt ağ, VPN, güvenlik duvarı) sunucuyu çalıştıran bilgisayarın IP adresini yaz.'),
      el('div', { style: { display: 'flex', gap: '8px' } },
        el('button', { class: 'btn primary', onclick: async () => { LAN && (await LAN.setConfig({ manualServer: input.value.trim() })); toast('Kaydedildi, yeniden bağlanılıyor…'); S.ws && S.ws.close(); } }, 'Kaydet ve bağlan')),
      el('div', { class: 'note' }, 'İlk açılışta Windows Güvenlik Duvarı izin sorarsa "Özel ağlar" için izin ver. Aksi halde arkadaşların sana bağlanamaz.'));
  },
};
async function startMicIfIdle() {
  if (!V.raw) await startMic();
  applyAudioSettings();
}
async function squareImage(file, size) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  const c = el('canvas', { width: size, height: size });
  const s = Math.min(img.width, img.height);
  c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
  URL.revokeObjectURL(img.src);
  return c.toDataURL('image/jpeg', 0.88);
}

// ---- Kısayollar / bas-konuş ----
let hookOk = false;
let capturingBind = false;
const BIND_ACTIONS = {
  mute: ['Sustur / aç', 'Mikrofonunu kapatır ya da açar.'],
  deaf: ['Sağırlaştır / aç', 'Hem mikrofonu hem gelen sesi kapatır.'],
  ptt: ['Bas-konuş', 'Basılı tuttuğun sürece mikrofon açık kalır.'],
  overlay: ['Overlay\'i göster / gizle', 'Oyun içi overlay\'i açar ya da kapatır.'],
};
// Ekranda gösterilecek tuş adlarını klavye düzenine göre düzelt (ör. Türkçe Q'da "Backquote" yerine ").
function refineLabel(combo, domKeys) {
  if (!combo.parts) return combo.label;
  return combo.parts.map((p) => {
    if (!p.name) return p.label;
    const key = domKeys.get(p.name) || domKeys.get('Key' + p.name) || domKeys.get('Digit' + p.name);
    return key && key.length === 1 && key.trim() ? key.toLocaleUpperCase('tr-TR') : p.label;
  }).join(' + ');
}
async function captureBindFor(action) {
  if (capturingBind || !hookOk) return null;
  capturingBind = true;
  const domKeys = new Map();
  // Yakalama sürerken tuşlar uygulamada başka bir şey yapmasın (Esc ayarları kapatmasın vb.).
  const onKey = (e) => { e.preventDefault(); e.stopPropagation(); if (e.type === 'keydown' && e.key) domKeys.set(e.code, e.key); };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);
  try {
    const combo = await LAN.captureBind();
    if (!combo) return null;
    combo.label = refineLabel(combo, domKeys);
    const r = await LAN.setBind(action, { keys: combo.keys, label: combo.label });
    S.binds = r.binds;
    if (r.moved) toast(`${combo.label} artık "${BIND_ACTIONS[action][0]}" için; "${BIND_ACTIONS[r.moved][0]}" kısayolu kaldırıldı.`, 4200);
    afterBindChange(action);
    return combo;
  } finally {
    // Esc'nin keyup'ı da yutulsun diye dinleyicileri bir an sonra kaldır.
    setTimeout(() => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('keyup', onKey, true); capturingBind = false; }, 150);
  }
}
async function removeBind(action) {
  const r = await LAN.setBind(action, null);
  S.binds = r.binds;
  afterBindChange(action);
}
function afterBindChange(action) {
  if (action !== 'ptt') return;
  if (S.binds.ptt && S.settings.mode !== 'ptt') {
    setS('mode', 'ptt');
    toast('Giriş modu "Bas-konuş" olarak ayarlandı.');
  } else if (!S.binds.ptt && S.settings.mode === 'ptt') {
    setS('mode', 'vad');
    toast('Bas-konuş tuşu kaldırıldı; giriş modu "Ses etkinliği" oldu.');
  }
}
// Tek bir kısayol satırı: ad, atanmış tuşlar, Değiştir ve Kaldır.
function bindRow(action, redraw) {
  const [title, desc] = BIND_ACTIONS[action];
  const b = (S.binds || {})[action];
  const kbd = el('div', { class: `kbd${b ? '' : ' empty'}` }, b ? b.label : 'Atanmadı');
  const change = el('button', { class: 'btn subtle', disabled: !hookOk }, b ? 'Değiştir' : 'Ata');
  const remove = el('button', { class: 'icon-btn', title: 'Kısayolu kaldır', disabled: !b || !hookOk, html: ic('x', 16), onclick: async () => { await removeBind(action); redraw(); } });
  change.onclick = async () => {
    if (capturingBind) return;
    kbd.textContent = 'Tuşlara bas… (Esc: iptal)';
    kbd.classList.add('wait');
    change.disabled = remove.disabled = true;
    await captureBindFor(action);
    redraw();
  };
  let extra = null;
  if (action === 'ptt' && b && S.settings.mode !== 'ptt') {
    extra = el('div', { class: 'muted small' }, 'Giriş modun "Ses etkinliği"; bu tuş şu an çalışmıyor. ',
      el('a', { href: '#', onclick: (e) => { e.preventDefault(); setS('mode', 'ptt'); redraw(); } }, 'Bas-konuşa geç'));
  } else if (action === 'ptt' && !b && S.settings.mode === 'ptt') {
    extra = el('div', { class: 'muted small warn-text' }, 'Bas-konuş modundasın ama tuş atanmamış; mikrofonun hiç açılmaz.');
  }
  return el('div', { class: 'toggle bind-row' },
    el('div', {}, el('div', {}, title), el('div', { class: 'd' }, desc), extra),
    el('div', { class: 'bind-ctl' }, kbd, change, remove));
}
function setPtt(down) {
  clearTimeout(V.pttTimer);
  if (down) {
    if (!V.ptt && V.ch && !S.muted && !S.deaf) sfx('pttOn');
    V.ptt = true;
  } else V.pttTimer = setTimeout(() => { if (V.ptt && V.ch && !S.muted && !S.deaf) sfx('pttOff'); V.ptt = false; }, S.settings.pttDelay);
}

// ============ Güncelleme ============
S.update = { state: 'idle' };
const updateListeners = new Set();
function updateText(st) {
  switch (st.state) {
    case 'checking': return 'Güncellemeler kontrol ediliyor…';
    case 'none': return 'En güncel sürümü kullanıyorsun.';
    case 'downloading': return `v${st.version} indiriliyor… %${st.percent || 0}`;
    case 'ready': return `v${st.version} indirildi, kurulmaya hazır.`;
    case 'error': return `Güncelleme kontrol edilemedi: ${st.message || 'bilinmeyen hata'}`;
    default: return st.enabled === false ? 'Geliştirme kopyasında otomatik güncelleme kapalı.' : 'Henüz kontrol edilmedi.';
  }
}
function onUpdateState(st) {
  const was = S.update.state;
  S.update = { ...S.update, ...st };
  const btn = $('#tb-update');
  btn.classList.toggle('hidden', st.state !== 'ready');
  if (st.state === 'ready') {
    btn.textContent = `v${st.version} için güncelle`;
    if (was !== 'ready') toast(`LanChat v${st.version} indirildi. Sağ üstteki "Güncelle"ye basınca kurulur.`, 6000);
  }
  updateListeners.forEach((f) => f(S.update));
}
function installUpdate() {
  const go = async () => { if (!(await LAN.updateInstall())) toast('Güncelleme henüz hazır değil.'); };
  if (!V.ch) return go();
  const m = modal('Şimdi güncellensin mi?', [el('div', { class: 'muted' }, 'LanChat birkaç saniyeliğine kapanıp yeni sürümle açılacak; ses kanalından çıkıp otomatik geri bağlanırsın.')],
    [['Vazgeç', () => m.close(), 'subtle'], ['Yeniden başlat', () => { m.close(true); go(); }, 'primary']]);
}

// ============ Tepsi mini paneli ============
let miniTimer = null;
S.miniText = null;
function pushMini() {
  if (!LAN || miniTimer) return;
  miniTimer = setTimeout(() => {
    miniTimer = null;
    try { LAN.miniState(miniSnapshot()); } catch (e) { console.warn(e); }
  }, 120);
}
function miniSnapshot() {
  const u = (id) => { const x = user(id); return { id, name: x.name, avatar: x.avatar || '', color: x.color, status: statusOf(id) }; };
  const textCh = chan(S.miniText) ? S.miniText : S.lastText;
  const msgs = (S.messages[textCh] || []).slice(-25).map((m) => ({ id: m.id, author: m.author, ts: m.ts, text: m.text, kind: m.kind, name: m.name, edited: !!m.edited }));
  return {
    connected: S.connected, serverName: S.serverName, host: S.host,
    me: S.me ? u(S.me.id) : null, muted: S.muted, deaf: S.deaf, sharing: !!V.screen,
    voiceCh: V.ch, voiceChName: V.ch ? chan(V.ch)?.name : '', ping: $('#vp-ping')?.textContent || '',
    onlineCount: S.online.size,
    users: Object.values(S.users).map((x) => u(x.id)),
    voiceChannels: S.channels.filter((c) => c.type === 'voice').map((c) => ({ id: c.id, name: c.name,
      members: Object.entries(S.voice).filter(([, v]) => v.ch === c.id).map(([id, v]) => ({ ...u(id), speaking: v.speaking, muted: v.muted, deaf: v.deaf, sharing: v.sharing })) })),
    textChannels: S.channels.filter((c) => c.type === 'text').map((c) => ({ id: c.id, name: c.name, unread: S.unread[c.id] || 0 })),
    textCh, messages: msgs,
  };
}
async function onMiniAction(a) {
  switch (a.type) {
    case 'join': return joinVoice(a.ch);
    case 'leave': return leaveVoice();
    case 'mute': return toggleMute();
    case 'deaf': return toggleDeaf();
    case 'share': return startShare({ id: a.id, audio: !!a.audio, quality: a.quality || S.settings.screenQuality });
    case 'stopShare': return stopShare();
    case 'send':
      if (a.text && a.text.trim()) send({ t: 'msg', ch: chan(a.ch) ? a.ch : S.lastText, kind: 'text', text: a.text.trim() });
      return;
    case 'miniText': S.miniText = a.ch; if (S.unread[a.ch]) { delete S.unread[a.ch]; renderChannels(); } return pushMini();
    case 'openText': return openText(a.ch);
    case 'settings': return openSettings(a.tab || 'voice');
    case 'status': S.me.status = a.status; S.autoIdled = false; return saveProfile();
  }
}
// Panel açıkken ping gibi canlı değerler için yenile; kapalıyken olaylar yeterli.
let miniOpen = false;
setInterval(() => miniOpen && pushMini(), 2000);

// ============ Giriş ============
function showLogin() {
  const draft = { id: rid(), name: '', avatar: '', color: COLORS[Math.floor(Math.random() * 8)], banner: '', about: '', status: 'online' };
  const box = $('#login');
  box.classList.remove('hidden');
  const avBox = $('#login-avatar');
  const file = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async (e) => { const f = e.target.files[0]; if (f) { draft.avatar = await squareImage(f, 128); drawAv(); } } });
  box.append(file);
  const drawAv = () => { avBox.innerHTML = ''; avBox.append(avatar(draft.id, 96, { user: { ...draft, name: draft.name || '?' } })); };
  avBox.onclick = () => file.click();
  const sw = $('#login-colors');
  const drawSw = () => { sw.innerHTML = ''; COLORS.forEach((c) => sw.append(el('div', { class: `swatch${draft.color === c ? ' on' : ''}`, style: { background: c }, onclick: () => { draft.color = c; drawSw(); drawAv(); } }))); };
  drawSw();
  drawAv();
  const input = $('#login-name');
  input.oninput = () => { draft.name = input.value; drawAv(); };
  const go = () => {
    if (!input.value.trim()) return input.focus();
    draft.name = input.value.trim();
    draft.banner = draft.color;
    S.me = draft;
    store.set('lc_profile', S.me);
    box.classList.add('hidden');
    start();
  };
  $('#login-go').onclick = go;
  input.onkeydown = (e) => { if (e.key === 'Enter') go(); };
  input.focus();
}

// ============ Başlat ============
async function start() {
  S.users[S.me.id] = S.me;
  renderMe();
  connect();
}
function init() {
  $$('[data-win]').forEach((b) => {
    b.innerHTML = ic(b.dataset.win === 'close' ? 'x' : b.dataset.win === 'max' ? 'max' : 'min', 14);
    b.onclick = () => LAN && LAN.win(b.dataset.win);
  });
  $('#btn-mute').onclick = toggleMute;
  $('#btn-deaf').onclick = toggleDeaf;
  $('#btn-settings').onclick = () => openSettings('voice');
  $('#vp-leave').onclick = () => leaveVoice();
  $('#vp-share').onclick = startShare;
  $('#connecting-settings').onclick = () => openSettings('conn');
  $('#connecting-host').onclick = async () => { await LAN.forceHost(); $('#connecting-host').classList.add('hidden'); };
  setupComposer();
  if (LAN) {
    LAN.onPtt((down) => { if (!down || S.settings.mode === 'ptt') setPtt(down); });
    LAN.onHotkey((k) => {
      if (capturingBind) return;
      if (k === 'mute') toggleMute();
      else if (k === 'deaf') toggleDeaf();
      else if (k === 'overlay-on' || k === 'overlay-off') toast(k === 'overlay-on' ? 'Overlay açıldı.' : 'Overlay kapatıldı.');
    });
    LAN.getConfig().then((c) => { S.binds = c.binds || {}; });
    LAN.info().then((i) => { S.version = i.version; });
    $('#tb-update').onclick = installUpdate;
    LAN.onUpdateState(onUpdateState);
    LAN.updateState().then(onUpdateState);
    LAN.onMiniAction(onMiniAction);
    LAN.onMiniRequest(() => { clearTimeout(miniTimer); miniTimer = null; LAN.miniState(miniSnapshot()); });
    if (LAN.onWinVisible) LAN.onWinVisible((v) => setWinHidden(!v));
    if (LAN.onMiniVisible) LAN.onMiniVisible((v) => { miniOpen = !!v; if (v) pushMini(); });
    // Uykudan dönüş: bağlantı ölmüş olabilir, 5 sn içinde nabız gelmezse yeniden bağlan.
    if (LAN.onResumed) LAN.onResumed(() => {
      if (!S.connected || !S.hbOk) return;
      const at = Date.now();
      hbTick = at;
      send({ t: 'hb' });
      setTimeout(() => { if (S.connected && S.lastMsg < at) dropConnection(); }, 5000);
    });
    LAN.onIdle((sec) => {
      if (!S.me || S.settings.autoIdle === false) return;
      if (sec >= 600 && (S.me.status || 'online') === 'online') { S.me.status = 'idle'; S.autoIdled = true; saveProfile(); }
      else if (sec < 60 && S.autoIdled) { S.autoIdled = false; S.me.status = 'online'; saveProfile(); }
    });
    LAN.hookAvailable().then((ok) => { hookOk = ok; });
  }
  window.addEventListener('focus', () => {
    if (S.view.type === 'text' && S.unread[S.view.ch]) { delete S.unread[S.view.ch]; renderChannels(); }
  });
  document.addEventListener('mousedown', () => { if (V.ctx) { V.ctx.resume(); audioIdleSoon(); } }, { once: true });
  if (S.me && S.me.id && S.me.name) start();
  else showLogin();
}
init();

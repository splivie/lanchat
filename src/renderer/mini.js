'use strict';
// Tepsi mini paneli: durumu ana pencereden alır, eylemleri ona gönderir.
const $ = (s) => document.querySelector(s);
const LAN = window.lan;
let st = null;
let lastMsgKey = '';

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
function ic(name, size = 18, sw = 2) {
  const fill = name === 'play' ? 'currentColor' : 'none';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
}
const act = (type, extra) => LAN.miniAction({ type, ...extra });
const STATUS_TR = { online: 'Çevrimiçi', idle: 'Boşta', dnd: 'Rahatsız etmeyin', offline: 'Çevrimdışı' };

const EMOJI_RE = /(?:[\u{1F1E6}-\u{1F1FF}]{2}|[#*0-9]️?⃣|\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})?(?:‍\p{Extended_Pictographic}(?:️|\p{Emoji_Modifier})?)*)/gu;
function emojify(text) {
  return esc(text).replace(EMOJI_RE, (e) => {
    let cps = [...e].map((c) => c.codePointAt(0).toString(16));
    if (!e.includes('‍')) cps = cps.filter((c) => c !== 'fe0f');
    let code = cps.join('-');
    if (!TWEMOJI.has(code)) code = cps.filter((c) => c !== 'fe0f').join('-');
    return TWEMOJI.has(code) ? `<img class="emoji" alt="${e}" src="twemoji/${code}.svg">` : e;
  });
}

function avatar(u, size, opts = {}) {
  const a = el('div', { class: `av${opts.speaking ? ' sp' : ''}`, title: u.name, style: { width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.42) + 'px' } });
  if (u.avatar) a.style.backgroundImage = `url("${u.avatar}")`;
  else { a.style.background = u.color || '#5865f2'; a.textContent = (u.name || '?').charAt(0).toUpperCase(); }
  if (opts.status) a.append(el('span', { class: 'st ' + (u.status || 'offline') }));
  if (opts.icon) a.append(el('span', { class: 'mi', html: ic(opts.icon, 10, 2.6) }));
  return a;
}

function render() {
  if (!st) return;
  $('#srv').textContent = st.serverName || 'LanChat';
  $('#sub').classList.toggle('on', st.connected);
  $('#online').textContent = st.connected ? `${st.onlineCount} çevrimiçi${st.host ? ' • sunucu sende' : ''}` : 'Bağlanıyor…';
  renderVoiceCard();
  renderChannels();
  renderChat();
  renderMe();
}

function renderVoiceCard() {
  const card = $('#voice-card');
  const ch = st.voiceChannels.find((c) => c.id === st.voiceCh);
  card.classList.toggle('hidden', !ch);
  if (!ch) return (card.innerHTML = '');
  const eff = st.muted || st.deaf;
  card.innerHTML = '';
  card.append(
    el('div', { class: 'vc-top' }, el('div', { class: 'vc-status' }, el('span', { class: 'dot' }), 'Ses bağlandı'), st.ping ? el('span', { class: 'vc-ping' }, st.ping) : null),
    el('div', { class: 'vc-name', html: `${ic('volume-2', 16)}`, style: { display: 'flex', alignItems: 'center', gap: '6px' } }),
    el('div', { class: 'vc-members' }, ch.members.map((m) => avatar(m, 32, { speaking: m.speaking, icon: m.deaf ? 'headphone-off' : m.muted ? 'mic-off' : m.sharing ? 'monitor-up' : null }))),
    el('div', { class: 'vc-btns' },
      el('button', { class: `vb${eff ? ' red' : ''}`, onclick: () => act('mute'), html: ic(eff ? 'mic-off' : 'mic', 20) + (eff ? 'Susturuldu' : 'Mikrofon') }),
      el('button', { class: `vb${st.deaf ? ' red' : ''}`, onclick: () => act('deaf'), html: ic(st.deaf ? 'headphone-off' : 'headphones', 20) + (st.deaf ? 'Sağır' : 'Kulaklık') }),
      el('button', { class: `vb${st.sharing ? ' live' : ''}`, onclick: () => (st.sharing ? act('stopShare') : openPicker()), html: ic(st.sharing ? 'screen-share-off' : 'screen-share', 20) + (st.sharing ? 'Yayını bitir' : 'Yayın aç') }),
      el('button', { class: 'vb leave', onclick: () => act('leave'), html: ic('phone-off', 20) + 'Ayrıl' })));
  card.querySelector('.vc-name').append(ch.name);
}

function renderChannels() {
  const box = $('#vchans');
  box.innerHTML = '';
  box.append(el('div', { class: 'sec' }, 'Ses kanalları'));
  for (const c of st.voiceChannels) {
    const here = c.id === st.voiceCh;
    box.append(el('div', { class: `vrow${here ? ' cur' : ''}` },
      el('div', { class: 'vn', html: ic('volume-2', 15) }, c.name),
      c.members.length ? el('div', { class: 'stack' }, c.members.slice(0, 5).map((m) => avatar(m, 22, { speaking: m.speaking }))) : null,
      c.members.length > 5 ? el('span', { class: 'cnt' }, `+${c.members.length - 5}`) : null,
      el('span', { class: 'sp' }),
      here ? el('span', { class: 'join here' }, 'Buradasın') : el('button', { class: 'join', onclick: () => act('join', { ch: c.id }) }, st.voiceCh ? 'Geç' : 'Katıl')));
  }
}

function renderChat() {
  const tabs = $('#ttabs');
  tabs.innerHTML = '';
  for (const c of st.textChannels) {
    tabs.append(el('button', { class: `tt${c.id === st.textCh ? ' on' : ''}`, onclick: () => act('miniText', { ch: c.id }), ondblclick: () => act('openText', { ch: c.id }), title: 'Çift tıkla: ana pencerede aç' },
      el('span', { html: ic('hash', 13) }), c.name, c.unread && c.id !== st.textCh ? el('span', { class: 'b' }, c.unread) : null));
  }
  const tc = st.textChannels.find((c) => c.id === st.textCh);
  $('#inp').placeholder = tc ? `#${tc.name} kanalına yaz` : 'Mesaj yaz';
  const key = st.textCh + '|' + st.messages.map((m) => m.id + (m.edited ? 'e' : '')).join(',') + '|' + st.users.map((u) => u.name + u.avatar.length).join();
  if (key === lastMsgKey) return;
  lastMsgKey = key;
  const box = $('#msgs');
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  box.innerHTML = '';
  if (!st.messages.length) box.append(el('div', { class: 'empty' }, 'Henüz mesaj yok. İlk mesajı sen yaz!'));
  const byId = Object.fromEntries(st.users.map((u) => [u.id, u]));
  let prev = null;
  for (const m of st.messages) {
    const u = byId[m.author] || { name: 'Bilinmeyen', color: '#80848e' };
    const cont = prev && prev.author === m.author && m.ts - prev.ts < 5 * 60 * 1000;
    prev = m;
    const body = m.text
      ? el('div', { class: 'mx', html: emojify(m.text) })
      : el('div', { class: 'mx att', html: ic(m.kind === 'voice' ? 'mic' : m.kind === 'image' ? 'image' : 'file-text', 14) + esc(m.kind === 'voice' ? 'Sesli mesaj' : m.kind === 'image' ? 'Resim' : m.name || 'Dosya') });
    box.append(el('div', { class: `m${cont ? ' cont' : ''}` }, avatar(u, 28),
      el('div', { class: 'mb' }, cont ? null : el('div', { class: 'mh' }, el('span', { class: 'mn', style: { color: u.color } }, u.name), el('span', { class: 'mt' }, new Date(m.ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }))), body)));
  }
  if (nearBottom || !box.dataset.init) box.scrollTop = box.scrollHeight;
  box.dataset.init = '1';
}

function renderMe() {
  const box = $('#me');
  box.innerHTML = '';
  if (!st.me) return;
  box.append(avatar(st.me, 30, { status: true }), el('div', {}, el('div', { class: 'n' }, st.me.name), el('div', { class: 's' }, STATUS_TR[st.me.status] || '')));
}

function statusMenu(e) {
  closeMenu();
  const r = e.currentTarget.getBoundingClientRect();
  const menu = el('div', { class: 'menu', style: { left: r.left + 'px', bottom: innerHeight - r.top + 6 + 'px' } },
    [['online', 'var(--green)'], ['idle', 'var(--yellow)'], ['dnd', 'var(--red)']].map(([k, c]) =>
      el('button', { onclick: () => { act('status', { status: k }); closeMenu(); } }, el('span', { class: 'sdot', style: { background: c } }), STATUS_TR[k])));
  document.body.append(menu);
  setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
}
function outside(e) { if (!e.target.closest('.menu')) closeMenu(); }
function closeMenu() {
  document.querySelectorAll('.menu').forEach((m) => m.remove());
  document.removeEventListener('mousedown', outside, true);
}

// ---- Yayın seçici ----
let sources = [];
let tab = 'screen';
let chosen = null;
async function openPicker() {
  $('#picker').classList.remove('hidden');
  $('#pk-grid').innerHTML = '<div class="empty" style="grid-column:1/-1">Yükleniyor…</div>';
  sources = await LAN.getSources();
  chosen = (sources.find((s) => s.screen) || sources[0] || {}).id;
  drawPicker();
}
function drawPicker() {
  const tabs = $('#pk-tabs');
  tabs.innerHTML = '';
  for (const [k, label] of [['screen', 'Ekranlar'], ['window', 'Uygulamalar']])
    tabs.append(el('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; drawPicker(); } }, label));
  const grid = $('#pk-grid');
  grid.innerHTML = '';
  for (const s of sources.filter((x) => (tab === 'screen') === x.screen)) {
    grid.append(el('div', { class: `src${chosen === s.id ? ' on' : ''}`, onclick: () => { chosen = s.id; drawPicker(); }, ondblclick: () => { chosen = s.id; startStream(); } },
      el('img', { class: 'th', src: s.thumb }), el('div', { class: 'sn' }, s.icon ? el('img', { src: s.icon }) : null, s.name)));
  }
}
function startStream() {
  if (!chosen) return;
  act('share', { id: chosen, audio: $('#pk-audio').checked, quality: $('#pk-q').value });
  $('#picker').classList.add('hidden');
}

// ---- Olaylar ----
$('#b-settings').innerHTML = ic('settings', 18);
$('#b-open').innerHTML = ic('maximize-2', 17);
$('#b-send').innerHTML = ic('send', 17);
$('#b-quit').innerHTML = ic('power', 17);
$('#pk-x').innerHTML = ic('x', 18);
$('#b-settings').onclick = () => act('settings');
$('#b-open').onclick = () => act('open');
$('#b-quit').onclick = () => act('quit');
$('#me').onclick = statusMenu;
$('#pk-x').onclick = () => $('#picker').classList.add('hidden');
$('#pk-go').onclick = startStream;
$('#form').onsubmit = (e) => {
  e.preventDefault();
  const v = $('#inp').value.trim();
  if (!v || !st) return;
  act('send', { ch: st.textCh, text: v });
  $('#inp').value = '';
};
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (!$('#picker').classList.contains('hidden')) $('#picker').classList.add('hidden');
  else act('hide');
});
LAN.getConfig && LAN.onMiniState((s) => { st = s; render(); });

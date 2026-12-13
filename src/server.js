// Tek sunucu: kanallar, mesajlar, varlık (presence), ses durumu ve WebRTC sinyal iletimi.
const { WebSocketServer } = require('ws');
const fs = require('fs');
const http = require('http');
const path = require('path');
const crypto = require('crypto');

const MAX_PER_CHANNEL = 400;
const WELCOME_HISTORY = 60;
const uid = () => crypto.randomBytes(8).toString('hex');
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

function defaultState() {
  return {
    name: 'LAN Sunucusu',
    channels: [
      { id: 'text-genel', name: 'genel', type: 'text' },
      { id: 'text-oyun', name: 'oyun', type: 'text' },
      { id: 'voice-genel', name: 'Genel', type: 'voice' },
      { id: 'voice-oyun', name: 'Oyun', type: 'voice' },
    ],
    messages: {},
    users: {},
  };
}

function loadState(file) {
  // Asıl dosya bozuksa yarıda kalmış son yazmayı (.tmp) dene.
  for (const f of [file, `${file}.tmp`]) {
    try {
      const s = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (s && Array.isArray(s.channels)) return { ...defaultState(), ...s };
    } catch {}
  }
  return defaultState();
}

function cleanUser(u) {
  return {
    id: str(u.id, 64),
    name: str(u.name, 32).trim() || 'İsimsiz',
    avatar: str(u.avatar, 200000),
    color: str(u.color, 16) || '#5865f2',
    banner: str(u.banner, 16) || '#5865f2',
    about: str(u.about, 190),
    status: ['online', 'idle', 'dnd'].includes(u.status) ? u.status : 'online',
  };
}

function startServer({ port = 47801, dataFile } = {}) {
  const state = dataFile ? loadState(dataFile) : defaultState();
  state.files ||= {}; // id -> { mime, name }
  const filesDir = dataFile ? path.join(path.dirname(dataFile), 'files') : null;
  if (filesDir) fs.mkdirSync(filesDir, { recursive: true });
  const memFiles = new Map();
  const storeFile = (dataUrl, name) => {
    const m = /^data:([^;,]*)(;base64)?,/.exec(dataUrl);
    if (!m) return null;
    const buf = Buffer.from(dataUrl.slice(m[0].length), m[2] ? 'base64' : 'utf8');
    const id = uid();
    state.files[id] = { mime: m[1] || 'application/octet-stream', name: name || id };
    if (filesDir) fs.writeFileSync(path.join(filesDir, id), buf);
    else memFiles.set(id, buf);
    return { id, size: buf.length, mime: state.files[id].mime };
  };
  const dropFile = (id) => {
    if (!id || !state.files[id]) return;
    delete state.files[id];
    memFiles.delete(id);
    if (filesDir) fs.rm(path.join(filesDir, id), () => {});
  };
  const sockets = new Map(); // ws -> { userId }
  const voice = {}; // userId -> { ch, muted, deaf, speaking, sharing, ws }
  let saveTimer = null;

  // Önce geçici dosyaya yaz, sonra yerine taşı: yazma yarıda kalırsa (elektrik, zorla kapatma)
  // eski geçmiş bozulmaz. Eskiden yarım dosya okunamayınca tüm mesaj geçmişi sıfırlanıyordu.
  const writeState = (sync) => {
    const tmp = `${dataFile}.tmp`;
    const data = JSON.stringify(state);
    if (sync) {
      fs.writeFileSync(tmp, data);
      return fs.renameSync(tmp, dataFile);
    }
    fs.writeFile(tmp, data, (err) => {
      if (!err) fs.rename(tmp, dataFile, () => {});
    });
  };
  const save = () => {
    if (!dataFile) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => writeState(false), 1500);
  };

  const online = () => [...new Set([...sockets.values()].map((s) => s.userId).filter(Boolean))];
  const voiceView = () => {
    const out = {};
    for (const [id, v] of Object.entries(voice)) {
      out[id] = { ch: v.ch, muted: v.muted, deaf: v.deaf, speaking: v.speaking, sharing: v.sharing };
    }
    return out;
  };
  const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
  const broadcast = (msg, except) => {
    const data = JSON.stringify(msg);
    for (const [ws, s] of sockets) if (ws !== except && s.userId && ws.readyState === 1) ws.send(data);
  };
  const presence = () => broadcast({ t: 'presence', users: state.users, online: online() });
  const voiceUpdate = () => broadcast({ t: 'voice', voice: voiceView() });

  function leaveVoice(userId, ws) {
    const v = voice[userId];
    if (v && (!ws || v.ws === ws)) {
      delete voice[userId];
      voiceUpdate();
    }
  }

  const handlers = {
    hello(ws, s, m) {
      if (!m.user || !m.user.id) return;
      const u = cleanUser(m.user);
      s.userId = u.id;
      state.users[u.id] = u;
      const messages = {};
      for (const ch of state.channels) {
        if (ch.type === 'text') messages[ch.id] = (state.messages[ch.id] || []).slice(-WELCOME_HISTORY);
      }
      send(ws, {
        t: 'welcome',
        name: state.name,
        channels: state.channels,
        messages,
        users: state.users,
        online: online(),
        voice: voiceView(),
      });
      presence();
      save();
    },
    profile(ws, s, m) {
      if (!m.user) return;
      state.users[s.userId] = cleanUser({ ...m.user, id: s.userId });
      presence();
      save();
    },
    msg(ws, s, m) {
      const ch = state.channels.find((c) => c.id === m.ch && c.type === 'text');
      if (!ch) return;
      const kind = ['text', 'voice', 'image', 'file'].includes(m.kind) ? m.kind : 'text';
      const reply = m.reply && (state.messages[ch.id] || []).find((x) => x.id === m.reply) ? m.reply : '';
      const msg = {
        id: uid(),
        ch: ch.id,
        author: s.userId,
        ts: Date.now(),
        kind,
        text: str(m.text, 4000),
        data: '',
        file: '',
        mime: '',
        name: str(m.name, 200),
        size: 0,
        reply,
        dur: Number(m.dur) || 0,
        reactions: {},
      };
      if (kind === 'text' && !msg.text.trim()) return;
      if (kind !== 'text') {
        const f = storeFile(str(m.data, 34_000_000), msg.name);
        if (!f) return;
        Object.assign(msg, { file: f.id, mime: f.mime, size: f.size });
      }
      const list = (state.messages[ch.id] ||= []);
      list.push(msg);
      if (list.length > MAX_PER_CHANNEL) list.splice(0, list.length - MAX_PER_CHANNEL).forEach((x) => dropFile(x.file));
      broadcast({ t: 'msg', msg });
      save();
    },
    react(ws, s, m) {
      const list = state.messages[m.ch] || [];
      const msg = list.find((x) => x.id === m.id);
      const emoji = str(m.emoji, 16);
      if (!msg || !emoji) return;
      const users = (msg.reactions[emoji] ||= []);
      const i = users.indexOf(s.userId);
      if (i >= 0) users.splice(i, 1);
      else users.push(s.userId);
      if (!users.length) delete msg.reactions[emoji];
      broadcast({ t: 'react', ch: msg.ch, id: msg.id, reactions: msg.reactions });
      save();
    },
    edit(ws, s, m) {
      const msg = (state.messages[m.ch] || []).find((x) => x.id === m.id && x.author === s.userId);
      const text = str(m.text, 4000);
      if (!msg || (!text.trim() && msg.kind === 'text')) return;
      msg.text = text;
      msg.edited = Date.now();
      broadcast({ t: 'edit', ch: msg.ch, id: msg.id, text: msg.text, edited: msg.edited });
      save();
    },
    del(ws, s, m) {
      const list = state.messages[m.ch] || [];
      const i = list.findIndex((x) => x.id === m.id && x.author === s.userId);
      if (i < 0) return;
      dropFile(list[i].file);
      list.splice(i, 1);
      broadcast({ t: 'del', ch: m.ch, id: m.id });
      save();
    },
    history(ws, s, m) {
      const list = state.messages[m.ch] || [];
      let end = list.findIndex((x) => x.id === m.before);
      if (end < 0) end = list.length;
      send(ws, { t: 'history', ch: m.ch, messages: list.slice(Math.max(0, end - 50), end), more: end > 50 });
    },
    // Nabız: istemci sunucunun hâlâ yaşadığını anlasın (sunucu bilgisayarı aniden kapanırsa takılı kalmasın).
    // Eski istemciler bunu göndermez; eski sunucular bilmediği türü yok sayar.
    hb(ws) {
      ws.isAlive = true;
      send(ws, { t: 'hb' });
    },
    typing(ws, s, m) {
      broadcast({ t: 'typing', ch: str(m.ch, 64), user: s.userId }, ws);
    },
    channel_create(ws, s, m) {
      const name = str(m.name, 32).trim();
      const type = m.type === 'voice' ? 'voice' : 'text';
      if (!name) return;
      const clean = type === 'text' ? name.toLowerCase().replace(/\s+/g, '-') : name;
      state.channels.push({ id: `${type}-${uid()}`, name: clean, type });
      broadcast({ t: 'channels', channels: state.channels });
      save();
    },
    channel_rename(ws, s, m) {
      const ch = state.channels.find((c) => c.id === m.id);
      const name = str(m.name, 32).trim();
      if (!ch || !name) return;
      ch.name = ch.type === 'text' ? name.toLowerCase().replace(/\s+/g, '-') : name;
      broadcast({ t: 'channels', channels: state.channels });
      save();
    },
    channel_delete(ws, s, m) {
      if (m.id === 'text-genel' || m.id === 'voice-genel') return;
      const i = state.channels.findIndex((c) => c.id === m.id);
      if (i < 0) return;
      state.channels.splice(i, 1);
      (state.messages[m.id] || []).forEach((x) => dropFile(x.file));
      delete state.messages[m.id];
      for (const [id, v] of Object.entries(voice)) if (v.ch === m.id) delete voice[id];
      broadcast({ t: 'channels', channels: state.channels });
      voiceUpdate();
      save();
    },
    voice_join(ws, s, m) {
      const ch = state.channels.find((c) => c.id === m.ch && c.type === 'voice');
      if (!ch) return;
      const prev = voice[s.userId];
      if (prev && prev.ws !== ws) send(prev.ws, { t: 'voice_kicked' });
      voice[s.userId] = { ch: ch.id, muted: !!m.muted, deaf: !!m.deaf, speaking: false, sharing: false, ws };
      voiceUpdate();
    },
    voice_leave(ws, s) {
      leaveVoice(s.userId, ws);
    },
    voice_state(ws, s, m) {
      const v = voice[s.userId];
      if (!v || v.ws !== ws) return;
      for (const k of ['muted', 'deaf', 'speaking', 'sharing']) if (k in m) v[k] = !!m[k];
      voiceUpdate();
    },
    signal(ws, s, m) {
      const target = voice[m.to];
      if (target) send(target.ws, { t: 'signal', from: s.userId, data: m.data });
    },
  };

  return new Promise((resolve, reject) => {
    // Ekler (resim, ses, dosya) HTTP üzerinden sunulur: /f/<id>
    const server = http.createServer((req, res) => {
      const m = /^\/f\/([a-f0-9]+)(\?dl=1)?$/.exec(req.url || '');
      const meta = m && state.files[m[1]];
      if (!meta) {
        res.writeHead(404);
        return res.end();
      }
      const headers = { 'Content-Type': meta.mime, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'max-age=31536000, immutable' };
      if (m[2]) headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(meta.name)}`;
      const buf = memFiles.get(m[1]);
      if (buf) {
        res.writeHead(200, { ...headers, 'Content-Length': buf.length });
        return res.end(buf);
      }
      const file = path.join(filesDir || '', m[1]);
      fs.stat(file, (err, st) => {
        if (err) {
          res.writeHead(404);
          return res.end();
        }
        res.writeHead(200, { ...headers, 'Content-Length': st.size });
        fs.createReadStream(file).pipe(res);
      });
    });
    const wss = new WebSocketServer({ server, maxPayload: 40 * 1024 * 1024 });
    server.on('error', reject);
    server.listen(port, () => {
      server.off('error', reject);
      resolve({
        port,
        close() {
          for (const ws of sockets.keys()) ws.terminate();
          wss.close();
          server.close();
          clearTimeout(saveTimer);
          if (dataFile) {
            try {
              writeState(true);
            } catch (e) {
              console.warn('sunucu durumu kaydedilemedi', e.message);
            }
          }
        },
      });
    });
    wss.on('connection', (ws) => {
      const s = { userId: null };
      sockets.set(ws, s);
      ws.isAlive = true;
      ws.on('pong', () => (ws.isAlive = true));
      ws.on('message', (raw) => {
        let m;
        try {
          m = JSON.parse(raw);
        } catch {
          return;
        }
        if (!m || typeof m.t !== 'string') return;
        if (m.t !== 'hello' && !s.userId) return;
        const h = Object.prototype.hasOwnProperty.call(handlers, m.t) && handlers[m.t];
        // Bozuk/beklenmedik bir mesaj ana süreci çökertip herkesi düşürmesin.
        if (h) {
          try {
            h(ws, s, m);
          } catch (e) {
            console.warn('mesaj işlenemedi', m.t, e.message);
          }
        }
      });
      ws.on('close', () => {
        sockets.delete(ws);
        if (s.userId) {
          leaveVoice(s.userId, ws);
          presence();
        }
      });
    });
    const ping = setInterval(() => {
      for (const ws of sockets.keys()) {
        if (!ws.isAlive) ws.terminate();
        else {
          ws.isAlive = false;
          ws.ping();
        }
      }
    }, 10000);
    wss.on('close', () => clearInterval(ping));
  });
}

module.exports = { startServer };

// Tek başına çalıştırma (test için): node src/server.js [port]
if (require.main === module) {
  startServer({ port: Number(process.argv[2]) || 47801 }).then((s) => console.log('sunucu', s.port));
}

// UDP yayını ile yerel ağda sunucu bulma / duyurma.
const dgram = require('dgram');
const os = require('os');

const DPORT = 47802;
const APP = 'lanchat1';

function broadcastAddrs() {
  const out = new Set(['255.255.255.255']);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) {
      if (i.family !== 'IPv4' || i.internal || !i.netmask) continue;
      const a = i.address.split('.').map(Number);
      const m = i.netmask.split('.').map(Number);
      out.add(a.map((x, k) => (x | (~m[k] & 255)) >>> 0).join('.'));
    }
  }
  return [...out];
}

class Discovery {
  constructor() {
    this.sock = null;
    this.hosting = null; // { port, started, hostId }
    this.seen = new Map(); // key -> host
    this.onConflict = null;
    this.timer = null;
  }

  open() {
    if (this.sock) return Promise.resolve();
    return new Promise((resolve) => {
      const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      sock.on('error', () => {});
      sock.on('message', (buf, rinfo) => this._onMessage(buf, rinfo));
      sock.bind(DPORT, () => {
        try {
          sock.setBroadcast(true);
        } catch {}
        resolve();
      });
      this.sock = sock;
    });
  }

  _send(obj) {
    const buf = Buffer.from(JSON.stringify({ app: APP, ...obj }));
    for (const addr of broadcastAddrs()) this.sock.send(buf, DPORT, addr, () => {});
  }

  _announce() {
    if (this.hosting) this._send({ type: 'announce', ...this.hosting });
  }

  _onMessage(buf, rinfo) {
    let m;
    try {
      m = JSON.parse(buf.toString());
    } catch {
      return;
    }
    if (m.app !== APP) return;
    if (m.type === 'query') return this._announce();
    if (m.type !== 'announce') return;
    if (this.hosting && m.hostId === this.hosting.hostId) return;
    const host = { address: rinfo.address, addrs: Array.isArray(m.addrs) ? m.addrs : [], port: m.port, started: m.started, hostId: m.hostId, name: m.name, at: Date.now() };
    this.seen.set(m.hostId, host);
    // İki sunucu aynı anda açıldıysa daha yeni olan çekilir.
    if (this.hosting && older(host, this.hosting) && this.onConflict) this.onConflict(host);
  }

  async find(waitMs) {
    await this.open();
    this.seen.clear();
    this._send({ type: 'query' });
    const t = setInterval(() => this._send({ type: 'query' }), 400);
    await new Promise((r) => setTimeout(r, waitMs));
    clearInterval(t);
    return [...this.seen.values()].sort((a, b) => (older(a, b) ? -1 : 1));
  }

  async host(info) {
    await this.open();
    this.hosting = info;
    this._announce();
    clearInterval(this.timer);
    this.timer = setInterval(() => this._announce(), 1500);
  }

  stopHosting() {
    this.hosting = null;
    clearInterval(this.timer);
  }
}

function older(a, b) {
  return a.started < b.started || (a.started === b.started && a.hostId < b.hostId);
}

module.exports = { Discovery };

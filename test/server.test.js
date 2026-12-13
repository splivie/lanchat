const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const WebSocket = require('ws');
const { startServer } = require('../src/server');

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lanchat-test-'));
function client(port, user) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const inbox = [];
    const waiters = [];
    ws.on('message', (d) => {
      const m = JSON.parse(d);
      inbox.push(m);
      for (const w of [...waiters]) if (w.pred(m)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(m); }
    });
    ws.on('error', reject);
    ws.on('open', () => {
      ws.send(JSON.stringify({ t: 'hello', user }));
      resolve({
        ws,
        send: (m) => ws.send(JSON.stringify(m)),
        wait: (pred, ms = 2000) => {
          const hit = inbox.find(pred);
          if (hit) return Promise.resolve(hit);
          return new Promise((res, rej) => {
            const w = { pred, resolve: res };
            waiters.push(w);
            setTimeout(() => rej(new Error('timeout')), ms);
          });
        },
      });
    });
  });
}

test('1.2.0 protocol still works: hello, message broadcast, voice state', async () => {
  const dir = tmpDir();
  const srv = await startServer({ port: 47950, dataFile: path.join(dir, 'server-state.json') });
  const a = await client(47950, { id: 'a1', name: 'Ali' });
  const b = await client(47950, { id: 'b1', name: 'Veli' });
  await a.wait((m) => m.t === 'welcome');
  await b.wait((m) => m.t === 'welcome');
  a.send({ t: 'msg', ch: 'text-genel', kind: 'text', text: 'selam' });
  const got = await b.wait((m) => m.t === 'msg');
  assert.strictEqual(got.msg.text, 'selam');
  assert.strictEqual(got.msg.author, 'a1');
  b.send({ t: 'voice_join', ch: 'voice-genel', muted: false, deaf: false });
  const v = await a.wait((m) => m.t === 'voice' && m.voice.b1);
  assert.strictEqual(v.voice.b1.ch, 'voice-genel');
  a.ws.close();
  b.ws.close();
  srv.close();
});

test('malformed messages do not crash the server', async () => {
  const srv = await startServer({ port: 47951 });
  const a = await client(47951, { id: 'a1', name: 'Ali' });
  await a.wait((m) => m.t === 'welcome');
  a.send({ t: 'react', ch: 'text-genel', id: null, emoji: {} });
  a.send({ t: 'profile', user: 'not-an-object' });
  a.send({ t: 'constructor' });
  a.send({ t: 'toString' });
  a.send({ t: 'msg', ch: 'text-genel', kind: 'image', data: 12345 });
  a.send({ t: 'msg', ch: 'text-genel', kind: 'text', text: 'hala ayakta' });
  const got = await a.wait((m) => m.t === 'msg');
  assert.strictEqual(got.msg.text, 'hala ayakta');
  a.ws.close();
  srv.close();
});

test('history is saved atomically and survives a restart', async () => {
  const dir = tmpDir();
  const file = path.join(dir, 'server-state.json');
  let srv = await startServer({ port: 47952, dataFile: file });
  const a = await client(47952, { id: 'a1', name: 'Ali' });
  await a.wait((m) => m.t === 'welcome');
  a.send({ t: 'msg', ch: 'text-genel', kind: 'text', text: 'kalici' });
  await a.wait((m) => m.t === 'msg');
  a.ws.close();
  srv.close();
  assert.ok(!fs.existsSync(`${file}.tmp`), 'temp file must be renamed away');
  srv = await startServer({ port: 47953, dataFile: file });
  const b = await client(47953, { id: 'b1', name: 'Veli' });
  const w = await b.wait((m) => m.t === 'welcome');
  assert.strictEqual(w.messages['text-genel'].at(-1).text, 'kalici');
  b.ws.close();
  srv.close();
});

test('a corrupted state file falls back to the last temp write', async () => {
  const dir = tmpDir();
  const file = path.join(dir, 'server-state.json');
  fs.writeFileSync(file, '{"channels": [ {"id": "text-ge'); // yarım yazılmış
  fs.writeFileSync(`${file}.tmp`, JSON.stringify({ name: 'Yedek', channels: [{ id: 'text-genel', name: 'genel', type: 'text' }], messages: {}, users: {} }));
  const srv = await startServer({ port: 47954, dataFile: file });
  const a = await client(47954, { id: 'a1', name: 'Ali' });
  const w = await a.wait((m) => m.t === 'welcome');
  assert.strictEqual(w.name, 'Yedek');
  a.ws.close();
  srv.close();
});

test('heartbeat: server answers hb only to the sender, ignores it before hello', async () => {
  const srv = await startServer({ port: 47955 });
  const a = await client(47955, { id: 'a1', name: 'Ali' });
  const b = await client(47955, { id: 'b1', name: 'Veli' });
  await a.wait((m) => m.t === 'welcome');
  await b.wait((m) => m.t === 'welcome');
  a.send({ t: 'hb' });
  await a.wait((m) => m.t === 'hb');
  await assert.rejects(b.wait((m) => m.t === 'hb', 300), /timeout/);
  // hello göndermemiş bağlantıya nabız cevabı yok
  const raw = new WebSocket('ws://127.0.0.1:47955');
  await new Promise((r) => raw.on('open', r));
  let got = false;
  raw.on('message', (d) => { if (JSON.parse(d).t === 'hb') got = true; });
  raw.send(JSON.stringify({ t: 'hb' }));
  await new Promise((r) => setTimeout(r, 300));
  assert.strictEqual(got, false);
  raw.close();
  a.ws.close();
  b.ws.close();
  srv.close();
});

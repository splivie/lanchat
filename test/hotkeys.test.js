const test = require('node:test');
const assert = require('node:assert');
const { Hotkeys } = require('../src/hotkeys');

const names = { 1: 'Escape', 29: 'Ctrl', 42: 'Shift', 50: 'M', 32: 'D', 41: 'Backquote', 57: 'Space', 17: 'W' };
const mk = (binds) => {
  const events = [];
  const h = new Hotkeys({ keyNames: names, onAction: (a, down) => events.push(`${a}:${down ? 'down' : 'up'}`) });
  h.setBinds(binds);
  return { h, events };
};
const press = (h, ...ids) => ids.forEach((id) => h.input(id[0], Number(id.slice(1)), true));
const release = (h, ...ids) => ids.forEach((id) => h.input(id[0], Number(id.slice(1)), false));

test('combo fires only when all keys are held', () => {
  const { h, events } = mk({ mute: { keys: ['k29', 'k42', 'k50'] } });
  press(h, 'k50');
  release(h, 'k50');
  assert.deepStrictEqual(events, []);
  press(h, 'k29', 'k42', 'k50');
  assert.deepStrictEqual(events, ['mute:down']);
});

test('key repeat does not re-trigger a toggle', () => {
  const { h, events } = mk({ mute: { keys: ['k29', 'k50'] } });
  press(h, 'k29', 'k50', 'k50', 'k50');
  assert.deepStrictEqual(events, ['mute:down']);
});

test('more specific combo wins over its subset', () => {
  const { h, events } = mk({ mute: { keys: ['k50'] }, deaf: { keys: ['k29', 'k50'] } });
  press(h, 'k29', 'k50');
  assert.deepStrictEqual(events, ['deaf:down']);
  release(h, 'k50', 'k29');
  press(h, 'k50');
  assert.deepStrictEqual(events, ['deaf:down', 'mute:down']);
});

test('right Ctrl counts as Ctrl', () => {
  const { h, events } = mk({ mute: { keys: ['k29', 'k50'] } });
  press(h, 'k3613', 'k50');
  assert.deepStrictEqual(events, ['mute:down']);
});

test('push-to-talk holds while pressed and releases on any of its keys', () => {
  const { h, events } = mk({ ptt: { keys: ['k29', 'k41'] } });
  press(h, 'k17'); // W basılıyken de çalışmalı (oyunda yürürken)
  press(h, 'k29', 'k41', 'k41');
  release(h, 'k29');
  assert.deepStrictEqual(events, ['ptt:down', 'ptt:up']);
});

test('mouse side button works as push-to-talk', () => {
  const { h, events } = mk({ ptt: { keys: ['m4'] } });
  press(h, 'm4');
  release(h, 'm4');
  assert.deepStrictEqual(events, ['ptt:down', 'ptt:up']);
});

test('removing a bind disables it and releases a held ptt', () => {
  const { h, events } = mk({ ptt: { keys: ['k41'] }, mute: { keys: ['k50'] } });
  press(h, 'k41');
  h.setBinds({ ptt: null, mute: null });
  press(h, 'k50');
  assert.deepStrictEqual(events, ['ptt:down', 'ptt:up']);
});

test('capture records the full combination on first release', async () => {
  const { h, events } = mk({ mute: { keys: ['k29', 'k42', 'k50'] } });
  const p = h.startCapture();
  press(h, 'k29', 'k42', 'k50');
  release(h, 'k50');
  const combo = await p;
  assert.deepStrictEqual(combo.keys, ['k29', 'k42', 'k50']);
  assert.strictEqual(combo.label, 'Ctrl + Shift + M');
  assert.deepStrictEqual(events, [], 'actions must not fire while capturing');
});

test('capture orders modifiers first and supports modifier-only binds', async () => {
  const { h } = mk({});
  let p = h.startCapture();
  press(h, 'k50', 'k42');
  release(h, 'k42');
  assert.deepStrictEqual((await p).keys, ['k42', 'k50']);
  p = h.startCapture();
  press(h, 'k29');
  release(h, 'k29');
  assert.strictEqual((await p).label, 'Ctrl');
});

test('Escape alone or left click cancels capture', async () => {
  const { h } = mk({});
  let p = h.startCapture();
  press(h, 'k1');
  assert.strictEqual(await p, null);
  p = h.startCapture();
  press(h, 'm1');
  assert.strictEqual(await p, null);
});

test('Escape can be part of a combination', async () => {
  const { h } = mk({});
  const p = h.startCapture();
  press(h, 'k29', 'k1');
  release(h, 'k1');
  assert.deepStrictEqual((await p).keys, ['k29', 'k1']);
});

test('invalid stored binds are ignored instead of crashing', () => {
  const { h, events } = mk({ mute: { keys: 'oops' }, deaf: { keys: [] }, ptt: { keys: ['k41'] } });
  press(h, 'k41');
  assert.deepStrictEqual(events, ['ptt:down']);
});

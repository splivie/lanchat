// Global kısayollar: uiohook ile klavye + fare dinlenir, tuş kombinasyonları desteklenir.
// Tuş kimliği: klavye için "k<keycode>", fare için "m<button>" (1 sol, 2 sağ, 3 orta, 4/5 yan tuşlar).
// Bu modül Electron'a bağlı değildir; test için hook olmadan da kullanılabilir.

const CTRL = 'k29';
const SHIFT = 'k42';
const ALT = 'k56';
const META = 'k3675';
const MODS = [CTRL, SHIFT, ALT, META];
// Sağ taraftaki değiştirici tuşlar sol taraftakiyle aynı sayılır.
const NORMALIZE = { k3613: CTRL, k54: SHIFT, k3640: ALT, k3676: META };
const ESC = 'k1';
const MOUSE_LEFT = 'm1';
const HOLD_ACTIONS = new Set(['ptt']);

const MOD_LABEL = { [CTRL]: 'Ctrl', [SHIFT]: 'Shift', [ALT]: 'Alt', [META]: 'Win' };
const MOUSE_LABEL = { m1: 'Fare Sol', m2: 'Fare Sağ', m3: 'Fare Orta', m4: 'Fare 4', m5: 'Fare 5' };
const KEY_LABEL = {
  // Türkçe Q klavyede bu fiziksel tuşlar: Backquote = ", Minus = *, Equal = -, BracketLeft = Ğ, BracketRight = Ü,
  // Semicolon = Ş, Quote = İ, Backslash = ,, Comma = Ö, Period = Ç, Slash = .
  Backquote: '"', Minus: '*', Equal: '-', BracketLeft: 'Ğ', BracketRight: 'Ü', Semicolon: 'Ş', Quote: 'İ',
  Backslash: ',', Comma: 'Ö', Period: 'Ç', Slash: '.',
  Space: 'Boşluk', Enter: 'Enter', Escape: 'Esc', Backspace: 'Geri', Tab: 'Tab', CapsLock: 'Caps Lock',
  ArrowUp: 'Yukarı', ArrowDown: 'Aşağı', ArrowLeft: 'Sol', ArrowRight: 'Sağ',
  Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'Page Up', PageDown: 'Page Down',
  NumpadMultiply: 'Num *', NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadDecimal: 'Num .', NumpadDivide: 'Num /', NumpadEnter: 'Num Enter',
  PrintScreen: 'Print Screen', ScrollLock: 'Scroll Lock', NumLock: 'Num Lock',
};

const normId = (id) => NORMALIZE[id] || id;
const sortKeys = (keys) => {
  const mods = MODS.filter((m) => keys.includes(m));
  return [...mods, ...keys.filter((k) => !MODS.includes(k))];
};
const sameCombo = (a, b) => !!a && !!b && a.length === b.length && a.every((k) => b.includes(k));
const isStrictSubset = (a, b) => a.length < b.length && a.every((k) => b.includes(k));

// keyNames: keycode -> uiohook adı (ör. 50 -> "M")
function keyLabel(id, keyNames) {
  if (MOD_LABEL[id]) return MOD_LABEL[id];
  if (id[0] === 'm') return MOUSE_LABEL[id] || `Fare ${id.slice(1)}`;
  const name = keyNames && keyNames[Number(id.slice(1))];
  if (!name) return `Tuş ${id.slice(1)}`;
  if (KEY_LABEL[name]) return KEY_LABEL[name];
  const num = /^Numpad(\d)$/.exec(name);
  if (num) return `Num ${num[1]}`;
  return name;
}
const comboLabel = (keys, keyNames) => keys.map((k) => keyLabel(k, keyNames)).join(' + ');

function validBind(b) {
  return !!b && Array.isArray(b.keys) && b.keys.length > 0 && b.keys.length <= 5 && b.keys.every((k) => typeof k === 'string' && /^[km]\d+$/.test(k));
}

class Hotkeys {
  constructor({ keyNames = {}, onAction = () => {} } = {}) {
    this.keyNames = keyNames;
    this.onAction = onAction;
    this.binds = {}; // action -> { keys, label } | null
    this.held = new Set();
    this.active = new Set(); // basılı tutulan (hold) eylemler
    this.capture = null; // { resolve, pressed: [], peak: [], timer }
  }

  setBinds(binds) {
    this.binds = {};
    for (const [action, b] of Object.entries(binds || {})) this.binds[action] = validBind(b) ? { keys: sortKeys(b.keys.map(normId)), label: b.label || '' } : null;
    // Atanmış tuşu değişen basılı eylemleri bırak.
    for (const action of [...this.active]) {
      if (!this.binds[action]) {
        this.active.delete(action);
        this.onAction(action, false);
      }
    }
  }

  hasBinds() {
    return Object.values(this.binds).some(Boolean);
  }

  label(keys) {
    return comboLabel(sortKeys(keys), this.keyNames);
  }

  // Bir sonraki kombinasyonu yakalar. Esc (tek başına) veya sol tık iptal eder.
  startCapture(timeoutMs = 15000) {
    this.cancelCapture();
    this.releaseAll();
    return new Promise((resolve) => {
      const cap = { resolve, pressed: [], peak: [] };
      cap.timer = setTimeout(() => this._finishCapture(null), timeoutMs);
      this.capture = cap;
    });
  }

  cancelCapture() {
    if (this.capture) this._finishCapture(null);
  }

  _finishCapture(keys) {
    const cap = this.capture;
    if (!cap) return;
    clearTimeout(cap.timer);
    this.capture = null;
    if (!keys || !keys.length) return cap.resolve(null);
    const sorted = sortKeys(keys);
    cap.resolve({ keys: sorted, label: comboLabel(sorted, this.keyNames), parts: sorted.map((k) => ({ id: k, name: k[0] === 'k' ? this.keyNames[Number(k.slice(1))] || '' : '', label: keyLabel(k, this.keyNames) })) });
  }

  // Basılı eylemleri bırakır (ör. odak kaybı, uyku sonrası).
  releaseAll() {
    this.held.clear();
    for (const action of [...this.active]) {
      this.active.delete(action);
      this.onAction(action, false);
    }
  }

  // type: 'k' | 'm', code: keycode / button
  input(type, code, down) {
    const id = normId(`${type}${code}`);
    if (this.capture) return this._captureInput(id, down);
    if (down) {
      if (this.held.has(id)) return; // tuş tekrarı
      this.held.add(id);
      const cands = Object.entries(this.binds).filter(([, b]) => b && b.keys.includes(id) && b.keys.every((k) => this.held.has(k)));
      // Ctrl+M ve M ikisi de atanmışsa Ctrl+M'ye basınca yalnızca Ctrl+M çalışsın.
      const best = cands.filter(([, b]) => !cands.some(([, o]) => isStrictSubset(b.keys, o.keys)));
      for (const [action] of best) {
        if (HOLD_ACTIONS.has(action)) {
          if (this.active.has(action)) continue;
          this.active.add(action);
        }
        this.onAction(action, true);
      }
    } else {
      this.held.delete(id);
      for (const action of [...this.active]) {
        const b = this.binds[action];
        if (!b || b.keys.includes(id)) {
          this.active.delete(action);
          this.onAction(action, false);
        }
      }
    }
  }

  _captureInput(id, down) {
    const cap = this.capture;
    if (down) {
      if (cap.pressed.includes(id)) return;
      if (!cap.pressed.length && (id === ESC || id === MOUSE_LEFT)) return this._finishCapture(null);
      if (id === MOUSE_LEFT) return; // sol tık kombinasyona girmez
      cap.pressed.push(id);
      if (cap.pressed.length > cap.peak.length) cap.peak = [...cap.pressed];
      if (cap.peak.length >= 4) this._finishCapture(cap.peak);
    } else {
      if (!cap.pressed.includes(id)) return;
      // İlk tuş bırakıldığında o ana kadar birlikte basılan tuşlar kombinasyon olur.
      this._finishCapture(cap.peak);
    }
  }
}

module.exports = { Hotkeys, comboLabel, keyLabel, sameCombo, validBind, sortKeys, normId, HOLD_ACTIONS, ids: { CTRL, SHIFT, ALT, META, ESC } };

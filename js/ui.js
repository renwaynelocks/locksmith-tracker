// Small UI helpers shared by all screens.
import { applyKey, toCents, money } from './calc.js';

export const $ = (sel, el = document) => el.querySelector(sel);
export const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function go(hash, replace = false) {
  if (replace) location.replace(hash); else location.hash = hash;
}
// Go back one screen if there is one inside the app, otherwise to a fallback.
export const nav = { depth: 0 };
export function goBack(fallback = '#/') {
  if (nav.depth > 1) history.back(); else go(fallback, true);
}

/* ---------- icons (simple line icons) ---------- */
const P = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const icon = {
  key: P('<circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3 20 3"/><path d="m16 7 3 3"/><path d="m14 9 2 2"/>'),
  receipt: P('<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6"/>'),
  clipboard: P('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="m9 13 2 2 4-4"/>'),
  calendar: P('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  cash: P('<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>'),
  road: P('<path d="M4 21 9 3M20 21 15 3"/><path d="M12 6v2M12 11v2M12 16v2"/>'),
  home: P('<path d="m3 11 9-7 9 7"/><path d="M5 10v10h14V10"/>'),
  week: P('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18"/><path d="M7 14h2M11 14h2M15 14h2"/>'),
  chart: P('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  piggy: P('<path d="M19 9c1.2 0 2 .9 2 2v2h-2l-1.5 2.5V19h-3v-2h-5v2h-3v-3.5C5 14.3 4 12.6 4 11c0-3.3 3.1-6 7-6h4l3-2v3.6c.4.4.7.9 1 1.4z"/><circle cx="15" cy="10" r=".5"/>'),
  gear: P('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  back: P('<path d="m15 18-6-6 6-6"/>'),
  chevL: P('<path d="m15 18-6-6 6-6"/>'),
  chevR: P('<path d="m9 18 6-6-6-6"/>'),
  check: P('<path d="M20 6 9 17l-5-5"/>'),
  plus: P('<path d="M12 5v14M5 12h14"/>'),
  backspace: P('<path d="M21 5H9l-7 7 7 7h12z"/><path d="m17 9-6 6M11 9l6 6"/>'),
  sync: P('<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>'),
  cloudOff: P('<path d="m2 2 20 20"/><path d="M5.8 5.8A7 7 0 0 0 6.5 19H17a4.5 4.5 0 0 0 2.9-.9M21.5 15.5A4.5 4.5 0 0 0 17 10h-.3A7 7 0 0 0 9.7 5.1"/>'),
  alert: P('<path d="M12 3 2 21h20z"/><path d="M12 10v5M12 18h.01"/>'),
  trash: P('<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15"/>'),
  edit: P('<path d="M4 20h4L19 9l-4-4L4 16z"/>'),
  up: P('<path d="m18 15-6-6-6 6"/>'),
  down: P('<path d="m6 9 6 6 6-6"/>'),
  camera: P('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
  phone: P('<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z"/>'),
  pin: P('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  more: P('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>'),
  box: P('<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/>'),
};

/* ---------- toast ---------- */
let toastTimer;
export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ---------- modal sheet ---------- */
export function sheet(html, { onMount } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(wrap);
  requestAnimationFrame(() => wrap.classList.add('open'));
  const close = () => {
    wrap.classList.remove('open');
    setTimeout(() => wrap.remove(), 200);
    window.dispatchEvent(new Event('sheetclosed'));
  };
  wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  onMount?.(wrap.firstElementChild, close);
  return close;
}

export function confirmBox({ title, message = '', ok = 'Delete', danger = true, cancel = 'Cancel' }) {
  return new Promise((resolve) => {
    let answered = false;
    const close = sheet(`
      <h2 class="sheet-title">${esc(title)}</h2>
      ${message ? `<p class="muted">${esc(message)}</p>` : ''}
      <div class="btn-row">
        <button class="btn" data-a="no">${esc(cancel)}</button>
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-a="yes">${esc(ok)}</button>
      </div>`, {
      onMount(el, close) {
        el.addEventListener('click', (e) => {
          const a = e.target.closest('[data-a]')?.dataset.a;
          if (!a) return;
          answered = true; close(); resolve(a === 'yes');
        });
      },
    });
    // tapping outside counts as cancel
    setTimeout(() => {
      const wrap = $$('.sheet-wrap').pop();
      wrap?.addEventListener('click', (e) => { if (e.target === wrap && !answered) resolve(false); });
    });
    void close;
  });
}

/* ---------- segmented toggle ---------- */
export function seg(group, options, value, cls = '') {
  return `<div class="seg ${cls}" role="radiogroup" data-group="${group}">${options.map(([v, label, sub]) =>
    `<button type="button" role="radio" aria-checked="${v === value}" class="${v === value ? 'on' : ''}" data-v="${esc(v)}">${label}${sub ? `<small>${sub}</small>` : ''}</button>`).join('')}</div>`;
}

/* ---------- number pad ----------
   fields: { name: { label, value:'', maxDec:2, prefix:'$', suffix:'' } } */
export class AmountPad {
  constructor(fields, active, onChange) {
    this.fields = fields;
    this.active = active;
    this.onChange = onChange || (() => {});
  }
  field(name, extraCls = '') {
    const f = this.fields[name];
    return `<button type="button" class="amt ${name === this.active ? 'active' : ''} ${extraCls}" data-amt="${name}">
      <span class="amt-label">${esc(f.label)}</span>
      <span class="amt-val">${this.display(name)}</span></button>`;
  }
  display(name) {
    const f = this.fields[name];
    const v = f.value || '0';
    const pre = f.prefix ?? '$';
    let txt = v;
    if (pre === '$' && v.split('.')[0].length > 3) {
      const [a, b] = v.split('.');
      txt = Number(a).toLocaleString('en-US') + (b !== undefined ? '.' + b : '');
    }
    return `${pre ? `<span class="pre">${pre}</span>` : ''}<span class="${f.value ? '' : 'ph'}">${esc(txt)}</span>${f.suffix ? `<span class="suf">${f.suffix}</span>` : ''}`;
  }
  pad() {
    const k = (v, label = v, cls = '') => `<button type="button" class="key ${cls}" data-key="${v}" aria-label="${v === 'back' ? 'Delete' : v}">${label}</button>`;
    return `<div class="keypad">${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => k(d)).join('')}${k('.', '.')}${k('0')}${k('back', icon.backspace, 'key-back')}</div>`;
  }
  get(name) { return this.fields[name].value; }
  cents(name) { return toCents(this.fields[name].value); }
  set(name, v) { this.fields[name].value = v; this.refresh(); }
  setActive(name) { this.active = name; this.refresh(); }
  bind(root) {
    this.root = root;
    root.addEventListener('click', (e) => {
      const amt = e.target.closest('[data-amt]');
      if (amt) { this.setActive(amt.dataset.amt); return; }
      const key = e.target.closest('[data-key]');
      if (key && this.fields[this.active]) {
        const f = this.fields[this.active];
        f.value = applyKey(f.value, key.dataset.key, f.maxDec ?? 2);
        this.refresh();
        this.onChange(this.active);
      }
    });
    // Hold delete to clear the field
    let holdTimer;
    root.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('[data-key="back"]')) return;
      holdTimer = setTimeout(() => { if (this.fields[this.active]) { this.fields[this.active].value = ''; this.refresh(); this.onChange(this.active); } }, 600);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => root.addEventListener(ev, () => clearTimeout(holdTimer)));
  }
  refresh() {
    if (!this.root) return;
    for (const el of $$('[data-amt]', this.root)) {
      const n = el.dataset.amt;
      if (!this.fields[n]) continue;
      el.classList.toggle('active', n === this.active);
      el.querySelector('.amt-val').innerHTML = this.display(n);
    }
  }
}

// One-line helper: <div class="row"><span>label</span><b>value</b></div>
export function row(label, value, cls = '') {
  return `<div class="row ${cls}"><span>${label}</span><b>${value}</b></div>`;
}
export function statTile(label, value, sub = '', cls = '') {
  return `<div class="stat ${cls}"><div class="stat-label">${label}</div><div class="stat-val">${value}</div>${sub ? `<div class="stat-sub">${sub}</div>` : ''}</div>`;
}
export const m$ = money;

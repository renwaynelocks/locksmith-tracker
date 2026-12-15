// App shell: header, tabs, page routing, Home, Login, Settings, Categories.
import * as db from './db.js';
import * as D from './data.js';
import {
  money, summarize, weekSettlement, today, addDays, weekStart, fmtDate, monthKey, billDueDate, jobMath, TYPE_LABEL, fmtTime, jobMethodLabel,
} from './calc.js';
import { $, $$, esc, go, nav, icon, toast, confirmBox, statTile, row } from './ui.js';
import { jobView, expenseView, eodView, eodDetailView, mileageView, oneoffView } from './entry.js';
import { billsView, billFormView, savingsView, goalView, goalFormView, contribView } from './money.js';
import { weeklyView, monthlyView, dayView } from './reports.js';
import { boxesView, boxView } from './boxes.js';
import { calendarView, apptFormView, readerHTML, bindReader, todayCardHTML } from './schedule.js';

export const APP_VERSION = '1.3.1';

/* ================= HOME ================= */
function homeView() {
  const t = today();
  const ws = weekStart(t), we = addDays(ws, 7);
  const tj = D.jobsOn(t);
  const ts = summarize(tj, []);
  const wk = summarize(D.jobsIn(ws, we), D.expensesIn(ws, we));
  const stl = weekSettlement(ws, D.jobs(), D.settlements());
  const needInfo = tj.filter((j) => !j.done).length;
  const m = monthKey(t);
  const dueSoon = D.bills().filter((b) => b.active !== false && !D.billPaid(b.id, m) && billDueDate(m, b.dueDay) <= addDays(t, 7)).length;
  const milesToday = db.get(`mi:${t}`);
  const texp = D.expensesIn(t, addDays(t, 1));
  const shortWeek = `Week of ${fmtDate(ws, { year: false })}`;

  const tile = (href, ic, label, badge = '', cls = '') =>
    `<a class="tile ${cls}" href="${href}">${ic}<span>${label}</span>${badge ? `<span class="badge">${badge}</span>` : ''}</a>`;

  return {
    title: 'Locksmith Tracker', live: true,
    html: `
      <a class="snap" href="#/weekly" style="color:inherit">
        ${statTile('Today’s take-home', money(ts.cuts, { whole: ts.cuts % 100 === 0 }), `${tj.length} job${tj.length === 1 ? '' : 's'} today`)}
        ${statTile('Net profit this week', money(wk.net, { whole: wk.net % 100 === 0 }), shortWeek, wk.net >= 0 ? '' : 'warn')}
        ${statTile(stl.due >= 0 ? 'Company owes me' : 'I owe company', money(Math.abs(stl.due), { whole: stl.due % 100 === 0 }), shortWeek, stl.due >= 0 ? 'good' : 'warn')}
      </a>
      <div class="tiles">
        ${tile('#/job', icon.key, 'Log Job', '', 'main')}
        ${tile('#/expense', icon.receipt, 'Log Expense')}
        ${tile('#/eod', icon.clipboard, 'End-of-Day Details', needInfo ? `${needInfo} to fill` : '')}
        ${tile('#/bills', icon.calendar, 'Bills', dueSoon ? `${dueSoon} due soon` : '')}
        ${tile('#/oneoff', icon.cash, 'One-Off Payment')}
        ${tile('#/mileage', icon.road, 'Mileage', milesToday ? '' : (tj.length ? 'Not logged' : ''))}
      </div>
      ${todayCardHTML()}
      <div class="quicknav">
        <a href="#/weekly">${icon.week} Weekly</a><a href="#/monthly">${icon.chart} Monthly</a><a href="#/boxes">${icon.box} Expenses</a><a href="#/savings">${icon.piggy} Savings</a>
      </div>
      ${tj.length || texp.length ? `<h3 class="section-title">Today</h3><div class="list">
        ${tj.slice().reverse().map((j) => { const jm = jobMath(j); return `<a class="item" href="#/job/${j.id}"><div class="item-main"><div class="item-title">${TYPE_LABEL[j.type]} · ${jobMethodLabel(j)}</div><div class="item-sub">${fmtTime(j.ts)}${jm.parts ? ` · parts ${money(jm.parts)}` : ''}</div></div><div class="item-amt">${money(jm.total)}<small class="good">cut ${money(jm.cut)}</small></div></a>`; }).join('')}
        ${texp.map((e) => `<a class="item" href="#/expense/${e.id}"><div class="item-main"><div class="item-title">${e.mark ? `<i class="dot ${e.mark === 'good' ? 'gd' : 'bd'}"></i>` : ''}${esc(D.expenseName(e))}</div><div class="item-sub">Expense · ${esc(D.categoryName(e))}${e.pay ? ` · ${e.pay === 'card' ? 'Card' : 'Cash'}` : ''}</div></div><div class="item-amt">−${money(e.amount)}</div></a>`).join('')}
      </div>` : ''}
      ${readerHTML()}`,
    mount(el) { bindReader(el); },
  };
}

/* ================= LOGIN / SETUP ================= */
function loginView() {
  const s = db.session();
  return {
    title: 'Sign in', bare: true,
    html: `<div class="login">
      <img class="logo" src="icons/icon-192.png" alt="">
      <h1>Locksmith Tracker</h1>
      <p class="sub muted">${s ? 'Your session expired. Please sign in again.' : 'Sign in to sync between your devices.'}</p>
      <div id="err" class="err hidden"></div>
      <form id="loginForm">
        <label class="field"><span>Email</span><input class="input" id="email" type="email" autocomplete="username" autocapitalize="none" value="${esc(s?.user?.email || '')}" required></label>
        <label class="field"><span>Password</span><input class="input" id="pw" type="password" autocomplete="current-password" required></label>
        <button class="btn btn-primary btn-big" id="loginBtn">Sign in</button>
      </form>
      <p class="note center">You stay signed in on this device.</p>
    </div>`,
    mount(el) {
      $('#loginForm', el).addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = $('#loginBtn', el), err = $('#err', el);
        btn.disabled = true; btn.textContent = 'Signing in…'; err.classList.add('hidden');
        try {
          await db.login($('#email', el).value, $('#pw', el).value);
          await D.seedDefaults();
          db.startAutoSync();
          toast('Signed in');
          go('#/', true);
          render();
        } catch (ex) {
          err.textContent = navigator.onLine ? (ex.message === 'Invalid login credentials' ? 'Wrong email or password.' : ex.message) : 'You’re offline. Connect to the internet to sign in the first time.';
          err.classList.remove('hidden');
          btn.disabled = false; btn.textContent = 'Sign in';
        }
      });
    },
  };
}

function setupView() {
  return {
    title: 'Connect database', bare: true,
    html: `<div class="login">
      <h1>One-time setup</h1>
      <p class="sub muted">Paste your Supabase Project URL and publishable (anon) key. You’ll find them in Supabase under Project Settings → API.</p>
      <label class="field"><span>Project URL</span><input class="input" id="url" placeholder="https://xxxx.supabase.co" autocapitalize="none" autocomplete="off"></label>
      <label class="field"><span>Publishable / anon key</span><input class="input" id="key" autocapitalize="none" autocomplete="off"></label>
      <button class="btn btn-primary btn-big" id="saveCfg">Continue</button>
    </div>`,
    mount(el) {
      $('#saveCfg', el).addEventListener('click', () => {
        const url = $('#url', el).value.trim(), key = $('#key', el).value.trim();
        if (!/^https?:\/\/.+/.test(url) || key.length < 20) { toast('Check the URL and key'); return; }
        db.saveConfig(url, key);
        render();
      });
    },
  };
}

/* ================= SETTINGS ================= */
function settingsView() {
  const s = D.settings();
  const sess = db.session();
  const st = db.syncState;
  const lastBackup = localStorage.getItem('lt_lastBackup');
  return {
    title: 'Settings', live: true,
    html: `
      <div class="card"><h2>Account &amp; sync</h2>
        ${row('Signed in as', esc(sess?.user?.email || '—'))}
        ${row('Status', syncText(st).label)}
        ${row('Last synced', st.lastSync ? new Date(st.lastSync).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Never')}
        ${row('Waiting to upload', st.pending)}
        <div class="btn-row"><button class="btn" data-act="sync">${icon.sync} Sync now</button><button class="btn" data-act="logout">Sign out</button></div>
      </div>
      <div class="card"><h2>Numbers</h2>
        <label class="field"><span>Company card fee (% taken off card payments)</span><input class="input" data-set="cardFeePct" inputmode="decimal" value="${s.cardFeePct}"></label>
        <div class="grid2">
          <label class="field"><span>Tech fee per job ($)</span><input class="input" data-set="techFee" inputmode="decimal" value="${s.techFee}"></label>
          <label class="field"><span>Higher tech fee ($)</span><input class="input" data-set="techFeeHigh" inputmode="decimal" value="${s.techFeeHigh}"></label>
        </div>
        <p class="hint">Matches the Rinvox payment report. Tap “fee” on Log Job to switch a job to the higher fee. Changes apply to new jobs only.</p>
        <label class="field"><span>IRS mileage rate ($ per mile)</span><input class="input" data-set="mileRate" inputmode="decimal" value="${s.mileRate}"></label>
        <p class="hint">2026 rate: $0.76/mile from July 1 (it was $0.725 before that). Check irs.gov each January.</p>
        <div class="toggle-row"><b>Show tax set-aside suggestion</b><button class="switch ${s.taxOn ? 'on' : ''}" data-toggle="taxOn" aria-label="Show tax set-aside"></button></div>
        <label class="field"><span>Tax set-aside (% of net profit)</span><input class="input" data-set="taxPct" inputmode="decimal" value="${s.taxPct}"></label>
        <label class="field"><span>Suggested savings (% of net profit, 0 to hide)</span><input class="input" data-set="savePct" inputmode="decimal" value="${s.savePct}"></label>
      </div>
      <div class="list"><a class="item" href="#/categories"><div class="item-main"><div class="item-title">Expense boxes</div><div class="item-sub">Add, rename, reorder or delete</div></div>${icon.chevR}</a></div>
      <div class="card"><h2>Backup &amp; restore</h2>
        <p class="muted small" style="margin-top:0">Your data already lives in the cloud. A backup file is an extra copy you keep in the Files app. ${lastBackup ? `Last backup on this device: ${fmtDate(lastBackup)}.` : ''}</p>
        <button class="btn btn-primary" data-act="backup">Back up now (save to Files)</button>
        <div style="height:10px"></div>
        <label class="btn" style="position:relative;overflow:hidden">Restore from a backup file<input type="file" id="restoreFile" style="position:absolute;inset:0;opacity:0"></label>
      </div>
      <p class="center tiny muted">Locksmith Tracker v${APP_VERSION}</p>`,
    mount(el) {
      el.addEventListener('change', async (e) => {
        const k = e.target.dataset.set;
        if (k) {
          const v = parseFloat(e.target.value.replace(/[$%]/g, ''));
          if (!Number.isFinite(v) || v < 0 || (k !== 'mileRate' && v > 100) || (k === 'mileRate' && v > 5) || (/^techFee/.test(k) && v > 50)) { toast('That number doesn’t look right'); e.target.value = s[k]; return; }
          await D.saveSettings({ [k]: v }); toast('Saved');
        }
        if (e.target.id === 'restoreFile' && e.target.files[0]) {
          try {
            const json = JSON.parse(await e.target.files[0].text());
            if (json.app !== 'locksmith-tracker' || !Array.isArray(json.records)) throw new Error('bad');
            const ok = await confirmBox({ title: `Restore ${json.records.length} entries?`, message: `From a backup made ${json.exported ? fmtDate(json.exported.slice(0, 10)) : 'earlier'}. Entries in the backup will replace their current versions. Anything added since the backup is kept.`, ok: 'Restore', danger: false });
            if (ok) { const n = await db.restore(json.records); toast(`Restored ${n} entries`); }
          } catch { toast('That file isn’t a Locksmith Tracker backup'); }
          e.target.value = '';
        }
      });
      el.addEventListener('click', async (e) => {
        const t = e.target.closest('[data-toggle]');
        if (t) { await D.saveSettings({ [t.dataset.toggle]: !s[t.dataset.toggle] }); return; }
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'sync') { await db.sync(); toast(syncText(db.syncState).label); }
        if (act === 'backup') backup();
        if (act === 'logout') {
          const msg = db.syncState.pending ? `${db.syncState.pending} entries haven’t uploaded yet. They stay on this device and upload when you sign back in.` : 'Your data stays saved in the cloud.';
          if (await confirmBox({ title: 'Sign out?', message: msg, ok: 'Sign out' })) { db.logout(); render(); }
        }
      });
    },
  };
}

async function backup() {
  const records = db.allRecords().filter((r) => !r.deleted).map(({ id, kind, data, updated_at }) => ({ id, kind, data, updated_at }));
  const payload = JSON.stringify({ app: 'locksmith-tracker', version: 1, exported: new Date().toISOString(), records });
  const name = `locksmith-backup-${today()}.json`;
  const file = new File([payload], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
    localStorage.setItem('lt_lastBackup', today());
    toast(`Backup ready: ${records.length} entries`);
  } catch (e) {
    if (e.name !== 'AbortError') toast('Backup failed: ' + e.message);
  }
}

/* ================= CATEGORIES ================= */
function categoriesView() {
  const cats = D.categories();
  return {
    title: 'Expense Boxes', back: '#/settings',
    html: `
      <p class="muted small" style="margin:0 4px 10px">These are your expense boxes, and the quick-select buttons on Log Expense. Tap a name to rename it.</p>
      <div class="list">${cats.map((c, i) => `
        <div class="item" style="gap:6px">
          <input class="input" data-rename="${c.id}" value="${esc(c.name)}" style="min-height:46px;border-color:transparent;padding-left:6px" autocapitalize="words">
          <button class="link-btn" data-move="${c.id}" data-dir="-1" ${i === 0 ? 'disabled style="opacity:.3"' : ''} aria-label="Move up">${icon.up}</button>
          <button class="link-btn" data-move="${c.id}" data-dir="1" ${i === cats.length - 1 ? 'disabled style="opacity:.3"' : ''} aria-label="Move down">${icon.down}</button>
          <button class="link-btn bad" data-del="${c.id}" aria-label="Delete">${icon.trash}</button>
        </div>`).join('') || '<div class="empty">No categories.</div>'}</div>
      <div class="grid2" style="grid-template-columns:1fr auto">
        <input class="input" id="newCat" placeholder="New box name" autocapitalize="words">
        <button class="btn btn-primary" data-act="add" style="width:auto">${icon.plus} Add</button>
      </div>
      <p class="note">Deleting a box doesn’t change past expenses; they keep the old name.</p>`,
    mount(el) {
      el.addEventListener('change', async (e) => {
        const id = e.target.dataset.rename;
        if (!id) return;
        const name = e.target.value.trim();
        const c = db.get(id);
        if (!name) { e.target.value = c.name; return; }
        await db.put('category', id, { ...c, name }); toast('Renamed');
      });
      el.addEventListener('click', async (e) => {
        const mv = e.target.closest('[data-move]');
        if (mv) {
          const list = D.categories();
          const i = list.findIndex((c) => c.id === mv.dataset.move), j = i + +mv.dataset.dir;
          if (j < 0 || j >= list.length) return;
          [list[i], list[j]] = [list[j], list[i]];
          for (let k = 0; k < list.length; k++) if (list[k].order !== k) await db.put('category', list[k].id, { ...list[k], order: k });
          render(); return;
        }
        const del = e.target.closest('[data-del]');
        if (del) {
          const c = db.get(del.dataset.del);
          if (await confirmBox({ title: `Delete “${c.name}”?` })) { await db.remove(c.id); render(); }
          return;
        }
        if (e.target.closest('[data-act="add"]')) {
          const name = $('#newCat', el).value.trim();
          if (!name) { toast('Type a name first'); return; }
          const max = Math.max(-1, ...D.categories().map((c) => c.order ?? 0));
          await db.put('category', null, { name, order: max + 1 });
          toast(`Added ${name}`); render();
        }
      });
    },
  };
}

/* ================= ROUTER & SHELL ================= */
const routes = [
  [/^\/$/, homeView],
  [/^\/job$/, jobView], [/^\/job\/(.+)$/, jobView],
  [/^\/expense$/, expenseView], [/^\/expense\/(.+)$/, expenseView],
  [/^\/eod$/, eodView], [/^\/eod\/(.+)$/, eodDetailView],
  [/^\/mileage$/, mileageView],
  [/^\/oneoff$/, oneoffView], [/^\/oneoff\/(.+)$/, oneoffView],
  [/^\/bills$/, billsView], [/^\/bill\/(.+)$/, billFormView],
  [/^\/weekly$/, weeklyView], [/^\/monthly$/, monthlyView], [/^\/day\/(\d{4}-\d\d-\d\d)$/, dayView],
  [/^\/savings$/, savingsView], [/^\/goal\/([^/]+)\/edit$/, goalFormView], [/^\/goal\/new$/, () => goalFormView({ args: ['new'] })], [/^\/goal\/(.+)$/, goalView],
  [/^\/contrib\/(.+)$/, contribView],
  [/^\/boxes$/, boxesView], [/^\/box\/(.+)$/, boxView],
  [/^\/calendar$/, calendarView], [/^\/appt\/(.+)$/, apptFormView],
  [/^\/settings$/, settingsView], [/^\/categories$/, categoriesView],
];
const TABS = [['#/', 'Home', 'home'], ['#/calendar', 'Calendar', 'calendar'], ['#/weekly', 'Weekly', 'week'], ['#/monthly', 'Monthly', 'chart'], ['#/settings', 'Settings', 'gear']];

let current = null;

function syncText(st) {
  if (!db.getConfig()) return { cls: '', label: 'Not set up' };
  if (!db.session()) return { cls: 'auth', label: 'Signed out' };
  if (st.status === 'auth') return { cls: 'auth', label: 'Sign in again' };
  if (st.status === 'syncing') return { cls: 'syncing', label: 'Syncing' };
  if (st.status === 'offline' || !navigator.onLine) return { cls: 'offline', label: st.pending ? `Offline · ${st.pending} waiting` : 'Offline' };
  if (st.status === 'error') return { cls: 'error', label: 'Sync problem' };
  if (st.pending) return { cls: 'pending', label: `${st.pending} waiting` };
  return { cls: 'ok', label: st.lastSync ? 'Synced' : 'Ready' };
}
function paintSync() {
  const b = $('#syncBtn');
  if (!b) return;
  const t = syncText(db.syncState);
  b.className = t.cls;
  b.innerHTML = `${t.cls === 'offline' || t.cls === 'pending' ? icon.cloudOff : t.cls === 'error' || t.cls === 'auth' ? icon.alert : t.cls === 'ok' ? icon.check : icon.sync}<span>${t.label}</span>`;
}

function render(keepScroll = false) {
  let view;
  const hash = location.hash.slice(1) || '/';
  const [path, qs] = hash.split('?');
  const params = new URLSearchParams(qs || '');
  if (!db.getConfig()) view = setupView();
  else if (!db.session() || (db.syncState.status === 'auth' && path === '/login')) view = loginView();
  else {
    let found = null;
    for (const [re, fn] of routes) {
      const m = path.match(re);
      if (m) { found = [fn, m.slice(1)]; break; }
    }
    if (!found) { go('#/', true); return; }
    view = found[0]({ args: found[1], params });
  }
  current = { view, hash };
  const y = window.scrollY;

  const hdr = $('#hdr'), tabs = $('#tabs');
  // Fresh container each time so old screens' tap handlers don't linger.
  const oldMain = $('#view');
  const main = oldMain.cloneNode(false);
  oldMain.replaceWith(main);
  hdr.classList.toggle('hidden', !!view.bare);
  const isHome = path === '/' && !view.bare;
  hdr.innerHTML = `
    ${isHome || view.bare || TABS.some(([h]) => h === '#' + path) && !view.back ? '<span></span>' : `<button class="hdr-back" id="backBtn">${icon.back}<span>Back</span></button>`}
    <h1>${esc(view.title)}</h1>
    <button id="syncBtn" aria-label="Sync status"></button>`;
  paintSync();
  const showTabs = view.tabs !== false && !view.bare;
  tabs.classList.toggle('hidden', !showTabs);
  tabs.innerHTML = TABS.map(([h, label, ic]) => `<a href="${h}" class="${('#' + path) === h ? 'on' : ''}">${icon[ic]}<span>${label}</span></a>`).join('');
  main.className = `${showTabs ? '' : 'notabs'} ${view.wide ? 'wide' : ''}`;
  main.innerHTML = view.html;
  view.mount?.(main);
  document.title = view.title === 'Locksmith Tracker' ? view.title : `${view.title} · Locksmith Tracker`;
  window.scrollTo(0, keepScroll ? y : 0);

  $('#backBtn')?.addEventListener('click', () => {
    if (view.back) go(view.back, nav.depth <= 1);
    if (!view.back) { if (nav.depth > 1) history.back(); else go('#/', true); }
  });
  $('#syncBtn').addEventListener('click', async () => {
    if (db.syncState.status === 'auth') { go('#/login'); return; }
    await db.sync();
    toast(syncText(db.syncState).label + (db.syncState.error ? `: ${db.syncState.error}` : ''));
  });
}

window.addEventListener('hashchange', () => { nav.depth++; render(); });
db.onStatus(() => {
  paintSync();
  if (db.syncState.status === 'auth' && current && !current.view.bare && current.hash !== '/login') toast('Please sign in again to keep syncing');
});
// Refresh report screens when data changes (including from the other device).
let refreshPending = false;
function liveRefresh() {
  if (!current?.view?.live) return;
  const busy = document.querySelector('.sheet-wrap.open') ||
    (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
  if (busy) { refreshPending = true; return; }
  refreshPending = false;
  render(true);
}
db.onChange(liveRefresh);
window.addEventListener('sheetclosed', () => { if (refreshPending) setTimeout(liveRefresh, 0); });
document.addEventListener('focusout', () => { if (refreshPending) setTimeout(liveRefresh, 50); });
window.addEventListener('online', paintSync);
window.addEventListener('offline', paintSync);

/* ---------- service worker (offline + updates) ---------- */
let updating = false;
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const offer = (w) => {
      if (!w || !navigator.serviceWorker.controller) return;
      if ($('#updateBar')) return;
      const b = document.createElement('button');
      b.id = 'updateBar'; b.textContent = 'App update ready — tap to refresh';
      b.onclick = () => { updating = true; w.postMessage('skipWaiting'); b.textContent = 'Updating…'; };
      document.body.appendChild(b);
    };
    if (reg.waiting) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
  // Reload only when the user tapped "update ready" (not on first install).
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) { updating = false; location.reload(); } });
}

/* ---------- start ---------- */
(async function start() {
  nav.depth = 1;
  try {
    await db.init();
  } catch (e) {
    $('#view').innerHTML = `<div class="card err">Couldn’t open storage on this device: ${esc(e.message)}. If you’re in a Private Browsing tab, open the app normally.</div>`;
    return;
  }
  if (db.getConfig() && db.session()) {
    await D.seedDefaults();
    db.startAutoSync();
  }
  render();
  registerSW();
})();

// Expense Boxes: spending sorted into boxes (your expense categories).
// Tap a box to see its expenses split into Card and Cash, with blue (good) / red (bad) marks.
import * as D from './data.js';
import {
  money, sum, today, addDays, weekStart, monthKey, monthStart, addMonths, fmtDate, fmtMonth, dowShort, goalProgress,
} from './calc.js';
import { $, $$, esc, icon, seg } from './ui.js';

/* ---------- look of each box ---------- */
const TONES = [
  ['#7a5c2e', '#f3ebdd'], ['#2f5d7c', '#e3ecf3'], ['#4b5a3a', '#e8eddf'], ['#6b4a5e', '#f0e6ec'],
  ['#5a5a6e', '#e9e9f0'], ['#3e6b66', '#e1efed'], ['#7d5a3c', '#f2e8de'], ['#4a5f78', '#e4e9f0'],
];
const LOOKS = [
  [/food|meal|lunch|dinner|eat|grocer|restaurant|coffee/, '🍔', 0], [/gas|fuel|diesel/, '⛽', 1], [/tool/, '🔧', 2],
  [/van|car|vehicle|truck|auto|repair|maint|oil|tire/, '🚐', 3], [/part|blank|key|fob|remote/, '🔑', 6],
  [/suppl|material|hardware/, '📦', 4], [/phone|cell|mobile|internet/, '📱', 5], [/insur/, '🛡️', 7],
  [/office|software|app|subscription/, '💻', 7], [/toll|parking/, '🅿️', 1], [/cloth|uniform|shirt/, '👕', 3],
  [/advert|marketing|card/, '📣', 6], [/train|class|course|school/, '🎓', 2], [/fee|bank/, '🏦', 4],
];
export function boxStyle(name, order = 0) {
  const n = String(name || '').toLowerCase();
  for (const [re, emoji, tone] of LOOKS) if (re.test(n)) return { emoji, fg: TONES[tone][0], bg: TONES[tone][1] };
  const t = TONES[Math.abs(order || 0) % TONES.length];
  return { emoji: '📦', fg: t[0], bg: t[1] };
}

/* ---------- time period (week / month / year) ---------- */
function period(params) {
  const p = ['week', 'month', 'year'].includes(params.get('p')) ? params.get('p') : 'week';
  const d = params.get('d') || today();
  let from, to, label, prev, next;
  if (p === 'week') {
    from = weekStart(d); to = addDays(from, 7);
    label = `Week of ${fmtDate(from, { year: false })}`; prev = addDays(from, -7); next = to;
  } else if (p === 'month') {
    const m = monthKey(d); from = monthStart(m); to = monthStart(addMonths(m, 1));
    label = fmtMonth(m); prev = monthStart(addMonths(m, -1)); next = to;
  } else {
    const y = +d.slice(0, 4); from = `${y}-01-01`; to = `${y + 1}-01-01`;
    label = String(y); prev = `${y - 1}-01-01`; next = to;
  }
  const word = p === 'week' ? 'this week' : p === 'month' ? 'this month' : 'this year';
  const isNow = today() >= from && today() < to;
  return { p, d, from, to, label, prev, next, word: isNow ? word : `in ${label}`, isNow };
}
const qs = (per, extra = {}) => new URLSearchParams({ p: per.p, d: per.d, ...extra }).toString();

function stats(list) {
  const card = sum(list.filter((e) => e.pay === 'card'), (e) => e.amount);
  const cash = sum(list.filter((e) => e.pay === 'cash'), (e) => e.amount);
  const total = sum(list, (e) => e.amount);
  return {
    total, card, cash, unset: total - card - cash, count: list.length,
    good: sum(list.filter((e) => e.mark === 'good'), (e) => e.amount),
    bad: sum(list.filter((e) => e.mark === 'bad'), (e) => e.amount),
  };
}
const pct = (a, b) => (b ? Math.max(0, Math.min(100, (a / b) * 100)) : 0);

function splitBar(s, fg, light) {
  return `<div class="split-bar" style="background:${light}"><i style="width:${pct(s.card, s.total)}%;background:${fg}"></i><i style="width:${pct(s.cash, s.total)}%;background:${fg};opacity:.45"></i></div>`;
}
function payLegend(s) {
  const parts = [];
  if (s.card) parts.push(`<span><i class="dot" style="background:currentColor"></i>Card ${money(s.card)}</span>`);
  if (s.cash) parts.push(`<span><i class="dot" style="background:currentColor;opacity:.5"></i>Cash ${money(s.cash)}</span>`);
  if (s.unset) parts.push(`<span><i class="dot un"></i>Card/Cash not set ${money(s.unset)}</span>`);
  return parts.join('');
}

// What bad spending costs your savings goal (the one due soonest).
function goalImpact(bad) {
  const gs = D.goals().map((g) => ({ g, p: goalProgress(g, D.contributions(g.id)) })).filter((x) => x.p.remaining > 0);
  if (!gs.length) return 'Add a <a href="#/savings">savings goal</a> to see what this costs you.';
  gs.sort((a, b) => ((a.g.targetDate || '9999') < (b.g.targetDate || '9999') ? -1 : 1));
  const { g, p } = gs[0];
  if (p.perWeek > 0) {
    const days = Math.max(1, Math.round((bad / p.perWeek) * 7));
    return `Without it, your <b>${esc(g.name)}</b> goal would be reached about ${days} day${days === 1 ? '' : 's'} sooner.`;
  }
  const pc = Math.round((bad / p.remaining) * 100);
  return `That’s ${pc < 1 ? 'less than 1' : pc}% of what’s left for your <b>${esc(g.name)}</b> goal.`;
}

function periodControls(per, base) {
  return `
    ${seg('period', [['week', 'Week'], ['month', 'Month'], ['year', 'Year']], per.p, 'period-seg')}
    <div class="nav-bar slim">
      <a class="arrow" href="${base}?${qs({ ...per, d: per.prev })}" aria-label="Earlier">${icon.chevL}</a>
      <div class="center"><b>${per.label}</b>${per.isNow ? '' : `<div><a class="link-btn" style="min-height:30px" href="${base}?${qs({ ...per, d: today() })}">Back to now</a></div>`}</div>
      <a class="arrow" href="${base}?${qs({ ...per, d: per.next })}" aria-label="Later" ${per.isNow ? 'style="visibility:hidden"' : ''}>${icon.chevR}</a>
    </div>`;
}
function bindPeriod(el, per, base) {
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-group="period"] button');
    if (b) location.replace(`#${base.slice(1)}?${qs({ ...per, p: b.dataset.v })}`);
  });
}

/* ================= ALL BOXES ================= */
export function boxesView({ params }) {
  const per = period(params);
  const exps = D.expensesIn(per.from, per.to);
  const all = stats(exps);
  const cats = D.categories();
  const groups = new Map(cats.map((c) => [c.id, { key: c.id, name: c.name, order: c.order, list: [] }]));
  for (const e of exps) {
    const k = D.boxKey(e);
    if (!groups.has(k)) groups.set(k, { key: k, name: D.categoryName(e), order: 99, list: [] });
    groups.get(k).list.push(e);
  }
  const boxes = [...groups.values()].map((g) => ({ ...g, s: stats(g.list) })).sort((a, b) => b.s.total - a.s.total || (a.order ?? 0) - (b.order ?? 0));
  const max = Math.max(1, ...boxes.map((b) => b.s.total));

  const names = (list) => {
    const by = new Map();
    for (const e of list) { const n = D.expenseName(e); by.set(n, (by.get(n) || 0) + e.amount); }
    return [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n]) => esc(n)).join(' · ');
  };

  const rowHTML = (b) => {
    const st = boxStyle(b.name, b.order);
    const s = b.s;
    const payLine = s.total ? (s.card && s.cash ? `Card ${money(s.card, { whole: true })} · Cash ${money(s.cash, { whole: true })}` : s.cash ? 'Cash' : s.card ? 'Card' : '') : '';
    return `<a class="box-row ${s.total ? '' : 'empty-box'}" href="#/box/${encodeURIComponent(b.key)}?${qs(per)}">
      <span class="box-ic" style="background:${st.bg};color:${st.fg}">${st.emoji}</span>
      <div class="box-mid"><div class="box-name">${esc(b.name)}</div>
        <div class="box-names">${s.total ? names(b.list) : 'Nothing yet'}</div>
        ${s.total ? `<div class="thin-bar"><i style="width:${pct(s.total, max)}%;background:${st.fg}"></i></div>` : ''}</div>
      <div class="box-r"><b>${money(s.total)}</b>${payLine ? `<div>${payLine}</div>` : ''}${s.bad ? `<div class="bad-line"><i class="dot bd"></i>Bad ${money(s.bad)}</div>` : ''}</div>
    </a>`;
  };

  return {
    title: 'Expense Boxes', back: '#/', live: true,
    html: `
      ${periodControls(per, '#/boxes')}
      <div class="box-sum">
        <div class="box-sum-top"><span>${all.count} expense${all.count === 1 ? '' : 's'}</span><b>${money(all.total)}</b></div>
        ${all.total ? `${splitBar(all, '#fff', 'rgba(255,255,255,.22)')}<div class="legend">${payLegend(all)}</div>` : '<div class="legend">No expenses logged yet.</div>'}
      </div>
      ${all.bad ? `<div class="impact"><b><i class="dot bd"></i>Bad spending ${per.word}: ${money(all.bad)}</b><div>${goalImpact(all.bad)}</div></div>` : ''}
      <div class="list box-list">${boxes.map(rowHTML).join('')}</div>
      <a class="btn" href="#/expense">${icon.plus} Log expense</a>
      <p class="note center"><a href="#/categories">Add, rename or remove boxes</a></p>`,
    mount(el) { bindPeriod(el, per, '#/boxes'); },
  };
}

/* ================= INSIDE ONE BOX ================= */
export function boxView({ args, params }) {
  const key = decodeURIComponent(args[0]);
  const per = period(params);
  const cat = D.categories().find((c) => c.id === key);
  const name = cat ? cat.name : key.startsWith('name:') ? key.slice(5) : 'Box';
  const st = boxStyle(name, cat?.order);
  const list = D.expensesIn(per.from, per.to).filter((e) => D.boxKey(e) === key).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const s = stats(list);
  let filter = params.get('f') || 'all';

  const dateLbl = (d) => (per.p === 'week' ? `${dowShort(d)} ${+d.slice(8)}` : fmtDate(d, { year: false }));
  const exRow = (e) => `<a class="ex-row" href="#/expense/${e.id}">
      <span class="ex-d">${dateLbl(e.date)}</span>
      <i class="dot ${e.mark === 'good' ? 'gd' : e.mark === 'bad' ? 'bd' : 'un'}" title="${e.mark || 'not marked'}"></i>
      <span class="ex-n">${esc(D.expenseName(e))}${e.note && e.where ? `<small>${esc(e.note)}</small>` : ''}</span>
      <b>${money(e.amount)}</b></a>`;

  const listHTML = () => {
    let l = list;
    if (filter === 'card' || filter === 'cash') l = l.filter((e) => e.pay === filter);
    if (filter === 'good' || filter === 'bad') l = l.filter((e) => e.mark === filter);
    if (!l.length) return `<div class="list"><div class="empty">${list.length ? 'Nothing matches this filter.' : `No ${esc(name)} expenses ${per.word}.`}</div></div>`;
    const sec = (title, items) => (items.length ? `<div class="sec-head"><span>${title}</span><b>${money(sum(items, (e) => e.amount))}</b></div><div class="list">${items.map(exRow).join('')}</div>` : '');
    return sec('Card', l.filter((e) => e.pay === 'card')) + sec('Cash', l.filter((e) => e.pay === 'cash')) + sec('Card/Cash not set', l.filter((e) => !e.pay));
  };
  const chip = (v, label, cls = '') => `<button type="button" class="fchip ${cls} ${filter === v ? 'on' : ''}" data-f="${v}">${label}</button>`;

  return {
    title: name, back: `#/boxes?${qs(per)}`, live: true,
    html: `
      <div class="crumb"><a href="#/boxes?${qs(per)}">All boxes</a> › <b>${esc(name)}</b></div>
      ${periodControls(per, `#/box/${encodeURIComponent(key)}`)}
      <div class="card box-sum-light">
        <div class="box-sum-top"><span class="muted">${s.count} expense${s.count === 1 ? '' : 's'}</span><b>${money(s.total)}</b></div>
        ${s.total ? `${splitBar(s, st.fg, '#ece9e1')}<div class="legend" style="color:${st.fg}">${payLegend(s)}</div>
        <div class="legend gb"><span><i class="dot gd"></i>Good ${money(s.good)}</span><span><i class="dot bd"></i>Bad ${money(s.bad)}</span><span><i class="dot un"></i>Not marked ${money(s.total - s.good - s.bad)}</span></div>` : ''}
      </div>
      <div class="fchips">${chip('all', 'All')}${chip('card', 'Card')}${chip('cash', 'Cash')}${chip('good', '<i class="dot gd"></i>Good', 'good')}${chip('bad', '<i class="dot bd"></i>Bad', 'bad')}</div>
      <div id="exList">${listHTML()}</div>
      <p class="note center">Tap an expense to see details, mark it good or bad, or move it to another box.</p>`,
    mount(el) {
      bindPeriod(el, per, `#/box/${encodeURIComponent(key)}`);
      el.addEventListener('click', (e) => {
        const f = e.target.closest('[data-f]');
        if (!f) return;
        filter = f.dataset.f;
        $$('[data-f]', el).forEach((b) => b.classList.toggle('on', b.dataset.f === filter));
        $('#exList', el).innerHTML = listHTML();
      });
    },
  };
}

// Weekly, Monthly and Day views.
import * as db from './db.js';
import * as D from './data.js';
import {
  money, summarize, weekSettlement, jobMath, today, addDays, weekStart, weekOf, weekRange, fmtDate, fmtDayLong,
  dowShort, monthKey, monthStart, addMonths, fmtMonth, sum, TYPE_LABEL, jobMethodLabel, fmtTime, toCents, centsToStr, billDueDate,
} from './calc.js';
import { $, $$, esc, icon, toast, sheet, confirmBox, row } from './ui.js';

const W = (c) => money(c, { whole: true });

/* ---------- shared cards ---------- */
function profitCard(s, set, title = 'Net profit') {
  const tax = Math.max(0, Math.round(s.net * set.taxPct / 100));
  const save = Math.max(0, Math.round(s.net * set.savePct / 100));
  return `<div class="card">
    <h2>${title}</h2>
    <div class="big-num ${s.net >= 0 ? 'good' : 'bad'}" style="color:var(--${s.net >= 0 ? 'good' : 'bad'})">${money(s.net)}</div>
    <div class="muted small" style="margin-bottom:8px">My cuts minus expenses. Parts don't count — they're paid back.</div>
    ${row('Gross jobs total', money(s.gross))}
    ${row('My cuts', money(s.cuts))}
    ${s.cardFees || s.techFees ? `<div class="muted tiny" style="margin:-2px 0 4px">After company fees: card 10% ${money(s.cardFees)} · tech fees ${money(s.techFees)}</div>` : ''}
    ${row('Parts (reimbursed, not profit)', money(s.parts))}
    ${row('Expenses', s.expenses ? '−' + money(s.expenses) : money(0))}
    ${row('NET PROFIT', money(s.net), 'total')}
    ${set.taxOn ? `<div class="row" style="margin-top:10px;background:var(--warn-soft);border-radius:10px;padding:10px 12px;border:0">
      <span style="color:var(--warn)">Suggested tax set-aside (${set.taxPct}%)</span><b style="color:var(--warn)">${money(tax)}</b></div>
      <p class="note">A suggestion only. It is not subtracted from net profit.</p>` : ''}
    ${set.savePct > 0 ? `<div class="row" style="margin-top:8px;border:0"><span>Suggested savings (${set.savePct}%)</span><b><a href="#/savings">${money(save)}</a></b></div>` : ''}
  </div>`;
}

function paymentsCard(s, jobs) {
  const splits = jobs.filter((j) => jobMethodLabel(j) === 'Split').length;
  return `<div class="card">
    <h2>Card vs cash</h2>
    ${row('Card', `${s.card.count} job${s.card.count === 1 ? '' : 's'} · ${money(s.card.amt)}`)}
    ${row('Cash (incl. check, apps)', `${s.cash.count} job${s.cash.count === 1 ? '' : 's'} · ${money(s.cash.amt)}`)}
    ${splits ? `<p class="note">${splits} split job${splits === 1 ? '' : 's'} counted in both.</p>` : ''}
  </div>`;
}

function jobsCard(s) {
  const t = (x) => `${x.count} · ${W(x.gross)} <span class="muted" style="font-weight:500">· cut ${W(x.cut)}</span>`;
  return `<div class="card">
    <h2>Jobs</h2>
    ${row('Total jobs', s.jobCount)}
    ${row('Car Key (40%)', t(s.car))}
    ${row('Non-Car-Key (35%)', t(s.other))}
    ${row('Average per job', s.jobCount ? `${money(s.avgGross)} <span class="muted" style="font-weight:500">· cut ${money(s.avgCut)}</span>` : '—')}
  </div>`;
}

function expenseCats(exps, link = '#/boxes') {
  if (!exps.length) return '';
  const by = new Map();
  for (const e of exps) { const n = D.categoryName(e); by.set(n, (by.get(n) || 0) + e.amount); }
  return `<div class="card"><h2>Expenses by box</h2>${[...by].sort((a, b) => b[1] - a[1]).map(([n, a]) => row(esc(n), money(a))).join('')}<a class="link-btn" href="${link}">Open Expense Boxes ${icon.chevR}</a></div>`;
}

/* ================= WEEKLY ================= */
export function weeklyView({ params }) {
  const t = today();
  const cw = weekStart(t);
  const ws = params.get('w') ? weekStart(params.get('w')) : cw;
  const we = addDays(ws, 7);
  const jobs = D.jobsIn(ws, we), exps = D.expensesIn(ws, we);
  const s = summarize(jobs, exps);
  const set = D.settings();
  const stl = weekSettlement(ws, D.jobs(), D.settlements());
  const miles = sum(D.mileageIn(ws, we), (x) => x.miles);
  const due = stl.due;
  const dueLabel = due > 0 ? 'Company owes me' : due < 0 ? 'I owe company' : 'All square';
  const st = stl.settled;

  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const dayRows = days.map((d) => {
    const dj = jobs.filter((j) => j.date === d), de = exps.filter((e) => e.date === d);
    const ds = summarize(dj, de);
    const z = (v, f = W) => (v ? f(v) : '<span class="zero">–</span>');
    return `<tr class="click ${d === t ? 'today' : ''}" data-day="${d}"><td>${dowShort(d)} ${+d.slice(8)}</td><td>${z(ds.jobCount, (x) => x)}</td><td>${z(ds.gross)}</td><td>${z(ds.cuts)}</td><td>${z(ds.expenses)}</td><td>${ds.jobCount || ds.expenses ? W(ds.net) : '<span class="zero">–</span>'}</td></tr>`;
  }).join('');

  const settleHTML = `<div class="card settle-card">
    <h2>Weekly settlement</h2>
    <div style="font-weight:650">${dueLabel}</div>
    <div class="big-num ${due >= 0 ? 'good' : 'warn'}">${money(Math.abs(due))}</div>
    <div style="margin-top:8px">
      ${row('My cut on card payments', '+' + money(s.cardCut))}
      ${row('Parts to be reimbursed', '+' + money(s.cardParts))}
      ${row('Company’s share of cash I’m holding', '−' + money(s.cashCompany))}
      ${stl.carryIn ? row(`Carried over from earlier weeks`, money(stl.carryIn, { sign: true })) : ''}
      ${row(dueLabel, money(Math.abs(due)), 'total')}
    </div>
    ${s.cashParts ? `<p class="note">Parts on cash jobs (${money(s.cashParts)}) are already paid back from the cash you’re holding.</p>` : ''}
    <div class="row" style="margin-top:6px"><span>Card money collected by company</span><b>${money(s.card.amt)}</b></div>
    <div class="row"><span>Cash I’m holding</span><b>${money(s.cash.amt)}</b></div>
    ${st ? `<div style="margin-top:12px;padding:12px;border-radius:12px;background:var(--good-soft)">
        <b class="good">${icon.check} Settled ${st.date ? fmtDate(st.date, { year: false }) : ''}</b>
        <div class="small">${st.actual > 0 ? `Company paid me ${money(st.actual)}` : st.actual < 0 ? `I paid company ${money(-st.actual)}` : 'Nothing exchanged'}${st.note ? ` · ${esc(st.note)}` : ''}</div>
        ${stl.carryOut ? `<div class="small" style="margin-top:4px;color:var(--warn)">Difference of ${money(Math.abs(stl.carryOut))} carried to next week (${stl.carryOut > 0 ? 'company still owes me' : 'I still owe company'}).</div>` : ''}
      </div>
      <div class="btn-row"><button class="btn" data-act="settle">Edit settlement</button><button class="btn btn-danger" data-act="unsettle">Undo</button></div>`
      : ws <= cw ? `<button class="btn btn-primary" style="margin-top:14px" data-act="settle">${icon.check} Mark week as settled</button>` : ''}
  </div>`;

  return {
    title: 'Weekly', live: true,
    html: `
      <div class="nav-bar">
        <a class="arrow" href="#/weekly?w=${addDays(ws, -7)}" aria-label="Previous week">${icon.chevL}</a>
        <div class="week-head center" style="margin:0"><h2>${weekOf(ws)}</h2><div class="muted">${weekRange(ws)}</div></div>
        <a class="arrow" href="#/weekly?w=${addDays(ws, 7)}" aria-label="Next week">${icon.chevR}</a>
      </div>
      ${ws !== cw ? `<div class="center"><a class="link-btn" href="#/weekly">Go to this week</a></div>` : '<div style="height:8px"></div>'}
      ${settleHTML}
      ${profitCard(s, set)}
      ${paymentsCard(s, jobs)}
      ${jobsCard(s)}
      <div class="card"><h2>Daily breakdown</h2>
        <table class="tbl"><thead><tr><th>Day</th><th>Jobs</th><th>Gross</th><th>Cut</th><th>Exp.</th><th>Net</th></tr></thead>
        <tbody>${dayRows}<tr class="sum"><td>Total</td><td>${s.jobCount}</td><td>${W(s.gross)}</td><td>${W(s.cuts)}</td><td>${W(s.expenses)}</td><td>${W(s.net)}</td></tr></tbody></table>
        <p class="note">Tap a day to see and edit its entries.</p></div>
      ${expenseCats(exps, `#/boxes?p=week&d=${ws}`)}
      <div class="card"><h2>Mileage</h2>${row('Miles this week', `${miles.toLocaleString('en-US', { maximumFractionDigits: 1 })} mi`)}${row('Est. deduction', money(Math.round(miles * set.mileRate * 100)))}</div>`,
    mount(el) {
      el.addEventListener('click', async (e) => {
        const d = e.target.closest('[data-day]');
        if (d) { location.hash = `#/day/${d.dataset.day}`; return; }
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'settle') settleSheet(ws, stl);
        if (act === 'unsettle' && await confirmBox({ title: 'Undo this settlement?', message: 'The week will show as unsettled again.', ok: 'Undo settlement' })) {
          await db.remove(`st:${ws}`); toast('Settlement removed');
        }
      });
    },
  };
}

function settleSheet(ws, stl) {
  const ex = stl.settled;
  const due = stl.due;
  let dir = ex ? (ex.actual < 0 ? 'company' : 'me') : due < 0 ? 'company' : 'me';
  const amt = ex ? Math.abs(ex.actual) : Math.abs(due);
  sheet(`
    <h2 class="sheet-title">Settle ${weekOf(ws)}</h2>
    <p class="muted" style="margin-top:0">The app calculated: <b>${due > 0 ? 'Company owes me' : due < 0 ? 'I owe company' : 'All square'} ${money(Math.abs(due))}</b>. Enter what actually changed hands. Any difference carries to next week.</p>
    <div class="seg" data-group="dir">
      <button type="button" class="${dir === 'me' ? 'on' : ''}" data-v="me">Company paid me</button>
      <button type="button" class="${dir === 'company' ? 'on' : ''}" data-v="company">I paid company</button></div>
    <div class="grid2">
      <label class="field"><span>Amount</span><input class="input" id="sAmt" inputmode="decimal" value="${centsToStr(amt) || '0'}"></label>
      <label class="field"><span>Date</span><input class="input" type="date" id="sDate" value="${ex?.date || today()}"></label>
    </div>
    <label class="field"><span>Note (optional)</span><input class="input" id="sNote" value="${esc(ex?.note || '')}" autocomplete="off"></label>
    <div class="btn-row"><button class="btn" data-a="cancel">Cancel</button><button class="btn btn-primary" data-a="save">Save</button></div>`, {
    onMount(el, close) {
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-group="dir"] button');
        if (b) { dir = b.dataset.v; $$('[data-group="dir"] button', el).forEach((x) => x.classList.toggle('on', x === b)); return; }
        const a = e.target.closest('[data-a]')?.dataset.a;
        if (a === 'cancel') close();
        if (a === 'save') {
          const v = toCents($('#sAmt', el).value.replace(/[$,]/g, ''));
          const rec = { week: ws, calc: due, actual: dir === 'me' ? v : -v, date: $('#sDate', el).value || today(), note: $('#sNote', el).value.trim() };
          close();
          await db.put('settlement', `st:${ws}`, rec);
          toast('Week marked as settled');
        }
      });
    },
  });
}

/* ================= MONTHLY ================= */
export function monthlyView({ params }) {
  const cur = monthKey(today());
  const m = params.get('m') || cur;
  const from = monthStart(m), to = monthStart(addMonths(m, 1));
  const jobs = D.jobsIn(from, to), exps = D.expensesIn(from, to);
  const s = summarize(jobs, exps);
  const set = D.settings();
  const bills = D.bills().filter((b) => b.active !== false);
  const billsTotal = sum(bills, (b) => b.amount);
  const billsPaid = sum(bills.filter((b) => D.billPaid(b.id, m)), (b) => b.amount);
  const oneoffs = sum(D.oneoffsIn(from, to), (x) => x.amount);
  const miles = sum(D.mileageIn(from, to), (x) => x.miles);
  const left = s.net - billsTotal - oneoffs;

  // Week-by-week (Mon–Sun weeks that touch this month; only days inside the month are counted)
  const weeks = [];
  for (let ws = weekStart(from); ws < to; ws = addDays(ws, 7)) {
    const a = ws < from ? from : ws;
    const we = addDays(ws, 7);
    const b = we > to ? to : we;
    const ws_ = summarize(D.jobsIn(a, b), D.expensesIn(a, b));
    weeks.push({ ws, partial: a !== ws || b !== we, s: ws_ });
  }

  return {
    title: 'Monthly', live: true,
    html: `
      <div class="nav-bar">
        <a class="arrow" href="#/monthly?m=${addMonths(m, -1)}" aria-label="Previous month">${icon.chevL}</a>
        <div class="week-head center" style="margin:0"><h2>${fmtMonth(m)}</h2><div class="muted">${s.jobCount} job${s.jobCount === 1 ? '' : 's'}</div></div>
        <a class="arrow" href="#/monthly?m=${addMonths(m, 1)}" aria-label="Next month">${icon.chevR}</a>
      </div>
      ${m !== cur ? `<div class="center"><a class="link-btn" href="#/monthly">Go to this month</a></div>` : '<div style="height:8px"></div>'}
      ${profitCard(s, set)}
      <div class="card"><h2>Income vs expenses by week</h2>${chart(weeks)}</div>
      <div class="card"><h2>Week by week</h2>
        <table class="tbl"><thead><tr><th>Week of</th><th>Jobs</th><th>Gross</th><th>Cut</th><th>Exp.</th><th>Net</th></tr></thead><tbody>
        ${weeks.map((w) => `<tr class="click" data-week="${w.ws}"><td>${fmtDate(w.ws, { year: false })}${w.partial ? '*' : ''}</td><td>${w.s.jobCount}</td><td>${W(w.s.gross)}</td><td>${W(w.s.cuts)}</td><td>${W(w.s.expenses)}</td><td>${W(w.s.net)}</td></tr>`).join('')}
        </tbody></table>
        ${weeks.some((w) => w.partial) ? '<p class="note">* Week runs into another month; only this month’s days are counted here.</p>' : ''}</div>
      <div class="card"><h2>Bills &amp; personal spending</h2>
        ${row('Monthly bills (active)', money(billsTotal))}
        ${row('Bills paid', `<span class="good">${money(billsPaid)}</span>`)}
        ${row('Bills unpaid', `<span class="${billsTotal - billsPaid ? 'warn' : ''}">${money(billsTotal - billsPaid)}</span>`)}
        ${row('One-off payments', money(oneoffs))}
        ${row('Left after bills &amp; one-offs', `<span class="${left >= 0 ? 'good' : 'bad'}">${money(left)}</span>`, 'total')}
        <p class="note">Net profit minus all monthly bills and one-off payments. <a href="#/bills?m=${m}">View bills</a></p></div>
      ${paymentsCard(s, jobs)}
      ${jobsCard(s)}
      ${expenseCats(exps, `#/boxes?p=month&d=${m}-01`)}
      <div class="card"><h2>Mileage</h2>${row('Miles this month', `${miles.toLocaleString('en-US', { maximumFractionDigits: 1 })} mi`)}${row('Est. deduction', money(Math.round(miles * set.mileRate * 100)))}</div>`,
    mount(el) {
      el.addEventListener('click', (e) => {
        const w = e.target.closest('[data-week]');
        if (w) location.hash = `#/weekly?w=${w.dataset.week}`;
      });
      bindChart(el);
    },
  };
}

/* Grouped bar chart: my cuts (blue) vs expenses (orange) per week. */
function chart(weeks) {
  const vals = weeks.flatMap((w) => [w.s.cuts, w.s.expenses]);
  const max = Math.max(...vals, 0);
  if (!max) return '<div class="empty" style="padding:12px">No income or expenses this month yet.</div>';
  const step = niceStep(max / 4);
  const top = Math.ceil(max / step) * step;
  const Wd = 380, H = 210, L = 50, R = 6, T = 10, B = 28;
  const pw = Wd - L - R, ph = H - T - B;
  const gw = pw / weeks.length;
  const bw = Math.min(26, (gw - 14) / 2);
  const y = (v) => T + ph - (v / top) * ph;
  const bar = (x, v, color, label) => {
    const h = Math.max(0, (v / top) * ph);
    if (h < 0.5) return `<rect x="${x}" y="${T + ph - 1}" width="${bw}" height="1" fill="${color}" opacity=".5"/>`;
    const r = Math.min(4, h, bw / 2);
    const y0 = T + ph, y1 = y0 - h;
    return `<path d="M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + bw - r} Q${x + bw},${y1} ${x + bw},${y1 + r} V${y0} Z" fill="${color}"/>
      <rect x="${x - 4}" y="${T}" width="${bw + 8}" height="${ph}" fill="transparent" data-tip="${esc(label)}"/>`;
  };
  let grid = '';
  for (let v = 0; v <= top + 0.5; v += step) {
    grid += `<line x1="${L}" x2="${Wd - R}" y1="${y(v)}" y2="${y(v)}" stroke="#e2e6ed" stroke-width="1"/>
      <text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="13" fill="#556070">${W(v)}</text>`;
  }
  const bars = weeks.map((w, i) => {
    const cx = L + gw * i + gw / 2;
    const lbl = fmtDate(w.ws, { year: false });
    return bar(cx - bw - 1, w.s.cuts, 'var(--series-1)', `Week of ${lbl}: my cuts ${money(w.s.cuts)}`)
      + bar(cx + 1, w.s.expenses, 'var(--series-2)', `Week of ${lbl}: expenses ${money(w.s.expenses)}`)
      + `<text x="${cx}" y="${H - 8}" text-anchor="middle" font-size="13" fill="#556070">${lbl}</text>`;
  }).join('');
  return `<div class="chart-legend"><span><i style="background:var(--series-1)"></i>My cuts (income)</span><span><i style="background:var(--series-2)"></i>Expenses</span></div>
    <div class="chart-wrap chart"><svg viewBox="0 0 ${Wd} ${H}" role="img" aria-label="Weekly income versus expenses">${grid}<line x1="${L}" x2="${Wd - R}" y1="${T + ph}" y2="${T + ph}" stroke="#8a93a1"/>${bars}</svg><div class="chart-tip hidden"></div></div>
    <p class="note">Tap a bar to see its amount. Exact numbers are in the table below.</p>`;
}
function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
function bindChart(el) {
  const wrap = $('.chart-wrap', el);
  if (!wrap) return;
  const tip = $('.chart-tip', wrap);
  const show = (e) => {
    const t = e.target.closest('[data-tip]');
    if (!t) { tip.classList.add('hidden'); return; }
    const wr = wrap.getBoundingClientRect(), r = t.getBoundingClientRect();
    tip.textContent = t.dataset.tip;
    tip.classList.remove('hidden');
    const x = Math.min(Math.max(r.left + r.width / 2 - wr.left, 90), wr.width - 90);
    tip.style.left = `${x}px`;
    tip.style.top = `${Math.max(30, r.top - wr.top + 20)}px`;
  };
  wrap.addEventListener('click', show);
  wrap.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') show(e); });
  wrap.addEventListener('pointerleave', () => tip.classList.add('hidden'));
}

/* ================= DAY ================= */
export function dayView({ args }) {
  const d = args[0];
  const jobs = D.jobsOn(d), exps = D.expensesIn(d, addDays(d, 1)), oos = D.oneoffsIn(d, addDays(d, 1));
  const mile = db.get(`mi:${d}`);
  const s = summarize(jobs, exps);
  return {
    title: fmtDate(d, { dow: true, year: false }), back: `#/weekly?w=${weekStart(d)}`, live: true,
    html: `
      <div class="nav-bar">
        <a class="arrow" href="#/day/${addDays(d, -1)}" aria-label="Previous day">${icon.chevL}</a>
        <div class="center"><b>${fmtDayLong(d)}</b><div class="muted small">${weekOf(weekStart(d))}</div></div>
        <a class="arrow" href="#/day/${addDays(d, 1)}" aria-label="Next day">${icon.chevR}</a>
      </div>
      <div class="card">${row('Take-home (my cuts)', money(s.cuts))}${row('Expenses', money(s.expenses))}${row('Net', money(s.net), 'total')}</div>
      <h3 class="section-title">Jobs</h3>
      <div class="list">${jobs.length ? jobs.map((j) => {
        const m = jobMath(j);
        return `<a class="item" href="#/job/${j.id}"><div class="item-main"><div class="item-title">${fmtTime(j.ts)} · ${TYPE_LABEL[j.type]}</div>
          <div class="item-sub">${jobMethodLabel(j)}${m.parts ? ` · parts ${money(m.parts)}` : ''}${j.details?.customer ? ` · ${esc(j.details.customer)}` : ''}</div></div>
          <div class="item-amt">${money(m.total)}<small>cut ${money(m.cut)}</small></div></a>`;
      }).join('') : '<div class="empty">No jobs.</div>'}</div>
      <h3 class="section-title">Expenses</h3>
      <div class="list">${exps.length ? exps.map((e) => `<a class="item" href="#/expense/${e.id}"><div class="item-main"><div class="item-title">${e.mark ? `<i class="dot ${e.mark === 'good' ? 'gd' : 'bd'}"></i>` : ''}${esc(D.expenseName(e))}</div><div class="item-sub">${esc(D.categoryName(e))}${e.pay ? ` · ${e.pay === 'card' ? 'Card' : 'Cash'}` : ''}${e.where && e.note ? ` · ${esc(e.note)}` : ''}</div></div><div class="item-amt">${money(e.amount)}</div></a>`).join('') : '<div class="empty">No expenses.</div>'}</div>
      ${oos.length ? `<h3 class="section-title">One-off payments</h3><div class="list">${oos.map((o) => `<a class="item" href="#/oneoff/${o.id}"><div class="item-main"><div class="item-title">${esc(o.what || o.category)}</div><div class="item-sub">${esc(o.category || '')}</div></div><div class="item-amt">${money(o.amount)}</div></a>`).join('')}</div>` : ''}
      <h3 class="section-title">Mileage</h3>
      <div class="list"><a class="item" href="#/mileage?d=${d}"><div class="item-main"><div class="item-title">${mile ? `${mile.miles} mi` : 'Not logged'}</div>${mile?.note ? `<div class="item-sub">${esc(mile.note)}</div>` : ''}</div><span class="link-btn">${mile ? 'Edit' : 'Add'}</span></a></div>`,
  };
}

export { billDueDate };

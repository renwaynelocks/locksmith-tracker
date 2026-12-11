// Bills (monthly recurring) and Savings goals.
import * as db from './db.js';
import * as D from './data.js';
import {
  money, centsToStr, toCents, today, addDays, fmtDate, monthKey, monthStart, addMonths, fmtMonth,
  billDueDate, ordinal, sum, goalProgress, weekStart, weekOf, summarize,
} from './calc.js';
import { $, $$, esc, go, goBack, icon, toast, confirmBox, AmountPad, row } from './ui.js';

/* ================= BILLS ================= */
export function billsView({ params }) {
  const cur = monthKey(today());
  const m = params.get('m') || cur;
  const all = D.bills();
  const active = all.filter((b) => b.active !== false);
  const total = sum(active, (b) => b.amount);
  const isPaid = (b) => !!D.billPaid(b.id, m);
  const paidAmt = sum(active.filter(isPaid), (b) => b.amount);
  const t = today();
  const soon = m === cur
    ? active.filter((b) => !isPaid(b) && billDueDate(m, b.dueDay) <= addDays(t, 7)).sort((a, b) => a.dueDay - b.dueDay)
    : [];

  const billRow = (b) => {
    const due = billDueDate(m, b.dueDay);
    const paid = isPaid(b);
    const paused = b.active === false;
    const late = !paid && !paused && due < t;
    return `<div class="item ${paused ? 'dim' : ''}">
      ${paused ? '<span class="check" style="opacity:.4"></span>' : `<button class="check ${paid ? 'on' : ''}" data-paid="${b.id}" aria-label="${paid ? 'Mark unpaid' : 'Mark paid'}">${icon.check}</button>`}
      <a class="item-main" href="#/bill/${b.id}" style="color:inherit">
        <div class="item-title">${esc(b.name)}</div>
        <div class="item-sub">${paused ? 'Paused' : `Due ${fmtDate(due, { year: false })}`} · ${esc(b.category || '')}</div></a>
      <a class="item-amt" href="#/bill/${b.id}" style="color:inherit">${money(b.amount)}
        <small>${paused ? '<span class="pill">Paused</span>' : paid ? '<span class="pill good">Paid</span>' : late ? '<span class="pill bad">Late</span>' : '<span class="pill">Unpaid</span>'}</small></a>
    </div>`;
  };

  return {
    title: 'Bills', back: '#/', live: true,
    html: `
      <div class="nav-bar">
        <a class="arrow" href="#/bills?m=${addMonths(m, -1)}" aria-label="Previous month">${icon.chevL}</a>
        <div class="center"><b>${fmtMonth(m)}</b>${m !== cur ? `<div><a class="link-btn" href="#/bills" style="min-height:30px">This month</a></div>` : ''}</div>
        <a class="arrow" href="#/bills?m=${addMonths(m, 1)}" aria-label="Next month">${icon.chevR}</a>
      </div>
      <div class="card">
        ${row('Total monthly bills', money(total))}
        ${row('Paid this month', `<span class="good">${money(paidAmt)}</span>`)}
        ${row('Still to pay', `<span class="${total - paidAmt ? 'warn' : ''}">${money(total - paidAmt)}</span>`)}
      </div>
      ${soon.length ? `<h3 class="section-title">Due soon (next 7 days)</h3><div class="list">${soon.map(billRow).join('')}</div>` : ''}
      <h3 class="section-title">All bills</h3>
      <div class="list">${all.length ? all.map(billRow).join('') : '<div class="empty">No bills yet. Add your rent, phone, insurance and so on.</div>'}</div>
      <a class="btn btn-primary" href="#/bill/new">${icon.plus} Add a bill</a>
      <p class="note center">Tap the circle to mark a bill paid for ${fmtMonth(m)}. Tap a bill to edit or pause it.</p>`,
    mount(el) {
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-paid]');
        if (!b) return;
        const id = `bp:${b.dataset.paid}:${m}`;
        if (db.get(id)) { await db.remove(id); toast('Marked unpaid'); }
        else { await db.put('billpay', id, { billId: b.dataset.paid, month: m, paidOn: today() }); toast('Marked paid'); }
      });
    },
  };
}

export function billFormView({ args }) {
  const id = args[0] === 'new' ? null : args[0];
  const ex = id ? db.get(id) : null;
  if (id && !ex) return { title: 'Not found', back: '#/bills', html: '<div class="card empty">This bill was deleted.</div>' };
  let cat = ex?.category || 'Rent';
  let active = ex ? ex.active !== false : true;
  const cats = [...new Set([...D.BILL_CATEGORIES, ...D.bills().map((b) => b.category).filter(Boolean)])];
  return {
    title: ex ? 'Edit Bill' : 'Add Bill', back: '#/bills', tabs: false,
    html: `<form id="billForm" autocomplete="off" onsubmit="return false">
      <label class="field"><span>Name</span><input class="input" id="name" value="${esc(ex?.name || '')}" placeholder="e.g. Rent, Verizon, Geico" autocapitalize="words"></label>
      <div class="grid2">
        <label class="field"><span>Amount</span><input class="input" id="amount" inputmode="decimal" value="${ex ? centsToStr(ex.amount) : ''}" placeholder="0.00"></label>
        <label class="field"><span>Due day of month</span><select class="input" id="due">${Array.from({ length: 31 }, (_, i) => i + 1).map((d) => `<option value="${d}" ${d === (ex?.dueDay || 1) ? 'selected' : ''}>${ordinal(d)}</option>`).join('')}</select></label>
      </div>
      <label class="field"><span>Category</span></label>
      <div class="chips" id="cats">${cats.map((c) => `<button type="button" class="chip ${c === cat ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <label class="field"><span>Or type a category</span><input class="input" id="customCat" placeholder="Custom category" autocapitalize="words"></label>
      <div class="card toggle-row" style="padding:4px 16px"><span><b>Active</b><br><small class="muted">Turn off to pause this bill</small></span><button type="button" class="switch ${active ? 'on' : ''}" id="active" aria-label="Active"></button></div>
      <button type="button" class="btn btn-primary btn-big" data-act="save">${ex ? 'Save changes' : 'Add bill'}</button>
      ${ex ? `<div class="btn-row" style="grid-template-columns:1fr"><button type="button" class="btn btn-danger" data-act="delete">${icon.trash} Delete bill</button></div>` : ''}
    </form>`,
    mount(el) {
      el.addEventListener('click', async (e) => {
        const c = e.target.closest('[data-cat]');
        if (c) { cat = c.dataset.cat; $('#customCat', el).value = ''; $$('[data-cat]', el).forEach((b) => b.classList.toggle('on', b.dataset.cat === cat)); return; }
        if (e.target.closest('#active')) { active = !active; $('#active', el).classList.toggle('on', active); return; }
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'save') {
          const name = $('#name', el).value.trim();
          const amount = toCents($('#amount', el).value.replace(/[$,]/g, ''));
          if (!name) { toast('Enter a name'); return; }
          if (!amount) { toast('Enter the amount'); return; }
          const custom = $('#customCat', el).value.trim();
          await db.put('bill', ex?.id, { name, amount, dueDay: +$('#due', el).value, category: custom || cat, active });
          toast(ex ? 'Bill updated' : 'Bill added');
          go('#/bills', true);
        }
        if (act === 'delete' && await confirmBox({ title: `Delete “${ex.name}”?`, message: 'Its paid/unpaid history is removed too.' })) {
          for (const r of db.list('billpay').filter((p) => p.billId === ex.id)) await db.remove(r.id);
          await db.remove(ex.id); toast('Bill deleted'); go('#/bills', true);
        }
      });
    },
  };
}

/* ================= SAVINGS ================= */
function fmtReach(p) {
  if (p.reachDate === 'done') return '<span class="good">Goal reached!</span>';
  if (!p.reachDate) return 'Add contributions to see an estimate';
  return `Est. reach ${fmtDate(p.reachDate)} at ${money(p.perWeek)}/week`;
}

export function savingsView() {
  const s = D.settings();
  const ws = weekStart(today());
  const lastWs = addDays(ws, -7);
  const net = (w) => summarize(D.jobsIn(w, addDays(w, 7)), D.expensesIn(w, addDays(w, 7))).net;
  const nThis = net(ws), nLast = net(lastWs);
  const goals = D.goals();
  const totalSaved = sum(goals, (g) => sum(D.contributions(g.id), (c) => c.amount));
  return {
    title: 'Savings', live: true,
    html: `
      ${s.savePct > 0 ? `<div class="card">
        <h2>Suggested weekly savings · ${s.savePct}% of net profit</h2>
        <div class="week-head" style="margin:0 0 4px"><div class="muted small">${weekOf(ws)} (so far)</div></div>
        <div class="big-num good">${money(Math.max(0, Math.round(nThis * s.savePct / 100)))}</div>
        <p class="note">Last week (${weekOf(lastWs).replace('Week of ', '')}): ${money(Math.max(0, Math.round(nLast * s.savePct / 100)))} of ${money(nLast)} net profit. <a href="#/settings">Change %</a></p>
      </div>` : ''}
      <div class="card">${row('Total saved across goals', `<span class="good">${money(totalSaved)}</span>`)}</div>
      ${goals.map((g) => {
        const p = goalProgress(g, D.contributions(g.id));
        return `<a class="card" href="#/goal/${g.id}" style="display:block;color:inherit">
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px"><h3>${esc(g.name)}</h3><b class="num">${Math.floor(p.pct)}%</b></div>
          <div class="bar-track"><div class="bar-fill" style="width:${p.pct}%"></div></div>
          <div class="num"><b>${money(p.saved)}</b> <span class="muted">of ${money(g.target)}</span></div>
          <div class="muted small">${fmtReach(p)}${g.targetDate ? ` · Target ${fmtDate(g.targetDate)}` : ''}</div>
        </a>`;
      }).join('') || '<div class="card empty">No goals yet. Add one, like an Emergency Fund or a KESS3 tuning tool.</div>'}
      <a class="btn btn-primary" href="#/goal/new">${icon.plus} Add a goal</a>`,
  };
}

export function goalView({ args }) {
  const g = db.get(args[0]);
  if (!g) return { title: 'Not found', back: '#/savings', html: '<div class="card empty">This goal was deleted.</div>' };
  const cs = D.contributions(g.id);
  const p = goalProgress(g, cs);
  return {
    title: g.name, back: '#/savings', live: true,
    html: `
      <div class="card">
        <div class="big-num good">${money(p.saved)}</div>
        <div class="muted">of ${money(g.target)} · ${Math.floor(p.pct)}% complete</div>
        <div class="bar-track"><div class="bar-fill" style="width:${p.pct}%"></div></div>
        ${row('Still to go', money(p.remaining))}
        ${row('Your pace', p.perWeek ? `${money(p.perWeek)}/week` : '—')}
        ${row('Estimated reach date', p.reachDate === 'done' ? '<span class="good">Reached</span>' : p.reachDate ? fmtDate(p.reachDate) : '—')}
        ${g.targetDate ? row('Target date', fmtDate(g.targetDate)) : ''}
        ${p.neededPerWeek ? row('Needed to hit target date', `${money(p.neededPerWeek)}/week`) : ''}
      </div>
      <a class="btn btn-primary btn-big" href="#/contrib/new?g=${g.id}">${icon.plus} Add contribution</a>
      <h3 class="section-title">Contributions</h3>
      <div class="list">${cs.length ? [...cs].reverse().map((c) => `
        <a class="item" href="#/contrib/${c.id}"><div class="item-main"><div class="item-title">${fmtDate(c.date, { dow: true })}</div>${c.note ? `<div class="item-sub">${esc(c.note)}</div>` : ''}</div>
        <div class="item-amt ${c.amount < 0 ? 'bad' : ''}">${money(c.amount, { sign: true })}</div></a>`).join('') : '<div class="empty">No contributions yet.</div>'}</div>
      <a class="btn" href="#/goal/${g.id}/edit">${icon.edit} Edit goal</a>`,
  };
}

export function goalFormView({ args }) {
  const id = args[0] === 'new' ? null : args[0];
  const ex = id ? db.get(id) : null;
  if (id && !ex) return { title: 'Not found', back: '#/savings', html: '<div class="card empty">This goal was deleted.</div>' };
  const ideas = ['Business Fund', 'Emergency Fund', 'KESS3 tuning tool'];
  return {
    title: ex ? 'Edit Goal' : 'New Goal', back: ex ? `#/goal/${ex.id}` : '#/savings', tabs: false,
    html: `<form id="gForm" autocomplete="off" onsubmit="return false">
      ${ex ? '' : `<div class="chips">${ideas.map((i) => `<button type="button" class="chip" data-idea="${i}">${i}</button>`).join('')}</div>`}
      <label class="field"><span>Goal name</span><input class="input" id="name" value="${esc(ex?.name || '')}" autocapitalize="words"></label>
      <label class="field"><span>Target amount</span><input class="input" id="target" inputmode="decimal" value="${ex ? centsToStr(ex.target) : ''}" placeholder="0.00"></label>
      <label class="field"><span>Target date (optional)</span><input class="input" type="date" id="tdate" value="${ex?.targetDate || ''}"></label>
      <button type="button" class="btn btn-primary btn-big" data-act="save">${ex ? 'Save changes' : 'Create goal'}</button>
      ${ex ? `<div class="btn-row" style="grid-template-columns:1fr"><button type="button" class="btn btn-danger" data-act="delete">${icon.trash} Delete goal</button></div>` : ''}
    </form>`,
    mount(el) {
      el.addEventListener('click', async (e) => {
        const idea = e.target.closest('[data-idea]');
        if (idea) { $('#name', el).value = idea.dataset.idea; $('#target', el).focus(); return; }
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'save') {
          const name = $('#name', el).value.trim();
          const target = toCents($('#target', el).value.replace(/[$,]/g, ''));
          if (!name) { toast('Enter a name'); return; }
          if (!target) { toast('Enter a target amount'); return; }
          const gid = await db.put('goal', ex?.id, { name, target, targetDate: $('#tdate', el).value || null, created: ex?.created || new Date().toISOString() });
          toast(ex ? 'Goal updated' : 'Goal created');
          go(`#/goal/${gid}`, true);
        }
        if (act === 'delete' && await confirmBox({ title: `Delete “${ex.name}”?`, message: 'Its contributions are deleted too.' })) {
          for (const c of D.contributions(ex.id)) await db.remove(c.id);
          await db.remove(ex.id); toast('Goal deleted'); go('#/savings', true);
        }
      });
    },
  };
}

export function contribView({ args, params }) {
  const id = args[0] === 'new' ? null : args[0];
  const ex = id ? db.get(id) : null;
  const goalId = ex?.goalId || params.get('g');
  const g = goalId && db.get(goalId);
  if (!g) return { title: 'Not found', back: '#/savings', html: '<div class="card empty">Goal not found.</div>' };
  let withdraw = !!(ex && ex.amount < 0);
  const pad = new AmountPad({ amount: { label: 'Amount', value: ex ? centsToStr(Math.abs(ex.amount)) : '' } }, 'amount');
  return {
    title: ex ? 'Edit Contribution' : `Add to ${g.name}`, back: `#/goal/${g.id}`, tabs: false, wide: true,
    html: `<div class="form-entry" id="cForm">
      <div>
        <div class="seg" data-group="dir">
          <button type="button" class="${withdraw ? '' : 'on'}" data-v="add">Add money</button>
          <button type="button" class="${withdraw ? 'on' : ''}" data-v="take">Take out</button></div>
        ${pad.field('amount')}
        <div class="grid2" style="grid-template-columns:1fr 1.4fr">
          <label class="field"><span>Date</span><input class="input" type="date" id="date" value="${ex?.date || today()}"></label>
          <label class="field"><span>Note (optional)</span><input class="input" id="note" value="${esc(ex?.note || '')}" autocomplete="off"></label>
        </div>
      </div>
      <div class="pad-col">${pad.pad()}
        <button class="btn btn-primary btn-big" data-act="save">${ex ? 'Save changes' : 'Save'}</button>
        ${ex ? `<div class="btn-row" style="grid-template-columns:1fr"><button class="btn btn-danger" data-act="delete">${icon.trash} Delete</button></div>` : ''}
      </div></div>`,
    mount(el) {
      const root = $('#cForm', el);
      pad.bind(root);
      root.addEventListener('click', async (e) => {
        const d = e.target.closest('[data-group="dir"] button');
        if (d) { withdraw = d.dataset.v === 'take'; $$('[data-group="dir"] button', root).forEach((b) => b.classList.toggle('on', b === d)); return; }
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'save') {
          const a = pad.cents('amount');
          if (!a) { toast('Enter the amount'); return; }
          await db.put('contrib', ex?.id, { goalId: g.id, amount: withdraw ? -a : a, date: $('#date', root).value || today(), note: $('#note', root).value.trim() });
          toast(withdraw ? `Took out ${money(a)}` : `Added ${money(a)} to ${g.name}`);
          go(`#/goal/${g.id}`, true);
        }
        if (act === 'delete' && await confirmBox({ title: 'Delete this contribution?' })) {
          await db.remove(ex.id); toast('Deleted'); go(`#/goal/${g.id}`, true);
        }
      });
    },
  };
}

export { goBack };

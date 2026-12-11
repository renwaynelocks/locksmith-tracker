// Quick-entry screens: Log Job, Log Expense, End-of-Day, Mileage, One-Off.
import * as db from './db.js';
import * as D from './data.js';
import {
  RATES, TYPE_LABEL, jobMath, money, centsToStr, toCents, today, ymd, addDays, fmtDayLong, fmtDate,
  fmtTime, jobMethodLabel, weekStart, monthKey, monthStart, addMonths, sum, weekOf,
} from './calc.js';
import { $, $$, esc, go, goBack, icon, toast, sheet, confirmBox, seg, AmountPad, row } from './ui.js';

const notFound = (back = '#/') => ({ title: 'Not found', back, html: `<div class="card empty">This entry was deleted.</div>` });

function localDT(iso) {
  const d = new Date(iso);
  return `${ymd(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/* ================= LOG JOB ================= */
export function jobView({ args }) {
  const id = args[0];
  const ex = id ? db.get(id) : null;
  if (id && !ex) return notFound();
  const m0 = ex ? jobMath(ex) : null;
  const isSplit = !!(m0 && m0.card && m0.cash);
  const st = {
    type: ex?.type || 'car',
    split: isSplit,
    method: ex ? (m0.cash && !m0.card ? 'cash' : 'card') : 'card',
    partsOn: !!(ex && ex.parts > 0),
    dt: ex ? localDT(ex.ts) : null,
  };
  const pad = new AmountPad({
    total: { label: 'Total charged', value: ex && !isSplit ? centsToStr(m0.total) : '' },
    card: { label: 'Card portion', value: isSplit ? centsToStr(m0.card) : '' },
    cash: { label: 'Cash portion', value: isSplit ? centsToStr(m0.cash) : '' },
    parts: { label: 'Parts cost', value: ex?.parts ? centsToStr(ex.parts) : '' },
  }, isSplit ? 'card' : 'total');

  const draft = () => {
    const payments = st.split
      ? [{ m: 'card', a: pad.cents('card') }, { m: 'cash', a: pad.cents('cash') }].filter((p) => p.a > 0)
      : [{ m: st.method, a: pad.cents('total') }].filter((p) => p.a > 0);
    const keepRate = ex && ex.type === st.type && ex.rate != null;
    return { type: st.type, rate: keepRate ? ex.rate : RATES[st.type], payments, parts: st.partsOn ? pad.cents('parts') : 0 };
  };

  const previewHTML = () => {
    const d = draft();
    const m = jobMath(d);
    if (!m.total) return `<div class="preview"><span>Enter the amount to see your cut</span></div>`;
    return `<div class="preview"><span>Your cut <b>${money(m.cut)}</b></span>${m.parts ? `<span>Parts back ${money(m.parts)}</span>` : ''}<span>Company ${money(m.company)}</span></div>`;
  };

  const formHTML = () => `
    <div class="form-entry">
      <div>
        ${seg('type', [['car', 'Car Key', '40%'], ['other', 'Non-Car-Key', '35%']], st.type, 'big')}
        ${seg('method', [['card', 'Card'], ['cash', 'Cash', 'check · Zelle · apps'], ['split', 'Split', 'card + cash']], st.split ? 'split' : st.method, 'big method3')}
        ${st.split
          ? `<div class="split-grid">${pad.field('card', 'small-amt')}${pad.field('cash', 'small-amt')}</div>
             <div class="row" style="margin:-6px 4px 4px;padding:2px 0"><span>Total charged</span><b id="splitTotal">${money(pad.cents('card') + pad.cents('cash'))}</b></div>`
          : pad.field('total')}
        <div class="parts-row ${st.partsOn ? 'on' : ''}"><b>${st.partsOn ? 'Parts' : 'Parts bought?'}</b>
          ${seg('parts', [['no', 'No'], ['yes', 'Yes']], st.partsOn ? 'yes' : 'no', 'seg-yn')}
          ${st.partsOn ? pad.field('parts', 'inline-amt') : ''}
        </div>
        ${ex ? `
          <label class="field" style="margin-top:6px"><span>Date &amp; time</span>
            <input class="input" type="datetime-local" id="jobDt" value="${st.dt}"></label>` : ''}
        <div id="preview">${previewHTML()}</div>
      </div>
      <div class="pad-col">
        ${pad.pad()}
        <button class="btn btn-primary btn-big" data-act="save" id="saveBtn">${ex ? 'Save changes' : 'Save job'}</button>
        ${ex ? `
          <div class="btn-row">
            <a class="btn" href="#/eod/${ex.id}">Job details</a>
            <button class="btn btn-danger" data-act="delete">${icon.trash} Delete</button>
          </div>` : ''}
      </div>
    </div>`;

  // Switch between one payment and a card + cash split, carrying the amount over.
  const toggleSplit = (toMethod) => {
    if (st.split) {
      const t = pad.cents('card') + pad.cents('cash');
      pad.fields.total.value = centsToStr(t);
      st.method = toMethod || (pad.cents('cash') > pad.cents('card') ? 'cash' : 'card');
      st.split = false; pad.active = 'total';
    } else {
      const t = pad.get('total');
      pad.fields.card.value = st.method === 'card' ? t : '';
      pad.fields.cash.value = st.method === 'cash' ? t : '';
      st.split = true;
      pad.active = t ? (st.method === 'card' ? 'cash' : 'card') : 'card';
    }
  };

  let root;
  const draw = () => { root.innerHTML = formHTML(); pad.refresh(); updateSave(); };
  const updateSave = () => { const b = $('#saveBtn', root); if (b) b.disabled = !draft().payments.length; };
  pad.onChange = () => {
    $('#preview', root).innerHTML = previewHTML();
    const stEl = $('#splitTotal', root);
    if (stEl) stEl.textContent = money(pad.cents('card') + pad.cents('cash'));
    updateSave();
  };

  const showConfirm = (newId, data) => {
    const m = jobMath(data);
    const flow = m.owed >= 0
      ? `Company owes you <b>${money(m.owed)}</b> for this job`
      : `You're holding ${money(m.cash)} · you owe company <b>${money(-m.owed)}</b>`;
    sheet(`
      <div class="confirm-big">
        <div class="tick">${icon.check}</div>
        <div class="muted">${TYPE_LABEL[data.type]} · ${jobMethodLabel(data)} · ${money(m.total)}</div>
        <div class="cut">${money(m.cut)}</div>
        <div style="font-weight:600">your cut${m.parts ? ` &nbsp;+ ${money(m.parts)} parts reimbursed` : ''}</div>
        <p class="muted small" style="margin:10px 0 0">${flow}</p>
      </div>
      <button class="btn btn-primary btn-big" data-a="done" style="margin-top:18px">Done</button>
      <div class="btn-row">
        <button class="btn" data-a="undo">Undo</button>
        <button class="btn" data-a="another">Log another</button>
      </div>`, {
      onMount(el, close) {
        el.addEventListener('click', async (e) => {
          const a = e.target.closest('[data-a]')?.dataset.a;
          if (!a) return;
          close();
          if (a === 'done') go('#/', true);
          if (a === 'undo') { await db.remove(newId); toast('Job removed — fix it and save again'); }
          if (a === 'another') {
            st.type = 'car'; st.method = 'card'; st.split = false; st.partsOn = false;
            for (const k of ['total', 'card', 'cash', 'parts']) pad.fields[k].value = '';
            pad.active = 'total'; draw();
          }
        });
      },
    });
  };

  const save = async () => {
    const d = draft();
    if (!d.payments.length) { toast('Enter the amount charged'); return; }
    if (st.partsOn && !d.parts) { toast('Enter the parts cost, or tap No'); pad.setActive('parts'); return; }
    if (d.parts > sum(d.payments, (p) => p.a)) { toast('Parts cost is more than the job total'); return; }
    let ts = ex?.ts || new Date().toISOString();
    if (ex) {
      const v = $('#jobDt', root)?.value;
      if (v && v !== st.dt) ts = new Date(v).toISOString();
    }
    const data = { ...(ex || {}), ...d, ts, date: ymd(new Date(ts)) };
    const newId = await db.put('job', ex?.id, data);
    if (ex) { toast('Job updated'); goBack(); } else showConfirm(newId, data);
  };

  return {
    title: ex ? 'Edit Job' : 'Log Job', back: ex ? null : '#/', tabs: false, wide: true,
    html: '<div id="jobForm"></div>',
    mount(el) {
      root = $('#jobForm', el);
      pad.bind(root);
      draw();
      root.addEventListener('click', async (e) => {
        const g = e.target.closest('[data-group] button');
        if (g) {
          const group = g.parentElement.dataset.group, v = g.dataset.v;
          if (group === 'type') st.type = v;
          if (group === 'method') {
            if (v === 'split') { if (!st.split) toggleSplit(); }
            else { if (st.split) toggleSplit(v); st.method = v; }
          }
          if (group === 'parts') { st.partsOn = v === 'yes'; pad.active = st.partsOn ? 'parts' : (st.split ? 'card' : 'total'); }
          if (ex) st.dt = $('#jobDt', root)?.value || st.dt;
          draw(); return;
        }
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'save') save();
        if (act === 'delete') {
          if (await confirmBox({ title: 'Delete this job?', message: 'This removes it from all totals.' })) {
            await db.remove(ex.id); toast('Job deleted'); goBack();
          }
        }
      });
    },
  };
}

/* ================= LOG EXPENSE ================= */
export function expenseView({ args }) {
  const id = args[0];
  const ex = id ? db.get(id) : null;
  if (id && !ex) return notFound();
  const cats = D.categories();
  let catId = ex?.catId || localStorage.getItem('lt_lastCat') || cats[0]?.id;
  if (!ex && !cats.find((c) => c.id === catId)) catId = cats[0]?.id;
  const pad = new AmountPad({ amount: { label: 'Amount', value: ex ? centsToStr(ex.amount) : '' } }, 'amount');

  const chipsHTML = () => `
    <div class="chips" id="cats">${cats.map((c) => `<button type="button" class="chip ${c.id === catId ? 'on' : ''}" data-cat="${c.id}">${esc(c.name)}</button>`).join('')}
      <a class="chip add" href="#/categories" style="display:inline-flex;align-items:center">Edit…</a></div>
    <p class="hint ${catName() === 'Parts' ? '' : 'hidden'}" id="partsHint">Parts for a specific job? Log them in <b>Log Job</b> instead so they aren't counted twice.</p>`;
  const catName = () => cats.find((c) => c.id === catId)?.name || ex?.catName || '';

  return {
    title: ex ? 'Edit Expense' : 'Log Expense', back: ex ? null : '#/', tabs: false, wide: true,
    html: `<div class="form-entry" id="expForm">
      <div>
        ${pad.field('amount')}
        ${chipsHTML()}
        <div class="grid2" style="grid-template-columns:1.5fr 1fr">
          <label class="field"><span>Note (optional)</span><input class="input" id="note" value="${esc(ex?.note || '')}" placeholder="e.g. Shell, I-95" autocomplete="off"></label>
          <label class="field"><span>Date</span><input class="input" type="date" id="date" value="${ex?.date || today()}"></label>
        </div>
      </div>
      <div class="pad-col">
        ${pad.pad()}
        <button class="btn btn-primary btn-big" data-act="save">${ex ? 'Save changes' : 'Save expense'}</button>
        ${ex ? `<div class="btn-row" style="grid-template-columns:1fr"><button class="btn btn-danger" data-act="delete">${icon.trash} Delete expense</button></div>` : ''}
      </div></div>`,
    mount(el) {
      const root = $('#expForm', el);
      pad.bind(root);
      root.addEventListener('click', async (e) => {
        const c = e.target.closest('[data-cat]');
        if (c) {
          catId = c.dataset.cat;
          $$('[data-cat]', root).forEach((b) => b.classList.toggle('on', b.dataset.cat === catId));
          $('#partsHint', root).classList.toggle('hidden', catName() !== 'Parts');
          return;
        }
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'save') {
          const amount = pad.cents('amount');
          if (!amount) { toast('Enter the amount'); return; }
          if (!catId && !ex?.catName) { toast('Pick a category'); return; }
          const date = $('#date', root).value || today();
          await db.put('expense', ex?.id, { amount, catId, catName: catName(), note: $('#note', root).value.trim(), date });
          localStorage.setItem('lt_lastCat', catId);
          toast(`Saved ${money(amount)} · ${catName()}`);
          if (ex) goBack(); else go('#/', true);
        }
        if (act === 'delete' && await confirmBox({ title: 'Delete this expense?' })) {
          await db.remove(ex.id); toast('Expense deleted'); goBack();
        }
      });
    },
  };
}

/* ================= END-OF-DAY ================= */
export function eodView({ params }) {
  const d = params.get('d') || today();
  const jobs = D.jobsOn(d);
  const done = jobs.filter((j) => j.done).length;
  const mile = db.get(`mi:${d}`);
  return {
    title: 'End-of-Day Details', back: '#/', live: true,
    html: `
      <div class="nav-bar">
        <a class="arrow" href="#/eod?d=${addDays(d, -1)}" aria-label="Previous day">${icon.chevL}</a>
        <div class="center"><b>${fmtDayLong(d)}</b><div class="muted small">${jobs.length ? `${done} of ${jobs.length} jobs complete` : 'No jobs logged'}</div></div>
        <a class="arrow" href="#/eod?d=${addDays(d, 1)}" aria-label="Next day" ${d >= today() ? 'style="visibility:hidden"' : ''}>${icon.chevR}</a>
      </div>
      ${d !== today() ? `<div class="center" style="margin-bottom:8px"><a class="link-btn" href="#/eod">Back to today</a></div>` : ''}
      <p class="muted small" style="margin:6px 4px 10px">Tap a job to add customer, vehicle, address, job number and notes. Everything is optional.</p>
      <div class="list">${jobs.length ? jobs.map((j) => {
        const m = jobMath(j);
        const dt = j.details || {};
        const veh = [dt.year, dt.make, dt.model].filter(Boolean).join(' ');
        const sub = [dt.customer, veh, dt.jobNo && `#${dt.jobNo}`].filter(Boolean).join(' · ') || `${TYPE_LABEL[j.type]} · ${jobMethodLabel(j)}`;
        return `<a class="item" href="#/eod/${j.id}">
          <span class="check ${j.done ? 'on' : ''}">${icon.check}</span>
          <div class="item-main"><div class="item-title">${fmtTime(j.ts)} · ${money(m.total)}</div><div class="item-sub">${esc(sub)}</div></div>
          ${j.done ? '<span class="pill good">Complete</span>' : '<span class="pill warn">Needs info</span>'}
        </a>`;
      }).join('') : `<div class="empty">No jobs on this day.<br><a class="link-btn" href="#/job">Log a job</a></div>`}</div>
      <a class="btn" href="#/mileage?d=${d}">${icon.road} ${mile ? `Mileage: ${mile.miles} mi — edit` : 'Log mileage for this day'}</a>`,
  };
}

const MAKES = ['Acura', 'Audi', 'BMW', 'Buick', 'Cadillac', 'Chevrolet', 'Chrysler', 'Dodge', 'Fiat', 'Ford', 'Genesis', 'GMC', 'Honda', 'Hyundai', 'Infiniti', 'Jaguar', 'Jeep', 'Kia', 'Land Rover', 'Lexus', 'Lincoln', 'Mazda', 'Mercedes-Benz', 'Mini', 'Mitsubishi', 'Nissan', 'Porsche', 'Ram', 'Subaru', 'Tesla', 'Toyota', 'Volkswagen', 'Volvo'];

export function eodDetailView({ args }) {
  const j = db.get(args[0]);
  if (!j) return notFound('#/eod');
  const dt = j.details || {};
  const m = jobMath(j);
  const f = (k, label, attrs = '') => `<label class="field"><span>${label}</span><input class="input" id="f_${k}" value="${esc(dt[k] || '')}" autocomplete="off" ${attrs}></label>`;
  return {
    title: 'Job Details', back: `#/eod?d=${j.date}`, tabs: false,
    html: `
      <div class="card">
        <div class="row"><span>${fmtDayLong(j.date)} · ${fmtTime(j.ts)}</span><b>${money(m.total)}</b></div>
        <div class="row"><span>${TYPE_LABEL[j.type]} · ${jobMethodLabel(j)}${m.parts ? ` · parts ${money(m.parts)}` : ''}</span><b class="good">cut ${money(m.cut)}</b></div>
        <a class="link-btn" href="#/job/${j.id}">${icon.edit} Edit amounts</a>
      </div>
      <form id="dForm" autocomplete="off">
        ${f('customer', 'Customer name', 'autocapitalize="words"')}
        <label class="field"><span>Vehicle</span>
          <div class="grid3">
            <input class="input" id="f_year" value="${esc(dt.year || '')}" placeholder="Year" inputmode="numeric" maxlength="4">
            <input class="input" id="f_make" value="${esc(dt.make || '')}" placeholder="Make" list="makes" autocapitalize="words">
            <input class="input" id="f_model" value="${esc(dt.model || '')}" placeholder="Model" autocapitalize="words">
          </div></label>
        <datalist id="makes">${MAKES.map((x) => `<option value="${x}">`).join('')}</datalist>
        ${f('address', 'Address', 'autocapitalize="words"')}
        ${f('jobNo', 'Company job number', 'inputmode="text" autocapitalize="characters"')}
        <label class="field"><span>Notes</span><textarea class="input" id="f_notes">${esc(dt.notes || '')}</textarea></label>
        <button type="button" class="btn btn-primary btn-big" data-act="done">${icon.check} Save &amp; mark complete</button>
        <div class="btn-row"><button type="button" class="btn" data-act="save">Save for later</button>
          ${j.done ? '<button type="button" class="btn" data-act="undone">Mark incomplete</button>' : '<a class="btn" href="#/eod?d=' + j.date + '">Cancel</a>'}</div>
      </form>`,
    mount(el) {
      el.addEventListener('click', async (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (!act) return;
        const details = {};
        for (const k of ['customer', 'year', 'make', 'model', 'address', 'jobNo', 'notes']) {
          const v = $(`#f_${k}`, el).value.trim();
          if (v) details[k] = v;
        }
        const done = act === 'done' ? true : act === 'undone' ? false : !!j.done;
        const cur = db.get(j.id) || j;
        await db.put('job', j.id, { ...cur, details, done });
        toast(act === 'done' ? 'Marked complete' : 'Saved');
        const next = D.jobsOn(j.date).find((x) => !x.done && x.id !== j.id);
        if (act === 'done' && next) go(`#/eod/${next.id}`, true);
        else go(`#/eod?d=${j.date}`, true);
      });
    },
  };
}

/* ================= MILEAGE ================= */
export function mileageView({ params }) {
  let d = params.get('d') || today();
  const s = D.settings();
  const pad = new AmountPad({ miles: { label: 'Miles driven', value: '', maxDec: 1, prefix: '', suffix: 'mi' } }, 'miles');
  const load = () => { const e = db.get(`mi:${d}`); pad.fields.miles.value = e ? String(e.miles) : ''; return e; };
  let entry = load();

  const totals = () => {
    const t = today();
    const ws = weekStart(t), mk = monthKey(t), yr = t.slice(0, 4);
    const w = sum(D.mileageIn(ws, addDays(ws, 7)), (x) => x.miles);
    const mo = sum(D.mileageIn(monthStart(mk), monthStart(addMonths(mk, 1))), (x) => x.miles);
    const y = sum(D.mileageIn(`${yr}-01-01`, `${+yr + 1}-01-01`), (x) => x.miles);
    const ded = (mi) => money(Math.round(mi * s.mileRate * 100));
    const r = (label, mi, sub) => `<div class="row"><span>${label}${sub ? `<br><small class="muted">${sub}</small>` : ''}</span><b>${mi.toLocaleString('en-US', { maximumFractionDigits: 1 })} mi<br><small class="muted" style="font-weight:500">≈ ${ded(mi)}</small></b></div>`;
    return `<div class="card"><h2>Mileage totals</h2>
      ${r('This week', w, weekOf(ws))}${r('This month', mo, fmtDate(monthStart(mk)).replace(/ \d+,/, ''))}${r(`This year (${yr})`, y)}
      <p class="note">≈ estimated IRS standard-mileage deduction at $${s.mileRate.toFixed(3).replace(/0$/, '')}/mile. <a href="#/settings">Change rate</a></p></div>`;
  };
  const recent = () => {
    const list = [...db.list('mileage')].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 30);
    return `<h3 class="section-title">Recent</h3><div class="list">${list.length ? list.map((x) => `
      <a class="item" href="#/mileage?d=${x.date}"><div class="item-main"><div class="item-title">${fmtDayLong(x.date)}</div>${x.note ? `<div class="item-sub">${esc(x.note)}</div>` : ''}</div>
      <div class="item-amt">${x.miles} mi</div></a>`).join('') : '<div class="empty">No mileage logged yet.</div>'}</div>`;
  };

  return {
    title: 'Mileage', back: '#/', tabs: false, wide: true,
    html: `<div class="form-entry" id="miForm">
      <div>
        <label class="field"><span>Date</span><input class="input" type="date" id="date" value="${d}"></label>
        <div id="miAmt">${pad.field('miles')}</div>
        <label class="field"><span>Note (optional)</span><input class="input" id="note" value="${esc(entry?.note || '')}" autocomplete="off"></label>
      </div>
      <div class="pad-col">
        ${pad.pad()}
        <button class="btn btn-primary btn-big" data-act="save" id="miSave">${entry ? 'Update mileage' : 'Save mileage'}</button>
        <div class="btn-row ${entry ? '' : 'hidden'}" id="miDelRow" style="grid-template-columns:1fr"><button class="btn btn-danger" data-act="delete">${icon.trash} Delete this day's entry</button></div>
      </div></div>
      <div id="miTotals">${totals()}</div><div id="miRecent">${recent()}</div>`,
    mount(el) {
      const root = $('#miForm', el);
      pad.bind(root);
      const refreshEntry = () => {
        entry = load(); pad.refresh();
        $('#note', root).value = entry?.note || '';
        $('#miSave', root).textContent = entry ? 'Update mileage' : 'Save mileage';
        $('#miDelRow', root).classList.toggle('hidden', !entry);
      };
      $('#date', root).addEventListener('change', (e) => { d = e.target.value || today(); refreshEntry(); });
      el.addEventListener('click', async (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'save') {
          const miles = Math.round(Number(pad.get('miles') || 0) * 10) / 10;
          if (!miles) { toast('Enter miles driven'); return; }
          await db.put('mileage', `mi:${d}`, { date: d, miles, note: $('#note', root).value.trim() });
          toast(`Saved ${miles} mi for ${fmtDate(d, { year: false })}`);
          refreshEntry();
          $('#miTotals', el).innerHTML = totals(); $('#miRecent', el).innerHTML = recent();
        }
        if (act === 'delete' && await confirmBox({ title: `Delete mileage for ${fmtDate(d)}?` })) {
          await db.remove(`mi:${d}`); toast('Deleted'); refreshEntry();
          $('#miTotals', el).innerHTML = totals(); $('#miRecent', el).innerHTML = recent();
        }
      });
    },
  };
}

/* ================= ONE-OFF PAYMENTS ================= */
export function oneoffView({ args, params }) {
  const id = args[0];
  const ex = id ? db.get(id) : null;
  if (id && !ex) return notFound('#/oneoff');
  const m = params.get('m') || monthKey(today());
  const used = [...new Set(db.list('oneoff').map((o) => o.category).filter(Boolean))];
  const cats = [...new Set([...D.ONEOFF_CATEGORIES, ...used])];
  let cat = ex?.category || 'Personal';
  const pad = new AmountPad({ amount: { label: 'Amount', value: ex ? centsToStr(ex.amount) : '' } }, 'amount');

  const listHTML = () => {
    const items = D.oneoffsIn(monthStart(m), monthStart(addMonths(m, 1))).reverse();
    return `
      <div class="nav-bar" style="margin-top:18px">
        <a class="arrow" href="#/oneoff?m=${addMonths(m, -1)}">${icon.chevL}</a>
        <div class="center"><b>${fmtDate(monthStart(m)).replace(/ \d+,/, '')}</b><div class="muted small">Total ${money(sum(items, (x) => x.amount))}</div></div>
        <a class="arrow" href="#/oneoff?m=${addMonths(m, 1)}">${icon.chevR}</a>
      </div>
      <div class="list">${items.length ? items.map((x) => `
        <a class="item" href="#/oneoff/${x.id}"><div class="item-main"><div class="item-title">${esc(x.what || x.category)}</div>
        <div class="item-sub">${fmtDate(x.date, { year: false, dow: true })} · ${esc(x.category || '')}</div></div>
        <div class="item-amt">${money(x.amount)}</div></a>`).join('') : '<div class="empty">No one-off payments this month.</div>'}</div>`;
  };

  return {
    title: ex ? 'Edit Payment' : 'One-Off Payment', back: ex ? null : '#/', tabs: false, wide: true,
    html: `<div class="form-entry" id="ooForm">
      <div>
        ${pad.field('amount')}
        <label class="field"><span>What was it for?</span><input class="input" id="what" value="${esc(ex?.what || '')}" placeholder="e.g. Dentist, tire repair" autocomplete="off"></label>
        <div class="chips" id="cats">${cats.map((c) => `<button type="button" class="chip ${c === cat ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
        <label class="field"><span>Date</span><input class="input" type="date" id="date" value="${ex?.date || today()}"></label>
      </div>
      <div class="pad-col">
        ${pad.pad()}
        <button class="btn btn-primary btn-big" data-act="save">${ex ? 'Save changes' : 'Save payment'}</button>
        ${ex ? `<div class="btn-row" style="grid-template-columns:1fr"><button class="btn btn-danger" data-act="delete">${icon.trash} Delete</button></div>` : ''}
      </div></div>
      ${ex ? '' : `<div id="ooList">${listHTML()}</div>`}`,
    mount(el) {
      const root = $('#ooForm', el);
      pad.bind(root);
      el.addEventListener('click', async (e) => {
        const c = e.target.closest('[data-cat]');
        if (c) { cat = c.dataset.cat; $$('[data-cat]', root).forEach((b) => b.classList.toggle('on', b.dataset.cat === cat)); return; }
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (act === 'save') {
          const amount = pad.cents('amount');
          if (!amount) { toast('Enter the amount'); return; }
          await db.put('oneoff', ex?.id, { amount, what: $('#what', root).value.trim(), category: cat, date: $('#date', root).value || today() });
          toast(`Saved ${money(amount)}`);
          if (ex) { goBack(); return; }
          pad.set('amount', ''); $('#what', root).value = '';
          $('#ooList', el).innerHTML = listHTML();
        }
        if (act === 'delete' && await confirmBox({ title: 'Delete this payment?' })) {
          await db.remove(ex.id); toast('Deleted'); goBack();
        }
      });
    },
  };
}

export { row };

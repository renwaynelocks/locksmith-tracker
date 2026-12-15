// Daily job calendar + reading Office Chat job tickets from a photo or pasted text.
import * as db from './db.js';
import * as D from './data.js';
import {
  money, today, addDays, weekStart, fmtDate, fmtDayLong, dowShort, fmtHM, nowHM, jobMath, TYPE_LABEL, fmtTime, jobMethodLabel,
} from './calc.js';
import { $, $$, esc, go, goBack, icon, toast, sheet, confirmBox, seg } from './ui.js';
import { parseTickets, fmtPhone, telLink, parsePhone } from './tickets.js';

const mapsLink = (addr) => `https://maps.apple.com/?daddr=${encodeURIComponent(addr)}`;
const vehicle = (a) => [a.year, a.make, a.model].filter(Boolean).join(' ');
const when = (a, none = 'No time set') => (a.time ? fmtHM(a.time) : a.dateEnd > a.date ? `${dowShort(a.date)}–${dowShort(a.dateEnd)} · any time` : none);
const dayWord = (d) => (d === today() ? 'Today' : d === addDays(today(), 1) ? 'Tomorrow' : d === addDays(today(), -1) ? 'Yesterday' : fmtDate(d, { year: false, dow: true }));

/* ================= READER (Add photo + paste box) ================= */
let readStatus = '';
let reading = false;
function setStatus(msg) {
  readStatus = msg;
  $$('.read-status').forEach((el) => { el.textContent = msg; el.classList.toggle('hidden', !msg); });
}

export function readerHTML() {
  return `
    <h3 class="section-title">Add jobs from Office Chat</h3>
    <div class="card reader">
      <label class="btn btn-primary photo-btn">${icon.camera} Add photo
        <input type="file" accept="image/*" multiple class="photo-in" aria-label="Add photo"></label>
      <textarea class="input paste-in" placeholder="…or paste a job ticket here" rows="3" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea>
      <button class="btn read-btn" type="button">Read pasted text</button>
      <p class="note read-status ${readStatus ? '' : 'hidden'}">${esc(readStatus)}</p>
      <p class="note">Screenshots of tickets work best. Everything is read on this device — nothing is sent anywhere.</p>
    </div>`;
}

export function bindReader(el) {
  const input = $('.photo-in', el), ta = $('.paste-in', el);
  if (!input) return;
  input.addEventListener('change', async () => {
    const files = [...input.files];
    input.value = '';
    if (!files.length || reading) return;
    reading = true;
    try {
      const { readImage } = await import('./ocr.js');
      let text = '';
      for (let i = 0; i < files.length; i++) {
        const pre = files.length > 1 ? `Photo ${i + 1} of ${files.length}: ` : '';
        text += '\n\n' + await readImage(files[i], (m) => setStatus(pre + m));
      }
      setStatus('');
      handleText(text, 'photo');
    } catch (e) {
      setStatus(e.message || 'Couldn’t read that photo.');
    } finally { reading = false; }
  });
  $('.read-btn', el).addEventListener('click', () => {
    const text = ta.value;
    if (!text.trim()) { toast('Paste a job ticket first'); ta.focus(); return; }
    if (handleText(text, 'paste')) ta.value = '';
  });
}

function handleText(text, source) {
  const tickets = parseTickets(text);
  if (!tickets.length) {
    setStatus(source === 'photo'
      ? 'No job ticket found in that photo. Make sure the ticket, starting with “ID: #…”, is fully on screen.'
      : 'No job ticket found. A ticket has lines like “Name:”, “Phone:” and “Address:”.');
    return false;
  }
  setStatus('');
  openCheckSheet(tickets);
  return true;
}

/* Check screen: confirm what was read before it goes on the calendar. */
function openCheckSheet(tickets) {
  const items = tickets.map((t) => {
    const act = D.ticketAction(t);
    return { t, act, on: act.kind === 'new' || act.kind === 'update', type: act.appt?.type || t.type, day: 'today' };
  });
  const card = (it, i) => {
    const { t, act } = it;
    const tag = {
      new: '<span class="pill blue">New</span>',
      update: `<span class="pill warn">${act.timeChange ? 'Updates time' : 'Adds details'}</span>`,
      same: '<span class="pill">Already in calendar</span>',
      logged: '<span class="pill good">Already logged</span>',
    }[act.kind];
    const when = t.appt ? `${dayWord(t.appt.date)}${t.appt.time ? ' · ' + fmtHM(t.appt.time) : ''}` : act.appt ? `${dayWord(act.appt.date)}${act.appt.time ? ' · ' + fmtHM(act.appt.time) : ''}` : 'No time set';
    return `<div class="tk ${it.on ? 'on' : ''}" data-i="${i}">
      <button type="button" class="tk-check" data-toggle="${i}" aria-label="Include">${icon.check}</button>
      <div class="tk-main">
        <div class="tk-title">${esc(t.customer || 'No name')}${vehicle(t) ? ` · ${esc(vehicle(t))}` : ''}</div>
        <div class="tk-sub">${esc(t.jobText || 'Job')} · ${when}</div>
        ${t.address ? `<div class="tk-sub">${esc(t.address)}</div>` : ''}
        <div class="tk-tags">${tag}${t.ticketId ? `<span class="pill">#${esc(t.ticketId)}</span>` : ''}${t.incomplete ? '<span class="pill warn">Partly cut off — check it</span>' : ''}</div>
        ${act.kind === 'same' ? '' : seg(`type${i}`, [['car', 'Car Key'], ['other', 'Non-Car-Key']], it.type, 'tk-seg')}
        ${!t.appt && !act.appt ? seg(`day${i}`, [['today', 'Today'], ['tomorrow', 'Tomorrow']], it.day, 'tk-seg') : ''}
      </div></div>`;
  };
  const count = () => items.filter((x) => x.on).length;
  sheet(`
    <h2 class="sheet-title">Found ${tickets.length} job ticket${tickets.length === 1 ? '' : 's'}</h2>
    <p class="muted small" style="margin:0 0 10px">Check what was read, then add to your calendar. Amounts are left empty until you complete the job.</p>
    <div class="tk-list">${items.map(card).join('')}</div>
    <button class="btn btn-primary btn-big" data-a="add" id="tkAdd">Add ${count()} to calendar</button>
    <button class="btn btn-ghost" data-a="cancel">Cancel</button>`, {
    onMount(el, close) {
      const refreshBtn = () => { const n = count(); const b = $('#tkAdd', el); b.textContent = n ? `Add ${n} to calendar` : 'Nothing selected'; b.disabled = !n; };
      refreshBtn();
      el.addEventListener('click', async (e) => {
        const tg = e.target.closest('[data-toggle]');
        if (tg) { const it = items[+tg.dataset.toggle]; it.on = !it.on; tg.closest('.tk').classList.toggle('on', it.on); refreshBtn(); return; }
        const g = e.target.closest('[data-group] button');
        if (g) {
          const grp = g.parentElement.dataset.group;
          const i = +grp.replace(/\D/g, '');
          if (grp.startsWith('type')) items[i].type = g.dataset.v; else items[i].day = g.dataset.v;
          $$('button', g.parentElement).forEach((b) => b.classList.toggle('on', b === g));
          return;
        }
        const a = e.target.closest('[data-a]')?.dataset.a;
        if (a === 'cancel') close();
        if (a === 'add') {
          let firstDate = null, n = 0;
          for (const it of items.filter((x) => x.on)) {
            const date = it.day === 'tomorrow' ? addDays(today(), 1) : today();
            const id = await D.saveTicket(it.t, { date, type: it.type });
            firstDate = firstDate || db.get(id)?.date; n++;
          }
          close();
          toast(`${n} job${n === 1 ? '' : 's'} added to your calendar`);
          go(`#/calendar?d=${firstDate || today()}`);
        }
      });
    },
  });
}

/* ================= HOME CARD ================= */
export function todayCardHTML() {
  const t = today();
  const list = D.apptsOn(t);
  if (!list.length) return '';
  const sched = list.filter((a) => D.apptStatus(a) === 'scheduled');
  const next = D.nextAppt(t, nowHM()) || sched[0];
  const done = list.filter((a) => D.apptStatus(a) === 'done').length;
  const head = sched.length
    ? `${sched.length} to do${done ? ` · ${done} done` : ''}${next?.time ? ` · next at ${fmtHM(next.time)}` : ''}`
    : `All ${done} done`;
  return `<div class="today-card">
    <a class="tc-head" href="#/calendar">${icon.calendar}<div><b>Today’s jobs</b><div class="muted small">${head}</div></div>${icon.chevR}</a>
    ${next ? `<a class="tc-next" href="#/calendar">
        <div class="tc-time">${when(next, 'No time')}</div>
        <div class="tc-main"><div class="tc-name">${esc(next.customer || 'Customer')}${vehicle(next) ? ` · ${esc(vehicle(next))}` : ''}</div>
        <div class="muted small ellipsis">${esc(next.address || next.jobText || '')}</div></div></a>
      ${actionsHTML(next)}` : ''}
  </div>`;
}

function actionsHTML(a) {
  return `<div class="appt-actions">
    ${a.phone ? `<a class="btn" href="${telLink(a.phone, a.ext)}">${icon.phone} Call</a>` : ''}
    ${a.address ? `<a class="btn" href="${mapsLink(a.address)}" target="_blank" rel="noopener">${icon.pin} Directions</a>` : ''}
    <a class="btn btn-primary" href="#/job?appt=${encodeURIComponent(a.id)}">${icon.check} Complete</a>
  </div>`;
}

/* ================= CALENDAR ================= */
export function calendarView({ params }) {
  const d = params.get('d') || today();
  const ws = weekStart(d);
  const appts = D.apptsOn(d);
  const linked = new Set(appts.map((a) => a.jobId).filter(Boolean));
  const logged = D.jobsOn(d).filter((j) => !linked.has(j.id) && !(j.apptId && db.get(j.apptId)?.date === d));

  const strip = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(ws, i);
    const n = D.apptsOn(day).filter((a) => D.apptStatus(a) !== 'cancelled').length;
    return `<a class="day-btn ${day === d ? 'on' : ''} ${day === today() ? 'today' : ''}" href="#/calendar?d=${day}">
      <span>${dowShort(day)}</span><b>${+day.slice(8)}</b><i>${n ? '•'.repeat(Math.min(n, 3)) : ''}</i></a>`;
  }).join('');

  const card = (a) => {
    const status = D.apptStatus(a);
    const job = status === 'done' ? db.get(a.jobId) : null;
    const m = job ? jobMath(job) : null;
    return `<div class="appt-card ${status}">
      <div class="appt-top">
        <span class="appt-time">${when(a)}</span>
        <span class="pill ${a.type === 'car' ? 'blue' : ''}">${TYPE_LABEL[a.type] || 'Job'}</span>
        ${status === 'done' ? '<span class="pill good">Done</span>' : status === 'cancelled' ? '<span class="pill bad">Cancelled</span>' : ''}
        <button class="more-btn" data-more="${esc(a.id)}" aria-label="More options">${icon.more}</button>
      </div>
      <div class="appt-name">${esc(a.customer || 'Customer')}${vehicle(a) ? ` · ${esc(vehicle(a))}` : ''}</div>
      ${a.jobText ? `<div class="appt-sub">${esc(a.jobText)}${a.ticketId ? ` · #${esc(a.ticketId)}` : ''}</div>` : ''}
      ${a.address ? `<div class="appt-sub">${esc(a.address)}</div>` : ''}
      ${a.phone ? `<div class="appt-sub">${esc(fmtPhone(a.phone, a.ext))}</div>` : ''}
      ${a.notes ? `<div class="appt-notes">${esc(a.notes).replace(/\n/g, '<br>')}</div>` : ''}
      ${status === 'scheduled' ? actionsHTML(a) : ''}
      ${status === 'done' && m ? `<a class="appt-done" href="#/job/${job.id}">${money(m.total)} · ${jobMethodLabel(job)} · your cut <b>${money(m.cut)}</b>${icon.chevR}</a>` : ''}
    </div>`;
  };

  return {
    title: 'Calendar', live: true,
    html: `
      <div class="nav-bar slim">
        <a class="arrow" href="#/calendar?d=${addDays(ws, -7)}" aria-label="Previous week">${icon.chevL}</a>
        <div class="center"><b>Week of ${fmtDate(ws, { year: false })}</b>${d !== today() ? `<div><a class="link-btn" style="min-height:30px" href="#/calendar">Back to today</a></div>` : ''}</div>
        <a class="arrow" href="#/calendar?d=${addDays(ws, 7)}" aria-label="Next week">${icon.chevR}</a>
      </div>
      <div class="day-strip">${strip}</div>
      <h3 class="section-title">${fmtDayLong(d)}${d === today() ? ' · Today' : ''}</h3>
      ${appts.length ? appts.map(card).join('') : '<div class="card empty">No jobs on the calendar for this day.</div>'}
      ${logged.length ? `<h3 class="section-title">Logged without a calendar entry</h3><div class="list">${logged.map((j) => { const m = jobMath(j); const dt = j.details || {}; return `<a class="item" href="#/job/${j.id}"><div class="item-main"><div class="item-title">${fmtTime(j.ts)} · ${TYPE_LABEL[j.type]}</div><div class="item-sub">${esc(dt.customer || jobMethodLabel(j))}</div></div><div class="item-amt">${money(m.total)}<small class="good">cut ${money(m.cut)}</small></div></a>`; }).join('')}</div>` : ''}
      <a class="btn" href="#/appt/new?d=${d}">${icon.plus} Add a job by hand</a>
      ${readerHTML()}`,
    mount(el) {
      bindReader(el);
      el.addEventListener('click', (e) => {
        const mb = e.target.closest('[data-more]');
        if (mb) moreSheet(db.get(mb.dataset.more));
      });
    },
  };
}

function moreSheet(a) {
  if (!a) return;
  const status = D.apptStatus(a);
  sheet(`
    <h2 class="sheet-title">${esc(a.customer || 'Job')}</h2>
    <div class="sheet-btns">
      <a class="btn" href="#/appt/${encodeURIComponent(a.id)}" data-a="close">${icon.edit} Edit details or time</a>
      ${status === 'cancelled' ? `<button class="btn" data-a="restore">Put back on schedule</button>` : status === 'scheduled' ? `<button class="btn" data-a="cancel">Mark cancelled</button>` : ''}
      <button class="btn btn-danger" data-a="delete">${icon.trash} Delete from calendar</button>
      <button class="btn btn-ghost" data-a="close">Close</button>
    </div>`, {
    onMount(el, close) {
      el.addEventListener('click', async (e) => {
        const act = e.target.closest('[data-a]')?.dataset.a;
        if (!act) return;
        close();
        const cur = db.get(a.id);
        if (!cur) return;
        if (act === 'cancel') { await db.put('appt', a.id, { ...cur, status: 'cancelled' }); toast('Marked cancelled'); }
        if (act === 'restore') { await db.put('appt', a.id, { ...cur, status: 'scheduled', jobId: null }); toast('Back on the schedule'); }
        if (act === 'delete' && await confirmBox({ title: 'Delete from calendar?', message: status === 'done' ? 'The logged job and its money stay. Only the calendar entry is removed.' : 'If the same ticket is read again later, it will come back.' })) {
          await db.remove(a.id); toast('Deleted');
        }
      });
    },
  });
}

/* ================= ADD / EDIT A CALENDAR JOB ================= */
export function apptFormView({ args, params }) {
  const isNew = args[0] === 'new';
  const a = isNew ? null : db.get(decodeURIComponent(args[0]));
  if (!isNew && !a) return { title: 'Not found', back: '#/calendar', html: '<div class="card empty">This calendar entry was deleted.</div>' };
  const v = a || { date: params.get('d') || today(), type: 'car' };
  let type = v.type || 'car';
  const f = (k, label, attrs = '', val = v[k]) => `<label class="field"><span>${label}</span><input class="input" id="a_${k}" value="${esc(val || '')}" autocomplete="off" ${attrs}></label>`;
  return {
    title: isNew ? 'Add to Calendar' : 'Edit Calendar Job', back: `#/calendar?d=${v.date}`, tabs: false,
    html: `<form id="aForm" autocomplete="off">
      <div class="grid2">
        <label class="field"><span>Date</span><input class="input" type="date" id="a_date" value="${v.date}"></label>
        <label class="field"><span>Until (optional)</span><input class="input" type="date" id="a_dateEnd" value="${v.dateEnd || ''}"></label>
      </div>
      <label class="field"><span>Time (optional)</span><input class="input" type="time" id="a_time" value="${v.time || ''}"></label>
      ${seg('atype', [['car', 'Car Key'], ['other', 'Non-Car-Key']], type)}
      ${f('customer', 'Customer name', 'autocapitalize="words"')}
      ${f('phone', 'Phone (add ext after a comma)', 'inputmode="tel"', v.phone ? v.phone + (v.ext ? ',' + v.ext : '') : '')}
      ${f('address', 'Address', 'autocapitalize="words"')}
      <label class="field"><span>Vehicle</span><div class="grid3">
        <input class="input" id="a_year" value="${esc(v.year || '')}" placeholder="Year" inputmode="numeric" maxlength="4">
        <input class="input" id="a_make" value="${esc(v.make || '')}" placeholder="Make" autocapitalize="words">
        <input class="input" id="a_model" value="${esc(v.model || '')}" placeholder="Model" autocapitalize="words"></div></label>
      ${f('jobText', 'Job', 'autocapitalize="sentences" placeholder="e.g. New Car Key"')}
      ${f('ticketId', 'Ticket ID', 'autocapitalize="characters"')}
      <label class="field"><span>Notes</span><textarea class="input" id="a_notes">${esc(v.notes || '')}</textarea></label>
      <button type="button" class="btn btn-primary btn-big" data-act="save">${isNew ? 'Add to calendar' : 'Save changes'}</button>
    </form>`,
    mount(el) {
      el.addEventListener('click', async (e) => {
        const g = e.target.closest('[data-group="atype"] button');
        if (g) { type = g.dataset.v; $$('[data-group="atype"] button', el).forEach((b) => b.classList.toggle('on', b === g)); return; }
        if (!e.target.closest('[data-act="save"]')) return;
        const val = (k) => $(`#a_${k}`, el).value.trim();
        const ph = parsePhone(val('phone'));
        const rec = {
          ...(a || { status: 'scheduled', created: new Date().toISOString() }),
          date: val('date') || today(), time: val('time') || null, type,
          dateEnd: val('dateEnd') > (val('date') || today()) ? val('dateEnd') : null,
          customer: val('customer'), phone: ph.phone || val('phone').replace(/\D/g, ''), ext: ph.ext,
          address: val('address'), year: val('year'), make: val('make'), model: val('model'),
          jobText: val('jobText'), ticketId: val('ticketId').replace(/^#/, '').toUpperCase(), notes: val('notes'),
        };
        let id = a?.id || null;
        if (!id && rec.ticketId) {
          id = D.apptIdFor(rec.ticketId);
          if (db.get(id)) { toast('That ticket is already on the calendar'); go(`#/appt/${encodeURIComponent(id)}`, true); return; }
        }
        await db.put('appt', id, rec);
        toast(isNew ? 'Added to calendar' : 'Saved');
        if (isNew) go(`#/calendar?d=${rec.date}`, true); else goBack(`#/calendar?d=${rec.date}`);
      });
    },
  };
}

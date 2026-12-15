// Domain helpers on top of the record store.
import * as db from './db.js';
import { inRange, addDays } from './calc.js';

export const DEFAULT_SETTINGS = { mileRate: 0.76, taxPct: 25, taxOn: true, savePct: 10, cardFeePct: 10, techFee: 3.5, techFeeHigh: 5.5 };

export function settings() {
  return { ...DEFAULT_SETTINGS, ...(db.get('settings') || {}) };
}
export function saveSettings(patch) {
  const { id, ...cur } = settings();
  return db.put('settings', 'settings', { ...cur, ...patch });
}

export const STARTER_CATEGORIES = [['cat-gas', 'Gas'], ['cat-food', 'Food'], ['cat-parts', 'Parts'], ['cat-tools', 'Tools']];
export async function seedDefaults() {
  for (let i = 0; i < STARTER_CATEGORIES.length; i++) {
    const [id, name] = STARTER_CATEGORIES[i];
    await db.seed('category', id, { name, order: i });
  }
}
export function categories() {
  return [...db.list('category')].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.name.localeCompare(b.name));
}
export function categoryName(e) {
  return (e.catId && db.get(e.catId)?.name) || e.catName || 'Other';
}

export const BILL_CATEGORIES = ['Rent', 'Mortgage', 'Electric', 'Gas bill', 'Water', 'Phone', 'Internet', 'Streaming', 'Car insurance', 'Car payment', 'Health insurance', 'Loan', 'Subscription', 'Other'];
export const ONEOFF_CATEGORIES = ['Personal', 'Household', 'Car', 'Medical', 'Family', 'Gift', 'Debt', 'Taxes', 'Other'];

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

export const jobs = () => db.list('job');
export const jobsIn = (from, toEx) => jobs().filter((j) => inRange(j.date, from, toEx)).sort((a, b) => (a.ts < b.ts ? -1 : 1));
export const jobsOn = (d) => jobsIn(d, addDays(d, 1));
export const expensesIn = (from, toEx) => db.list('expense').filter((e) => inRange(e.date, from, toEx)).sort(byDate);
export const oneoffsIn = (from, toEx) => db.list('oneoff').filter((e) => inRange(e.date, from, toEx)).sort(byDate);
export const mileageIn = (from, toEx) => db.list('mileage').filter((e) => inRange(e.date, from, toEx)).sort(byDate);
export const settlements = () => db.list('settlement');
export const bills = () => [...db.list('bill')].sort((a, b) => (a.dueDay || 0) - (b.dueDay || 0) || a.name.localeCompare(b.name));
export const billPaid = (billId, month) => db.get(`bp:${billId}:${month}`);
export const goals = () => [...db.list('goal')].sort((a, b) => (a.created || '').localeCompare(b.created || ''));
export const contributions = (goalId) => db.list('contrib').filter((c) => c.goalId === goalId).sort(byDate);

export function detailsComplete(j) { return !!j.done; }

/* ---------- appointments (daily job calendar) ----------
 appt record: { ticketId, customer, phone, ext, address, jobText, type, year, make, model, notes,
                date:'YYYY-MM-DD', time:'HH:MM'|null, status:'scheduled'|'done'|'cancelled', jobId }
 Tickets from Office Chat use the id "ap:<ticket ID>", so the same ticket never shows up twice,
 even when it's read on both devices. */
export const appts = () => db.list('appt');
export const apptIdFor = (ticketId) => `ap:${ticketId}`;
export function apptStatus(a) {
  if (a.status === 'cancelled') return 'cancelled';
  if (a.status === 'done' && a.jobId && db.get(a.jobId)) return 'done';
  return 'scheduled';
}
const byTime = (a, b) => ((a.time || '') < (b.time || '') ? -1 : (a.time || '') > (b.time || '') ? 1 : (a.created || '') < (b.created || '') ? -1 : 1);
// An entry with dateEnd is a window (e.g. Wed–Thu, any time) and shows on every day in it.
export const apptsOn = (d) => appts().filter((a) => a.date <= d && d <= (a.dateEnd > a.date ? a.dateEnd : a.date)).sort(byTime);
export function nextAppt(d, nowHHMM) {
  return apptsOn(d).filter((a) => apptStatus(a) === 'scheduled').find((a) => !a.time || a.time >= nowHHMM) || null;
}
export const jobForTicket = (ticketId) => ticketId && jobs().find((j) => j.details?.jobNo && j.details.jobNo.toUpperCase() === ticketId.toUpperCase());

const TICKET_FIELDS = ['customer', 'phone', 'ext', 'address', 'jobText', 'year', 'make', 'model', 'notes'];
// What importing this ticket would do: 'new', 'update' (adds a time or details), 'same' or 'logged'.
export function ticketAction(t) {
  if (t.ticketId) {
    const a = db.get(apptIdFor(t.ticketId));
    if (a) {
      const timeChange = t.appt && (t.appt.date !== a.date || (t.appt.time || null) !== (a.time || null));
      const fills = TICKET_FIELDS.some((k) => t[k] && !a[k]);
      return { kind: timeChange || fills ? 'update' : 'same', appt: a, timeChange };
    }
    if (jobForTicket(t.ticketId)) return { kind: 'logged' };
  }
  return { kind: 'new' };
}
// Save one ticket as an appointment (or update the one with the same ID). Returns the appt id.
export async function saveTicket(t, { date, type } = {}) {
  const id = t.ticketId ? apptIdFor(t.ticketId) : null;
  const cur = id ? db.get(id) : null;
  if (cur) {
    const next = { ...cur };
    for (const k of TICKET_FIELDS) if (t[k] && !cur[k]) next[k] = t[k];
    if (t.appt) { next.date = t.appt.date; next.time = t.appt.time || null; }
    if (type) next.type = type;
    await db.put('appt', id, next);
    return id;
  }
  const rec = { ticketId: t.ticketId || '', type: type || t.type || 'car', date: t.appt?.date || date, time: t.appt?.time || null, status: 'scheduled', created: new Date().toISOString() };
  for (const k of TICKET_FIELDS) rec[k] = t[k] || '';
  return db.put('appt', id, rec);
}

/* ---------- expense boxes ----------
 expense record: { amount, catId, catName, where, pay:'card'|'cash' (missing = not set),
                   mark:'good'|'bad' (missing = not marked), note, date } */
export function boxKey(e) { return e.catId && db.get(e.catId) ? e.catId : `name:${e.catName || 'Other'}`; }
export function expenseName(e) { return e.where || e.note || categoryName(e); }
const norm = (s) => String(s || '').trim().toLowerCase().replace(/[^a-z0-9& ]/g, '').replace(/\s+/g, ' ');

// Built-in guesses for the first time a store is used. After that, the box you last
// used for that store wins, so moving one expense teaches the app.
const BOX_RULES = [
  ['food', /\b(mcd|mcdonald|burger|bk|wendy|chipotle|subway|taco|pizza|dunkin|starbucks|coffee|deli|publix|chick|popeyes|kfc|panera|diner|restaurant|lunch|dinner|breakfast|food|grocer|stop ?& ?shop|big y|shoprite|aldi|wawa|sheetz|bagel|sandwich|donut|cafe|grill|wings|five guys|arby|dominos|domino|panda|sonic|jersey mike|jimmy john)/],
  ['gas', /\b(shell|exxon|mobil|sunoco|citgo|bp|gulf|speedway|cumberland|valero|chevron|marathon|fuel|gas|diesel|pilot|loves|irving|getty|xtramart|alltown)/],
  ['tools', /\b(lishi|autel|xhorse|smart ?pro|keydiy|programmer|tool|harbor freight|snap ?on|milwaukee|dewalt|ryobi|drill|bit|extractor|pick)/],
  ['parts', /\b(key blank|blanks?|transponder|fob|remote|shell key|keys4less|uhs|jma|ilco|kaba|battery|batteries)/],
];
export function guessBox(where, cats = categories()) {
  const n = norm(where);
  if (!n) return null;
  const hist = db.list('expense').filter((e) => norm(e.where) === n).sort((a, b) => ((a.saved || a.date || '') < (b.saved || b.date || '') ? 1 : -1))[0];
  if (hist?.catId && cats.find((c) => c.id === hist.catId)) return hist.catId;
  for (const [name, re] of BOX_RULES) {
    if (re.test(n)) {
      const c = cats.find((x) => norm(x.name) === name || norm(x.name).startsWith(name));
      if (c) return c.id;
    }
  }
  return null;
}
// Stores you've used, most used first (for the quick suggestions on Log Expense).
export function topWheres(prefix = '', limit = 5) {
  const p = norm(prefix);
  const count = new Map();
  for (const e of db.list('expense')) {
    if (!e.where) continue;
    const k = norm(e.where);
    const c = count.get(k) || { name: e.where, n: 0, last: '' };
    c.n++; if ((e.date || '') >= c.last) { c.last = e.date || ''; c.name = e.where; }
    count.set(k, c);
  }
  return [...count.entries()].filter(([k]) => !p || (k.startsWith(p) && k !== p)).sort((a, b) => b[1].n - a[1].n || (a[1].last < b[1].last ? 1 : -1)).slice(0, limit).map(([, v]) => v.name);
}

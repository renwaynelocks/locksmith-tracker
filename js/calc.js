// Pure math and date helpers. No DOM, no storage — easy to test.
// All money is stored as whole cents (integers) to avoid rounding errors.

export const RATES = { car: 0.40, other: 0.35 };
export const TYPE_LABEL = { car: 'Car Key', other: 'Non-Car-Key' };
// Company deductions (from the Rinvox Techs Payment Report):
export const CARD_FEE = 0.10; // 10% of card money comes off the top before the split
export const TECH_FEE = 350;  // $3.50 per job comes out of my cut ($5.50 on some sources)

/* ---------- money ---------- */

export function toCents(str) {
  if (str === '' || str == null) return 0;
  const n = Number(str);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

// 15050 -> "150.5", 15000 -> "150" (for pre-filling the keypad)
export function centsToStr(c) {
  if (!c) return '';
  return (c / 100).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
}

const fmt2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const fmt0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

export function money(c, { whole = false, sign = false } = {}) {
  const v = (c || 0) / 100;
  const s = (whole ? fmt0 : fmt2).format(Math.abs(v));
  if (v < 0) return '−' + s;
  if (sign && v > 0) return '+' + s;
  return s;
}

export const sum = (arr, f = (x) => x) => arr.reduce((s, x) => s + (f(x) || 0), 0);

/* ---------- dates (all local time, strings "YYYY-MM-DD") ---------- */

const pad = (n) => String(n).padStart(2, '0');

export function ymd(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function parseYmd(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12); // noon avoids daylight-saving edge cases
}
export function addDays(s, n) {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}
export function today() { return ymd(new Date()); }

// Weeks run Monday through Sunday
export function weekStart(s) {
  const d = parseYmd(s);
  const dow = (d.getDay() + 6) % 7; // Mon=0 ... Sun=6
  return addDays(s, -dow);
}
export function monthKey(s) { return s.slice(0, 7); } // "2026-12"
export function monthStart(m) { return `${m}-01`; }
export function daysInMonth(m) {
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo, 0).getDate();
}
export function monthEnd(m) { return `${m}-${pad(daysInMonth(m))}`; }
export function addMonths(m, n) {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo - 1 + n, 1, 12);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
export function daysBetween(a, b) {
  return Math.round((parseYmd(b) - parseYmd(a)) / 86400000);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function fmtDate(s, { year = true, dow = false } = {}) {
  const d = parseYmd(s);
  let out = `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  if (year) out += `, ${d.getFullYear()}`;
  if (dow) out = `${DOW[d.getDay()]}, ${out}`;
  return out;
}
export function fmtDayLong(s) {
  const d = parseYmd(s);
  return `${DOW_LONG[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
}
export function dowShort(s) { return DOW[parseYmd(s).getDay()]; }
export function weekOf(ws) { return `Week of ${fmtDate(ws)}`; }
export function weekRange(ws) { return `${fmtDate(ws, { year: false, dow: true })} – ${fmtDate(addDays(ws, 6), { year: false, dow: true })}`; }
export function fmtMonth(m) {
  const [y, mo] = m.split('-').map(Number);
  return `${MONTHS_LONG[mo - 1]} ${y}`;
}
export function fmtTime(iso) {
  const d = new Date(iso);
  let h = d.getHours();
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${pad(d.getMinutes())} ${ap}`;
}
export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
export function inRange(s, from, toExclusive) { return s >= from && s < toExclusive; }

/* ---------- job math ----------
 Job record: { date, ts, type:'car'|'other', rate, parts, payments:[{m:'card'|'cash', a:cents}], details, done }

 Rules (same as the company's Techs Payment Report):
  cardFee     = card money x 10%
  remaining   = total - cardFee - parts
  myCut       = remaining x rate (40% car key, 35% non-car-key) - tech fee ($3.50)
  company     = total - parts - myCut
  Parts are always reimbursed to me in full.
  Each job stores its own ccPct and techFee, so changing the settings never rewrites history.
  Card money is collected by the company; cash money is held by me.
  For one job: company owes me = myCut + parts - cash I'm holding
  (positive = company owes me, negative = I owe company).
  For split payments each payment carries its proportional share of
  the cut, parts and company share.
*/
export function jobMath(j) {
  const pays = j.payments || [];
  const total = sum(pays, (p) => p.a);
  const parts = j.parts || 0;
  const rate = j.rate ?? RATES[j.type] ?? RATES.other;
  const card = sum(pays.filter((p) => p.m === 'card'), (p) => p.a);
  const cash = sum(pays.filter((p) => p.m === 'cash'), (p) => p.a);
  const ccPct = j.ccPct ?? CARD_FEE;
  const techFee = j.techFee ?? TECH_FEE;
  const cardFee = Math.round(card * ccPct + 1e-6);
  const remaining = Math.max(0, total - cardFee - parts);
  const cut = total ? Math.round(remaining * rate + 1e-6) - techFee : 0; // +1e-6: half cents round up, like the company
  const company = total - parts - cut;
  const fc = total ? card / total : 1; // card fraction
  const cardCut = Math.round(cut * fc);
  const cardParts = Math.round(parts * fc);
  const cashCut = cut - cardCut;
  const cashParts = parts - cardParts;
  const cashCompany = cash - cashCut - cashParts; // company's share of the cash I hold
  const owed = cut + parts - cash; // = cardCut + cardParts - cashCompany
  return { total, parts, remaining, rate, cut, company, card, cash, cardCut, cardParts, cashCut, cashParts, cashCompany, owed, cardFee, techFee: total ? techFee : 0 };
}

export function jobMethodLabel(j) {
  const ms = new Set((j.payments || []).filter((p) => p.a).map((p) => p.m));
  if (ms.size > 1) return 'Split';
  return ms.has('cash') ? 'Cash' : 'Card';
}

/* ---------- roll-ups ---------- */

export function summarize(jobs, expenses) {
  const s = {
    jobCount: jobs.length, gross: 0, cuts: 0, parts: 0, company: 0,
    card: { count: 0, amt: 0 }, cash: { count: 0, amt: 0 },
    car: { count: 0, gross: 0, cut: 0 }, other: { count: 0, gross: 0, cut: 0 },
    cardCut: 0, cardParts: 0, cashCut: 0, cashParts: 0, cashCompany: 0, owed: 0, cardFees: 0, techFees: 0,
    expenses: sum(expenses, (e) => e.amount),
  };
  for (const j of jobs) {
    const m = jobMath(j);
    s.gross += m.total; s.cuts += m.cut; s.parts += m.parts; s.company += m.company;
    if (m.card) { s.card.count++; s.card.amt += m.card; }
    if (m.cash) { s.cash.count++; s.cash.amt += m.cash; }
    const t = j.type === 'car' ? s.car : s.other;
    t.count++; t.gross += m.total; t.cut += m.cut;
    s.cardCut += m.cardCut; s.cardParts += m.cardParts;
    s.cashCut += m.cashCut; s.cashParts += m.cashParts;
    s.cashCompany += m.cashCompany; s.owed += m.owed;
    s.cardFees += m.cardFee; s.techFees += m.techFee;
  }
  s.net = s.cuts - s.expenses; // parts are cost-neutral (reimbursed)
  s.avgGross = s.jobCount ? Math.round(s.gross / s.jobCount) : 0;
  s.avgCut = s.jobCount ? Math.round(s.cuts / s.jobCount) : 0;
  return s;
}

/* Weekly settlement with carry-over.
   settlements: [{ week, actual }] where actual > 0 means company paid me,
   actual < 0 means I paid the company.
   Anything not settled (or settled for a different amount) rolls forward. */
export function weekSettlement(ws, jobs, settlements) {
  const end = addDays(ws, 7);
  let carryIn = 0, weekOwed = 0;
  for (const j of jobs) {
    if (j.date < ws) carryIn += jobMath(j).owed;
    else if (j.date < end) weekOwed += jobMath(j).owed;
  }
  for (const st of settlements) if (st.week < ws) carryIn -= st.actual || 0;
  const due = carryIn + weekOwed;
  const settled = settlements.find((st) => st.week === ws) || null;
  return { carryIn, weekOwed, due, settled, carryOut: settled ? due - (settled.actual || 0) : null };
}

/* ---------- bills ---------- */
export function billDueDate(month, dueDay) {
  const d = Math.min(Math.max(1, dueDay || 1), daysInMonth(month));
  return `${month}-${pad(d)}`;
}

/* ---------- savings goal estimate ---------- */
export function goalProgress(goal, contribs, todayStr = today()) {
  const saved = sum(contribs, (c) => c.amount);
  const pct = goal.target ? Math.min(100, Math.max(0, (saved / goal.target) * 100)) : 0;
  const remaining = Math.max(0, goal.target - saved);
  let perWeek = 0, reachDate = null;
  if (contribs.length) {
    const first = contribs.map((c) => c.date).sort()[0];
    const weeks = Math.max(1, (daysBetween(first, todayStr) + 1) / 7);
    perWeek = Math.round(saved / weeks);
    if (remaining === 0) reachDate = 'done';
    else if (perWeek > 0) reachDate = addDays(todayStr, Math.ceil((remaining / perWeek) * 7));
  }
  let neededPerWeek = null;
  if (goal.targetDate && remaining > 0) {
    const days = daysBetween(todayStr, goal.targetDate);
    neededPerWeek = days > 0 ? Math.ceil(remaining / Math.max(1, days / 7)) : remaining;
  }
  return { saved, pct, remaining, perWeek, reachDate, neededPerWeek };
}

/* ---------- keypad input ---------- */
export function applyKey(str, key, maxDec = 2) {
  if (key === 'back') return str.slice(0, -1);
  if (key === 'clear') return '';
  if (key === '.') {
    if (maxDec === 0 || str.includes('.')) return str;
    return (str || '0') + '.';
  }
  if (!/^\d$/.test(key)) return str;
  if (str.includes('.')) {
    if (str.split('.')[1].length >= maxDec) return str;
    return str + key;
  }
  if (str === '0') return key;
  if (str.length >= 6) return str;
  return str + key;
}

// "16:05" -> "4:05 PM"
export function fmtHM(hm) {
  if (!hm) return '';
  let [h, m] = hm.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${pad(m)} ${ap}`;
}
export function nowHM(d = new Date()) { return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }

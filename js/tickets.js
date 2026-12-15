// Reads Office Chat job tickets out of pasted text or text read from a screenshot.
// Pure functions only (no screen, no storage) so they're easy to test.
//
// A ticket looks like:
//   ID: #AB1234C
//   Name: mr. sample
//   Phone: (555) 010-2000,2876        <- main number, then extension
//   Address: 5 Example Dr, Bristol, CT
//   06010-2381, United States          <- address can wrap
//   Job: New Car Key
//   Appt: 14 Dec 2026, 07:00 PM        <- may be empty
//   key fob                            <- free notes (vehicle, details)
//   2025 ford expedition - pts

const FIELD = /^(id|name|phone|address|job|appt)\s*[:;]\s*(.*)$/i;
const ID_LINE = /^id\s*[:;]\s*#?\s*([a-z0-9]{4,12})\b/i;
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

const MAKE_ALIASES = {
  chevy: 'Chevrolet', chevrolet: 'Chevrolet', vw: 'Volkswagen', volkswagen: 'Volkswagen', mercedes: 'Mercedes-Benz', benz: 'Mercedes-Benz',
  'mercedes-benz': 'Mercedes-Benz', landrover: 'Land Rover', 'land': 'Land Rover', bmw: 'BMW', gmc: 'GMC', kia: 'Kia', mini: 'Mini',
  toyota: 'Toyota', honda: 'Honda', ford: 'Ford', nissan: 'Nissan', hyundai: 'Hyundai', jeep: 'Jeep', dodge: 'Dodge', ram: 'Ram',
  subaru: 'Subaru', mazda: 'Mazda', lexus: 'Lexus', acura: 'Acura', audi: 'Audi', buick: 'Buick', cadillac: 'Cadillac',
  chrysler: 'Chrysler', infiniti: 'Infiniti', lincoln: 'Lincoln', mitsubishi: 'Mitsubishi', volvo: 'Volvo', tesla: 'Tesla',
  suzuki: 'Suzuki', fiat: 'Fiat', genesis: 'Genesis', jaguar: 'Jaguar', porsche: 'Porsche', pontiac: 'Pontiac', saturn: 'Saturn',
  scion: 'Scion', mercury: 'Mercury', isuzu: 'Isuzu', hummer: 'Hummer', saab: 'Saab', alfa: 'Alfa Romeo', maserati: 'Maserati',
};

// Lines that are chat/phone screen clutter, not part of a ticket. Reaching one ends the ticket.
function isStop(line) {
  const l = line.trim();
  if (!l) return false;
  if (/^\d{1,2}:\d{2}\s?[ap]\.?m\b/i.test(l)) return true; // status bar clock / message time
  if (/write a message/i.test(l)) return true;
  if (/^[|!l1]?\s*you$/i.test(l)) return true; // "You" reply marker
  if (/^<\s*office chat/i.test(l)) return true;
  if (/^appointment reminder/i.test(l)) return true;
  if (/^call (the )?(customer|cx)\b/i.test(l)) return true;
  if (/^(hello|hi|hey)\b|\b(pls|please|plz)\s+call\b|\bcall (this|the) (cx|customer)\b/i.test(l)) return true; // dispatcher chat
  const toks = l.split(/\s+/);
  if (toks.length >= 5 && toks.filter((t) => t.length <= 2).length / toks.length > 0.7) return true; // keyboard rows
  return false;
}

// Remove OCR crumbs: scroll arrows and stray symbols at the end of a line.
function clean(line) {
  return line
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/\s+(?:[|©®]|vV|Vv|v|V)\s*$/, '')
    .replace(/\s+[|©®]\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const titleCase = (s) => s.replace(/\b([a-z])([a-z']*)/gi, (m, a, b) => a.toUpperCase() + b.toLowerCase());

export function parsePhone(s) {
  const m = s.match(/\(?\s*(\d{3})\s*\)?[\s.-]*(\d{3})[\s.-]*(\d{4})(?:\s*(?:[,;.]|ext\.?|x)\s*(\d{1,6}))?/i);
  if (!m) return { phone: '', ext: '' };
  return { phone: m[1] + m[2] + m[3], ext: m[4] || '' };
}
export function fmtPhone(p, ext) {
  if (!p) return '';
  const base = p.length === 10 ? `(${p.slice(0, 3)}) ${p.slice(3, 6)}-${p.slice(6)}` : p;
  return ext ? `${base} ext ${ext}` : base;
}
// tel: link that dials the number, waits, then dials the extension
export function telLink(p, ext) { return `tel:${p}${ext ? ',' + ext : ''}`; }

export function parseAppt(s) {
  const t = s.trim();
  if (!t) return null;
  let d, mo, y;
  let m = t.match(/(\d{1,2})\s+([a-z]{3,9})\.?,?\s+(\d{4})/i); // 14 Dec 2026
  if (m) { d = +m[1]; mo = MONTHS[m[2].toLowerCase().slice(0, 4)] || MONTHS[m[2].toLowerCase().slice(0, 3)]; y = +m[3]; }
  if (!mo) {
    m = t.match(/([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/i); // Dec 14, 2026
    if (m) { mo = MONTHS[m[1].toLowerCase().slice(0, 4)] || MONTHS[m[1].toLowerCase().slice(0, 3)]; d = +m[2]; y = +m[3]; }
  }
  if (!mo) {
    m = t.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); // 12/14/2026
    if (m) { mo = +m[1]; d = +m[2]; y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; }
  }
  if (!mo || !d || !y) return null;
  let time = null;
  const tm = t.match(/(\d{1,2})[:.](\d{2})\s*([ap])\.?\s*m/i) || t.match(/(\d{1,2})[:.](\d{2})(?!\d)/);
  if (tm) {
    let h = +tm[1];
    if (tm[3]) { const pm = tm[3].toLowerCase() === 'p'; if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
    if (h < 24 && +tm[2] < 60) time = `${String(h).padStart(2, '0')}:${tm[2]}`;
  }
  return { date: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`, time };
}

// "2025 ford expedition - pts" -> { year, make, model, extra:'pts' }
export function parseVehicle(line) {
  const m = line.match(/\b(19[89]\d|20[0-4]\d)\s+([a-z][a-z-]*)\s*(.*)$/i);
  if (!m) return null;
  let rest = m[3] || '';
  let extra = '';
  const dash = rest.match(/^(.*?)\s+[-–]\s+(.+)$/);
  if (dash) { rest = dash[1]; extra = dash[2]; }
  let makeKey = m[2].toLowerCase();
  let make = MAKE_ALIASES[makeKey];
  if (makeKey === 'land' && /^rover\b/i.test(rest)) rest = rest.replace(/^rover\s*/i, '');
  if (makeKey === 'alfa' && /^romeo\b/i.test(rest)) rest = rest.replace(/^romeo\s*/i, '');
  if (!make) make = titleCase(m[2]);
  const model = rest.trim().split(/\s+/).filter(Boolean).map((w) => (/\d/.test(w) || w.length <= 3 ? w.toUpperCase() : titleCase(w))).join(' ');
  return { year: m[1], make, model, extra: extra.trim() };
}

// Car Key (40%) vs Non-Car-Key (35%) from the "Job:" line and notes.
export function guessType(jobText, hasVehicle) {
  const j = (jobText || '').toLowerCase();
  if (/lock\s?out|re-?key|install|lock change|change lock|deadbolt|safe|residential|commercial|house|mailbox|door lock|lock repair/.test(j)) return 'other';
  if (/car key|key dup|duplicat|fob|transponder|ignition|smart key|prox|remote|program|all keys lost|akl|spare key|new key|key cut|vehicle|car/.test(j)) return 'car';
  return hasVehicle ? 'car' : 'other';
}

function finishTicket(t) {
  const out = {
    ticketId: t.id || '', reminder: !!t.reminder,
    customer: '', phone: '', ext: '', address: '', jobText: '', appt: null,
    year: '', make: '', model: '', notes: '', type: 'car',
  };
  const name = (t.name || '').trim();
  if (name && !/^(cx|customer|n\/?a|-+)$/i.test(name)) out.customer = titleCase(name);
  Object.assign(out, parsePhone(t.phone || ''));
  out.address = (t.address || '').replace(/,?\s*United States( of America)?\.?$/i, '').replace(/\s+,/g, ',').trim();
  out.jobText = (t.job || '').trim();
  out.appt = parseAppt(t.appt || '');
  const notes = [];
  for (const line of t.free) {
    if (!out.make) {
      const v = parseVehicle(line);
      if (v) { out.year = v.year; out.make = v.make; out.model = v.model; if (v.extra) notes.push(v.extra.toUpperCase()); continue; }
    }
    notes.push(line);
  }
  out.notes = notes.join('\n');
  out.type = guessType(out.jobText + ' ' + out.notes, !!out.make);
  out.incomplete = !out.customer && !out.phone && !out.address;
  return out;
}

// Main entry: returns a list of tickets found in the text (may be empty).
export function parseTickets(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').map(clean);
  const tickets = [];
  let cur = null, lastField = null, reminderNext = false;
  const close = () => { if (cur) tickets.push(finishTicket(cur)); cur = null; lastField = null; };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^appointment reminder/i.test(line)) { close(); reminderNext = true; continue; }
    const idm = line.match(ID_LINE);
    if (idm) {
      close();
      cur = { id: idm[1].toUpperCase(), reminder: reminderNext, free: [] };
      reminderNext = false; lastField = 'id';
      continue;
    }
    // A ticket pasted without its "ID:" line still counts if it starts with Name:
    if (!cur && /^name\s*[:;]/i.test(line)) { cur = { id: '', reminder: reminderNext, free: [] }; reminderNext = false; }
    if (!cur) continue;
    if (!line) { if (lastField === 'address') lastField = 'gap'; continue; }
    if (isStop(line)) { close(); continue; }
    const fm = line.match(FIELD);
    if (fm && fm[1].toLowerCase() !== 'id') {
      const k = fm[1].toLowerCase();
      cur[k] = fm[2].trim();
      lastField = k;
      continue;
    }
    if (lastField === 'address' && !cur.job) { cur.address = `${cur.address} ${line}`.trim(); continue; }
    if (lastField === 'name' || lastField === 'phone' || lastField === 'id') continue; // stray OCR text inside the field block
    cur.free.push(line);
    lastField = 'free';
  }
  close();
  // Same ID twice in one screenshot/paste: keep one, merging the details.
  const byId = new Map();
  const result = [];
  for (const t of tickets) {
    if (t.ticketId && byId.has(t.ticketId)) {
      const a = byId.get(t.ticketId);
      for (const k of Object.keys(t)) if (!a[k] && t[k]) a[k] = t[k];
      a.reminder = a.reminder && t.reminder;
      continue;
    }
    if (t.ticketId) byId.set(t.ticketId, t);
    result.push(t);
  }
  return result;
}

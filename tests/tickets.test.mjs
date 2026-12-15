// Tests for the job-ticket reader. All names, numbers and addresses are made up.
import assert from 'node:assert/strict';
import { parseTickets, parseAppt, parseVehicle, guessType, telLink, fmtPhone } from '../js/tickets.js';
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok -', name); };

const SCREEN = `9:05PM Mon Dec 14 QO ml = E&»
< Office Chat (2
Offered 100
8:11PM
ID: #AB1234C
Name: cx
Phone: (555) 010-2000,9622
Address: 12 Sample Rd, East
Haddam, CT 06423-1223, United
States
Job: New Car Key
Appt:
2023 toyota rav 4
ID: #ZZ9999Q
Name: mr. test
Phone: (555) 010-2000,2876
Address: 5 Example Dr, Bristol, CT |
06010-2381, United States
Job: New Car Key
Appt:
key fob ©
2025 ford expedition - pts
+ Write a message 2
R
N`;

const REMINDER = `9:07PM Mon Dec 14 Om T E&»
< Office Chat (3
what would be the update?
Appointment Reminder
ID: #6U882F4
Name: jane
Phone: (555) 010-4555,1628
Address: 9 Demo Path, Farmington, |
CT 06032-1982, United States
Job: Car Key Duplication
Appt: 14 Dec 2026, 07:00 PM
2014 chevy silverado - npts
hello Ronnie, pls call this cx, she
wants to schedule for tomorrow Vv
| You
1 2 3 4 5 6 7 8 9 0 &
Q Ww E R T Y uU | 0] P`;

test('finds two tickets in a screenshot and ignores chat clutter', () => {
  const t = parseTickets(SCREEN);
  assert.equal(t.length, 2);
  assert.equal(t[0].ticketId, 'AB1234C');
  assert.equal(t[0].customer, ''); // "cx" means no name given
  assert.equal(t[0].address, '12 Sample Rd, East Haddam, CT 06423-1223');
  assert.deepEqual([t[0].year, t[0].make, t[0].model], ['2023', 'Toyota', 'RAV 4']);
  assert.equal(t[0].appt, null);
  assert.equal(t[1].customer, 'Mr. Test');
  assert.equal(t[1].phone, '5550102000');
  assert.equal(t[1].ext, '2876');
  assert.equal(t[1].address, '5 Example Dr, Bristol, CT 06010-2381');
  assert.equal(t[1].notes, 'key fob\nPTS');
  assert.equal(t[1].type, 'car');
});

test('appointment reminder: flagged, time read, dispatcher chat and keyboard dropped', () => {
  const [t] = parseTickets(REMINDER);
  assert.equal(t.reminder, true);
  assert.equal(t.ticketId, '6U882F4');
  assert.deepEqual(t.appt, { date: '2026-12-14', time: '19:00' });
  assert.equal(t.make, 'Chevrolet');
  assert.equal(t.notes, 'NPTS');
});

test('pasted ticket without an ID line still works', () => {
  const t = parseTickets('Name: Bob Smith\nPhone: 555-010-7777\nAddress: 1 Main St, Hartford, CT\nJob: Car Lockout\nAppt: Dec 20, 2026 9:30 AM');
  assert.equal(t.length, 1);
  assert.equal(t[0].ticketId, '');
  assert.equal(t[0].type, 'other');
  assert.deepEqual(t[0].appt, { date: '2026-12-20', time: '09:30' });
});

test('same ticket twice in one paste is kept once', () => {
  assert.equal(parseTickets(SCREEN + '\n' + SCREEN).length, 2);
});

test('nothing found in ordinary text', () => {
  assert.equal(parseTickets('Offered 100\nCan\'t do').length, 0);
});

test('helpers', () => {
  assert.deepEqual(parseAppt('14 Dec 2026, 12:15 AM'), { date: '2026-12-14', time: '00:15' });
  assert.deepEqual(parseAppt('3 Jan 2027'), { date: '2027-01-03', time: null });
  assert.equal(parseAppt(''), null);
  assert.deepEqual(parseVehicle('2009 Suzuki SX4 Hatchback'), { year: '2009', make: 'Suzuki', model: 'SX4 Hatchback', extra: '' });
  assert.equal(parseVehicle('2017 land rover range rover').make, 'Land Rover');
  assert.equal(guessType('Residential Lockout', false), 'other');
  assert.equal(guessType('Rekey', false), 'other');
  assert.equal(guessType('Car Key Duplication', false), 'car');
  assert.equal(telLink('5550102000', '2876'), 'tel:5550102000,2876');
  assert.equal(fmtPhone('5550102000', '2876'), '(555) 010-2000 ext 2876');
});
console.log(`\n${n} tests passed`);

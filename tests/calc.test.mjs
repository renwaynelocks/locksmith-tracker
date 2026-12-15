import assert from 'node:assert/strict';
import * as C from '../js/calc.js';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('✓', name); };

// Expected numbers below are copied from real Rinvox Techs Payment Report lines.
t('report: $100 card lockout = $28.00', () => {
  const m = C.jobMath({ type: 'other', payments: [{ m: 'card', a: 10000 }] });
  assert.equal(m.cardFee, 1000); assert.equal(m.cut, 2800); assert.equal(m.owed, 2800);
});
t('report: $230 card rekey, $20 parts = $81.95 incl. parts', () => {
  const m = C.jobMath({ type: 'other', parts: 2000, payments: [{ m: 'card', a: 23000 }] });
  assert.equal(m.cut + m.parts, 8195);
});
t('report: $400 cash car key, $40 parts = $180.50, balance $219.50', () => {
  const m = C.jobMath({ type: 'car', parts: 4000, payments: [{ m: 'cash', a: 40000 }] });
  assert.equal(m.cut + m.parts, 18050); assert.equal(m.owed, -21950); assert.equal(m.cashCompany, 21950);
});
t('report: $180 cash car key from a $5.50 source = $66.50', () => {
  const m = C.jobMath({ type: 'car', techFee: 550, payments: [{ m: 'cash', a: 18000 }] });
  assert.equal(m.cut, 6650);
});
t('report: $240 card rekey, $30 parts = $91.60', () => {
  const m = C.jobMath({ type: 'other', parts: 3000, payments: [{ m: 'card', a: 24000 }] });
  assert.equal(m.cut + m.parts, 9160); assert.equal(m.owed, 9160);
});
t('split $100 card + $50 cash, $20 parts, car key', () => {
  const m = C.jobMath({ type: 'car', parts: 2000, payments: [{ m: 'card', a: 10000 }, { m: 'cash', a: 5000 }] });
  assert.equal(m.cut, 4800 - 350); // (150 - 10 card fee - 20 parts) x 40% - 3.50
  assert.equal(m.owed, m.cut + 2000 - 5000);
  assert.equal(m.cardCut + m.cardParts - m.cashCompany, m.owed);
});
t('weekly settlement with carry-over', () => {
  const jobs = [
    { date: '2026-12-01', type: 'car', ccPct: 0, techFee: 0, parts: 0, payments: [{ m: 'card', a: 10000 }] },   // +40 prev week
    { date: '2026-12-08', type: 'car', ccPct: 0, techFee: 0, parts: 2000, payments: [{ m: 'cash', a: 20000 }] }, // -108 this week
  ];
  const st = [{ week: '2026-11-30', actual: 3000 }]; // paid only $30 of $40
  const w = C.weekSettlement('2026-12-07', jobs, st);
  assert.equal(w.carryIn, 1000); assert.equal(w.weekOwed, -10800); assert.equal(w.due, -9800);
});
t('weeks start Monday', () => {
  assert.equal(C.weekStart('2026-12-11'), '2026-12-07'); // Fri -> Mon
  assert.equal(C.weekStart('2026-12-13'), '2026-12-07'); // Sun -> Mon
  assert.equal(C.weekStart('2026-12-07'), '2026-12-07');
});
t('net profit excludes parts', () => {
  const s = C.summarize([{ type: 'car', parts: 2000, payments: [{ m: 'card', a: 20000 }] }], [{ amount: 1500 }]);
  assert.equal(s.cuts, 6050); // (200 - 20 card fee - 20 parts) x 40% - 3.50
  assert.equal(s.net, 6050 - 1500);
  assert.equal(s.cardFees, 2000); assert.equal(s.techFees, 350);
});
t('keypad', () => {
  let s = ''; for (const k of ['1','5','0','.','5','0','9']) s = C.applyKey(s, k);
  assert.equal(s, '150.50');
  assert.equal(C.applyKey('0', '7'), '7');
  assert.equal(C.applyKey('', '.'), '0.');
});
t('bill due day clamps', () => assert.equal(C.billDueDate('2026-02', 31), '2026-02-28'));
t('goal estimate', () => {
  const g = C.goalProgress({ target: 100000 }, [{ amount: 10000, date: '2026-11-27' }, { amount: 10000, date: '2026-12-04' }], '2026-12-10');
  assert.equal(g.saved, 20000); assert.ok(g.reachDate > '2027-01-01');
});
t('report: $125 card lockout rounds half cents up = $35.88', () => {
  assert.equal(C.jobMath({ type: 'other', payments: [{ m: 'card', a: 12500 }] }).cut, 3588);
});
console.log(`\n${n} tests passed`);

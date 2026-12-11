import assert from 'node:assert/strict';
import * as C from '../js/calc.js';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('✓', name); };

t('your example: $200 car key, $20 key, card', () => {
  const m = C.jobMath({ type: 'car', parts: 2000, payments: [{ m: 'card', a: 20000 }] });
  assert.equal(m.remaining, 18000); assert.equal(m.cut, 7200); assert.equal(m.company, 10800);
  assert.equal(m.owed, 9200); // company owes me cut + parts
});
t('same job paid cash: I owe company $108', () => {
  const m = C.jobMath({ type: 'car', parts: 2000, payments: [{ m: 'cash', a: 20000 }] });
  assert.equal(m.owed, -10800); assert.equal(m.cashCompany, 10800);
});
t('non-car-key 35%', () => {
  const m = C.jobMath({ type: 'other', parts: 0, payments: [{ m: 'card', a: 15000 }] });
  assert.equal(m.cut, 5250); assert.equal(m.company, 9750);
});
t('split $100 card + $50 cash, $20 parts, car key', () => {
  const m = C.jobMath({ type: 'car', parts: 2000, payments: [{ m: 'card', a: 10000 }, { m: 'cash', a: 5000 }] });
  assert.equal(m.cut, 5200); // 130 * 40%
  assert.equal(m.owed, 5200 + 2000 - 5000);
  assert.equal(m.cardCut + m.cardParts - m.cashCompany, m.owed);
});
t('weekly settlement with carry-over', () => {
  const jobs = [
    { date: '2026-12-01', type: 'car', parts: 0, payments: [{ m: 'card', a: 10000 }] },   // +40 prev week
    { date: '2026-12-08', type: 'car', parts: 2000, payments: [{ m: 'cash', a: 20000 }] }, // -108 this week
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
  assert.equal(s.net, 7200 - 1500);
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
console.log(`\n${n} tests passed`);

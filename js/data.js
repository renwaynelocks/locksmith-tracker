// Domain helpers on top of the record store.
import * as db from './db.js';
import { inRange, addDays } from './calc.js';

export const DEFAULT_SETTINGS = { mileRate: 0.76, taxPct: 25, taxOn: true, savePct: 10 };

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

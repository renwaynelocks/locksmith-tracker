// End-to-end test: two simulated devices (iPhone + iPad), login, entries, sync, offline.
const { chromium, devices } = require('playwright');
const SHOTS = process.env.SHOTS || '/tmp/shots';
require('fs').mkdirSync(SHOTS, { recursive: true });
const APP = 'http://localhost:8080/';
const errors = [];
const ok = (cond, msg) => { if (!cond) throw new Error('FAIL: ' + msg); console.log('✓', msg); };

async function device(browser, name, dev) {
  const ctx = await browser.newContext({ ...dev, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${name}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${name}] ${e.message}`));
  return { ctx, page };
}
const tapKeys = async (page, s) => { for (const ch of s) await page.click(`.keypad [data-key="${ch}"]`); };
const text = (page, sel) => page.locator(sel).first().innerText();
const shot = (page, n) => page.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true });

(async () => {
  await fetch('http://localhost:8090/_reset');
  const browser = await chromium.launch();
  const phone = await device(browser, 'iphone', devices['iPhone 13']);
  const p = phone.page;

  // --- setup + login
  await p.goto(APP);
  await p.fill('#url', 'http://localhost:8090');
  await p.fill('#key', 'sb_publishable_test_key_123456');
  await p.click('#saveCfg');
  await p.fill('#email', 'me@test.com');
  await p.fill('#pw', 'wrong');
  await p.click('#loginBtn');
  await p.waitForSelector('#err:not(.hidden)');
  ok((await text(p, '#err')).includes('Wrong email'), 'wrong password shows error');
  await p.fill('#pw', 'pass1234');
  await p.click('#loginBtn');
  await p.waitForSelector('.tiles');
  ok(true, 'login works, home shows');
  await shot(p, '01-home-empty');

  // --- Job 1: $200 car key, card, $20 parts
  const t0 = Date.now();
  await p.click('a[href="#/job"]');
  await tapKeys(p, '200');
  await p.click('[data-group="parts"] [data-v="yes"]');
  await tapKeys(p, '20');
  ok((await text(p, '#preview')).includes('$60.50'), 'live preview shows $60.50 cut (after 10% card fee and $3.50 tech fee)');
  await shot(p, '02-log-job');
  await p.click('[data-act="save"]');
  await p.waitForSelector('.confirm-big');
  const conf = await text(p, '.confirm-big');
  ok(conf.includes('$60.50') && conf.includes('$20.00 parts') && conf.includes('Company owes you $80.50'), 'confirmation shows cut + parts + owed');
  console.log(`  (job entry took ${Date.now() - t0}ms of automated taps)`);
  await shot(p, '03-job-confirm');
  await p.click('[data-a="done"]');

  // --- Job 2: $150 non-car-key cash
  await p.click('a[href="#/job"]');
  await p.click('[data-group="type"] [data-v="other"]');
  await p.click('[data-group="method"] [data-v="cash"]');
  await tapKeys(p, '150');
  await p.click('[data-act="save"]');
  await p.waitForSelector('.confirm-big');
  ok((await text(p, '.confirm-big')).includes('$49.00') && (await text(p, '.confirm-big')).includes('owe company $101.00'), 'cash job: cut $49.00, owe company $101.00');
  await p.click('[data-a="another"]');

  // --- Job 3: split $100 card + $50 cash, car key, $20 parts
  await p.click('[data-group="method"] [data-v="split"]');
  await tapKeys(p, '100');
  await p.click('[data-amt="cash"]');
  await tapKeys(p, '50');
  await p.click('[data-group="parts"] [data-v="yes"]');
  await tapKeys(p, '20');
  await shot(p, '04-split-job');
  await p.click('[data-act="save"]');
  await p.waitForSelector('.confirm-big');
  ok((await text(p, '.confirm-big')).includes('$44.50') && (await text(p, '.confirm-big')).includes('Company owes you $14.50'), 'split job: cut $44.50, company owes $14.50');
  // Undo then re-save
  await p.click('[data-a="undo"]');
  await p.waitForTimeout(300);
  await p.click('[data-act="save"]');
  await p.waitForSelector('.confirm-big');
  await p.click('[data-a="done"]');

  // --- Expense $30 gas
  await p.click('a[href="#/expense"]');
  await tapKeys(p, '30');
  await p.click('[data-cat="cat-gas"]');
  await shot(p, '05-expense');
  await p.click('[data-act="save"]');
  await p.waitForSelector('.tiles');

  // Home snapshot: today = 60.50 + 49 + 44.50 = 154 ; week net = 154 - 30 = 124
  // owed = 80.50 - 101 + 14.50 = -6 (I owe company)
  await p.waitForTimeout(200);
  const snap = await text(p, '.snap');
  ok(snap.includes('$154') && snap.includes('$124') && snap.includes('I owe company') && snap.includes('$6'), 'home snapshot correct: ' + snap.replace(/\n/g, ' | '));
  await shot(p, '06-home');

  // --- Weekly view + settlement
  await p.click('#tabs a[href="#/weekly"]');
  await p.waitForSelector('.settle-card');
  const wk = await text(p, '.settle-card');
  ok(wk.includes('+$90.17') && wk.includes('+$33.33') && wk.includes('−$129.50') && wk.includes('$6.00'), 'weekly settlement breakdown');
  ok((await p.content()).includes('Week of'), 'Week of header present');
  await shot(p, '07-weekly');
  await p.click('[data-act="settle"]');
  await p.fill('#sAmt', '10');
  await p.click('[data-a="save"]');
  await p.waitForTimeout(400);
  ok((await text(p, '.settle-card')).includes('Difference of $4.00 carried'), 'partial settlement carries $4.00 forward');

  // --- End of day details
  await p.goto(APP + '#/eod');
  await p.waitForSelector('.list .item');
  ok((await p.locator('.list .item').count()) === 3, 'EOD lists 3 jobs');
  await p.locator('.list .item').first().click();
  await p.fill('#f_customer', 'John Smith');
  await p.fill('#f_year', '2019'); await p.fill('#f_make', 'Toyota'); await p.fill('#f_model', 'Camry');
  await p.fill('#f_jobNo', 'A1234');
  await shot(p, '08-eod-detail');
  await p.click('[data-act="done"]');
  await p.waitForTimeout(300);
  ok(p.url().includes('#/eod/'), 'moves to next incomplete job');
  await p.goto(APP + '#/eod');
  await p.waitForSelector('.list .item');
  ok((await text(p, 'main')).includes('1 of 3 jobs complete'), 'EOD shows 1 of 3 complete');
  await shot(p, '09-eod-list');

  // --- Mileage
  await p.goto(APP + '#/mileage');
  await tapKeys(p, '84.5');
  await p.click('[data-act="save"]');
  await p.waitForTimeout(300);
  ok((await text(p, '#miTotals')).includes('84.5 mi') && (await text(p, '#miTotals')).includes('$64.22'), 'mileage totals + deduction at $0.76');
  await shot(p, '10-mileage');

  // --- Bills
  await p.goto(APP + '#/bill/new');
  await p.fill('#name', 'Rent'); await p.fill('#amount', '1200'); await p.selectOption('#due', '1');
  await p.click('[data-act="save"]');
  await p.waitForURL(/#\/bills$/);
  await p.goto(APP + '#/bill/new');
  await p.fill('#name', 'Phone'); await p.fill('#amount', '85'); await p.selectOption('#due', '15');
  await p.click('[data-cat="Phone"]');
  await p.click('[data-act="save"]');
  await p.waitForSelector('[data-paid]');
  await p.locator('[data-paid]').last().click();
  await p.waitForTimeout(300);
  ok((await text(p, 'main')).includes('$1,285.00'), 'bills total $1,285');
  await shot(p, '11-bills');

  // --- One-off
  await p.goto(APP + '#/oneoff');
  await tapKeys(p, '45');
  await p.fill('#what', 'Haircut');
  await p.click('[data-act="save"]');
  await p.waitForTimeout(300);
  ok((await text(p, '#ooList')).includes('Haircut'), 'one-off saved and listed');

  // --- Savings
  await p.goto(APP + '#/goal/new');
  await p.click('[data-idea="KESS3 tuning tool"]');
  await p.fill('#target', '3000');
  await p.click('[data-act="save"]');
  await p.waitForURL(/#\/goal\/[^/]+$/);
  await p.waitForSelector('a[href^="#/contrib/new"]');
  await p.click('a[href^="#/contrib/new"]');
  await tapKeys(p, '250');
  await p.click('[data-act="save"]');
  await p.waitForTimeout(300);
  ok((await text(p, 'main')).includes('$250.00'), 'contribution recorded');
  await p.evaluate(() => { location.hash = '#/savings'; });
  await p.waitForTimeout(200);
  await shot(p, '12-savings');

  // --- Monthly
  await p.click('#tabs a[href="#/monthly"]');
  await p.waitForSelector('.chart svg');
  ok((await text(p, 'main')).includes('Left after bills'), 'monthly bills summary');
  await shot(p, '13-monthly');

  // --- Settings + categories
  await p.goto(APP + '#/categories');
  await p.fill('#newCat', 'Phone Mount'); await p.click('[data-act="add"]');
  await p.waitForTimeout(200);
  await p.goto(APP + '#/settings');
  await p.waitForTimeout(1500);
  await shot(p, '14-settings');

  // --- Wait for sync, then second device
  await p.waitForFunction(() => document.querySelector('#syncBtn')?.textContent.includes('Synced'), null, { timeout: 10000 });
  ok(true, 'iPhone synced');
  const pad = await device(browser, 'ipad', devices['iPad Pro 11 landscape'] || devices['iPad (gen 7) landscape']);
  const q = pad.page;
  await q.goto(APP);
  await q.fill('#url', 'http://localhost:8090'); await q.fill('#key', 'sb_publishable_test_key_123456'); await q.click('#saveCfg');
  await q.fill('#email', 'me@test.com'); await q.fill('#pw', 'pass1234'); await q.click('#loginBtn');
  await q.waitForSelector('.tiles');
  await q.waitForFunction(() => document.querySelector('.snap')?.textContent.includes('$154'), null, { timeout: 10000 });
  ok(true, 'iPad shows same data after sync');
  const cats = await q.evaluate(async () => { location.hash = '#/expense'; await new Promise((r) => setTimeout(r, 300)); return document.querySelector('#cats').innerText; });
  ok(cats.includes('Phone Mount') && (cats.match(/Gas/g) || []).length === 1, 'categories synced without duplicates');
  await q.goto(APP + '#/');
  await shot(q, '20-ipad-home');
  await q.goto(APP + '#/job');
  await shot(q, '21-ipad-job');
  await q.goto(APP + '#/weekly');
  await shot(q, '22-ipad-weekly');

  // --- Offline entry on the phone, syncs later
  await phone.ctx.setOffline(true);
  await p.goto(APP + '#/job').catch(() => {});
  await p.evaluate(() => { location.hash = '#/job'; });
  await p.waitForSelector('.keypad');
  await tapKeys(p, '99');
  await p.click('[data-act="save"]');
  await p.waitForSelector('.confirm-big');
  await p.click('[data-a="done"]');
  await p.waitForTimeout(1500);
  const offTxt = await text(p, '#syncBtn');
  ok(/Offline/.test(offTxt) && /1 waiting/.test(offTxt), 'offline: job saved locally, 1 waiting (' + offTxt + ')');
  await shot(p, '15-offline');
  await phone.ctx.setOffline(false);
  await p.evaluate(() => window.dispatchEvent(new Event('online')));
  await p.waitForFunction(() => document.querySelector('#syncBtn')?.textContent.includes('Synced'), null, { timeout: 10000 });
  ok(true, 'back online: uploaded');
  await q.goto(APP + '#/');
  await q.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await q.waitForFunction(() => document.querySelector('.snap')?.textContent.includes('186.14'), null, { timeout: 10000 });
  ok(true, 'iPad picked up offline job ($154.00 + $32.14 = $186.14)');

  // --- Edit + delete on iPad, phone sees it
  await q.goto(APP + '#/');
  await q.waitForSelector('.list .item');
  await q.locator('.list a[href^="#/job/"]').first().click();
  await q.waitForSelector('[data-act="delete"]');
  await q.click('[data-act="delete"]');
  await q.click('[data-a="yes"]');
  await q.waitForTimeout(1500);
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await p.goto(APP + '#/');
  await p.waitForFunction(() => document.querySelector('.snap')?.textContent.includes('$154'), null, { timeout: 10000 });
  ok(true, 'delete on iPad shows on iPhone');

  // --- Reload works offline (service worker)
  await p.reload();
  await p.waitForTimeout(800);
  await phone.ctx.setOffline(true);
  await p.reload();
  await p.waitForSelector('.tiles', { timeout: 5000 });
  ok(true, 'app opens while offline');
  await phone.ctx.setOffline(false);

  await browser.close();
  const real = errors.filter((e) => !/Failed to load resource|ERR_INTERNET_DISCONNECTED|net::|400 \(Bad Request\)/.test(e));
  console.log(real.length ? 'Console errors:\n' + real.join('\n') : '✓ no console errors');
  if (real.length) process.exit(1);
})().catch((e) => { console.error(e); console.log(errors.join('\n')); process.exit(1); });

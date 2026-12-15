// Calendar entry with a two-day window and no time (made-up customer).
const { chromium, devices } = require('playwright');
const ok = (c, m) => { if (!c) throw new Error('FAIL: ' + m); console.log('✓', m); };
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
(async () => {
  await fetch('http://localhost:8090/_reset');
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 })).newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('http://localhost:8080/');
  await p.fill('#url', 'http://localhost:8090'); await p.fill('#key', 'sb_publishable_test_key_123456'); await p.click('#saveCfg');
  await p.fill('#email', 'me@test.com'); await p.fill('#pw', 'pass1234'); await p.click('#loginBtn');
  await p.waitForSelector('.tiles');
  const d1 = new Date(); const d2 = new Date(Date.now() + 864e5); const d3 = new Date(Date.now() + 2 * 864e5);
  await p.evaluate((h) => { location.hash = h; }, `#/appt/new?d=${ymd(d1)}`); await p.waitForTimeout(300);
  await p.fill('#a_dateEnd', ymd(d2)); await p.fill('#a_customer', 'Test Window'); await p.click('[data-act="save"]');
  await p.waitForTimeout(400);
  const t1 = await p.locator('.appt-card').first().innerText();
  ok(/any time/.test(t1) && /Test Window/.test(t1), 'shows on first day as a window: ' + t1.split('\n')[0]);
  await p.evaluate((h) => { location.hash = h; }, `#/calendar?d=${ymd(d2)}`); await p.waitForTimeout(300);
  ok(/Test Window/.test(await p.locator('main').innerText()), 'shows on second day');
  await p.evaluate((h) => { location.hash = h; }, `#/calendar?d=${ymd(d3)}`); await p.waitForTimeout(300);
  ok(!/Test Window/.test(await p.locator('main').innerText()), 'not on the third day');
  await p.evaluate(() => { location.hash = '#/'; }); await p.waitForTimeout(300);
  ok(/any time/.test(await p.locator('.today-card').innerText()), 'Home card shows the window');
  ok(!errors.length, 'no page errors ' + errors.join());
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });

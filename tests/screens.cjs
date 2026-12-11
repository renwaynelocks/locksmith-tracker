// Viewport screenshots of every screen on iPhone + iPad (uses data already on the test server).
const { chromium, devices } = require('playwright');
const OUT = process.env.SHOTS || '/tmp/shots';
const APP = 'http://localhost:8080/';
(async () => {
  const b = await chromium.launch();
  for (const [name, dev] of [['iphone', devices['iPhone SE']], ['iphone13', devices['iPhone 13']], ['ipad', devices['iPad Pro 11']], ['ipadL', devices['iPad Pro 11 landscape']]]) {
    const ctx = await b.newContext({ ...dev, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(APP); await p.fill('#url', 'http://localhost:8090'); await p.fill('#key', 'sb_publishable_test_key_123456'); await p.click('#saveCfg');
    await p.fill('#email', 'me@test.com'); await p.fill('#pw', 'pass1234'); await p.click('#loginBtn'); await p.waitForSelector('.tiles');
    await p.waitForFunction(() => document.querySelector('#syncBtn')?.textContent.includes('Synced'));
    const pages = (process.env.PAGES || '/,/job,/expense,/eod,/mileage,/bills,/oneoff,/weekly,/monthly,/savings,/settings').split(',');
    for (const r of pages) {
      await p.evaluate((h) => { location.hash = '#' + h; }, r);
      await p.waitForTimeout(350);
      if (process.env.SCROLL) await p.evaluate((y) => window.scrollTo(0, +y), process.env.SCROLL);
      await p.screenshot({ path: `${OUT}/${name}-${r.replace(/\//g, '_') || 'home'}.png` });
    }
    if (errs.length) console.log(name, errs);
    await ctx.close();
  }
  await b.close();
  console.log('done');
})();

// Is the Save button visible without scrolling when installed on the home screen?
// Viewport = screen height minus the top (notch) and bottom (home bar) safe areas.
const { chromium } = require('playwright');
const phones = [['iPhone SE (2nd/3rd)', 375, 667 - 20], ['iPhone 13/14', 390, 844 - 47 - 34], ['iPhone 15/16 Pro', 393, 852 - 59 - 34], ['iPhone Pro Max', 430, 932 - 59 - 34]];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  await p.goto('http://localhost:8080/'); await p.fill('#url', 'http://localhost:8090'); await p.fill('#key', 'sb_publishable_test_key_123456'); await p.click('#saveCfg');
  await p.fill('#email', 'me@test.com'); await p.fill('#pw', 'pass1234'); await p.click('#loginBtn'); await p.waitForSelector('.tiles');
  for (const [name, w, h] of phones) {
    await p.setViewportSize({ width: w, height: h });
    const res = [];
    for (const parts of ['no', 'yes']) {
      await p.evaluate(() => { location.hash = '#/'; }); await p.waitForTimeout(100);
      await p.evaluate(() => { location.hash = '#/job'; }); await p.waitForTimeout(150);
      if (parts === 'yes') await p.click('[data-group="parts"] [data-v="yes"]');
      for (const page of ['job', 'expense']) {
        if (page === 'expense') { if (parts === 'yes') continue; await p.evaluate(() => { location.hash = '#/expense'; }); await p.waitForTimeout(150); }
        const bottom = await p.evaluate(() => document.querySelector('[data-act="save"]').getBoundingClientRect().bottom);
        res.push(`${page}${page === 'job' ? (parts === 'yes' ? '+parts' : '') : ''}: ${bottom <= h ? 'fits' : `needs ${Math.ceil(bottom - h)}px scroll`}`);
      }
    }
    console.log(`${name} (${w}x${h}): ${res.join(' | ')}`);
  }
  await b.close();
})();

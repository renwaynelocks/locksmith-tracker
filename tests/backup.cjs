const { chromium, devices } = require('playwright');
const ok = (c, m) => { if (!c) throw new Error('FAIL ' + m); console.log('✓', m); };
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, acceptDownloads: true }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8080/'); await p.fill('#url', 'http://localhost:8090'); await p.fill('#key', 'sb_publishable_test_key_123456'); await p.click('#saveCfg');
  await p.fill('#email', 'me@test.com'); await p.fill('#pw', 'pass1234'); await p.click('#loginBtn'); await p.waitForSelector('.tiles');
  await p.waitForFunction(() => document.querySelector('#syncBtn')?.textContent.includes('Synced'));
  await p.evaluate(() => { location.hash = '#/settings'; }); await p.waitForSelector('[data-act="backup"]');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act="backup"]')]);
  const file = '/tmp/claude-0/s/583379981777/scratchpad/backup.json'; await dl.saveAs(file);
  const json = JSON.parse(require('fs').readFileSync(file, 'utf8'));
  ok(json.app === 'locksmith-tracker' && json.records.length > 10, `backup file has ${json.records.length} entries`);
  // delete a job, then restore
  await p.evaluate(() => { location.hash = '#/'; }); await p.waitForSelector('.list a[href^="#/job/"]');
  const before = await p.locator('.snap').innerText();
  await p.locator('.list a[href^="#/job/"]').first().click();
  // edit date to yesterday first
  await p.waitForSelector('#jobDt');
  const v = await p.inputValue('#jobDt');
  const d = new Date(v); d.setDate(d.getDate() - 1);
  const pad = (n) => String(n).padStart(2, '0');
  await p.fill('#jobDt', `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T09:30`);
  await p.click('[data-act="save"]'); await p.waitForTimeout(400);
  const after = await p.locator('.snap').innerText();
  ok(before !== after, 'moving a job to yesterday changes today’s take-home');
  await p.evaluate(() => { location.hash = '#/settings'; }); await p.waitForSelector('#restoreFile');
  await p.setInputFiles('#restoreFile', file);
  await p.click('[data-a="yes"]'); await p.waitForTimeout(500);
  await p.evaluate(() => { location.hash = '#/'; }); await p.waitForTimeout(300);
  ok((await p.locator('.snap').innerText()) === before, 'restore brings the job back to its backed-up version');
  ok(!errs.length, 'no page errors ' + errs.join(';'));
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });

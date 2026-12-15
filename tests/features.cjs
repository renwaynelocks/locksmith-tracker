// End-to-end test for: job ticket reader (paste + photo), daily calendar, expense boxes.
// All ticket names, phone numbers and addresses are made up.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const SHOTS = process.env.SHOTS || '/tmp/shots';
fs.mkdirSync(SHOTS, { recursive: true });
const APP = 'http://localhost:8080/';
const errors = [];
const ok = (cond, msg) => { if (!cond) throw new Error('FAIL: ' + msg); console.log('✓', msg); };
const tapKeys = async (page, s) => { for (const ch of s) await page.click(`.keypad [data-key="${ch}"]`); };
const text = (page, sel) => page.locator(sel).first().innerText();
const shot = (page, n) => page.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true });
const hash = (page, h) => page.evaluate((x) => { location.hash = x; }, h).then(() => page.waitForTimeout(250));

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const now = new Date();
const todayTxt = `${now.getDate()} ${MON[now.getMonth()]} ${now.getFullYear()}`;
const pad = (n) => String(n).padStart(2, '0');
const todayYmd = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

const PASTE = `ID: #TST001A
Name: mr. sample
Phone: (555) 010-2000,2876
Address: 5 Example Dr, Bristol, CT
06010-2381, United States
Job: New Car Key
Appt:
key fob
2025 ford expedition - pts
ID: #TST002B
Name: jane demo
Phone: (555) 010-4555,1628
Address: 9 Demo Path, Farmington, CT 06032
Job: Residential Lockout
Appt: ${todayTxt}, 11:59 PM`;

const REMINDER = `Appointment Reminder
ID: #TST001A
Name: mr. sample
Phone: (555) 010-2000,2876
Address: 5 Example Dr, Bristol, CT 06010-2381, United States
Job: New Car Key
Appt: ${todayTxt}, 11:30 PM
2025 ford expedition - pts`;

(async () => {
  await fetch('http://localhost:8090/_reset');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', (e) => errors.push(e.message));

  await p.goto(APP);
  await p.fill('#url', 'http://localhost:8090');
  await p.fill('#key', 'sb_publishable_test_key_123456');
  await p.click('#saveCfg');
  await p.fill('#email', 'me@test.com'); await p.fill('#pw', 'pass1234'); await p.click('#loginBtn');
  await p.waitForSelector('.tiles');
  ok(await p.locator('#tabs a[href="#/calendar"]').count() === 1, 'Calendar tab in the bottom bar');
  ok(await p.locator('.quicknav a[href="#/savings"]').count() === 1 && await p.locator('.quicknav a[href="#/boxes"]').count() === 1, 'Savings + Expenses on Home');

  // --- Paste two tickets
  await p.fill('.paste-in', PASTE);
  await p.click('.read-btn');
  await p.waitForSelector('.tk-list');
  ok(await p.locator('.tk').count() === 2, 'check screen lists 2 tickets');
  const sheetTxt = await text(p, '.sheet');
  ok(sheetTxt.includes('Mr. Sample · 2025 Ford Expedition') && sheetTxt.includes('No time set') && sheetTxt.includes('11:59 PM'), 'ticket details read');
  const t2Type = await p.locator('.tk[data-i="1"] [data-group="type1"] button.on').getAttribute('data-v');
  ok(t2Type === 'other', 'lockout guessed as Non-Car-Key');
  await shot(p, 'f01-check-sheet');
  await p.click('#tkAdd');
  await p.waitForURL(/#\/calendar/);
  await p.waitForSelector('.appt-card');
  ok(await p.locator('.appt-card').count() === 2, 'both on the calendar');
  const first = await text(p, '.appt-card');
  ok(first.includes('No time set') && first.includes('(555) 010-2000 ext 2876'), 'no-time job listed first, phone with ext');
  ok(await p.locator('.appt-card a[href="tel:5550102000,2876"]').count() === 1, 'Call dials number then extension');
  ok(await p.locator('.appt-card a[href^="https://maps.apple.com/?daddr="]').count() === 2, 'Directions opens Apple Maps');
  await shot(p, 'f02-calendar');

  // --- Reminder for the same ticket: updates the time, no duplicate
  await hash(p, '#/');
  await p.fill('.paste-in', REMINDER);
  await p.click('.read-btn');
  await p.waitForSelector('.tk-list');
  ok((await text(p, '.tk')).includes('Updates time'), 'reminder recognized as an update');
  await p.click('#tkAdd');
  await p.waitForSelector('.appt-card');
  await p.waitForTimeout(200);
  ok(await p.locator('.appt-card').count() === 2, 'no duplicate after reminder');
  ok((await text(p, '.appt-card')).includes('11:30 PM'), 'appointment time updated to 11:30 PM');

  // --- Home card
  await hash(p, '#/');
  const tc = await text(p, '.today-card');
  ok(tc.includes('2 to do') && tc.includes('next at 11:30 PM'), 'Home shows today’s jobs and next time');
  await shot(p, 'f03-home');

  // --- Complete the first job
  await hash(p, '#/calendar');
  await p.click('.appt-card a[href^="#/job?appt="]');
  await p.waitForSelector('.appt-for');
  ok((await text(p, '#hdr h1')) === 'Complete Job' && (await text(p, '.appt-for')).includes('Mr. Sample'), 'Complete opens Log Job with the customer');
  ok(await p.locator('[data-group="type"] button.on[data-v="car"]').count() === 1, 'job type carried over');
  await tapKeys(p, '150');
  await p.click('[data-act="fee"]');
  ok((await text(p, '#preview')).includes('$48.50') && (await text(p, '#preview')).includes('fee $5.50'), 'fee switch: $5.50 fee gives $48.50');
  await p.click('[data-act="fee"]');
  await shot(p, 'f04-complete-job');
  await p.click('[data-act="save"]');
  await p.waitForSelector('.confirm-big');
  ok((await text(p, '.confirm-big')).includes('$50.50'), 'cut $50.50 on $150 card car key (after fees)');
  await p.click('[data-a="done"]');
  await p.waitForURL(/#\/calendar/);
  await p.waitForSelector('.appt-card.done');
  ok((await text(p, '.appt-card.done')).includes('$150.00'), 'calendar shows job done with amount');
  // details went onto the job
  await hash(p, '#/eod');
  const eod = await text(p, 'main');
  ok(eod.includes('Mr. Sample') && eod.includes('#TST001A') && eod.includes('Complete'), 'End-of-Day details filled from the ticket');

  // --- Cancel the second
  await hash(p, '#/calendar');
  await p.click('.appt-card.scheduled .more-btn');
  await p.click('[data-a="cancel"]');
  await p.waitForSelector('.appt-card.cancelled');
  ok(true, 'job marked cancelled');
  await shot(p, 'f05-calendar-done');

  // --- Week totals ignore scheduled/cancelled jobs
  await hash(p, '#/');
  ok((await text(p, '.snap')).includes('1 job today'), 'only the completed job counts in totals');

  // --- Expenses with Where, Card/Cash, Good/Bad
  async function logExpense(amount, where, pay, mark, tapBox) {
    await hash(p, '#/expense');
    await tapKeys(p, amount);
    await p.fill('#where', where);
    await p.waitForTimeout(250);
    if (tapBox) await p.click(`[data-cat="${tapBox}"]`);
    if (pay) await p.click(`[data-group="pay"] [data-v="${pay}"]`);
    if (mark) await p.click(`[data-group="mark"] [data-v="${mark}"]`);
    const box = await p.locator('#cats .chip.on').getAttribute('data-cat');
    await p.click('[data-act="save"]');
    await p.waitForURL((u) => u.hash === '#/' || u.hash === '');
    return box;
  }
  ok(await logExpense('14', 'Wawa', 'card', 'good') === 'cat-food', 'Wawa auto-sorted into Food');
  ok(await logExpense('24', 'Pizza Palace', 'card', 'bad') === 'cat-food', 'pizza auto-sorted into Food');
  ok(await logExpense('15', 'Taco truck', 'cash', 'bad') === 'cat-food', 'cash expense saved');
  ok(await logExpense('40', 'Shell', 'card', 'good') === 'cat-gas', 'Shell auto-sorted into Gas');
  await logExpense('30', 'Costco', 'card', '', 'cat-gas');
  ok(await logExpense('20', 'costco', 'card', '') === 'cat-gas', 'learned: Costco goes to Gas after moving it once');
  await hash(p, '#/expense');
  await shot(p, 'f06-log-expense');

  // --- Boxes
  await hash(p, '#/boxes');
  const bx = await text(p, 'main');
  ok(bx.includes('6 expenses') && bx.includes('$143.00'), 'boxes total $143 for the week');
  ok(bx.includes('Bad spending this week: $39.00') && bx.includes('Add a savings goal'), 'bad spending shown');
  const foodRow = await p.locator('.box-row', { hasText: 'Food' }).innerText();
  ok(foodRow.includes('Food') && foodRow.includes('$53.00') && foodRow.includes('Card $38 · Cash $15') && foodRow.includes('Bad $39.00'), 'Food box: amount, card/cash, bad');
  await shot(p, 'f07-boxes');
  await p.locator('.box-row', { hasText: 'Food' }).click();
  await p.waitForSelector('.fchips');
  ok(/card/i.test(await text(p, '#exList')) && /cash/i.test(await text(p, '#exList')) && await p.locator('.sec-head').count() === 2, 'inside Food: Card and Cash sections');
  ok(await p.locator('#exList .dot.bd').count() === 2 && await p.locator('#exList .dot.gd').count() === 1, 'red and blue marks next to names');
  await shot(p, 'f08-box-food');
  await p.click('[data-f="bad"]');
  ok(await p.locator('#exList .ex-row').count() === 2, 'Bad filter shows only bad');
  await p.click('[data-f="cash"]');
  ok(await p.locator('#exList .ex-row').count() === 1, 'Cash filter');
  await p.click('[data-group="period"] [data-v="month"]');
  await p.waitForTimeout(250);
  ok((await text(p, 'main')).includes(now.toLocaleString('en-US', { month: 'long' })), 'Month view');

  // --- Photo reader: make a dark-mode screenshot of a ticket and read it
  const img = await browser.newPage({ viewport: { width: 760, height: 900 }, deviceScaleFactor: 2 });
  await img.setContent(`<body style="margin:0;background:#000;color:#fff;font:22px -apple-system,Helvetica,Arial;padding:30px">
    <div style="color:#ccc">9:07PM Mon Dec 14</div><div style="margin:14px 0">&lt; Office Chat</div>
    <div style="background:#262626;border-radius:18px;padding:18px;line-height:1.5;width:560px">
    ID: #PHO7777<br>Name: photo test<br>Phone: (555) 010-9999,4321<br>Address: 77 Picture Ln, Hartford, CT 06103, United States<br>
    Job: Car Key Duplication<br>Appt: ${todayTxt}, 09:15 PM<br>2019 honda civic - npts</div>
    <div style="margin-top:30px;color:#888">+ Write a message</div></body>`);
  const photo = `${SHOTS}/synthetic-ticket.png`;
  await img.screenshot({ path: photo });
  await img.close();
  await hash(p, '#/');
  const t0 = Date.now();
  await p.setInputFiles('.photo-in', photo);
  await p.waitForSelector('.tk-list', { timeout: 120000 });
  const ph = await text(p, '.tk');
  console.log(`  (photo read in ${Date.now() - t0}ms including first-time reader load)`);
  ok(ph.includes('Photo Test') && ph.includes('2019 Honda Civic') && ph.includes('9:15 PM'), 'photo of a dark-mode ticket read correctly');
  await p.click('#tkAdd');
  await p.waitForURL(/#\/calendar/);
  ok((await text(p, 'main')).includes('#PHO7777'), 'photo ticket on calendar');

  // --- Reader works offline after first use
  await ctx.setOffline(true);
  await hash(p, '#/');
  await p.setInputFiles('.photo-in', photo);
  await p.waitForSelector('.tk-list', { timeout: 60000 });
  ok((await text(p, '.tk')).includes('Already in calendar'), 'photo reader works offline, knows it is already on the calendar');
  await p.click('[data-a="cancel"]');
  await ctx.setOffline(false);

  await p.waitForFunction(() => document.querySelector('#syncBtn')?.textContent.includes('Synced'), null, { timeout: 15000 });
  const server = await (await fetch('http://localhost:8090/_debug')).json();
  const kinds = server.rows.map((r) => r.kind);
  ok(kinds.filter((k) => k === 'appt').length === 3 && server.rows.some((r) => r.id === 'ap:TST001A') && server.rows.filter((r) => r.kind === 'expense' && r.data.pay && r.data.where).length === 6, 'calendar jobs and expenses uploaded to the cloud');
  const errs = errors.filter((e) => !/400 \(Bad Request\)|Failed to load resource/.test(e));
  ok(!errs.length, 'no console errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });

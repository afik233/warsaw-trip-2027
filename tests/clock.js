// Clock card: Israel vs Poland time on the Now screen
const { chromium, check, newPage, summary, devices } = require('./helpers');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://api.open-meteo.com/**', r => r.fulfill({ status: 503, body: '' }));
  const page = await newPage(ctx);
  const clock = async (q) => {
    await page.goto('http://127.0.0.1:8090/' + q + '#/now'); await page.waitForSelector('#clockCard');
    return page.evaluate(() => ({ pl: document.querySelector('[data-clock=pl]').textContent, il: document.querySelector('[data-clock=il]').textContent, diff: document.querySelector('[data-clock=diff]').textContent, card: document.querySelector('#clockCard').innerText }));
  };
  let c = await clock('?now=2027-01-07T14:00');
  check('during trip: Warsaw 14:00 -> Israel 15:00', c.pl === '14:00' && c.il === '15:00', JSON.stringify(c));
  check('diff text says Israel one hour ahead', c.diff.includes('שעה אחת קדימה'), c.diff);
  check('labels show ורשה · קרקוב and ישראל', c.card.includes('ורשה · קרקוב') && c.card.includes('ישראל'));
  const order = await page.evaluate(() => { const h = [...document.querySelectorAll('main h3')].map(x => x.textContent); return h.findIndex(x => x.includes('השעה')) < h.findIndex(x => x.includes('מזג אוויר')); });
  check('clock card sits right before the weather card', order);
  c = await clock('?now=2027-01-07T23:30');
  check('midnight crossing: Israel 00:30 with next-day date shown', c.il === '00:30' && c.card.includes('6 8.1') === false && /8\.1/.test(c.card), JSON.stringify(c));
  c = await clock('?now=2026-12-20T10:00');
  check('before trip: card shown (10:00 -> 11:00)', c.pl === '10:00' && c.il === '11:00');
  c = await clock('?now=2027-01-20T10:00');
  check('after trip: card shown', c.pl === '10:00' && c.il === '11:00');
  c = await clock('?now=2027-03-27T12:00');
  check('DST gap (Israel summer, Poland winter): 2 hours ahead', c.il === '14:00' && c.diff.includes('2 שעות'), JSON.stringify(c));
  c = await clock('');
  const real = await page.evaluate(() => { const f = tz => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()); return { pl: f('Europe/Warsaw'), il: f('Asia/Jerusalem') }; });
  check('real time matches device clock in both zones', c.pl === real.pl && c.il === real.il, JSON.stringify([c, real]));
  // tick updates without full re-render
  await page.evaluate(() => { document.querySelector('[data-clock=il]').textContent = '99:99'; window.__marker = document.querySelector('main h1'); });
  await page.waitForTimeout(10500);
  const ticked = await page.evaluate(() => ({ il: document.querySelector('[data-clock=il]').textContent, same: window.__marker === document.querySelector('main h1') }));
  check('clock refreshes every 10s by itself', ticked.il !== '99:99', JSON.stringify(ticked));
  // large text: no horizontal overflow
  await page.evaluate(() => localStorage.setItem('textSize', 'xl'));
  await page.goto('http://127.0.0.1:8090/?now=2027-01-07T14:00#/now'); await page.waitForSelector('#clockCard');
  await page.evaluate(() => document.documentElement.setAttribute('data-size', 'xl'));
  const ov = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  check('no horizontal overflow at XL text', ov);
  await page.screenshot({ path: '/tmp/clock.png' });
  // offline single file
  const p2 = await newPage(ctx);
  await p2.goto('file:///home/user/app/dist-test/warsaw-trip-offline.html?now=2027-01-08T09:15#/now'); await p2.waitForSelector('#clockCard');
  const o = await p2.evaluate(() => [document.querySelector('[data-clock=pl]').textContent, document.querySelector('[data-clock=il]').textContent]);
  check('offline file shows clock (09:15 / 10:15)', o[0] === '09:15' && o[1] === '10:15', o.join());
  const errs = page._errors.concat(p2._errors).filter(e => !e.includes('503')); check('no JS errors (mocked weather 503 ignored)', errs.length === 0, errs.join('|'));
  await browser.close(); process.exit(summary() ? 1 : 0);
})();

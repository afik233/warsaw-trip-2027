// Walking estimate only when it makes sense (fallback origin = Warsaw hotel)
const { chromium, check, newCtx, newPage, summary } = require('./helpers');
const BASE = 'http://127.0.0.1:8090/';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const ctx = await newCtx(browser); const page = await newPage(ctx);
  await page.goto(BASE + '?now=2027-01-10T11:00#/now'); await page.waitForSelector('.card.hl');
  let t = await page.locator('.card.hl').innerText();
  check('Krakow next event: no absurd walking time from Warsaw hotel', !t.includes('זמן הגעה ברגל') && !t.includes('רחוק להליכה'), t.replace(/\n/g, ' '));
  await page.goto(BASE + '?now=2027-01-07T12:10#/now'); await page.waitForSelector('.card.hl');
  t = await page.locator('.card.hl').innerText();
  check('Warsaw next event nearby: walking time still shown', t.includes('זמן הגעה ברגל'), t.replace(/\n/g, ' '));
  await page.goto(BASE + '#/places'); await page.waitForSelector('main');
  await page.fill('input[type=search]', 'Kraków'); await page.waitForTimeout(300);
  t = await page.locator('main').innerText();
  check('Places: Krakow places show distance without walking minutes', /ק"מ מהמלון/.test(t) && !/\d{3,} דק' הליכה/.test(t), t.slice(0, 300).replace(/\n/g, ' '));
  await page.fill('input[type=search]', 'Demo Bistro'); await page.waitForTimeout(300);
  check('Places: nearby place keeps walking minutes', /דק' הליכה/.test(await page.locator('main').innerText()));
  check('no JS errors', page._errors.length === 0, page._errors.join('|'));
  await browser.close(); process.exit(summary() ? 1 : 0);
})();

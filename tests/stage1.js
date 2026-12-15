const { chromium, check, newCtx, newPage, summary } = require('./helpers');
const BASE = process.env.BASE || 'http://127.0.0.1:8090/';
const SHOT = process.env.SHOT || '/tmp/shots';
(async () => {
  require('fs').mkdirSync(SHOT, { recursive: true });
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  for (const theme of ['light', 'dark']) {
    const ctx = await newCtx(browser);
    const page = await newPage(ctx);
    await page.goto(BASE + '?now=2027-01-07T12:10#/now');
    await page.evaluate(t => localStorage.setItem('theme', JSON.stringify(t)), theme);
    await page.reload();
    await page.waitForSelector('h1');
    check(`[${theme}] html dir=rtl lang=he`, await page.evaluate(() => document.documentElement.dir === 'rtl' && document.documentElement.lang === 'he'));
    check(`[${theme}] theme applied`, (await page.evaluate(() => document.documentElement.dataset.theme)) === theme);
    for (const [hash, expect] of [['#/now', 'חמישי 7.1'], ['#/days', 'ימים'], ['#/days/2027-01-10', 'טיול יום לקרקוב'], ['#/places', 'מקומות'], ['#/place/rest-a', 'מסעדת דוגמה א'], ['#/tools', 'כלים'], ['#/tools/emergency', 'חירום'], ['#/tools/bookings', 'הזמנות'], ['#/tools/convert', 'זלוטי'], ['#/tools/split', 'חשבון וטיפ'], ['#/tools/expenses', 'מי חייב למי'], ['#/tools/shopping', 'רשימת קניות'], ['#/tools/settings', 'תצוגה והתקנה'], ['#/nope', 'הדף לא נמצא'], ['#/place/xxx', 'המקום לא נמצא']]) {
      await page.evaluate(h => location.hash = h, hash);
      await page.waitForTimeout(80);
      const txt = await page.locator('main').innerText();
      check(`[${theme}] route ${hash} renders`, txt.includes(expect), txt.slice(0, 60).replace(/\n/g, ' '));
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      check(`[${theme}] route ${hash} no horizontal overflow`, !overflow);
      if (theme === 'light' || hash === '#/now' || hash === '#/place/rest-a') await page.screenshot({ path: `${SHOT}/s1-${theme}-${hash.replace(/[#\/]/g, '_')}.png`, fullPage: true });
    }
    // tab bar navigation by tapping
    await page.evaluate(() => location.hash = '#/now');
    for (const [tab, h] of [['ימים', '#/days'], ['מקומות', '#/places'], ['כלים', '#/tools'], ['עכשיו', '#/now']]) {
      await page.locator('.tabbar a', { hasText: tab }).click();
      await page.waitForTimeout(60);
      const cur = await page.evaluate(() => location.hash);
      const active = await page.locator('.tabbar a[aria-current="page"]').innerText();
      check(`[${theme}] tab "${tab}" → ${h} & highlighted`, cur === h && active.includes(tab), cur + ' / ' + active);
    }
    // place page highlights "places" tab
    await page.evaluate(() => location.hash = '#/place/rest-a');
    await page.waitForTimeout(60);
    check(`[${theme}] place page highlights מקומות tab`, (await page.locator('.tabbar a[aria-current="page"]').innerText()).includes('מקומות'));
    // contrast-ish: text vs bg differ
    const cols = await page.evaluate(() => { const s = getComputedStyle(document.body); return [s.color, s.backgroundColor]; });
    check(`[${theme}] text/background colors differ`, cols[0] !== cols[1], cols.join(' vs '));
    check(`[${theme}] no JS errors`, page._errors.length === 0, page._errors.join(' | '));
    await ctx.close();
  }
  // auto theme by sunset: Warsaw sunset ~15:45 in Jan
  const ctx = await newCtx(browser); const page = await newPage(ctx);
  for (const [t, exp] of [['2027-01-07T12:00', 'light'], ['2027-01-07T16:30', 'dark'], ['2027-01-07T06:30', 'dark'], ['2027-01-07T08:30', 'light'], ['2026-06-20T21:00', 'light'], ['2026-06-20T21:30', 'dark']]) {
    await page.goto(BASE + `?now=${t}#/now`); await page.waitForSelector('h1');
    check(`auto theme at ${t} = ${exp}`, (await page.evaluate(() => document.documentElement.dataset.theme)) === exp);
  }
  // text size
  await page.goto(BASE + '#/tools/settings'); await page.waitForSelector('h1');
  await page.locator('[data-size-set="xl"]').click();
  check('text size XL applies (24px)', (await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)) === '24px');
  await page.screenshot({ path: `${SHOT}/s1-size-xl.png` });
  await page.locator('[data-size-set="m"]').click();
  // small android viewport
  await page.setViewportSize({ width: 360, height: 740 });
  for (const h of ['#/now', '#/places', '#/place/rest-a', '#/tools/expenses']) { await page.evaluate(x => location.hash = x, h); await page.waitForTimeout(60);
    check(`360px ${h} no horizontal overflow`, !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1))); }
  check('no JS errors (theme/size)', page._errors.length === 0, page._errors.join(' | '));
  await browser.close();
  process.exit(summary() ? 1 : 0);
})();

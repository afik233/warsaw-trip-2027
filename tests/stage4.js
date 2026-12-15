const { chromium, check, newCtx, newPage, summary } = require('./helpers');
const BASE = process.env.BASE || 'http://127.0.0.1:8090/';
const WEAK = 'http://127.0.0.1:8091/';
const OFFLINE_FILE = 'file:///home/user/app/dist-test/warsaw-trip-offline.html';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  let ctx = await newCtx(browser); let page = await newPage(ctx);
  const main = () => page.locator('main').innerText();
  const go = async h => { await page.evaluate(x => location.hash = x, h); await page.waitForTimeout(80); };
  await page.goto(BASE + '?now=2027-01-07T13:40#/tools'); await page.waitForSelector('h1');
  // tool tiles all lead somewhere real
  const tiles = await page.$$eval('.tool-tile', els => els.map(e => e.getAttribute('href')));
  for (const t of tiles) { await go(t); const tx = await main(); check(`tool tile ${t} opens a tool (not "לא נמצא")`, !tx.includes('לא נמצא')); await page.locator('a.btn', { hasText: 'כלים' }).click(); await page.waitForTimeout(60); check(`"→ כלים" from ${t} returns to tools`, (await page.evaluate(() => location.hash)) === '#/tools'); }
  // converter
  await go('#/tools/convert');
  await page.fill('#cvPln', '100'); check('converter: 100 zł → ₪80.81', (await page.inputValue('#cvIls')) === '80.81');
  await page.fill('#cvIls', '100'); check('converter: ₪100 → 123.75 zł', (await page.inputValue('#cvPln')) === '123.75');
  await page.fill('#cvIls', ''); check('converter: clearing one clears the other', (await page.inputValue('#cvPln')) === '');
  // split
  await go('#/tools/split');
  await page.fill('#spTotal', '300'); await page.locator('[data-tip="10"]').click(); await page.fill('#spPeople', '3'); await page.waitForTimeout(50);
  let out = await page.locator('#spOut').innerText();
  check('split: 300 zł +10% → 330 total, 110 each (₪89)', /330\s*zł/.test(out) && /110\s*zł/.test(out) && out.includes('₪89'), out.replace(/\n/g, ' '));
  await page.locator('[data-tip="15"]').click(); out = await page.locator('#spOut').innerText();
  check('split: 15% → 345 total, 115 each', /345\s*zł/.test(out) && /115\s*zł/.test(out));
  await page.reload(); await page.waitForSelector('#spTotal');
  check('split: values remembered after reload', (await page.inputValue('#spTotal')) === '300' && (await page.locator('[data-tip="15"]').getAttribute('aria-pressed')) === 'true');
  // expenses
  await go('#/tools/expenses');
  await page.fill('#exAmount', '100'); await page.fill('#exWhat', 'צהריים'); await page.selectOption('#exWho', 'אמא'); await page.locator('#exForm button[type=submit]').click(); await page.waitForTimeout(80);
  await page.fill('#exAmount', '50'); await page.selectOption('#exCur', 'ILS'); await page.fill('#exWhat', 'מונית'); await page.locator('#exForm button[type=submit]').click(); await page.waitForTimeout(80);
  let tx = await main();
  check('expenses: total ₪131 (100 zł=₪81 + ₪50)', tx.includes('₪131'), tx.slice(0, 120).replace(/\n/g, ' '));
  check('expenses: per-payer totals', /אמא\s+שילם\/ה ₪81/.test(tx) && /אפיק\s+שילם\/ה ₪50/.test(tx), tx.slice(0,400).replace(/\n/g,' '));
  await page.fill('#exAmount', ''); await page.locator('#exForm button[type=submit]').click(); await page.waitForTimeout(50);
  check('expenses: empty amount is rejected', (await page.$$eval('[data-del-ex]', e => e.length)) === 2);
  await page.reload(); await page.waitForSelector('h1');
  check('expenses: saved after reload', (await main()).includes('₪131'));
  await page.locator('[data-del-ex]').first().click();
  check('expenses: first tap on delete asks "בטוח?"', (await page.locator('[data-del-ex]').first().innerText()) === 'בטוח?' && (await page.$$eval('[data-del-ex]', e => e.length)) === 2);
  await page.locator('[data-del-ex]').first().click(); await page.waitForTimeout(60);
  check('expenses: second tap deletes (latest – מונית)', (await page.$$eval('[data-del-ex]', e => e.length)) === 1 && !(await main()).includes('מונית'));
  // shopping
  await go('#/tools/shopping');
  await page.locator('[data-shop="s1"]').check();
  await page.fill('#shNew', 'מגנט למקרר'); await page.locator('#shForm button').click(); await page.waitForTimeout(60);
  await page.reload(); await page.waitForSelector('h1');
  check('shopping: check mark saved after reload', await page.locator('[data-shop="s1"]').isChecked());
  check('shopping: custom item saved', (await main()).includes('מגנט למקרר'));
  await page.locator('[data-del-shop]').click(); await page.waitForTimeout(60);
  check('shopping: custom item can be deleted', !(await main()).includes('מגנט למקרר'));
  await page.locator('a[href="#/place/mall-a"]').first().click(); await page.waitForTimeout(80);
  check('shopping: "מקום" link opens the store page', (await page.locator('main h1').innerText()).includes('קניון לדוגמה'));
  // emergency & bookings
  await go('#/tools/emergency');
  check('emergency: 112 is a tel: button', (await page.locator('a[href="tel:112"]').count()) === 1);
  check('emergency: hotel address + driver + nav buttons', (await main()).includes('Emilii Plater') && (await page.locator('[data-driver="hotel-demo"]').count()) === 1 && (await page.locator('main [data-link="waze"]').count()) === 1);
  await go('#/tools/bookings');
  const bk = await page.$$eval('.card h3', e => e.map(x => x.innerText));
  check('bookings sorted by date/time', bk[0].includes('מסעדת דוגמה א') && bk[3].includes('קרקוב'), bk.join(' | '));
  await page.locator('main a', { hasText: 'לדף המקום' }).first().click(); await page.waitForTimeout(80);
  check('booking "לדף המקום" opens the right place', (await page.locator('main h1').innerText()).includes('מסעדת דוגמה א'));
  // settings: manual theme
  await go('#/tools/settings');
  await page.locator('[data-theme-set="dark"]').click(); check('settings: dark mode on demand', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'dark');
  await page.locator('[data-theme-set="light"]').click(); check('settings: light mode on demand', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'light');
  await page.locator('[data-theme-set="auto"]').click();
  check('no JS errors (tools)', page._errors.length === 0, page._errors.join(' | '));
  await ctx.close();

  // ---- PWA: manifest, icons, service worker, offline
  ctx = await newCtx(browser, { sw: true }); page = await newPage(ctx);
  await page.goto(BASE + '?now=2027-01-07T13:40'); await page.waitForSelector('h1');
  const man = await page.evaluate(async () => { const r = await fetch('manifest.webmanifest'); return { ct: r.headers.get('content-type'), j: await r.json() }; });
  check('manifest: name, standalone, rtl/he, start_url', man.j.display === 'standalone' && man.j.dir === 'rtl' && man.j.lang === 'he' && man.j.start_url && man.j.short_name === 'ורשה 2027');
  const icons = await page.evaluate(async list => Promise.all(list.map(async i => { const r = await fetch(i.src); const b = await r.blob(); const bmp = await createImageBitmap(b); return { src: i.src, ok: r.ok, w: bmp.width, want: +i.sizes.split('x')[0] }; })), man.j.icons);
  check('manifest icons exist with right sizes (incl. 512 maskable)', icons.every(i => i.ok && i.w === i.want) && man.j.icons.some(i => i.purpose === 'maskable'), JSON.stringify(icons));
  check('apple-touch-icon exists (iPhone home screen)', await page.evaluate(async () => (await fetch('icons/apple-touch-icon.png')).ok));
  await page.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready, null, { timeout: 10000 });
  await page.reload(); await page.waitForSelector('h1');
  check('service worker controls the page', await page.evaluate(() => !!navigator.serviceWorker.controller));
  await ctx.setOffline(true);
  await page.reload(); await page.waitForSelector('h1', { timeout: 8000 });
  tx = await main();
  check('OFFLINE: app loads from cache after reload', tx.includes('חמישי 7.1'), tx.slice(0, 60));
  check('OFFLINE: banner "אין קליטה"', (await page.locator('#banners').innerText()).includes('אין קליטה'));
  check('OFFLINE: saved weather still shown with "מידע שמור"', tx.includes('-3°') && tx.includes('מוצג מידע שמור'));
  for (const h of ['#/days/2027-01-10', '#/places', '#/place/rest-a', '#/tools/convert', '#/tools/expenses']) { await go(h); check(`OFFLINE: ${h} works`, !(await main()).includes('לא נמצא') && (await main()).length > 50); }
  await go('#/places'); await page.fill('#q', 'פירוגי'); await page.waitForTimeout(50);
  check('OFFLINE: search works', (await page.$$eval('#results .card', e => e.length)) >= 1);
  const p3 = await newPage(ctx); await p3.goto(BASE + '#/tools/bookings', { timeout: 8000 }).catch(() => {}); await p3.waitForSelector('h1', { timeout: 8000 }).catch(() => {});
  check('OFFLINE: opening the app fresh in a new tab works', (await p3.locator('main').innerText().catch(() => '')).includes('DEMO-1002'));
  await ctx.setOffline(false);
  await page.waitForTimeout(300);
  check('back ONLINE: offline banner disappears', !(await page.locator('#banners').innerText()).includes('אין קליטה'));
  check('no JS errors (PWA/offline)', page._errors.filter(e => !/Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(e)).length === 0, page._errors.join(' | '));
  await ctx.close();

  // ---- weak signal: server hangs → app still opens from cache within a few seconds
  ctx = await newCtx(browser, { sw: true }); page = await newPage(ctx);
  await page.goto(WEAK + '__mode?m=normal');
  await page.goto(WEAK + '?now=2027-01-07T13:40'); await page.waitForSelector('h1');
  await page.waitForFunction(() => navigator.serviceWorker.ready); await page.reload(); await page.waitForSelector('h1');
  check('weak: SW active on test server', await page.evaluate(() => !!navigator.serviceWorker.controller));
  const req = await ctx.request.get(WEAK + '__mode?m=hang', { timeout: 3000 }).catch(() => null);
  // the mode endpoint itself must answer before hang applies
  let t0 = Date.now();
  await page.reload({ timeout: 15000, waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForSelector('main h1', { timeout: 15000 }).catch(() => {});
  let dt = Date.now() - t0;
  tx = await main().catch(() => '');
  check(`weak (server not answering): app opens from cache in ${dt} ms (< 9s)`, tx.includes('חמישי 7.1') && dt < 9000, `${dt}ms`);
  check('weak: data still there (places list)', await page.evaluate(() => DATA && DATA.places.length === 17));
  await ctx.close();
  // slow (1.5s per request) first visit still works
  ctx = await newCtx(browser, { sw: true }); page = await newPage(ctx);
  await (await browser.newContext()).request.get(WEAK + '__mode?m=slow');
  t0 = Date.now(); await page.goto(WEAK + '?now=2027-01-07T13:40', { timeout: 30000 }); await page.waitForSelector('main h1', { timeout: 30000 }); dt = Date.now() - t0;
  check(`slow network first visit loads (${dt} ms)`, (await main()).includes('חמישי 7.1'));
  await (await browser.newContext()).request.get(WEAK + '__mode?m=normal');
  await ctx.close();

  // ---- single-file offline copy, opened with NO network at all
  ctx = await newCtx(browser); await ctx.setOffline(true); page = await newPage(ctx);
  await page.goto(OFFLINE_FILE + '?now=2027-01-07T13:40'); await page.waitForSelector('main h1');
  tx = await main();
  check('offline HTML file: opens with no network, shows the day', tx.includes('חמישי 7.1'), tx.slice(0, 60));
  check('offline HTML file: data is inlined (17 places)', await page.evaluate(() => DATA.places.length === 17));
  for (const h of ['#/days/2027-01-10', '#/places', '#/place/rest-a', '#/tools/emergency']) { await go(h); check(`offline HTML file: ${h} works`, !(await main()).includes('לא נמצא')); }
  await go('#/tools/settings'); check('offline HTML file: labelled "עותק אופליין"', (await main()).includes('עותק אופליין'));
  check('offline HTML file: no JS errors', page._errors.filter(e => !/Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(e)).length === 0, page._errors.join(' | '));
  await page.screenshot({ path: '/tmp/shots/s4-offline-file.png' });
  await browser.close();
  process.exit(summary() ? 1 : 0);
})();

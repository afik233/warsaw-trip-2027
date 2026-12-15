const { chromium, check, newCtx, newPage, summary } = require('./helpers');
const BASE = process.env.BASE || 'http://127.0.0.1:8090/';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const ctx = await newCtx(browser); const page = await newPage(ctx);
  const hash = () => page.evaluate(() => location.hash);
  // ---- place page content & links
  await page.goto(BASE + '?now=2027-01-07T12:30#/place/rest-a'); await page.waitForSelector('h1');
  const P = await page.evaluate(() => PLACES['rest-a']);
  const href = async sel => page.locator(sel).first().getAttribute('href');
  const g = new URL(await href('[data-link="google"]'));
  check('Google Maps link: official dir API with exact lat,lon + walking', g.origin === 'https://www.google.com' && g.pathname === '/maps/dir/' && g.searchParams.get('api') === '1' && g.searchParams.get('destination') === `${P.lat},${P.lon}` && g.searchParams.get('travelmode') === 'walking', g.href);
  const wz = new URL(await href('[data-link="waze"]'));
  check('Waze link: waze.com/ul?ll=lat,lon&navigate=yes', wz.host === 'waze.com' && wz.pathname === '/ul' && wz.searchParams.get('ll') === `${P.lat},${P.lon}` && wz.searchParams.get('navigate') === 'yes', wz.href);
  const ub = new URL(await href('[data-link="uber"]'));
  check('Uber link: m.uber.com/ul pickup=my_location + dropoff coords/name/address', ub.host === 'm.uber.com' && ub.searchParams.get('action') === 'setPickup' && ub.searchParams.get('pickup') === 'my_location' && ub.searchParams.get('dropoff[latitude]') === String(P.lat) && ub.searchParams.get('dropoff[longitude]') === String(P.lon) && ub.searchParams.get('dropoff[nickname]') === 'Demo Bistro A' && ub.searchParams.get('dropoff[formatted_address]') === P.address, ub.href);
  check('external nav links open in new tab with rel=noopener', await page.$$eval('[data-link="google"],[data-link="waze"],[data-link="uber"],[data-link="web"],[data-link="manage"]', els => els.length >= 5 && els.every(e => e.target === '_blank' && e.rel.includes('noopener'))));
  const tels = await page.$$eval('[data-link="tel"]', els => els.map(e => e.getAttribute('href')));
  check('tel: links are clean international numbers', tels.length >= 2 && tels.every(t => /^tel:\+?\d{3,15}$/.test(t)), tels.join(', '));
  const body = await page.locator('main').innerText();
  check('place page shows Hebrew + English name', body.includes('מסעדת דוגמה א') && body.includes('Demo Bistro A'));
  check('"מה להזמין" has family section and "לאפיק בלבד" section', body.includes('מתאים לאמא ונועם') && body.includes('לאפיק בלבד') && body.includes('שוק חזיר'));
  check('pork dish NOT listed under family section', await page.$$eval('.card', cs => { const fam = cs.find(c => c.innerText.includes('✅ מתאים לאמא ונועם')); return fam && !fam.innerText.includes('שוק חזיר'); }));
  check('prices in ₪ with zł below (39 zł → ₪32)', body.includes('₪32') && /39\s*zł/.test(body), '');
  check('booking card on place page (ref DEMO-1001)', body.includes('DEMO-1001') && body.includes('ההזמנה שלנו'));
  check('hours table: 7 rows, today highlighted', (await page.locator('table tr').count()) === 7 && (await page.locator('tr.today').innerText()).includes('(היום)'));
  // "בתוכנית" links → correct day
  const planLinks = await page.$$eval('h2 + .card a[href^="#/days/"]', els => els.map(e => e.getAttribute('href')));
  check('"בתוכנית" lists the days using this place (6.1, 10.1)', planLinks.includes('#/days/2027-01-06') && planLinks.includes('#/days/2027-01-10'), planLinks.join(','));
  await page.locator('a[href="#/days/2027-01-10"]').first().click(); await page.waitForTimeout(80);
  check('"בתוכנית" link opens that day', (await hash()) === '#/days/2027-01-10' && (await page.locator('main').innerText()).includes('טיול יום לקרקוב'));
  await page.goBack(); await page.waitForTimeout(80);
  check('browser back returns to the place page', (await hash()) === '#/place/rest-a');
  // ---- show to driver
  await page.locator('[data-driver="rest-a"]').first().click();
  const ov = page.locator('#overlay-root .overlay');
  check('הצג לנהג opens full-screen overlay', await ov.isVisible());
  const ovText = await ov.innerText();
  check('driver overlay: English/local name + Polish address + Polish phrase', ovText.includes('Demo Bistro A') && ovText.includes('Rynek Starego Miasta 1, 00-272 Warszawa') && ovText.includes('Proszę'));
  const fs = await page.$eval('.driver-name', e => parseFloat(getComputedStyle(e).fontSize));
  check('driver overlay text is huge (≥40px)', fs >= 40, fs + 'px');
  const box = await page.$eval('.overlay', e => { const r = e.getBoundingClientRect(); return [r.width, r.height, innerWidth, innerHeight]; });
  check('driver overlay covers the whole screen', box[0] === box[2] && box[1] === box[3], box.join(','));
  await page.screenshot({ path: '/tmp/shots/s3-driver.png' });
  await page.goBack(); await page.waitForTimeout(100);
  check('phone Back button closes overlay and stays on place', !(await ov.count()) && (await hash()) === '#/place/rest-a');
  await page.locator('[data-driver="rest-a"]').first().click(); await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  check('Escape closes overlay', !(await page.locator('#overlay-root .overlay').count()) && (await hash()) === '#/place/rest-a');
  await page.locator('[data-driver="rest-a"]').first().click(); await page.locator('[data-close]').click(); await page.waitForTimeout(100);
  check('✕ closes overlay and stays on place', !(await page.locator('#overlay-root .overlay').count()) && (await hash()) === '#/place/rest-a');
  // driver for place without English (sweet-b) uses Polish name
  await page.evaluate(() => location.hash = '#/place/sweet-b'); await page.waitForTimeout(80);
  await page.locator('[data-driver="sweet-b"]').first().click();
  check('driver overlay falls back to Polish name when no English', (await page.locator('.driver-name').innerText()) === 'Lodziarnia Przykładowa');
  await page.locator('[data-close]').click();
  check('unknown hours shown as "לא ידועות" on place', (await page.locator('main').innerText()).includes('שעות לא ידועות'));
  // ---- waiter
  await page.evaluate(() => location.hash = '#/place/rest-a'); await page.waitForTimeout(80);
  await page.locator('[data-waiter="rest-a"]').click();
  const wt = await page.locator('.waiter-list').innerText();
  check('waiter card: Polish phrases + dishes, pork marked לאפיק בלבד', wt.includes('Bez wieprzowiny') && wt.includes('Pierogi ruskie') && /Golonka[\s\S]*לאפיק בלבד/.test(wt));
  await page.screenshot({ path: '/tmp/shots/s3-waiter.png' });
  await page.locator('[data-close]').click();
  // museum: no order section
  await page.evaluate(() => location.hash = '#/place/museum-a'); await page.waitForTimeout(80);
  check('museum page has no "מה להזמין" and no waiter button', !(await page.locator('main').innerText()).includes('מה להזמין') && !(await page.locator('[data-waiter]').count()));
  // ---- sweet
  await page.goto(BASE + '?now=2027-01-07T12:30#/places'); await page.waitForSelector('#q');
  await page.locator('[data-sweet]').first().click();
  const s1 = await page.locator('#overlay-root [data-place-link]').getAttribute('data-place-link');
  const isSweet = await page.evaluate(id => PLACES[id].sweet || PLACES[id].category === 'sweets', s1);
  check('בא לי מתוק suggests a sweet place', isSweet, s1);
  const seen = new Set([s1]);
  for (let i = 0; i < 6; i++) { await page.locator('#overlay-root [data-sweet]').click(); const id = await page.locator('#overlay-root [data-place-link]').getAttribute('data-place-link'); seen.add(id); }
  check('"עוד אחד" rotates between sweet places (no repeat in a row)', seen.size >= 2, [...seen].join(','));
  check('sweet suggestions stay in Warsaw on a Warsaw day', [...seen].every(id => !id.includes('krk')));
  const sid = await page.locator('#overlay-root [data-place-link]').getAttribute('data-place-link');
  await page.locator('#overlay-root a.btn.primary').click(); await page.waitForTimeout(100);
  check('"לדף המקום" from sweet opens place & closes overlay', (await hash()) === '#/place/' + sid && !(await page.locator('#overlay-root .overlay').count()));
  await page.goBack(); await page.waitForTimeout(100);
  check('back from that place returns to places (not a dead overlay)', (await hash()) === '#/places' && !(await page.locator('#overlay-root .overlay').count()));
  // sweet from Now screen
  await page.evaluate(() => location.hash = '#/now'); await page.waitForTimeout(80);
  await page.locator('main [data-sweet]').click();
  check('בא לי מתוק works from Now screen', await page.locator('#overlay-root .overlay').isVisible());
  await page.locator('[data-close]').click();
  // ---- deep link back button
  const p2 = await newPage(ctx);
  await p2.goto(BASE + '#/place/museum-a'); await p2.waitForSelector('[data-back]');
  await p2.locator('[data-back]').click(); await p2.waitForTimeout(100);
  check('"חזרה" on a deep-linked place goes to places list', (await p2.evaluate(() => location.hash)) === '#/places');
  // ---- all internal place links on every screen resolve & open
  const routes = ['#/now', '#/days/2027-01-06', '#/days/2027-01-07', '#/days/2027-01-08', '#/days/2027-01-09', '#/days/2027-01-10', '#/days/2027-01-11', '#/tools/bookings', '#/tools/shopping', '#/tools/emergency', '#/places'];
  let bad = [], count = 0;
  for (const r of routes) {
    await page.evaluate(h => location.hash = h, r); await page.waitForTimeout(80);
    const links = await page.$$eval('main a[href^="#/place/"]', els => els.map(e => e.getAttribute('href')));
    for (const l of [...new Set(links)]) { count++; const ok = await page.evaluate(l => !!PLACES[decodeURIComponent(l.split('/')[2])], l); if (!ok) bad.push(r + ' → ' + l); }
  }
  check(`all ${count} internal place links on all screens point to real places`, bad.length === 0 && count > 20, bad.join('; '));
  await page.evaluate(() => location.hash = '#/days/2027-01-07'); await page.waitForTimeout(80);
  await page.locator('main a[href="#/place/museum-a"]').first().click(); await page.waitForTimeout(80);
  check('timeline place link opens the place page', (await page.locator('main h1').innerText()).includes('מוזיאון לדוגמה'));
  await page.evaluate(() => location.hash = '#/days/2027-01-07'); await page.waitForTimeout(80);
  await page.locator('details summary', { hasText: 'גשם' }).click();
  await page.locator('details[open] a[href^="#/place/"]').click(); await page.waitForTimeout(80);
  check('plan-B (rain) link opens its place', (await page.locator('main h1').innerText()).includes('מתחם אוכל לדוגמה'));
  // ---- Now screen states
  for (const [t, exp] of [['2026-12-20T10:00', 'עוד 17 ימים לוורשה'], ['2027-01-05T10:00', 'עוד יום אחד לוורשה'], ['2027-01-07T12:10', 'בעוד 1 ש\' ו-20 דק\''], ['2027-01-07T22:00', 'להיום זהו'], ['2027-01-11T12:00', 'אין עוד אירועים'], ['2027-01-12T12:00', 'הטיול הסתיים']]) {
    await page.goto(BASE + `?now=${t}#/now`); await page.waitForSelector('h1');
    const tx = await page.locator('main').innerText();
    check(`Now screen @ ${t} shows "${exp}"`, tx.includes(exp), tx.slice(0, 90).replace(/\n/g, ' '));
  }
  await page.goto(BASE + '?now=2027-01-07T12:10#/now'); await page.waitForSelector('h1');
  const nowTx = await page.locator('main').innerText();
  check('Now: current = museum, next = lunch with nav buttons + arrival estimate', nowTx.includes('מוזיאון') && nowTx.includes('צהריים') && nowTx.includes('זמן הגעה ברגל') && (await page.locator('main .card.hl [data-link="google"]').count()) === 1);
  check('Now: weather card from saved forecast', nowTx.includes('מזג אוויר') && nowTx.includes('-3°'));
  await page.screenshot({ path: '/tmp/shots/s3-now.png', fullPage: true });
  await page.goto(BASE + '?now=2027-01-10T09:00#/now'); await page.waitForSelector('h1');
  check('Now on Kraków day: booking ref shown for train', (await page.locator('main').innerText()).includes('DEMO-1003') || (await page.locator('main').innerText()).includes('DEMO-1004'));
  check('Now on Kraków day: weather for Kraków', (await page.locator('main').innerText()).includes('מזג אוויר בקרקוב'));
  await page.locator('main [data-driver="hotel-demo"]').first().click();
  check('hotel-address-to-driver quick button works', (await page.locator('.driver-addr').innerText()).includes('Emilii Plater'));
  check('no JS errors (stage 3)', page._errors.length === 0 && p2._errors.length === 0, page._errors.concat(p2._errors).join(' | '));
  await browser.close();
  process.exit(summary() ? 1 : 0);
})();

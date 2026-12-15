const { chromium, check, newCtx, newPage, summary } = require('./helpers');
const BASE = process.env.BASE || 'http://127.0.0.1:8090/';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  let ctx = await newCtx(browser); let page = await newPage(ctx);
  // --- openState unit checks through the app's own function
  const cases = [
    ['2027-01-06T13:00', 'rest-a', false, 'נפתח ב-14:00'],
    ['2027-01-06T21:30', 'rest-a', true, 'נסגר בעוד 30'],
    ['2027-01-07T12:30', 'rest-a', true, 'עד 23:00'],
    ['2027-01-07T01:00', 'rest-c', true, 'נסגר בעוד 60'],
    ['2027-01-07T00:30', 'rest-c', true, 'עד 02:00'],
    ['2027-01-07T03:00', 'rest-c', false, 'נפתח ב-18:00'],
    ['2027-01-10T12:00', 'rest-b', false, 'נפתח מחר ב-11:00'],
    ['2027-01-06T12:00', 'mall-a', false, 'נפתח מחר ב-09:00'],
    ['2027-01-09T23:00', 'mall-a', false, 'נפתח בשני 11.1 09:00'],
    ['2027-01-12T10:00', 'museum-a', false, 'נפתח מחר ב-10:00'],
    ['2027-01-07T12:00', 'site-a', true, '24 שעות'],
    ['2027-01-07T12:00', 'sweet-b', false, 'שעות לא ידועות'],
  ];
  for (const [t, id, open, label] of cases) {
    await page.goto(BASE + `?now=${t}#/places`); await page.waitForSelector('#results .card, #results .empty');
    const st = await page.evaluate(id => openState(PLACES[id], wall()), id);
    check(`openState ${id} @ ${t}: ${open ? 'open' : 'closed'} "${label}"`, st.open === open && st.label.includes(label), JSON.stringify(st));
  }
  // --- search
  await page.goto(BASE + '?now=2027-01-07T12:30#/places'); await page.waitForSelector('#q');
  const names = async () => page.$$eval('#results .card h3', els => els.map(e => e.childNodes[0].textContent.trim()));
  const search = async q => { await page.fill('#q', q); await page.waitForTimeout(50); return names(); };
  const total = (await names()).length;
  check('places list shows all 17 with no filters', total === 17, String(total));
  for (const [q, must, mustNot] of [
    ['pierogi', 'מסעדת דוגמה א'], ['פירוגי', 'מסעדת דוגמה א'], ['zlota', 'קניון לדוגמה'], ['ZŁOTA', 'קניון לדוגמה'],
    ['סנדאץ', 'מסעדת דוגמה א'], ['שוקולד', 'גלידה ועוגות דוגמה'], ['lodziarnia', 'גלידה ועוגות דוגמה'], ['מוזיאון', 'מוזיאון לדוגמה'],
    ['עיר עתיקה מתוק', 'קונדיטוריית דוגמה', 'מסעדת דוגמה א'], ['demo bistro', 'מסעדת דוגמה א', 'מסעדת דוגמה ב'], ['קרקוב', 'מסעדת דוגמה קרקוב'], ['ramen', 'בר דוגמה ג'], ['פיצה', 'מסעדת דוגמה ב']]) {
    const r = await search(q);
    check(`search "${q}" → ${must}${mustNot ? ` (not ${mustNot})` : ''}`, r.includes(must) && (!mustNot || !r.includes(mustNot)), r.join(', '));
  }
  check('search keeps focus in the box while typing', await page.evaluate(() => document.activeElement.id === 'q'));
  const none = await search('קקקזזז');
  check('nonsense search → empty message', none.length === 0 && (await page.locator('#results .empty').count()) === 1);
  await search('');
  // --- filters
  const tap = async sel => { await page.locator(sel).click(); await page.waitForTimeout(50); };
  await tap('[data-f="family"]');
  let r = await names();
  check('family filter excludes bar (pork only)', !r.includes('בר דוגמה ג') && r.includes('מסעדת דוגמה א'), r.join(', '));
  check('family filter: every card has "מתאים לאמא ונועם"', (await page.$$eval('#results .card', els => els.every(e => e.innerText.includes('מתאים לאמא ונועם')))));
  await tap('[data-f="family"]');
  await tap('[data-f="indoor"]');
  r = await names(); check('indoor filter excludes outdoor squares', !r.includes('כיכר העיר העתיקה') && !r.includes('הכיכר המרכזית בקרקוב') && r.length === 15, r.length + '');
  await tap('[data-f="indoor"]');
  await page.selectOption('#catSel', 'sweets'); await page.waitForTimeout(50);
  r = await names(); check('category "מתוקים" shows only 2 sweets', r.length === 2 && r.every(n => ['קונדיטוריית דוגמה', 'גלידה ועוגות דוגמה'].includes(n)), r.join(', '));
  await page.selectOption('#catSel', ''); await page.waitForTimeout(50);
  // open now at Sunday 10.1 12:00 (Warsaw)
  await page.goto(BASE + '?now=2027-01-10T12:00#/places'); await page.waitForSelector('#q');
  await tap('[data-f="open"]');
  r = await names();
  check('open-now (Sun 12:00) hides closed Sunday places (mall, bakery, rest-b, bar)', !r.includes('קניון לדוגמה') && !r.includes('מאפיית דוגמה') && !r.includes('מסעדת דוגמה ב') && !r.includes('בר דוגמה ג'), r.join(', '));
  check('open-now shows open ones (rest-a, café)', r.includes('מסעדת דוגמה א') && r.includes('בית קפה דוגמה'));
  check('open-now reports hidden unknown-hours count', (await page.locator('#results').innerText()).includes('1 בלי שעות ידועות הוסתרו'));
  // filters persist after visiting a place and going back
  await page.locator('#results .card').first().click(); await page.waitForSelector('[data-back]');
  check('tapping a result opens its place page', (await page.evaluate(() => location.hash)).startsWith('#/place/'));
  await page.locator('[data-back]').click(); await page.waitForSelector('#q');
  check('back returns to places with filter still on', (await page.locator('[data-f="open"]').getAttribute('aria-pressed')) === 'true' && (await names()).length === r.length);
  await tap('[data-f="open"]');
  check('no JS errors (search/filters)', page._errors.length === 0, page._errors.join(' | '));
  await ctx.close();
  // --- near me with geolocation granted (standing in Old Town square)
  ctx = await newCtx(browser, { geo: { latitude: 52.2497, longitude: 21.0122 } }); page = await newPage(ctx);
  await page.goto(BASE + '?now=2027-01-07T12:30#/places'); await page.waitForSelector('#q');
  await page.locator('[data-f="near"]').click(); await page.waitForTimeout(400);
  r = await names();
  check('near-me: closest is Old Town (rest-a/site-a/sweet-a in top 3)', ['מסעדת דוגמה א', 'כיכר העיר העתיקה', 'קונדיטוריית דוגמה'].every(n => r.slice(0, 3).includes(n)), r.slice(0, 4).join(', '));
  check('near-me: Kraków places last', r.slice(-3).every(n => /קרקוב/.test(n)), r.slice(-3).join(', '));
  const firstTxt = await page.locator('#results .card').nth(3).innerText();
  check('near-me: place at your spot says "ממש כאן"', (await page.locator('#results .card').first().innerText()).includes('ממש כאן'));
  check('near-me: distance shown "ממך" with walk minutes', /ממך/.test(firstTxt) && /דק' הליכה/.test(firstTxt), firstTxt.replace(/\n/g, ' '));
  check('no JS errors (geo granted)', page._errors.length === 0, page._errors.join(' | '));
  await ctx.close();
  // --- near me with geolocation denied → falls back to hotel
  ctx = await newCtx(browser); page = await newPage(ctx);
  await page.goto(BASE + '?now=2027-01-07T12:30#/places'); await page.waitForSelector('#q');
  await page.locator('[data-f="near"]').click(); await page.waitForTimeout(600);
  const note = await page.locator('#geoNote').innerText();
  r = await names();
  check('near-me denied: note says distances from hotel', note.includes('מהמלון'), note);
  check('near-me denied: hotel itself is first', r[0] === 'מלון לדוגמה', r[0]);
  await page.screenshot({ path: '/tmp/shots/s2-near-denied.png' });
  check('clear-filters button visible when a filter is on', (await page.locator('#clearFilters').count()) === 1);
  await page.locator('#clearFilters').click(); await page.waitForTimeout(80);
  check('clear-filters resets all chips', (await page.$$eval('[data-f]', els => els.every(e => e.getAttribute('aria-pressed') === 'false'))) && (await page.inputValue('#catSel')) === '' && (await page.locator('#clearFilters').count()) === 0);
  check('all filter chips fully visible (wrapped, not cut off)', await page.$$eval('[data-f], #catSel', els => els.every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })));
  check('no JS errors (geo denied)', page._errors.length === 0, page._errors.join(' | '));
  await page.screenshot({ path: '/tmp/shots/s2-near-denied.png' });
  await browser.close();
  process.exit(summary() ? 1 : 0);
})();

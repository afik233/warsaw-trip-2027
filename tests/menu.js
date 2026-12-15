// Hebrew menu screen: place button, sections, tags, prices ₪ (zł), family filter, search, waiter card
const { chromium, check, newCtx, newPage, summary } = require('./helpers');
const BASE = 'http://127.0.0.1:8090/';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const ctx = await newCtx(browser); const page = await newPage(ctx);
  const rate = JSON.parse(require('fs').readFileSync(__dirname + '/fixture/data.json')).meta.rate.ilsPerPln;
  await page.goto(BASE + '#/place/rest-a'); await page.waitForSelector('h1');
  const btn = page.locator('[data-menu-link="rest-a"]');
  check('place page: "התפריט בעברית (6 מנות)" button', await btn.count() === 1 && (await btn.innerText()).includes('6 מנות'));
  await page.goto(BASE + '#/place/rest-b'); await page.waitForSelector('h1');
  check('place without menu: no menu button', await page.locator('[data-menu-link]').count() === 0);
  await page.goto(BASE + '#/places'); await page.waitForSelector('#results .card');
  check('places list: "📖 תפריט בעברית" badge only on rest-a', (await page.locator('a[href="#/place/rest-a"]').innerText()).includes('תפריט בעברית') && !(await page.locator('a[href="#/place/rest-b"]').innerText()).includes('תפריט בעברית'));
  await page.fill('#q', 'Ruskie'); await page.waitForTimeout(250);
  check('places search finds a dish name from the menu', (await page.locator('#results').innerText()).includes('1 מקומות'));
  await page.fill('#q', ''); await page.waitForTimeout(100);
  await page.goto(BASE + '#/place/rest-a'); await page.waitForSelector('[data-menu-link]');
  await page.locator('[data-menu-link]').click(); await page.waitForSelector('#menuBody .mi');
  check('menu route opens, Places tab highlighted', page.url().endsWith('#/menu/rest-a') && (await page.locator('.tabbar a[aria-current=page]').getAttribute('data-tab')) === 'places');
  const tx = await page.locator('main').innerText();
  check('header: count, rate, checked date, original link', tx.includes('6 מנות') && tx.includes('₪' + rate) && tx.includes('15.12.2026') && await page.locator('[data-link=menu-src]').count() === 1);
  check('notes shown', tx.includes('12% שירות'));
  check('sections with Hebrew + English titles', tx.includes('ראשונות') && tx.includes('Starters') && tx.includes('עיקריות'));
  const soup = await page.locator('.mi').first().innerText();
  check('item: Hebrew name, English name, Hebrew description', soup.includes('מרק עוף') && soup.includes('Chicken soup') && soup.includes('מרק עוף צלול'));
  check('item: price ₪ with zł below', soup.includes('₪' + Math.round(29 * rate)) && soup.includes('29 zł'), soup.replace(/\n/g, ' '));
  const oy = await page.locator('.mi', { hasText: 'Fresh oysters' }).innerText();
  check('variants: both sizes with ₪', oy.includes("3 יח'") && oy.includes('₪' + Math.round(47 * rate)) && oy.includes('₪' + Math.round(95 * rate)), oy.replace(/\n/g, ' '));
  const carb = await page.locator('.mi', { hasText: 'carbonara' }).innerText();
  check('pork dish tagged "לאפיק בלבד" + note', carb.includes('לאפיק בלבד') && carb.includes('אפשר לבקש בלי'));
  check('seafood tagged "לא לאמא ונועם"', (await page.locator('.mi', { hasText: 'Butter shrimps' }).innerText()).includes('פירות ים – לא לאמא ונועם'));
  check('fish + veg tags', (await page.locator('.mi', { hasText: 'salmon' }).innerText()).includes('🐟 דג') && (await page.locator('.mi', { hasText: 'Ruskie' }).innerText()).includes('צמחוני'));
  // family filter
  await page.locator('[data-mf=family]').click(); await page.waitForTimeout(100);
  let names = await page.locator('.mi .mi-en').allInnerTexts();
  check('family filter hides pork + seafood (3 left)', names.length === 3 && !names.some(n => /shrimp|oyster|carbonara/i.test(n)), names.join(','));
  check('filter count text', (await page.locator('#menuBody').innerText()).includes('מוצגות 3 מתוך 6'));
  await page.reload(); await page.waitForSelector('#menuBody');
  check('family filter remembered after reload', (await page.locator('.mi').count()) === 3);
  await page.locator('[data-mf=family]').click(); await page.waitForTimeout(100);
  // search
  await page.fill('#mq', 'סלמון'); await page.waitForTimeout(100);
  check('menu search (Hebrew)', (await page.locator('.mi').count()) === 1);
  await page.fill('#mq', 'pierogi'); await page.waitForTimeout(100);
  check('menu search (local name)', (await page.locator('.mi').count()) === 1);
  await page.fill('#mq', 'zzz'); await page.waitForTimeout(100);
  check('menu search: empty state', (await page.locator('#menuBody').innerText()).includes('לא נמצאו מנות'));
  await page.fill('#mq', ''); await page.waitForTimeout(100);
  // waiter
  await page.locator('.mi', { hasText: 'Ruskie' }).click(); await page.waitForSelector('.w-dish');
  const ov = await page.locator('#overlay-root').innerText();
  check('tap dish: big local name for the waiter + Hebrew + ₪', ov.includes('Pierogi ruskie') && ov.includes('Poproszę') && ov.includes('פירוגי') && ov.includes('₪'), ov.replace(/\n/g, ' '));
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  check('waiter overlay closes, still on menu', (await page.locator('#overlay-root').innerHTML()) === '' && page.url().endsWith('#/menu/rest-a'));
  await page.locator('.mi', { hasText: 'carbonara' }).click(); await page.waitForSelector('.w-dish');
  check('waiter card for pork dish warns "לאפיק בלבד"', (await page.locator('#overlay-root').innerText()).includes('לאפיק בלבד') && (await page.locator('.w-dish').innerText()) === 'Spaghetti carbonara');
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  // jump chips
  await page.locator('[data-jump="ms-1"]').click(); await page.waitForTimeout(600);
  check('section jump chip scrolls to section', await page.evaluate(() => Math.abs(document.getElementById('ms-1').getBoundingClientRect().top) < 120));
  // back link
  await page.locator('main a[href="#/place/rest-a"]').first().click(); await page.waitForTimeout(200);
  check('back link returns to place page', page.url().endsWith('#/place/rest-a'));
  // unknown menu
  await page.goto(BASE + '#/menu/nope'); await page.waitForSelector('h1');
  check('unknown menu: friendly message', (await page.locator('h1').innerText()).includes('אין תפריט'));
  // XL + dark: no overflow
  await page.evaluate(() => localStorage.setItem('textSize', 'xl'));
  await page.goto(BASE + '?now=2027-01-07T21:00#/menu/rest-a'); await page.waitForSelector('.mi');
  await page.evaluate(() => document.documentElement.setAttribute('data-size', 'xl'));
  check('XL text: no horizontal overflow', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.screenshot({ path: '/tmp/menu.png' });
  // offline file
  const p2 = await newPage(ctx);
  await p2.goto('file:///home/user/app/dist-test/warsaw-trip-offline.html#/menu/rest-a'); await p2.waitForSelector('.mi');
  check('offline single file: menu works', (await p2.locator('.mi').count()) === 6);
  check('no JS errors', page._errors.length === 0 && p2._errors.length === 0, page._errors.concat(p2._errors).join('|'));
  await browser.close(); process.exit(summary() ? 1 : 0);
})();

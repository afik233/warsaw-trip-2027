// Real trip data (src/data.json + src/menus): build is clean, links between bookings/days/menus hold, privacy, UI on the real build
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { chromium, check, newCtx, newPage, summary } = require('./helpers');
const ROOT = path.join(__dirname, '..');
const BASE = 'http://127.0.0.1:8092/';
(async () => {
  // 1. build
  let out = '', ok = true;
  try { out = execFileSync('node', ['build.mjs', '--out', '/tmp/real-build-check'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { ok = false; out = (e.stdout || '') + (e.stderr || ''); }
  check('real data builds with 0 errors', ok, ok ? '' : out.slice(0, 300));
  check('real data build has no warnings (pork/seafood tags reviewed)', !/WARNING/.test(out), out.split('\n').filter(l => /WARN|menu /.test(l)).slice(0, 3).join(' | '));
  const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data.json')));
  const P = Object.fromEntries(D.places.map(p => [p.id, p]));
  const menus = Object.fromEntries(fs.readdirSync(path.join(ROOT, 'src/menus')).filter(f => f.endsWith('.json')).map(f => { const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/menus', f))); return [m.placeId, m]; }));
  check('every menu belongs to a real place', Object.keys(menus).every(id => P[id]), Object.keys(menus).filter(id => !P[id]).join(','));
  const booked = D.bookings.filter(b => P[b.placeId] && ['restaurant', 'cafe'].includes(P[b.placeId].category));
  check('10 restaurant bookings (7 main + 3 backups)', booked.length === 10, String(booked.length));
  // 2. privacy: public site – no booking refs / manage links / names
  check('no booking ref or manage link on the public site', booked.every(b => !b.ref && !b.manageUrl));
  const txt = JSON.stringify(D);
  check('no reservation codes in data (1741, 25459, 4510816)', !/\b(1741|25459|4510816)\b/.test(txt));
  // ---- stage 1: hotel, flights, transport, emergency
  check('S1 hotel is the real InterContinental (id hotel)', D.hotel.placeId === 'hotel' && P.hotel && /InterContinental/.test(P.hotel.nameEn) && !/דמה|לדוגמה/.test(P.hotel.summary));
  check('S1 flights LY5401/LY5402 as bookings, hotel booking linked', ['f-out','f-back','b-hotel'].every(id => D.bookings.some(b => b.id === id)) && P.hotel.bookingId === 'b-hotel');
  check('S1 no flight/hotel booking codes on public site', !/ZI7PEQ|45277487/.test(txt));
  check('S1 emergency: 112 + Israeli embassy + hotel, no demo numbers', D.emergency.some(e => e.phone === '+48225970500') && D.emergency.some(e => e.phone === '112') && !D.emergency.some(e => /\+4800000/.test(e.phone) || /דמה/.test(e.label)));
  check('S1 transport places real (no demo text)', ['airport-wwa','station-wwa','station-krk'].every(id => P[id] && !/דמה|לדוגמה/.test(P[id].summary + P[id].name)));
  // ---- stage 2: sights & museums
  const SITES = ['nozyk','polin','ghetto-monument','umschlagplatz','ghetto-wall','jewish-cemetery','uprising-museum','pkin-terrace','royal-castle','warsaw-museum','lazienki','suntago','szeroka','remuh','tempel','wawel','wawel-dragon','krk-rynek'];
  const badSite = SITES.filter(id => !P[id] || !['site','museum'].includes(P[id].category) || !P[id].address || typeof P[id].lat !== 'number' || !P[id].summary || /דמה|לדוגמה/.test(P[id].summary));
  check('S2 18 real sights/museums with address, coords, summary', !badSite.length, badSite.join(','));
  const krkWrong = SITES.filter(id => P[id] && (P[id].lat < 50.5) !== (P[id].city === 'krakow'));
  check('S2 Kraków sights are in Kraków (city matches coords)', !krkWrong.length, krkWrong.join(','));
  check('S2 POLIN closed on Tuesday and on 6.1 (holiday)', P.polin.hours.tue === 'closed' && P.polin.hoursExceptions['2027-01-06'] === 'closed');
  // 3. every booking sits on its day: main = item with bookingId at same time; backup = backupPlaceId on that day
  const items = D.days.flatMap(d => d.items.map(it => ({ ...it, date: d.date })));
  const bad = [];
  for (const b of booked) {
    const main = items.find(it => it.bookingId === b.id);
    const backup = items.find(it => it.date === b.date && it.backupPlaceId === b.placeId);
    if (main) { if (main.date !== b.date || main.time !== b.time || main.placeId !== b.placeId) bad.push(b.id + ' mismatch'); }
    else if (!backup) bad.push(b.id + ' not on any day');
  }
  check('each booking appears on its day (time/place match; backups linked)', !bad.length, bad.join(', '));
  // 4. "what to order" for Mom & Noam never contains a pork/seafood dish from the menu
  const clash = [];
  for (const p of D.places) for (const dsh of (p.order && p.order.family) || []) {
    const m = menus[p.id]; if (!m) continue;
    const key = dsh.local.toLowerCase().split(' (')[0];
    const it = m.sections.flatMap(s => s.items).find(i => (i.local || '').toLowerCase().startsWith(key) || key.startsWith((i.local || '').toLowerCase()));
    if (!it) clash.push(`${p.id}: "${dsh.local}" not found in menu`);
    else if ((it.tags || []).some(t => t === 'pork' || t === 'seafood')) clash.push(`${p.id}: ${dsh.local} is ${it.tags}`);
    else if (Math.abs((it.pln || (it.variants || [])[0]?.pln || 0) - dsh.pln) > 0 && !(it.variants || []).some(v => v.pln === dsh.pln)) clash.push(`${p.id}: ${dsh.local} price ${dsh.pln} vs menu`);
  }
  check('family recommendations match the menu (exist, same price, no pork/seafood)', !clash.length, clash.join(' | '));
  // 5. UI on the real build
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const ctx = await newCtx(browser); const page = await newPage(ctx);
  await page.goto(BASE + '#/days/2027-01-06'); await page.waitForSelector('.timeline');
  let t = await page.locator('main').innerText();
  check('day 6.1: Lupo dinner 20:00 with booking + backup Paros', t.includes('ארוחת ערב – לופו') && t.includes('יש הזמנה · 3 אנשים') && t.includes('חלופה: פארוס'));
  check('banner: real restaurants, rest still demo', (await page.locator('#banners').innerText()).includes('המסעדות אמיתיות'));
  await page.locator('.timeline a[data-place-link="paros"]').click(); await page.waitForSelector('h1');
  t = await page.locator('main').innerText();
  check('backup link opens Paros with its booking card + note', page.url().endsWith('#/place/paros') && t.includes('ההזמנה שלנו') && t.includes('לבטל אחת מהשתיים'));
  check('Paros: Hebrew menu button', (await page.locator('[data-menu-link="paros"]').innerText()).includes('מנות'));
  await page.goto(BASE + '#/days/2027-01-10'); await page.waitForSelector('.timeline');
  t = await page.locator('main').innerText();
  check('day 10.1: Starka 12:00–13:45 and Der Elefant 20:00 (backup Anawa)', t.includes('12:00–13:45') && t.includes('צהריים – סטרקה') && t.includes('ארוחת ערב – דר אלפנט') && t.includes('חלופה: אנאווה'));
  await page.goto(BASE + '#/place/starka'); await page.waitForSelector('[data-menu-link]');
  t = await page.locator('main').innerText();
  check('Starka page: menu button, booking, "מה להזמין" lists, hours', t.includes('התפריט בעברית') && t.includes('השולחן עד 13:45') && t.includes('לאפיק בלבד') && t.includes('שעות'));
  await page.locator('[data-menu-link]').click(); await page.waitForSelector('#menuBody .mi');
  t = await page.locator('main').innerText();
  check('Starka menu: Hebrew + English + ₪/zł', t.includes('פירוגי רוסקי') && t.includes('Pierogi ruskie') && /₪\d+/.test(t) && t.includes('zł'));
  await page.goto(BASE + '#/menu/hood'); await page.waitForSelector('#menuBody .mi');
  const before = await page.locator('.mi').count();
  if ((await page.locator('[data-mf=family]').getAttribute('aria-pressed')) !== 'true') await page.locator('[data-mf=family]').click();
  await page.waitForTimeout(150);
  const names = await page.locator('.mi .mi-en').allInnerTexts();
  check('HOOD menu family filter hides pork/shrimp dishes, keeps "choose salmon" toasts', names.length < before && !names.some(n => /^(Breakfast with prosciutto|Savory oatmeal with shrimp|Antipasti|Saffron risotto with shrimp|Shrimp bowl)/i.test(n)) && names.some(n => /^Avocado toast/.test(n)), `${before}→${names.length}`);
  await page.locator('[data-mf=family]').click();
  await page.goto(BASE + '#/places'); await page.waitForSelector('#results .card');
  await page.fill('#q', 'Syrniki'); await page.waitForTimeout(250);
  check('places search finds HOOD by a menu dish', (await page.locator('#results').innerText()).includes('הוּד'));
  await page.goto(BASE + '#/tools/emergency'); await page.waitForSelector('main h1');
  t = await page.locator('main').innerText();
  check('S1 UI emergency: embassy + hotel address with navigation', t.includes('שגרירות ישראל') && t.includes('Emilii Plater') && (await page.locator('main [data-driver="hotel"]').count()) >= 1);
  await page.goto(BASE + '#/tools/bookings'); await page.waitForSelector('main h1');
  t = await page.locator('main').innerText();
  check('S1 UI bookings: flights + hotel listed', t.includes('LY5401') && t.includes('LY5402') && t.includes('אינטרקונטיננטל'));
  await page.goto(BASE + '#/place/hotel'); await page.waitForSelector('main h1');
  t = await page.locator('main').innerText();
  check('S1 UI hotel page: real details + booking card', t.includes('43–44') && t.includes('ההזמנה שלנו'));
  await page.goto(BASE + '?now=2027-01-07T11:30#/place/polin'); await page.waitForSelector('main h1');
  t = await page.locator('main').innerText();
  check('S2 UI POLIN page: Hebrew summary, hours, navigation', t.includes('מדריך קולי בעברית') && t.includes('שעות') && (await page.locator('main [data-link="google"]').count()) >= 1);
  check('no JS errors on real build', page._errors.length === 0, page._errors.slice(0, 2).join(' | '));
  await browser.close();
  process.exit(summary() ? 1 : 0);
})();

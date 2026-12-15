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
  // ---- stage 3: the 6 days follow the trip doc
  const DEMO = new Set(['rest-b','bakery-a','sweet-a','sweet-b','museum-a','site-a','mall-a','foodhall-a','site-krk','hotel-demo']);
  const dayItems = D.days.flatMap(d => d.items.map(it => ({ ...it, date: d.date })));
  const demoUse = dayItems.filter(it => DEMO.has(it.placeId) || (it.altPlaceIds || []).some(a => DEMO.has(a))).map(it => it.date + ' ' + it.title);
  check('S3 no demo places in the daily plan', !demoUse.length, demoUse.join(' | '));
  const badT = dayItems.filter(it => it.end && it.end <= it.time).map(it => it.date + ' ' + it.time);
  check('S3 every item ends after it starts', !badT.length, badT.join(','));
  const at = (date, time, pid) => dayItems.some(it => it.date === date && it.time === time && it.placeId === pid);
  check('S3 key times from the trip doc', at('2027-01-06','09:30','airport-wwa') && at('2027-01-07','10:00','nozyk') && at('2027-01-07','11:00','polin') && at('2027-01-08','10:00','suntago') && at('2027-01-09','10:00','royal-castle') && at('2027-01-10','13:30','wawel') && at('2027-01-11','10:10','airport-wwa'));
  check('S3 flights linked to their day items', dayItems.some(it => it.bookingId === 'f-out' && it.date === '2027-01-06') && dayItems.some(it => it.bookingId === 'f-back' && it.date === '2027-01-11'));
  check('S3 not-yet-bought items say so (train, Wawel, Suntago)', ['station-wwa','station-krk','wawel','suntago'].every(id => dayItems.some(it => it.placeId === id && /⏳/.test(it.note || ''))));
  check('S3 Kraków day = Kraków places between the trains', dayItems.filter(it => it.date === '2027-01-10' && it.time > '10:30' && it.time < '17:00').every(it => !it.placeId || P[it.placeId].city === 'krakow'));
  // S4: bakeries, sweets, cafes
  const S4 = ['aromat','lubaszka','bruno','tugo','mon-nom','thebakery','browary-bakery','czacza','baken','bibulka','kubus','canela','pawlowicz','tolubie','kukulka','lukullus-mok','lukullus-zt','bycmoze','karmello-chm','karmello-ns','mund','deseo-kro','deseo-mar','bristol','nabank','doza','przegryz','hevre','mleczarnia','slodki-wawel','dobra-paczkarnia','goralskie','massolit','wedel-krk','camelot','starbucks-krk','obwarzanek','bagelmama','okraglak','mojego-taty'];
  const s4missing = S4.filter(id => !P[id]);
  check('S4 all 40 bakeries/sweets/cafes exist', !s4missing.length, s4missing.join(','));
  const s4geo = S4.filter(id => P[id] && !(P[id].city === 'krakow' ? (P[id].lat > 50.0 && P[id].lat < 50.1 && P[id].lon > 19.85 && P[id].lon < 20.05) : (P[id].lat > 52.1 && P[id].lat < 52.35 && P[id].lon > 20.85 && P[id].lon < 21.15)));
  check('S4 coordinates are inside their city', !s4geo.length, s4geo.join(','));
  const s4pork = S4.filter(id => P[id] && P[id].hasPork && !(((P[id].order || {}).afikOnly || []).length || /חזיר|szynka|skwarek/.test(P[id].summary)));
  check('S4 every place with pork warns about it', !s4pork.length, s4pork.join(','));
  check('S4 pączki places warn about lard', ['pawlowicz','doza','dobra-paczkarnia'].every(id => /smalcu/.test(P[id].summary)));
  check('S4 permanently closed Mod Donuts left out', !D.places.some(p => /mod donuts/i.test(p.nameEn || '')));
  const dayIdx = { '2027-01-07': 'thu', '2027-01-08': 'fri', '2027-01-09': 'sat', '2027-01-11': 'mon' };
  const openAt = (id, date, time) => { const h = P[id].hours || {}; const r = h.all || h[dayIdx[date]]; if (!r || r === 'closed') return false; const [a, b] = r.split('-'); return time >= a && time < b; };
  const morn = [['2027-01-07','09:15'],['2027-01-08','08:15'],['2027-01-09','09:15']].map(([dt, tm]) => dayItems.find(it => it.date === dt && it.time === tm));
  check('S4 morning grab-and-go items on 7.1/8.1/9.1, bakery open then', morn.every((it, i) => it && P[it.placeId].category === 'bakery' && openAt(it.placeId, it.date, it.time)), morn.map(it => it && it.placeId).join(','));
  check('S4 flight morning 11.1: Lubaszka (06:30) linked', dayItems.some(it => it.date === '2027-01-11' && (it.altPlaceIds || []).includes('lubaszka')) && openAt('lubaszka', '2027-01-11', '06:30'));
  const krkAlt = dayItems.filter(it => it.date === '2027-01-10' && it.time > '10:30').flatMap(it => it.altPlaceIds || []).filter(id => P[id].city !== 'krakow');
  check('S4 Kraków-day options are all in Kraków', !krkAlt.length, krkAlt.join(','));
  // S5: more restaurants + food halls
  const S5 = ['gosciniec','kwiaty','podwale25','karmnik','zapiecek','maka-i-woda','nook','wyraj','wandal','soul-kitchen','uki-uki','bibenda','concept13','mala-gruzja','genatsvale','senor-lucas','koszyki','foodtown','elektrownia','pod-wawelem','slonce','marchewka','hamsa','klezmer','mr-vincent','prosta-pasta','napoli-krk','tre-sorelle','sorrento'];
  const s5missing = S5.filter(id => !P[id]);
  check('S5 all 29 restaurants/food halls exist', !s5missing.length, s5missing.join(','));
  const s5geo = S5.filter(id => P[id] && !(P[id].city === 'krakow' ? (P[id].lat > 50.0 && P[id].lat < 50.1 && P[id].lon > 19.85 && P[id].lon < 20.05) : (P[id].lat > 52.1 && P[id].lat < 52.35 && P[id].lon > 20.85 && P[id].lon < 21.15)));
  check('S5 coordinates are inside their city', !s5geo.length, s5geo.join(','));
  const s5warn = S5.filter(id => P[id] && P[id].hasPork && !/חזיר|skwarek|לאפיק בלבד|לשאול על כל מנה/.test(P[id].summary));
  check('S5 every place with pork warns or says to ask', !s5warn.length, s5warn.join(','));
  check('S5 no-pork places are the Jewish/Israeli/vegetarian ones', ['hamsa','klezmer','prosta-pasta'].every(id => P[id].hasPork === false));
  check('S5 food halls are category foodhall with hours', ['koszyki','foodtown','elektrownia'].every(id => P[id].category === 'foodhall' && P[id].hours));
  check('S5 HOOD has Koszyki nearby as an option; Starka has Pod Wawelem', dayItems.some(it => it.placeId === 'hood' && (it.altPlaceIds || []).includes('koszyki')) && dayItems.some(it => it.placeId === 'starka' && (it.altPlaceIds || []).includes('pod-wawelem')));
  const DOWS = ['mon','tue','wed','thu','fri','sat','sun'];
  // S6: shopping, opera, philharmonic + real shopping list
  const S6 = ['shop-8a','arkadia','galeria-mokotow','wars-sawa-junior','chmielna','nowy-swiat'];
  check('S6 all 8 shopping/event places exist', S6.every(id => P[id]));
  check('S6 shopping list is real (no demo), every placeId valid', D.shopping.length >= 5 && D.shopping.every(s => !/דמה/.test(s.title) && (!s.placeId || P[s.placeId])) && ['ipl','perfume','coat'].every(id => D.shopping.some(s => s.id === id)));
  check('S6 IPL + perfume point to Złote Tarasy, coat to 8a.pl', D.shopping.find(s => s.id === 'ipl').placeId === 'zlote-tarasy' && D.shopping.find(s => s.id === 'perfume').placeId === 'zlote-tarasy' && D.shopping.find(s => s.id === 'coat').placeId === 'shop-8a');
  check('S6 stores closed on holiday 6.1 and Sunday 10.1', ['zlote-tarasy','shop-8a','arkadia','galeria-mokotow','wars-sawa-junior'].every(id => (P[id].hoursExceptions || {})['2027-01-06'] === 'closed' && (P[id].hoursExceptions || {})['2027-01-10'] === 'closed'));
  check('no concerts/shows (AFIK 15.12)', !P['teatr-wielki'] && !P['filharmonia'] && !D.days.some(d => d.items.some(it => /קונצרט|טוסקה|אופרה/.test(it.title + ' ' + (it.note || '')))));
  const partialH = D.places.filter(p => p.hours && !p.hours.all && DOWS.some(k => p.hours[k] == null)).map(p => p.id);
  check('every place with hours covers all 7 days (no silent "closed")', !partialH.length, partialH.join(','));
  // ---- stage 7: real meeting points + plan B
  const mpBad = D.days.filter(d => { const mp = d.meetingPoint; const p = mp && P[mp.placeId]; return !p || DEMO.has(mp.placeId) || !mp.spot || p.city !== d.city || typeof p.lat !== 'number' || !p.address; }).map(d => d.date);
  check('S7 every day has a real meeting point in the day\'s city, with spot + address', !mpBad.length, mpBad.join(','));
  const pbAll = D.days.flatMap(d => ['rain','tired'].flatMap(k => ((d.planB || {})[k] || []).map(x => ({ ...x, date: d.date, city: d.city, k }))));
  const pbBad = pbAll.filter(x => !x.title || /דמה|לדוגמה/.test(x.title) || (x.placeId && (!P[x.placeId] || DEMO.has(x.placeId) || P[x.placeId].city !== x.city))).map(x => x.date + ' ' + x.k + ' ' + x.placeId);
  check('S7 plan B entries real, valid placeIds, in the day\'s city', pbAll.length >= 15 && !pbBad.length, pbBad.join(' | '));
  check('S7 Kraków day (10.1) meets at Kraków station, plan B in Kraków', D.days.find(d => d.date === '2027-01-10').meetingPoint.placeId === 'station-krk');
  // ---- stage 8: demo removed
  check('S8 meta.demo off, no demo label', D.meta.demo === false && !D.meta.demoLabel);
  check('S8 no demo places left in data', !D.places.some(p => DEMO.has(p.id) || /(^|[^א])דמה|לדוגמה|placeholder/i.test(p.name + ' ' + (p.summary || ''))), D.places.filter(p => DEMO.has(p.id)).map(p => p.id).join(','));
  const allIds = new Set(D.places.map(p => p.id));
  const refs = [...D.days.flatMap(d => [d.meetingPoint && d.meetingPoint.placeId, ...d.items.flatMap(it => [it.placeId, it.backupPlaceId, ...(it.altPlaceIds || [])]), ...['rain','tired'].flatMap(k => ((d.planB || {})[k] || []).map(x => x.placeId))]), ...D.shopping.map(s => s.placeId), ...D.bookings.map(b => b.placeId), D.hotel.placeId].filter(Boolean);
  const dangling = refs.filter(r => !allIds.has(r));
  check('S8 every placeId referenced anywhere exists', !dangling.length, [...new Set(dangling)].join(','));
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
  check('S8 banner: no demo label anymore', !/לדוגמה|נתוני דמה|המסעדות אמיתיות/.test(await page.locator('#banners').innerText()));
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
  await page.goto(BASE + '#/days/2027-01-10'); await page.waitForSelector('.timeline');
  t = await page.locator('main').innerText();
  check('S3 UI day 10.1: train ⏳, Kazimierz with synagogues, Wawel ⏳', t.includes('רכבת לקרקוב') && t.includes('בית הכנסת הרמ"א') && t.includes('גבעת וואוול') && (t.match(/⏳/g) || []).length >= 3);
  await page.goto(BASE + '#/days/2027-01-06'); await page.waitForSelector('.timeline');
  const _h1b1 = await page.locator('main h1').first().innerText(); await page.locator('.timeline a[data-place-link="light-garden"]').click();await page.waitForFunction(() => location.hash === '#/place/light-garden'); await page.waitForFunction(h => document.querySelector('main h1') && document.querySelector('main h1').innerText !== h, _h1b1);
  t = await page.locator('main').innerText();
  check('S3 UI "גם:" link opens the place, which shows where it is in the plan', page.url().endsWith('#/place/light-garden') && t.includes('בתוכנית') && t.includes('(אפשרות)'));
  await page.goto(BASE + '?now=2027-01-07T09:00#/days/2027-01-07'); await page.waitForSelector('.timeline');
  t = await page.locator('main').innerText();
  check('S4 UI day 7.1 shows the morning bakery stop', t.includes('משהו לדרך (אפיק)') && t.includes('מאפיית ארומט'));
  await page.goto(BASE + '?now=2027-01-07T09:30#/place/canela'); await page.waitForSelector('main h1');
  t = await page.locator('main').innerText();
  check('S4 UI Canela page: cinnamon roll, open now, in the plan', t.includes('סינבון קלאסי') && t.includes('בתוכנית') && t.includes('(אפשרות)') && await page.locator('main [data-link="google"]').count() > 0);
  await page.goto(BASE + '?now=2027-01-10T15:40#/now'); await page.waitForSelector('[data-sweet]');
  await page.locator('[data-sweet]').first().click(); await page.waitForSelector('.overlay');
  const ov = await page.locator('.overlay').innerText();
  const krkNames = Object.values(P).filter(p => p.city === 'krakow').map(p => p.name);
  check('S4 UI "בא לי משהו מתוק" in Kraków on 10.1 suggests a Kraków place', krkNames.some(n => ov.includes(n)), ov.slice(0, 80));
  await page.locator('.overlay [data-close]').click();
  await page.goto(BASE + '?now=2027-01-09T12:00#/days/2027-01-09'); await page.waitForSelector('.timeline');
  const _h1b2 = await page.locator('main h1').first().innerText(); await page.locator('.timeline a[data-place-link="koszyki"]').first().click();await page.waitForFunction(() => location.hash === '#/place/koszyki'); await page.waitForFunction(h => document.querySelector('main h1') && document.querySelector('main h1').innerText !== h, _h1b2);
  t = await page.locator('main').innerText();
  check('S5 UI 9.1 → Hala Koszyki page: open now, in the plan as an option', page.url().endsWith('#/place/koszyki') && t.includes('הלה קושיקי') && t.includes('(אפשרות)') && t.includes('שעות'));
  await page.goto(BASE + '#/place/hamsa'); await page.waitForSelector('main h1');
  t = await page.locator('main').innerText();
  check('S5 UI Kraków restaurant page has waiter phrases button', t.includes('חמסה') && await page.locator('main [data-waiter="hamsa"]').count() === 1);
  await page.goto(BASE + '?now=2027-01-09T14:30#/tools/shopping'); await page.waitForSelector('main h1');
  t = await page.locator('main').innerText();
  check('S6 UI shopping list shows real items with stores', t.includes('מכשיר Braun IPL') && t.includes('זלוטה טרסי') && t.includes('8a.pl') && !t.includes('דמה'));
  const _h1b3 = await page.locator('main h1').first().innerText(); await page.locator('main a[data-place-link="shop-8a"]').click();await page.waitForFunction(() => location.hash === '#/place/shop-8a'); await page.waitForFunction(h => document.querySelector('main h1') && document.querySelector('main h1').innerText !== h, _h1b3);
  t = await page.locator('main').innerText();
  check('S6 UI coat → 8a.pl page with model and plan link', page.url().endsWith('#/place/shop-8a') && t.includes('Quest') && t.includes('(אפשרות)'));
  await page.goto(BASE + '?now=2027-01-09T15:00#/place/zlote-tarasy'); await page.waitForSelector('main h1');
  t = await page.locator('main').innerText();
  check('S6 UI Złote Tarasy open Sat 15:00, hours table shows Sunday closed', /פתוח/.test(t) && t.includes('סגור'));
  await page.goto(BASE + '?now=2027-01-09T11:00#/days/2027-01-09'); await page.waitForSelector('main h1');
  t = await page.locator('main').innerText();
  check('S7 UI day 9.1 shows meeting point (Zygmunt column) and plan B links', t.includes('נקודת מפגש') && t.includes('זיגמונט') && t.includes("תכנית ב'") && await page.locator('main details a[data-place-link="warsaw-museum"]').count() === 1);
  const _h1b4 = await page.locator('main h1').first().innerText(); await page.locator('main details a[data-place-link="koszyki"]').first().evaluate(a => a.click());await page.waitForFunction(() => location.hash === '#/place/koszyki'); await page.waitForFunction(h => document.querySelector('main h1') && document.querySelector('main h1').innerText !== h, _h1b4);
  t = await page.locator('main').innerText();
  check('S7 UI plan-B link → Koszyki page lists it under plan B (rain)', page.url().endsWith('#/place/koszyki') && t.includes("תכנית ב' (גשם)"));
  await page.goto(BASE + '?now=2027-01-10T11:00#/now'); await page.waitForSelector('main h1');
  t = await page.locator('main').innerText();
  check('S7 UI Now screen in Kraków shows Kraków station as meeting point', page._errors.length === 0 && /קרקוב/.test(t) && await page.locator('main [data-meet] a[data-place-link="station-krk"]').count() >= 1);
  check('no JS errors on real build', page._errors.length === 0, page._errors.slice(0, 2).join(' | '));
  await browser.close();
  process.exit(summary() ? 1 : 0);
})();

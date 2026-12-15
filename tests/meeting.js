// Meeting point per day: Now (during trip), Days, Emergency; nav + driver card; build validation
const { chromium, check, newCtx, newPage, summary } = require('./helpers');
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const BASE = 'http://127.0.0.1:8090/';
(async () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixture', 'data.json'), 'utf8'));
  const P = Object.fromEntries(data.places.map(p => [p.id, p]));
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const ctx = await newCtx(browser); const page = await newPage(ctx);
  // every day has a meeting point
  check('all 6 days have a meeting point', data.days.every(d => d.meetingPoint && P[d.meetingPoint.placeId] && d.meetingPoint.spot));
  // Now screen during trip
  await page.goto(BASE + '?now=2027-01-07T14:00#/now'); await page.waitForSelector('#clockCard');
  let mc = page.locator('main .meet');
  check('Now (7.1): meeting point card shown', await mc.count() === 1);
  const m7 = data.days.find(d => d.date === '2027-01-07').meetingPoint, p7 = P[m7.placeId];
  let t = await mc.innerText();
  check('Now: shows place name, local name, exact spot, address', t.includes(p7.name) && t.includes(p7.nameEn || p7.nameLocal) && t.includes(m7.spot) && t.includes(p7.address), t.replace(/\n/g, ' '));
  check('Now: default instruction text', t.includes('אם מתפזרים או שאין קליטה'));
  check('Now: card before clock card', await page.evaluate(() => { const a = document.querySelector('main .meet'), b = document.querySelector('#clockCard'); return !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); }));
  const g = await mc.locator('[data-link=google]').getAttribute('href');
  check('Now: Google Maps link goes to meeting point coords', g.includes(`${p7.lat},${p7.lon}`) || g.includes(encodeURIComponent(`${p7.lat},${p7.lon}`)), g);
  check('Now: compact buttons only (driver + navigation)', await mc.locator('.btn').count() === 2);
  await mc.locator('[data-driver]').click(); await page.waitForSelector('.driver-text');
  const dt = await page.locator('.driver-text').innerText();
  check('Now: "הצג לנהג" shows meeting point address', dt.includes(p7.address) && dt.includes('Proszę'), dt.replace(/\n/g, ' '));
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  check('driver overlay closes', (await page.locator('#overlay-root').innerHTML()) === '');
  await mc.locator('a[data-place-link]').click(); await page.waitForTimeout(200);
  check('Now: place link opens the place page', page.url().includes('#/place/' + p7.id));
  // Krakow day has its custom note
  await page.goto(BASE + '?now=2027-01-10T11:00#/now'); await page.waitForSelector('#clockCard');
  const m10 = data.days.find(d => d.date === '2027-01-10').meetingPoint;
  t = await page.locator('main .meet').innerText();
  check('Now (10.1 Krakow): Krakow meeting point + its own note', t.includes(P[m10.placeId].name) && t.includes(m10.note) && !t.includes('אם מתפזרים'), t.replace(/\n/g, ' '));
  // before / after trip: no meeting card on Now
  await page.goto(BASE + '?now=2026-12-20T10:00#/now'); await page.waitForSelector('#clockCard');
  check('before trip: no meeting card on Now', await page.locator('main .meet').count() === 0);
  // Days screen: each day shows its own
  for (const d of data.days) {
    await page.goto(BASE + '?now=2026-12-20T10:00#/days/' + d.date); await page.waitForSelector('.timeline');
    const c = page.locator('main .meet'); const tx = await c.innerText();
    const ok = await c.count() === 1 && tx.includes(P[d.meetingPoint.placeId].name) && tx.includes(d.meetingPoint.spot);
    const order = await page.evaluate(() => !!(document.querySelector('main .meet').compareDocumentPosition(document.querySelector('.timeline')) & Node.DOCUMENT_POSITION_FOLLOWING));
    check(`Days ${d.date}: meeting point shown above timeline`, ok && order, tx.replace(/\n/g, ' '));
  }
  await page.goto(BASE + '?now=2027-01-09T10:00#/days/2027-01-09'); await page.waitForSelector('.timeline');
  await page.locator('main .meet [data-driver]').click(); await page.waitForSelector('.driver-text');
  check('Days: driver card for the meeting point', (await page.locator('.driver-text').innerText()).includes(P[data.days[3].meetingPoint.placeId].address));
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  // Emergency
  await page.goto(BASE + '?now=2027-01-08T16:00#/tools/emergency'); await page.waitForSelector('main h1');
  t = await page.locator('main .meet').innerText();
  check('Emergency (8.1): today\'s meeting point at top', t.includes('נקודת מפגש היום') && t.includes(P[data.days[2].meetingPoint.placeId].name));
  await page.goto(BASE + '?now=2026-12-20T10:00#/tools/emergency'); await page.waitForSelector('main h1');
  check('Emergency outside trip: no meeting card, 112 still there', await page.locator('main .meet').count() === 0 && (await page.locator('main').innerText()).includes('112'));
  // dark mode + XL text: no overflow
  await page.evaluate(() => localStorage.setItem('textSize', 'xl'));
  await page.goto(BASE + '?now=2027-01-07T21:00#/now'); await page.waitForSelector('#clockCard');
  await page.evaluate(() => document.documentElement.setAttribute('data-size', 'xl'));
  check('XL text: no horizontal overflow', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.locator('main .meet').screenshot({ path: '/tmp/meet.png' });
  // offline single file
  const p2 = await newPage(ctx);
  await p2.goto('file://' + path.join(__dirname, '..', 'dist-test', 'warsaw-trip-offline.html') + '?now=2027-01-07T14:00#/now'); await p2.waitForSelector('#clockCard');
  check('offline file: meeting point shown', (await p2.locator('main .meet').innerText()).includes(m7.spot));
  check('no JS errors', page._errors.length === 0 && p2._errors.length === 0, page._errors.concat(p2._errors).join('|'));
  await browser.close();
  // build validation
  const runBuild = (mutate) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpb-')); fs.cpSync(path.join(__dirname, '..', 'src'), path.join(dir, 'src'), { recursive: true });
    fs.copyFileSync(path.join(__dirname, '..', 'build.mjs'), path.join(dir, 'build.mjs'));
    fs.rmSync(path.join(dir, 'src', 'menus'), { recursive: true, force: true }); const d = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixture', 'data.json'))); mutate(d); fs.writeFileSync(path.join(dir, 'src', 'data.json'), JSON.stringify(d));
    const r = spawnSync('node', [path.join(dir, 'build.mjs')], { encoding: 'utf8' }); fs.rmSync(dir, { recursive: true, force: true }); return r;
  };
  let r = runBuild(d => { d.days[0].meetingPoint.placeId = 'nope'; });
  check('build rejects unknown meeting place', r.status === 1 && r.stderr.includes('meetingPoint: unknown place'), r.stderr);
  r = runBuild(d => { d.days[0].meetingPoint.spot = ' '; });
  check('build rejects missing exact spot', r.status === 1 && r.stderr.includes('"spot"'), r.stderr);
  r = runBuild(d => { delete d.days[1].meetingPoint; });
  check('build warns (not fails) on day without meeting point', r.status === 0 && r.stderr.includes('no meeting point'), r.stderr);
  r = runBuild(d => { d.days[0].meetingPoint.placeId = 'site-krk'; });
  check('build warns when meeting point is in another city', r.status === 0 && r.stderr.includes('is in krakow'), r.stderr);
  process.exit(summary() ? 1 : 0);
})();

// Weather API returns an error payload (e.g. rate limit) → keep previously saved forecast, no crash
const { chromium, check, newPage, summary, devices } = require('./helpers');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  await ctx.route('https://api.open-meteo.com/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"error":true,"reason":"Daily API request limit exceeded."}' }));
  const page = await newPage(ctx);
  await page.goto('http://127.0.0.1:8090/?now=2027-01-07T12:00#/now'); await page.waitForSelector('h1');
  await page.evaluate(() => localStorage.setItem('weather', JSON.stringify({ fetchedAt: Date.now() - 2 * 3600e3, cities: { warsaw: { current: { temperature_2m: 4, weather_code: 3 }, daily: { time: ['2027-01-07'], weather_code: [3], temperature_2m_max: [5], temperature_2m_min: [0], precipitation_probability_max: [10] } } } })));
  await page.reload(); await page.waitForSelector('h1'); await page.waitForTimeout(500);
  const tx = await page.locator('main').innerText();
  check('weather error payload: saved forecast kept & shown', tx.includes('4°') && tx.includes('עודכן לפני 2 ש'), tx.slice(0, 300).replace(/\n/g, ' '));
  check('weather error payload: stored cache not overwritten', await page.evaluate(() => JSON.parse(localStorage.getItem('weather')).cities.warsaw.current.temperature_2m === 4));
  await page.evaluate(() => localStorage.removeItem('weather')); await page.reload(); await page.waitForSelector('h1'); await page.waitForTimeout(500);
  const t2 = await page.locator('main').innerText();
  check('weather error payload with no cache: says "לא זמינה כרגע" (not stuck on טוען)', t2.includes('התחזית לא זמינה כרגע') && !t2.includes('טוען…') && page._errors.length === 0, t2.slice(0,300).replace(/\n/g,' ') + page._errors.join('|'));
  await browser.close(); process.exit(summary() ? 1 : 0);
})();

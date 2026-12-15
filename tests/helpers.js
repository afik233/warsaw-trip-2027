const { chromium, devices } = require('/opt/node-tools/node_modules/playwright');
const path = require('path');
const results = [];
function check(name, cond, info = '') { results.push({ name, ok: !!cond, info }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); }
const WEATHER = (() => { const days = []; for (let i = 0; i < 16; i++) days.push(new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10));
  const one = { current: { temperature_2m: -3.2, weather_code: 71 }, daily: { time: days, weather_code: days.map((_, i) => [0, 3, 61, 71][i % 4]), temperature_2m_max: days.map(() => 1), temperature_2m_min: days.map(() => -5), precipitation_probability_max: days.map((_, i) => i * 5) } };
  return [one, one]; })();
async function newCtx(browser, opts = {}) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'he-IL', timezoneId: 'Asia/Jerusalem', serviceWorkers: opts.sw ? 'allow' : 'block', colorScheme: opts.colorScheme || 'light', geolocation: opts.geo, permissions: opts.geo ? ['geolocation'] : [] , ...(opts.ctx || {}) });
  await ctx.route('https://api.open-meteo.com/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(WEATHER) }));
  return ctx;
}
async function newPage(ctx) {
  const page = await ctx.newPage();
  page._errors = [];
  page.on('pageerror', e => page._errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') page._errors.push('console: ' + m.text()); });
  return page;
}
function summary() { const f = results.filter(r => !r.ok); console.log(`\n=== ${results.length - f.length}/${results.length} passed ===`); if (f.length) { console.log('FAILED:'); f.forEach(r => console.log(' - ' + r.name + ' ' + r.info)); } return f.length; }
module.exports = { chromium, devices, check, newCtx, newPage, summary, results };

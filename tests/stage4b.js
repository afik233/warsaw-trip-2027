// "מי חייב למי" – one phone keeps the books
const { chromium, check, newCtx, newPage, summary } = require('./helpers');
const BASE = process.env.BASE || 'http://127.0.0.1:8090/';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const ctx = await newCtx(browser, { ctx: { permissions: ['clipboard-read', 'clipboard-write'] } }); const page = await newPage(ctx);
  await page.goto(BASE + '#/tools/expenses'); await page.waitForSelector('#exForm');
  const main = () => page.locator('main').innerText();
  const add = async (amount, cur, what, who, forList) => {
    await page.fill('#exAmount', String(amount)); await page.selectOption('#exCur', cur); await page.fill('#exWhat', what); await page.selectOption('#exWho', who);
    for (const n of ['אפיק', 'אמא', 'נועם']) { const b = page.locator(`[data-for="${n}"]`); const on = (await b.getAttribute('aria-pressed')) === 'true'; if (on !== forList.includes(n)) await b.click(); }
    await page.locator('#exForm button[type=submit]').click(); await page.waitForTimeout(80);
  };
  check('expenses: all 3 selected by default for a new expense', await page.$$eval('[data-for]', b => b.every(x => x.getAttribute('aria-pressed') === 'true')));
  check('hint: "מתחלק שווה בין כולם"', (await page.locator('#exForHint').innerText()).includes('בין כולם'));
  // Afik pays ₪300 for all → each owes 100
  await add(300, 'ILS', 'ארוחת ערב', 'אפיק', ['אפיק', 'אמא', 'נועם']);
  let tx = await main();
  check('₪300 by Afik for all → אמא חייבת לאפיק ₪100, נועם חייבת לאפיק ₪100', tx.includes('אמא חייבת לאפיק ₪100') && tx.includes('נועם חייבת לאפיק ₪100'), tx.slice(0, 250).replace(/\n/g, ' '));
  // Mom pays 100 zł only for her and Noam → each 39.715 ILS
  await add(100, 'PLN', 'קפה', 'אמא', ['אמא', 'נועם']);
  // Noam personal 50 zł → no debt effect
  await page.fill('#exAmount', '50'); await page.selectOption('#exWho', 'נועם');
  for (const n of ['אפיק', 'אמא']) await page.locator(`[data-for="${n}"]`).click();
  check('hint: personal expense says "הוצאה אישית"', (await page.locator('#exForHint').innerText()).includes('אישית'));
  await page.fill('#exWhat', 'בושם'); await page.locator('#exForm button[type=submit]').click(); await page.waitForTimeout(80);
  tx = await main();
  // balances: Afik +200; Mom: paid 79.43, share 100+39.715 → -60.285; Noam: paid 39.72(personal), share 100+39.715+39.72 → -139.715
  check('after mixed expenses: אמא חייבת לאפיק ₪60, נועם חייבת לאפיק ₪140', tx.includes('אמא חייבת לאפיק ₪60') && tx.includes('נועם חייבת לאפיק ₪140'), tx.slice(0, 300).replace(/\n/g, ' '));
  check('personal expense labelled "על: אישי"', tx.includes('על: אישי'));
  check('partial expense labelled "על: אמא, נועם"', tx.includes('על: אמא, נועם'));
  // no participants → rejected
  await page.fill('#exAmount', '10'); for (const n of ['אפיק', 'אמא', 'נועם']) await page.locator(`[data-for="${n}"]`).click();
  await page.locator('#exForm button[type=submit]').click(); await page.waitForTimeout(80);
  check('expense with nobody selected is rejected', (await page.$$eval('[data-del-ex]', e => e.length)) === 3);
  await page.locator('[data-for-all]').click();
  check('"כולם" selects all three', await page.$$eval('[data-for]', b => b.every(x => x.getAttribute('aria-pressed') === 'true')));
  // WhatsApp link + copy
  const wa = new URL(await page.locator('#waShare').getAttribute('href'));
  const text = wa.searchParams.get('text');
  check('WhatsApp link: wa.me with the summary text', wa.host === 'wa.me' && text.includes('מי חייב למי') && text.includes('נועם חייבת לאפיק ₪140') && text.includes('בושם'), text.slice(0, 120));
  check('WhatsApp link opens in new tab', (await page.locator('#waShare').getAttribute('target')) === '_blank');
  await page.locator('#copySummary').click(); await page.waitForTimeout(150);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  check('"העתקת סיכום" copies same text to clipboard', clip === text, clip.slice(0, 80));
  // persists & balanced case
  await page.reload(); await page.waitForSelector('#exForm');
  check('balances survive reload', (await main()).includes('נועם חייבת לאפיק ₪140'));
  // old-format entry (no "for") counts as everyone
  await page.evaluate(() => localStorage.setItem('expenses', JSON.stringify([{ id: 'x', ts: Date.now(), amount: 90, cur: 'ILS', what: 'ישן', who: 'נועם' }])));
  await page.reload(); await page.waitForSelector('#exForm');
  tx = await main();
  check('old entry without "for" = everyone (אפיק חייב לנועם ₪30)', tx.includes('אפיק חייב לנועם ₪30') && tx.includes('אמא חייבת לנועם ₪30'), tx.slice(0, 200).replace(/\n/g, ' '));
  await page.evaluate(() => localStorage.setItem('expenses', JSON.stringify([{ id: 'y', ts: Date.now(), amount: 90, cur: 'ILS', what: 'x', who: 'נועם', for: ['נועם'] }])));
  await page.reload(); await page.waitForSelector('#exForm');
  check('only personal expenses → "הכול מאוזן"', (await main()).includes('הכול מאוזן'));
  await page.screenshot({ path: '/tmp/shots/s4b.png', fullPage: true });
  check('no JS errors (who-owes-whom)', page._errors.length === 0, page._errors.join(' | '));
  await browser.close(); process.exit(summary() ? 1 : 0);
})();

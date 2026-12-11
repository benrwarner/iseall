// Quick look: screenshot routes and report console errors + overflow. Usage: node peek.mjs WxH route...
import { chromium } from 'playwright';
import { mock } from './mocks.mjs';
const BASE = process.env.ISEALL_URL || 'http://127.0.0.1:8799';
const [size, ...routes] = process.argv.slice(2);
const [w, h] = size.split('x').map(Number);
const out = process.env.OUT || '/tmp/claude-1000/s/675364244153/scratchpad/peek';
const browser = await chromium.launch(process.env.PW_BUNDLED ? {} : { channel: 'chrome' });
const page = await (await browser.newContext({ viewport: { width: w, height: h } })).newPage();
if (process.env.MOCK) await mock(page);
const errs = [];
page.on('pageerror', e => errs.push(e.message));
page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await page.request.post(BASE + '/api/auth/login', { headers: { 'X-Iseall': '1' }, data: { password: process.env.ISEALL_PASS } });
for (const r of routes) {
  const [id, act] = r.split(':');
  await page.goto(`${BASE}/#/${id}`);
  await page.waitForTimeout(2500);
  if (act) { await page.evaluate(a => { const el = document.querySelector(a); el && el.click(); }, act); await page.waitForTimeout(800); }
  const m = await page.evaluate(() => ({ doc: document.documentElement.scrollHeight - innerHeight, content: (c => c ? c.scrollHeight - c.clientHeight : 0)(document.getElementById('content')) }));
  await page.screenshot({ path: `${out}-${id.replace(/[^a-z]/g, '')}${act ? '-x' : ''}-${w}.png` });
  console.log(`${r.padEnd(12)} doc+${m.doc} content+${m.content}`);
}
console.log(errs.length ? 'ERRORS:\n' + [...new Set(errs)].join('\n') : 'no console errors');
await browser.close();

// Viewport-fit check: at each size, neither the document nor the #content region may scroll.
// Usage: node fit.mjs [WxH ...]   (default 1280x720 and 1440x900). Exits 1 on any overflow.
// Env: ISEALL_URL (default http://127.0.0.1:8799), ISEALL_PASS.
import { chromium } from 'playwright';
import { ROUTES_LIST as ROUTES } from './routes.mjs';

const BASE = process.env.ISEALL_URL || 'http://127.0.0.1:8799';
const sizes = (process.argv.slice(2).length ? process.argv.slice(2) : ['1280x720', '1440x900']).map(s => s.split('x').map(Number));
const browser = await chromium.launch(process.env.PW_BUNDLED ? {} : { channel: 'chrome' });
let bad = 0;
for (const [w, h] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  const r = await page.request.post(BASE + '/api/auth/login', { headers: { 'X-Iseall': '1' }, data: { password: process.env.ISEALL_PASS } });
  if (!r.ok()) throw new Error('login failed: ' + r.status());
  for (const id of ROUTES) {
    await page.goto(`${BASE}/#/${id}`);
    await page.waitForTimeout(1800);
    const m = await page.evaluate(() => {
      const c = document.getElementById('content');
      return { doc: document.documentElement.scrollHeight - innerHeight, body: document.body.scrollHeight - innerHeight, content: c ? c.scrollHeight - c.clientHeight : 0 };
    });
    const fail = m.doc > 0 || m.body > 0 || m.content > 0;
    if (fail) bad++;
    console.log(`${fail ? 'FAIL' : 'ok  '} ${`${w}x${h}`.padEnd(9)} ${id.padEnd(10)} doc ${m.doc} · body ${m.body} · #content ${m.content}`);
  }
  await ctx.close();
}
await browser.close();
console.log(bad ? `\n${bad} route(s) scroll` : '\nall routes fit the viewport');
process.exit(bad ? 1 : 0);

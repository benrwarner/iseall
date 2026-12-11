// Screenshots every main route. Usage: node shots.mjs <outDir> [WxH ...]
// Env: ISEALL_URL (default http://127.0.0.1:8799), ISEALL_PASS (login password).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

import { ROUTES_LIST as ROUTES } from './routes.mjs';
const BASE = process.env.ISEALL_URL || 'http://127.0.0.1:8799';
const out = process.argv[2] || '../../docs/ui-overhaul/before';
const sizes = (process.argv.slice(3).length ? process.argv.slice(3) : ['1440x900']).map(s => s.split('x').map(Number));
mkdirSync(out, { recursive: true });

const browser = await chromium.launch(process.env.PW_BUNDLED ? {} : { channel: 'chrome' });
for (const [w, h] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const r = await page.request.post(BASE + '/api/auth/login', { headers: { 'X-Iseall': '1' }, data: { password: process.env.ISEALL_PASS } });
  if (!r.ok()) throw new Error('login failed: ' + r.status());
  for (const id of ROUTES) {
    await page.goto(`${BASE}/#/${id}`);
    await page.waitForTimeout(id === 'overview' || id === 'trends' ? 3500 : 2200);
    const overflow = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    await page.screenshot({ path: `${out}/${id}-${w}x${h}.png` });
    console.log(`${id.padEnd(10)} ${w}x${h}  page overflow: ${overflow > 0 ? overflow + 'px' : 'none'}`);
  }
  await ctx.close();
}
await browser.close();

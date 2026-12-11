// axe-core audit of every main route; prints serious/critical violations. Exit 1 if any.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { ROUTES_LIST as ROUTES } from './routes.mjs';
const BASE = process.env.ISEALL_URL || 'http://127.0.0.1:8799';
const browser = await chromium.launch(process.env.PW_BUNDLED ? {} : { channel: 'chrome' });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await page.request.post(BASE + '/api/auth/login', { headers: { 'X-Iseall': '1' }, data: { password: process.env.ISEALL_PASS } });
let bad = 0; const tally = {};
for (const id of ROUTES) {
  await page.goto(`${BASE}/#/${id}`); await page.waitForTimeout(2000);
  const r = await new AxeBuilder({ page }).analyze();
  const v = r.violations.filter(x => x.impact === 'serious' || x.impact === 'critical');
  bad += v.length;
  for (const x of v) (tally[x.id] ||= { impact: x.impact, help: x.help, routes: [], nodes: 0 }), tally[x.id].routes.push(id), tally[x.id].nodes += x.nodes.length;
  console.log(`${id.padEnd(10)} ${v.length ? v.map(x => `${x.id}(${x.nodes.length})`).join(' ') : 'clean'}`);
}
console.log('\nBy rule:'); for (const [k, t] of Object.entries(tally)) console.log(`- ${k} [${t.impact}] ${t.nodes} nodes on ${t.routes.length} routes — ${t.help}`);
await browser.close(); process.exit(bad ? 1 : 0);

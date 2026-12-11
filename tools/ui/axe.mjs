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
  if (process.env.AXE_NODES) for (const x of v) for (const n of x.nodes.slice(0, 6)) console.log(`    ${x.id}: ${n.html.slice(0, 160)}`);
}
// overlay states: each opens something on top of a route and audits the whole page
const STATES = [
  ['palette', 'overview', async () => page.keyboard.press('Control+k')],
  ['shortcuts', 'overview', async () => page.keyboard.press('?')],
  ['bell', 'overview', async () => page.click('#bell')],
  ['user menu', 'overview', async () => page.click('#umenu')],
  ['app drawer', 'startup', async () => page.click('[data-a=new]')],
  ['row menu', 'services', async () => page.click('#sv-b [data-a=more]')],
  ['table tools', 'processes', async () => page.click('#ps-tt')],
  ['port drawer', 'ports', async () => page.click('.pnode')],
  ['selected rows', 'services', async () => { const b = page.locator('#sv-b [data-sel]'); await b.nth(0).check(); await b.nth(1).check(); await page.hover('#sv-b tr:nth-child(3)'); }],
  ['net detail', 'network', async () => page.hover('#nw-list .alert-li.sel')],
];
for (const [name, id, open] of STATES) {
  await page.goto('about:blank');
  await page.goto(`${BASE}/#/${id}`); await page.waitForTimeout(1800);
  try { await open(); } catch (e) { console.log(`${name.padEnd(12)} could not open: ${e.message.split('\n')[0]}`); continue; }
  await page.waitForTimeout(500);
  const r = await new AxeBuilder({ page }).analyze();
  const v = r.violations.filter(x => x.impact === 'serious' || x.impact === 'critical');
  bad += v.length;
  for (const x of v) (tally[x.id] ||= { impact: x.impact, help: x.help, routes: [], nodes: 0 }), tally[x.id].routes.push(name), tally[x.id].nodes += x.nodes.length;
  console.log(`${('+' + name).padEnd(12)} ${v.length ? v.map(x => `${x.id}(${x.nodes.length})`).join(' ') : 'clean'}`);
  if (process.env.AXE_NODES) for (const x of v) for (const n of x.nodes.slice(0, 6)) console.log(`    ${x.id}: ${n.html.slice(0, 160)} ${(n.any[0] && n.any[0].message) || ''}`);
}
console.log('\nBy rule:'); for (const [k, t] of Object.entries(tally)) console.log(`- ${k} [${t.impact}] ${t.nodes} nodes on ${t.routes.length} routes — ${t.help}`);
await browser.close(); process.exit(bad ? 1 : 0);

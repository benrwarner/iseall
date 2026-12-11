// Masks personal details in the live DOM before a screenshot is taken, so committed
// screenshots never carry e-mail addresses, tailnet names, public IPs or MAC addresses.
// Text nodes, input values, placeholders and title attributes are rewritten; canvases are left alone.
// Host and tailnet device names are looked up once per page through the API.
const cache = new WeakMap();
async function names(page, base) {
  if (cache.has(page)) return cache.get(page);
  const get = async u => { try { const r = await page.request.get(base + u, { headers: { 'X-Iseall': '1' } }); return r.ok() ? r.json() : {}; } catch { return {}; } };
  const [net, ts] = await Promise.all([get('/api/network'), get('/api/tailscale')]);
  const list = [];
  if (net.hostname) list.push([net.hostname, 'pi-server']);
  (ts.devices || []).forEach((d, i) => { if (d.name && d.name !== net.hostname) list.push([d.name, `device-${i + 1}`]); });
  cache.set(page, list);
  return list;
}

export async function redact(page, base) {
  const nm = base ? await names(page, base) : [];
  await page.evaluate(nm => {
    const rules = [
      [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, 'you@example.com'],
      [/\b([\w-]+\.)?tail[0-9a-f]+\.ts\.net\b/gi, (m, sub) => (sub || '') + 'tailnet.ts.net'],
      [/\b([0-9a-f]{2}:){5}[0-9a-f]{2}\b/gi, '00:00:5e:00:53:01'],
      // global IPv6 (2000::/3) and Tailscale ULA, keep loopback/link-local
      [/\b(?:2[0-9a-f]{3}|fd7a|fe80):[0-9a-f:]+(?:\/\d+)?/gi, '2001:db8::1'],
      [/\b100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/g, '100.64.0.1'],
    ];
    nm.sort((a, b) => b[0].length - a[0].length).forEach(([n, to]) => rules.push([new RegExp(`(^|[^\\w-])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'g'), `$1${to}`]));
    const fix = s => rules.reduce((t, [re, to]) => t.replace(re, to), s);
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) { const v = fix(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
    document.querySelectorAll('input, textarea').forEach(el => { if (el.value) el.value = fix(el.value); if (el.placeholder) el.placeholder = fix(el.placeholder); });
    document.querySelectorAll('[title], [data-tip]').forEach(el => { for (const a of ['title', 'data-tip']) if (el.hasAttribute(a)) el.setAttribute(a, fix(el.getAttribute(a))); });
  }, nm);
}

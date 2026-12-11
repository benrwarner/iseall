// Fixture API responses for pages whose backend isn't present on the dev machine
// (Docker, nginx). Shapes follow docker.go and nginx.go. Used by peek.mjs and shots.mjs when MOCK=1.
const now = Math.floor(Date.now() / 1000);
const ctr = (id, name, image, state, project, extra = {}) => ({
  id, name, image, state, status: state === 'running' ? 'Up 3 days' : 'Exited (0) 2 hours ago', created: now - 86400 * 3,
  ports: [], project, cpu: state === 'running' ? Math.random() * 8 : 0, mem: state === 'running' ? 180e6 : 0, memLimit: 0, policy: 'unless-stopped', ...extra,
});

export const MOCKS = {
  '/api/docker': {
    available: true, cli: true,
    containers: [
      ctr('a1', 'jellyfin', 'jellyfin/jellyfin:10.10', 'running', 'media', { ports: ['8096→8096/tcp'], health: 'healthy', mem: 610e6 }),
      ctr('a2', 'sonarr', 'linuxserver/sonarr:latest', 'running', 'media', { ports: ['8989→8989/tcp'] }),
      ctr('a3', 'radarr', 'linuxserver/radarr:latest', 'exited', 'media', { policy: 'no' }),
      ctr('b1', 'pihole', 'pihole/pihole:2025.11', 'running', 'dns', { ports: ['53→53/udp', '8080→80/tcp'], health: 'healthy' }),
      ctr('b2', 'unbound', 'mvance/unbound-rpi:1.22', 'running', 'dns'),
      ctr('c1', 'home-assistant', 'ghcr.io/home-assistant/home-assistant:stable', 'running', '', { mem: 420e6, memLimit: 1e9 }),
      ctr('c2', 'watchtower', 'containrrr/watchtower', 'restarting', '', { health: 'unhealthy' }),
    ],
  },
  '/api/nginx': {
    installed: true, version: '1.26.3', bin: '/usr/sbin/nginx', conf: '/etc/nginx/nginx.conf', confDir: '/etc/nginx', layout: 'debian',
    unit: true, workers: 4,
    service: { ActiveState: 'active', UnitFileState: 'enabled', ActiveEnterTimestamp: '' },
    test: { ok: false, out: 'nginx: [emerg] unknown directive "proxy_pas" in /etc/nginx/sites-enabled/photos:12\nnginx: configuration file /etc/nginx/nginx.conf test failed' },
    sites: [
      { id: 'sites-available/default', name: 'default', enabled: true, kind: 'site', size: 800, mtime: now, servers: [{ names: ['_'], listen: ['80', '[::]:80'], ssl: false, root: '/var/www/html' }] },
      { id: 'sites-available/photos', name: 'photos', enabled: true, kind: 'site', size: 900, mtime: now, servers: [{ names: ['photos.example.com'], listen: ['443 ssl'], ssl: true, proxies: ['http://127.0.0.1:2283'] }] },
      { id: 'sites-available/media', name: 'media', enabled: true, kind: 'site', size: 900, mtime: now, servers: [{ names: ['media.example.com', 'tv.example.com'], listen: ['443 ssl'], ssl: true, proxies: ['http://127.0.0.1:8096'] }] },
      { id: 'sites-available/old-blog', name: 'old-blog', enabled: false, kind: 'site', size: 500, mtime: now, servers: [{ names: ['blog.example.com'], listen: ['80'], ssl: false, return: 'https://example.com$request_uri' }] },
    ],
    logs: { access: '/var/log/nginx/access.log', error: '/var/log/nginx/error.log' },
    stats: { file: '/var/log/nginx/access.log', lines: 4820, from: now - 3600 * 5, to: now, bytes: 9.4e8, status: [0, 0, 4100, 380, 310, 30],
      paths: [{ k: '/api/socket', n: 1220 }, { k: '/', n: 640 }, { k: '/web/index.html', n: 310 }], ips: [{ k: '192.168.1.20', n: 2100 }, { k: '192.168.1.31', n: 940 }],
      perMin: Array.from({ length: 60 }, (_, i) => 40 + Math.round(30 * Math.sin(i / 6)) + (i % 7) * 3), lastErr: ['2026/12/11 09:12:01 [error] 812#812: *41 connect() failed (111: Connection refused) while connecting to upstream'] },
    certbot: true,
  },
};

// install route handlers on a Playwright page
export async function mock(page) {
  for (const [path, body] of Object.entries(MOCKS))
    await page.route(u => new URL(u).pathname === path, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }));
}

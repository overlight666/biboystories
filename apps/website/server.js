import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

/**
 * Biboy Stories website: landing page, privacy policy, and app-ads.txt.
 * Static files live in public/; {{PLACEHOLDERS}} in HTML are filled from env.
 */

const PORT = Number.parseInt(process.env.PORT ?? '3000', 10);
const PUBLIC_DIR = new URL('./public/', import.meta.url).pathname;

const VARIABLES = {
  CONTACT_EMAIL: process.env.CONTACT_EMAIL ?? 'herbert.a@proprly.tech',
  PRIVACY_UPDATED: process.env.PRIVACY_POLICY_UPDATED ?? 'December 24, 2026',
  PLAY_STORE_URL:
    process.env.PLAY_STORE_URL ?? 'https://play.google.com/store/apps/details?id=com.biboystories.app',
  DEVELOPER_NAME: process.env.DEVELOPER_NAME ?? 'Biboy Stories',
  YEAR: String(new Date().getFullYear()),
};

const ROUTES = {
  '/': 'index.html',
  '/privacy': 'privacy.html',
  '/privacy-policy': 'privacy.html',
  '/delete-account': 'delete-account.html',
};

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

const fill = (html) => html.replace(/\{\{(\w+)\}\}/g, (match, name) => VARIABLES[name] ?? match);

/** Lines from AdMob / AppLovin, separated by ";" or newlines in the APP_ADS_TXT env var. */
function appAdsTxt() {
  const lines = (process.env.APP_ADS_TXT ?? '')
    .split(/\\n|;|\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length > 0 ? `${lines.join('\n')}\n` : null;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const headOnly = req.method === 'HEAD';
  if (req.method !== 'GET' && !headOnly) {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(headOnly ? undefined : '{"ok":true}');
    return;
  }

  if (url.pathname === '/app-ads.txt') {
    const body = appAdsTxt();
    res.writeHead(body ? 200 : 404, { 'Content-Type': TYPES['.txt'] });
    res.end(headOnly ? undefined : (body ?? 'not configured\n'));
    return;
  }

  const file = ROUTES[url.pathname] ?? normalize(url.pathname).replace(/^(\.\.[/\\])+/, '').replace(/^[/\\]+/, '');
  const path = join(PUBLIC_DIR, file);
  if (!path.startsWith(PUBLIC_DIR)) {
    res.writeHead(400).end();
    return;
  }
  try {
    const type = TYPES[extname(path)] ?? 'application/octet-stream';
    const raw = await readFile(path);
    const body = type.startsWith('text/html') ? fill(raw.toString('utf8')) : raw;
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=3600' });
    res.end(headOnly ? undefined : body);
  } catch {
    const notFound = fill(await readFile(join(PUBLIC_DIR, 'index.html'), 'utf8'));
    res.writeHead(404, { 'Content-Type': TYPES['.html'] });
    res.end(headOnly ? undefined : notFound);
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`biboystories-website listening on ${PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => process.exit(0)));
}

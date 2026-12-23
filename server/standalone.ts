import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { api } from './api.ts';
import { ROOT } from './config.ts';

/** `npm run build && npm start`: the built site and the API on one local port. */
const DIST = join(ROOT, 'dist'), PORT = Number(process.env.PORT) || 3000;
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };

if (!existsSync(join(DIST, 'index.html'))) { console.error('No build found. Run "npm run build" first.'); process.exit(1); }
createServer((req, res) => {
  if (req.url?.startsWith('/api/')) { req.url = req.url.slice(4); return void api(req, res); }
  let file = DIST;
  try { file = normalize(join(DIST, decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname))); } catch { /* falls through to the page */ }
  if (!file.startsWith(DIST + sep) || !existsSync(file) || !statSync(file).isFile()) file = join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': file.includes(`${sep}assets${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache' });
  createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`Diorama is at http://localhost:${PORT}`));
for (const s of ['SIGINT', 'SIGTERM'] as const) process.once(s, () => process.exit(0));

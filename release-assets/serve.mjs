// Serves the app folder on this computer only. Usage: node serve.mjs [port]
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), 'app');
const port = Number(process.argv[2] ?? process.env.PORT ?? 4320);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.json': 'application/json' };

const server = createServer((req, res) => {
  const fail = (code, text) => { res.writeHead(code, { 'Content-Type': 'text/plain' }); res.end(text); };
  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405, 'Method not allowed');
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = normalize(join(root, path === '/' ? 'index.html' : path));
    if (!file.startsWith(root + sep) || !statSync(file).isFile()) return fail(404, 'Not found');
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' });
    if (req.method === 'HEAD') return res.end();
    createReadStream(file).pipe(res);
  } catch { fail(404, 'Not found'); }
});
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use. Try: node serve.mjs ${port + 1}` : e.message); process.exit(1); });
server.listen(port, '127.0.0.1', () => console.log(`CyberRange is running at http://127.0.0.1:${port}  (press Ctrl+C to stop)`));

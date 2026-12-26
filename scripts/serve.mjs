// Serves the built game on this computer only.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const root = new URL('../dist/', import.meta.url).pathname;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gltf': 'model/gltf+json', '.woff2': 'font/woff2' };
createServer(async (request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname));
  const file = join(root, path === '/' ? 'index.html' : path);
  const info = file.startsWith(root) && await stat(file).catch(() => null);
  if (!info || !info.isFile()) { response.writeHead(404).end(); return; }
  const tag = `"${info.size}-${info.mtimeMs}"`;
  if (request.headers['if-none-match'] === tag) { response.writeHead(304).end(); return; }
  response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': info.size, 'cache-control': 'no-cache', etag: tag });
  createReadStream(file).pipe(response);
}).listen(Number(process.env.PORT) || 4390, '127.0.0.1');

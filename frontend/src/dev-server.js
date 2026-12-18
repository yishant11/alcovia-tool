import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { context } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(here, '..');
const distRoot = path.join(frontendRoot, 'dist');
const port = Number(process.env.FRONTEND_PORT) || 5173;
const contentTypes = {
  '/': 'text/html; charset=utf-8',
  '/index.html': 'text/html; charset=utf-8',
  '/app.js': 'text/javascript; charset=utf-8',
  '/app.css': 'text/css; charset=utf-8',
};

const buildContext = await context({
  entryPoints: [path.join(here, 'main.jsx')],
  bundle: true,
  outdir: distRoot,
  entryNames: 'app',
  format: 'esm',
  target: ['es2020'],
  sourcemap: true,
  define: { __ALCOVIA_API_BASE_URL__: JSON.stringify('') },
  logLevel: 'info',
});
await buildContext.watch();

const server = http.createServer((request, response) => {
  const url = new URL(request.url, `http://${request.headers.host ?? 'localhost'}`);
  if (url.pathname === '/tools' || url.pathname.startsWith('/tools/') || url.pathname === '/reset' || url.pathname === '/health') {
    const proxy = http.request({
      hostname: '127.0.0.1',
      port: 3001,
      method: request.method,
      path: `${url.pathname}${url.search}`,
      headers: { ...request.headers, host: 'localhost:3001' },
    }, (upstream) => {
      response.writeHead(upstream.statusCode ?? 502, upstream.headers);
      upstream.pipe(response);
    });
    proxy.on('error', () => {
      if (!response.headersSent) response.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ ok: false, error: { code: 'unavailable', message: 'The tools API is not running on port 3001.' } }));
    });
    request.pipe(proxy);
    return;
  }

  const contentType = contentTypes[url.pathname];
  if (!contentType || !['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not found');
    return;
  }
  const filename = url.pathname === '/' || url.pathname === '/index.html'
    ? path.join(frontendRoot, 'index.html')
    : path.join(distRoot, path.basename(url.pathname));
  fs.readFile(filename, (error, content) => {
    if (error) {
      response.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Frontend bundle is not ready.');
      return;
    }
    response.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    response.end(request.method === 'HEAD' ? undefined : content);
  });
});

server.listen(port, () => console.log(`Alcovia React console listening on http://localhost:${port}`));

function shutdown() {
  server.close(async () => {
    await buildContext.dispose();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

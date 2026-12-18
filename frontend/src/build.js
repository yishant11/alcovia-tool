import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const isDevelopment = process.env.NODE_ENV === 'development';

await build({
  entryPoints: [path.join(here, 'main.jsx')],
  bundle: true,
  outdir: path.resolve(here, '../dist'),
  entryNames: 'app',
  format: 'esm',
  target: ['es2020'],
  minify: !isDevelopment,
  sourcemap: isDevelopment,
  logLevel: 'info',
});

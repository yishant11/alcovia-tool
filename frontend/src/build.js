import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const isDevelopment = process.env.NODE_ENV === 'development';
const outputDirectory = path.resolve(here, '../dist');
const apiBaseUrl = (process.env.ALCOVIA_API_URL ?? '').trim().replace(/\/+$/, '');

if (process.env.VERCEL && !apiBaseUrl) {
  throw new Error('Set ALCOVIA_API_URL in Vercel before deploying the frontend.');
}

if (apiBaseUrl) {
  const apiUrl = new URL(apiBaseUrl);
  if (!['http:', 'https:'].includes(apiUrl.protocol)) {
    throw new Error('ALCOVIA_API_URL must use http or https.');
  }
  if (process.env.VERCEL && apiUrl.protocol !== 'https:') {
    throw new Error('ALCOVIA_API_URL must use https on Vercel.');
  }
}

await build({
  entryPoints: [path.join(here, 'main.jsx')],
  bundle: true,
  outdir: outputDirectory,
  entryNames: 'app',
  format: 'esm',
  target: ['es2020'],
  minify: !isDevelopment,
  sourcemap: isDevelopment,
  define: { __ALCOVIA_API_BASE_URL__: JSON.stringify(apiBaseUrl) },
  logLevel: 'info',
});

await mkdir(outputDirectory, { recursive: true });
await copyFile(path.resolve(here, '../index.html'), path.join(outputDirectory, 'index.html'));

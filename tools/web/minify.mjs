// Mirrors web/ into build/web/ with every .js and .css file minified by esbuild.
// Release builds embed build/web instead of web/ (see embed_min.go, built with -tags minified).
// Files under vendor/ are already minified upstream and are copied unchanged, as is everything else.
import { transform } from 'esbuild';
import { readdir, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { join, dirname, extname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = join(root, 'web'), out = join(root, 'build', 'web');

async function* walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p); else yield p;
  }
}

await rm(out, { recursive: true, force: true });
let before = 0, after = 0;
for await (const p of walk(src)) {
  const rel = relative(src, p), dest = join(out, rel), ext = extname(p);
  const raw = await readFile(p);
  let data = raw;
  if ((ext === '.js' || ext === '.css') && !rel.startsWith('vendor')) {
    // the app script is one IIFE, so minifying it as a plain script renames only its internals
    const r = await transform(raw.toString(), { loader: ext.slice(1), minify: true, legalComments: 'none', charset: 'utf8' });
    data = Buffer.from(r.code);
    const gzA = gzipSync(raw, { level: 9 }).length, gzB = gzipSync(data, { level: 9 }).length;
    before += gzA; after += gzB;
    console.log(`${rel.padEnd(14)} ${(raw.length / 1024).toFixed(1).padStart(6)} KB → ${(data.length / 1024).toFixed(1).padStart(6)} KB   gzip ${(gzA / 1024).toFixed(1)} → ${(gzB / 1024).toFixed(1)} KB`);
  }
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(dest, data);
}
console.log(`total gzip ${(before / 1024).toFixed(1)} → ${(after / 1024).toFixed(1)} KB → ${relative(root, out)}/`);

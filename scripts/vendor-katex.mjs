#!/usr/bin/env node
/**
 * Optional helper script to vendor KaTeX (katex.min.js + katex.min.css + .woff2 fonts only)
 * into vendor/katex/ so exported offline slides and Studio have 100% offline KaTeX rendering (~350KB).
 * Automatically runs inside .github/workflows/release.yml when cutting GitHub Releases.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../vendor/katex');
const FONTS_DIR = path.join(OUT_DIR, 'fonts');
const KATEX_VER = '0.16.11';
const BASE = `https://cdn.jsdelivr.net/npm/katex@${KATEX_VER}/dist/`;

async function fetchBuf(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`下载失败 ${url} (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  fs.mkdirSync(FONTS_DIR, { recursive: true });
  console.log(`Downloading KaTeX ${KATEX_VER} into ${OUT_DIR}...`);

  const js = await fetchBuf(BASE + 'katex.min.js');
  const cssBuf = await fetchBuf(BASE + 'katex.min.css');
  fs.writeFileSync(path.join(OUT_DIR, 'katex.min.js'), js);
  fs.writeFileSync(path.join(OUT_DIR, 'katex.min.css'), cssBuf);

  const cssText = cssBuf.toString('utf8');
  const woff2Set = new Set();
  const re = /url\((['"]?)(fonts\/[^'")\s]+\.woff2)\1\)/g;
  let m;
  while ((m = re.exec(cssText))) woff2Set.add(m[2]);

  console.log(`Downloading ${woff2Set.size} .woff2 font files...`);
  for (const rel of woff2Set) {
    const buf = await fetchBuf(BASE + rel);
    fs.writeFileSync(path.join(OUT_DIR, rel), buf);
  }
  console.log('✅ Done! Offline KaTeX ready in vendor/katex/');
}

main().catch((e) => {
  console.error('❌', e.message);
  process.exit(1);
});

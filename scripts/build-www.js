#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════
// scripts/build-www.js — Build pipeline
//
// Steps:
//   1. Clean www/
//   2. Copy src/ → www/  (HTML, CSS, JS, manifest, sw, icons)
//   3. Copy root conversations.js (legacy data source) into www/
//   4. Generate audio assets if running with --audio (Phase 3 ready)
//
// Why this script is intentionally tiny:
//   No bundler, no transpiler. The browser handles ES modules natively.
//   Modern loaders + HTTP/2 make bundling a net loss for an app this size.
// ═══════════════════════════════════════════════════════════════

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const src = path.join(root, 'src');
const out = path.join(root, 'www');

function copyFile(srcPath, dstPath) {
  fs.mkdirSync(path.dirname(dstPath), { recursive: true });
  fs.copyFileSync(srcPath, dstPath);
}

function copyDir(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const sp = path.join(srcDir, ent.name);
    const dp = path.join(dstDir, ent.name);
    if (ent.isDirectory()) copyDir(sp, dp);
    else copyFile(sp, dp);
  }
}

function clean() {
  if (fs.existsSync(out)) {
    fs.rmSync(out, { recursive: true, force: true });
  }
  fs.mkdirSync(out, { recursive: true });
}

function build() {
  clean();
  console.log('[build] copying src/ → www/');
  copyDir(src, out);

  // Legacy data source (still imported by data/topics.js during v1).
  // In Phase 3 this will be replaced by split modules.
  console.log('[build] copying legacy conversations.js');
  copyFile(path.join(root, 'conversations.js'), path.join(out, 'conversations.js'));

  // Public assets
  console.log('[build] copying icons');
  for (const icon of ['icon.svg', 'icon-192.png', 'icon-512.png']) {
    const srcPath = path.join(root, icon);
    if (fs.existsSync(srcPath)) {
      copyFile(srcPath, path.join(out, icon));
    }
  }

  const stats = countFiles(out);
  console.log(`[build] done. ${stats.files} files copied to www/`);
}

function countFiles(dir) {
  let files = 0;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.isDirectory()) files += countFiles(path.join(dir, ent.name)).files;
    else files++;
  }
  return { files };
}

try {
  build();
} catch (e) {
  console.error('[build] failed:', e.message);
  process.exit(1);
}

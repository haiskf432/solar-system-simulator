/**
 * 将静态前端资源完整复制到 dist/（不引入复杂打包器）
 * 复制范围：index.html、css/、js/、libs/、assets/
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const ENTRIES = ['index.html', 'css', 'js', 'libs', 'assets'];

function ensureCleanDir(dirPath) {
  if (fs.existsSync(dirPath)) {
    fs.rmSync(dirPath, { recursive: true, force: true });
  }
  fs.mkdirSync(dirPath, { recursive: true });
}

function copyEntry(name) {
  const src = path.join(ROOT, name);
  const dest = path.join(DIST, name);
  if (!fs.existsSync(src)) {
    throw new Error(`[prepare:web] Missing required path: ${name}`);
  }
  fs.cpSync(src, dest, { recursive: true, force: true });
}

function main() {
  ensureCleanDir(DIST);
  for (const entry of ENTRIES) {
    copyEntry(entry);
    console.log(`[prepare:web] Copied ${entry} -> dist/${entry}`);
  }
  console.log('[prepare:web] Done.');
}

main();

/**
 * 使用 Node 内置 zlib 生成合规的 RGBA PNG 与多分辨率 Windows ICO 图标
 * 风格与 index.html 内置 SVG favicon 一致：深空底色 #050810 + 金色日轮 #f5c56b + 倾角光环 #d8b474
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT_DIR = path.resolve(__dirname, '..', 'src-tauri', 'icons');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const crcInput = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRgba(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function blendPixel(dst, idx, r, g, b, a) {
  const srcA = Math.max(0, Math.min(1, a));
  const dstA = dst[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) {
    dst[idx] = dst[idx + 1] = dst[idx + 2] = dst[idx + 3] = 0;
    return;
  }
  dst[idx] = Math.round((r * srcA + dst[idx] * dstA * (1 - srcA)) / outA);
  dst[idx + 1] = Math.round((g * srcA + dst[idx + 1] * dstA * (1 - srcA)) / outA);
  dst[idx + 2] = Math.round((b * srcA + dst[idx + 2] * dstA * (1 - srcA)) / outA);
  dst[idx + 3] = Math.round(outA * 255);
}

function roundedRectSdf(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - (hw - r);
  const dy = Math.abs(py - cy) - (hh - r);
  const outside = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return outside + inside - r;
}

function renderIconRgba(size) {
  const buf = Buffer.alloc(size * size * 4);
  const s = size / 64;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const angle = (-22 * Math.PI) / 180;
  const cosA = Math.cos(-angle);
  const sinA = Math.sin(-angle);
  const rx = 24 * s;
  const ry = 8 * s;
  const ringHalfW = 1.65 * s;
  const sunR = 12 * s;
  const aa = Math.max(0.85, s * 0.75);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const idx = (y * size + x) * 4;

      // 1. 圆角深空底板 #050810
      const sdBg = roundedRectSdf(px, py, cx, cy, size * 0.5, size * 0.5, 14 * s);
      const bgAlpha = Math.max(0, Math.min(1, 0.5 - sdBg / aa));
      if (bgAlpha <= 0) continue;

      // 轻微径向光晕
      const dist = Math.hypot(px - cx, py - cy);
      const glow = Math.exp(-Math.pow(dist / (22 * s), 2)) * 0.34;
      const bgR = 5 + glow * 195;
      const bgG = 8 + glow * 145;
      const bgB = 16 + glow * 75;
      blendPixel(buf, idx, bgR, bgG, bgB, bgAlpha);

      // 椭圆环坐标
      const dx = px - cx;
      const dy = py - cy;
      const ex = dx * cosA - dy * sinA;
      const ey = dx * sinA + dy * cosA;
      // 近似椭圆环带距离
      const norm = Math.hypot(ex / rx, ey / ry);
      const gradLen = Math.hypot(ex / (rx * rx), ey / (ry * ry)) || 1e-6;
      const ellipseDist = Math.abs(norm - 1) / gradLen;

      // 2. 后半环（位于日轮后方）
      if (ey < 0) {
        const ringAlpha = Math.max(0, Math.min(1, (ringHalfW + aa * 0.5 - ellipseDist) / aa)) * 0.88;
        if (ringAlpha > 0) blendPixel(buf, idx, 216, 180, 116, ringAlpha);
      }

      // 3. 金色日轮 #f5c56b
      const sunAlpha = Math.max(0, Math.min(1, (sunR + aa * 0.5 - dist) / aa));
      if (sunAlpha > 0) {
        const t = Math.min(1, dist / sunR);
        const sr = 255 * (1 - t * 0.08);
        const sg = 224 - t * 44;
        const sb = 148 - t * 62;
        blendPixel(buf, idx, sr, sg, sb, sunAlpha);
      }

      // 4. 前半环（掠过日轮前方）
      if (ey >= 0) {
        const ringAlpha = Math.max(0, Math.min(1, (ringHalfW + aa * 0.5 - ellipseDist) / aa)) * 0.94;
        if (ringAlpha > 0) blendPixel(buf, idx, 232, 198, 134, ringAlpha);
      }
    }
  }
  return buf;
}

function encodeIcoFromPngs(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(entries.length, 4);

  const dir = Buffer.alloc(16 * entries.length);
  let offset = 6 + 16 * entries.length;
  const blobs = [];

  for (let i = 0; i < entries.length; i++) {
    const { size, png } = entries[i];
    const base = i * 16;
    dir[base] = size >= 256 ? 0 : size; // width (0 means 256)
    dir[base + 1] = size >= 256 ? 0 : size; // height
    dir[base + 2] = 0; // palette colors
    dir[base + 3] = 0; // reserved
    dir.writeUInt16LE(1, base + 4); // planes
    dir.writeUInt16LE(32, base + 6); // bpp
    dir.writeUInt32LE(png.length, base + 8);
    dir.writeUInt32LE(offset, base + 12);
    offset += png.length;
    blobs.push(png);
  }
  return Buffer.concat([header, dir, ...blobs]);
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const pngFiles = [
    { name: '32x32.png', size: 32 },
    { name: '128x128.png', size: 128 },
    { name: '128x128@2x.png', size: 256 },
    { name: 'icon.png', size: 512 }
  ];

  const pngCache = new Map();
  for (const { name, size } of pngFiles) {
    const png = encodePngRgba(size, size, renderIconRgba(size));
    pngCache.set(size, png);
    fs.writeFileSync(path.join(OUT_DIR, name), png);
    console.log(`[icons] Wrote src-tauri/icons/${name} (${png.length} bytes, ${size}x${size} RGBA)`);
  }

  const icoSizes = [16, 32, 48, 256];
  const icoEntries = icoSizes.map((size) => {
    const png = pngCache.has(size) ? pngCache.get(size) : encodePngRgba(size, size, renderIconRgba(size));
    return { size, png };
  });
  const ico = encodeIcoFromPngs(icoEntries);
  fs.writeFileSync(path.join(OUT_DIR, 'icon.ico'), ico);
  console.log(`[icons] Wrote src-tauri/icons/icon.ico (${ico.length} bytes, ${icoSizes.join('/')} RGBA)`);
}

main();

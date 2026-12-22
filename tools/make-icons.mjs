// Builds the app's icons from the game's own sprites and palette.
//
//   node tools/make-icons.mjs
//
// Writes icons/ (home screen, iOS, browser tab) and store/icon-512.png (the
// Play listing). Each icon is drawn on a small grid and enlarged by whole
// numbers only, so every pixel stays square and crisp. Changing an icon needs
// a VERSION bump in sw.js: installed copies serve icons cache-first.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { rect, drawSpriteScaled } from "../src/render.js";
import { carSprite } from "../src/garage.js";
import { NITRO_FRAMES } from "../src/entities/player.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// An n x n canvas stand-in: just enough 2D context for the fill-only helpers.
function makeGrid(n) {
  const px = new Array(n * n).fill("#000000");
  let fill = "#000000";
  const ctx = {
    get fillStyle() { return fill; },
    set fillStyle(v) { fill = v; },
    fillRect(x, y, w, h) {
      for (let j = Math.max(0, y); j < Math.min(n, y + h); j++) {
        for (let i = Math.max(0, x); i < Math.min(n, x + w); i++) px[j * n + i] = fill;
      }
    },
  };
  return { n, px, ctx };
}

// The title's neon road from above: grid verges, dark asphalt, a cyan and a
// magenta edge (columns L and R) with their light dithered along both sides.
function road({ ctx, n }, L, R) {
  rect(ctx, 0, 0, n, n, 34);
  for (let p = 3; p < n; p += 8) {
    rect(ctx, p, 0, 1, n, 36);
    rect(ctx, 0, p, n, 1, 36);
  }
  rect(ctx, L + 1, 0, R - L - 1, n, 39);
  for (let y = 0; y < n; y++) {
    const out = y % 2 ? 1 : 2;
    rect(ctx, L - out, y, 1, 1, 41);
    rect(ctx, R + out, y, 1, 1, 31);
    if (y % 2) {
      rect(ctx, L + 1, y, 1, 1, 41);
      rect(ctx, R - 1, y, 1, 1, 31);
    }
  }
  rect(ctx, L, 0, 1, n, 33);
  rect(ctx, R, 0, 1, n, 32);
}

// The default red car at whole-number scale `s`, on full nitrous: two flames
// `gap` px apart and centred under it, and (if `rim`) a 1-px cyan outline.
function hero({ ctx }, x, y, s, { gap = 2, rim = true } = {}) {
  const car = carSprite("rosso");
  const cw = car[0].length * s, fw = NITRO_FRAMES[0][0].length * s;
  const fx = x + (cw - 2 * fw - gap) / 2, fy = y + car.length * s;
  drawSpriteScaled(ctx, NITRO_FRAMES[0], fx, fy, s);
  drawSpriteScaled(ctx, NITRO_FRAMES[2], fx + fw + gap, fy, s);
  if (rim) {
    car.forEach((row, r) => row.forEach((idx, c) => {
      if (idx < 0) return;
      rect(ctx, x + c * s - 1, y + r * s, s + 2, s, 33);
      rect(ctx, x + c * s, y + r * s - 1, s, s + 2, 33);
    }));
  }
  drawSpriteScaled(ctx, car, x, y, s);
}

// Home screen (manifest "any"), iOS and the Play listing: the car fills it.
function appIcon() {
  const g = makeGrid(64);
  road(g, 12, 51);
  for (const x of [25, 38]) rect(g.ctx, x, 0, 1, 4, 36);
  hero(g, 17, 4, 3);
  return g;
}

// Android launchers crop a "maskable" icon to a circle or squircle and only
// promise its middle, so the whole car sits inside that; the flames may run off.
function maskableIcon() {
  const g = makeGrid(64);
  road(g, 18, 45);
  for (const x of [27, 36]) for (const y of [0, 8]) rect(g.ctx, x, y, 1, 4, 36);
  hero(g, 22, 12, 2);
  return g;
}

// Browser tab: a 16 x 16 grid, so it is pixel-perfect at 16, 32 and 48.
function tabIcon() {
  const g = makeGrid(16);
  road(g, 1, 14);
  hero(g, 3, 0, 1, { gap: 0, rim: false });
  return g;
}

// ── Writers ──────────────────────────────────────────────────────────────────
function png({ n, px }, k) {
  const size = n * k, stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);            // each row: filter 0, then RGBA
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = px[((y / k) | 0) * n + ((x / k) | 0)], o = y * stride + 1 + x * 4;
      raw[o] = parseInt(c.slice(1, 3), 16);
      raw[o + 1] = parseInt(c.slice(3, 5), 16);
      raw[o + 2] = parseInt(c.slice(5, 7), 16);
      raw[o + 3] = 255;
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const len = Buffer.alloc(4), crc = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;                                         // 8 bits a channel
  ihdr[9] = 6;                                         // RGBA: Play asks for 32-bit
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
  ]);
}

function svg({ n, px }) {
  const runs = new Map();
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n;) {
      const c = px[y * n + x];
      let e = x;
      while (e < n && px[y * n + e] === c) e++;
      if (!runs.has(c)) runs.set(c, []);
      runs.get(c).push(`M${x} ${y}h${e - x}v1h-${e - x}z`);
      x = e;
    }
  }
  const paths = [...runs].map(([c, d]) => `  <path fill="${c}" d="${d.join("")}"/>`).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges">\n${paths}\n</svg>\n`;
}

const app = appIcon(), maskable = maskableIcon();
for (const [file, data] of [
  ["icons/icon-192.png", png(app, 3)],
  ["icons/icon-512.png", png(app, 8)],
  ["icons/apple-touch-icon.png", png(app, 3)],
  ["icons/icon-maskable-512.png", png(maskable, 8)],
  ["icons/icon.svg", svg(tabIcon())],
  ["store/icon-512.png", png(app, 8)],
]) {
  fs.writeFileSync(path.join(ROOT, file), data);
  console.log(file.padEnd(30) + data.length + " bytes");
}

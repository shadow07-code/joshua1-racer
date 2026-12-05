// HUD — the race strip (place, gap, % complete, the field's progress bar), the
// bottom panel (speed, race clock, lives, nitro), the title screen and results.
import { dayLabel } from "./dailyrace.js";
import { W, H, PHYS, RACE, PLAYER_Y } from "./config.js";
import {
  rect, text, textRight, textCentered, drawSprite, drawSpriteScaled,
  disc, ditherRect, groundShadow, textOutlined, textOutlinedCentered,
} from "./render.js";
import {
  SPR_DRIVER_STAND, SPR_DRIVER_THUMB,
  ICN_SPEED, ICN_FLAG, ICN_TROPHY,
} from "./sprites.js";
import { selectedSprite } from "./garage.js";

// Small heart icon for the LIVES counter.
const ICN_HEART = [
  [-1, 6, 6, -1, 6, 6, -1],
  [ 6, 8, 8,  6, 8, 8,  6],
  [ 6, 8, 8,  8, 8, 8,  6],
  [-1, 6, 8,  8, 8, 6, -1],
  [-1,-1, 6,  8, 6,-1, -1],
  [-1,-1,-1,  6,-1,-1, -1],
];

function pad(num, len) {
  let s = String(Math.floor(num));
  while (s.length < len) s = "0" + s;
  return s;
}

// ─── Title screen — layered synthwave sunset + receding road hero shot ─────────
// ── Title layout ──────────────────────────────────────────────────────────────
// EVERY vertical position on the home screen comes from this block, and ui.js
// centres the HTML control console inside TITLE_BAND. Canvas art and DOM
// controls are therefore laid out from the SAME numbers and cannot drift apart
// at any screen height — which is exactly how the old screen broke (the install
// pill was hard-coded to canvas y67 and landed on top of the daily strip).
const T_LOGO_Y  = 9;                 // "JOSHUA 1" at scale 3
const T_SUB_Y   = 28;                // "RACING" at scale 2
const T_CHIP_Y  = 44;                // best-score chip (2 rows)
const T_CHIP_H  = 21;
const T_DAILY_Y = T_CHIP_Y + T_CHIP_H + 4;   // 69 — daily strip, welded under the chip
const T_DAILY_H = 20;
const T_BAND_TOP = T_DAILY_Y + T_DAILY_H + 4;   // 93 — top of the control console
const TITLE_HORIZON = Math.max(H - 100, T_BAND_TOP + 60);
const T_BAND_BOT = TITLE_HORIZON - 4;
// Shared with ui.js — the band the HTML control console is centred into.
export const TITLE_BAND = { top: T_BAND_TOP, bottom: T_BAND_BOT };
const T_HERO_Y  = TITLE_HORIZON + 6;
const T_START_Y = H - 44;            // TAP TO START banner (16 tall)
const T_HINT1_Y = H - 22;
const T_HINT2_Y = H - 13;

// Sunset gradient bands as FRACTIONS of the sky's height, so the gradient spans
// the whole sky at ANY canvas height. They used to be absolute pixel offsets
// authored for a 140px sky; on a tall phone that left the final band as a flat
// 144px slab of pale yellow instead of a sunset. [fraction, paletteIdx]
const SKY_BANDS = [
  [0.00, 23], [0.09, 16], [0.19, 12], [0.30, 15],
  [0.40, 6],  [0.50, 9],  [0.61, 5],  [0.70, 21],
];

// Deterministic star field (upper sky only).
const TITLE_STARS = (() => {
  let s = 0x1a2b3c;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const out = [];
  // Spread over the upper 45% of the sky (was a fixed 0-60px band, which bunched
  // them all behind the logo once the sky got taller).
  for (let i = 0; i < 34; i++) {
    out.push({ x: (rnd() * W) | 0, y: Math.round(rnd() * 0.45 * TITLE_HORIZON), ph: (rnd() * 1000) | 0 });
  }
  return out;
})();

// Deterministic skyline of buildings sitting on the horizon.
const TITLE_BUILDINGS = (() => {
  let s = 0x77aa33;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const out = [];
  let x = -3;
  while (x < W + 3) {
    const w = 9 + ((rnd() * 13) | 0);
    const h = 12 + ((rnd() * 24) | 0);
    out.push({ x, w, h, dark: rnd() < 0.5 });
    x += w + 1 + ((rnd() * 2) | 0);
  }
  return out;
})();

// A 25% black speckle — a QUARTER of the pixels in 2x2 blocks, offset row to row
// so it reads as an even tint rather than stripes. (ditherRect() is fixed at 50%
// coverage, which greys the sunset out.) Purely static screen-space fill.
function tintBand(ctx, y0, h) {
  for (let yy = 0; yy < h; yy += 2) {
    const row = (yy / 2) | 0;
    for (let xx = (row & 1) * 4; xx < W; xx += 8) {
      rect(ctx, xx, y0 + yy, 2, Math.min(2, h - yy), 0);
    }
  }
}

function drawTitleSky(ctx) {
  for (let b = 0; b < SKY_BANDS.length; b++) {
    const y0 = Math.round(SKY_BANDS[b][0] * TITLE_HORIZON);
    const y1 = b + 1 < SKY_BANDS.length
      ? Math.round(SKY_BANDS[b + 1][0] * TITLE_HORIZON)
      : TITLE_HORIZON;
    rect(ctx, 0, y0, W, y1 - y0, SKY_BANDS[b][1]);
  }
}

function drawStars(ctx, t) {
  for (const st of TITLE_STARS) {
    const tw = (Math.floor(t / 380) + st.ph) % 5;
    if (tw === 0) continue;                 // blink off occasionally
    rect(ctx, st.x, st.y, 1, 1, tw === 1 ? 13 : 1);
  }
}

function drawSun(ctx, t) {
  // The sun straddles the horizon (setting behind the city) rather than sitting
  // mid-sky: that keeps the whole middle of the screen clear for the control
  // console, and it is where a synthwave sun belongs anyway. The road is drawn
  // afterwards, so its lower half is naturally cut off by the horizon line.
  const cx = 80, cy = TITLE_HORIZON - 6;
  disc(ctx, cx, cy, 20, 9);    // orange glow ring
  disc(ctx, cx, cy, 17, 21);   // light-yellow body
  disc(ctx, cx, cy, 14, 5);    // yellow core
  // Horizontal slats over the lower half, colour matched to the bands behind.
  rect(ctx, cx - 19, cy + 4,  38, 2, 9);
  rect(ctx, cx - 19, cy + 8,  38, 2, 9);
  rect(ctx, cx - 19, cy + 12, 38, 3, 9);
}

function drawSkyline(ctx, t) {
  for (const b of TITLE_BUILDINGS) {
    const top = TITLE_HORIZON - b.h;
    rect(ctx, b.x, top, b.w, b.h, b.dark ? 0 : 23);
    // Lit windows.
    for (let wy = top + 2; wy < TITLE_HORIZON - 1; wy += 4) {
      for (let wx = b.x + 1; wx < b.x + b.w - 1; wx += 3) {
        let lit = (((wx * 31 + wy * 17) >> 1) & 7) < 3;
        if (((wx + wy + ((t / 600) | 0)) % 17) === 0) lit = !lit;  // a few twinkle
        if (lit) rect(ctx, wx, wy, 1, 2, 5);
      }
    }
  }
}

function drawTitleRoad(ctx, t) {
  const cx = 80;
  const top = TITLE_HORIZON, bottom = H;
  const span = bottom - top;
  // Grass + asphalt, scanline by scanline so the road tapers in perspective.
  for (let y = top; y < bottom; y++) {
    const fr = (y - top) / span;
    const halfw = 8 + fr * 72;
    // Scrolling grass bands either side.
    const band = (Math.floor((fr * 26) + t / 90) % 2) === 0;
    rect(ctx, 0, y, W, 1, band ? 10 : 20);
    // Asphalt.
    rect(ctx, (cx - halfw) | 0, y, (halfw * 2) | 0, 1, 3);
    // Rumble strips (alternating red/white) hugging the road edge.
    const rOn = (Math.floor((fr * 26) + t / 90) % 2) === 0;
    const rw = Math.max(1, (2 + fr * 3) | 0);
    rect(ctx, (cx - halfw - rw) | 0, y, rw, 1, rOn ? 6 : 1);
    rect(ctx, (cx + halfw) | 0, y, rw, 1, rOn ? 6 : 1);
  }
  // Centre dashes — perspective-spaced and scrolling toward the viewer.
  const dashPhase = (t / 240) % 1;
  for (let i = 0; i < 10; i++) {
    let f = ((i / 10) + dashPhase) % 1;
    const yy = top + f * f * span;
    const fr = (yy - top) / span;
    const dw = Math.max(2, (7 * fr) | 0);
    const dl = Math.max(2, (12 * fr) | 0);
    rect(ctx, (cx - dw / 2) | 0, yy | 0, dw, dl, 1);
  }
}

function drawHeroCar(ctx, t, topY) {
  const scale = 2;
  const cx = 80;
  const x = (cx - 10) | 0;                 // sprite is 10w → centre at 80, PARKED (no wobble)
  const baseY = topY + 15 * scale;         // sprite is 15h
  groundShadow(ctx, cx, baseY, 11);
  drawSpriteScaled(ctx, selectedSprite(), x, topY, scale);   // your equipped livery
  // Gentle idle exhaust shimmer at the rear (it's parked but running).
  if ((Math.floor(t / 160) % 2) === 0) {
    disc(ctx, 76, baseY + 2, 2, 9);
    disc(ctx, 84, baseY + 2, 1, 5);
  } else {
    disc(ctx, 76, baseY + 2, 1, 5);
    disc(ctx, 84, baseY + 2, 2, 9);
  }
  return baseY;
}

// The driver steps out of the parked J-car and gives a thumbs-up, on a ~6s loop:
//   in-car → climbs out to the left → stands → thumbs-up (with a blinking spark)
//   → climbs back in. Title-screen flourish only (no gameplay motion), so it's
//   free of the high-speed dizziness rule.
function drawTitleDriver(ctx, t, carCx, carBaseY) {
  const L = 6000, p = t % L;
  const scale = 2;
  const standDrawX = carCx - 26;           // standing spot, left of the car
  const tuckDrawX = carCx - 12;            // start/end: tucked at the car's flank
  const feet = carBaseY + 2;               // driver feet just behind the car's base
  const ease = (f) => f * f * (3 - 2 * f); // smoothstep

  let spr, drawX, rise;                     // rise = how "stood up" (0 crouch → 1 full)
  if (p < 700) return;                                          // still in the cockpit
  else if (p < 1700) { const f = ease((p - 700) / 1000); spr = SPR_DRIVER_STAND; drawX = tuckDrawX + (standDrawX - tuckDrawX) * f; rise = f; }
  else if (p < 2500) { spr = SPR_DRIVER_STAND; drawX = standDrawX; rise = 1; }
  else if (p < 5000) { spr = SPR_DRIVER_THUMB; drawX = standDrawX; rise = 1; }
  else { const f = ease((p - 5000) / 1000); spr = SPR_DRIVER_STAND; drawX = standDrawX + (tuckDrawX - standDrawX) * f; rise = 1 - f * 0.5; }

  const h = spr.length * scale;
  const topY = (feet - h * rise) | 0;       // crouch = lower; standing = full height
  const dx = drawX | 0;
  groundShadow(ctx, dx + 6, feet, 7);
  drawSpriteScaled(ctx, spr, dx, topY, scale);
  // Blink a little spark by the raised fist during the thumbs-up.
  if (spr === SPR_DRIVER_THUMB && (Math.floor(t / 180) % 2 === 0)) {
    const fx = dx + 5 * scale, fy = topY - 2;
    rect(ctx, fx, fy, 1, 3, 1); rect(ctx, fx - 1, fy + 1, 3, 1, 1);
  }
}

// info: { name, career: getCareer(), race: the selected career race,
//         races: total races in the career }
// A small pixel flame (5 x 7): the daily streak's mark by your name.
function drawFlame(ctx, x, y) {
  rect(ctx, x + 2, y, 1, 1, 9);
  rect(ctx, x + 1, y + 1, 2, 1, 9);
  rect(ctx, x + 1, y + 2, 3, 1, 9);
  rect(ctx, x, y + 3, 5, 3, 9);
  rect(ctx, x + 1, y + 4, 3, 2, 5);
  rect(ctx, x + 1, y + 6, 3, 1, 6);
}

export function drawTitleScreen(ctx, info) {
  const { name, career, race, races, daily } = info || {};
  const t = performance.now();

  // ── Scene ──
  drawTitleSky(ctx);
  drawStars(ctx, t);
  drawSun(ctx, t);
  drawSkyline(ctx, t);
  drawTitleRoad(ctx, t);
  const carBaseY = drawHeroCar(ctx, t, T_HERO_Y);
  drawTitleDriver(ctx, t, 80, carBaseY);

  // ── Control console backdrop ──
  // A light tint over the band ui.js drops the HTML controls into, so the
  // console reads as a deliberate panel and the buttons always have contrast,
  // while the sunset still shows through it.
  tintBand(ctx, T_BAND_TOP, T_BAND_BOT - T_BAND_TOP);
  rect(ctx, 0, T_BAND_TOP, W, 1, 4);
  rect(ctx, 0, T_BAND_BOT - 1, W, 1, 4);

  // ── Logo ──
  textOutlinedCentered(ctx, "JOSHUA 1", T_LOGO_Y, 5, 0, 3, 7);   // yellow on black, dk-red shadow
  textOutlinedCentered(ctx, "RACING",   T_SUB_Y,  6, 0, 2, 7);   // red on black
  // Gloss sweep — every ~3.5s a narrow angled band of white slides across the
  // logo (the classic "premium metal" shine). Clipped redraw, so it costs
  // nothing while idle and never touches the rest of the frame.
  const sweep = (t % 3500) / 3500;
  if (sweep < 0.24) {
    const sx = -24 + (sweep / 0.24) * (W + 48);
    ctx.save();
    ctx.beginPath();
    ctx.transform(1, 0, -0.35, 1, 0, 0);          // slight italic slant
    ctx.rect(sx, T_LOGO_Y - 4, 9, 44);
    ctx.clip();
    textOutlinedCentered(ctx, "JOSHUA 1", T_LOGO_Y, 1, 0, 3);   // white where the band passes
    textOutlinedCentered(ctx, "RACING",   T_SUB_Y,  1, 0, 2);
    ctx.restore();
  }

  // ── Career chip — who you are, how far up the ladder, and the race on offer ──
  const chipW = 132, chipX = ((W - chipW) / 2) | 0, rowH = 10;
  rect(ctx, chipX, T_CHIP_Y, chipW, T_CHIP_H, 0);            // dark plate
  rect(ctx, chipX, T_CHIP_Y, chipW, 1, 5);                   // gold top edge
  rect(ctx, chipX, T_CHIP_Y + rowH, chipW, 1, 4);            // mid divider
  rect(ctx, chipX, T_CHIP_Y + T_CHIP_H - 1, chipW, 1, 9);    // orange base
  // Row 1 — YOUR handle + career progress.
  drawSprite(ctx, ICN_TROPHY, chipX + 3, T_CHIP_Y + 2);
  const handle = (name || "PLAYER1").slice(0, 10);
  text(ctx, handle, chipX + 13, T_CHIP_Y + 3, 5, 1);
  // Your daily streak, if one is running: a flame and the count.
  if (daily && daily.streak > 0) {
    const fx = chipX + 13 + handle.length * 4 + 3;
    drawFlame(ctx, fx, T_CHIP_Y + 2);
    text(ctx, String(Math.min(999, daily.streak)), fx + 7, T_CHIP_Y + 3, 9, 1);
  }
  const total = races || 8, open = career ? career.unlocked : 1;
  textRight(ctx, "CAREER " + open + "/" + total, chipX + chipW - 4, T_CHIP_Y + 3, 1, 1);
  // Row 2 — your best finish in the race on offer.
  const wy = T_CHIP_Y + rowH + 2;
  drawSprite(ctx, ICN_FLAG, chipX + 3, wy);
  text(ctx, "BEST", chipX + 13, wy + 1, 5, 1);
  const best = race && race.daily ? (daily && daily.best ? { place: daily.bestPlace, time: daily.best } : null)
             : career && race ? career.best[race.id] : null;
  if (best) textRight(ctx, placeWord(best.place) + "  " + raceClock(best.time), chipX + chipW - 4, wy + 1, best.place <= 3 ? 17 : 1, 1);
  else textRight(ctx, "NOT RACED", chipX + chipW - 4, wy + 1, 4, 1);

  // ── The race on offer — welded to the underside of the chip ──
  if (race && race.daily) {
    // TODAY'S DAILY: the date, the race, the streak, and the streak's week.
    const dY = T_DAILY_Y, dH = T_DAILY_H;
    rect(ctx, chipX, dY, chipW, dH, 0);
    rect(ctx, chipX, dY, chipW, 1, 9);
    rect(ctx, chipX, dY + dH - 1, chipW, 1, 4);
    text(ctx, "DAILY " + dayLabel(race.day), chipX + 4, dY + 3, 9, 1);
    textRight(ctx, (race.length / 1000).toFixed(1) + " KM", chipX + chipW - 4, dY + 3, 13, 1);
    text(ctx, race.name, chipX + 4, dY + 10, 1, 1);
    const streak = daily ? daily.streak : 0;
    const note = daily && daily.doneToday ? "STREAK " + streak : streak ? "KEEP STREAK " + streak : "NEW EVERY DAY";
    textRight(ctx, note, chipX + chipW - 4, dY + 10, daily && daily.doneToday ? 17 : 9, 1);
    // The week: one segment per day of the streak's current 7 (a full week
    // earns a freeze).
    const seg = streak ? ((streak - 1) % 7) + 1 : 0;
    const sw = ((chipW - 8 - 6) / 7) | 0;
    for (let i = 0; i < 7; i++) rect(ctx, chipX + 4 + i * (sw + 1), dY + dH - 4, sw, 2, i < seg ? 5 : 4);
  } else if (race) {
    const dY = T_DAILY_Y, dH = T_DAILY_H;
    rect(ctx, chipX, dY, chipW, dH, 0);
    rect(ctx, chipX, dY, chipW, 1, 5);
    rect(ctx, chipX, dY + dH - 1, chipW, 1, 4);
    text(ctx, "RACE " + race.id, chipX + 4, dY + 3, 5, 1);
    textRight(ctx, (race.length / 1000).toFixed(1) + " KM", chipX + chipW - 4, dY + 3, 13, 1);
    text(ctx, race.name, chipX + 4, dY + 10, 1, 1);
    const rule = race.id >= total ? (race.unlock === 1 ? "WIN IT" : "TOP " + race.unlock)
               : race.unlock === 1 ? "WIN TO ADVANCE" : "TOP " + race.unlock + " ADVANCE";
    textRight(ctx, rule, chipX + chipW - 4, dY + 10, 9, 1);
    // Career progress bar: how many of the races are open.
    const frac = Math.min(1, open / total);
    const barW = chipW - 8;
    rect(ctx, chipX + 4, dY + dH - 4, barW, 2, 4);
    rect(ctx, chipX + 4, dY + dH - 4, Math.max(1, (barW * frac) | 0), 2, 5);
  }

  // ── "TAP TO START" — the primary action, pinned above the control hints ──
  rect(ctx, 8, T_START_Y, W - 16, 16, 0);
  rect(ctx, 8, T_START_Y, W - 16, 1, 5);
  rect(ctx, 8, T_START_Y + 15, W - 16, 1, 9);
  const promptIdx = (Math.floor(t / 400) % 2 === 0) ? 5 : 1;
  textOutlinedCentered(ctx, "TAP TO START", T_START_Y + 4, promptIdx, 0, 2);

  // ── Control hints — two tight lines (was three; the screen needed the room) ──
  textCentered(ctx, "TAP SIDES OR ARROWS TO STEER", T_HINT1_Y, 1, 1);
  // The second line alternates: how to fill the nitro, and how to spend it.
  textCentered(ctx, Math.floor(t / 2600) % 2 === 0 ? "NEAR MISSES + DRAFTING FILL NITRO" : "HOLD BOTH SIDES TO USE NITRO",
    T_HINT2_Y, 5, 1);
}

// The count sits in the open road ABOVE the grid, so the cars lined up beside
// you stay in view.
export const COUNTDOWN_CY = (H * 0.27) | 0;
export function drawCountdown(ctx, label) {
  const cy = COUNTDOWN_CY;
  const go = label === "GO!";
  // Dark banner across the middle — world stays visible above and below.
  rect(ctx, 0, cy - 30, W, 60, 0);
  rect(ctx, 0, cy - 30, W, 2, 5);
  rect(ctx, 0, cy + 28, W, 2, 5);
  // Glow disc behind the glyph (green burst on GO!, warm on the count).
  disc(ctx, W / 2, cy - 1, 23, go ? 11 : 7);
  disc(ctx, W / 2, cy - 1, 18, go ? 17 : 9);
  textOutlinedCentered(ctx, label, cy - 13, go ? 1 : 5, 0, 5, 7);
}

// Big filled-triangle arrow. dir -1 = points left, +1 = points right.
// Optional 1px keyline drawn as a slightly larger triangle behind the fill.
// Built from horizontal spans via rect() so it stays within the palette API.
export function drawBigArrow(ctx, cx, cy, dir, w, h, fillIdx, outlineIdx = null) {
  const tri = (ww, hh, idx) => {
    const half = hh / 2;
    const baseX = cx - dir * (ww / 2);
    for (let dy = -half; dy <= half; dy++) {
      const f = 1 - Math.abs(dy) / half;             // 1 at the centre row → 0 at the tips
      const len = Math.max(1, (ww * f) | 0);
      const xa = dir > 0 ? baseX : baseX - len;
      rect(ctx, xa, cy + dy, len, 1, idx);
    }
  };
  if (outlineIdx != null) tri(w + 2, h + 2, outlineIdx);
  tri(w, h, fillIdx);
}

// Text centred on an arbitrary x with a 1px dark drop-shadow (reads on the
// dithered orange zones). Used for LEFT/RIGHT labels.
function labelCentered(ctx, str, cx, y, fillIdx = 1) {
  const w = String(str).length * 4 - 1;
  const x = (cx - w / 2) | 0;
  text(ctx, str, x + 1, y + 1, 0, 1);
  text(ctx, str, x, y, fillIdx, 1);
}

// Small green checkmark (✓) built from 2px blocks — marks a completed step.
function drawCheck(ctx, cx, cy, idx = 17) {
  const pts = [[-5, 0], [-3, 2], [-1, 4], [1, 2], [3, -1], [5, -4], [7, -7]];
  for (const [dx, dy] of pts) {
    rect(ctx, cx + dx + 1, cy + dy + 1, 3, 3, 0);   // shadow
    rect(ctx, cx + dx, cy + dy, 3, 3, idx);
  }
}

// Blinking border around a zone — draws attention to the active step.
function zoneBorder(ctx, x, y, w, h, idx, t) {
  if (Math.floor(t / 250) % 2 === 0) return;
  rect(ctx, x, y, w, 2, idx); rect(ctx, x, y + h - 2, w, 2, idx);
  rect(ctx, x, y, 2, h, idx); rect(ctx, x + w - 2, y, 2, h, idx);
}

// Orange "steer zone" highlights painted over the ACTUAL bottom quadrants of
// the play area: bottom-left = steer left, bottom-right = steer right. Shared by
// the per-race hint and the first-run tutorial overlay.
const STEER_ZONE_TOP_FRAC = 0.5;
function steerZoneRect() {
  const top = (H * STEER_ZONE_TOP_FRAC) | 0;
  const bottom = H - 22;                 // stop just above the HUD panel
  return { top, h: Math.max(0, bottom - top), midX: (W / 2) | 0 };
}

export function drawSteerZones(ctx, { leftLit = true, rightLit = true, pulse = true, vis = 1, arrows = true, tint = true } = {}) {
  if (vis <= 0) return;
  const t = performance.now();
  if (vis < 0.4 && (Math.floor(t / 110) % 2 === 0)) return;   // blink out as it fades
  const { top, h, midX } = steerZoneRect();
  if (h <= 4) return;
  const parity = pulse ? (Math.floor(t / 180) & 1) : 0;
  const cyZone = top + (h / 2 | 0);
  const arrowIdx = (!pulse || Math.floor(t / 350) % 2 === 0) ? 5 : 1;  // yellow / white pulse
  const aw = 30, ah = 34;

  const paint = (x, w, dir, label) => {
    if (tint) {
      ditherRect(ctx, x, top, w, h, 9, parity);   // orange checkerboard
      rect(ctx, x, top, w, 1, 9);                  // bright top edge
    }
    if (arrows) {
      drawBigArrow(ctx, x + (w / 2 | 0), cyZone - 6, dir, aw, ah, arrowIdx, 0);
    }
  };
  if (leftLit) paint(0, midX, -1, "LEFT");
  if (rightLit) paint(midX, W - midX, +1, "RIGHT");
  if (leftLit && rightLit && tint) rect(ctx, midX, top, 1, h, 0);   // divider
}

// Per-race steering reminder (every race): both zones lit + pulsing, faded by
// `vis` at race start. Bold orange, big arrows.
// On the grid it's just the arrows (no orange tint), so the cars lined up
// beside you stay in view — plus the one other control: nitro.
export function drawSteerHints(ctx, vis = 1) {
  drawSteerZones(ctx, { leftLit: true, rightLit: true, pulse: true, vis, tint: false });
  if (vis >= 0.4) labelCentered(ctx, "HOLD BOTH: NITRO", W / 2, COUNTDOWN_CY + 35, 13);
}

// First-run interactive tutorial overlay, drawn over a live road backdrop (the
// backdrop + car are rendered by main.js). `tut` = { phase, demoSide,
// rightDone, leftDone }. phases: "demo" → "practice" → "done".
export function drawTutorialOverlay(ctx, tut) {
  const t = performance.now();
  const { top, h, midX } = steerZoneRect();
  const cyZone = top + (h / 2 | 0);
  const phase = tut.phase;

  if (phase === "demo") {
    // Light only the side the car is currently drifting toward.
    drawSteerZones(ctx, { leftLit: tut.demoSide < 0, rightLit: tut.demoSide > 0, pulse: true, vis: 1 });
  } else {
    // Practice / done: both zones always visible (steady) so the mechanic reads;
    // the active step gets a blinking border, completed steps get a ✓.
    drawSteerZones(ctx, { leftLit: true, rightLit: true, pulse: false, vis: 1 });
    if (phase === "practice") {
      if (!tut.rightDone) zoneBorder(ctx, midX, top, W - midX, h, 1, t);
      else if (!tut.leftDone) zoneBorder(ctx, 0, top, midX, h, 1, t);
    }
    if (tut.rightDone) drawCheck(ctx, (W * 0.75) | 0, cyZone - 6, 17);
    if (tut.leftDone)  drawCheck(ctx, (W * 0.25) | 0, cyZone - 6, 17);
  }

  // Title (top) + prompt (just below).
  textOutlinedCentered(ctx, "HOW TO STEER", 12, 5, 0, 2, 7);
  let prompt;
  if (phase === "demo") prompt = "WATCH THE CAR";
  else if (phase === "practice") prompt = tut.rightDone ? "NOW TAP LEFT SIDE" : "TAP RIGHT SIDE";
  else prompt = "GREAT!  TAP TO RACE";
  const blink = Math.floor(t / 400) % 2 === 0;
  textOutlinedCentered(ctx, prompt, 30, (phase === "done" && !blink) ? 1 : 5, 0, 1);
}

// Deterministic full-screen starfield for the game-over backdrop (separate from
// the title's upper-sky stars — these scatter across the whole height).
const GO_STARS = (() => {
  let s = 0x5eed;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const out = [];
  for (let i = 0; i < 26; i++) out.push({ x: (rnd() * W) | 0, y: (rnd() * H) | 0, ph: (rnd() * 1000) | 0 });
  return out;
})();

// ── CRASH IMPACT ── The most important thing that happens in a run used to be
// the QUIETEST thing on screen: a sound, a 55% speed cut, and a 1.5s blink that
// reads as "something happened" rather than "you were hit". This is the
// punctuation it earns — and it is deliberately NOT the barrel fireball, which
// reads as an explosion. This reads as metal hitting metal: a white contact
// flash, shards flung out of it, then a puff of smoke. Compact and pinned to
// the car (the screen-wide half of the beat is drawCrashFlash below).
export function drawCrashImpact(ctx, prog, cx, cy) {
  // prog 0 is the IMPACT frame, and the crash's hit-stop holds it for 0.13 s —
  // so it must paint. (It returned on 0, so every freeze showed a frozen road
  // with no impact on it, and the burst only started once the freeze was over.)
  if (prog < 0 || prog >= 1) return;
  if (prog < 0.16) {
    disc(ctx, cx, cy, 7, 1);                                 // white contact flash
    disc(ctx, cx, cy, 4, 5);
  }
  if (prog < 0.85) {
    const spread = 5 + prog * 20;                            // shards fling outward
    const sz = prog < 0.4 ? 2 : 1;
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + 0.2;
      const idx = prog < 0.35 ? ((i & 1) ? 5 : 1) : ((i & 1) ? 9 : 2);
      rect(ctx, (cx + Math.cos(a) * spread) | 0, (cy + Math.sin(a) * spread) | 0, sz, sz, idx);
    }
  }
  if (prog > 0.45) {                                         // smoke takes over
    disc(ctx, cx, cy - 2, (3 + prog * 5) | 0, 4);
    disc(ctx, cx - 5, cy + 1, (2 + prog * 3) | 0, 3);
    disc(ctx, cx + 5, cy + 1, (2 + prog * 3) | 0, 3);
  }
}

// CRASH FLASH — a one-shot RED dither pop over the play area the instant a life
// is lost. Same family as the zone / nitrous / explosion flashes (static
// screen-space colour only, no motion), just red and short, so the hit lands
// even when the player's eyes are on the far end of the road.
export function drawCrashFlash(ctx, prog) {
  if (prog < 0 || prog >= 1) return;                         // 0 = the freeze frame: paint it
  const idx = prog < 0.45 ? 6 : 7;                           // bright red → dark red
  ditherRect(ctx, 0, 9, W, H - 33, idx, (Math.floor(performance.now() / 30) & 1), 2);
}

// "PERFECT!" micro-pop — a small blinking word just above the car on a
// pixel-close shave. Rises 3px over its half-second life (a tiny, bounded
// screen-space drift — not a floater stream) then vanishes. cx = the car's
// screen x, so the pop hugs the moment it rewards.
export function drawPerfect(ctx, timer, cx) {
  if (timer <= 0) return;
  const f = 1 - Math.max(0, Math.min(1, timer / 0.5));       // 0 → 1 over its life
  const label = "PERFECT!";
  const w = label.length * 4 - 1;
  const x = Math.max(2, Math.min(W - w - 2, (cx - w / 2) | 0));
  const y = (PLAYER_Y - 16 - f * 3) | 0;
  const blink = Math.floor(performance.now() / 70) % 2 === 0;
  textOutlined(ctx, label, x, y, blink ? 1 : 5, 0, 1);
}

// (No wrong-way HUD warning by design — a wrong-way car should AMBUSH you. The
// only tells are the car itself: blazing headlights, a blinking hazard bar, and
// its horn once it's nearly on top of you.)

// BIOME landmark banner — a transient "▷ TUNNEL ◁" announcement when the scene
// changes, so each new zone reads as a "how far did I get" milestone. Fades over
// its ~2s life; drawn just under the top HUD strip so it clears the play focus.
// `low`: the COMBO banner, its CHAIN receipt or the SANDWICH line is up, so the
// banner drops below the whole top stack (combo y11-22, sandwich y23-31, nitrous
// pips y32-38). At y16 it sat ON the combo banner, and a zone change lands every
// 50 s, usually mid-chain, so neither could be read.
export function drawBiomeBanner(ctx, name, timer, low = false) {
  if (timer <= 0 || !name) return;
  const f = Math.max(0, Math.min(1, timer / 2));
  // Blink out over the last third instead of a true alpha fade (flat palette).
  if (f < 0.35 && Math.floor(performance.now() / 90) % 2 === 0) return;
  const label = "- " + name + " -";      // font-safe (no arrow glyphs in FONT_3x5)
  const y = low ? 42 : 16;
  const w = label.length * 4 - 1;
  const x = ((W - w) / 2) | 0;
  rect(ctx, x - 5, y - 2, w + 10, 11, 0);            // dark plate
  rect(ctx, x - 5, y - 2, w + 10, 1, 5);             // gold top/bottom trim
  rect(ctx, x - 5, y + 8, w + 10, 1, 9);
  textOutlinedCentered(ctx, label, y + 1, 5, 0, 1);
}

// THE WRECK fade — the last stretch of the run-ending beat closes to black in
// hard 8-bit steps (every 4th row, then every 2nd, then 3 rows in 4), so the
// results arrive out of darkness instead of as a cut. Static rows, no motion.
// prog: 0 at the crash -> 1 as the results take over.
const WRECK_ROWS = [0, 2, 1];
export function drawWreckFade(ctx, prog) {
  if (!(prog >= 0.55)) return;
  const step = prog < 0.7 ? 1 : prog < 0.85 ? 2 : 3;      // rows (of every 4) blacked out
  for (let y = 0; y < H; y += 4) {
    for (let k = 0; k < step; k++) rect(ctx, 0, y + WRECK_ROWS[k], W, 1, 0);
  }
}

// Brief ZONE-CHANGE flash — a quick screen-space dither pop over the play area
// that masks the biome's hard palette cut and sells it as a deliberate "new
// zone" beat. One-shot (like the combo/explosion flashes), so no optic flow.
export function drawZoneFlash(ctx, prog) {
  // 0 must paint: a tap-fired nitrous boost holds this frame in an 80 ms hit-stop.
  if (prog < 0 || prog >= 1) return;
  ditherRect(ctx, 0, 9, W, H - 33, 1, (Math.floor(performance.now() / 30) & 1), 2);
}

// LAST-LIFE PULSE — a red frame hugging the play area that breathes in and out
// (~1s, matching the heartbeat cadence): thicker + brighter at the peak, thin +
// dark between. It's a screen-space colour/thickness pulse at the edges only —
// no spatial motion, no optic flow — so it heightens the danger without breaking
// the high-speed comfort rule (same family as the combo/nitrous edge flashes).
export function drawLastLifePulse(ctx) {
  const p = Math.sin(performance.now() / 168) * 0.5 + 0.5;   // 0..1, ~1.05s period
  const th = 1 + Math.round(p * 2);                           // 1..3 px
  const idx = p > 0.55 ? 6 : 7;                               // bright red at peak, dark red between
  const top = 9, bot = H - 24, h = bot - top;
  rect(ctx, 0, top, W, th, idx);
  rect(ctx, 0, bot - th, W, th, idx);
  rect(ctx, 0, top, th, h, idx);
  rect(ctx, W - th, top, th, h, idx);
}

// Big transient popup (NITRO! / NITRO READY! ...) centred over the action — blinks.
// `gold` is for the record call-outs (NEW BEST! / WORLD RECORD!), so a personal
// triumph never reads in the same colours as a power-up.
export function drawShieldMsg(ctx, msg, gold = false) {
  const t = performance.now();
  const blink = Math.floor(t / 90) % 2 === 0;
  if (gold) textOutlinedCentered(ctx, msg, (H * 0.40) | 0, blink ? 5 : 1, 0, 2, 9);
  else textOutlinedCentered(ctx, msg, (H * 0.40) | 0, blink ? 17 : 13, 0, 2, 7);
}

export function drawPaused(ctx) {
  // Dim the frozen world (fine 8-bit checker — static, calm). The HTML pause
  // menu (PAUSED title + RESUME / RESTART / QUIT) sits on top of this.
  ditherRect(ctx, 0, 0, W, H, 0, 0, 1);
}


// ─── RACE HUD ─────────────────────────────────────────────────────────────────
// m:ss.cc — race clocks are close at the line, so hundredths matter.
export function raceClock(seconds) {
  if (!Number.isFinite(seconds)) return "--:--.--";
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  const whole = Math.floor(r), cs = Math.floor((r - whole) * 100);
  return m + ":" + (whole < 10 ? "0" : "") + whole + "." + (cs < 10 ? "0" : "") + cs;
}
export function placeWord(place) {
  if (!place) return "DNF";
  return place + (place === 1 ? "ST" : place === 2 ? "ND" : place === 3 ? "RD" : "TH");
}
// The podium colours: gold, silver, bronze; white below the podium.
function placeIdx(place) { return place === 1 ? 5 : place === 2 ? 2 : place === 3 ? 9 : 1; }

// Where the progress bar runs: between the pause button (top-left) and the
// sound buttons (top-right), which sit over the canvas there.
export const PROGRESS = { x0: 30, x1: 128, y: 10 };

// d: { place, total, gap, lead, pct, time, speed, lives, nitro, boostFrac,
//      ready, draft, field: [{ p (0..1 progress), swatch, isPlayer }] }
export function drawRaceHud(ctx, d) {
  const t = performance.now();
  // ── Top strip: place, gap to the car ahead (or your lead), % complete ──
  rect(ctx, 0, 0, W, 9, 0);
  rect(ctx, 0, 8, W, 1, 4);
  const flashOn = d.placeFlash > 0 && Math.floor(t / 100) % 2 === 0;
  text(ctx, "P" + d.place + "/" + d.total, 4, 2, flashOn ? (d.placeUp ? 17 : 6) : d.place <= 3 ? 5 : 1);
  if (d.gap != null && Number.isFinite(d.gap)) {
    const g = Math.min(9.9, Math.abs(d.gap)).toFixed(1);
    const s = d.lead ? "LEAD " + g : "GAP " + g;
    textCentered(ctx, s, 2, d.lead ? 17 : 13);
  }
  textRight(ctx, Math.floor(Math.max(0, Math.min(1, d.pct)) * 100) + "%", 128, 2, 1);

  // ── Progress bar: the whole field on one line, the flag at the end ──
  const { x0, x1, y } = PROGRESS;
  const span = x1 - 6 - x0;
  rect(ctx, x0 - 2, y - 1, x1 - x0 + 4, 6, 0);             // plate
  rect(ctx, x0, y + 1, span, 2, 23);                       // track
  for (let i = 0; i < 4; i++) {                            // chequered flag
    rect(ctx, x1 - 5 + (i & 1) * 2, y + (i >> 1) * 2, 2, 2, (i === 0 || i === 3) ? 1 : 0);
  }
  for (const f of d.field) {
    if (f.isPlayer) continue;
    const fx = x0 + Math.round(Math.max(0, Math.min(1, f.p)) * span);
    rect(ctx, fx - 1, y, 2, 4, f.swatch);
  }
  const me = d.field.find((f) => f.isPlayer);
  if (me) {
    const fx = x0 + Math.round(Math.max(0, Math.min(1, me.p)) * span);
    rect(ctx, fx - 2, y - 1, 4, 6, 0);
    rect(ctx, fx - 1, y, 2, 4, 1);                          // you: white, outlined
  }

  // ── Bottom panel: speed | race clock | lives | nitro ──
  const panelTop = H - 22;
  rect(ctx, 0, panelTop, W, 22, 4);
  rect(ctx, 0, panelTop, W, 1, 1);
  rect(ctx, 0, panelTop + 1, W, 1, 2);
  rect(ctx, 0, H - 1, W, 1, 0);
  for (const sx of [48, 88, 126]) {
    rect(ctx, sx, panelTop + 4, 1, 15, 0);
    rect(ctx, sx + 1, panelTop + 4, 1, 15, 3);
  }
  // Speed — a boost reads past 200 in nitrous blue.
  drawSprite(ctx, ICN_SPEED, 3, panelTop + 7);
  const topKmh = PHYS.topSpeedKmh || 200;
  const kmh = Math.round(d.speed / PHYS.maxSpeed * topKmh);
  text(ctx, pad(kmh, 3), 13, panelTop + 9, kmh > topKmh ? 13 : kmh >= topKmh - 5 ? 5 : 1);
  text(ctx, "KMH", 13, panelTop + 15, 5);
  // Race clock.
  const clk = raceClock(d.time);
  text(ctx, clk.slice(0, clk.indexOf(".")), 54, panelTop + 9, 1);
  text(ctx, "TIME", 58, panelTop + 15, 5);
  // Lives — on the last one the lone heart beats.
  const livesCount = Math.max(0, d.lives || 0);
  const lastBeat = livesCount === 1 && Math.floor(t / 260) % 2 === 0;
  for (let i = 0; i < 3; i++) {
    const x = 92 + i * 8;
    if (i < livesCount && !(i === 0 && lastBeat)) drawSprite(ctx, ICN_HEART, x, panelTop + 8);
    else rect(ctx, x + 1, panelTop + 9, 5, 4, 0);
  }
  text(ctx, "LIVES", 92, panelTop + 15, 5);
  // Nitro — the bar fills pale blue; full it strobes READY; burning it drains.
  const bx = 130, bw = 26, by = panelTop + 8;
  rect(ctx, bx - 1, by - 1, bw + 2, 6, 0);
  rect(ctx, bx, by, bw, 4, 23);
  if (d.boostFrac > 0) {
    rect(ctx, bx, by, Math.max(1, (bw * d.boostFrac) | 0), 4, Math.floor(t / 90) % 2 ? 16 : 13);
    text(ctx, d.blast ? "BLAST" : "BOOST", 133, panelTop + 15, d.blast ? 1 : 13);
  } else if (d.holding) {
    // Both sides held: the tank drains as it burns.
    rect(ctx, bx, by, Math.max(1, (bw * Math.max(0, Math.min(1, d.nitro))) | 0), 4, Math.floor(t / 90) % 2 ? 16 : 13);
    text(ctx, "BOOST", 133, panelTop + 15, 13);
  } else if (d.ready) {
    const hot = Math.floor(t / 110) % 2 === 0;
    rect(ctx, bx, by, bw, 4, hot ? 1 : 13);
    text(ctx, "READY", 133, panelTop + 15, hot ? 1 : 13);
  } else {
    rect(ctx, bx, by, (bw * Math.max(0, Math.min(1, d.nitro))) | 0, 4, 13);
    const drafting = d.draft > 0.2;
    text(ctx, drafting ? "DRAFT" : "NITRO", 133, panelTop + 15, drafting ? 13 : 5);
  }
}

// A rival closing from BEHIND, still below the bottom of the screen: a small
// chevron on the bottom edge at its line, in its colour, so a car about to
// arrive never comes from nowhere. A white tip once it's close. Pinned to the
// edge (no motion of its own beyond following the rival's line).
// marks: [{ sx, swatch, near }] — near 0..1 (1 = right behind you).
export const MARKER_Y = H - 22 - 5;          // the chevron's tip row, just above the panel
export function drawRivalMarkers(ctx, marks) {
  const y = MARKER_Y;
  for (const m of marks) {
    const x = Math.round(m.sx);
    rect(ctx, x - 1, y - 1, 3, 1, 0);          // outline
    rect(ctx, x - 2, y, 5, 1, 0);
    rect(ctx, x - 3, y + 1, 7, 2, 0);
    rect(ctx, x, y, 1, 1, m.near > 0.5 ? 1 : m.swatch);   // fill (white tip when close)
    rect(ctx, x - 1, y + 1, 3, 1, m.swatch);
    rect(ctx, x - 2, y + 2, 5, 1, m.swatch);
  }
}

// Each rival's temperament over its roof on the grid (tags: [{ sx, sy, text,
// swatch }]): white on a dark plate, underlined in the car's colour.
export function drawRivalTags(ctx, tags) {
  for (const tg of tags) {
    const w = tg.text.length * 4 - 1;
    const x = Math.round(tg.sx - w / 2), y = Math.round(tg.sy);
    rect(ctx, x - 2, y - 2, w + 4, 10, 0);
    text(ctx, tg.text, x, y, 1, 1);
    rect(ctx, x - 1, y + 6, w + 2, 1, tg.swatch);
  }
}

// A paint-trading contact between two racers: a few sparks at the point they
// touched, gone in a quarter of a second. Pinned to the spot, so no motion of
// its own beyond the sparks. prog: 0 -> 1.
export function drawBumpSparks(ctx, prog, cx, cy) {
  if (prog < 0 || prog >= 1) return;
  const spread = 2 + prog * 7;
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + 0.6;
    rect(ctx, (cx + Math.cos(a) * spread) | 0, (cy + Math.sin(a) * spread) | 0, 1, 1, (i & 1) ? 5 : 1);
  }
}

// ─── RESULTS ──────────────────────────────────────────────────────────────────
// res: { raceId, raceName, rows: [{ name, time, isPlayer, swatch }], place
// (null = DNF), time, newBest, unlockedNext, nextId, need, lastRace }. Drawn in
// the upper part of the screen; the HTML action bar (RETRY / NEXT RACE / MENU)
// sits under it.
// The results' WORLD BOARD line (res.board, filled in by main.js as the post
// to the race's board comes back): where this race put you. null = no line.
function boardLine(b, flash) {
  if (!b) return null;
  if (b.state === "noname") return { text: "SET A NAME TO JOIN THE BOARD", idx: 9 };
  if (b.state === "sending") return { text: "WORLD BOARD...", idx: 13 };
  if (b.state === "offline") return { text: "OFFLINE - SENDS LATER", idx: 13 };
  if (b.state === "ok" && b.rank) {
    if (b.record) return { text: "WORLD RECORD!", idx: flash ? 5 : 17 };
    return { text: "WORLD RANK " + b.rank + " OF " + b.total, idx: b.pb ? 17 : 1 };
  }
  return null;
}

export function drawRaceResults(ctx, res, copied = false) {
  const t = performance.now();
  const flash = Math.floor(t / 300) % 2 === 0;
  rect(ctx, 0, 0, W, H, 0);
  for (const st of GO_STARS) {
    const tw = (Math.floor(t / 420) + st.ph) % 6;
    if (tw < 2) continue;
    rect(ctx, st.x, st.y, 1, 1, tw === 2 ? 4 : 23);
  }
  if (!res) return;
  const rowH = 9;
  const bl = boardLine(res.board, flash);
  const totalH = 22 + 4 + 20 + 10 + 10 + (bl ? 10 : 0) + rowH * res.rows.length + 6 + 12 + 10 + (res.daily ? 10 : 0);
  let y = Math.max(4, ((H * 0.66 - totalH) / 2) | 0);

  // Banner — FINISHED in green, DNF in red.
  const dnf = !res.place;
  rect(ctx, 0, y, W, 22, dnf ? 6 : 11);
  rect(ctx, 0, y, W, 2, dnf ? 7 : 0);
  rect(ctx, 0, y + 20, W, 2, dnf ? 7 : 0);
  textOutlinedCentered(ctx, dnf ? "DNF" : "FINISHED", y + 4, 1, 0, 2, dnf ? 7 : 0);
  y += 26;

  // The place, big, in podium colours — and the race it was.
  textOutlinedCentered(ctx, placeWord(res.place), y, dnf ? 6 : placeIdx(res.place), 0, 3);
  y += 20;
  textCentered(ctx, (res.daily ? "DAILY " + dayLabel(res.day) : "RACE " + res.raceId) + " - " + res.raceName, y, 13);
  y += 10;
  if (!dnf) textCentered(ctx, "TIME " + raceClock(res.time) + (res.newBest ? "  BEST!" : ""), y, res.newBest && flash ? 17 : 1);
  else textCentered(ctx, "OUT OF LIVES", y, 6);
  y += 10;
  if (bl) { textCentered(ctx, bl.text, y, bl.idx); y += 10; }

  // The finishing order.
  res.rows.forEach((r, i) => {
    if (r.isPlayer) rect(ctx, 8, y - 2, W - 16, rowH, 23);
    text(ctx, String(i + 1), 12, y, placeIdx(i + 1));
    rect(ctx, 20, y, 3, 5, r.swatch != null ? r.swatch : 1);
    text(ctx, r.name.slice(0, 10), 26, y, r.isPlayer ? 5 : 1);
    textRight(ctx, Number.isFinite(r.time) ? raceClock(r.time) : "DNF", W - 12, y, Number.isFinite(r.time) ? 1 : 6);
    y += rowH;
  });
  y += 6;

  // What it means for the career (or, for the daily, for your streak).
  let line = "", idx = 13;
  if (res.daily) {
    if (res.milestone) { line = res.milestone + " DAY STREAK!"; idx = flash ? 5 : 17; }
    else if (res.streakUp) { line = "STREAK " + res.streak + (res.streak === 1 ? " DAY" : " DAYS"); idx = 17; }
    else if (dnf) { line = "FINISH IT TO KEEP THE STREAK"; idx = 9; }
    else line = "BEST TODAY " + raceClock(res.best);
    let line2 = "", idx2 = 13;
    if (copied) { line2 = "COPIED!"; idx2 = 17; }
    else if (res.freezeUsed) { line2 = "A FREEZE SAVED YOUR STREAK"; idx2 = 13; }
    else if (res.freezeEarned) { line2 = "+1 STREAK FREEZE"; idx2 = 5; }
    else if (res.tries > 1 && res.first) line2 = "FIRST TRY " + raceClock(res.first);
    textCentered(ctx, line, y, idx);
    y += 10;
    if (line2) textCentered(ctx, line2, y, idx2);
    y += 12;
    if (y < H - 26) textOutlinedCentered(ctx, "TAP TO RETRY", y, flash ? 5 : 1, 0, 1);
    return;
  }
  if (res.unlockedNext) { line = "RACE " + res.unlockedNext + " UNLOCKED!"; idx = flash ? 5 : 17; }
  else if (res.lastRace && res.place === 1) { line = "CAREER CHAMPION!"; idx = flash ? 5 : 1; }
  else if (!res.nextId && !res.lastRace) {
    line = (res.need === 1 ? "WIN" : "FINISH TOP " + res.need) + " TO UNLOCK RACE " + (res.raceId + 1);
    idx = 9;
  }
  if (line) textCentered(ctx, line, y, idx);
  y += 12;
  if (y < H - 26) textOutlinedCentered(ctx, "TAP TO RETRY", y, flash ? 5 : 1, 0, 1);
}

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

// ─── Title screen — a neon city at night, your car parked on the wet road ─────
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

// Night sky bands as FRACTIONS of the sky's height, so the gradient spans the
// whole sky at ANY canvas height: near-black indigo overhead, down through
// violet to the magenta haze the city lights throw up. [fraction, paletteIdx]
const SKY_BANDS = [[0.00, 27], [0.30, 28], [0.52, 29], [0.70, 30], [0.86, 31]];

// Deterministic star field (upper sky only — the city glow washes out the rest).
const TITLE_STARS = (() => {
  let s = 0x1a2b3c;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const out = [];
  for (let i = 0; i < 26; i++) {
    out.push({ x: (rnd() * W) | 0, y: Math.round(rnd() * 0.42 * TITLE_HORIZON), ph: (rnd() * 1000) | 0 });
  }
  return out;
})();

// The city, hand-placed so it composes the same at every canvas height (all of
// it stands on TITLE_HORIZON): a far layer of thin towers, the tall ones with a
// slow red aircraft light, and a near layer of blocks with lit windows, neon
// trim and two vertical signs. [x, width, height, antenna | sign]
const FAR_TOWERS = [
  [1, 9, 48], [12, 7, 64, 1], [22, 11, 42], [35, 8, 78, 1], [45, 10, 54], [57, 7, 90, 1],
  [66, 12, 58], [80, 8, 72, 1], [90, 11, 48], [103, 7, 84, 1], [112, 10, 56], [125, 8, 68, 1],
  [135, 12, 50], [149, 8, 62, 1],
];
const NEAR_BLOCKS = [
  [-2, 15, 26], [14, 12, 40, "RACE"], [27, 17, 22], [45, 10, 32], [56, 16, 18], [73, 14, 24],
  [88, 12, 34], [101, 18, 20], [120, 12, 38, "J1"], [133, 14, 26], [148, 14, 30],
];

function drawTitleSky(ctx) {
  for (let b = 0; b < SKY_BANDS.length; b++) {
    const y0 = Math.round(SKY_BANDS[b][0] * TITLE_HORIZON);
    const y1 = b + 1 < SKY_BANDS.length
      ? Math.round(SKY_BANDS[b + 1][0] * TITLE_HORIZON)
      : TITLE_HORIZON;
    rect(ctx, 0, y0, W, y1 - y0, SKY_BANDS[b][1]);
  }
  // A 2px checker where each band meets the next, so the gradient reads as a
  // glow rather than as stripes. Static.
  for (let b = 1; b < SKY_BANDS.length; b++) {
    const y = Math.round(SKY_BANDS[b][0] * TITLE_HORIZON);
    ditherRect(ctx, 0, y - 4, W, 4, SKY_BANDS[b][1], 0, 2);
  }
}

function drawStars(ctx, t) {
  for (const st of TITLE_STARS) {
    const tw = (Math.floor(t / 380) + st.ph) % 5;
    if (tw === 0) continue;                 // blink off occasionally
    rect(ctx, st.x, st.y, 1, 1, tw === 1 ? 38 : 37);
  }
}

// A vertical neon sign: a dark plate, the tube round its edge, the letters
// stacked. `flicker` makes it stutter now and then, like a tube on its way out.
function drawSign(ctx, cx, bottom, word, tube, glow, core, t, flicker) {
  const w = 7, h = word.length * 6 + 3, x = cx - 3, top = bottom - h;
  const ph = t % 5300, off = flicker && (ph < 70 || (ph > 150 && ph < 210));
  const edge = off ? 36 : tube;
  if (!off) rect(ctx, x - 1, top - 1, w + 2, h + 2, glow);
  rect(ctx, x, top, w, h, 34);
  rect(ctx, x, top, w, 1, edge);
  rect(ctx, x, top + h - 1, w, 1, edge);
  rect(ctx, x, top, 1, h, edge);
  rect(ctx, x + w - 1, top, 1, h, edge);
  for (let i = 0; i < word.length; i++) text(ctx, word[i], x + 2, top + 2 + i * 6, off ? 36 : core, 1);
}

// `hz` is the street the city stands on and `k` scales its heights: the
// results screen stands a half-height city on a lower street (no signs).
function drawSkyline(ctx, t, hz = TITLE_HORIZON, k = 1) {
  // Far towers: silhouettes a shade off the sky, a few dim windows.
  for (const [x, w, h0, ant] of FAR_TOWERS) {
    const h = Math.round(h0 * k), top = hz - h;
    rect(ctx, x, top, w, h, 35);
    for (let wy = top + 3; wy < hz - 2; wy += 4) {
      for (let wx = x + 1; wx < x + w - 1; wx += 2) {
        if (((wx * 13 + wy * 7) % 11) === 0) rect(ctx, wx, wy, 1, 1, 36);
      }
    }
    if (ant) {
      const ax = x + (w >> 1);
      rect(ctx, ax, top - 4, 1, 4, 35);
      rect(ctx, ax, top - 5, 1, 1, (Math.floor((t + x * 97) / 900) % 2 === 0) ? 6 : 7);
    }
  }
  // Near blocks: black against the haze, a dim roof line, lit windows in the
  // city's neon colours (a few twinkle), and a neon strip down some edges.
  NEAR_BLOCKS.forEach(([x, w, h0, sign], i) => {
    const h = Math.round(h0 * k), top = hz - h;
    rect(ctx, x, top, w, h, 34);
    rect(ctx, x, top, w, 1, 36);
    if (i % 4 === 1) rect(ctx, x, top + 2, 1, (h * 0.6) | 0, 32);
    if (i % 4 === 3) rect(ctx, x + w - 1, top + 2, 1, (h * 0.6) | 0, 33);
    if (sign && k === 1) return;              // the sign is this block's face
    for (let wy = top + 3; wy < hz - 2; wy += 4) {
      for (let wx = x + 2; wx < x + w - 2; wx += 3) {
        let lit = (((wx * 31 + wy * 17) >> 1) & 7) < 3;
        if (((wx + wy + ((t / 600) | 0)) % 23) === 0) lit = !lit;  // a few twinkle
        if (!lit) continue;
        const k = (wx * 7 + wy * 13) % 10;
        rect(ctx, wx, wy, 1, 2, k < 4 ? 33 : k < 6 ? 32 : k < 8 ? 40 : 21);
      }
    }
  });
  for (const [x, w, h, sign] of NEAR_BLOCKS) {
    if (!sign || k !== 1) continue;
    const cx = x + (w >> 1), magenta = sign === "RACE";
    drawSign(ctx, cx, hz - 6, sign, magenta ? 32 : 33, magenta ? 31 : 41, magenta ? 43 : 42, t, !magenta);
  }
}

// The ground: dark, with a STATIC perspective grid (rows bunch toward the
// horizon, rays fan out from the vanishing point) — nothing scrolls. Then the
// wet road: near-black asphalt between a cyan and a magenta neon edge, their
// light caught along the inside of the edges, and static centre dashes.
function drawTitleRoad(ctx, t) {
  const cx = 80;
  const top = TITLE_HORIZON, span = H - top;
  rect(ctx, 0, top, W, span, 34);
  rect(ctx, 0, top, W, 1, 31);                              // the horizon's glow
  for (let i = 1; i <= 8; i++) {
    const f = i / 8;
    rect(ctx, 0, top + Math.round(f * f * span), W, 1, 36);
  }
  for (let y = top + 1; y < H; y++) {
    const fr = (y - top) / span;
    for (let k = 3; k <= 8; k++) {
      const off = k * (4 + fr * 36);
      if (cx - off >= 0) rect(ctx, (cx - off) | 0, y, 1, 1, 36);
      if (cx + off < W) rect(ctx, (cx + off) | 0, y, 1, 1, 36);
    }
  }
  // The signs' light on the wet ground below them.
  for (const [x, w, , sign] of NEAR_BLOCKS) {
    if (sign) ditherRect(ctx, x + (w >> 1) - 3, top + 1, 7, 12, sign === "RACE" ? 31 : 41, 0, 1);
  }
  for (let y = top; y < H; y++) {
    const fr = (y - top) / span;
    const halfw = 8 + fr * 72;
    rect(ctx, (cx - halfw) | 0, y, (halfw * 2) | 0, 1, 39);
    const ew = Math.max(1, (1 + fr * 2) | 0);
    rect(ctx, (cx - halfw - ew) | 0, y, ew, 1, 33);
    rect(ctx, (cx + halfw) | 0, y, ew, 1, 32);
    if (y & 1) {                                            // the edges' sheen on the wet asphalt
      rect(ctx, (cx - halfw + 1) | 0, y, 1, 1, 41);
      rect(ctx, (cx + halfw - 2) | 0, y, 1, 1, 31);
    }
  }
  for (let i = 0; i < 7; i++) {
    const f = (i + 0.35) / 7;
    const yy = top + f * f * span;
    const fr = (yy - top) / span;
    const dw = Math.max(1, (5 * fr) | 0);
    const dl = Math.max(1, (9 * fr) | 0);
    rect(ctx, (cx - dw / 2) | 0, yy | 0, dw, dl, 36);
  }
}

function drawHeroCar(ctx, t, topY) {
  const scale = 2;
  const cx = 80;
  const x = (cx - 10) | 0;                 // sprite is 10w → centre at 80, PARKED (no wobble)
  const baseY = topY + 15 * scale;         // sprite is 15h
  // Neon underglow: a dithered cyan pool on the wet road round the car's base.
  for (const [dy, hw] of [[-4, 9], [-3, 12], [-2, 14], [-1, 15], [0, 15], [1, 14], [2, 12], [3, 9]]) {
    ditherRect(ctx, cx - hw, baseY + dy, hw * 2, 1, 33, dy & 1, 1);
  }
  groundShadow(ctx, cx, baseY, 11, 34);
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
  groundShadow(ctx, dx + 6, feet, 7, 34);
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

// Neon tube lettering: a soft glow two pixels out, the coloured tube one pixel
// out, and a pale core (the lit gas). lit = false draws the tube dark: one
// beat of a stutter.
const GLOW_RING = [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, -1], [-2, 1], [2, -1], [2, 1], [-1, -2], [1, -2], [-1, 2], [1, 2]];
function neonText(ctx, str, x, y, scale, tube, glow, core, lit = true) {
  if (lit) for (const [ox, oy] of GLOW_RING) text(ctx, str, x + ox, y + oy, glow, scale);
  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) if (ox || oy) text(ctx, str, x + ox, y + oy, lit ? tube : glow, scale);
  }
  text(ctx, str, x, y, lit ? core : 36, scale);
}

// A dark glass plate with a neon top edge (the title's info chips).
function neonPlate(ctx, x, y, w, h, top, bottom = 36) {
  rect(ctx, x, y, w, h, 34);
  rect(ctx, x, y, 1, h, 36);
  rect(ctx, x + w - 1, y, 1, h, 36);
  rect(ctx, x, y, w, 1, top);
  rect(ctx, x, y + h - 1, w, 1, bottom);
}

export function drawTitleScreen(ctx, info) {
  const { name, career, race, races, daily } = info || {};
  const t = performance.now();

  // ── Scene ──
  drawTitleSky(ctx);
  drawStars(ctx, t);
  drawSkyline(ctx, t);
  drawTitleRoad(ctx, t);
  const carBaseY = drawHeroCar(ctx, t, T_HERO_Y);
  drawTitleDriver(ctx, t, 80, carBaseY);

  // ── Logo — two neon signs. Every ~6s the "1" stutters, the way a tube does. ──
  const logoX = ((W - (8 * 4 * 3 - 3)) / 2) | 0;
  const ph = t % 6200, stutter = ph < 80 || (ph > 160 && ph < 230);
  neonText(ctx, "JOSHUA", logoX, T_LOGO_Y, 3, 33, 41, 42);
  neonText(ctx, "1", logoX + 7 * 12, T_LOGO_Y, 3, 33, 41, 42, !stutter);
  neonText(ctx, "RACING", ((W - (6 * 4 * 2 - 2)) / 2) | 0, T_SUB_Y, 2, 32, 31, 43);

  // ── Career chip — who you are, how far up the ladder, and the race on offer ──
  const chipW = 132, chipX = ((W - chipW) / 2) | 0, rowH = 10;
  neonPlate(ctx, chipX, T_CHIP_Y, chipW, T_CHIP_H, 33);      // cyan top edge
  rect(ctx, chipX + 1, T_CHIP_Y + rowH, chipW - 2, 1, 36);   // mid divider
  // Row 1 — YOUR handle + career progress.
  drawSprite(ctx, ICN_TROPHY, chipX + 3, T_CHIP_Y + 2);
  const handle = (name || "PLAYER1").slice(0, 10);
  text(ctx, handle, chipX + 13, T_CHIP_Y + 3, 33, 1);
  // Your daily streak, if one is running: a flame and the count.
  if (daily && daily.streak > 0) {
    const fx = chipX + 13 + handle.length * 4 + 3;
    drawFlame(ctx, fx, T_CHIP_Y + 2);
    text(ctx, String(Math.min(999, daily.streak)), fx + 7, T_CHIP_Y + 3, 9, 1);
  }
  const total = races || 8, open = career ? career.unlocked : 1;
  textRight(ctx, "CAREER " + open + "/" + total, chipX + chipW - 4, T_CHIP_Y + 3, 37, 1);
  // Row 2 — your best finish in the race on offer.
  const wy = T_CHIP_Y + rowH + 2;
  drawSprite(ctx, ICN_FLAG, chipX + 3, wy);
  text(ctx, "BEST", chipX + 13, wy + 1, 38, 1);
  const best = race && race.daily ? (daily && daily.best ? { place: daily.bestPlace, time: daily.best } : null)
             : career && race ? career.best[race.id] : null;
  if (best) textRight(ctx, placeWord(best.place) + "  " + raceClock(best.time), chipX + chipW - 4, wy + 1, best.place <= 3 ? 33 : 37, 1);
  else textRight(ctx, "NOT RACED", chipX + chipW - 4, wy + 1, 38, 1);

  // ── The race on offer — welded to the underside of the chip ──
  if (race && race.daily) {
    // TODAY'S DAILY: the date, the race, the streak, and the streak's week.
    const dY = T_DAILY_Y, dH = T_DAILY_H;
    neonPlate(ctx, chipX, dY, chipW, dH, 40);                 // violet: the daily
    text(ctx, "DAILY " + dayLabel(race.day), chipX + 4, dY + 3, 40, 1);
    textRight(ctx, (race.length / 1000).toFixed(1) + " KM", chipX + chipW - 4, dY + 3, 33, 1);
    text(ctx, race.name, chipX + 4, dY + 10, 37, 1);
    const streak = daily ? daily.streak : 0;
    const note = daily && daily.doneToday ? "STREAK " + streak : streak ? "KEEP STREAK " + streak : "NEW EVERY DAY";
    textRight(ctx, note, chipX + chipW - 4, dY + 10, daily && daily.doneToday ? 33 : 32, 1);
    // The week: one segment per day of the streak's current 7 (a full week
    // earns a freeze).
    const seg = streak ? ((streak - 1) % 7) + 1 : 0;
    const sw = ((chipW - 8 - 6) / 7) | 0;
    for (let i = 0; i < 7; i++) rect(ctx, chipX + 4 + i * (sw + 1), dY + dH - 4, sw, 2, i < seg ? 33 : 36);
  } else if (race) {
    const dY = T_DAILY_Y, dH = T_DAILY_H;
    neonPlate(ctx, chipX, dY, chipW, dH, 32);                 // magenta: a career race
    text(ctx, "RACE " + race.id, chipX + 4, dY + 3, 32, 1);
    textRight(ctx, (race.length / 1000).toFixed(1) + " KM", chipX + chipW - 4, dY + 3, 33, 1);
    text(ctx, race.name, chipX + 4, dY + 10, 37, 1);
    const rule = race.id >= total ? (race.unlock === 1 ? "WIN IT" : "TOP " + race.unlock)
               : race.unlock === 1 ? "WIN TO ADVANCE" : "TOP " + race.unlock + " ADVANCE";
    textRight(ctx, rule, chipX + chipW - 4, dY + 10, 38, 1);
    // Career progress bar: how many of the races are open.
    const frac = Math.min(1, open / total);
    const barW = chipW - 8;
    rect(ctx, chipX + 4, dY + dH - 4, barW, 2, 36);
    rect(ctx, chipX + 4, dY + dH - 4, Math.max(1, (barW * frac) | 0), 2, 33);
  }

  // ── "TAP TO START" — the primary action, pinned above the control hints ──
  neonPlate(ctx, 8, T_START_Y, W - 16, 16, 33, 32);
  const promptIdx = (Math.floor(t / 400) % 2 === 0) ? 37 : 33;
  textOutlinedCentered(ctx, "TAP TO START", T_START_Y + 4, promptIdx, 41, 2);

  // ── Control hints — two tight lines (was three; the screen needed the room) ──
  textCentered(ctx, "TAP SIDES OR ARROWS TO STEER", T_HINT1_Y, 38, 1);
  // The second line alternates: how to fill the nitro, and how to spend it.
  textCentered(ctx, Math.floor(t / 2600) % 2 === 0 ? "NEAR MISSES + DRAFTING FILL NITRO" : "HOLD BOTH SIDES TO USE NITRO",
    T_HINT2_Y, 33, 1);
}

// The count sits in the open road ABOVE the grid, so the cars lined up beside
// you stay in view.
export const COUNTDOWN_CY = (H * 0.27) | 0;
export function drawCountdown(ctx, label) {
  const cy = COUNTDOWN_CY;
  const go = label === "GO!";
  // Dark banner across the middle — world stays visible above and below.
  rect(ctx, 0, cy - 30, W, 60, 34);
  rect(ctx, 0, cy - 30, W, 2, 33);
  rect(ctx, 0, cy + 28, W, 2, 32);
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
// On the grid (`startTip`) it also says how to get a PERFECT START.
export function drawSteerHints(ctx, vis = 1, startTip = false) {
  drawSteerZones(ctx, { leftLit: true, rightLit: true, pulse: true, vis, tint: false });
  if (vis < 0.4) return;
  labelCentered(ctx, "HOLD BOTH: NITRO", W / 2, COUNTDOWN_CY + 35, 13);
  if (startTip) labelCentered(ctx, "TAP ON GO!", W / 2, COUNTDOWN_CY + 43, 5);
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
//
// THE TITLE CARD (2026-12-17): the plate is bevelled and carries the zone's
// emblem in a little recessed window: the skyline, the tunnel mouth with its
// far light, a palm against the sunset, the bridge's tower and cables. The
// same 11 rows as the old plate, so nothing under it moves.
const ZONE_EMBLEMS = (() => {
  const em = (face, key, rows) => ({ face, spr: rows.map((r) => [...r].map((ch) => (ch === "." ? -1 : key[ch]))) });
  return {
    CITY: em(28, { T: 38, d: 34, y: 5, r: 6 },
      ["....r..", "...TT..", "TT.TT..", "Td.TdTT", "TTTTTTd", "dTyTTyT", "TTTdTTT"]),
    TUNNEL: em(23, { s: 2, g: 3, o: 0, y: 5, a: 44 },
      [".gsssg.", ".sooos.", "sooooos", "sooyoos", "sooooos", "sooaoos", "saayaas"]),
    COAST: em(31, { f: 54, l: 55, t: 19, y: 5, o: 9, w: 13, b: 16 },
      [".lfl...", "f.t.f..", "..t....", "..t..yy", "..t.yyy", "wwtwowo", "bbbbbbb"]),
    BRIDGE: em(49, { s: 1, c: 2, d: 3, y: 5, b: 16, w: 13 },
      ["...s...", "..csc..", ".c.s.c.", "c..s..c", "...s...", "ydydydy", "bwbbbwb"]),
  };
})();
export const ZONE_EMBLEM_NAMES = Object.keys(ZONE_EMBLEMS);
export function zoneEmblem(name) { return ZONE_EMBLEMS[name] || null; }

export function drawBiomeBanner(ctx, name, timer, low = false) {
  if (timer <= 0 || !name) return;
  const f = Math.max(0, Math.min(1, timer / 2));
  // Blink out over the last third instead of a true alpha fade (flat palette).
  if (f < 0.35 && Math.floor(performance.now() / 90) % 2 === 0) return;
  const em = ZONE_EMBLEMS[name];
  const y = low ? 42 : 16;
  const tw = name.length * 4 - 1, lead = em ? 12 : 0;
  const cw = 3 + lead + tw + 3;
  const x = ((W - cw) / 2) | 0;
  rect(ctx, x, y - 2, cw, 11, 34);                   // dark glass plate
  rect(ctx, x, y - 2, cw, 1, 33);                    // neon top/bottom trim
  rect(ctx, x, y + 8, cw, 1, 32);
  rect(ctx, x, y - 1, 1, 9, 36);                     // bevel: the lit left edge,
  rect(ctx, x + cw - 1, y - 1, 1, 9, 0);             // the shaded right one
  if (em) {
    bevelWell(ctx, x + 2, y - 1, 9, 9, em.face);     // the emblem's window
    drawSprite(ctx, em.spr, x + 3, y);
  }
  textOutlined(ctx, name, x + 3 + lead, y + 1, 42, 34, 1);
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

// ── BEVELS ── 1 px of light on the top and left edges and 1 px of shadow on
// the bottom and right: a raised plate, or the other way round, a recessed
// well (the gauges sit in these). The 16-bit moulded-panel look, in the
// theme's indigos. Static.
export const BEVEL = { face: 28, hi: 36, lo: 0, well: 34 };
export function bevelPlate(ctx, x, y, w, h, face = BEVEL.face, hi = BEVEL.hi, lo = BEVEL.lo) {
  rect(ctx, x, y, w, h, face);
  rect(ctx, x, y, w, 1, hi);
  rect(ctx, x, y, 1, h, hi);
  rect(ctx, x, y + h - 1, w, 1, lo);
  rect(ctx, x + w - 1, y, 1, h, lo);
}
export function bevelWell(ctx, x, y, w, h, face = BEVEL.well) {
  bevelPlate(ctx, x, y, w, h, face, BEVEL.lo, BEVEL.hi);
}
// The bottom panel's four gauge wells: speed | race clock | lives | nitro.
export const HUD_WELLS = [[2, 45], [51, 36], [91, 34], [128, 30]];

// The speed readout's colour, by how fast you're going: white off the line,
// warming through pale yellow and gold to orange flat out; a boost reads past
// the top in nitrous blue.
export function speedIdx(kmh, topKmh) {
  if (kmh > topKmh) return 13;
  if (kmh >= topKmh - 15) return 9;
  if (kmh >= topKmh * 0.75) return 5;
  if (kmh >= topKmh * 0.5) return 21;
  return 1;
}

// d: { place, total, gap, lead, pct, time, speed, lives, nitro, boostFrac,
//      ready, draft, field: [{ p (0..1 progress), swatch, isPlayer }] }
export function drawRaceHud(ctx, d) {
  const t = performance.now();
  // ── Top strip: place, gap to the car ahead (or your lead), % complete ──
  // A raised plate (bevelled).
  bevelPlate(ctx, -1, 0, W + 2, 9);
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
  bevelWell(ctx, x0 - 2, y - 1, x1 - x0 + 4, 6);           // a recessed slot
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

  // ── Bottom panel: speed | race clock | lives | nitro, each in its well ──
  const panelTop = H - 22;
  rect(ctx, 0, panelTop, W, 22, 28);
  rect(ctx, 0, panelTop, W, 1, 33);
  rect(ctx, 0, panelTop + 1, W, 1, 36);
  rect(ctx, 0, H - 1, W, 1, 0);
  for (const [wx, ww] of HUD_WELLS) bevelWell(ctx, wx, panelTop + 4, ww, 17);
  // Speed, coloured by how fast you're going (speedIdx).
  drawSprite(ctx, ICN_SPEED, 4, panelTop + 7);
  const topKmh = PHYS.topSpeedKmh || 200;
  const kmh = Math.round(d.speed / PHYS.maxSpeed * topKmh);
  text(ctx, pad(kmh, 3), 14, panelTop + 9, speedIdx(kmh, topKmh));
  text(ctx, "KMH", 14, panelTop + 15, 38);
  // Race clock.
  const clk = raceClock(d.time);
  text(ctx, clk.slice(0, clk.indexOf(".")), 54, panelTop + 9, 1);
  text(ctx, "TIME", 58, panelTop + 15, 38);
  // Lives — on the last one the lone heart beats.
  const livesCount = Math.max(0, d.lives || 0);
  const lastBeat = livesCount === 1 && Math.floor(t / 260) % 2 === 0;
  for (let i = 0; i < 3; i++) {
    const x = 93 + i * 8;
    if (i < livesCount && !(i === 0 && lastBeat)) drawSprite(ctx, ICN_HEART, x, panelTop + 8);
    else rect(ctx, x + 1, panelTop + 9, 5, 4, 0);
  }
  text(ctx, "LIVES", 93, panelTop + 15, 38);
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
    text(ctx, drafting ? "DRAFT" : "NITRO", 133, panelTop + 15, drafting ? 13 : 38);
  }
}

// A rival closing from BEHIND, still below the bottom of the screen: a small
// chevron on the bottom edge at its line, in its colour, so a car about to
// arrive never comes from nowhere. A white tip once it's close. Pinned to the
// edge (no motion of its own beyond following the rival's line).
// marks: [{ sx, swatch, near, blast }] — near 0..1 (1 = right behind you);
// blast: it's charging in on CATCH-UP NITROUS (racers.js), so a flicker of
// nitro blue trails under its chevron.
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
    if (m.blast) {
      rect(ctx, x - 1, y + 3, 3, 1, 16);                                   // nitro blue
      if (Math.floor(performance.now() / 70) % 2 === 0) rect(ctx, x, y + 4, 1, 1, 13);   // flicker tip
    }
  }
}

// A paint-trading contact between two racers: a few sparks at the point they
// touched, gone in a quarter of a second. Pinned to the spot, so no motion of
// its own beyond the sparks. prog: 0 -> 1.
// `big`: a SIDE-SLAM you're in. A white-hot flash where the metal met, and a
// fan of streaks (white, gold, orange) thrown out round it, a little longer.
export function drawBumpSparks(ctx, prog, cx, cy, big = false) {
  if (prog < 0 || prog >= 1) return;
  if (big) {
    if (prog < 0.3) rect(ctx, (cx - 1) | 0, (cy - 1) | 0, 3, 3, 1);
    const spread = 3 + prog * 11;
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5 + 0.3, k = i % 3;
      rect(ctx, (cx + Math.cos(a) * spread) | 0, (cy + Math.sin(a) * spread * 1.3) | 0, k === 0 ? 2 : 1, k === 1 ? 2 : 1, k === 0 ? 1 : k === 1 ? 5 : 9);
    }
    return;
  }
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

// ── THE PODIUM (2026-12-17) ── The results stand in front of the night city:
// the title's skyline at half height on a lower street, the sky glowing down
// to it, and a podium in the street with the top three cars on their steps,
// edged in gold, silver and bronze. The street sits as low as the action bar
// allows (about 70 px up) but always clear of the table above it, and on a
// short screen the city stoops (under half height) so it stays under the
// table too. Static, apart from the stars, a few windows and the winner's glint.
export const PODIUM = { stepW: 16, steps: [{ place: 2, dx: -24, h: 12 }, { place: 1, dx: -8, h: 16 }, { place: 3, dx: 8, h: 9 }] };
export function podiumStreet(textEnd) {
  return Math.min(H - 4, Math.max(H - 70, textEnd + 33));
}
// The city's height scale: half the title's, less if the table sits close.
// The tallest tower is 90 (45 at half) plus its 5-px mast.
export function podiumCityScale(hz, textEnd) {
  return Math.max(0.2, Math.min(0.5, (hz - textEnd - 7) / 90));
}
function drawPodiumScene(ctx, t, hz, rows, k = 0.5) {
  rect(ctx, 0, 0, W, hz, 27);
  for (const [dy, idx] of [[48, 28], [34, 29], [22, 30], [12, 31]]) {
    rect(ctx, 0, hz - dy, W, dy, idx);
    ditherRect(ctx, 0, hz - dy - 2, W, 2, idx, 0, 2);
  }
  for (const st of GO_STARS) {
    if (st.y > hz - 52) continue;                     // the glow washes them out
    const tw = (Math.floor(t / 420) + st.ph) % 6;
    if (tw < 2) continue;
    rect(ctx, st.x, st.y, 1, 1, tw === 2 ? 36 : 38);
  }
  drawSkyline(ctx, t, hz, k);
  rect(ctx, 0, hz, W, H - hz, 34);                    // the street
  rect(ctx, 0, hz, W, 1, 36);
  if (!rows) return;
  for (const { place, dx, h } of PODIUM.steps) {
    const x = 80 + dx, top = hz - h, c = placeIdx(place);
    bevelPlate(ctx, x, top, PODIUM.stepW, h, 36, 38, 34);
    rect(ctx, x, top, PODIUM.stepW, 1, c);            // the step's metal edge
    text(ctx, String(place), x + 7, top + 3, c);
    const r = rows[place - 1];
    const spr = r && (r.isPlayer ? selectedSprite() : r.sprite);
    if (spr) drawSprite(ctx, spr, x + 3, top - spr.length);
    if (place === 1 && r && (Math.floor(t / 250) % 4) === 0) {
      rect(ctx, x + 7, top - 18, 1, 3, 1);            // the winner's glint
      rect(ctx, x + 6, top - 17, 3, 1, 1);
    }
  }
}

export function drawRaceResults(ctx, res, copied = false) {
  const t = performance.now();
  const flash = Math.floor(t / 300) % 2 === 0;
  if (!res) { drawPodiumScene(ctx, t, H - 70, null); return; }
  const rowH = 9;
  const bl = boardLine(res.board, flash);
  const totalH = 22 + 4 + 20 + 10 + 10 + (bl ? 10 : 0) + rowH * res.rows.length + 6 + 12 + 10 + (res.daily ? 10 : 0);
  let y = Math.max(4, ((H * 0.66 - totalH) / 2) | 0);
  const hz = podiumStreet(y + totalH);
  drawPodiumScene(ctx, t, hz, res.rows, podiumCityScale(hz, y + totalH));

  // Banner — a neon sign: FINISHED in cyan, DNF in magenta.
  const dnf = !res.place;
  const word = dnf ? "DNF" : "FINISHED";
  rect(ctx, 0, y, W, 22, 28);
  rect(ctx, 0, y, W, 2, dnf ? 32 : 33);
  rect(ctx, 0, y + 20, W, 2, dnf ? 32 : 33);
  neonText(ctx, word, ((W - (word.length * 8 - 2)) / 2) | 0, y + 6, 2, dnf ? 32 : 33, dnf ? 31 : 41, dnf ? 43 : 42);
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
    if (r.isPlayer) rect(ctx, 8, y - 2, W - 16, rowH, 29);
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
    if (y < H - 26) textOutlinedCentered(ctx, "TAP TO RETRY", y, flash ? 37 : 33, 34, 1);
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
  if (y < H - 26) textOutlinedCentered(ctx, "TAP TO RETRY", y, flash ? 37 : 33, 34, 1);
}

// Headless verification of the gameplay-feel / graphics pass.
//
// Everything new here is DRAWING, which is the hardest thing to test in this
// repo — so instead of eyeballing, this stubs a canvas that RECORDS every
// fillRect with the palette colour that was set, and asserts against the record.
// That catches the failure modes that actually matter: a light drawn in the
// wrong place, a seam off the lane boundary, an effect that never paints at all,
// and anything painting outside the play area into the HUD strips.
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");   // the repo root
// Seeded: the night-lamp fixtures are built from random traffic, and unseeded
// they flaked (a far lamp inside the top HUD strip, or no wrong-way car at all).
{ let a = 20260927; Math.random = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const imp = (r) => import(pathToFileURL(path.join(ROOT, r)).href);

// ── Canvas stub ──────────────────────────────────────────────────────────────
let REC = [];
function makeCtx() {
  return {
    _fill: "#000000",
    set fillStyle(v) { this._fill = v; },
    get fillStyle() { return this._fill; },
    imageSmoothingEnabled: false,
    fillRect(x, y, w, h) { REC.push({ x, y, w, h, c: this._fill }); },
    drawImage(img, dx, dy, dw, dh) { REC.push({ x: dx, y: dy, w: dw, h: dh, c: "IMG" }); },
    getContext() { return makeCtx(); },
  };
}
// The offscreen canvas drawSpriteNN() bakes each sprite into is NOT the screen:
// give it a ctx that does not record, or the first blit of any sprite looks like
// a hundred extra screen draws and every count-based assertion is nonsense.
function makeSilentCtx() {
  return { fillStyle: "#000", imageSmoothingEnabled: false, fillRect() {}, drawImage() {}, getContext() { return makeSilentCtx(); } };
}
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => makeSilentCtx() }) };
globalThis.performance = globalThis.performance || { now: () => 0 };
// A fixed, deterministic clock so blinking effects are sampled in a known phase.
let CLOCK = 0;
globalThis.performance.now = () => CLOCK;

const { PALETTE, W, H, PHYS, RACE, PLAYER_Y } = await imp("src/config.js");
const road = await imp("src/road.js");
const traffic = await imp("src/entities/traffic.js");
const player = await imp("src/entities/player.js");
const hud = await imp("src/hud.js");
const { MAPS } = await imp("src/maps.js");

const map = MAPS.city;
const ctx = makeCtx();
const R = [];
const add = (label, pass, detail = "") => R.push([label, pass, detail]);
const idxOf = (hex) => PALETTE.indexOf(hex);
const reset = () => { REC = []; };
// Distinct 1px-wide full-height columns painted in `idx`, as x positions.
const columns = (idx) => {
  const hex = PALETTE[idx];
  const xs = new Set();
  for (const r of REC) if (r.c === hex && r.w === 1 && r.h === H) xs.add(r.x);
  return [...xs].sort((a, b) => a - b);
};

// ══════════════════════════════════════════════════════════════════════════════
// A. LANE SEAMS — on the real lane boundaries, at every speed, no dash left
// ══════════════════════════════════════════════════════════════════════════════
const LANES = 5;
const laneW = (map.roadHalfWidth * 2) / LANES;
const cx = W / 2 + map.biasX;
// Boundaries traffic.js spawns against: laneToX centres are at ±0.5/±1.5 laneW,
// so the dividers between them are exactly these four x's.
const wantSeams = [-1.5, -0.5, 0.5, 1.5].map((k) => (cx + k * laneW) | 0);

for (const kmh of [40, 100, 150, 200]) {
  reset();
  const speed = PHYS.maxSpeed * (kmh / PHYS.topSpeedKmh);
  road.drawRoad(ctx, map, 1234.5, speed, road.BIOMES[0], false);
  const seams = columns(2);
  add(`lane seams present and correct at ${kmh} km/h`,
    wantSeams.every((x) => seams.includes(x)),
    `got ${JSON.stringify(seams)} want ${JSON.stringify(wantSeams)}`);
}

// The seams must be IDENTICAL whatever z is — that is the whole no-optic-flow
// claim. A dash would move; a solid line cannot.
{
  const snap = (z) => { reset(); road.drawRoad(ctx, map, z, PHYS.maxSpeed, road.BIOMES[0], false); return JSON.stringify(columns(2)); };
  add("seams are z-invariant (zero optic flow)",
    snap(0) === snap(37.3) && snap(0) === snap(9999.7), snap(0));
}

// The old centre dash ran down the middle of the CENTRE LANE. Nothing may be
// painted there any more, or the seams read as a five-lane road with a line
// down one of its lanes.
{
  reset();
  road.drawRoad(ctx, map, 50, PHYS.maxSpeed * 0.3, road.BIOMES[0], false);   // slow: dash era
  const onCentre = REC.filter(r => r.c === PALETTE[2] && r.x === (cx | 0) && r.w <= 3 && r.h < H);
  add("no dash is drawn down the centre lane any more", onCentre.length === 0, `${onCentre.length} marks`);
}

// Build a traffic system with a known car in view, then light it up.
function sysWithCars() {
  const s = traffic.makeTrafficSystem({ rowGapZ: 40 });
  s.densityMul = 1.2;
  let z = 0;
  for (let i = 0; i < 240; i++) { z += PHYS.maxSpeed / 60; traffic.updateTraffic(s, 1 / 60, z, map, {}, 0, true); }
  return { s, z };
}
{
  const { s, z } = sysWithCars();
  const live = s.list.filter(c => !c.smashed && c.z - z < 100 && c.z - z > -20);
  add("test fixture actually has cars in view", live.length > 0, `${live.length}`);

  reset(); traffic.drawNightLights(ctx, s, map, z, 0, { dark: 0, on: false, since: 99 });
  add("no lamps in daylight", REC.length === 0, `${REC.length} draws`);

  reset(); traffic.drawNightLights(ctx, s, map, z, 0, { dark: 0.15, on: false, since: 99 });
  add("no lamps at dusk (below the 0.25 gate)", REC.length === 0, `${REC.length} draws`);

  reset(); traffic.drawNightLights(ctx, s, map, z, 0, { dark: 1, on: true, since: 5 });
  const lamps = REC.length;
  add("lamps burn at deepest night", lamps > 0, `${lamps} draws`);
  // Tail lamps are orange (9) / bloom gold (5); wrong-way heads are white (1).
  const cols = new Set(REC.map(r => r.c));
  add("tail lamps use the taillight orange", cols.has(PALETTE[9]), [...cols].join(","));
  // Every lamp sits ON its own car: inside the sprite rectangle of a car that
  // is actually there. (This used to assert "nothing in the top HUD strip",
  // which is only true while no car happens to be within ~2.5 m of the
  // horizon; a car there is drawn under the opaque score bar with its lamps,
  // correctly. It flaked whenever the random layout put one there.) The
  // bottom overhang is fine: a car half off the lower edge is clipped by the
  // canvas, exactly as drawTraffic already allows.
  const boxes = s.list.filter(c => !c.smashed).map(c => {
    const p = road.project(map, z, 0, c);
    if (!p) return null;
    const hw = c.skin.w * c.skin.scale / 2, hh = c.skin.h * c.skin.scale / 2;
    return { x0: Math.round(p.sx - hw), y0: Math.round(p.sy - hh), w: c.skin.w, h: c.skin.h };
  }).filter(Boolean);
  // (Their GLOW, translucent, is checked separately below.)
  const isGlow = (r) => String(r.c).startsWith("rgba(");
  const lampDraws = REC.filter(r => !isGlow(r));
  const stray = lampDraws.filter(r => !boxes.some(b => r.x >= b.x0 && r.x + r.w <= b.x0 + b.w && r.y >= b.y0 && r.y + r.h <= b.y0 + b.h + 1));
  add("every lamp sits on its own car (none stray, none off the sides)",
    lampDraws.length > 0 && stray.length === 0 && lampDraws.every(r => r.x > -12 && r.x < W + 12), JSON.stringify(stray.slice(0, 3)));
  // After dark the lamps glow (a halo round each) and each car's headlights
  // throw a short wash up the road (a wrong-way car's down it, at you): all of
  // it stays with its own car, a few px either side, the throw at most 10 rows
  // ahead of its nose (14 behind a wrong-way car).
  const glows = REC.filter(isGlow);
  const loose = glows.filter(r => !boxes.some(b => r.x >= b.x0 - 6 && r.x + r.w <= b.x0 + b.w + 6 && r.y >= b.y0 - 10 && r.y + r.h <= b.y0 + b.h + 14));
  add("...and their glow stays with its car (halos, the short throw of headlight)",
    glows.length > 0 && loose.length === 0, `${glows.length} glow fills, loose: ${JSON.stringify(loose.slice(0, 2))}`);

  // A smashed car has no engine and must go dark.
  const s2 = JSON.parse(JSON.stringify({ list: s.list.map(c => ({ ...c, smashed: true })) }));
  s2.list.forEach((c, i) => { c.skin = s.list[i].skin; });
  reset(); traffic.drawNightLights(ctx, s2, map, z, 0, { dark: 1, on: true, since: 5 });
  add("smashed cars show no lights", REC.length === 0, `${REC.length} draws`);
}

// ══════════════════════════════════════════════════════════════════════════════
// D. CRASH FX — paints for its whole life, inside the play area, then stops
// ══════════════════════════════════════════════════════════════════════════════
{
  let everEmpty = false, outside = 0;
  for (let i = 0; i <= 20; i++) {
    const prog = i / 20;
    reset(); hud.drawCrashImpact(ctx, prog, (W / 2) | 0, PLAYER_Y);
    if (prog > 0 && prog < 1 && REC.length === 0) everEmpty = true;
  }
  add("the impact burst paints across its whole life", !everEmpty);

  reset(); hud.drawCrashImpact(ctx, 0, (W / 2) | 0, PLAYER_Y);
  const before = REC.length;
  reset(); hud.drawCrashImpact(ctx, 1, (W / 2) | 0, PLAYER_Y);
  // prog 0 is the impact frame the crash hit-stop HOLDS — it must paint.
  add("the burst paints on the impact frame (0) and is silent at 1", before > 0 && REC.length === 0);

  reset(); hud.drawCrashFlash(ctx, 0.2);
  const fl = REC.slice();
  add("crash flash covers the play area", fl.length > 200, `${fl.length} cells`);
  add("crash flash stays out of both HUD strips",
    fl.every(r => r.y >= 9 && r.y + r.h <= H - 24), "");
  add("crash flash is RED (6/7), not the white zone pop",
    new Set(fl.map(r => r.c)).size === 1 && (fl[0].c === PALETTE[6] || fl[0].c === PALETTE[7]), fl[0].c);

  reset(); hud.drawCrashFlash(ctx, 0);
  const a = REC.length; reset(); hud.drawCrashFlash(ctx, 1);
  add("crash flash paints on the freeze frame (0) and is silent at 1", a > 200 && REC.length === 0);
}

// ══════════════════════════════════════════════════════════════════════════════
// E. THE NITRO CELL — fills, strobes READY, drains while it burns, never red
// ══════════════════════════════════════════════════════════════════════════════
{
  const base = { place: 3, total: 6, gap: 1.2, lead: false, pct: 0.4, time: 61.5, speed: PHYS.maxSpeed,
    lives: 3, nitro: 0, boostFrac: 0, ready: false, draft: 0,
    field: [{ p: 0.4, swatch: 6, isPlayer: true }, { p: 0.42, swatch: 16, isPlayer: false }] };
  const cellY = H - 22 + 8;                                   // the nitro bar's row
  const bar = (d) => {
    reset(); hud.drawRaceHud(ctx, { ...base, ...d });
    const fills = REC.filter(r => r.y === cellY && r.h === 4 && r.x === 130 && r.c !== PALETTE[23]);
    return fills.length ? Math.max(...fills.map(r => r.w)) : 0;
  };
  const widths = [0, 0.25, 0.5, 0.9].map(n => bar({ nitro: n }));
  add("the nitro bar fills with the bar's level", widths[0] === 0 && widths.every((w, i) => i === 0 || w > widths[i - 1]) && widths[3] < 26, widths.join(" < "));
  const colsAt = (d, clock) => { CLOCK = clock; reset(); hud.drawRaceHud(ctx, { ...base, ...d }); return new Set(REC.filter(r => r.y === cellY && r.h === 4).map(r => r.c)); };
  add("full: the bar strobes white / pale blue at both phases",
    colsAt({ nitro: 1, ready: true }, 0).has(PALETTE[1]) && colsAt({ nitro: 1, ready: true }, 110).has(PALETTE[13]), "");
  const drain = [1, 0.6, 0.2].map(f => bar({ boostFrac: f }));
  add("burning: it drains with the boost", drain[0] > drain[1] && drain[1] > drain[2] && drain[2] > 0, drain.join(" > "));
  let red = false;
  for (const d of [{ nitro: 0.5 }, { nitro: 1, ready: true }, { boostFrac: 0.3 }]) for (const c of [0, 90, 110]) if (colsAt(d, c).has(PALETTE[6])) red = true;
  add("no red anywhere in the nitro cell", !red);
  CLOCK = 0;
  // The race strip: place, % complete, everyone on the progress bar.
  reset(); hud.drawRaceHud(ctx, base);
  const stripDots = REC.filter(r => r.y === hud.PROGRESS.y && r.h === 4 && r.w === 2);
  add("the progress bar shows every racer (rival in its colour, you in white)",
    stripDots.some(r => r.c === PALETTE[16]) && stripDots.some(r => r.c === PALETTE[1]), JSON.stringify(stripDots.slice(0, 3)));
  add("the progress bar stays clear of the pause and sound buttons",
    REC.filter(r => r.y >= 9 && r.y <= 15 && r.h <= 6).every(r => r.x >= hud.PROGRESS.x0 - 2 && r.x + r.w <= hud.PROGRESS.x1 + 2));
}

// ══════════════════════════════════════════════════════════════════════════════
// F. PLAYER EXTRAS — fence sparks and the nitrous flames
// ══════════════════════════════════════════════════════════════════════════════
{
  const p = player.makePlayer();
  p.speed = PHYS.maxSpeed; p.x = 0;
  // A spark is the only 2x1 gold/white rect drawPlayer emits (the nitrous
  // flames are 1px wide). Match on that shape rather
  // than on "outside the car" — the spark deliberately STRADDLES the car's
  // outline column so it contrasts against every biome's edge strip.
  const sparks = () => REC.filter(r => r.w === 2 && r.h === 1
                                    && (r.c === PALETTE[5] || r.c === PALETTE[1]));
  reset(); player.drawPlayer(ctx, p, map);
  add("no sparks when clear of the fence", sparks().length === 0, `${sparks().length}`);

  p.edgeContact = 1; p.x = map.roadHalfWidth - PHYS.carHalfWidth;
  let sparkFrames = 0, sideOk = true;
  for (let k = 0; k < 12; k++) {
    CLOCK = k * 40; reset(); player.drawPlayer(ctx, p, map);
    const s = sparks();
    if (s.length) sparkFrames++;
    if (s.some(r => r.x < (W / 2 + map.biasX + p.x))) sideOk = false;   // must be on the CONTACT side
    if (s.some(r => r.y <= PLAYER_Y - 8 || r.y >= PLAYER_Y + 10)) sideOk = false;  // ...and alongside the car
  }
  add("fence scraping throws sparks", sparkFrames >= 10, `${sparkFrames}/12 frames`);
  add("sparks fly off the contact side only", sideOk);
  CLOCK = 0; p.edgeContact = 0; p.x = 0;

  // NITROUS flames: only while boosting, nitrous blue (not fire orange), behind
  // the car; and no aura ring round it any more (it signalled invincibility).
  // (Since the visual overhaul's phase 3 the flames are hand-pixelled frames,
  // blitted: verify_look H1/H2 check the art; here, when and where.)
  const draw = (boost) => { p.boost = boost; p.invuln = 0; reset(); player.drawPlayer(ctx, p, map); return REC.slice(); };
  const off = draw(0), on = draw(3);
  const FR = player.NITRO_FRAMES, inks = new Set(FR.flat(2).filter(v => v >= 0));
  const flames = (L) => L.filter(r => r.c === "IMG" && r.w === FR[0][0].length && r.h === FR[0].length);
  const fills = (L) => L.filter(r => r.c !== "IMG");
  add("no flames without a boost", flames(off).length === 0 && fills(off).length === 0, `${flames(off).length} flames, ${fills(off).length} fills`);
  add("boosting: blue nitrous flames, behind the car",
    flames(on).length === 2 && flames(on).every(r => r.y > PLAYER_Y + 4) && inks.has(16) && inks.has(13) && !inks.has(9),
    JSON.stringify(flames(on)) + " inks " + [...inks]);
  add("no aura ring around the car", !fills(on).some(r => r.y < PLAYER_Y - 8));
  p.boost = 0; CLOCK = 0;
}

// ══════════════════════════════════════════════════════════════════════════════
// G. BRAKE LIGHTS — a signal, not decoration
// ══════════════════════════════════════════════════════════════════════════════
{
  const { s, z } = sysWithCars();
  const vis = s.list.filter(c => !c.smashed && !c.oncoming && c.z - z < 100 && c.z - z > -20);
  const brakeRed = PALETTE[6];
  // Force one visible car to brake and confirm its lamps light.
  const target = vis[0];
  const was = target.speed;
  target.speed = target.cruise * 0.5;
  reset(); traffic.drawTraffic(ctx, s, map, z, 0);
  const lit = REC.filter(r => r.c === brakeRed && r.w === 2 && r.h === 2).length;
  add("a braking car shows brake lights", lit >= 2, `${lit} lamps`);

  // ...and a car at cruise does not. (Others in the fixture may genuinely be
  // braking, so count only the delta attributable to this car.)
  target.speed = target.cruise;
  reset(); traffic.drawTraffic(ctx, s, map, z, 0);
  const unlit = REC.filter(r => r.c === brakeRed && r.w === 2 && r.h === 2).length;
  add("releasing the brake puts the lamps out", unlit === lit - 2, `${unlit} vs ${lit}`);
  target.speed = was;

  // Wrong-way cars have cruise === null and must never brake-light (that would
  // read as a car slowing when it is closing on you at double speed).
  const onc = s.list.filter(c => c.oncoming);
  add("fixture includes wrong-way cars", onc.length > 0, `${onc.length}`);
  onc.forEach(c => { c.speed = -1; });
  reset(); traffic.drawTraffic(ctx, s, map, z, 0);
  const after = REC.filter(r => r.c === brakeRed && r.w === 2 && r.h === 2).length;
  add("wrong-way cars never show brake lights", after === lit - 2, `${after} vs ${lit - 2}`);

  // The NIGHT pass paints over the day-time brake lamps (it runs after the
  // tint), so it has to carry the brake colour itself or the signal goes out in
  // the dark — which is exactly where it matters most.
  target.speed = target.cruise * 0.5;
  reset(); traffic.drawNightLights(ctx, s, map, z, 0, { dark: 1, on: true, since: 5 });
  const nightRed = REC.filter(r => r.c === brakeRed && r.w === 2 && r.h === 2).length;
  add("brake red survives the night lamp pass", nightRed >= 2, `${nightRed}`);
  // ...and a cruising car still shows plain tail orange at night.
  target.speed = target.cruise;
  reset(); traffic.drawNightLights(ctx, s, map, z, 0, { dark: 1, on: true, since: 5 });
  const nightRed2 = REC.filter(r => r.c === brakeRed && r.w === 2 && r.h === 2).length;
  add("a cruising car shows orange, not brake red, at night", nightRed2 === nightRed - 2,
    `${nightRed2} vs ${nightRed - 2}`);
  target.speed = was;
}

// ══════════════════════════════════════════════════════════════════════════════
// H. EVERY SCREEN SPEAKS THE PIXEL FONT — nothing falls back to "?"
// ══════════════════════════════════════════════════════════════════════════════
// A character the 3x5 font lacks prints as "?", which reads as a bug (the race
// card once said "TOP 3 ? NEXT"). Render every screen in its variants and
// assert nothing fell back.
{
  const render = await imp("src/render.js");
  const { RACES } = await imp("src/career.js");
  const { BIOMES } = road;
  // The title screen clips its logo shine — calls the recorder doesn't have.
  const loose = new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => loose), set: (o, k, v) => { o[k] = v; return true; } });
  render.MISSING_GLYPHS.clear();
  const best = {};
  RACES.forEach((r, i) => { best[r.id] = { place: 1 + (i % 6), time: 180 + i * 7.31 }; });
  for (const career of [{ unlocked: 1, selected: 1, best: {} }, { unlocked: RACES.length, selected: RACES.length, best }])
    for (const race of RACES) for (const clock of [0, 1000]) {
      CLOCK = clock;
      hud.drawTitleScreen(loose, { name: "PLAYER1", career, race, races: RACES.length });
    }
  const hudBase = { place: 1, total: 6, gap: 0, lead: true, pct: 0, time: 0, speed: 0, lives: 3, nitro: 0, boostFrac: 0,
    ready: false, draft: 0, field: [{ p: 0, swatch: 6, isPlayer: true }] };
  for (const d of [{}, { lead: false, place: 6, gap: 75.3, pct: 0.999, time: 599.99, speed: PHYS.maxSpeed * 1.2, lives: 1 },
    { nitro: 1, ready: true }, { boostFrac: 0.5 }, { draft: 0.8, nitro: 0.4 }, { lives: 0, pct: 1 }])
    for (const clock of [0, 110]) { CLOCK = clock; hud.drawRaceHud(loose, { ...hudBase, ...d }); }
  const rows = [{ name: "PLAYER1", time: 185.2, isPlayer: true, swatch: 6 }, { name: "JADE", time: 186.4, isPlayer: false, swatch: 11 },
    { name: "PHANTOM", time: Infinity, isPlayer: false, swatch: 4 }];
  const resBase = { raceId: 1, raceName: RACES[0].name, rows, place: 1, time: 185.2, newBest: true, unlockedNext: 2, nextId: 2,
    need: 3, lastRace: false };
  const last = RACES[RACES.length - 1];
  const variants = [{}, { place: 4, newBest: false, unlockedNext: null, nextId: null }, { place: null, unlockedNext: null, nextId: null },
    { raceId: last.id, raceName: last.name, lastRace: true, unlockedNext: null, nextId: null },
    { raceId: last.id, raceName: last.name, place: 3, lastRace: true, unlockedNext: null, nextId: null, need: 1 }];
  for (const r of RACES) variants.push({ raceId: r.id, raceName: r.name, place: 5, unlockedNext: null, nextId: null, need: r.unlock,
    lastRace: r.id === last.id });
  for (const v of variants) for (const clock of [0, 300]) { CLOCK = clock; hud.drawRaceResults(loose, { ...resBase, ...v }); }
  for (let p = 1; p <= 6; p++) hud.drawShieldMsg(loose, p === 1 ? "YOU WIN!" : hud.placeWord(p) + " PLACE", p <= 3);
  for (const b of BIOMES) hud.drawBiomeBanner(loose, b.name, 1, true);
  for (const l of ["3", "2", "1", "GO!"]) hud.drawCountdown(loose, l);
  hud.drawPaused(loose);
  CLOCK = 0;
  add("every screen prints only characters the pixel font has (no '?' fallbacks)",
    render.MISSING_GLYPHS.size === 0, "missing: " + [...render.MISSING_GLYPHS].map(c => JSON.stringify(c)).join(" "));
}

// ══════════════════════════════════════════════════════════════════════════════
console.log("");
let ok = true;
for (const [l, p, d] of R) { if (!p) ok = false; console.log(`   ${p ? "PASS" : "FAIL"}  ${l}${p || !d ? "" : "   [" + d + "]"}`); }
console.log("\n" + (ok ? "=== FEEL PASS CLEAN ===" : "=== PROBLEMS ==="));
process.exit(ok ? 0 : 1);

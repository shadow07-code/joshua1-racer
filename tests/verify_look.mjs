// The LOOK pass, asserted against recorded draws: cast shadows that agree with
// the light, wheel-path wear on the asphalt, a horizon haze that fades instead
// of dithering, exhaust that reads as air rather than debris, and a neon
// title whose road stays still. F (2026-12-17): the roadside props; G: the
// lights after dark; H: the effects on and round your car; I: the HUD and
// screens (speed colour, bevels, zone title cards, the podium); J: one name.
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");   // the repo root
const imp = (r) => import(pathToFileURL(path.join(ROOT, r)).href);

// ── Canvas stubs ─────────────────────────────────────────────────────────────
// The screen records every fill and blit, with the globalAlpha in force. The
// offscreen bake canvases record which cells were filled (and in what), so a
// shadow can be checked against the sprite it was baked from.
let REC = [];
function makeCtx() {
  return { _f: "#000", globalAlpha: 1, imageSmoothingEnabled: false,
    set fillStyle(v) { this._f = v; }, get fillStyle() { return this._f; },
    fillRect(x, y, w, h) { REC.push({ x, y, w, h, c: this._f, a: this.globalAlpha }); },
    drawImage(img, x, y, w, h) { REC.push({ x, y, w, h, c: "IMG", a: this.globalAlpha, img }); } };
}
function bakeCanvas() {
  const cv = { width: 0, height: 0, cells: new Set(), fills: new Set() };
  cv.getContext = () => ({ _f: "", imageSmoothingEnabled: false,
    set fillStyle(v) { this._f = v; }, get fillStyle() { return this._f; },
    fillRect(x, y) { cv.cells.add(x + "," + y); cv.fills.add(this._f); }, drawImage() {} });
  return cv;
}
globalThis.document = { createElement: () => bakeCanvas() };
let CLOCK = 1000;
globalThis.performance.now = () => CLOCK;

const { W, H, PHYS, PLAYER_Y, PALETTE } = await imp("src/config.js");
const render = await imp("src/render.js");
const road = await imp("src/road.js");
const traffic = await imp("src/entities/traffic.js");
const player = await imp("src/entities/player.js");
const smoke = await imp("src/entities/smoke.js");
const { TRAFFIC_SKINS } = await imp("src/sprites.js");
const { MAPS } = await imp("src/maps.js");
const map = MAPS.city, ctx = makeCtx();
const R = [], add = (l, p, d = "") => R.push([l, !!p, d]);
const reset = () => { REC = []; };
const alphaOf = (c) => { const m = /rgba\([^)]*,\s*([\d.]+)\)$/.exec(c); return m ? +m[1] : 1; };
const cellsOf = (spr) => { const s = new Set(); spr.forEach((row, y) => row.forEach((v, x) => { if (v >= 0) s.add(x + "," + y); })); return s; };
const sameSet = (a, b) => a.size === b.size && [...a].every((k) => b.has(k));

// ══ A. CAST SHADOWS ══════════════════════════════════════════════════════════
{
  const day = road.sunShadow(road.BIOMES[0], { dark: 0 });
  const night = road.sunShadow(road.BIOMES[0], { dark: 1 });
  const tunnel = road.sunShadow(road.BIOMES[1], { dark: 0 });
  add("A1 by day the shadow falls right and back (light top-left, like the paintwork)",
    day.ox > 0 && day.oy > 0 && day.alpha > 0 && day.alpha < 0.5, JSON.stringify(day));
  add("A2 night fades it without moving it (no jump at dusk)",
    night.ox === day.ox && night.oy === day.oy && night.alpha < day.alpha && night.alpha > 0, JSON.stringify(night));
  let mono = true, prev = 9;
  for (let d = 0; d <= 1.0001; d += 0.05) { const a = road.sunShadow(road.BIOMES[0], { dark: d }).alpha; if (a > prev + 1e-9) mono = false; prev = a; }
  add("A3 ...and fades steadily as it darkens", mono);
  add("A4 in the tunnel (ceiling lights) it tucks under the car as a contact shadow",
    tunnel.ox === 0 && tunnel.oy >= 1 && tunnel.oy < day.oy && tunnel.alpha > 0, JSON.stringify(tunnel));

  // A road of hand-placed cars, one per lane, plus a wrong-way car.
  Object.assign(render.SUN, day);
  const sys = traffic.makeTrafficSystem();
  const z0 = 1000;
  sys.list = [0, 1, 2, 3, 4].map((lane, i) => ({
    skin: TRAFFIC_SKINS[(i * 3) % TRAFFIC_SKINS.length], z: z0 + 20 + i * 9,
    x: -map.roadHalfWidth + (map.roadHalfWidth * 2 / 5) * (lane + 0.5), laneIdx: lane,
    speed: 15, cruise: 15, passed: false, nearMissed: false, driftVx: 0, pendingDriftVx: 0, signalT: 0, sigPhase: 0, closingVx: 0,
  }));
  reset(); traffic.drawTraffic(ctx, sys, map, z0, 0);
  const imgs = REC.filter((r) => r.c === "IMG");
  const shadows = imgs.filter((r) => r.a < 1), bodies = imgs.filter((r) => r.a === 1);
  add("A5 every car casts exactly one shadow", shadows.length === sys.list.length && bodies.length === sys.list.length,
    `${shadows.length} shadows, ${bodies.length} bodies, ${sys.list.length} cars`);
  let paired = 0, order = true, silhouette = true, black = true;
  for (const b of bodies) {
    const s = shadows.find((q) => q.x === b.x + day.ox && q.y === b.y + day.oy && q.w === b.w && q.h === b.h);
    if (s) paired++;
    if (s && REC.indexOf(s) > REC.indexOf(b)) order = false;
    if (s && !sameSet(s.img.cells, cellsOf(sys.list.find((c) => c.skin.spr && sameSet(cellsOf(c.skin.spr), s.img.cells))?.skin.spr || [[]]))) silhouette = false;
    if (s && !(s.img.fills.size === 1 && s.img.fills.has("#000000"))) black = false;
  }
  add("A6 each shadow is offset from its own car by exactly SUN, same size", paired === bodies.length, `${paired}/${bodies.length}`);
  add("A7 ...and drawn BEFORE the car, so the car sits on it", order);
  add("A8 ...and is the car's own silhouette, baked in black", silhouette && black);
  add("A9 drawn at the SUN's translucency", shadows.every((s) => Math.abs(s.a - day.alpha) < 1e-9), shadows.map((s) => s.a).join(","));
  add("A10 the old opaque ground patch is gone", REC.filter((r) => r.c === PALETTE[4]).length === 0);
  add("A11 globalAlpha is restored after drawing traffic", ctx.globalAlpha === 1, String(ctx.globalAlpha));

  // Tunnel offset is honoured too (the offset comes from SUN, not a constant).
  Object.assign(render.SUN, tunnel);
  reset(); traffic.drawTraffic(ctx, sys, map, z0, 0);
  const ti = REC.filter((r) => r.c === "IMG"), ts = ti.filter((r) => r.a < 1), tb = ti.filter((r) => r.a === 1);
  add("A12 the tunnel's contact offset is what gets drawn", tb.every((b) => ts.some((s) => s.x === b.x + tunnel.ox && s.y === b.y + tunnel.oy)));

  // The player gets the same treatment, at the player's own blit size.
  Object.assign(render.SUN, day);
  const p = player.makePlayer(); p.x = 0; p.speed = PHYS.maxSpeed * 0.5;
  reset(); player.drawPlayer(ctx, p, map);
  const pi = REC.filter((r) => r.c === "IMG"), ps = pi.filter((r) => r.a < 1), pb = pi.filter((r) => r.a === 1);
  add("A13 the player casts a shadow too, offset by SUN at the sprite's size",
    ps.length === 1 && pb.length === 1 && ps[0].x === pb[0].x + day.ox && ps[0].y === pb[0].y + day.oy
      && ps[0].w === pb[0].w && ps[0].h === pb[0].h && REC.indexOf(ps[0]) < REC.indexOf(pb[0]),
    JSON.stringify({ s: ps.map(({ x, y, w, h }) => [x, y, w, h]), b: pb.map(({ x, y, w, h }) => [x, y, w, h]) }));
  add("A14 globalAlpha is restored after drawing the player", ctx.globalAlpha === 1);
  render.SUN.alpha = 0;
  reset(); player.drawPlayer(ctx, p, map);
  add("A15 a zero-strength sun draws no shadow at all", REC.filter((r) => r.c === "IMG").length === 1);
  Object.assign(render.SUN, day);
}

// ══ B. WHEEL PATHS ═══════════════════════════════════════════════════════════
{
  const WEAR = PALETTE[26];
  const halfW = map.roadHalfWidth, cx = W / 2 + map.biasX, laneW = halfW * 2 / 5;
  const snap = (z, kmh) => { reset(); road.drawRoad(ctx, map, z, PHYS.maxSpeed * kmh / PHYS.topSpeedKmh, road.BIOMES[0], false); return REC.slice(); };
  const wearCols = (rec) => rec.filter((r) => r.c === WEAR && r.y === 0 && r.h === H).map((r) => [r.x, r.x + r.w]);
  const rec = snap(1234.5, 150);
  const cols = wearCols(rec);
  add("B1 two wheel paths in each of the five lanes", cols.length === 10 && cols.every(([a, b]) => b - a === 2), JSON.stringify(cols));
  // Where a real traffic car's wheels land: the outermost sprite columns of a
  // car blitted exactly as drawTraffic does, in every lane.
  let covered = 0;
  for (let lane = 0; lane < 5; lane++) {
    const x = -halfW + laneW * (lane + 0.5);
    const sx = (cx + x) | 0, w = TRAFFIC_SKINS[0].w;
    const left = Math.round(sx - w / 2), right = left + w - 1;
    if (cols.some(([a, b]) => left >= a && left < b) && cols.some(([a, b]) => right >= a && right < b)) covered++;
  }
  add("B2 they run exactly under the traffic's tyres", covered === 5, `${covered}/5 lanes`);
  const seams = rec.filter((r) => r.c === PALETTE[2] && r.w === 1 && r.h === H).map((r) => r.x);
  add("B3 a wheel path never touches a lane seam", cols.every(([a, b]) => seams.every((s) => s < a || s >= b)), JSON.stringify(seams));
  const firstSeam = rec.findIndex((r) => r.c === PALETTE[2] && r.w === 1 && r.h === H);
  const lastWear = rec.map((r) => r.c).lastIndexOf(WEAR);
  add("B4 seams are painted after the wear (never overpainted)", firstSeam > lastWear, `${lastWear} < ${firstSeam}`);
  add("B5 inside the asphalt, clear of the edge inset", cols.every(([a, b]) => a >= cx - halfW + 2 && b <= cx + halfW - 2));
  const sig = (r) => JSON.stringify(wearCols(r));
  add("B6 z- and speed-invariant (zero optic flow)",
    [snap(0, 40), snap(37.3, 100), snap(9999.7, 200)].every((r) => sig(r) === sig(rec)));
  const v = (hex) => parseInt(hex.slice(1, 3), 16);
  add("B7 one shade under the asphalt, not a line", v(WEAR) < v(PALETTE[map.roadIdx]) && v(PALETTE[map.roadIdx]) - v(WEAR) <= 16,
    `${WEAR} vs ${PALETTE[map.roadIdx]}`);
}

// ══ C. HORIZON HAZE ══════════════════════════════════════════════════════════
{
  for (const bm of [road.BIOMES[0], road.BIOMES[1]]) {
    reset(); road.drawDistanceHaze(ctx, bm);
    const hex = PALETTE[bm.haze], rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",");
    const solid = REC.filter((r) => r.c === hex);
    const fade = REC.filter((r) => r.c.startsWith("rgba("));
    add(`C1 ${bm.name}: no dither left (nothing narrower than the screen)`, REC.every((r) => r.w === W), `${REC.filter((r) => r.w !== W).length} narrow fills`);
    add(`C2 ${bm.name}: solid under the HUD strip`, solid.length === 1 && solid[0].y === 0 && solid[0].h >= 9);
    let ok = fade.length >= 8, prevA = 1, prevY = solid[0] ? solid[0].y + solid[0].h - 1 : 0;
    for (const r of fade) {
      const a = alphaOf(r.c);
      if (!(a < prevA && r.y === prevY + 1 && r.h === 1 && r.c.includes(`rgba(${rgb},`))) ok = false;
      prevA = a; prevY = r.y;
    }
    add(`C3 ${bm.name}: then fades out row by row in its own colour`, ok && prevA < 0.1, `${fade.length} rows, last alpha ${prevA}`);
  }
}

// ══ D. EXHAUST ═══════════════════════════════════════════════════════════════
{
  const car = { x: 0, z: 500, speed: 40, smoke: [] };
  for (let k = 0; k < 10; k++) car.smoke.push({ x: 0, z: 500 - 7 - k, age: 0.5 * k / 10, fire: false });
  reset(); smoke.drawSmoke(ctx, map, 500, 0, car);
  const alphas = REC.map((r) => alphaOf(r.c));
  add("D1 exhaust puffs are translucent, never an opaque block", REC.length === 10 && REC.every((r) => r.c.startsWith("rgba(")) && alphas.every((a) => a < 0.5),
    REC.map((r) => r.c).join(" "));
  add("D2 ...and thin out as they age", alphas.every((a, i) => i === 0 || a < alphas[i - 1]));
  car.smoke = [{ x: 0, z: 493, age: 0.05, fire: true }];
  reset(); smoke.drawSmoke(ctx, map, 500, 0, car);
  add("D3 nitrous burn stays opaque, nitrous blue at the nozzle", REC.length === 1 && REC[0].c === PALETTE[16]);
}

// ══ E. THE NEON TITLE: LIT, NOT MOVING ═════════════════════════════════════
// The title city glows but its ground stays put: the grid, the asphalt, the
// neon edges and the centre dashes are the same rects at every moment (the
// old title road scrolled its grass bands, rumble strips and dashes). The
// driver, the exhaust, the windows and the signs may animate; the road may not.
{
  const hud = await imp("src/hud.js");
  const info = { name: "PLAYER1", career: { unlocked: 1, selected: 1, best: {} },
    race: { id: 1, name: "CITY SPRINT", length: 11800, unlock: 3 }, races: 8 };
  const horizon = hud.TITLE_BAND.bottom + 4;
  const STILL = new Set([PALETTE[36], PALETTE[39], PALETTE[33], PALETTE[32]]);
  const groundAt = (clock) => {
    CLOCK = clock; reset(); hud.drawTitleScreen(ctx, info);
    return REC.filter((r) => r.y > horizon && r.y < H - 44 && STILL.has(r.c)).map((r) => [r.x, r.y, r.w, r.h, r.c].join()).join(" ");
  };
  const a = groundAt(0), b = groundAt(800), c = groundAt(1600);
  add("E1 the title has its road: dark asphalt, the grid, neon edges", a.includes(PALETTE[39]) && a.includes(PALETTE[36]) && a.includes(PALETTE[33]));
  add("E2 ...and none of it moves: the same rects at 0, 0.8 and 1.6 s", a === b && b === c);
  CLOCK = 1000;
  // The HTML menus wear the same night: a dark page ink, the browser bar to
  // match, and none of the old GameBoy greens.
  const { readFileSync } = await import("node:fs");
  const html = readFileSync(path.join(ROOT, "index.html"), "utf8");
  const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255; };
  const ink = (/--ink:\s*(#[0-9a-fA-F]{6})/.exec(html) || [])[1];
  const bar = (/name="theme-color" content="(#[0-9a-fA-F]{6})"/.exec(html) || [])[1];
  add("E3 the menus are dark: night-indigo ink, the theme colour to match, no GameBoy green left",
    !!ink && lum(ink) < 0.08 && !!bar && bar.toLowerCase() === ink.toLowerCase() && !/--dmg-|#0f380f|#9bbc0f|#8bac0f/i.test(html), `${ink} ${bar}`);
  // The race world after dark: the asphalt and every zone's ground sit below
  // mid-grey (they were bright grass, pale sea and light-grey road), while the
  // lane seams and the edge strips still stand clear of the road.
  const asphalt = PALETTE[map.roadIdx];
  const grounds = road.BIOMES.map((b) => b.name + " " + PALETTE[b.bg] + " " + lum(PALETTE[b.bg]).toFixed(2));
  add("E4 the race world is dark: the asphalt and every zone's ground below mid-grey",
    lum(asphalt) < 0.42 && road.BIOMES.every((b) => lum(PALETTE[b.bg]) < 0.42), asphalt + " | " + grounds.join(", "));
  add("E5 ...and the lane seams and edge strips still stand off the asphalt",
    lum(PALETTE[2]) - lum(asphalt) > 0.3 && road.BIOMES.every((b) => Math.abs(lum(PALETTE[b.edge]) - lum(asphalt)) > 0.25),
    road.BIOMES.map((b) => b.name + " edge " + lum(PALETTE[b.edge]).toFixed(2)).join(", ") + " vs " + lum(asphalt).toFixed(2));
}

// ══ F. ROADSIDE PROPS (visual overhaul, phase 1) ══════════════════════════════
// The trees, palms, bushes, rocks, lamps and buildings are redrawn in shaded
// pixel art, lit from the top-left like the cars, and each drops its own
// silhouette as a shadow down and to the right: longer for taller things,
// tucked underneath under the tunnel's overhead lights. Same footprint as
// before, so nothing moves or grows.
{
  const scenery = await imp("src/scenery.js");
  const SPR = await imp("src/sprites.js");
  const lum = (i) => { const n = parseInt(PALETTE[i].slice(1), 16); return ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255; };
  const KINDS = { tree: [SPR.SPR_TREE, 14, 16], pine: [SPR.SPR_PINE, 14, 16], palm: [SPR.SPR_PALM, 14, 22],
    bush: [SPR.SPR_BUSH, 8, 6], rock: [SPR.SPR_ROCK_SCEN, 9, 5], lamp: [SPR.SPR_LAMP, 8, 15],
    building: [SPR.SPR_BUILDING, 14, 30], building2: [SPR.SPR_BUILDING2, 11, 22] };
  const names = Object.keys(KINDS);
  // One of each, spread down the verges, drawn under a given light.
  const drawAll = (biome) => {
    Object.assign(render.SUN, road.sunShadow(road.BIOMES[biome], { dark: 0 }));
    const sys = { list: names.map((kind, i) => ({ kind, z: 10 + i * 11, x: (i % 2 ? 1 : -1) * (map.roadHalfWidth + 20) })), nextSpawnZ: 999 };
    reset(); scenery.drawScenery(ctx, sys, map, 0);
    const blits = REC.filter((r) => r.c === "IMG");
    const per = {};
    for (const n of names) {
      const cells = cellsOf(KINDS[n][0]);
      const mine = blits.filter((b) => sameSet(b.img.cells, cells));
      per[n] = { shadow: mine.find((b) => b.a < 1), sprite: mine.find((b) => b.a === 1) };
    }
    return { blits, per };
  };
  const day = drawAll(0);
  const off = (n, d = day) => { const p = d.per[n]; return p.shadow && p.sprite ? [p.shadow.x - p.sprite.x, p.shadow.y - p.sprite.y] : [NaN, NaN]; };
  add("F1 every prop keeps its old footprint, drawn at its own size",
    names.every((n) => { const s = day.per[n].sprite; return s && s.w === KINDS[n][1] && s.h === KINDS[n][2] && KINDS[n][0].length === KINDS[n][2]; }),
    names.map((n) => n + " " + (day.per[n].sprite ? day.per[n].sprite.w + "x" + day.per[n].sprite.h : "-")).join(", "));
  add("F2 ...and casts its own silhouette as a shadow, down and to the right, at the sun's strength",
    names.every((n) => { const p = day.per[n], [dx, dy] = off(n); return p.shadow && dx > 0 && dy > 0 && dy === 2 * dx && Math.abs(p.shadow.a - render.SUN.alpha) < 1e-9; }),
    names.map((n) => n + " " + off(n).join(",")).join(" | "));
  add("F3 the taller the thing, the longer its shadow (lamp, palm, tower > tree > bush, rock)",
    ["lamp", "palm", "building"].every((n) => off(n)[0] > off("tree")[0]) && off("tree")[0] > off("bush")[0] && off("bush")[0] === off("rock")[0],
    names.map((n) => n + " " + off(n)[0]).join(", "));
  const firstSprite = day.blits.findIndex((b) => b.a === 1), lastShadow = day.blits.map((b) => b.a < 1).lastIndexOf(true);
  add("F4 every shadow goes down before any prop, so shadows lie on the ground under everything",
    firstSprite > 0 && lastShadow < firstSprite, `last shadow #${lastShadow}, first prop #${firstSprite}`);
  const tun = drawAll(1);
  add("F5 under the tunnel's overhead lights every shadow tucks underneath (no long shadows)",
    names.every((n) => { const [dx, dy] = off(n, tun); return dx === render.SUN.ox && dy === render.SUN.oy; }),
    names.map((n) => n + " " + off(n, tun).join(",")).join(" | "));
  Object.assign(render.SUN, road.sunShadow(road.BIOMES[0], { dark: 0 }));
  // Lit from the top-left: across every row, the left side is brighter than the right.
  const litLeft = (spr) => {
    let L = 0, R = 0, nl = 0, nr = 0;
    for (const row of spr) {
      const xs = row.map((v, x) => (v >= 0 ? x : -1)).filter((x) => x >= 0);
      if (!xs.length) continue;
      const mid = (xs[0] + xs[xs.length - 1]) / 2;
      row.forEach((v, x) => { if (v < 0) return; if (x < mid) { L += lum(v); nl++; } else if (x > mid) { R += lum(v); nr++; } });
    }
    return L / nl - R / nr;
  };
  add("F6 every prop is lit from the left like the cars (its left side brighter than its right)",
    names.every((n) => litLeft(KINDS[n][0]) > 0.02), names.map((n) => n + " " + litLeft(KINDS[n][0]).toFixed(3)).join(", "));
}

// ══ G. NIGHT LIGHTS (visual overhaul, phase 2) ═══════════════════════════════
// After dark the lights shine THROUGH the night shade and glow, coming up with
// the night: street lamps with a halo and a warm pool on the verge round their
// foot (never on the road), the buildings' lit windows, a halo round every car
// lamp and a short throw of headlight ahead of each car.
{
  const scenery = await imp("src/scenery.js");
  const SPR = await imp("src/sprites.js");
  const racers = await imp("src/entities/racers.js");
  const NIGHT = { dark: 1, on: true, since: 5 };
  const rgbOf = (c) => { const m = /rgba\((\d+),(\d+),(\d+),/.exec(c); return m ? [+m[1], +m[2], +m[3]].join() : null; };
  const isRGB = (rgb) => (r) => rgbOf(r.c) === rgb.join();
  // The light cells of a sprite: the palette indices that are its lights.
  const lightCells = (spr, idx, rows = 99) => { const s = new Set(); spr.forEach((row, y) => row.forEach((v, x) => { if (y < rows && idx.includes(v)) s.add(x + "," + y); })); return s; };
  const LIT = { lamp: lightCells(SPR.SPR_LAMP, [5, 1], 4), building: lightCells(SPR.SPR_BUILDING, [5]), building2: lightCells(SPR.SPR_BUILDING2, [21]) };
  const half = map.roadHalfWidth, cx = W / 2 + map.biasX;
  // Two lamps hard by the road (one each side), one further out, two buildings and a tree.
  const sys = { list: [
    { kind: "lamp", z: 20, x: -(half + 8) }, { kind: "lamp", z: 32, x: half + 8 }, { kind: "lamp", z: 44, x: half + 30 },
    { kind: "building", z: 56, x: -(half + 12) }, { kind: "building2", z: 70, x: half + 10 }, { kind: "tree", z: 80, x: -(half + 9) },
  ], nextSpawnZ: 999 };
  const props = () => { reset(); scenery.drawScenery(ctx, sys, map, 0); return REC.filter((r) => r.c === "IMG" && r.a === 1); };
  const lights = (ns) => { reset(); scenery.drawSceneryLights(ctx, sys, map, 0, ns); return REC.slice(); };
  const sprites = props();
  const at = (kind, i = 0) => sprites.filter((b) => sameSet(b.img.cells, cellsOf(SPR[{ lamp: "SPR_LAMP", building: "SPR_BUILDING", building2: "SPR_BUILDING2", tree: "SPR_TREE" }[kind]])))[i];
  const deep = lights(NIGHT);
  const lit = (kind, i = 0) => { const p = at(kind, i); return deep.find((b) => b.c === "IMG" && sameSet(b.img.cells, LIT[kind]) && p && b.x === p.x && b.y === p.y); };
  add("G1 after dark the street lamps' globes and the buildings' lit windows shine through it, on their own props",
    [0, 1, 2].every((i) => lit("lamp", i)?.a === 1) && lit("building")?.a === 1 && lit("building2")?.a === 1
      && deep.filter((b) => b.c === "IMG").length === 5,
    `${deep.filter((b) => b.c === "IMG").length} blits`);
  const dusk = lights({ dark: 0.4, on: true, since: 5 });
  add("G2 ...coming up with the night: nothing by day or as dusk begins, half-strength part-way",
    lights({ dark: 0, on: false, since: 99 }).length === 0 && lights({ dark: 0.2, on: false, since: 99 }).length === 0
      && dusk.filter((b) => b.c === "IMG").every((b) => Math.abs(b.a - 0.5) < 1e-9) && dusk.some((b) => b.c === "IMG"));
  const pools = deep.filter(isRGB(scenery.LAMP_POOL_RGB));
  const onRoad = pools.filter((r) => r.x + r.w > cx - half - 3 && r.x < cx + half + 3);
  const footOf = (i) => { const p = at("lamp", i); return { x: p.x + 3.5, y: p.y + 14 }; };
  const under = [0, 1, 2].map((i) => { const f = footOf(i); return pools.filter((r) => Math.abs(r.y - f.y) <= 3 && r.x <= f.x + 8 && r.x + r.w >= f.x - 8).length; });
  add("G3 each lamp pools warm light round its foot on the verge, never on the road or its edge strip",
    pools.length > 0 && onRoad.length === 0 && under.every((n) => n > 0), `${pools.length} pool rows, ${onRoad.length} on the road, per lamp ${under}`);
  const halos = deep.map((r, i) => [r, i]).filter(([r]) => isRGB(scenery.LAMP_GLOW_RGB)(r));
  const globeIdx = deep.findIndex((b) => b.c === "IMG" && sameSet(b.img.cells, LIT.lamp));
  add("G4 a halo round each globe, drawn under it",
    halos.length === 6 && halos.every(([r]) => sprites.some((p) => r.x >= p.x - 1 && r.x + r.w <= p.x + 8 && r.y >= p.y - 2 && r.y + r.h <= p.y + 6))
      && halos[0][1] < globeIdx, `${halos.length} halo fills`);

  // A car going your way and a wrong-way car, lamps on.
  const sysT = traffic.makeTrafficSystem();
  const mk = (o) => ({ skin: TRAFFIC_SKINS[2], z: 40, x: 0, laneIdx: 2, speed: 15, cruise: 15, passed: false, nearMissed: false,
    driftVx: 0, pendingDriftVx: 0, signalT: 0, sigPhase: 0, closingVx: 0, ...o });
  const tc = mk({}), oc = mk({ skin: SPR.oncomingSkin(TRAFFIC_SKINS[2]), z: 70, x: -30, oncoming: true, speed: -20 });
  sysT.list = [tc];
  const carLights = (ns) => { reset(); traffic.drawNightLights(ctx, sysT, map, 0, 0, ns); return REC.slice(); };
  const pc = road.project(map, 0, 0, tc), hx = tc.skin.w * tc.skin.scale / 2, hz = tc.skin.h * tc.skin.scale / 2;
  const nose = Math.round(pc.sy - hz), tailY = nose + tc.skin.tailRow;
  const ORANGE = render.paletteRGB(9);
  const L1 = carLights(NIGHT), Lh = carLights({ dark: 0.4, on: true, since: 5 });
  const tailHalo = L1.map((r, i) => [r, i]).filter(([r]) => isRGB(ORANGE)(r));
  const core = L1.findIndex((r) => r.c === PALETTE[9]);
  add("G5 every car lamp glows: a halo in its own colour round it, drawn under it, fading with the night",
    tailHalo.length === 4 && tailHalo.every(([r]) => r.y >= tailY - 2 && r.y + r.h <= tailY + 4) && tailHalo.every(([, i]) => i < core)
      && Lh.filter(isRGB(ORANGE)).every((r, i) => Math.abs(alphaOf(r.c) - alphaOf(tailHalo[i][0].c) / 2) < 0.006),
    `${tailHalo.length} halo fills at ${tailHalo.map(([r]) => r.y).join(",")} (lamp row ${tailY})`);
  const throwOf = (Ls) => Ls.filter((r) => r.h === 1 && isRGB(render.HEADLIGHT_RGB)(r));   // (a halo is a block)
  const ahead = throwOf(L1);
  sysT.list = [oc];
  const po = road.project(map, 0, 0, oc), ohz = oc.skin.h * oc.skin.scale / 2;
  const atYou = throwOf(carLights(NIGHT));
  sysT.list = [tc];
  tc.speed = 10;                                   // braking: its brake lights show, lamps off
  const offL = carLights({ dark: 1, on: false, since: 99 }), off = throwOf(offL);
  tc.speed = 15;
  add("G6 ...and each car's headlights throw a short warm wash up the road ahead of it (a wrong-way car's down at you), only with its lamps on",
    ahead.length >= 6 && ahead.every((r) => r.y < nose && r.y >= nose - 10) && atYou.length >= 6
      && atYou.every((r) => r.y >= Math.round(po.sy + ohz)) && off.length === 0 && offL.some((r) => r.c === PALETTE[6]),
    `${ahead.length} rows ahead, ${atYou.length} at you, ${off.length} with lamps off`);
  const rv = racers.makeRacer({ id: 1, name: "X", carId: "f", sprite: TRAFFIC_SKINS[0].spr, swatch: 6, z: 30, lane: 2, halfRoad: half, pace: 1, skill: 0.5 });
  reset(); racers.drawRacerLights(ctx, [rv], map, 0, 0, true, 1);
  const rivalHalo = REC.filter(isRGB(ORANGE)).length, rivalThrow = REC.filter(isRGB(render.HEADLIGHT_RGB)).length;
  reset(); player.drawPlayerLights(ctx, player.makePlayer(), map, road.dayNight(52));
  const youHalo = REC.filter(isRGB(ORANGE)).length;
  add("G7 the rivals' lamps glow and throw too, and your own tail lamps glow", rivalHalo === 4 && rivalThrow >= 6 && youHalo === 4,
    `rival ${rivalHalo} halo / ${rivalThrow} throw, you ${youHalo}`);
}

// ══ H. YOUR CAR'S EFFECTS (visual overhaul, phase 3) ═════════════════════════
// All on or right round the car: hand-pixelled nitro flames, a white-hot burst
// when a side-slam lands, tyre smoke off a perfect start, a rim of light while
// a slingshot carries you, your takedowns going up, a flash on a car you shave.
{
  const { RACE } = await imp("src/config.js");
  const cops = await imp("src/entities/cops.js");
  const hud = await imp("src/hud.js");
  const WHITE = PALETTE[1];
  const imgs = () => REC.filter((r) => r.c === "IMG");
  const F = player.NITRO_FRAMES;
  const frameOf = (b) => F.findIndex((f) => sameSet(b.img.cells, cellsOf(f)));
  const distinct = F.every((a, i) => F.every((b, j) => i === j || !sameSet(cellsOf(a), cellsOf(b))));
  const hot = F.every((f) => f[0][2] === 1 && f.flat().includes(13) && f.flat().includes(16) && f.every((row) => row.length === 5));
  add("H1 the nitro flame is hand-pixelled frames: a white-hot nozzle, a pale core, a blue lick, each frame its own shape",
    F.length === 4 && distinct && hot, `${F.length} frames, distinct ${distinct}, hot ${hot}`);
  const flames = (t) => { reset(); player.drawNitroFlames(ctx, 80, 100, t); return imgs(); };
  const f0 = flames(0), f1 = flames(player.NITRO_FRAME_MS);
  const pos = f0.map((b) => b.x + "," + b.y).join(" ");
  add("H2 ...one at each exhaust from under the tail, two frames apart (never in unison), cycling",
    f0.length === 2 && pos === "75,100 81,100" && frameOf(f0[0]) >= 0 && frameOf(f0[1]) === (frameOf(f0[0]) + 2) % 4
      && frameOf(f1[0]) === (frameOf(f0[0]) + 1) % 4 && frameOf(f1[1]) === (frameOf(f1[0]) + 2) % 4,
    `${pos}, frames ${f0.map(frameOf)} then ${f1.map(frameOf)}`);

  const sparks = (prog, big) => { reset(); hud.drawBumpSparks(ctx, prog, 80, 100, big); return REC.slice(); };
  const flash = (L) => L.some((r) => r.w === 3 && r.h === 3 && r.c === WHITE && r.x === 79 && r.y === 99);
  const reach = (L) => Math.max(...L.map((r) => Math.hypot(r.x + r.w / 2 - 80, r.y + r.h / 2 - 100)));
  const bigE = sparks(0.1, true), bigL = sparks(0.8, true), smallE = sparks(0.1, false), smallL = sparks(0.8, false);
  add("H3 a side-slam you're in bursts white-hot where the metal met, then throws a wider fan (white, gold, orange) than a rub",
    flash(bigE) && !flash(bigL) && !flash(smallE) && bigE.length >= 10 && smallE.length === 4 && reach(bigL) > reach(smallL) + 3
      && new Set(bigL.map((r) => r.c)).size === 3,
    `reach ${reach(bigL).toFixed(1)} vs ${reach(smallL).toFixed(1)}, ${bigE.length} fills`);

  const car = { x: 10, z: 500, speed: 4, tyreSmoke: RACE.perfectSmokeS };
  smoke.updateSmoke(car, 1 / 60);
  const first = car.tyre.slice();
  let n = 1;
  while (car.tyreSmoke > 0 && n < 200) { smoke.updateSmoke(car, 1 / 60); n++; }
  const made = car.tyre.length;
  for (let i = 0; i < 60; i++) smoke.updateSmoke(car, 1 / 60);
  add("H4 a perfect start smokes both rear tyres, rolling or not, for RACE.perfectSmokeS, and then it clears",
    first.length === 2 && first.some((q) => q.x < car.x - 3) && first.some((q) => q.x > car.x + 3) && first.every((q) => q.z < car.z)
      && car.smoke.length === 0 && Math.abs(n / 60 - RACE.perfectSmokeS) < 0.05 && made >= 12 && car.tyre.length === 0
      && (() => { const c0 = { x: 0, z: 0, speed: 4 }; smoke.updateSmoke(c0, 1 / 60); return c0.tyre.length === 0; })(),
    `${first.length} first, ${made} made over ${(n / 60).toFixed(2)} s, ${car.tyre.length} left`);
  reset(); smoke.drawSmoke(ctx, map, 0, 0, { x: 0, z: 30, tyre: [{ x: -4, z: 25, age: 0.05 }, { x: 4, z: 25, age: 0.6 }] });
  const [young, old] = REC;
  const grey = (r) => { const m = /rgba\((\d+),(\d+),(\d+),/.exec(r.c); return !!m && Math.abs(m[1] - m[2]) < 3 && Math.abs(m[3] - m[1]) < 8 && +m[1] > 180; };
  add("H5 ...pale, see-through puffs that swell and thin as they hang",
    REC.length === 2 && grey(young) && grey(old) && old.w > young.w && alphaOf(old.c) < alphaOf(young.c) && alphaOf(young.c) < 1,
    REC.map((r) => `${r.w}px ${r.c}`).join(" / "));

  const you = player.makePlayer();
  const rim = (sling) => { you.sling = sling; reset(); player.drawPlayer(ctx, you, map); return imgs(); };
  const tints = (L) => L.filter((b) => b.img && b.img.fills.size === 1 && b.img.fills.has(PALETTE[13]));
  const R0 = rim(0), R1 = rim(1), Rf = rim(0.2);
  const body = R1[R1.length - 1], t1 = tints(R1), tf = tints(Rf);
  const offs = t1.map((b) => (b.x - body.x) + "," + (b.y - body.y)).sort().join(" ");
  add("H6 a slingshot rims your car in light: its silhouette a pixel out each way under the car, fading at the end (none otherwise)",
    tints(R0).length === 0 && t1.length === 4 && offs === "-1,0 0,-1 0,1 1,0" && t1.every((b) => b.w === body.w && b.h === body.h)
      && t1.every((b) => Math.abs(b.a - player.SLING_RIM_ALPHA) < 1e-9) && R1.indexOf(t1[3]) < R1.indexOf(body)
      && sameSet(t1[0].img.cells, body.img.cells) && tf.length === 4 && tf.every((b) => Math.abs(b.a - player.SLING_RIM_ALPHA * 0.2 / player.SLING_RIM_FADE) < 1e-9),
    `offsets ${offs}, alpha ${t1.map((b) => b.a)} / fading ${tf.map((b) => b.a)}`);

  const boom = (prog, fn = cops.drawTakedownBoom) => { reset(); fn(ctx, prog, 80, 100); return REC.slice(); };
  const extent = (L) => (L.length ? Math.max(...L.map((r) => Math.hypot(r.x + r.w / 2 - 80, r.y + r.h / 2 - 100))) : 0);
  const ringAt = (L, c, r) => L.filter((q) => q.w === 1 && q.h === 1 && q.c === PALETTE[c] && Math.abs(Math.hypot(q.x - 80, q.y - 100) - r) < 1.5).length;
  const early = boom(0.1), mid = boom(0.3), late = boom(0.6);
  const ball = (L) => Math.max(0, ...L.filter((q) => q.c === PALETTE[9]).map((q) => q.w));   // the fireball's widest row
  add("H7 your takedown goes up bigger than a barrel: a shockwave running out ahead of the fireball, debris flung clear",
    ringAt(early, 1, 8) >= 24 && ringAt(mid, 5, 15) >= 24 && ringAt(late, 1, 25) + ringAt(late, 5, 25) === 0
      && extent(mid) > extent(boom(0.3, cops.drawBoom)) + 4 && extent(late) > extent(boom(0.6, cops.drawBoom)) + 4
      && boom(1).length === 0 && boom(0.5).some((q) => q.w === 2 && q.h === 2) && ball(mid) > ball(boom(0.3, cops.drawBoom)),
    `ring ${ringAt(early, 1, 8)}/${ringAt(mid, 5, 15)}, reach ${extent(mid).toFixed(1)}/${extent(late).toFixed(1)} vs barrel ${extent(boom(0.3, cops.drawBoom)).toFixed(1)}/${extent(boom(0.6, cops.drawBoom)).toFixed(1)}`);

  const sysN = traffic.makeTrafficSystem();
  const nc = { skin: TRAFFIC_SKINS[1], z: 30, x: 12, laneIdx: 3, speed: 15, cruise: 15, passed: true, nearMissed: true,
    driftVx: 0, pendingDriftVx: 0, signalT: 0, sigPhase: 0, closingVx: 0 };
  sysN.list = [nc];
  reset(); traffic.drawTraffic(ctx, sysN, map, 0, 0);
  const bodyN = imgs().filter((b) => b.a === 1).pop();
  const nm = (t, extra = {}) => { Object.assign(nc, { nmFlash: t, smashed: false }, extra); reset(); traffic.drawNearMissFlash(ctx, sysN, map, 0, 0); return imgs(); };
  const full = nm(traffic.NM_FLASH_S), half = nm(traffic.NM_FLASH_S / 2), none = nm(0), wreck = nm(traffic.NM_FLASH_S, { smashed: true });
  nc.smashed = false;
  add("H8 a car you shave flashes white over itself for a moment, fading out (not a wreck)",
    full.length === 1 && full[0].x === bodyN.x && full[0].y === bodyN.y && full[0].w === bodyN.w && full[0].h === bodyN.h
      && full[0].img.fills.size === 1 && full[0].img.fills.has(WHITE) && sameSet(full[0].img.cells, cellsOf(nc.skin.spr))
      && Math.abs(full[0].a - traffic.NM_FLASH_ALPHA) < 1e-9 && Math.abs((half[0] || {}).a - traffic.NM_FLASH_ALPHA / 2) < 1e-9
      && none.length === 0 && wreck.length === 0,
    `${full.length} flash at ${full[0] && full[0].x},${full[0] && full[0].y} a ${full[0] && full[0].a} (car at ${bodyN.x},${bodyN.y}), half ${(half[0] || {}).a}`);
}

// ══ I. HUD AND SCREENS (visual overhaul, phase 4) ════════════════════════════
// The speed readout warms with your speed; the strips and gauges are bevelled
// plates and wells; each zone's title card carries its own emblem in the old
// plate's rows; the results stand in front of a city with a podium, and none
// of that backdrop gets behind the table.
{
  const hud = await imp("src/hud.js");
  const { selectedSprite } = await imp("src/garage.js");
  CLOCK = 1000;
  const C = (i) => PALETTE[i];
  const top = PHYS.topSpeedKmh || 200;
  const base = { place: 3, total: 6, gap: 1.2, lead: false, pct: 0.4, time: 61.5, speed: PHYS.maxSpeed,
    lives: 3, nitro: 0, boostFrac: 0, ready: false, draft: 0,
    field: [{ p: 0.4, swatch: 6, isPlayer: true }, { p: 0.42, swatch: 16, isPlayer: false }] };
  const pt = H - 22;

  // I1-I2: the speed readout's colour.
  const ramp = [0, 0.3, 0.5, 0.75, 0.93, 1, 1.15].map((f) => hud.speedIdx(Math.round(f * top), top));
  add("I1 the speed readout warms with speed: white, pale yellow, gold, orange flat out, nitrous blue past the top",
    ramp.join() === [1, 1, 21, 5, 9, 9, 13].join(), ramp.join(" "));
  const digitCols = (f) => {
    reset(); hud.drawRaceHud(ctx, { ...base, speed: PHYS.maxSpeed * f });
    return [...new Set(REC.filter((r) => r.x >= 14 && r.x < 26 && r.y >= pt + 9 && r.y < pt + 14 && r.w === 1 && r.h === 1).map((r) => r.c))];
  };
  const shown = [0.3, 0.6, 0.8, 0.97, 1.1].map((f) => [digitCols(f), C(hud.speedIdx(Math.round(f * top), top))]);
  add("I2 ...and the HUD paints the km/h in it", shown.every(([cols, want]) => cols.length === 1 && cols[0] === want),
    shown.map(([c, w]) => c.join("/") + " want " + w).join(", "));

  // I3-I4: bevels. The top strip is a raised plate (a lit top edge, a shaded
  // bottom one), and the four gauges sit in recessed wells (shaded top and
  // left, lit bottom and right) with everything they show inside them.
  reset(); hud.drawRaceHud(ctx, base);
  const at = (x, y, w, h, c) => REC.some((r) => r.x === x && r.y === y && r.w === w && r.h === h && r.c === C(c));
  const stripOk = at(-1, 0, W + 2, 1, 36) && at(-1, 8, W + 2, 1, 0);
  const wellsOk = hud.HUD_WELLS.every(([x, w]) => at(x, pt + 4, w, 1, 0) && at(x, pt + 4, 1, 17, 0)
    && at(x, pt + 20, w, 1, 36) && at(x + w - 1, pt + 4, 1, 17, 36));
  const apart = hud.HUD_WELLS.every(([x, w], i) => x >= 0 && x + w <= W && (i === 0 || x >= hud.HUD_WELLS[i - 1][0] + hud.HUD_WELLS[i - 1][1]));
  add("I3 the top strip is a raised plate and the four gauges sit in their own recessed wells", stripOk && wellsOk && apart,
    `strip ${stripOk}, wells ${wellsOk}, apart ${apart}`);
  const FRAME = new Set([C(28), C(33), C(36), C(0), C(34)]);
  const content = REC.filter((r) => r.y >= pt + 5 && r.y + r.h <= pt + 20 && !FRAME.has(r.c));
  const strays = content.filter((r) => !hud.HUD_WELLS.some(([x, w]) => r.x >= x + 1 && r.x + r.w <= x + w - 1));
  add("I4 ...with every readout inside its well", content.length > 40 && strays.length === 0,
    `${content.length} readout fills, strays ${strays.slice(0, 3).map((r) => r.x + "," + r.y + "+" + r.w).join(" ")}`);

  // I5-I8: the zone title card.
  const card = (name, low = true, clock = 1000, timer = 1.6) => { CLOCK = clock; reset(); hud.drawBiomeBanner(ctx, name, timer, low); CLOCK = 1000; return REC.slice(); };
  const cy = 42;
  const names = road.BIOMES.map((b) => b.name);
  const emblemPx = (fills) => {
    const xs = fills.map((r) => r.x), x0 = Math.min(...xs);
    return fills.filter((r) => r.w === 1 && r.h === 1 && r.x >= x0 + 3 && r.x < x0 + 10 && r.y >= cy && r.y < cy + 7).map((r) => (r.x - x0) + "," + (r.y - cy) + "," + r.c).sort().join(" ");
  };
  const emb = names.map((n) => emblemPx(card(n)));
  add("I5 every zone's title card carries an emblem, and no two zones share one",
    names.every((n) => !!hud.zoneEmblem(n)) && emb.every((e) => e.split(" ").length >= 20) && new Set(emb).size === emb.length,
    names.map((n, i) => n + " " + (emb[i] ? emb[i].split(" ").length : 0) + " px").join(", "));
  const rowsOk = names.every((n) => card(n).every((r) => r.y >= cy - 2 && r.y + r.h <= cy + 9));
  const highOk = names.every((n) => card(n, false).every((r) => r.y >= 14 && r.y + r.h <= 25));
  const centred = names.every((n) => { const f = card(n), l = Math.min(...f.map((r) => r.x)), rr = Math.max(...f.map((r) => r.x + r.w)); return Math.abs((l + rr) - W) <= 1; });
  add("I6 ...in the old plate's 11 rows (both heights), centred", rowsOk && highOk && centred, `rows ${rowsOk}, high ${highOk}, centred ${centred}`);
  const bevel = names.every((n) => { const f = card(n), l = Math.min(...f.map((r) => r.x)), rr = Math.max(...f.map((r) => r.x + r.w));
    return f.some((r) => r.x === l && r.y === cy - 1 && r.h === 9 && r.c === C(36)) && f.some((r) => r.x === rr - 1 && r.y === cy - 1 && r.h === 9 && r.c === C(0)); });
  const blinks = card("COAST", true, 0, 0.5).length === 0 && card("COAST", true, 90, 0.5).length > 0 && card("COAST", true, 0, 1.6).length > 0;
  let plain = false;
  try { const f = card("NOWHERE"); plain = f.length > 0 && !f.some((r) => r.w === 9 && r.h === 9); } catch (e) { plain = false; }
  add("I7 ...bevelled (a lit left edge, a shaded right one), still blinking out at the end", bevel && blinks, `bevel ${bevel}, blink ${blinks}`);
  add("I8 a zone without an emblem still gets a plain card", plain);

  // I9-I12: the podium.
  // Three liveries that can't be mistaken for one another (or for yours):
  // the garage cars share a shape, so they're told apart by their paint.
  const { carSprite, getSelectedId } = await imp("src/garage.js");
  const paint = (spr) => spr.flatMap((row, y) => row.map((v, x) => (v >= 0 ? x + "," + y + "," + v : null))).filter(Boolean).join(" ");
  const picks = [];
  for (const id of ["jade", "phantom", "sunburst", "elevate", "midnight", "chrome", "rosso"]) {
    if (id === getSelectedId()) continue;
    const s = carSprite(id);
    if (![selectedSprite(), ...picks].some((p) => paint(p) === paint(s))) picks.push(s);
    if (picks.length === 3) break;
  }
  const [sprA, sprB, sprC] = picks;
  const mkRows = (playerPlace) => {
    const rv = [["VIPER", sprA], ["BLAZE", sprB], ["NOVA", sprC], ["RAZOR", sprA], ["JET", sprB]].map(([n, s], i) => ({ name: n, swatch: 16, isPlayer: false, sprite: s, time: 60 + i }));
    const me = { name: "PLAYER1", swatch: 6, isPlayer: true, sprite: null, time: 59 };
    if (playerPlace) rv.splice(playerPlace - 1, 0, me); else { me.time = Infinity; rv.push(me); }
    rv.forEach((r, i) => { if (Number.isFinite(r.time)) r.time = 60 + i; });
    return rv;
  };
  const res = (playerPlace, extra = {}) => ({ raceId: 3, raceName: "HARBOUR RUN", rows: mkRows(playerPlace), place: playerPlace || null, dnf: !playerPlace,
    time: 61, newBest: false, unlockedNext: 0, nextId: 0, need: 3, lastRace: false, ...extra });
  const shot = (r) => { reset(); hud.drawRaceResults(ctx, r); return REC.slice(); };
  const edgeOf = (f, c) => f.filter((r) => r.w === hud.PODIUM.stepW && r.h === 1 && r.c === C(c));
  const steps = (f) => [5, 2, 9].map((c) => edgeOf(f, c)[0]).filter(Boolean);
  const s1 = shot(res(1));
  const [g1, g2, g3] = steps(s1);
  const podiumOk = !!(g1 && g2 && g3) && g1.y < g2.y && g2.y < g3.y && g2.x < g1.x && g1.x < g3.x && Math.abs(g1.x + hud.PODIUM.stepW / 2 - W / 2) <= 1;
  add("I9 the results stand a podium in the street: 1st tallest in the middle (gold), 2nd left (silver), 3rd right (bronze)", podiumOk,
    [g1, g2, g3].map((g) => g ? g.x + "," + g.y : "-").join(" | "));
  const carOn = (f, step, spr) => {
    if (!step || !spr) return false;
    const got = new Set();
    for (const r of f) if (r.w === 1 && r.h === 1 && r.x >= step.x + 3 && r.x < step.x + 13 && r.y >= step.y - spr.length && r.y < step.y)
      got.add((r.x - step.x - 3) + "," + (r.y - step.y + spr.length) + "," + r.c);
    return spr.every((row, y) => row.every((v, x) => v < 0 || got.has(x + "," + y + "," + C(v))));
  };
  const mine = selectedSprite();
  const s3 = shot(res(3)), [h1, h2, h3] = steps(s3);
  const carsOk = carOn(s1, g1, mine) && carOn(s1, g2, sprA) && carOn(s1, g3, sprB) && carOn(s3, h1, sprA) && carOn(s3, h2, sprB) && carOn(s3, h3, mine);
  add("I10 ...with the top three cars parked on their steps (yours in your livery)", carsOk,
    `win: ${carOn(s1, g1, mine)}/${carOn(s1, g2, sprA)}/${carOn(s1, g3, sprB)}, 3rd: ${carOn(s3, h1, sprA)}/${carOn(s3, h2, sprB)}/${carOn(s3, h3, mine)}`);
  // The table stays readable: no city, podium or car pixel behind any line of
  // it, in every layout (a DNF, a long daily card, a board line).
  const clear = (r) => {
    const f = shot(r);
    const bi = f.findIndex((q) => q.x === 0 && q.w === W && q.h === 22 && q.c === C(28));
    const scene = f.slice(0, bi), table = f.slice(bi);
    const street = scene.find((q) => q.x === 0 && q.w === W && q.c === C(34) && q.y + q.h === H);
    const hz = street ? street.y : H;
    const SKY = new Set([27, 28, 29, 30, 31].map(C));                      // the glow (and its dither) is only sky
    const props = scene.filter((q) => q.w < W && !SKY.has(q.c) && !(q.w === 1 && q.h === 1 && (q.c === C(36) || q.c === C(38)) && q.y < hz - 52));
    const tableBottom = Math.max(...table.map((q) => q.y + q.h));
    const propsTop = Math.min(...props.map((q) => q.y));
    return { ok: bi > 0 && !!street && propsTop >= tableBottom, txt: `table to ${tableBottom}, props from ${propsTop}, street ${hz}` };
  };
  const layouts = [res(1), res(5), res(0), res(2, { daily: true, day: "2026-12-17", streak: 3, streakUp: true, tries: 2, first: 64, best: 61 }),
    res(1, { board: { state: "ok", rank: 2, total: 40, pb: true } })];
  const cl = layouts.map(clear);
  add("I11 ...and none of the backdrop rises behind the table, whatever the layout", cl.every((c) => c.ok), cl.map((c) => c.txt).join(" | "));
  const plainRows = res(1); plainRows.rows.forEach((r) => { r.sprite = null; r.isPlayer = false; });
  let threw = null; try { shot(plainRows); hud.drawRaceResults(ctx, null); } catch (e) { threw = e.message; }
  add("I12 rows without cars (and no results at all) still draw", threw === null, threw || "");
}

// ══ J. ONE NAME (2026-12-22): the game is "Joshua 1 Racer" everywhere ════════
{
  const hud = await imp("src/hud.js");
  const { readFileSync } = await import("node:fs");
  const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
  CLOCK = 1000;                                                              // the "1" is lit (no stutter)
  reset(); hud.drawTitleScreen(ctx, { name: "PLAYER1", career: { unlocked: 1, selected: 1, best: {} },
    race: { id: 1, name: "CITY SPRINT", length: 11800, unlock: 3 }, races: 8 });
  const title = REC;
  const shape = (rects) => {                                                 // the lit cells, moved to 0,0
    const x0 = Math.min(...rects.map((r) => r.x)), y0 = Math.min(...rects.map((r) => r.y));
    return new Set(rects.map((r) => [r.x - x0, r.y - y0, r.w, r.h].join()));
  };
  const spelt = (str, scale) => { reset(); render.text(ctx, str, 0, 0, 1, scale); return shape(REC); };
  const line = (core, y0, y1) => title.filter((r) => r.c === PALETTE[core] && r.y >= y0 && r.y < y1);
  const top = line(42, 5, 27), sub = line(43, 24, 42);
  add("J1 the neon logo spells JOSHUA 1 over RACER", sameSet(shape(top), spelt("JOSHUA 1", 3)) && sameSet(shape(sub), spelt("RACER", 2)));
  const mid = (rs) => (Math.min(...rs.map((r) => r.x)) + Math.max(...rs.map((r) => r.x + r.w))) / 2;
  add("J2 ...both lines centred", Math.abs(mid(top) - W / 2) <= 1 && Math.abs(mid(sub) - W / 2) <= 1, `${mid(top)} / ${mid(sub)} of ${W / 2}`);
  const other = ["index.html", "manifest.webmanifest", "privacy.html", "README.md", "store/listing.md", "store/README.md", "src/dailyrace.js", "src/hud.js"]
    .filter((f) => /joshua\s*1\s*racing/i.test(read(f)));
  const html = read("index.html"), man = JSON.parse(read("manifest.webmanifest"));
  const labels = [man.name, man.short_name, (/<title>([^<]*)</.exec(html) || [])[1], (/apple-mobile-web-app-title" content="([^"]*)"/.exec(html) || [])[1]];
  add("J3 the page, menus, listing and share line never call it anything else", other.length === 0 && /JOSHUA 1 RACER<\/div>/.test(read("index.html")), other.join(", "));
  add("J4 the tab, the install name and the label under the icon are the full name", labels.every((n) => n === "Joshua 1 Racer"), labels.join(" / "));
}

console.log("");
let ok = true;
for (const [l, p, d] of R) { if (!p) ok = false; console.log(`   ${p ? "PASS" : "FAIL"}  ${l}${p || !d ? "" : "  [" + d + "]"}`); }
console.log("\n" + (ok ? "=== LOOK PASS CLEAN ===" : "=== PROBLEMS ==="));
process.exit(ok ? 0 : 1);

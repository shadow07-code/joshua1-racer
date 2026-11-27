// Long-run SOAK: drive every racing system for 10 simulated minutes — light
// traffic, five AI racers, paint-trading between them, the scenery — and assert
// nothing leaks, drifts to NaN, escapes the road or runs off from the pack. A
// leak or a NaN only shows after minutes, which is exactly what nobody
// play-tests. (A real race is ~3 minutes; this is three races back to back on
// one endless course.)
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");   // the repo root
const imp = (r) => import(pathToFileURL(path.join(ROOT, r)).href);
{ let a = 20261127; Math.random = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({}) }) };

const { PHYS, RACE, SPAWN } = await imp("src/config.js");
const traffic = await imp("src/entities/traffic.js");
const racers = await imp("src/entities/racers.js");
const player = await imp("src/entities/player.js");
const scenery = await imp("src/scenery.js");
const { RACES } = await imp("src/career.js");
const { MAPS } = await imp("src/maps.js");

const map = MAPS.city, dt = 1 / 60, half = map.roadHalfWidth;
const race = RACES[RACES.length - 1];                   // the hardest: densest traffic, sharpest rivals
const T = traffic.makeTrafficSystem({ rowGapZ: RACE.raceRowGap / (0.6 + 0.4 * race.traffic) });
T.keep = RACE.raceKeep[0] + RACE.raceKeep[1] * race.traffic;
T.densityMul = RACE.raceDensityEnd;                     // the busiest it gets
T.nextRowZ = RACE.firstTrafficZ;
const S = scenery.makeScenerySystem();
const P = player.makePlayer();                          // a stand-in: steady top speed, invulnerable
const field = [0, 1, 2, 3, 4].map((i) => racers.makeRacer({
  id: i + 1, name: "R" + i, carId: "x", sprite: [[0]], swatch: 1,
  z: i < 3 ? 10 : 0, lane: [1, 2, 3, 1, 3][i], halfRoad: half,
  pace: race.pace[0] + (race.pace[1] - race.pace[0]) * i / 4, skill: race.skill[0] + (race.skill[1] - race.skill[0]) * i / 4,
}));

const peak = { traffic: 0, scenery: 0, spread: 0, speed: 0 };
const at = {};
let nanHits = [], offRoad = 0, bumps = 0, crashes = 0, t = 0;
const MINUTES = 10;
const bad = (v) => typeof v === "number" && !Number.isFinite(v);
function scanNaN(label, obj, depth = 0) {
  if (depth > 3 || obj == null) return;
  if (Array.isArray(obj)) { for (const o of obj) scanNaN(label, o, depth + 1); return; }
  if (typeof obj !== "object" || obj instanceof WeakSet) return;
  for (const [k, v] of Object.entries(obj)) {
    if (bad(v)) { if (nanHits.length < 12) nanHits.push(`${label}.${k} = ${v}`); }
    else if (v && typeof v === "object") scanNaN(label + "." + k, v, depth + 1);
  }
}

for (let i = 0; i < MINUTES * 60 * 60; i++) {
  t = i * dt;
  P.speed = PHYS.maxSpeed; P.z += P.speed * dt;
  traffic.updateTraffic(T, dt, P.z, map, { playerX: P.x }, 0, false);
  racers.updateRacers(field, dt, { t, traffic: T, map, player: P, raceLen: 1e9, onCrash: () => crashes++ });
  racers.resolveBumps([P, ...field], () => bumps++, half, dt);
  P.x = 0; P.bounce = 0;                                // the stand-in holds its line
  scenery.updateScenery(S, P.z, map, dt, SPAWN.sceneryPerMeter, 1);

  for (const r of field) {
    if (Math.abs(r.x) > half - PHYS.carHalfWidth + 1e-6) offRoad++;
    peak.speed = Math.max(peak.speed, r.speed);
  }
  const zs = field.map((r) => r.z);
  peak.spread = Math.max(peak.spread, Math.max(...zs.map((z) => Math.abs(z - P.z))));
  peak.traffic = Math.max(peak.traffic, T.list.length);
  peak.scenery = Math.max(peak.scenery, S.list.length);
  if (i % (60 * 60) === 0) at[(i / 3600) + "min"] = { traffic: T.list.length, scenery: S.list.length };
}
scanNaN("traffic", T); scanNaN("scenery", S); scanNaN("racers", field);

console.log(`SOAK — ${MINUTES} simulated minutes (${MINUTES * 3600} ticks), race ${race.id} settings\n`);
for (const [k, v] of Object.entries(at)) console.log(`   ${k.padStart(6)}  traffic ${String(v.traffic).padStart(3)}  scenery ${String(v.scenery).padStart(3)}`);
console.log(`\nPeaks: ${JSON.stringify(peak)}   bumps ${bumps}   rival crashes ${crashes}`);

const results = [];
const add = (l, p, d = "") => results.push([l, p, d]);
const mins = Object.values(at);
const midT = mins[Math.floor(mins.length / 2)].traffic, endT = mins[mins.length - 1].traffic;
add("traffic list plateaus (no leak)", endT <= midT * 2 + 10, `mid ${midT} end ${endT}`);
const midS = mins[Math.floor(mins.length / 2)].scenery, endS = mins[mins.length - 1].scenery;
add("scenery list plateaus (no leak)", endS <= midS * 2 + 10, `mid ${midS} end ${endS}`);
add("no NaN/Infinity anywhere in system state", nanHits.length === 0, nanHits.join(" | "));
add("rivals never leave the tarmac", offRoad === 0, `${offRoad} frames`);
add("rivals never exceed a boosted, slipstreamed top speed",
  peak.speed <= PHYS.maxSpeed * race.pace[1] * (1 + RACE.bandBehind) * PHYS.boostFactor * (1 + RACE.draftSpeedBonus) + RACE.bumpPunt + 1e-6, peak.speed.toFixed(2));
add("the pack never runs off from you (catch-up works)", peak.spread < 900, `${peak.spread.toFixed(0)} m`);
add("ten minutes of racing still has contact and incidents in it", bumps > 0 && crashes > 0, `bumps ${bumps}, crashes ${crashes}`);

console.log("");
let ok = true;
for (const [l, p, d] of results) { if (!p) ok = false; console.log(`   ${p ? "PASS" : "FAIL"}  ${l}${p || !d ? "" : "  [" + d + "]"}`); }
console.log("\n" + (ok ? "=== SOAK CLEAN ===" : "=== SOAK FOUND PROBLEMS ==="));
process.exit(ok ? 0 : 1);

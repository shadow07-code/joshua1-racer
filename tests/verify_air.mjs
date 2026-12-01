// THINGS IN THE AIR, against the REAL main.js (harness.mjs): RAMPS and the
// jumps they launch (you and the rivals).
const H = await import("./harness.mjs");
const { M } = H;
const { g, STATES } = M;
const { PHYS, RACE } = await import("../src/config.js");
const { TRAFFIC_SKINS } = await import("../src/sprites.js");
const { laneX } = await import("../src/entities/racers.js");
const { airHeight } = await import("../src/entities/ramps.js");
const { MISSING_GLYPHS } = await import("../src/render.js");

const R = [];
const add = (label, pass, detail = "") => R.push([label, !!pass, detail]);
const start = (seedN = 5) => { H.seed(seedN); if (g.state !== STATES.TITLE) { g.state = STATES.TITLE; H.tick(); } return H.startRace(); };
const settle = (secs) => {
  for (let i = 0; i < Math.round(secs * 60); i++) { g.player.invuln = 99; g.player.lives = 3; H.tick(); }
  Object.assign(g.player, { invuln: 0, lives: 3, bounce: 0 });
  g.hitStop = 0;
};
const until = (cond, max = 30) => { for (let i = 0; i < max && !cond(); i++) H.tick(); return cond(); };
const quietRoad = () => {
  g.traffic.list = []; g.traffic.nextRowZ = g.player.z + 1e6;
  g.ramps.list = []; g.ramps.nextZ = g.player.z + 1e6;
};
const car = (dz, dx, speed = 15) => {
  const c = { skin: TRAFFIC_SKINS[0], z: g.player.z + dz, x: g.player.x + dx, laneIdx: 2, speed, cruise: speed,
    passed: false, nearMissed: false, driftVx: 0, pendingDriftVx: 0, signalT: 0, sigPhase: 0, closingVx: 0 };
  g.traffic.list.push(c);
  return c;
};
const ramp = (dz, x) => { const r = { z: g.player.z + dz, x, lane: 2, used: new WeakSet() }; g.ramps.list.push(r); return r; };

// ═══ R. RAMPS ═══════════════════════════════════════════════════════════════
{
  H.LS.delete("joshua1.career.v1");
  // They're laid down the road: the first a way in, then every 900-1400 m, on a
  // lane's centre, none in the run-in to the line.
  start();
  const half = g.map.roadHalfWidth, centres = [0, 1, 2, 3, 4].map((l) => laneX(l, half));
  const seen = new Map();
  for (let i = 0; i < 60 * 70; i++) {
    g.player.invuln = 99; g.player.lives = 3;
    H.tick();
    for (const r of g.ramps.list) seen.set(r.z, r.x);
  }
  const zs = [...seen.keys()].sort((a, b) => a - b);
  const gaps = zs.slice(1).map((z, i) => z - zs[i]);
  add("R1 ramps are laid down the road: the first ~700 m in, then every 900-1400 m, each on a lane's centre",
    zs.length >= 3 && zs[0] >= RACE.rampFirstM - 1 && gaps.every((d) => d >= RACE.rampEvery[0] - 1 && d <= 2 * RACE.rampEvery[1])
    && [...seen.values()].every((x) => centres.some((c) => Math.abs(c - x) < 0.01)),
    `${zs.length} ramps, first ${zs[0] && zs[0].toFixed(0)}, gaps ${gaps.map((d) => d.toFixed(0)).join(",")}`);
  g.player.z = g.race.length - RACE.rampEndGapM - 300; g.ramps.nextZ = g.player.z; g.ramps.list = [];
  for (let i = 0; i < 60 * 6; i++) { g.player.invuln = 99; g.player.lives = 3; H.tick(); }
  add("R2 ...and none in the run-in to the line", g.ramps.list.every((r) => r.z < g.race.length - RACE.rampEndGapM),
    g.ramps.list.map((r) => (g.race.length - r.z).toFixed(0)).join(","));

  // Over one, you take off: a flight that scales with speed, drawn up off the
  // shadow and a little bigger at the top.
  start(); settle(10); quietRoad();
  const p = g.player;
  p.x = laneX(2, half);
  ramp(12, p.x);
  until(() => p.air > 0, 30);
  const flight = p.airT, want = RACE.rampAir * Math.min(1.3, Math.max(0.5, p.speed / PHYS.maxSpeed));
  until(() => p.air > 0 && p.air <= p.airT / 2, 60);
  const peak = airHeight(p);
  H.REC.on = true; H.REC.list.length = 0; H.tick(); H.REC.on = false;
  const grown = H.REC.list.some((o) => o.c === "IMG" && o.h >= 18);
  add("R3 over a ramp you take off: the flight scales with your speed; at the top the car is up off its shadow and grown",
    flight > 0 && Math.abs(flight - want) < 0.02 && peak > RACE.rampHeightPx * 0.9 && grown,
    `flight ${flight && flight.toFixed(2)} (want ${want.toFixed(2)}), peak ${peak.toFixed(1)} px, grown ${grown}`);
  until(() => !(p.air > 0), 120);

  // In the air nothing on the road touches you, and every car under you counts.
  quietRoad(); p.nitro = 0; p.x = laneX(2, half);
  ramp(10, p.x);
  until(() => p.air > 0, 30);
  car(14, 0, 20); car(24, 0, 20);                      // two cars right under your flight
  const lives0 = p.lives;
  until(() => !(p.air > 0), 120);
  H.tick();
  add("R4 in the air you fly over traffic untouched", p.lives === lives0, `lives ${lives0}->${p.lives}`);
  add("R5 clearing cars on a jump: BIG AIR! and nitro for each", g.shieldMsg === "BIG AIR!" && p.nitro >= RACE.rampNitro + 2 * RACE.rampNitroPerCar - 1e-6,
    `${g.shieldMsg}, tank ${p.nitro.toFixed(2)}`);
  // ...and you can steer up there.
  H.run(1.2); quietRoad();
  ramp(10, p.x);
  until(() => p.air > 0, 30);
  const x0 = p.x;
  H.key("ArrowRight"); H.run(0.3); H.key("ArrowRight", "keyup");
  const steered = p.x - x0, stillUp = p.air > 0;
  until(() => !(p.air > 0), 120);
  add("R5b you can steer in the air", stillUp && steered > 3, `steered ${steered.toFixed(1)} px, still up ${stillUp}`);
  // A clean jump over nothing, taken slowly: a shorter hop, AIR! and a little nitro.
  H.run(1.2); quietRoad(); p.nitro = 0; g.shieldMsgTimer = 0;
  p.speed = PHYS.maxSpeed * 0.6;
  ramp(4, p.x);
  until(() => p.air > 0, 30);
  const slowFlight = p.airT, slowWant = RACE.rampAir * Math.max(0.5, p.speed / PHYS.maxSpeed);
  until(() => !(p.air > 0), 120);
  H.tick();
  add("R6 a slow jump over nothing: a shorter hop, AIR! and a little nitro",
    Math.abs(slowFlight - slowWant) < 0.03 && slowFlight < RACE.rampAir * 0.8 && g.shieldMsg === "AIR!" && Math.abs(p.nitro - RACE.rampNitro) < 1e-6,
    `flight ${slowFlight.toFixed(2)} (want ${slowWant.toFixed(2)}), ${g.shieldMsg}, tank ${p.nitro.toFixed(3)}`);
  // Land ON a car and it's a crash like any other.
  H.run(1.2); quietRoad(); p.x = laneX(2, half);
  ramp(10, p.x);
  until(() => p.air > 0, 30);
  const sitter = car(0, 0, p.speed);                    // pacing you, right under the car
  sitter.cruise = p.speed;
  const l1 = p.lives;
  until(() => !(p.air > 0), 120);
  until(() => p.lives < l1, 10);
  add("R7 ...but land on a car and it's a crash", p.lives === l1 - 1, `lives ${l1}->${p.lives}`);

  // Rivals fly too: over a ramp, and over traffic untouched while airborne; and
  // no paint-trading with a car in the air.
  start(); settle(10); quietRoad();
  const q = g.player, r = g.racers[0]; g.racers.length = 1;
  q.x = laneX(0, half);
  Object.assign(r, { lane: 3, x: laneX(3, half), z: q.z + 30, speed: q.speed, think: 9, boost: 0, invuln: 0, knock: 0, crashes: 0 });
  ramp(42, laneX(3, half));
  until(() => r.air > 0, 60);
  const flew = r.air > 0;
  car(r.z - q.z + 6, laneX(3, half) - q.x, 10);
  until(() => !(r.air > 0), 120);
  add("R8 a rival that runs over a ramp flies too, over traffic untouched", flew && r.crashes === 0, `flew ${flew}, crashes ${r.crashes}`);
  // You, airborne, over a rival: no contact.
  H.run(1); quietRoad();
  q.x = laneX(2, half);
  ramp(8, q.x);
  until(() => q.air > 0, 30);
  Object.assign(r, { lane: 2, x: q.x, z: q.z + 2, speed: q.speed - 4, think: 9, youHitAt: undefined });
  H.run(0.3);
  add("R9 flying over a rival is no contact", r.youHitAt === undefined, `hit at ${r.youHitAt}`);
}

add("R10 nothing drawn fell back to the '?' glyph", MISSING_GLYPHS.size === 0, [...MISSING_GLYPHS].join(""));

console.log("");
let ok = true;
for (const [l, p, d] of R) { if (!p) ok = false; console.log(`   ${p ? "PASS" : "FAIL"}  ${l}${p || !d ? "" : "  [" + d + "]"}`); }
console.log("\n" + (ok ? "=== AIR CLEAN ===" : "=== PROBLEMS ==="));
process.exit(ok ? 0 : 1);

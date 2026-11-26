// The RACE, end to end, against the REAL main.js (see harness.mjs): the grid
// and the launch, nitro (near misses, the slipstream, the tap), paint-trading
// with rivals, three lives and the DNF, the finish line, the results and the
// career ladder.
globalThis.__EXTRA_EXPORTS = ["nextRace", "onNearMiss"];
const H = await import("./harness.mjs");
const { M, REC } = H;
const { g, STATES } = M;
const { PHYS, RACE } = await import("../src/config.js");
const { TRAFFIC_SKINS } = await import("../src/sprites.js");
const { RACES, getCareer, selectRace } = await import("../src/career.js");
const { CARS, getSelectedId } = await import("../src/garage.js");

const R = [];
const add = (label, pass, detail = "") => R.push([label, !!pass, detail]);
const CAREER = "joshua1.career.v1";
const setCareer = (c) => { if (c) H.LS.set(CAREER, typeof c === "string" ? c : JSON.stringify(c)); else H.LS.delete(CAREER); };
const kmh = (v) => v / PHYS.maxSpeed * PHYS.topSpeedKmh;
// Start a race from the title (the career's selection) and run the countdown.
const start = (seedN = 5) => { H.seed(seedN); if (g.state !== STATES.TITLE) { g.state = STATES.TITLE; H.tick(); } return H.startRace(); };
// Drive on for `secs`, invulnerable (a blind car WILL hit traffic), then made
// mortal again with every life back and nothing mid-shove.
const settle = (secs) => {
  for (let i = 0; i < Math.round(secs * 60); i++) { g.player.invuln = 99; g.player.lives = 3; H.tick(); }
  Object.assign(g.player, { invuln: 0, lives: 3, bounce: 0 });
  g.hitStop = 0;
};
// Tick until `cond` holds (a press or a crossing can take a frame or two to
// land: the fixed-step loop doesn't always run an update on every frame).
const until = (cond, max = 30) => { for (let i = 0; i < max && !cond(); i++) H.tick(); return cond(); };
// Nothing on the road but what a test places.
const quietRoad = () => { g.traffic.list = []; g.traffic.nextRowZ = g.player.z + 1e6; };
const car = (dz, dx, speed = 15) => {
  const c = { skin: TRAFFIC_SKINS[0], z: g.player.z + dz, x: g.player.x + dx, laneIdx: 2, speed, cruise: speed,
    passed: false, nearMissed: false, driftVx: 0, pendingDriftVx: 0, signalT: 0, sigPhase: 0, closingVx: 0 };
  g.traffic.list.push(c);
  return c;
};

// ═══ A. THE GRID AND THE LAUNCH ═════════════════════════════════════════════
{
  setCareer(null);
  H.seed(5); g.state = STATES.TITLE; H.tick();
  H.key("Enter"); H.key("Enter", "keyup");
  for (let i = 0; i < 10 && g.state === STATES.TITLE; i++) H.tick();
  add("A1 a tap on the title lines up the career's first race", g.state === STATES.COUNTDOWN && g.race && g.race.id === 1, `${g.state} race ${g.race && g.race.id}`);
  const mine = getSelectedId();
  const ids = g.racers.map((r) => r.carId);
  add("A2 five rivals, each in a different livery, none of them yours",
    g.racers.length === RACE.rivals && new Set(ids).size === ids.length && !ids.includes(mine), ids.join(","));
  const front = g.racers.filter((r) => r.z === 10).map((r) => r.lane).sort().join("");
  const back = g.racers.filter((r) => r.z === 0).map((r) => r.lane).sort().join("");
  add("A3 the grid: three on the front row, you mid back row between two",
    front === "123" && back === "13" && g.player.z === 0 && g.player.x === 0, `front ${front} back ${back}`);
  const z0 = g.racers.map((r) => r.z).concat(g.player.z);
  H.run(1.5);
  add("A4 nobody moves during the countdown", g.racers.map((r) => r.z).concat(g.player.z).every((z, i) => z === z0[i]));
  let guard = 0; while (g.state !== STATES.RACE && guard++ < 400) H.tick();
  until(() => g.traffic.list.length > 0);
  add("A5 traffic starts well up the road: a clean launch", g.traffic.list.length > 0 && g.traffic.list.every((c) => c.z >= RACE.firstTrafficZ - 5),
    String(Math.min(...g.traffic.list.map((c) => c.z))));
  let t100 = null, t190 = null;
  for (let i = 0; i < 60 * 16; i++) {
    g.player.invuln = 99;
    H.tick();
    const k = kmh(g.player.speed);
    if (t100 == null && k >= 100) t100 = g.raceTime;
    if (t190 == null && k >= 190) t190 = g.raceTime;
  }
  add("A6 a standing start: 100 km/h in ~2-4 s", t100 > 2 && t100 < 4, `${t100 && t100.toFixed(2)} s`);
  add("A7 ...and 190 km/h inside ~15 s", t190 > 6 && t190 < 15, `${t190 && t190.toFixed(2)} s`);
  add("A8 the rivals launched too", g.racers.every((r) => r.z > 300), g.racers.map((r) => r.z.toFixed(0)).join(","));
}

// ═══ B. NITRO ═══════════════════════════════════════════════════════════════
{
  setCareer(null);
  start(); settle(10); g.racers.length = 0; quietRoad();
  const p = g.player;
  p.nitro = 0;
  const shaveX = PHYS.carHalfWidth + (TRAFFIC_SKINS[0].w * TRAFFIC_SKINS[0].scale / 2) * 0.85 * 0.7 + 4;
  const c = car(3, shaveX, 5);
  let n = 0; while (!c.nearMissed && n++ < 120) H.tick();
  add("B1 a close pass through traffic fills the bar", p.nitro > 0.1 && p.nitro < 0.3 && p.lives === 3, p.nitro.toFixed(3));
  // The slipstream: a rival 10 m ahead in your lane, at your speed.
  start(); settle(12); quietRoad();
  const r = g.racers[0]; g.racers.length = 1;
  p.nitro = 0;
  let maxV = 0;
  for (let i = 0; i < 60 * 2; i++) {
    r.z = g.player.z + 10; r.x = g.player.x; r.speed = g.player.speed; r.lane = 2; r.think = 9;
    H.tick();
    maxV = Math.max(maxV, g.player.speed);
  }
  add("B2 tucked in behind a rival: the slipstream fills the bar...", g.player.draft > 0.5 && g.player.nitro > 0.3, `draft ${g.player.draft.toFixed(2)} nitro ${g.player.nitro.toFixed(2)}`);
  add("B3 ...and lifts you past top speed a little", maxV > PHYS.maxSpeed && maxV <= PHYS.maxSpeed * (1 + RACE.draftSpeedBonus) + 1e-9, maxV.toFixed(2));
  g.racers.length = 0;
  // Full: READY, the button, then the tap.
  g.player.nitro = 0.99; M.onNearMiss(0, 99, 0); H.tick();
  add("B4 a full bar calls NITRO READY! and shows the NITRO button",
    g.player.nitro === 1 && g.shieldMsg === "NITRO READY!" && document.getElementById("btn-nitro").classList.contains("show"));
  H.key("Enter"); H.key("Enter", "keyup");
  for (let i = 0; i < 10 && g.player.boost <= 0; i++) H.tick();
  add("B5 the tap fires the whole bar as one boost", g.player.boost > 0 && g.player.nitro === 0 && g.shieldMsg === "NITRO!", `boost ${g.player.boost.toFixed(2)}`);
  M.onNearMiss(0.5, 99, 0);
  add("B6 the bar doesn't fill while it burns", g.player.nitro === 0);
  let top = 0; for (let i = 0; i < 60 * 3; i++) { H.tick(); top = Math.max(top, g.player.speed); }
  add("B7 a real boost: past 200 km/h, capped at boostFactor", top > PHYS.maxSpeed * 1.08 && top <= PHYS.maxSpeed * PHYS.boostFactor * (1 + RACE.draftSpeedBonus) + 1e-9, `${kmh(top).toFixed(0)} km/h`);
  settle(2);
  g.player.nitro = 1; M.fireNitro(); until(() => g.hitStop === 0);
  car(1, 0);
  until(() => g.player.lives < 3);
  add("B8 a crash puts a running boost out", g.player.lives === 2 && g.player.boost === 0);
  settle(2);
  g.player.nitro = 0.6;
  car(1, 0);
  until(() => g.player.lives < 3);
  add("B9 ...and empties a part-filled bar", g.player.lives === 2 && g.player.nitro === 0, g.player.nitro.toFixed(2));
}

// ═══ C. CONTACT WITH RIVALS — paint-trading, never a crash ═════════════════
{
  setCareer(null);
  start(); settle(12); quietRoad();
  const p = g.player, r = g.racers[0]; g.racers.length = 1;
  r.z = p.z; r.x = p.x + 6; r.speed = p.speed; r.lane = 2; r.think = 9; r.bumpCool = 0; p.bumpCool = 0;
  const b0 = H.audioCalls("sfxBump").length, rx0 = r.x, px0 = p.x;
  let rMax = r.x, pMin = p.x;
  for (let i = 0; i < 20; i++) { r.think = 9; H.tick(); rMax = Math.max(rMax, r.x); pMin = Math.min(pMin, p.x); }
  add("C1 side by side: both cars shoved apart, nobody loses a life",
    pMin < px0 - 2 && rMax > rx0 + 2 && p.lives === 3 && g.state === STATES.RACE, `you ${px0.toFixed(1)}->${pMin.toFixed(1)}, rival ${rx0.toFixed(1)}->${rMax.toFixed(1)}`);
  add("C2 ...with the thud of contact", H.audioCalls("sfxBump").length > b0);
  // Rear-ending a slower rival.
  H.run(1);
  r.z = p.z + 5; r.x = p.x; r.speed = 30; r.lane = 2; r.think = 9; r.bumpCool = 0; p.bumpCool = 0;
  p.speed = 60;
  until(() => p.speed < 40, 5);
  add("C3 rear-ending a rival checks you down to its speed (no crash)",
    p.speed < 32 && p.lives === 3 && r.z - p.z >= 2 * 3.5 - 1e-6, `you ${p.speed.toFixed(1)} m/s, gap ${(r.z - p.z).toFixed(2)} m`);
  add("C4 ...and punts it ahead a touch", r.speed > 30);
}

// ═══ D. THREE LIVES, THEN A DNF ════════════════════════════════════════════
{
  setCareer(null);
  start(); settle(10); g.racers.splice(1); quietRoad();
  const p = g.player;
  car(1, 0); until(() => p.lives < 3);
  add("D1 a crash into traffic costs a life; the race goes on", p.lives === 2 && g.state === STATES.RACE && g.wreck === 0);
  H.run(2); p.invuln = 0; car(1, 0); until(() => p.lives < 2);
  H.run(2); p.invuln = 0; car(1, 0); until(() => p.lives < 1);
  add("D2 the third crash plays the wreck", p.lives === 0 && g.wreck > 0 && g.state === STATES.RACE);
  let n = 0; while (g.state === STATES.RACE && n++ < 300) H.tick();
  const res = g.results || {};
  add("D3 ...then the results: a DNF, you at the bottom", g.state === STATES.GAME_OVER && res.dnf && res.place === null
    && res.rows[res.rows.length - 1].isPlayer && !Number.isFinite(res.rows[res.rows.length - 1].time), JSON.stringify(res.rows && res.rows.map((r) => r.name)));
  add("D4 a DNF unlocks nothing and records nothing", getCareer().unlocked === 1 && !getCareer().best[1]);
  // Pausing mid-wreck settles the race at once (a phone locking, say).
  start(); settle(8); quietRoad();
  g.player.lives = 1; car(1, 0); until(() => g.wreck > 0); H.run(0.2);
  for (const fn of document.getElementById("btn-pause")._l.click || []) fn({});
  add("D5 pausing mid-wreck goes straight to the DNF results", g.state === STATES.GAME_OVER && g.results.dnf, g.state);
}

// ═══ E. THE FINISH LINE, THE RESULTS, THE CAREER ═══════════════════════════
{
  setCareer(null);
  start(); settle(10); quietRoad();
  const p = g.player, L = g.race.length;
  for (const r of g.racers) { r.z = p.z - 400; }
  p.z = L - 3; p.speed = 60;
  until(() => g.finished, 10);
  const expect = g.raceTime - (p.z - L) / p.speed;
  add("E1 crossing the line: finished, timed at the line itself", g.finished && Math.abs(p.finishTime - expect) < 1e-6 && p.finishTime < g.raceTime, `${p.finishTime.toFixed(3)} vs ${expect.toFixed(3)}`);
  add("E2 ...the place is called (gold on the podium)", g.shieldMsg === "YOU WIN!" && g.msgGold);
  const before = g.state;
  H.run(RACE.finishCoast - 0.2);
  add("E3 the race runs on past the line before the results", before === STATES.RACE && g.state === STATES.RACE);
  H.run(0.5);
  const res = g.results || {};
  add("E4 the results: all six, in time order, you 1st", g.state === STATES.GAME_OVER && res.place === 1 && res.rows.length === 6
    && res.rows.every((r, i) => i === 0 || r.time >= res.rows[i - 1].time) && res.rows[0].isPlayer);
  add("E5 a podium in race 1 unlocks race 2 (and lines it up)", res.unlockedNext === 2 && getCareer().unlocked === 2 && getCareer().selected === 2);
  add("E6 your best is recorded", getCareer().best[1] && getCareer().best[1].place === 1);
  H.tick();
  add("E7 the NEXT RACE button shows", document.getElementById("go-next").classList.contains("show"));
  H.key("n"); H.key("n", "keyup");
  for (let i = 0; i < 10 && g.state === STATES.GAME_OVER; i++) H.tick();
  add("E8 NEXT RACE starts race 2, with its own length", g.state === STATES.COUNTDOWN && g.race.id === 2 && g.race.length === RACES[1].length);
  // Off the podium: nothing unlocks.
  setCareer(null);
  start(); settle(10); quietRoad();
  const L2 = g.race.length;
  g.player.z = L2 - 400;
  g.racers.forEach((r, i) => { r.z = i < 4 ? L2 - 300 + i * 10 : L2 - 900; r.speed = PHYS.maxSpeed; });
  let n = 0; while (g.state !== STATES.GAME_OVER && n++ < 60 * 20) { g.player.invuln = 99; H.tick(); }
  add("E9 finishing off the podium unlocks nothing", g.results && g.results.place > 3 && !g.results.unlockedNext && getCareer().unlocked === 1,
    g.results && `place ${g.results.place}`);
  H.tick();
  add("E10 ...and offers no NEXT RACE", !document.getElementById("go-next").classList.contains("show"));
}

// ═══ F. THE LADDER ITSELF ═══════════════════════════════════════════════════
{
  setCareer("{not json");
  add("F1 a corrupt save starts a fresh career", getCareer().unlocked === 1 && getCareer().selected === 1);
  setCareer({ unlocked: 3, selected: 2, best: { 1: { place: 2, time: 190 } } });
  add("F2 an unlocked race can be lined up", selectRace(3) && getCareer().selected === 3);
  add("F3 a locked one can't", !selectRace(5) && getCareer().selected === 3);
  add("F4 every race of the ladder is a sprint of at least ~12 km", RACES.every((r) => r.length >= 11800), RACES.map((r) => r.length).join(","));
  add("F5 the ladder gets harder: quicker, sharper rivals and busier roads",
    RACES.every((r, i) => i === 0 || (r.pace[1] >= RACES[i - 1].pace[1] && r.skill[0] >= RACES[i - 1].skill[0] && r.traffic >= RACES[i - 1].traffic)));
  // A whole race at top speed (no traffic, nobody in the way): over 3 minutes.
  setCareer(null);
  start(); g.racers.length = 0; quietRoad();
  let n = 0; while (g.state === STATES.RACE && n++ < 60 * 260) { quietRoad(); H.tick(); }
  add("F6 the shortest race, flat out and clean, still takes over 3 minutes",
    g.results && g.results.time >= 180 && g.results.time < 200, g.results && g.results.time.toFixed(2) + " s");
}

// ═══ G. THE PIXEL FONT ══════════════════════════════════════════════════════
{
  const { MISSING_GLYPHS } = await import("../src/render.js");
  add("G1 nothing drawn in all these races fell back to the '?' glyph", MISSING_GLYPHS.size === 0,
    "missing: " + [...MISSING_GLYPHS].map(c => JSON.stringify(c)).join(" "));
}

console.log("");
let ok = true;
for (const [l, p, d] of R) { if (!p) ok = false; console.log(`   ${p ? "PASS" : "FAIL"}  ${l}${p || !d ? "" : "  [" + d + "]"}`); }
console.log("\n" + (ok ? "=== RACE CLEAN ===" : "=== PROBLEMS ==="));
process.exit(ok ? 0 : 1);

// The RACE, end to end, against the REAL main.js (see harness.mjs): the grid
// and the launch, nitro (near misses, the slipstream, the tap), paint-trading
// with rivals, three lives and the DNF, the finish line, the results and the
// career ladder.
globalThis.__EXTRA_EXPORTS = ["nextRace", "onNearMiss", "applySoundChoice"];
const H = await import("./harness.mjs");
const { M, REC } = H;
const { g, STATES } = M;
const { PHYS, RACE, PALETTE } = await import("../src/config.js");
const { MARKER_Y } = await import("../src/hud.js");
const { TRAFFIC_SKINS } = await import("../src/sprites.js");
const { RACES, getCareer, selectRace } = await import("../src/career.js");
const { CARS, getSelectedId } = await import("../src/garage.js");
const { HALF_X, HALF_Z, laneX, TEMPERS, temperFor } = await import("../src/entities/racers.js");
const { project } = await import("../src/road.js");
// Thumbs on the game canvas (375 x 812 in the harness): x < 187 is the left half.
const cv = document.getElementById("game");
const thumb = (type, id, x, y = 600) => {
  const ev = { changedTouches: [{ identifier: id, clientX: x, clientY: y }], preventDefault() {} };
  for (const fn of cv._l[type] || []) fn(ev);
};
const bothDown = () => { thumb("touchstart", 41, 80); thumb("touchstart", 42, 300); };
const bothUp = () => { thumb("touchend", 41, 80); thumb("touchend", 42, 300); };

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
// Nothing on the road but what a test places (no traffic, no ramps).
const quietRoad = () => {
  g.traffic.list = []; g.traffic.nextRowZ = g.player.z + 1e6;
  if (g.ramps) { g.ramps.list = []; g.ramps.nextZ = g.player.z + 1e6; }
  if (g.cops) { g.cops.barrels = []; g.cops.booms = []; g.cops.helis = []; g.cops.phase = "wait"; g.cops.phaseT = 1e9; }
};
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
  const mid = g.racers.filter((r) => r.z === 12).map((r) => r.lane).sort().join("");
  const front = g.racers.filter((r) => r.z === 24).map((r) => r.lane).sort().join("");
  const quick = g.racers.reduce((a, b) => (b.pace > a.pace ? b : a));
  const slow2 = g.racers.slice().sort((a, b) => a.pace - b.pace).slice(0, 2);
  add("A3 the grid: you start last with a clear lane; the slowest two diagonally ahead, the quickest up your lane",
    mid === "13" && front === "024" && quick.lane === 2 && quick.z === 24 && slow2.every((r) => r.z === 12)
    && g.player.z === 0 && g.player.x === 0 && g.place === 6, `12 m: ${mid}, 24 m: ${front}, you P${g.place}`);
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
  add("B4 a full tank calls FULL TANK! and shows the NITRO button",
    g.player.nitro === 1 && g.shieldMsg === "FULL TANK!" && document.getElementById("btn-nitro").classList.contains("show"));
  H.key("Enter"); H.key("Enter", "keyup");
  for (let i = 0; i < 10 && g.player.boost <= 0; i++) H.tick();
  add("B5 the tap fires the whole tank as one FULL BLAST", g.player.boost > 0 && g.player.blast && g.player.nitro === 0 && g.shieldMsg === "FULL BLAST!", `boost ${g.player.boost.toFixed(2)}`);
  M.onNearMiss(0.5, 99, 0);
  add("B6 the bar doesn't fill while it burns", g.player.nitro === 0);
  let top = 0; for (let i = 0; i < 60 * 3; i++) { H.tick(); top = Math.max(top, g.player.speed); }
  add("B7 a real blast: well past 200 km/h, capped at blastFactor", top > PHYS.maxSpeed * PHYS.boostFactor && top <= PHYS.maxSpeed * RACE.blastFactor * (1 + RACE.draftSpeedBonus) + 1e-9, `${kmh(top).toFixed(0)} km/h`);
  const blastTop = top;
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

  // HOLD BOTH SIDES: burn the tank, any amount, holding your line.
  settle(3); quietRoad();
  const q = g.player;
  q.nitro = 0.5; q.x = 0; q.steerEased = 0; q.speed = PHYS.maxSpeed;
  const x0 = q.x;
  bothDown();
  H.run(RACE.nitroHoldDelay * 0.5);
  add("B10 a quick two-thumb overlap (shorter than the hold-in) burns nothing", q.nitro === 0.5 && !q.nitroHold, q.nitro.toFixed(3));
  let holdTop = 0, drift = 0;
  for (let i = 0; i < 60; i++) { H.tick(); holdTop = Math.max(holdTop, q.speed); drift = Math.max(drift, Math.abs(q.x - x0)); }
  add("B11 both sides held: a part-filled tank burns as it boosts", q.nitroHold && q.nitro < 0.5 - 0.2 && holdTop > PHYS.maxSpeed * 1.04,
    `tank ${q.nitro.toFixed(2)}, ${kmh(holdTop).toFixed(0)} km/h`);
  add("B12 ...the car holds its line (both thumbs = no steer)", drift < 0.5, `${drift.toFixed(2)} px`);
  const nm0 = q.nitro; M.onNearMiss(0, 99, 0);
  add("B13 ...and a near miss still tops the tank up mid-burn", q.nitro > nm0 + 0.1, `${nm0.toFixed(2)} -> ${q.nitro.toFixed(2)}`);
  until(() => q.nitro === 0, 180);
  H.tick();
  add("B14 the burn stops when the tank runs dry", q.nitro === 0 && !q.nitroHold && q.boost === 0);
  thumb("touchend", 41, 80);                 // lift the left: the right steers again
  const xs = q.x; H.run(0.3);
  add("B15 lift one thumb: you steer that way again at once", q.x > xs + 5, `${xs.toFixed(1)} -> ${q.x.toFixed(1)}`);
  thumb("touchend", 42, 300);
  add("B16 the full blast tops out higher than a hold", blastTop > holdTop + 2, `blast ${kmh(blastTop).toFixed(0)} vs hold ${kmh(holdTop).toFixed(0)} km/h`);
  // The tip: shown once a race until the gesture has been used.
  H.LS.delete("joshua1.tip.nitroHold");
  start(); settle(3); quietRoad();
  g.player.nitro = 0.25; M.onNearMiss(0, 99, 0);
  add("B17 the first nitro in the tank tells you how to use it", g.shieldMsg === "HOLD BOTH: NITRO", g.shieldMsg);
  g.player.nitro = 0.6; bothDown(); H.run(0.4); bothUp();
  start(); settle(3); quietRoad();
  g.player.nitro = 0.25; g.shieldMsg = ""; M.onNearMiss(0, 99, 0);
  add("B18 ...and once you've used it, never again", g.shieldMsg !== "HOLD BOTH: NITRO" && H.LS.get("joshua1.tip.nitroHold") === "1", g.shieldMsg);
}

// ═══ C. RIVALS ARE SOLID — contact is paint-trading, never a crash ══════════
{
  setCareer(null);
  start(); settle(12); quietRoad();
  const p = g.player, r = g.racers[0]; g.racers.length = 1;
  const half = g.map.roadHalfWidth, W2 = 2 * HALF_X, L2 = 2 * HALF_Z;
  const overlap = (a, b) => Math.min(W2 - Math.abs(a.x - b.x), L2 - Math.abs(a.z - b.z));
  // You steer INTO a rival alongside, for a second and a half.
  p.x = laneX(2, half); p.steerEased = 0;
  Object.assign(r, { z: p.z, x: laneX(3, half), speed: p.speed, lane: 3, think: 9, knock: 0, lift: 0 });
  const b0 = H.audioCalls("sfxBump").length;
  let worst = -99, crossed = false, rMax = r.x;
  H.key("ArrowRight");
  for (let i = 0; i < 90; i++) {
    r.think = 9; r.z = p.z; r.speed = p.speed;
    H.tick();
    worst = Math.max(worst, overlap(p, r)); rMax = Math.max(rMax, r.x);
    if (r.x - p.x <= 0) crossed = true;
  }
  H.key("ArrowRight", "keyup");
  add("C1 steer into a rival alongside: it's solid — you never overlap it or go through", worst <= 0.05 && !crossed && p.lives === 3,
    `worst overlap ${worst.toFixed(2)} px`);
  add("C2 ...you lean on it and shove it over, with the thud of contact", rMax > laneX(3, half) + 2 && H.audioCalls("sfxBump").length > b0,
    `rival ${laneX(3, half).toFixed(1)} -> ${rMax.toFixed(1)}`);
  // Rear-ending a slower rival: held behind it, at its speed.
  H.run(1); quietRoad();
  p.x = laneX(2, half);
  Object.assign(r, { x: p.x, lane: 2, z: p.z + 12, speed: 30, think: 9, knock: 0, lift: 0, boost: 0 });
  p.speed = 60;
  let through = false, punt = 0, prev = r.speed;
  for (let i = 0; i < 120; i++) {
    r.think = 9; r.lane = 2; prev = r.speed;
    H.tick();
    punt = Math.max(punt, r.speed - prev);
    if (r.z - p.z < L2 - 0.05) through = true;
  }
  add("C3 rear-end a slower rival: you're held behind it at its speed — you can't drive through it",
    !through && p.speed <= r.speed + 0.5 && p.lives === 3, `you ${p.speed.toFixed(1)} vs it ${r.speed.toFixed(1)} m/s`);
  add("C4 ...and the hit punts it ahead a touch", punt > 0.45, `+${punt.toFixed(2)} m/s in one frame`);
  // A faster rival from behind can't go through YOU either.
  H.run(1); quietRoad();
  p.x = laneX(2, half);
  Object.assign(r, { x: p.x, lane: 2, z: p.z - 15, speed: p.speed + 12, boost: 4, think: 9, knock: 0, lift: 0 });
  let thru = false;
  for (let i = 0; i < 150; i++) { r.think = 9; r.lane = 2; r.boost = Math.max(r.boost, 1); H.tick(); if (r.z > p.z - L2 + 0.05) thru = true; }
  add("C5 a faster rival rear-ending you can't drive through you (and it's no crash for you)", !thru && p.lives === 3,
    `it ${(r.z - p.z).toFixed(2)} m behind`);
  // A glancing touch slides by instead of snagging: a rival hugging your flank
  // (held 1.5 px into your side every frame) overtakes without ever being
  // checked down to your speed.
  r.boost = 0;
  H.run(1); quietRoad();
  p.x = laneX(2, half);
  Object.assign(r, { lane: 3, z: p.z - L2 - 0.5, speed: p.speed + 8, boost: 4, think: 9, knock: 0, lift: 0 });
  let n = 0, checked = false;
  while (r.z < p.z + L2 + 1 && n++ < 180) {
    r.think = 9; r.lane = 3; r.boost = Math.max(r.boost, 1); r.x = p.x + W2 - 1.5;
    H.tick();
    if (r.speed < p.speed + 2) checked = true;
  }
  add("C6 a glancing touch slides by: a close pass isn't snagged", r.z >= p.z + L2 + 1 && !checked, `${n} frames${checked ? ", checked down" : ""}`);
  // Rival on rival.
  start(); settle(8); quietRoad();
  const [a, b] = g.racers; g.racers.length = 2;
  Object.assign(a, { lane: 0, x: laneX(0, half), z: g.player.z + 40, speed: 40, think: 9, knock: 0, lift: 0, boost: 0 });
  Object.assign(b, { lane: 0, x: laneX(0, half), z: g.player.z + 25, speed: 60, think: 9, knock: 0, lift: 0, boost: 4 });
  let worst2 = -99;
  for (let i = 0; i < 150; i++) { a.think = b.think = 9; a.lane = b.lane = 0; a.speed = Math.min(a.speed, 40); H.tick(); worst2 = Math.max(worst2, overlap(a, b)); }
  add("C7 rivals are solid to each other too", worst2 <= 0.05, `worst overlap ${worst2.toFixed(2)}`);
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

// ═══ H. RACING FEEDBACK: places, takedowns, the last km, who's behind ═══════
{
  setCareer(null);
  start(); settle(10); quietRoad();
  const p = g.player, half = g.map.roadHalfWidth;
  const [r] = g.racers; g.racers.length = 1;
  Object.assign(r, { lane: 0, x: laneX(0, half), z: p.z - 30, think: 9 });
  H.run(1); g.shieldMsg = ""; g.shieldMsgTimer = 0;
  // A slower rival just ahead in the next lane: you pass it.
  Object.assign(r, { lane: 3, x: laneX(3, half), z: p.z + 12, speed: p.speed - 15, think: 9, boost: 0, knock: 0 });
  p.x = laneX(2, half); g.shieldMsgTimer = 0; g.msgPrio = 0;
  const tier0 = H.audioCalls("sfxComboTier").length;
  H.tick();
  const wasBehind = g.place === 2;
  until(() => g.place === 1, 150);
  add("H1 overtaking calls your new place, with a chime", wasBehind && g.place === 1 && g.shieldMsg === "P1!" && H.audioCalls("sfxComboTier").length > tier0, g.shieldMsg);
  // Now it re-passes you: no callout, the HUD place flashes red.
  H.run(1.2); g.shieldMsgTimer = 0;
  Object.assign(r, { z: p.z - 9, speed: p.speed + 20, boost: 4, think: 9 });
  H.tick();
  until(() => g.place === 2, 120);
  add("H2 losing a place: no callout, the place flashes red", g.place === 2 && g.shieldMsg !== "P2!" && g.placeFlash > 0 && !g.placeUp,
    `${g.shieldMsg} flash ${g.placeFlash.toFixed(2)} up ${g.placeUp}`);
  // A place callout never covers a more important one still showing.
  H.run(1.2); r.boost = 0;
  p.nitro = 0.99; M.onNearMiss(0, 99, 0);
  Object.assign(r, { z: p.z + 8, speed: p.speed - 20, x: laneX(3, half), lane: 3, think: 9 });
  H.tick();
  until(() => g.place === 1, 150);
  add("H3 a place gained doesn't cover FULL TANK! while it's still up", g.place === 1 && g.shieldMsg === "FULL TANK!", g.shieldMsg);
  // TAKEDOWN: shove a rival, it hits traffic.
  start(); settle(10); quietRoad();
  const q = g.player, v = g.racers[0]; g.racers.length = 1;
  q.x = laneX(2, half); q.nitro = 0;
  Object.assign(v, { lane: 2, x: laneX(2, half) + 2 * HALF_X + 0.5, z: q.z, speed: q.speed, think: 9, knock: 0, boost: 0, invuln: 0 });
  H.key("ArrowRight"); H.run(0.15); H.key("ArrowRight", "keyup");
  const touched = g.raceTime - (v.youHitAt ?? -99) < 0.3;
  car(v.z - q.z + 1.5, v.x - q.x, 5);
  const t0 = g.takedowns, k0 = v.crashes;        // (it may have crashed on its own already)
  until(() => v.crashes > k0, 30);
  add("H4 shove a rival into traffic: TAKEDOWN!, and a slug of nitro", touched && g.takedowns === t0 + 1 && g.shieldMsg === "TAKEDOWN!" && q.nitro >= RACE.takedownNitro - 1e-9,
    `touched ${touched}, takedowns ${g.takedowns}, msg ${g.shieldMsg}, tank ${q.nitro.toFixed(2)}`);
  // A rival that crashes on its own is no takedown.
  H.run(2); quietRoad();
  Object.assign(v, { lane: 0, x: laneX(0, half), z: q.z + 30, think: 9, invuln: 0 });
  v.youHitAt = -99;
  car(v.z - q.z + 2, v.x - q.x, 5);
  const t1 = g.takedowns, c1 = v.crashes;
  until(() => v.crashes > c1, 60);
  add("H5 a rival crashing on its own is no takedown", v.crashes > c1 && g.takedowns === t1);
  // The last kilometre is called, once.
  quietRoad();
  q.z = g.race.length - RACE.finalCallM - 40; v.z = q.z - 200;
  let calls = 0, prev = "";
  for (let i = 0; i < 120; i++) { H.tick(); if (g.shieldMsg === "FINAL KM!" && prev !== "FINAL KM!") calls++; prev = g.shieldMsg; }
  add("H6 FINAL KM! is called once, 1 km out", calls === 1 && g.finalCalled, `${calls} calls`);
  // Who's behind you: a marker for a rival off the bottom of the screen.
  start(); settle(6); quietRoad();
  const w = g.racers[0]; g.racers.length = 1;
  const at = (dz) => {
    Object.assign(w, { z: g.player.z + dz, x: laneX(1, half), lane: 1, speed: g.player.speed, think: 9 });
    H.REC.on = true; H.REC.list.length = 0; H.tick(); H.REC.on = false;
    return H.REC.list.filter((o) => o.y === MARKER_Y + 2 && o.w === 5 && o.c === PALETTE[w.swatch]).length;
  };
  add("H7 a rival closing from off the bottom of the screen gets a marker in its colour", at(-60) === 1);
  add("H8 ...but not once you can see it, nor when it's far back", at(-20) === 0 && at(-150) === 0);
  // The pack comes back to you, and waits for you (once the field has sorted
  // itself out after GO: section I).
  settle(10); quietRoad(); w.boost = 0;
  g.raceTime = Math.max(g.raceTime, RACE.bandWarmup + RACE.bandBlend + 1);
  Object.assign(w, { z: g.player.z - 260, speed: PHYS.maxSpeed * w.pace, think: 9 });
  H.run(8);
  const behind = w.speed / (PHYS.maxSpeed * w.pace);
  // (moved up the road at its own pace: a rival left 260 m back comes in on
  // CATCH-UP NITROUS, and no real one jumps from that to 280 m ahead)
  Object.assign(w, { z: g.player.z + 280, speed: PHYS.maxSpeed * w.pace, think: 9 });
  H.run(5);
  const ahead = w.speed / (PHYS.maxSpeed * w.pace);
  add("H9 a rival far behind pushes on past its pace, one far ahead eases off", behind > 1.05 && ahead < 0.95, `behind x${behind.toFixed(3)}, ahead x${ahead.toFixed(3)}`);
  // The road gets busier toward the line.
  const dm0 = g.traffic.densityMul;
  g.player.z = g.race.length * 0.9; H.tick();
  add("H10 traffic gets busier toward the line", dm0 < RACE.raceDensityStart + 0.1 && g.traffic.densityMul > RACE.raceDensityEnd - 0.1, `${dm0.toFixed(2)} -> ${g.traffic.densityMul.toFixed(2)}`);
}

// ═══ I. FAIR CATCH-UP: not at the start, not after a crash; the last 15% is yours ═
{
  setCareer(null);
  start(); settle(4); quietRoad();
  const p = g.player, half = g.map.roadHalfWidth, L = g.race.length;
  const w = g.racers[0]; g.racers.length = 1;
  // The pack-racing factor on the rival's top speed with it `dz` m from you.
  const bandAt = (dz) => {
    Object.assign(w, { z: p.z + dz, x: laneX(0, half), lane: 0, speed: PHYS.maxSpeed * w.pace, think: 9, boost: 0, band: NaN });
    until(() => !Number.isNaN(w.band));
    return w.band;
  };
  const full = 1 + RACE.bandBehind;
  const near = (a, b) => Math.abs(a - b) < 0.004;
  const early = [bandAt(-200), bandAt(280)];
  add("I1 no catch-up at all while the field sorts itself out after GO", g.raceTime < RACE.bandWarmup && early[0] === 1 && early[1] === 1, early.join(" / "));
  g.raceTime = RACE.bandWarmup + RACE.bandBlend / 2;
  const blend = bandAt(-200);
  g.raceTime = 60;
  const close = [bandAt(-8), bandAt(-RACE.bandBehindFrom + 1)], back = [bandAt(-70), bandAt(-200)];
  add("I2 ...then it blends in: nothing for a rival right on your tail, a few % for one well back",
    near(blend, 1 + RACE.bandBehind / 2) && close.every((b) => b === 1) && back[0] > 1 && near(back[1], full),
    `blend ${blend.toFixed(3)}, close ${close.join("/")}, back ${back.map((b) => b.toFixed(3)).join("/")}`);
  // A rival that crashes gets no push for a while: a takedown stays a takedown.
  quietRoad();
  Object.assign(w, { z: p.z + 30, x: laneX(0, half), lane: 0, speed: p.speed, think: 9, invuln: 0, boost: 0 });
  car(w.z - p.z + 2, w.x - p.x, 5);
  const c0 = w.crashes;
  until(() => w.crashes > c0, 60);
  const off = w.bandOff;
  const during = bandAt(-200);
  H.run(RACE.bandCrashOff + 0.3); quietRoad();
  const after = bandAt(-200);
  add("I3 a rival that has just crashed gets no catch-up push for a few seconds", w.crashes > c0 && off > RACE.bandCrashOff - 0.2 && during === 1 && near(after, full),
    `crashed ${w.crashes > c0}, off ${off.toFixed(2)}, during ${during}, after ${after.toFixed(3)}`);
  // The last 15% is yours: the push fades out, though a leader still eases off.
  const at = (frac, dz) => { p.z = L * frac; quietRoad(); return bandAt(dz); };
  const before = at(RACE.bandLateFrom - 0.01, -200);
  const fading = at((RACE.bandLateFrom + RACE.bandLateTo) / 2, -200);
  const gone = at(RACE.bandLateTo + 0.01, -200);
  const lead = at(0.9, 280);
  add("I4 the push is gone for the last 15% of the race (a late lead is yours), while a leader still eases off",
    near(before, full) && near(fading, 1 + RACE.bandBehind / 2) && gone === 1 && lead < 1 && RACE.bandLateTo === 0.85,
    `before ${before.toFixed(3)}, fading ${fading.toFixed(3)}, gone ${gone}, leader ${lead.toFixed(3)}`);
  // ...and the leader's ease doesn't fade at all: as much at the death as mid-race.
  const mid = at(0.5, 280), death = at(0.95, 280);
  add("I5 when you're behind late on, the rivals ahead ease off just as much as mid-race (no late edge for them)",
    near(mid, 1 - RACE.bandAhead) && near(death, mid), `mid-race ${mid.toFixed(3)}, last 5% ${death.toFixed(3)}`);
}
// The last 15% for real: race 1's quickest rival, an open road, you flat out.
{
  const finale = (gap, blast) => {
    setCareer(null); start(); settle(10);
    const p = g.player, L = g.race.length, half = g.map.roadHalfWidth;
    const r = g.racers.reduce((a, b) => (b.pace > a.pace ? b : a));
    g.racers.length = 0; g.racers.push(r);
    g.raceTime = 120;
    Object.assign(p, { z: L * 0.85, x: laneX(2, half), speed: PHYS.maxSpeed, nitro: blast ? 1 : 0, invuln: 0 });
    Object.assign(r, { z: p.z + gap, x: laneX(gap > 0 ? 3 : 2, half), lane: gap > 0 ? 3 : 2, speed: PHYS.maxSpeed * r.pace,
      nitro: 0, boost: 0, invuln: 0, bandOff: 0, knock: 0, grudge: 0 });
    quietRoad();
    if (blast) { H.key("Enter"); H.key("Enter", "keyup"); }
    let closest = Infinity;
    for (let i = 0; i < 60 * 60 && g.state === STATES.RACE; i++) {
      quietRoad(); g.player.lives = 3; H.tick();
      if (!g.finished) closest = Math.min(closest, Math.abs(r.z - g.player.z));
    }
    return { place: g.results ? g.results.place : g.state, closest };
  };
  const held = finale(-25, false), reel = finale(100, false), charge = finale(100, true);
  add("I6 a lead in the last 15% is yours to hold: 25 m clear of the quickest rival at 85%, flat out, you win", held.place === 1, `P${held.place}`);
  add("I7 ...and from behind a late charge can still win it: 100 m down at 85%, flat out you reel the leader in to 40 m, and on a full blast you catch it",
    reel.closest <= 40 && charge.place === 1, `flat out to within ${reel.closest.toFixed(1)} m (P${reel.place}); on a blast P${charge.place}`);
}

// ═══ J. THE SOUND OF SPEED: the last km, wind, the cruise, pass-bys, nitro, haptics ═
{
  const A = await import("../src/audio.js");
  const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
  const buzzes = [];
  navigator.vibrate = (pat) => { buzzes.push(pat); return true; };
  setCareer(null);
  start(); await flush(); settle(10); quietRoad();
  const p = g.player, half = g.map.roadHalfWidth, L = g.race.length;
  g.racers.length = 0;
  // The last kilometre lifts the default MP3 a semitone (its playback rate).
  const LIFT = Math.pow(2, 1 / 12);
  const lifted0 = A.soundState().lift;
  const log0 = H.AUDIO_LOG.length;
  p.z = L - RACE.finalCallM - 3; quietRoad();
  until(() => g.finalCalled, 60);
  const ramp = H.AUDIO_LOG.slice(log0).find((e) => e.node.kind === "buffersrc" && e.param === "playbackRate" && e.m === "linearRampToValueAtTime");
  add("J1 FINAL KM! lifts the default music a semitone (the MP3's playback rate glides up)",
    lifted0 === 1 && g.finalCalled && !!ramp && Math.abs(ramp.a[0] - LIFT) < 1e-6 && Math.abs(A.soundState().lift - LIFT) < 1e-6,
    `before ${lifted0}, ramp ${ramp && ramp.a[0]}, now ${A.soundState().lift}`);
  // Paused and resumed in the last km, it comes back lifted.
  H.key("p"); H.key("p", "keyup"); until(() => g.state === STATES.PAUSED);
  const pausedLift = A.soundState().lift;
  H.key("p"); H.key("p", "keyup"); until(() => g.state === STATES.RACE);
  add("J2 ...and a pause there doesn't lose it: the music restarts lifted", g.state === STATES.RACE && pausedLift === 1 && Math.abs(A.soundState().lift - LIFT) < 1e-6,
    `paused ${pausedLift}, resumed ${A.soundState().lift}`);
  // The next race starts level.
  start(); await flush();
  add("J3 a new race starts with the music level again", A.soundState().lift === 1, String(A.soundState().lift));
  // Wind: none standing still, a bed at top speed, more under nitro.
  const still = A.soundState().wind;
  settle(10); quietRoad(); g.racers.length = 0;
  const cruise = A.soundState().wind;
  g.player.nitro = 1; H.key("Enter"); H.key("Enter", "keyup"); until(() => g.player.boost > 0);
  H.run(0.5);
  const burning = A.soundState().wind;
  add("J4 the wind: silent on the grid, a bed at top speed, louder while nitro burns", still === 0 && cruise > 0.02 && burning > cruise * 1.2,
    `${still} / ${cruise.toFixed(4)} / ${burning.toFixed(4)}`);
  // The engine eases back after a few seconds flat out, and comes straight
  // forward when something happens (nitro).
  H.run(4.5); quietRoad();
  until(() => g.player.boost <= 0, 300);
  H.run(10); quietRoad();
  const eased = A.soundState().duck;
  g.player.nitro = 1; H.key("Enter"); H.key("Enter", "keyup"); until(() => g.player.boost > 0);
  H.run(0.6);
  const back = A.soundState().duck;
  add("J5 a long flat-out cruise eases the engine back; nitro brings it straight forward", eased < 0.8 && back > 0.95, `${eased.toFixed(3)} -> ${back.toFixed(3)}`);
  // Nitro by ear: a full blast sweeps the music bus filter open from a muffle.
  const sweepLog = H.AUDIO_LOG.filter((e) => e.node.kind === "filter" && e.param === "frequency" && e.m === "setValueAtTime" && e.a[0] === 380);
  add("J6 lighting nitro sweeps the music from a muffle back open", sweepLog.length >= 1, String(sweepLog.length));
  // A rival going past close by is heard, from its side; one far across is not.
  start(); await flush(); settle(8); quietRoad();
  const r = g.racers[0]; g.racers.length = 1;
  p.x = laneX(2, half);
  let n0 = H.audioCalls("sfxRivalPass").length;
  Object.assign(r, { lane: 3, x: laneX(3, half), z: g.player.z - 8, speed: g.player.speed + 12, think: 9, boost: 0 });
  r.passSide = -1;
  until(() => r.z > g.player.z + 3, 120);
  const heard = H.audioCalls("sfxRivalPass").slice(n0);
  const fromRight = heard.length === 1 && heard[0][1] > 0;
  g.player.x = laneX(0, half);
  n0 = H.audioCalls("sfxRivalPass").length;
  Object.assign(r, { lane: 4, x: laneX(4, half), z: g.player.z - 8, speed: g.player.speed + 12, think: 9 });
  r.passSide = -1;
  until(() => r.z > g.player.z + 3, 120);
  const farHeard = H.audioCalls("sfxRivalPass").length - n0;
  add("J7 a rival passing a lane over is heard going by, from its side; one four lanes over is not", fromRight && farHeard === 0,
    `near ${heard.map((c) => c[1].toFixed(2)).join(",")}, far ${farHeard}`);
  // Haptics: a crash, a takedown and a full blast buzz; a near miss doesn't;
  // VIBRATE OFF silences it.
  start(); settle(8); quietRoad(); g.racers.length = 0;
  buzzes.length = 0;
  M.onNearMiss(0, 99, 0);
  const afterMiss = buzzes.length;
  g.player.nitro = 1; H.key("Enter"); H.key("Enter", "keyup"); until(() => g.player.boost > 0);
  const afterBlast = buzzes.length;
  H.run(4.5); quietRoad();
  car(10, 0, 5);
  until(() => g.player.lives < 3, 60);
  const afterCrash = buzzes.length;
  M.applySoundChoice({ dataset: { buzz: "0" } });
  const off0 = buzzes.length;
  g.player.nitro = 1; g.player.boost = 0; H.run(2); H.key("Enter"); H.key("Enter", "keyup"); until(() => g.player.boost > 0);
  const offAfter = buzzes.length;
  M.applySoundChoice({ dataset: { buzz: "1" } });
  add("J8 a crash and a full blast buzz the phone, a near miss doesn't, and VIBRATE OFF silences it",
    afterMiss === 0 && afterBlast === 1 && afterCrash === 2 && offAfter === off0,
    `miss ${afterMiss}, blast ${afterBlast}, crash ${afterCrash}, off ${offAfter - off0}`);
  // ...and a takedown buzzes too (a double pulse).
  start(); settle(10); quietRoad();
  const q = g.player, v = g.racers[0]; g.racers.length = 1;
  q.x = laneX(2, half);
  Object.assign(v, { lane: 2, x: laneX(2, half) + 2 * HALF_X + 0.5, z: q.z, speed: q.speed, think: 9, knock: 0, boost: 0, invuln: 0 });
  H.key("ArrowRight"); H.run(0.15); H.key("ArrowRight", "keyup");
  car(v.z - q.z + 1.5, v.x - q.x, 5);
  const b0 = buzzes.length, t0 = g.takedowns, k0 = v.crashes;
  until(() => v.crashes > k0, 30);
  const tdBuzz = buzzes.slice(b0).find((b) => Array.isArray(b));
  add("J9 a takedown buzzes a double pulse", g.takedowns === t0 + 1 && !!tdBuzz, `takedowns ${g.takedowns - t0}, ${JSON.stringify(buzzes.slice(b0))}`);
  delete navigator.vibrate;
}

// ═══ K. RIVALS WITH CHARACTER: temperaments, and a grudge after a takedown ═══
{
  // Each car keeps its temperament all career; the grid shows no names over
  // the cars (the user: "dont display the player names during start").
  setCareer({ unlocked: 3, selected: 1, best: {} });
  H.seed(5); g.state = STATES.TITLE; H.tick();
  H.key("Enter"); H.key("Enter", "keyup");
  until(() => g.state === STATES.COUNTDOWN, 20);
  const fixed1 = g.racers.every((r) => r.temper === temperFor(r.carId));
  H.REC.on = true; H.REC.list.length = 0; H.tick(); H.REC.on = false;
  // A name plate: a dark bar a text line tall, just above a rival's roof.
  const plated = g.racers.filter((r) => {
    const s = project(g.map, g.player.z, g.player.x, r);
    return s && H.REC.list.some((o) => o.c === PALETTE[0] && o.h >= 8 && o.h <= 12 && o.w >= 8
      && Math.abs(o.x + o.w / 2 - s.sx) < 5 && o.y > s.sy - 26 && o.y < s.sy - 8);
  }).length;
  const gridSize = g.racers.length;
  setCareer({ unlocked: 3, selected: 3, best: {} });
  g.state = STATES.TITLE; H.tick();
  H.key("Enter"); H.key("Enter", "keyup");
  until(() => g.state === STATES.COUNTDOWN, 20);
  const fixed3 = g.racers.every((r) => r.temper === temperFor(r.carId));
  const kinds = new Set(Object.values({ rosso: 0, midnight: 0, jade: 0, phantom: 0, sunburst: 0 }).map((_, i) => temperFor(["rosso", "midnight", "jade", "phantom", "sunburst"][i])));
  add("K1 every rival car keeps its temperament (all five kinds in the garage), and the grid shows no names over the cars",
    fixed1 && fixed3 && kinds.size === 5 && gridSize === 5 && plated === 0, `plated ${plated} of ${gridSize}`);
  setCareer(null);

  // BLOCKER: tuck in close behind it and it takes your lane (once, and holds it)...
  start(); settle(10); quietRoad();
  const p = g.player, half = g.map.roadHalfWidth;
  const b = g.racers[0]; g.racers.length = 1;
  p.x = laneX(2, half);
  const blockAt = () => Object.assign(b, { temper: "blocker", lane: 3, x: laneX(3, half), z: p.z + 15, speed: p.speed - 2, think: 0, blockCool: 0, holdT: 0, boost: 0, knock: 0, invuln: 0 });
  blockAt();
  until(() => b.lane === 2, 60);
  const took = b.lane === 2 && b.holdT > RACE.blockHoldS - 1.1;
  // ...but never when you'd have nowhere to go round it.
  quietRoad(); blockAt();
  car(4, laneX(3, half) - p.x, p.speed - 5);           // traffic just ahead of you, both sides
  car(20, laneX(1, half) - p.x, p.speed - 5);
  H.run(0.6);
  add("K2 a BLOCKER takes your lane when you tuck in close behind it, but never when you've no lane to get round it",
    took && b.lane === 3, `took ${took} (hold ${b.holdT.toFixed(2)}), boxed-in lane ${b.lane}`);

  // BULLY: alongside you it drifts over, then leans in: a smaller shove than
  // one you start, at most every 8 s...
  start(); settle(10); quietRoad();
  const q = g.player, u = g.racers[0]; g.racers.length = 1;
  q.x = laneX(2, half);
  const bullyAt = (extra = {}) => Object.assign(u, { temper: "bully", lane: 3, x: laneX(3, half), z: q.z, speed: q.speed, think: 9, leanCool: 0, lean: 0, boost: 0, knock: 0, invuln: 0, grudge: 0, ...extra });
  bullyAt();
  until(() => u.lean === 1, 10);
  const warned = u.lean === 1, x0 = u.x;
  let step = 0, last = u.x;                             // the warning is a slow drift, not a lurch
  for (let i = 0; i < 60 && u.lean === 1; i++) { H.tick(); if (u.lean === 1) step = Math.max(step, Math.abs(u.x - last)); last = u.x; }
  const drift = x0 - u.x;
  u.youHitAt = undefined;
  until(() => u.youHitAt !== undefined, 60);
  const shoveP = q.bounce;
  H.run(3);
  add("K3 a BULLY alongside warns (a slow drift your way), then leans in: you're shoved less than by a contact you start",
    warned && drift > 1 && drift <= RACE.bullyWarnPx + 1.5 && step < 0.35 && Math.abs(shoveP + RACE.bullyShovePx) < 0.6 && u.lean === 0,
    `warned ${warned}, drift ${drift.toFixed(2)} (max step ${step.toFixed(2)}), shove ${shoveP && shoveP.toFixed(2)}, lean ${u.lean}`);
  // ...never toward traffic, never in the last 15 s (unless you took it down).
  quietRoad(); bullyAt({ leanCool: 0 });
  car(25, laneX(1, half) - q.x, q.speed - 1);
  H.run(0.4);
  const blockedLean = u.lean;
  q.z = g.race.length - q.speed * (RACE.bullyQuietS - 3); quietRoad(); bullyAt();
  H.run(0.4);
  const lateLean = u.lean;
  bullyAt({ grudge: 1 });
  H.run(0.3);
  const grudgeLean = u.lean;
  add("K4 ...but never with traffic where it would push you, nor in the last 15 s unless you've taken it down",
    blockedLean === 0 && lateLean === 0 && grudgeLean > 0, `toward traffic ${blockedLean}, late ${lateLean}, late with a grudge ${grudgeLean}`);

  // WILDCARD's form swings wide; an ACE barely varies.
  start(); settle(2);
  const [w1, a1] = g.racers;
  Object.assign(w1, { temper: "wildcard", skill: 0.5 }); Object.assign(a1, { temper: "ace", skill: 0.5 });
  const range = { w: [9, -9], a: [9, -9] };
  for (let s = 0; s <= 120; s += 3) {
    g.raceTime = 20 + s; H.tick(); H.tick();
    range.w = [Math.min(range.w[0], w1.skillNow), Math.max(range.w[1], w1.skillNow)];
    range.a = [Math.min(range.a[0], a1.skillNow), Math.max(range.a[1], a1.skillNow)];
  }
  const ws = range.w[1] - range.w[0], as = range.a[1] - range.a[0];
  add("K5 a WILDCARD's form swings wide (so it misreads traffic most), an ACE's barely", ws > 0.35 && as < 0.12 && as > 0.05,
    `wildcard ${ws.toFixed(3)}, ace ${as.toFixed(3)}`);

  // CLOSER: a full tank is saved for the last kilometre.
  start(); settle(10); quietRoad();
  const c = g.racers[0]; g.racers.length = 1;
  const cl = (dz) => Object.assign(c, { temper: "closer", lane: 0, x: laneX(0, half), z: g.player.z + dz, speed: g.player.speed, nitro: 1, boost: 0, think: 9 });
  cl(40);
  H.run(2); quietRoad();
  const saved = c.boost === 0 && c.nitro === 1;
  g.player.z = g.race.length - RACE.closerFromM + 50; quietRoad(); cl(40);
  until(() => c.boost > 0, 60);
  add("K6 a CLOSER sits on a full tank until the last kilometre, then fires it", saved && c.boost > 0, `saved ${saved}, late boost ${c.boost.toFixed(2)}`);

  // GRUDGE: take a rival down and it comes for you, marked, through your tow.
  start(); settle(10); quietRoad();
  const me = g.player, v = g.racers[0]; g.racers.length = 1;
  me.x = laneX(2, half); me.nitro = 0;
  const shoveIn = () => {
    Object.assign(v, { temper: "ace", lane: 2, x: laneX(2, half) + 2 * HALF_X + 0.5, z: me.z, speed: me.speed, think: 9, knock: 0, boost: 0, invuln: 0 });
    H.key("ArrowRight"); H.run(0.15); H.key("ArrowRight", "keyup");
    car(v.z - me.z + 1.5, v.x - me.x, 5);
    const c0 = v.crashes;
    until(() => v.crashes > c0, 30);
  };
  shoveIn();
  const marked = v.grudge === 1 && g.shieldMsg === "TAKEDOWN!";
  H.run(2); quietRoad();
  Object.assign(v, { lane: 3, x: laneX(3, half), z: me.z - 30, speed: me.speed, think: 0, invuln: 0, knock: 0, boost: 0 });
  me.x = laneX(2, half);
  until(() => v.lane === 2, 60);
  const chased = v.lane === 2;
  const sharp = v.skillNow >= v.skill + RACE.grudgeSkill - TEMPERS.ace.swing - 1e-9;
  // The mark over its roof, in its colour.
  Object.assign(v, { z: me.z + 20, x: laneX(3, half), lane: 3, think: 9 });
  H.REC.on = true; H.REC.list.length = 0; H.tick(); H.REC.on = false;
  const mark = H.REC.list.some((o) => o.w === 5 && o.h === 1 && o.c === PALETTE[v.swatch]);
  add("K7 a rival you take down holds a GRUDGE: marked over its roof, sharper, and it moves into your lane to ride your tow",
    marked && chased && sharp && mark, `marked ${marked}, chased ${chased}, sharp ${sharp} (${v.skillNow.toFixed(2)}), mark drawn ${mark}`);
  // Take it down again: the tank fills right up.
  H.run(1.5); quietRoad();
  me.nitro = 0; me.boost = 0;
  shoveIn();
  add("K8 take the same rival down again: TAKEDOWN X2! and a full tank", v.grudge === 2 && g.shieldMsg === "TAKEDOWN X2!" && me.nitro >= 1 - 1e-9,
    `grudge ${v.grudge}, msg ${g.shieldMsg}, tank ${me.nitro.toFixed(2)}`);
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

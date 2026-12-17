// THINGS IN THE AIR, against the REAL main.js (harness.mjs): RAMPS and the
// jumps they launch (you and the rivals), and the POLICE HELICOPTER with its
// burning barrels (and what they do to the rivals).
globalThis.__EXTRA_EXPORTS = ["hudData"];
const H = await import("./harness.mjs");
const { M } = H;
const { g, STATES } = M;
const { PHYS, RACE, PALETTE } = await import("../src/config.js");
const { TRAFFIC_SKINS } = await import("../src/sprites.js");
const { laneX, HALF_X, drawRacerLights } = await import("../src/entities/racers.js");
const { airHeight } = await import("../src/entities/ramps.js");
const { project } = await import("../src/road.js");
const C = await import("../src/entities/cops.js");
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
  g.cops.barrels = []; g.cops.booms = []; g.cops.helis = []; g.cops.phase = "wait"; g.cops.phaseT = 1e9;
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
  // The next one falls due inside the run-in: it's skipped.
  g.player.z = g.race.length - RACE.rampEndGapM - RACE.rampSpawnAheadM - 100;
  g.ramps.list = []; g.ramps.nextZ = g.race.length - RACE.rampEndGapM + 50;
  for (let i = 0; i < 60 * 4; i++) { g.player.invuln = 99; g.player.lives = 3; H.tick(); }
  add("R2 ...and none in the run-in to the line", g.ramps.nextZ > g.race.length - RACE.rampEndGapM + 50 && g.ramps.list.length === 0,
    `next ${(g.race.length - g.ramps.nextZ).toFixed(0)} m from the line, ramps ${g.ramps.list.map((r) => (g.race.length - r.z).toFixed(0)).join(",")}`);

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
  // You never come down ON a car: on one, or just short of one (too close to
  // steer round), the jump carries you on past it, and it counts as flown
  // over. d: how far past the spot you'd come down on the car will be by then;
  // dx: how far across; late: put it there only once you're that far through
  // the flight (on the way down, where it's steep).
  const landOn = (d, dx = 0, late = 0) => {
    H.run(1.2); quietRoad(); g.racers.length = 0;
    Object.assign(p, { x: laneX(2, half), speed: PHYS.maxSpeed, invuln: 0, lives: 3, bounce: 0 });
    ramp(8, p.x);
    until(() => { p.speed = PHYS.maxSpeed; return p.air > 0; }, 30);
    const base = p.airT;
    until(() => { p.speed = PHYS.maxSpeed; return 1 - p.air / p.airT >= late; }, 60);
    const c = car((p.speed - 15) * p.air + d, dx, 15);
    let h0 = airHeight(p), maxStep = 0, n = 0;
    while (p.air > 0 && n++ < 200) {
      p.speed = PHYS.maxSpeed; H.tick();
      const h = airHeight(p); maxStep = Math.max(maxStep, Math.abs(h - h0)); h0 = h;
    }
    for (let k = 0; k < 90 && p.lives === 3; k++) { p.speed = PHYS.maxSpeed; H.tick(); }
    return { d, dx, crashed: p.lives < 3, over: c.flownBy === p, carried: +(p.airT - base).toFixed(2), maxStep: +maxStep.toFixed(2) };
  };
  const onCars = [-4, 0, 4, 10].map((d) => landOn(d)).concat([landOn(0, 0, 0.8)]);
  add("R7 come down on a car (or just short of one) and the jump carries you past it, untouched, and it counts as flown over; the height never jumps",
    onCars.every((x) => !x.crashed && x.over && x.carried > 0 && x.maxStep < 1), JSON.stringify(onCars));
  const aside = landOn(0, laneX(3, half) - laneX(2, half)), past = landOn(34);
  add("R7b ...only that one: a car a lane over, or well past where you land, is yours to steer round (drive on into it and it's a crash)",
    !aside.crashed && aside.carried === 0 && past.crashed && past.carried === 0, JSON.stringify([aside, past]));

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
  // A rival coming down on a car is carried past it too.
  H.run(1); quietRoad();
  q.x = laneX(0, half);
  Object.assign(r, { lane: 3, x: laneX(3, half), z: q.z + 30, speed: q.speed, think: 9, boost: 0, invuln: 0, knock: 0, crashes: 0 });
  ramp(42, laneX(3, half));
  until(() => r.air > 0, 60);
  const rBase = r.airT, rc = car(r.z - q.z + (r.speed - 15) * r.air, laneX(3, half) - q.x, 15);   // where it comes down
  until(() => !(r.air > 0), 150);
  H.run(0.5);
  add("R9b a rival coming down on a car is carried past it too", r.airT > rBase && r.crashes === 0 && !rc.smashed && rc.z < r.z,
    `carried ${(r.airT - rBase).toFixed(2)} s, crashes ${r.crashes}, car smashed ${!!rc.smashed}, car ${(rc.z - r.z).toFixed(1)} m ahead`);
  // In the air nothing is a near miss: nothing can touch you up there, so
  // nothing is near. The same shave on the ground is a PERFECT!.
  g.racers.length = 0;
  const SK = TRAFFIC_SKINS[0], EDGE = PHYS.carHalfWidth + (SK.w * SK.scale / 2) * 0.85 * 0.70;
  const shaveNow = () => {
    const w0 = H.audioCalls("sfxWhoosh").length, p0 = H.audioCalls("sfxPerfect").length, c0 = g.chain;
    const up = q.air > 0, c = car(3, EDGE + 1, 5);
    until(() => c.nearMissed, 90);
    return { up, judgedUp: q.air > 0, combo: g.chain - c0,
      perfect: H.audioCalls("sfxPerfect").length - p0, whoosh: H.audioCalls("sfxWhoosh").length - w0 };
  };
  H.run(1); quietRoad(); q.x = laneX(2, half); H.run(0.6);
  const onGround = shaveNow();
  H.run(0.6); quietRoad(); q.x = laneX(2, half);
  ramp(8, q.x);
  until(() => q.air > 0, 30);
  const inAir = shaveNow();
  until(() => !(q.air > 0), 120);
  add("R11 in the air nothing is a near miss (the same shave on the ground is a PERFECT!)",
    !onGround.up && onGround.perfect === 1 && onGround.combo === 1
    && inAir.up && inAir.judgedUp && inAir.combo === 0 && inAir.perfect === 0 && inAir.whoosh === 0,
    `ground ${JSON.stringify(onGround)}, air ${JSON.stringify(inAir)}`);
}

// ═══ C. THE POLICE HELICOPTER ════════════════════════════════════════════════
{
  H.LS.delete("joshua1.career.v1");
  start(); settle(10); quietRoad();
  const p = g.player, half = g.map.roadHalfWidth, L = g.race.length;
  g.racers.length = 0;
  const lane = (x) => Math.max(0, Math.min(4, Math.floor((x + half) / (2 * half / 5))));
  const rearm = () => Object.assign(g.cops, { phase: "off", phaseT: 0, sortie: 0, helis: [], barrels: [], booms: [], drops: 0 });
  // Drive on untouchable (a barrel or a car could otherwise end the test).
  const ghost = (secs) => { for (let i = 0; i < Math.round(secs * 60); i++) { g.player.invuln = 99; g.player.lives = 3; H.tick(); } };
  // Only inside its window of the race: none early, runs in the middle, none late.
  p.z = L * 0.05; rearm(); ghost(6);
  const early = g.cops.helis.length;
  p.z = L * 0.2;
  const s0 = H.audioCalls("startHeliSound").length;
  let up = false;
  for (let i = 0; i < 60 * 6 && !up; i++) { g.player.invuln = 99; H.tick(); up = g.cops.helis.length > 0; }
  const heard = H.audioCalls("startHeliSound").length > s0;
  const stop0 = H.audioCalls("stopHeliSound").length;
  ghost(12);                                            // its run: in, drops, out
  const quiet = H.audioCalls("stopHeliSound").length > stop0 && g.cops.helis.length === 0;
  p.z = L * 0.9; Object.assign(g.cops, { phase: "wait", phaseT: 0.5 });
  ghost(8);
  const late = g.cops.helis.length;
  add("C1 the chopper comes only in the middle of the race (none early, no new runs late), its rotor heard while it's up",
    early === 0 && up && heard && quiet && late === 0, `early ${early}, up ${up}, rotor ${heard}, gone quiet ${quiet}, late ${late}`);
  // Every barrel is telegraphed, and they land all over the road, some on you.
  p.z = L * 0.2; quietRoad(); rearm(); p.x = laneX(2, half);
  const every = RACE.heliEvery; RACE.heliEvery = 2;
  const lanes = [], aims = [];
  let reticle = false;
  for (let i = 0; i < 60 * 70; i++) {
    g.player.invuln = 99; g.player.lives = 3;
    if (i % 30 === 0 && g.cops.helis.some((h) => h.aiming)) {
      H.REC.on = true; H.REC.list.length = 0; H.tick(); H.REC.on = false;
      if (H.REC.list.some((o) => o.w === 12 && o.h === 1 && (o.c === PALETTE[6] || o.c === PALETTE[5]))) reticle = true;
    } else H.tick();
    for (const b of g.cops.barrels) if (!b.seen) { b.seen = true; lanes.push(lane(b.x)); aims.push(b.aimed); }
    g.cops.barrels = g.cops.barrels.filter((b) => b.z > g.player.z + 5);   // (drive through them untouched)
  }
  RACE.heliEvery = every;
  const mine = lanes.filter((l) => l === 2).length;
  add("C2 every barrel is telegraphed: a blinking reticle on the road for over a second before it lands",
    lanes.length >= 8 && aims.every((a) => a >= C.AIM_TIME - 1e-9) && reticle, `${lanes.length} drops, shortest aim ${Math.min(...aims).toFixed(2)} s, reticle ${reticle}`);
  // Your lane takes more than a random lane's fifth (some drops are aimed at
  // you), but most land elsewhere.
  add("C3 they land all over the road: some aimed at your lane, most elsewhere",
    mine / lanes.length > 0.15 && mine / lanes.length < 0.5 && new Set(lanes).size >= 4,
    `lanes ${lanes.join("")} (yours ${(100 * mine / lanes.length).toFixed(0)}%)`);
  // A drop never closes the road: it leaves at least two lanes open around it.
  const env = (list) => ({ playerZ: p.z, playerX: p.x, playerSpeed: 60, map: g.map, traffic: { list }, ramps: { list: [] } });
  const dz = C.dropDist();
  const at = (l, dzOff = 0, speed = 0) => ({ x: laneX(l, half), z: p.z + dz + dzOff, speed, smashed: false });
  const sys = { barrels: [] };
  const three = C.dropLanes(sys, env([at(0), at(1), at(2)]), p.z + dz);
  const two = C.dropLanes(sys, env([at(0), at(1)]), p.z + dz);
  const coming = C.dropLanes(sys, env([at(0), at(1), at(4, -30, 23)]), p.z + dz);    // a car that will be there when you are
  sys.barrels = [{ x: laneX(3, half), z: p.z + dz + 5, hit: false }];
  const withBarrel = C.dropLanes(sys, env([at(0), at(1)]), p.z + dz);
  add("C4 a drop never closes the road: with traffic (where it'll be when you get there) or barrels near, two lanes always stay open",
    three.length === 0 && two.join("") === "234" && coming.length === 0 && withBarrel.length === 0,
    `three ${three}, two ${two}, coming ${coming}, with a barrel ${withBarrel}`);

  // A barrel you hit goes up: a crash.
  start(); settle(10); quietRoad();
  const q = g.player; g.racers.length = 0;
  q.x = laneX(2, half);
  const boom0 = H.audioCalls("sfxExplosion").length;
  g.cops.barrels.push({ x: q.x, z: q.z + 25, flame: 0, hit: false });
  const l0 = q.lives;
  until(() => q.lives < l0, 60);
  add("C5 run into a burning barrel: it goes up and it's a crash", q.lives === l0 - 1 && g.cops.booms.length >= 1 && H.audioCalls("sfxExplosion").length > boom0,
    `lives ${l0}->${q.lives}, booms ${g.cops.booms.length}`);
  // ...unless you fly over it off a ramp.
  H.run(2); quietRoad(); q.x = laneX(2, half); q.speed = PHYS.maxSpeed; q.invuln = 0;
  ramp(8, q.x);
  until(() => q.air > 0, 30);
  const bar = { x: q.x, z: q.z + 14, flame: 0, hit: false };
  g.cops.barrels.push(bar);
  const l1 = q.lives;
  until(() => !(q.air > 0), 120);
  H.tick();
  add("C6 ...fly over it off a ramp and it's untouched (it counts as BIG AIR!)", q.lives === l1 && !bar.hit && g.shieldMsg === "BIG AIR!",
    `lives ${l1}->${q.lives}, barrel hit ${bar.hit}, ${g.shieldMsg}`);

  // Rivals steer round barrels...
  start(); settle(10); quietRoad();
  const me = g.player, r = g.racers[0]; g.racers.length = 1;
  me.x = laneX(0, half);
  Object.assign(r, { temper: "ace", skill: 0.6, lane: 3, x: laneX(3, half), z: me.z + 20, speed: me.speed, think: 0, boost: 0, invuln: 0, knock: 0, crashes: 0 });
  const rb = { x: laneX(3, half), z: r.z + 60, flame: 0, hit: false };
  g.cops.barrels.push(rb);
  until(() => r.z > rb.z + 5, 200);
  add("C7 a rival sees a burning barrel ahead and steers round it", r.crashes === 0 && r.lane !== 3 && !rb.hit, `crashes ${r.crashes}, lane ${r.lane}`);
  // ...but shove one into a barrel and that's a TAKEDOWN (and a blast).
  H.run(1); quietRoad();
  me.x = laneX(2, half); me.nitro = 0;
  Object.assign(r, { lane: 2, x: laneX(2, half) + 10.5, z: me.z, speed: me.speed, think: 9, knock: 0, boost: 0, invuln: 0 });
  H.key("ArrowRight"); H.run(0.15); H.key("ArrowRight", "keyup");
  const tb = { x: r.x, z: r.z + 2, flame: 0, hit: false };
  g.cops.barrels.push(tb);
  const td0 = g.takedowns;
  until(() => tb.hit, 30);
  add("C8 shove a rival into a barrel: it goes up, and it's a TAKEDOWN", tb.hit && g.takedowns === td0 + 1 && g.cops.booms.length >= 1,
    `barrel hit ${tb.hit}, takedowns ${g.takedowns - td0}`);

  // Traffic that runs into a barrel is knocked off the road, the barrel goes up.
  start(); settle(10); quietRoad();
  g.racers.length = 0;
  const tc = car(30, laneX(4, half) - g.player.x, 25);
  const trb = { x: laneX(4, half), z: g.player.z + 45, flame: 0, hit: false };
  g.cops.barrels.push(trb);
  until(() => trb.hit, 120);
  add("C9 a car of traffic that runs into a barrel is knocked off the road, and the barrel goes up", tc.smashed && trb.hit && !g.cops.barrels.includes(trb),
    `smashed ${tc.smashed}, barrel hit ${trb.hit}`);

  // You fly OVER a barrel: come down on one, or just short of one (too close
  // to steer round after touchdown), and the jump carries you on past it.
  {
    start(); settle(10); quietRoad();
    const s = g.player, hf = g.map.roadHalfWidth;
    // d: the barrel's distance past takeoff; late: drop it only once the car
    // is that far through its flight (on its way down, where it's steep).
    const jumpAt = (d, late = 0) => {
      H.run(1); quietRoad(); g.racers.length = 0;
      Object.assign(s, { x: laneX(2, hf), speed: PHYS.maxSpeed, invuln: 0, lives: 3, bounce: 0 });
      ramp(8, s.x);
      until(() => { s.speed = PHYS.maxSpeed; return s.air > 0; }, 30);
      const base = s.airT, z0 = s.z, bar = { x: s.x, z: z0 + d, flame: 0, hit: false };
      until(() => { s.speed = PHYS.maxSpeed; return 1 - s.air / s.airT >= late; }, 60);
      g.cops.barrels.push(bar);
      let h0 = airHeight(s), maxStep = 0, n = 0;
      while (s.air > 0 && n++ < 200) {
        s.speed = PHYS.maxSpeed; H.tick();
        const h = airHeight(s); maxStep = Math.max(maxStep, Math.abs(h - h0)); h0 = h;
      }
      for (let k = 0; k < 45 && s.lives === 3; k++) { s.speed = PHYS.maxSpeed; H.tick(); }
      return { d, crashed: s.lives < 3, hit: bar.hit, carried: +(s.airT - base).toFixed(2), maxStep: +maxStep.toFixed(2) };
    };
    const runs = [42, 50, 58, 66, 74].map((d) => jumpAt(d)).concat([jumpAt(52, 0.8)]);
    add("C10 come down on a burning barrel (or just short of one) and the jump carries you past it, untouched; the height never jumps",
      runs.every((x) => !x.crashed && !x.hit && x.carried > 0 && x.maxStep < 1), JSON.stringify(runs));
    const beyond = jumpAt(88);
    add("C11 ...only that far: a barrel well past where you land is yours to steer round (drive on into it and it's a crash)",
      beyond.crashed && beyond.hit && beyond.carried === 0, JSON.stringify(beyond));
  }
  // ...and so is a rival.
  {
    start(); settle(10); quietRoad();
    const q = g.player, r = g.racers[0], hf = g.map.roadHalfWidth; g.racers.length = 1;
    q.x = laneX(0, hf);
    Object.assign(r, { lane: 3, x: laneX(3, hf), z: q.z + 30, speed: q.speed, think: 9, boost: 0, invuln: 0, knock: 0, crashes: 0, damage: 0 });
    ramp(42, laneX(3, hf));
    until(() => r.air > 0, 60);
    const base = r.airT, rb = { x: r.x, z: r.z + r.speed * r.air, flame: 0, hit: false };   // where it comes down
    g.cops.barrels.push(rb);
    until(() => !(r.air > 0), 150);
    H.run(0.5);
    add("C12 a rival coming down on a barrel is carried over it too", r.airT > base && r.crashes === 0 && !rb.hit,
      `carried ${(r.airT - base).toFixed(2)} s, crashes ${r.crashes}, barrel hit ${rb.hit}`);
  }
}

// ═══ D. MORE CHOPPERS, AND BARRELS THAT HURT THE RIVALS ═════════════════════
{
  H.LS.delete("joshua1.career.v1");
  start(); settle(4); quietRoad();
  const p = g.player, half = g.map.roadHalfWidth, L = g.race.length;
  g.racers.length = 0;
  // They come more often: a run every heliEvery s, the first dropping
  // heliDrops barrels, each of a pair heliPairDrops (2-3; it was 1-2).
  p.z = L * 0.2;
  Object.assign(g.cops, { phase: "off", phaseT: 0, sortie: 0, helis: [], barrels: [], booms: [], drops: 0 });
  const plans = [], gaps = [];
  let exitAt = null, prev = g.cops.phase;
  const t0 = g.raceTime;
  for (let i = 0; i < 60 * 75; i++) {
    g.player.invuln = 99; g.player.lives = 3; H.tick();
    const ph = g.cops.phase;
    if (ph === "enter" && prev !== "enter") { plans.push(g.cops.helis.map((h) => h.left)); if (exitAt !== null) gaps.push(g.raceTime - exitAt); }
    if (ph === "wait" && prev === "exit") exitAt = g.raceTime;
    prev = ph;
  }
  const perMin = g.cops.drops / ((g.raceTime - t0) / 60);
  const [lo, hi] = RACE.heliPairDrops;
  add("D1 the chopper comes more often: a run every heliEvery s, 3 barrels on the first, 2-3 from each of a pair (10+ a minute)",
    plans.length >= 3 && plans[0].join() === String(RACE.heliDrops) && RACE.heliDrops === 3 && lo === 2 && hi === 3
    && plans.slice(1).every((pl) => pl.length === 2 && pl.every((n) => n >= lo && n <= hi))
    && gaps.length >= 2 && gaps.every((d) => Math.abs(d - RACE.heliEvery) < 0.1) && perMin >= 10,
    `runs ${plans.map((pl) => pl.join("+")).join(", ")}, gaps ${gaps.map((d) => d.toFixed(1)).join("/")}, ${perMin.toFixed(1)} a minute`);

  // A rival that runs into a barrel: a harder hit than traffic (speed, and
  // its catch-up held off longer), DAMAGED, and it smokes.
  const rival = () => {
    start(); settle(10); quietRoad();
    const me = g.player, r = g.racers[0]; g.racers.length = 1;
    me.x = laneX(0, half); me.nitro = 0;
    Object.assign(r, { temper: "ace", lane: 3, x: laneX(3, half), z: me.z + 30, speed: 55, think: 99, invuln: 0, boost: 0, nitro: 0,
      knock: 0, damage: 0, out: false, crashes: 0, bandOff: 0, grudge: 0, lift: 0, lean: 0 });
    return r;
  };
  // Smoke puffs (translucent fills) on and just behind the rival's car.
  const smokeAt = (r) => {
    Object.assign(r, { invuln: 0, z: g.player.z + 25 });
    H.REC.on = true; H.REC.list.length = 0; H.tick(); H.REC.on = false;
    const s = project(g.map, g.player.z, g.player.x, r);
    return s ? H.REC.list.filter((o) => typeof o.c === "string" && o.c.startsWith("rgba(")
      && Math.abs(o.x - s.sx) <= 6 && o.y >= s.sy - 12 && o.y <= s.sy + 24).length : -1;
  };
  let r = rival();
  const clean = smokeAt(r);
  r.z = g.player.z + 30;
  const b1 = { x: r.x, z: r.z + 4, flame: 0, hit: false };
  g.cops.barrels.push(b1);
  let before = r.speed;
  until(() => { if (!b1.hit) before = r.speed; return b1.hit; }, 30);
  const keep = r.speed / before, off = r.bandOff;
  const wisp = smokeAt(r);
  r.damage = 2;
  const thick = smokeAt(r);
  add("D2 a rival that runs into a barrel is hit harder than by traffic (down to 30% of its speed, no catch-up for 10 s), and it smokes (more after a second)",
    b1.hit && Math.abs(keep - RACE.barrelHitKeep) < 0.02 && RACE.barrelHitKeep < 0.45 && Math.abs(off - RACE.barrelBandOff) < 0.05
    && !r.out && clean === 0 && wisp === 3 && thick === 5,
    `hit ${b1.hit}, kept ${keep.toFixed(3)}, catch-up off ${off.toFixed(2)} s, out ${r.out}, puffs ${clean}/${wisp}/${thick}`);
  // ...and it stays slower for the rest of the race: pinned beside you (no
  // catch-up, no tow), it tops out barrelDamage under an undamaged car.
  const cruise = (dmg) => {
    Object.assign(r, { damage: dmg, invuln: 0, bandOff: 0, boost: 0, lift: 0, lean: 0, lane: 3, x: laneX(3, half) });
    for (let i = 0; i < 60 * 12; i++) { r.z = g.player.z + 10; r.nitro = 0; r.think = 99; quietRoad(); H.tick(); }
    return r.speed;
  };
  const v0 = cruise(0), v1 = cruise(1);
  add("D3 ...and it's slower for the rest of the race: a damaged rival tops out 4% down", Math.abs(v1 / v0 - (1 - RACE.barrelDamage)) < 0.003,
    `undamaged ${v0.toFixed(2)}, damaged ${v1.toFixed(2)} m/s (x${(v1 / v0).toFixed(3)})`);

  // Its third barrel puts it OUT, like your third life: a DNF.
  r = rival();
  r.damage = RACE.barrelsOut - 1;
  const me = g.player;
  const b3 = { x: r.x, z: r.z + 4, flame: 0, hit: false };
  g.cops.barrels.push(b3);
  until(() => b3.hit, 30);
  const called = g.shieldMsg, aheadOnRoad = r.z > me.z;
  H.tick();
  const lastInOrder = g.order[g.order.length - 1] === r && g.place === 1;
  const bar = M.hudData().field;
  // It's no longer a car on the track: no tow off it, no contact with it.
  const bump0 = H.audioCalls("sfxBump").length;
  me.x = r.x; me.z = r.z - 12; H.tick();
  const tow = me.draft;
  me.x = r.x - 8; me.z = r.z; me.bounce = 0;
  for (let i = 0; i < 3; i++) H.tick();
  const touched = H.audioCalls("sfxBump").length - bump0;
  add("D4 its third barrel puts it OUT (a DNF): called by name, straight to the back of the order (and off the progress bar)",
    r.out && called === r.name + " OUT!" && aheadOnRoad && lastInOrder && bar.length === 1 && bar[0].isPlayer,
    `out ${r.out}, called "${called}", order last ${lastInOrder}, P${g.place}, bar ${bar.length}`);
  add("D5 ...a wreck, not a racer: no slipstream off it, no contact with it", tow === 0 && touched === 0, `tow ${tow}, bumps ${touched}`);
  // It coasts to a stop on the verge, scorched and burning, with no lights.
  for (let i = 0; i < 60 * 4; i++) { quietRoad(); H.tick(); }
  const parked = r.speed < 0.01 && Math.abs(Math.abs(r.x) - (half + RACE.outVergePx)) < 0.01;
  me.z = r.z - 20; me.x = 0; me.invuln = 0;
  H.REC.on = true; H.REC.list.length = 0; H.tick(); H.REC.on = false;
  const charred = H.REC.list.some((o) => o.c === "IMG" && o.a === 0.6);
  // (fire on the wreck itself, not just anywhere on the screen)
  const ws = project(g.map, me.z, me.x, r);
  const fire = ws ? H.REC.list.filter((o) => (o.c === PALETTE[9] || o.c === PALETTE[5])
    && o.x >= ws.sx - 4 && o.x <= ws.sx + 4 && o.y >= ws.sy - 14 && o.y <= ws.sy + 4).length : 0;
  const ctx = document.getElementById("game").getContext("2d");
  H.REC.on = true; H.REC.list.length = 0;
  drawRacerLights(ctx, [r], g.map, me.z, me.x, true);
  const wreckLamps = H.REC.list.length;
  r.out = false;
  drawRacerLights(ctx, [r], g.map, me.z, me.x, true);
  // (a running one's two tail lamps; its glow and headlight throw come too)
  const runningLamps = H.REC.list.filter((o) => o.c === PALETTE[9] && o.w === 2 && o.h === 2).length;
  r.out = true; H.REC.on = false;
  add("D6 ...it coasts to a stop on the verge, scorched dark and burning, its tail lamps dead",
    parked && charred && fire >= 4 && wreckLamps === 0 && runningLamps === 2,
    `speed ${r.speed.toFixed(2)}, x ${r.x.toFixed(1)}, charred ${charred}, fire px ${fire}, lamps ${wreckLamps}/${runningLamps}`);
  // The results: a DNF, behind everyone who finished.
  me.z = L - 30; quietRoad();
  until(() => g.state === STATES.GAME_OVER, 60 * 8);
  const rows = g.results ? g.results.rows : [];
  const row = rows.find((x) => x.name === r.name);
  add("D7 ...and the results list it as a DNF, last", !!row && row.time === Infinity && rows[rows.length - 1] === row,
    rows.map((x) => `${x.name} ${Number.isFinite(x.time) ? x.time.toFixed(1) : "DNF"}`).join(", "));
  const mineRow = rows.find((x) => x.isPlayer);
  add("D7b every rival's row carries its car for the podium (yours is drawn from the garage)",
    rows.length > 1 && rows.filter((x) => !x.isPlayer).every((x) => { const rv = g.racers.find((q) => q.name === x.name); return !!rv && x.sprite === rv.sprite && Array.isArray(x.sprite); })
      && !!mineRow && !mineRow.sprite,
    rows.map((x) => `${x.name} ${x.sprite ? "car" : "-"}`).join(", "));

  // Shove a rival into its last barrel: WRECKED!
  r = rival();
  r.damage = RACE.barrelsOut - 1;
  const you = g.player;
  you.x = laneX(2, half);
  Object.assign(r, { lane: 2, x: laneX(2, half) + 10.5, z: you.z, speed: you.speed, think: 9 });
  H.key("ArrowRight"); H.run(0.15); H.key("ArrowRight", "keyup");
  const wb = { x: r.x, z: r.z + 2, flame: 0, hit: false };
  g.cops.barrels.push(wb);
  const td0 = g.takedowns;
  until(() => wb.hit, 30);
  add("D8 shove a rival into its last barrel: a TAKEDOWN that puts it out, called WRECKED!", wb.hit && r.out && g.takedowns === td0 + 1 && g.shieldMsg === "WRECKED!",
    `hit ${wb.hit}, out ${r.out}, takedowns ${g.takedowns - td0}, "${g.shieldMsg}"`);
}

add("R10 nothing drawn fell back to the '?' glyph", MISSING_GLYPHS.size === 0, [...MISSING_GLYPHS].join(""));

console.log("");
let ok = true;
for (const [l, p, d] of R) { if (!p) ok = false; console.log(`   ${p ? "PASS" : "FAIL"}  ${l}${p || !d ? "" : "  [" + d + "]"}`); }
console.log("\n" + (ok ? "=== AIR CLEAN ===" : "=== PROBLEMS ==="));
process.exit(ok ? 0 : 1);

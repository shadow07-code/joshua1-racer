// Verifies the feel systems that carried over into the racing game, against
// the REAL main.js (see harness.mjs). Racing itself is tested in verify_race.
globalThis.__EXTRA_EXPORTS = ["updateWreck", "onBump", "rivalCrashed"];
const H = await import("./harness.mjs");
const { M, REC } = H;
const { g, STATES } = M;
const { PALETTE, RACE, PHYS, W, H: CH, PLAYER_Y, DAYNIGHT } = await import("../src/config.js");
const hud = await import("../src/hud.js");

const R = [];
const add = (label, pass, detail = "") => R.push([label, !!pass, detail]);
const WHITE = PALETTE[1], GOLD = PALETTE[5];
const within = (r, x0, y0, x1, y1) => r.x >= x0 && r.x <= x1 && r.y >= y0 && r.y <= y1;
// A fresh race, driven "blind" (no steering) for `settle` seconds to get up to
// speed. Invulnerable while settling: a blind car WILL hit traffic. The rivals
// are taken off the road so they can't bump the car out of a test's set-up
// (racing is verify_race's job). Then every test-relevant state is put back to
// clean.
const fresh = (settle = 0) => {
  H.seed(7); if (g.state !== STATES.TITLE) g.state = STATES.TITLE; H.tick(); H.startRace();
  g.racers.length = 0;
  // These checks are about traffic and feel: no ramps, no chopper (its
  // barrels knock traffic off the road) — verify_air covers those.
  g.ramps.list = []; g.ramps.nextZ = 1e9;
  Object.assign(g.cops, { phase: "wait", phaseT: 1e9, helis: [], barrels: [], booms: [] });
  for (let i = 0; i < Math.round(settle * 60); i++) { g.player.invuln = 99; g.player.lives = 3; H.tick(); }
  if (settle) {
    H.run(0.5);   // let any freeze / shove from the settle finish
    Object.assign(g.player, { invuln: 0, lives: 3, bounce: 0, nitro: 0, boost: 0 });
    Object.assign(g, { chain: 0, chainTimer: 0, hitStop: 0, hitStopCool: 0, crashFlash: 0, crashFx: 0 });
  }
};
const liveCar = () => g.traffic.list.find((c) => !c.smashed && !c.oncoming);
const sections = (process.argv[2] || "0123456789abcdefg").split("");

// Isolate the road: no spawns, no wrong-way cars — only what a test places.
let SKIN = null;
function quietRoad() {
  SKIN = SKIN || (g.traffic.list.find((c) => !c.oncoming) || {}).skin;
  g.traffic.list = [];
  g.traffic.nextRowZ = g.player.z + 1e6;
  g.traffic.nextOncomingZ = g.player.z + 1e6;
}
// One controlled near miss: a slow car 12px beside the player, driven past.
function nearMiss(dx = 12) {
  const c = { skin: SKIN, z: g.player.z + 3, x: g.player.x + dx, laneIdx: 0, speed: 5, cruise: 5,
    passed: false, nearMissed: false, driftVx: 0, pendingDriftVx: 0, signalT: 0, sigPhase: 0, closingVx: 0 };
  g.traffic.list.push(c);
  let n = 0;
  while (!c.nearMissed && n++ < 120) H.tick();
  return c.nearMissed;
}
const EMERALD = PALETTE[17];
const MAPS_CITY_HALF = (await import("../src/maps.js")).MAPS.city.roadHalfWidth;

// ═══ 0. IMPACT FREEZES SHOW THE IMPACT (pre-existing bug) ════════════════════
if (sections.includes("0")) {
  fresh(8);
  g.player.invuln = 0;
  const car = liveCar(); car.z = g.player.z + 1; car.x = g.player.x;
  H.tick();                                   // the crash frame: sets the 0.13 s freeze
  add("0a (setup) a survivable crash froze the game", g.hitStop > 0 && g.player.lives === 2);
  REC.on = true; REC.list = []; H.tick(); REC.on = false;   // a frame INSIDE the freeze
  const red = REC.list.filter((r) => r.c === PALETTE[6]).length;
  add("0b the freeze frame shows the red crash flash", red > 200, `${red} red cells`);
  add("0c ...and the white contact burst at the car", REC.list.some((r) => r.c === WHITE && Math.abs(r.y - PLAYER_Y) <= 8));
  // Tap-fired nitrous: its 80 ms freeze must show the fire flash.
  fresh(8);
  g.player.nitro = 1;
  M.fireNitro();
  REC.on = true; REC.list = []; H.tick(); REC.on = false;
  const white = REC.list.filter((r) => r.c === WHITE && r.w === 2 && r.h === 2).length;
  add("0d the nitrous fire freeze shows its white flash", g.hitStop > 0 && white > 200, `${white} white cells, hitStop ${g.hitStop}`);
}

// ═══ 6. SHAVES JUDGED HONESTLY — closest approach, against the real hitbox ═══
if (sections.includes("6")) {
  fresh(8); quietRoad();
  const EDGE = PHYS.carHalfWidth + (SKIN.w * SKIN.scale / 2) * 0.85 * 0.70;   // centre distance where hitboxes meet
  const shave = (daylight) => {
    H.run(0.6);                                   // clear the hit-stop throttle
    const w0 = H.audioCalls("sfxWhoosh").length, p0 = H.audioCalls("sfxPerfect").length, c0 = g.chain, n0 = g.player.nitro;
    const c = { skin: SKIN, z: g.player.z + 3, x: g.player.x + EDGE + daylight, laneIdx: 0, speed: 5, cruise: 5,
      passed: false, nearMissed: false, driftVx: 0, pendingDriftVx: 0, signalT: 0, sigPhase: 0, closingVx: 0 };
    g.traffic.list.push(c);
    let n = 0, stopped = false;
    while (!c.nearMissed && n++ < 120) H.tick();
    stopped = g.hitStop > 0;
    return { whoosh: H.audioCalls("sfxWhoosh").length - w0, perfect: H.audioCalls("sfxPerfect").length - p0,
      combo: g.chain - c0, nitro: +(g.player.nitro - n0).toFixed(4), stopped, lives: g.player.lives };
  };
  let r = shave(1);
  add("6a sprites touching (1 px daylight): PERFECT!, whoosh and the freeze", r.perfect === 1 && r.whoosh === 1 && r.stopped && r.combo === 1 && r.lives === 3, JSON.stringify(r));
  r = shave(4);
  add("6b close (4 px): whoosh, but no PERFECT and no freeze", r.whoosh === 1 && r.perfect === 0 && !r.stopped && r.combo === 1, JSON.stringify(r));
  r = shave(8);
  add("6c comfortable (8 px): a near miss, quietly (no whoosh)", r.whoosh === 0 && r.perfect === 0 && r.combo === 1, JSON.stringify(r));
  r = shave(18 - EDGE + 1);
  add("6d outside the old 18 px window: nothing", r.combo === 0 && r.whoosh === 0, JSON.stringify(r));
  // Nitro keeps the old precision scale: centre distance 12 px is tightness 1/3,
  // so the first pass of a chain fills nitroPerNearMiss x (1 + 0.5 x 1/3).
  g.chain = 0; g.chainTimer = 0; g.player.nitro = 0; H.run(3);
  r = shave(12 - EDGE);
  const want = +(RACE.nitroPerNearMiss * (1 + 0.5 / 3)).toFixed(4);
  add("6e a 12 px pass fills the nitro bar by exactly its precision share", r.nitro === want, JSON.stringify(r) + " want " + want);
  // Ghosting THROUGH a car while invulnerable is contact, not a shave.
  H.run(3);
  g.player.invuln = 5;
  r = shave(-3);
  add("6f invulnerable pass-through (overlap) scores nothing and pops no PERFECT", r.combo === 0 && r.perfect === 0 && r.whoosh === 0 && r.lives === 3, JSON.stringify(r));
  g.player.invuln = 0;
  // The closest point counts, not whichever frame the check happened to read.
  H.run(3);
  {
    const w0 = H.audioCalls("sfxPerfect").length;
    const c = { skin: SKIN, z: g.player.z + 5, x: g.player.x + EDGE + 9, laneIdx: 0, speed: 5, cruise: 5,
      passed: false, nearMissed: false, driftVx: 0, pendingDriftVx: 0, signalT: 0, sigPhase: 0, closingVx: 0 };
    g.traffic.list.push(c);
    let dipped = false, n = 0;
    while (!c.nearMissed && n++ < 120) {
      const dz = c.z - g.player.z;
      if (!dipped && dz < 1) { c.x = g.player.x + EDGE + 1; dipped = true; }      // brushes it mid-pass
      else if (dipped && dz < -3) c.x = g.player.x + EDGE + 9;                     // then opens up again
      H.tick();
    }
    add("6g the CLOSEST point of the pass is what's judged (a mid-pass brush = PERFECT)", H.audioCalls("sfxPerfect").length - w0 === 1);
  }
  // Wrong-way cars are judged the same way as they flash past.
  H.run(3);
  {
    const c0 = g.chain, w0 = H.audioCalls("sfxWhoosh").length;
    const c = { skin: SKIN, z: g.player.z + 40, x: g.player.x + EDGE + 3, laneIdx: 0, speed: -27, cruise: null, oncoming: true,
      passed: false, nearMissed: false, driftVx: 0, pendingDriftVx: 0, signalT: 0, sigPhase: 0, closingVx: 0 };
    g.traffic.list.push(c);
    let n = 0; while (!c.nearMissed && n++ < 200) H.tick();
    add("6h a wrong-way shave is judged too (whoosh at 3 px)", g.chain === c0 + 1 && H.audioCalls("sfxWhoosh").length - w0 === 1 && g.player.lives === 3);
  }
}

// ═══ 7. CONTACT — a crash is two bodies meeting, and both react ═════════════
if (sections.includes("7")) {
  const setupHit = (dxOff, fromBehind = true, oncoming = false) => {
    fresh(10); quietRoad();
    const c = { skin: SKIN, z: g.player.z + (fromBehind ? 1 : 3), x: g.player.x + dxOff, laneIdx: 2, speed: oncoming ? -27 : 12,
      cruise: oncoming ? null : 12, oncoming, passed: false, nearMissed: false, driftVx: 0, pendingDriftVx: 0, signalT: 0, sigPhase: 0, closingVx: 0 };
    g.traffic.list.push(c);
    g.player.invuln = 0;
    return c;
  };
  // Rear-end, player slightly LEFT of the car's centre.
  let c = setupHit(2);
  const px0 = g.player.x, cx0 = c.x;
  H.tick();                                        // the crash frame
  add("7a (setup) crashed", g.player.lives === 2 && g.hitStop > 0);
  add("7b no teleport: the player hasn't jumped sideways on the crash frame", Math.abs(g.player.x - px0) < 1.5, `moved ${(g.player.x - px0).toFixed(2)} px`);
  const xsP = [], xsC = [];
  while (g.hitStop > 0) { H.tick(); xsP.push(g.player.x); }
  add("7c the impact freeze holds the moment of contact (nobody moves during it)", xsP.every((x) => Math.abs(x - px0) < 1.5));
  const spd0 = c.speed;
  for (let i = 0; i < 24; i++) { H.tick(); xsP.push(g.player.x); xsC.push(c.x); }
  const pMove = g.player.x - px0, cMove = c.x - cx0;
  add("7d the player is SHOVED clear, away from the car (~9 px, eased)", pMove < -7.5 && pMove > -10.5, `${pMove.toFixed(2)} px`);
  const steps = xsP.slice(-24).map((x, i, a) => (i ? Math.abs(x - a[i - 1]) : 0));
  add("7e ...over several frames, never more than 2.5 px in one", Math.max(...steps) <= 2.5 && steps.filter((d) => d > 0.2).length >= 4, `max step ${Math.max(...steps).toFixed(2)}`);
  add("7f the car you hit is jolted the OTHER way (~5 px) and stays in its lane", cMove > 4 && cMove < 5.5, `${cMove.toFixed(2)} px`);
  add("7g ...and, rear-ended, it is punted ahead", spd0 > 12 + RACE.crashKnockSpeed - 0.5, `speed ${spd0.toFixed(2)} (cruise 12)`);
  H.run(2.5);
  add("7h ...then settles back to its cruise", Math.abs(c.speed - 12) < 0.01, c.speed.toFixed(2));
  // Head-on with a wrong-way car: sideways jolt only.
  c = setupHit(-2, false, true);
  const hx0 = c.x;
  H.run(0.5);
  add("7i head-on (wrong-way): jolted sideways ~5 px, speed untouched", g.player.lives === 2 && Math.abs(c.speed + 27) < 1e-9 && c.x - hx0 < -4 && c.x - hx0 > -5.5, `moved ${(c.x - hx0).toFixed(2)}`);
  // The fatal hit: the shove still plays out, in slow motion, inside the wreck.
  c = setupHit(2);
  g.player.lives = 1;
  const pxF = g.player.x;
  H.tick();
  add("7j (setup) the fatal hit started the wreck", g.wreck > 0);
  const mid = [];
  while (g.state === STATES.RACE) { H.tick(); mid.push(g.player.x - pxF); }
  const half = mid[Math.floor(mid.length / 3)];
  add("7k in the wreck the shove plays in slow motion (partial after 1/3, most by the end)",
    half < -1 && half > -7 && mid[mid.length - 1] < -6.5, `1/3: ${half.toFixed(2)}  end: ${mid[mid.length - 1].toFixed(2)}`);
  // Knocks never shove a car off the tarmac, even from the outside lane.
  fresh(10); quietRoad();
  const edgeCar = { skin: SKIN, z: g.player.z + 1, x: MAPS_CITY_HALF - 8, laneIdx: 4, speed: 12, cruise: 12, passed: false, nearMissed: false,
    driftVx: 0, pendingDriftVx: 0, signalT: 0, sigPhase: 0, closingVx: 0 };
  g.traffic.list.push(edgeCar);
  g.player.x = edgeCar.x - 4; g.player.invuln = 0;
  H.tick(); H.run(0.6);
  add("7l a knocked car never leaves the tarmac", edgeCar.x <= MAPS_CITY_HALF - 6 + 1e-9, edgeCar.x.toFixed(2));
}

// ═══ 8. CRASH RECOVERY lands in time — spawning restarts at the horizon ═════
if (sections.includes("8")) {
  const { VIEW_AHEAD } = await import("../src/road.js");
  fresh(60);
  const edge = () => g.player.z + VIEW_AHEAD + 2;
  const visible0 = new Set(g.traffic.list.filter((c) => c.z <= edge()));
  const all0 = new Set(g.traffic.list);
  // (5 m of margin: the crash frame itself moves everyone a metre or so.)
  const beyondSet = new Set(g.traffic.list.filter((c) => c.z > edge() + 5 && !c.oncoming && !c.smashed));
  const beyond0 = g.traffic.list.filter((c) => c.z > edge() && !c.oncoming && !c.smashed).length;
  const oncoming0 = new Set(g.traffic.list.filter((c) => c.oncoming));
  add("8a (setup) there is unseen traffic past the horizon", beyond0 > 0 && g.traffic.nextRowZ > edge() + 50, `${beyond0} cars, cursor +${(g.traffic.nextRowZ - g.player.z).toFixed(0)} m`);
  const car = liveCar(); const hitCar = g.traffic.list.find((c) => !c.smashed && !c.oncoming && c.z > g.player.z && c.z < edge());
  hitCar.z = g.player.z + 1; hitCar.x = g.player.x;
  const rows0 = g.traffic.rowsSpawned;
  H.tick();
  add("8b (setup) crashed", g.player.lives === 2);
  add("8c every car you could SEE is still there", [...visible0].every((c) => g.traffic.list.includes(c)));
  add("8d the unseen rows past the horizon were withdrawn", ![...beyondSet].some((c) => g.traffic.list.includes(c)), `${[...beyondSet].filter((c) => g.traffic.list.includes(c)).length} of ${beyondSet.size} remain`);
  add("8e wrong-way cars keep their own schedule (untouched)", [...oncoming0].every((c) => g.traffic.list.includes(c)));
  // New rows spawn on the next UPDATE — which the crash's impact freeze holds off.
  // (After a freeze the fixed-step accumulator can need one extra frame.)
  let guard = 0; while ((g.hitStop > 0 || guard === 0) && guard++ < 30) H.tick();
  const t0 = g.raceTime; guard = 0; while (g.raceTime === t0 && guard++ < 5) H.tick();
  const newRows = g.traffic.list.filter((c) => !all0.has(c) && !c.oncoming).sort((a, b) => a.z - b.z);
  const firstNew = newRows[0];
  add("8f spawning restarted AT the horizon", firstNew && firstNew.z - g.player.z < VIEW_AHEAD + 10, firstNew && `first new car at +${(firstNew.z - g.player.z).toFixed(1)} m`);
  const firstRowCars = newRows.filter((c) => Math.abs(c.z - firstNew.z) < 3).length;
  add("8g ...and it is the breather (one car)", firstRowCars === 1, `${firstRowCars} cars`);
  // A second crash while the cursor is already at the horizon is a no-op.
  H.run(1.6);
  const n0 = g.traffic.list.length, cur0 = g.traffic.nextRowZ;
  const { pullSpawnToHorizon } = await import("../src/entities/traffic.js");
  g.traffic.nextRowZ = g.player.z + 50;
  pullSpawnToHorizon(g.traffic, g.player.z);
  add("8i nothing is withdrawn when the cursor is inside the horizon", g.traffic.list.length === n0 && g.traffic.nextRowZ === g.player.z + 50);
  g.traffic.nextRowZ = cur0;
}

// ═══ 9. STEERING INPUT — one side steers; BOTH held = hold your line (nitro) ═
if (sections.includes("9")) {
  const IN = await import("../src/input.js");
  const steer = () => IN.getInput().steer;
  const cv = document.getElementById("game");
  const touch = (type, id, x, y = 600) => { const ev = { changedTouches: [{ identifier: id, clientX: x, clientY: y }], preventDefault() {} }; for (const fn of cv._l[type] || []) fn(ev); };
  const pad = (side, type) => { const el = document.getElementById(side === "L" ? "btn-steer-left" : "btn-steer-right"); for (const fn of el._l[type] || []) fn({ preventDefault() {}, pointerId: 1 }); };
  IN.releaseAllInput();
  // Screen halves (the main mobile control).
  touch("touchstart", 1, 90);                        add("9a left half held: steer -1", steer() === -1);
  touch("touchstart", 2, 290);                       add("9b right thumb lands while left is held: the car holds its line (both = the nitro gesture)", steer() === 0 && IN.getInput().both === true, steer());
  touch("touchend", 2, 290);                         add("9c lift the right: falls back to the left still held", steer() === -1);
  touch("touchstart", 3, 290); touch("touchend", 1, 90); add("9d lift the older left: stays right", steer() === 1);
  touch("touchend", 3, 290);                         add("9e both up: 0", steer() === 0);
  touch("touchstart", 4, 90);  touch("touchmove", 4, 290); add("9f a thumb sliding across the middle steers the new way", steer() === 1);
  touch("touchmove", 4, 290);                        add("9g ...and moving within a half doesn't re-order anything", steer() === 1);
  touch("touchend", 4, 290);
  touch("touchstart", 5, 290, 100);                  add("9h the neutral top band still never steers", steer() === 0);
  touch("touchend", 5, 290, 100);
  // Keyboard.
  H.key("ArrowLeft");  H.key("ArrowRight");          add("9i keys: both arrows held -> hold the line", steer() === 0 && IN.getInput().both);
  H.key("ArrowRight"); /* auto-repeat keydown */      add("9j key auto-repeat changes nothing", steer() === 0 && IN.getInput().both);
  H.key("ArrowLeft");  /* repeat of the older key */  add("9k ...even for the older key", steer() === 0 && IN.getInput().both);
  H.key("ArrowRight", "keyup");                      add("9l release right: back to left", steer() === -1 && !IN.getInput().both);
  H.key("ArrowLeft", "keyup");                       add("9m keys up: 0", steer() === 0);
  // On-screen pads.
  pad("R", "pointerdown"); pad("L", "pointerdown");  add("9n pads: both pads held -> hold the line", steer() === 0 && IN.getInput().both);
  pad("L", "pointerup");                             add("9o release left pad: back to right", steer() === 1);
  pad("R", "pointerup");                             add("9p pads up: 0", steer() === 0);
  // Mixed sources follow recency too.
  pad("L", "pointerdown"); touch("touchstart", 6, 290); add("9q a pad and the other screen half count as both too", steer() === 0 && IN.getInput().both);
  // Backgrounding still releases EVERYTHING.
  H.key("ArrowLeft");
  IN.releaseAllInput();                              add("9r releaseAllInput clears every held source", steer() === 0);
  touch("touchstart", 7, 90);                        add("9s ...and input works normally after it", steer() === -1);
  IN.releaseAllInput();
  // End to end: a two-thumb reversal costs only its overlap (both held = hold
  // the line), and the car snaps out of it — no slow ease-in from rest after.
  fresh(15); quietRoad();
  const t = [];
  for (const overlap of [0, 150]) {
    g.player.x = 10; g.player.steerEased = 0;
    touch("touchstart", 11, 90); H.run(0.34);
    const x0 = g.player.x;
    touch("touchstart", 12, 290);
    let f = 0, lifted = false;
    while (g.player.x < x0 + 3 && f++ < 60) { if (!lifted && f * 16.67 >= overlap) { touch("touchend", 11, 90); lifted = true; } H.tick(); }
    touch("touchend", 11, 90); touch("touchend", 12, 290);
    t.push(Math.round(f * 16.67));
  }
  add("9t a clean reversal is quick, and a 150 ms thumb overlap costs only about the overlap",
    t[0] <= 67 && t[1] <= 150 + 50, `${t[0]} ms clean, ${t[1]} ms with the overlap`);
}

// ═══ a. YOU HEAR WHICH SIDE — stereo-panned directional one-shots ═══════════
if (sections.includes("a")) {
  fresh(15); quietRoad();
  const EDGE = PHYS.carHalfWidth + (SKIN.w * SKIN.scale / 2) * 0.85 * 0.70;
  const lastPan = () => H.PANNERS.length ? H.PANNERS[H.PANNERS.length - 1].pan.value : null;
  const shaveAt = (dx) => {
    H.run(0.4);
    const c = { skin: SKIN, z: g.player.z + 3, x: g.player.x + dx, laneIdx: 0, speed: 5, cruise: 5,
      passed: false, nearMissed: false, driftVx: 0, pendingDriftVx: 0, signalT: 0, sigPhase: 0, closingVx: 0 };
    g.traffic.list.push(c);
    let n = 0; while (!c.nearMissed && n++ < 120) H.tick();
  };
  let p0 = H.PANNERS.length;
  shaveAt(-(EDGE + 3));
  add("a1 a close shave on the LEFT whooshes on the left", H.PANNERS.length > p0 && Math.abs(lastPan() + 0.6) < 1e-9, `pan ${lastPan()}`);
  p0 = H.PANNERS.length;
  shaveAt(EDGE + 3);
  add("a2 ...and on the RIGHT, on the right", H.PANNERS.length > p0 && Math.abs(lastPan() - 0.6) < 1e-9, `pan ${lastPan()}`);
  p0 = H.PANNERS.length;
  shaveAt(EDGE + 9);
  add("a3 a quiet near miss (no whoosh) makes no panner at all", H.PANNERS.length === p0);
  // Fence scrape on the right.
  H.run(1); g.player.x = 0;
  const b0 = H.audioCalls("sfxBump").length;
  g.player.x = MAPS_CITY_HALF - PHYS.carHalfWidth - 0.5;
  H.key("ArrowRight"); H.run(0.2); H.key("ArrowRight", "keyup");
  const bump = H.audioCalls("sfxBump").slice(b0);
  add("a5 hitting the RIGHT fence thuds on the right", bump.length === 1 && bump[0][1] === 0.7, JSON.stringify(bump));
  H.run(0.8);
  g.player.x = 0; H.run(0.5);
  // A browser with no StereoPannerNode: same sounds, mono, no crash.
  const AC = window.AudioContext.prototype, keep = AC.createStereoPanner;
  delete AC.createStereoPanner;
  let threw = false; p0 = H.PANNERS.length;
  try { shaveAt(-(EDGE + 3)); } catch (e) { threw = String(e); }
  AC.createStereoPanner = keep;
  add("a7 no StereoPannerNode (old browser): still whooshes, mono, no crash", !threw && H.PANNERS.length === p0, threw || "");
}

// ═══ b. TIMING TELLS — invulnerability about to end ═════════════════════════
if (sections.includes("b")) {
  const pl = await import("../src/entities/player.js");
  const { MAPS } = await import("../src/maps.js");
  const rec = () => { const L = []; return { L, ctx: { set fillStyle(v) { this.c = v; }, get fillStyle() { return this.c; }, fillRect(x, y, w, h) { L.push({ x, y, w, h, c: this.c }); }, drawImage(i, x, y, w, h) { L.push({ x, y, w, h, c: "IMG" }); } } }; };
  const RED = PALETTE[6];
  // The test clock only ever moves FORWARD: winding it back stalls frame()
  // (negative dt) for every later section. Bases are multiples of 420 ms so
  // both the 60 ms blink and the 70 ms strobe start on a known phase.
  const fwd = (span) => { const b = Math.ceil((H.CLOCK.t + 1) / 420) * 420; H.CLOCK.t = b + span; return b; };
  // The blink.
  const p = pl.makePlayer(); p.z = 100;
  const hiddenOf8 = (inv) => {
    let hidden = 0;
    const base = fwd(500);
    for (let b = 0; b < 8; b++) {
      H.CLOCK.t = base + b * 60 + 5;
      p.invuln = inv;
      const r = rec(); pl.drawPlayer(r.ctx, p, MAPS.city);
      if (!r.L.some((q) => q.c === "IMG")) hidden++;
    }
    return hidden;
  };
  add("b4 early invulnerability: hidden every other beat (4 of 8)", hiddenOf8(1.2) === 4, hiddenOf8(1.2));
  add("b5 the last 0.45 s: it firms up (hidden 2 of 8)", hiddenOf8(0.3) === 2, hiddenOf8(0.3));
  add("b6 not invulnerable: never hidden", hiddenOf8(0) === 0);
  // Lamps blink in step with the car.
  const ns = { dark: 1, on: true, since: 5 };
  let mismatch = 0;
  const base7 = fwd(1000);
  for (const inv of [1.2, 0.3]) for (let b = 0; b < 8; b++) {
    H.CLOCK.t = base7 + (inv > 1 ? 0 : 500) + b * 60 + 5; p.invuln = inv;
    const a = rec(); pl.drawPlayer(a.ctx, p, MAPS.city);
    const l = rec(); pl.drawPlayerLights(l.ctx, p, MAPS.city, ns);
    if ((a.L.some((q) => q.c === "IMG")) !== (l.L.length > 0)) mismatch++;
  }
  add("b7 the tail lamps blink exactly with the car", mismatch === 0, mismatch);
}

// ═══ c. THE ELEVATE — a silver SUV starter in the garage ════════════════════
if (sections.includes("c")) {
  const GA = await import("../src/garage.js");
  const SP = await import("../src/sprites.js");
  const E = SP.SPR_ELEVATE, F = SP.SPR_FERRARI_BASE;
  const keep = ["joshua1.wallet.v1", "joshua1.cars.v1", "joshua1.car.v1"].map((k) => [k, H.LS.get(k)]);
  // Sprite: same footprint and lamp positions as the Ferrari, valid palette only.
  add("c1 10x15, the Ferrari's footprint", E.length === 15 && E.every((r) => r.length === 10));
  add("c2 tail lamps on row 13 at cols 2-3 / 6-7, where the night lamps paint", [2, 3, 6, 7].every((c) => E[13][c] === 9 && F[13][c] === 9));
  add("c3 only real palette colours", E.flat().every((v) => v === -1 || (Number.isInteger(v) && v >= 0 && v < PALETTE.length)));
  add("c4 left/right symmetric apart from the windshield glint", E.every((r, y) => r.every((v, x) => v === r[9 - x] || (y === 4 && (x === 3 || x === 6)))));
  add("c5 it is silver (light grey body), not a repaint", E.flat().filter((v) => v === 2).length >= 20 && GA.carSprite("elevate") === E);
  // Every car is yours from the first run: no prices, no wallet, no unlocks.
  const ids = GA.CARS.map((c) => c.id);
  for (const k of ["joshua1.wallet.v1", "joshua1.cars.v1", "joshua1.car.v1"]) H.LS.delete(k);
  add("c6 new player: all seven cars are owned from the first run", ids.length === 7 && ids.every((id) => GA.isOwned(id)) && GA.ownedIds().join() === ids.join(), GA.ownedIds().join());
  add("c7 no prices and no coin economy left in the garage", GA.CARS.every((c) => c.price === undefined)
    && ["addCoins", "getWallet", "buyCar", "claimUnlocks", "nextLocked"].every((f) => GA[f] === undefined));
  add("c8 every car can be picked and becomes the driven sprite", ids.every((id) => GA.setSelectedId(id) && GA.selectedSprite() === GA.carSprite(id)));
  add("c9 the ELEVATE is the SUV, not a repaint", GA.setSelectedId("elevate") && GA.selectedSprite() === E);
  // An old save — a wallet and a partial owned list from the coin days.
  H.LS.set("joshua1.wallet.v1", "40"); H.LS.set("joshua1.cars.v1", JSON.stringify(["rosso", "midnight"]));
  GA.setSelectedId("midnight");
  add("c10 an old save keeps its equipped car and owns everything", GA.getSelectedId() === "midnight" && ids.every((id) => GA.isOwned(id)));
  H.LS.set("joshua1.cars.v1", "{not json");
  add("c11 a corrupt old owned-list doesn't matter", ids.every((id) => GA.isOwned(id)));
  add("c12 an unknown car can't be equipped", !GA.setSelectedId("lambo") && GA.getSelectedId() === "midnight");
  // Drive it: a full race past nightfall with the ELEVATE equipped.
  GA.setSelectedId("elevate");
  fresh(0);
  let drew = 0, visible = 0, lamps = 0, err = null;
  try {
    for (let i = 0; i < 50 * 60; i++) {
      g.player.invuln = 99; g.player.lives = 3;     // (so it blinks: only count visible beats)
      REC.on = (i % 97 === 0) || i === 50 * 60 - 1; REC.list = [];
      H.tick();
      if (REC.on && Math.floor(H.CLOCK.t / 60) % 2 !== 0) {
        visible++;
        if (REC.list.some((r) => r.c === "IMG" && Math.abs(r.y - (PLAYER_Y - 8)) <= 1)) drew++;
        if (g.raceTime > 44 && REC.list.some((r) => r.c === PALETTE[9] && r.w === 2 && r.h === 2 && Math.abs(r.y - PLAYER_Y) < 10)) lamps++;
      }
    }
  } catch (e) { err = String(e && e.stack || e); }
  REC.on = false;
  add("c13 a 50 s race with the ELEVATE runs clean and draws it on every visible beat", !err && visible >= 8 && drew === visible, err || `${drew}/${visible} frames`);
  add("c14 ...and its tail lamps light at night", lamps >= 1, lamps);
  add("c15 its personal-best ghost works (masked copy of the SUV)", SP.ghostSprite(E).length === 15 && SP.ghostSprite(E) !== E);
  GA.setSelectedId("rosso");
  for (const [k, v] of keep) { if (v == null) H.LS.delete(k); else H.LS.set(k, v); }
}

// ═══ e. THE FLINCH — a car you shave taps its brakes and twitches away ═══════
if (sections.includes("e")) {
  const TR = await import("../src/entities/traffic.js");
  const { MAPS } = await import("../src/maps.js");
  fresh(8); quietRoad();
  const EDGE = PHYS.carHalfWidth + (SKIN.w * SKIN.scale / 2) * 0.85 * 0.70;   // centre distance where hitboxes meet
  const pass = (daylight, side = 1) => {
    H.run(0.6);                                   // clear the hit-stop throttle
    const c = { skin: SKIN, z: g.player.z + 3, x: g.player.x + side * (EDGE + daylight), laneIdx: 0, speed: 5, cruise: 5,
      passed: false, nearMissed: false, driftVx: 0, pendingDriftVx: 0, signalT: 0, sigPhase: 0, closingVx: 0 };
    c.x0 = c.x;
    g.traffic.list.push(c);
    let n = 0; while (!c.nearMissed && n++ < 120) H.tick();
    return c;
  };
  const show = (c) => JSON.stringify({ t: c.flinchT, px: c.flinchPx, dir: c.flinchDir });
  let c = pass(4, 1);
  add("e1 a 4 px shave: the car flinches 1 px, away from you (to the right)", c.flinchT > 0 && c.flinchPx === 1 && c.flinchDir === 1, show(c));
  H.run(RACE.flinchSeconds + 0.05);
  add("e2 the flinch is over after RACE.flinchSeconds, and never moved the car itself", c.flinchT === 0 && c.x === c.x0, show(c) + " x " + c.x + " vs " + c.x0);
  c = pass(4, -1);
  add("e3 ...to the left when it passed on your left", c.flinchT > 0 && c.flinchDir === -1, show(c));
  c = pass(1, 1);
  add("e4 a PERFECT (1 px) flinches 2 px", c.flinchT > 0 && c.flinchPx === 2, show(c));
  c = pass(8, 1);
  add("e5 a quiet near miss (8 px) doesn't flinch", !(c.flinchT > 0), show(c));
  // Drawn: a recording canvas, one car at a known point of its flinch.
  const rec = () => {
    const L = [];
    const base = { globalAlpha: 1, set fillStyle(v) { this.c = v; }, get fillStyle() { return this.c; },
      fillRect(x, y, w, h) { L.push({ x, y, w, h, c: this.c }); },
      drawImage(i, x, y, w, h) { L.push({ x, y, w, h, c: "IMG" }); } };
    return { L, ctx: new Proxy(base, { get: (o, k) => (k in o ? o[k] : () => {}) }) };
  };
  const car = (extra) => Object.assign({ skin: SKIN, z: 140, x: 10, laneIdx: 3, speed: 15, cruise: 15, passed: true,
    nearMissed: true, driftVx: 0, pendingDriftVx: 0, signalT: 0, sigPhase: 0, closingVx: 0 }, extra);
  const draw = (cc) => { const r = rec(); TR.drawTraffic(r.ctx, { list: [cc] }, MAPS.city, 100, 0); return r.L; };
  const RED = PALETTE[6];
  const lamps = (L) => L.filter((q) => q.c === RED && q.w === 2 && q.h === 2);
  const carX = (L) => (L.filter((q) => q.c === "IMG").pop() || {}).x;   // the car (its shadow is drawn first)
  const peak = RACE.flinchSeconds * 0.8;                                   // the end of the jolt out: full twitch
  const still = draw(car({}));
  const hard = draw(car({ flinchT: peak, flinchDir: 1, flinchPx: 2 }));
  const soft = draw(car({ flinchT: peak, flinchDir: -1, flinchPx: 1 }));
  const over = draw(car({ flinchT: 0, flinchDir: 1, flinchPx: 2 }));
  add("e6 at cruise and not flinching: no brake lamps", lamps(still).length === 0, lamps(still).length);
  add("e7 flinching: both brake lamps light, on the car's tail", lamps(hard).length === 2, lamps(hard).length);
  add("e8 the twitch at its peak: 2 px away (a PERFECT)", carX(hard) - carX(still) === 2, `${carX(hard)} vs ${carX(still)}`);
  add("e9 ...1 px the other way for a whoosh on the left", carX(soft) - carX(still) === -1, `${carX(soft)} vs ${carX(still)}`);
  add("e10 the lamps move with the car", lamps(hard)[0] && lamps(still).length === 0 && lamps(hard)[0].x - Math.round(carX(hard)) === 1, JSON.stringify(lamps(hard)[0]));
  add("e11 over: lamps out and the car back where it was", lamps(over).length === 0 && carX(over) === carX(still));
  // The shape: out fast, back slowly, the same either way. Sampled at points
  // through the flinch (u = 0 the shave, 1 the end).
  const offAt = (u, dir) => carX(draw(car({ flinchT: RACE.flinchSeconds * (1 - u), flinchDir: dir, flinchPx: 2 }))) - carX(still);
  const us = [0.1, 0.2, 0.6, 0.75, 0.9];
  const prof = us.map((u) => offAt(u, 1)), mirror = us.map((u) => -offAt(u, -1));
  add("e12 a jolt out (full by a fifth of the way) and an easy return, mirrored on the left",
    prof.join() === "1,2,1,1,0" && mirror.join() === prof.join(), `right ${prof} / left ${mirror}`);
  // Night: the tap punches through the dark in brake red, on the moved car.
  const ns = { dark: 1, on: true, since: 5 };
  const night = (cc) => { const r = rec(); TR.drawNightLights(r.ctx, { list: [cc] }, MAPS.city, 100, 0, ns); return r.L; };
  const nHard = night(car({ flinchT: peak, flinchDir: 1, flinchPx: 2 })), nStill = night(car({}));
  add("e13 at night a flinch shows brake red (tail orange otherwise)", lamps(nHard).length === 2 && lamps(nStill).length === 0
    && nStill.filter((q) => q.c === PALETTE[9] && q.w === 2).length === 2, `${lamps(nHard).length} / ${lamps(nStill).length}`);
  const tail0 = nStill.filter((q) => q.c === PALETTE[9] && q.w === 2)[0];   // (its glow is drawn first)
  add("e14 ...and those lamps sit 2 px over too", lamps(nHard)[0] && tail0 && lamps(nHard)[0].x - tail0.x === 2);
}

// ═══ f. THE NIGHT LIGHTS ARE WIRED IN (visual overhaul phase 2) ══════════════
// verify_look G checks how they draw; this checks the game draws them, AFTER
// the night shade (or the dark would dim them like everything else).
if (sections.includes("f")) {
  fresh(3); quietRoad();
  const p = g.player, half = g.map.roadHalfWidth;
  g.scenery.list = [{ kind: "lamp", z: p.z + 20, x: -(half + 8) }, { kind: "building", z: p.z + 40, x: half + 12 }];
  g.scenery.nextSpawnZ = p.z + 1e6;
  const L = (t) => { g.raceTime = t; REC.on = true; REC.list.length = 0; H.tick(); REC.on = false; return REC.list.slice(); };
  const first = (list, rgb) => list.findIndex((o) => String(o.c).startsWith(`rgba(${rgb},`));
  const night = L(52), day = L(20);
  const shade = first(night, "6,10,38"), pool = first(night, "255,214,130"), halo = first(night, "252,196,24");
  add("f1 at night the street lamps glow and pool light on the verge, drawn over the night shade (none by day)",
    shade >= 0 && pool > shade && halo > shade && first(day, "255,214,130") < 0 && first(day, "252,196,24") < 0,
    `shade #${shade}, pool #${pool}, halo #${halo}`);
}

// ═══ g. YOUR CAR'S EFFECTS ARE WIRED IN (visual overhaul phase 3) ═══════════
// verify_look H checks how they draw; this checks the game makes them when it
// should, and draws them where they belong (over the night, where it's dark).
if (sections.includes("g")) {
  const { makeRacer } = await import("../src/entities/racers.js");
  const { TAKEDOWN_BOOM_S } = await import("../src/entities/cops.js");
  const { NM_FLASH_S, NM_FLASH_ALPHA } = await import("../src/entities/traffic.js");
  const { SLING_RIM_ALPHA } = await import("../src/entities/player.js");
  const { project } = await import("../src/road.js");
  fresh(3); quietRoad();
  const p = g.player;
  const frame = () => { REC.on = true; REC.list.length = 0; H.tick(); REC.on = false; return REC.list.slice(); };
  const shadeAt = (L) => L.findIndex((o) => String(o.c).startsWith("rgba(6,10,38,"));
  const rival = (dz, dx, id) => Object.assign(makeRacer({ id, name: "R" + id, carId: "f", sprite: SKIN.spr, swatch: 6, z: p.z + dz,
    lane: 2, halfRoad: g.map.roadHalfWidth, pace: 1, skill: 0.5 }), { x: p.x + dx });
  // Side-slams: yours throw the big burst; a rub, or two rivals, the small one.
  const a = rival(30, 10, 1), b = rival(30, -10, 2);
  g.bumpFx.length = 0;
  M.onBump(p, a, "slam"); const yours = g.bumpFx.at(-1);
  M.onBump(a, b, "slam"); const theirs = g.bumpFx.at(-1);
  M.onBump(p, a, "side"); const rub = g.bumpFx.at(-1);
  const burst = frame().filter((o) => o.w === 3 && o.h === 3 && o.c === WHITE);
  add("g1 a side-slam you're in throws the big white-hot burst where you met; a rub, or two rivals slamming, the small sparks",
    yours?.big === true && theirs?.big === false && rub?.big === false && burst.length === 1
      && Math.abs(burst[0].x + 1 - yours.sx) <= 1 && Math.abs(burst[0].y + 1 - yours.sy) <= 1,
    `big ${yours?.big}/${theirs?.big}/${rub?.big}, ${burst.length} bursts`);
  H.run(0.28);
  const mid = [yours, theirs, rub].filter((f) => g.bumpFx.includes(f));
  H.run(0.1);
  add("g2 ...and the big burst hangs on a little longer", mid.length === 1 && mid[0] === yours && !g.bumpFx.includes(yours),
    `${mid.length} left at 0.28 s`);
  // Your takedown goes up on the wreck, over the night.
  const vic = rival(20, 24, 3);
  g.raceTime = 52;
  vic.youHitAt = g.raceTime;
  M.rivalCrashed(vic, { x: vic.x, z: vic.z + 3 });
  const fx = g.takedownFx.at(-1);
  const L3 = frame(), sh3 = shadeAt(L3), s3 = project(g.map, p.z, p.x, vic);
  const ringPx = (dx, dy) => L3.findIndex((o, i) => i > sh3 && o.w === 1 && o.h === 1 && o.c === WHITE
    && o.x === ((s3.sx + dx) | 0) && o.y === ((s3.sy + dy) | 0));
  const ring = [[5, 0], [-5, 0], [0, 5], [0, -5]].map(([dx, dy]) => ringPx(dx, dy));
  add("g3 your takedown goes up on the wreck, its shockwave drawn over the night shade",
    fx && fx.r === vic && sh3 >= 0 && ring.every((i) => i > sh3), `fx on the rival ${fx?.r === vic}, shade #${sh3}, ring at ${ring}`);
  H.run(TAKEDOWN_BOOM_S + 0.05);
  add("g4 ...and it's over in TAKEDOWN_BOOM_S", g.takedownFx.length === 0, `${g.takedownFx.length} left`);
  // A car you shave flashes, over the night.
  H.run(0.6);
  nearMiss(12);
  const c = g.traffic.list.at(-1), t5 = c.nmFlash;
  const flashOf = (L) => { const sh = shadeAt(L); return L.filter((o, i) => i > sh && o.c === "IMG" && o.a > 0 && o.a < 1
    && L.some((q, j) => j < sh && q.c === "IMG" && q.a === 1 && q.x === o.x && q.y === o.y && q.w === o.w && q.h === o.h)); };
  const L5 = frame(), f5 = flashOf(L5);
  H.run(NM_FLASH_S + 0.1);
  const f6 = flashOf(frame());
  add("g5 a car you shave flashes white for a moment, on the car and over the night shade, then it's gone",
    t5 > 0 && f5.length === 1 && f5[0].a > NM_FLASH_ALPHA * 0.5 && f5[0].a <= NM_FLASH_ALPHA + 1e-9 && f6.length === 0 && c.nmFlash === 0,
    `flash ${t5}, ${f5.length} blit(s) a ${f5[0]?.a}, after ${f6.length}`);
  // A slingshot rims your car.
  const rimOf = (L) => {
    for (let i = 0; i + 4 < L.length; i++) {
      const q = L.slice(i, i + 5);
      if (q.every((o) => o.c === "IMG") && q.slice(0, 4).every((o) => Math.abs(o.a - SLING_RIM_ALPHA) < 1e-9) && q[4].a === 1)
        return q.slice(0, 4).map((o) => (o.x - q[4].x) + "," + (o.y - q[4].y)).sort().join(" ");
    }
    return "";
  };
  const plain = rimOf(frame());
  p.sling = 1;
  const slung = rimOf(frame());
  add("g6 a slingshot rims your car in light (a pixel out each way), and not otherwise", slung === "-1,0 0,-1 0,1 1,0" && plain === "",
    `with "${slung}", without "${plain}"`);
}

// ═══ report ══════════════════════════════════════════════════════════════════
let fail = 0;
for (const [l, p, d] of R) { if (!p) fail++; console.log((p ? "PASS " : "FAIL ") + l + (d && !p ? "   -- " + d : "")); }
console.log(`\n${R.length - fail}/${R.length} passed`);
process.exit(fail ? 1 : 0);

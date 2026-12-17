// THE FIVE RACE MECHANICS (2026-12-12), against the REAL main.js (see
// harness.mjs): S the start (the cars go on the GO beep, a PERFECT START, TOO
// EARLY!), L the slingshot out of a tow, U rivals racing you from behind (they
// hunt your tow, hold their nitro for the attack, and pull out to pass), X near
// misses keeping a FULL BLAST burning, M the side-slam. C (2026-12-17): rivals
// left well behind come back on CATCH-UP NITROUS.
globalThis.__EXTRA_EXPORTS = ["onNearMiss"];
const H = await import("./harness.mjs");
const { M, REC } = H;
const { g, STATES } = M;
const { PHYS, RACE, W, H: HGT, PALETTE } = await import("../src/config.js");
const { COUNTDOWN_CY, MARKER_Y } = await import("../src/hud.js");
const { TRAFFIC_SKINS } = await import("../src/sprites.js");
const { HALF_X, laneX } = await import("../src/entities/racers.js");

const R = [];
const add = (label, pass, detail = "") => R.push([label, !!pass, detail]);
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const CAREER = "joshua1.career.v1";
const setCareer = (c) => { if (c) H.LS.set(CAREER, JSON.stringify(c)); else H.LS.delete(CAREER); };
const buzzes = [];
navigator.vibrate = (pat) => { buzzes.push(pat); return true; };
// Start a race (the career's first) and run the countdown out.
const start = (seedN = 5) => { setCareer(null); H.seed(seedN); if (g.state !== STATES.TITLE) { g.state = STATES.TITLE; H.tick(); } return H.startRace(); };
// Drive on invulnerably (a blind car WILL hit traffic), then mortal again.
const settle = (secs) => {
  for (let i = 0; i < Math.round(secs * 60); i++) { g.player.invuln = 99; g.player.lives = 3; H.tick(); }
  Object.assign(g.player, { invuln: 0, lives: 3, bounce: 0 });
  g.hitStop = 0;
};
const until = (cond, max = 30) => { for (let i = 0; i < max && !cond(); i++) H.tick(); return cond(); };
// Nothing on the road but what a test places.
const quietRoad = () => {
  g.traffic.list = []; g.traffic.nextRowZ = g.player.z + 1e6;
  if (g.ramps) { g.ramps.list = []; g.ramps.nextZ = g.player.z + 1e6; }
  if (g.cops) { g.cops.barrels = []; g.cops.booms = []; g.cops.helis = []; g.cops.phase = "wait"; g.cops.phaseT = 1e9; }
};
const car = (z, x, speed = 15) => {
  const c = { skin: TRAFFIC_SKINS[0], z, x, laneIdx: 2, speed, cruise: speed,
    passed: false, nearMissed: false, driftVx: 0, pendingDriftVx: 0, signalT: 0, sigPhase: 0, closingVx: 0 };
  g.traffic.list.push(c);
  return c;
};
const fresh = { sling: 0, towT: 0, towOf: null, attackT: 0, daze: 0, knock: 0, lift: 0, boost: 0, nitro: 0, invuln: 0, lean: 0, grudge: 0 };

// ═══ S. THE START ═══════════════════════════════════════════════════════════
// From the title into the count; then on to `rel` s from GO (before it: < 0).
const toCount = () => {
  setCareer(null); H.seed(5);
  if (g.state !== STATES.TITLE) { g.state = STATES.TITLE; H.tick(); }
  H.key("Enter"); H.key("Enter", "keyup");
  until(() => g.state === STATES.COUNTDOWN, 20);
};
const relNow = () => g.state === STATES.COUNTDOWN ? g.countdownTime - RACE.countdownSeconds : g.raceTime;
const runTo = (rel) => { for (let n = 0; relNow() < rel - 1e-9 && n < 900; n++) H.tick(); };
const tap = (k = "ArrowLeft") => { H.key(k); H.tick(); H.key(k, "keyup"); };
{
  // No tap: the cars go on the beep, from a standstill.
  toCount();
  const b0 = H.audioCalls("sfxCountdownBeep").length;
  let goAt = -1, moveAt = -1, v1 = 0;
  for (let i = 0; i < 400 && moveAt < 0; i++) {
    H.tick();
    if (goAt < 0 && H.audioCalls("sfxCountdownBeep").slice(b0).some((c) => c[1] === true)) goAt = i;
    if (moveAt < 0 && g.player.z > 0) { moveAt = i; v1 = g.player.speed; }
  }
  add("S1 the cars go on the GO beep (no dead beat after it)", goAt >= 0 && moveAt >= goAt && moveAt - goAt <= 2 && g.state === STATES.RACE,
    `GO beep at frame ${goAt}, moving at ${moveAt}`);
  add("S2 ...from a standstill, like the rivals (no free head start)", v1 > 0 && v1 < 1, `${v1.toFixed(2)} m/s on the first frame`);
  const banner = () => REC.list.some((o) => o.x === 0 && o.y === COUNTDOWN_CY - 30 && o.w === W && o.h === 60);
  runTo(0.3); REC.on = true; REC.list.length = 0; H.tick(); REC.on = false;
  const up = banner();
  const plainSmoke = (g.player.tyre || []).length;   // (S5b: no tyre smoke without the perfect start)
  runTo(RACE.goShowS + 0.1); REC.on = true; REC.list.length = 0; H.tick(); REC.on = false;
  add("S3 GO! stays up a moment into the race, then goes", up && !banner());
  const noTap = g.startCall === "none" && !["PERFECT START!", "TOO EARLY!"].includes(g.shieldMsg);
  add("S4 no tap: no call either way", noTap, `${g.startCall} / ${g.shieldMsg}`);
  // What a perfect start is worth, on an empty road (the quickest rival lines
  // up in your lane, 24 m ahead: you'd be on its bumper by 3 s).
  toCount(); g.racers.length = 0; runTo(3);
  const zPlain = g.player.z;

  // A tap right on GO.
  toCount();
  const pf0 = H.audioCalls("sfxPerfect").length, bz0 = buzzes.length;
  runTo(-0.06); tap();
  until(() => g.state === STATES.RACE, 30);
  const call = g.startCall, msg = g.shieldMsg, gold = g.msgGold;
  H.tick();
  const kicked = g.player.speed;
  add("S5 a tap right on GO: PERFECT START!, and the car leaves the line already rolling",
    call === "perfect" && msg === "PERFECT START!" && gold && kicked >= RACE.startKick && kicked < RACE.startKick + 1
    && H.audioCalls("sfxPerfect").length > pf0 && buzzes.length > bz0, `${call} ${msg} ${kicked.toFixed(2)} m/s`);
  g.racers.length = 0;
  // ...and the rear tyres light up off the line: smoke from both, left where it
  // was made, for RACE.perfectSmokeS.
  const puffs = (g.player.tyre || []).slice(), side = puffs.map((q) => Math.sign(Math.round(q.x - g.player.x)));
  const t0 = relNow();
  until(() => !(g.player.tyreSmoke > 0), 90);
  const smokeFor = relNow() - t0 + 2 / 60;
  add("S5b ...its rear tyres smoke off the line: puffs behind both rear wheels, for RACE.perfectSmokeS (none on a plain start)",
    puffs.length >= 2 && side.includes(-1) && side.includes(1) && puffs.every((q) => q.z < g.player.z)
      && Math.abs(smokeFor - RACE.perfectSmokeS) < 0.06 && plainSmoke === 0,
    `${puffs.length} puffs, sides ${side}, smoked ${smokeFor.toFixed(2)} s, plain start ${plainSmoke}`);
  runTo(3);
  const gain = g.player.z - zPlain;
  add("S6 ...a real head start: well clear of a plain start 3 s in", gain > 10 && gain < 20, `+${gain.toFixed(1)} m`);

  // A tap just after GO still counts.
  toCount(); runTo(0.12);
  const v0 = g.player.speed;
  tap();
  add("S7 a tap just after GO still counts: the kick lands at once", g.startCall === "perfect" && g.player.speed > v0 + RACE.startKick - 0.1,
    `${v0.toFixed(2)} -> ${g.player.speed.toFixed(2)} m/s`);

  // Too early.
  toCount(); runTo(-0.3); tap();
  until(() => g.state === STATES.RACE, 30);
  const early = g.startCall, emsg = g.shieldMsg;
  runTo(0.03); tap();                      // ...a second tap on GO doesn't rescue it
  runTo(0.5);
  const bogged = g.player.speed, plain = RACE.launchAccel * 0.5;
  add("S8 a tap in the half second before GO is TOO EARLY!: the car bogs (a second tap on GO doesn't rescue it)",
    early === "early" && emsg === "TOO EARLY!" && g.startCall === "early" && bogged < plain * 0.5,
    `${early} ${emsg}: ${bogged.toFixed(2)} m/s at 0.5 s (a clean start ~${plain.toFixed(1)})`);

  // Taps that don't count: earlier in the count, long after GO, a thumb held from before.
  toCount(); runTo(-1.5); tap(); runTo(RACE.startLateS + 0.1);
  const inCount = g.startCall === "none";
  toCount(); runTo(0.35);
  const vl = g.player.speed;
  tap();
  const late = g.startCall === "none" && g.player.speed < vl + 1;
  setCareer(null); H.seed(5); g.state = STATES.TITLE; H.tick();
  H.key("ArrowRight");                      // the press that leaves the title, held on through GO
  until(() => g.state === STATES.COUNTDOWN, 20);
  runTo(0.4);
  H.key("ArrowRight", "keyup");
  const heldOn = g.startCall === "none" && g.shieldMsg !== "PERFECT START!";
  add("S9 a tap earlier in the count, one long after GO, or a thumb already down: none of them count",
    inCount && late && heldOn, `count ${inCount}, late ${late}, held ${heldOn}`);

  // The instant retry: the count starts 0.8 s out, and the car goes on GO.
  M.playAgain();
  const c0 = g.countdownTime;
  let n = 0;
  while (g.state === STATES.COUNTDOWN && n++ < 200) H.tick();
  add("S10 a retry: the count picks up 0.8 s from GO, and the car goes on GO",
    near(c0, RACE.countdownSeconds - RACE.retryCountS) && Math.abs(n / 60 - RACE.retryCountS) < 0.05, `${c0.toFixed(2)}, ${n} frames`);
}

// ═══ L. THE SLINGSHOT ═══════════════════════════════════════════════════════
// You, in your lane, in a rival's tow 15 m up the road at your speed.
const towSetup = () => {
  start(); settle(12); quietRoad();
  const p = g.player, half = g.map.roadHalfWidth, r = g.racers[0];
  g.racers.length = 1;
  Object.assign(p, { x: laneX(2, half), steerEased: 0, sling: 0, towT: 0, towOf: null, boost: 0, blast: false, nitroHold: false, nitro: 0 });
  Object.assign(r, fresh, { temper: "ace", lane: 2, x: laneX(2, half), z: p.z + 15, speed: p.speed, think: 9 });
  return { p, r, half };
};
const sitIn = (p, r, secs, dz = 15) => { for (let i = 0; i < Math.round(secs * 60); i++) { r.think = 9; r.z = p.z + dz; r.speed = p.speed; H.tick(); } };
{
  let { p, r } = towSetup();
  sitIn(p, r, 1);
  const towed = p.towT;
  const w0 = H.audioCalls("sfxWhoosh").length;
  H.key("ArrowRight");
  until(() => p.sling > 0 || Math.abs(p.x - r.x) > RACE.draftHalfWidth + 4, 40);
  H.key("ArrowRight", "keyup");
  const slung = p.sling > 0 && g.shieldMsg === "SLINGSHOT!" && H.audioCalls("sfxWhoosh").length > w0;
  let vmax = 0;
  for (let i = 0; i < 70; i++) { r.think = 9; H.tick(); vmax = Math.max(vmax, p.speed); }
  add("L1 sat in a rival's tow, pull out of it: SLINGSHOT!, and you're carried past your top speed",
    towed >= RACE.slingTowS && slung && vmax > PHYS.maxSpeed * (1 + RACE.draftSpeedBonus) + 0.5 && vmax <= PHYS.maxSpeed * (1 + RACE.slingBonus) + 1e-6,
    `towed ${towed.toFixed(2)} s, slung ${slung}, top ${vmax.toFixed(2)} m/s`);
  const after = p.sling;
  H.run(RACE.slingSeconds);
  add("L2 ...for a moment only", after > 0 && p.sling === 0 && p.speed < vmax);

  ({ p, r } = towSetup());
  sitIn(p, r, 0.3);
  H.key("ArrowRight");
  until(() => Math.abs(p.x - r.x) > RACE.draftHalfWidth + 2, 40);
  H.key("ArrowRight", "keyup"); H.tick();
  add("L3 ...not out of a tow you only brushed", p.sling === 0 && p.towOf === null, `sling ${p.sling}`);

  // It moves over and leaves you; it pulls away from you: the tow is just over.
  ({ p, r } = towSetup());
  sitIn(p, r, 1);
  let n = 0;
  while (p.towOf && n++ < 60) { r.think = 9; r.lane = 3; r.z = p.z + 15; r.speed = p.speed; H.tick(); }
  const movedOver = n < 60 && p.sling === 0;
  ({ p, r } = towSetup());
  sitIn(p, r, 1);
  n = 0;
  while (p.towOf && n++ < 120) { r.think = 9; r.z += 0.6; r.speed = p.speed; H.tick(); }
  const pulledAway = n < 120 && p.sling === 0;
  add("L4 a rival moving over and leaving you, or pulling away, is no slingshot", movedOver && pulledAway, `moved over ${movedOver}, pulled away ${pulledAway}`);

  // Never on top of nitro: the bigger lift wins. (At a FULL BLAST's top speed,
  // with a slingshot running too, the car holds that speed and no more.)
  ({ p, r } = towSetup());
  g.racers.length = 0;
  Object.assign(p, { sling: RACE.slingSeconds, boost: 3, blast: true, speed: PHYS.maxSpeed * RACE.blastFactor });
  let top = 0;
  for (let i = 0; i < 60; i++) { H.tick(); top = Math.max(top, p.speed); }
  add("L5 a slingshot never stacks on nitro", top > PHYS.maxSpeed * (1 + RACE.slingBonus) + 1 && top <= PHYS.maxSpeed * RACE.blastFactor + 1e-6,
    `${top.toFixed(2)} m/s`);

  // A crash ends the tow.
  ({ p, r } = towSetup());
  sitIn(p, r, 1);
  const before = p.towT;
  M.takeHit(); g.hitStop = 0;
  add("L6 a crash ends a tow (no slingshot out of it)", before >= RACE.slingTowS && p.towT === 0 && p.towOf === null && p.sling === 0);

  // The rivals slingshot too.
  start(); settle(12); quietRoad();
  const me = g.player, half = g.map.roadHalfWidth, [a, b] = g.racers;
  g.racers.length = 2;
  Object.assign(a, fresh, { temper: "ace", lane: 0, x: laneX(0, half), z: me.z + 60, speed: me.speed, think: 9 });
  Object.assign(b, fresh, { temper: "ace", lane: 0, x: laneX(0, half), z: me.z + 45, speed: me.speed, think: 9 });
  for (let i = 0; i < 60; i++) { a.think = b.think = 9; a.z = b.z + 15; a.speed = b.speed; H.tick(); }
  const bt = b.towT, vb0 = b.speed;
  b.lane = 1;
  let bSling = 0, vb = 0;
  for (let i = 0; i < 40; i++) { a.think = b.think = 9; H.tick(); bSling = Math.max(bSling, b.sling); vb = Math.max(vb, b.speed); }
  add("L7 the rivals slingshot out of a tow too", bt >= RACE.slingTowS && bSling > 0 && vb > vb0 + 1.5,
    `towed ${bt.toFixed(2)} s, sling ${bSling.toFixed(2)}, ${vb0.toFixed(1)} -> ${vb.toFixed(1)} m/s`);
}

// ═══ U. RIVALS RACE YOU FROM BEHIND ═════════════════════════════════════════
{
  start(); settle(12); quietRoad();
  const p = g.player, half = g.map.roadHalfWidth, r = g.racers[0];
  g.racers.length = 1;
  p.x = laneX(2, half);
  // It hunts your tow from up to huntM back; not from further.
  Object.assign(r, fresh, { temper: "ace", lane: 3, x: laneX(3, half), z: p.z - 25, speed: p.speed, think: 0 });
  until(() => r.lane === 2, 60);
  const hunted = r.lane === 2;
  Object.assign(r, fresh, { temper: "ace", lane: 3, x: laneX(3, half), z: p.z - RACE.huntM - 12, speed: p.speed, think: 0 });
  let stayed = true;
  for (let i = 0; i < 60; i++) { r.z = Math.min(r.z, p.z - RACE.huntM - 5); H.tick(); if (r.lane !== 3) stayed = false; }
  add("U1 a rival close behind you moves into your lane to ride your tow (not from further back)", hunted && stayed, `hunted ${hunted}, stayed ${stayed}`);

  // Sat in your tow, it holds a full tank; then it pulls out, slingshots and fires it.
  p.x = laneX(2, half);
  Object.assign(r, fresh, { temper: "ace", lane: 2, x: laneX(2, half), z: p.z - 12, speed: p.speed, think: 9, nitro: 1 });
  for (let i = 0; i < 60; i++) { r.think = 9; r.z = p.z - 12; r.speed = p.speed; H.tick(); }
  const held = r.boost === 0 && r.nitro >= 1 && r.towOf === p && r.towT >= RACE.slingTowS;
  r.think = 0;
  let pulled = false, slung = false, fired = false;
  for (let i = 0; i < 90; i++) {
    H.tick();
    if (r.lane !== 2 && r.attackT > 0) pulled = true;
    if (r.sling > 0) slung = true;
    if (r.boost > 0 && pulled) fired = true;
  }
  add("U2 sat in your tow it holds a full tank, then pulls out to pass: it slingshots and fires the tank",
    held && pulled && slung && fired, `held ${held}, pulled ${pulled}, slung ${slung}, fired ${fired}`);

  // You break its tow by changing lanes: no slingshot for it.
  H.run(1); quietRoad();
  p.x = laneX(2, half); p.steerEased = 0;
  Object.assign(r, fresh, { temper: "ace", lane: 2, x: laneX(2, half), z: p.z - 12, speed: p.speed, think: 9 });
  for (let i = 0; i < 60; i++) { r.think = 9; r.z = p.z - 12; r.speed = p.speed; H.tick(); }
  const towed = r.towT;
  H.key("ArrowLeft");
  let n = 0;
  while (r.towOf === p && n++ < 60) { r.think = 9; r.lane = 2; r.z = p.z - 12; r.speed = p.speed; H.tick(); }
  H.key("ArrowLeft", "keyup"); H.tick();
  add("U3 change lanes and you break its tow: no slingshot for it", towed >= RACE.slingTowS && n < 60 && r.sling === 0,
    `towed ${towed.toFixed(2)} s, ${n} frames, sling ${r.sling}`);

  // Held up behind you, it goes round, and that's an attack too.
  H.run(1); quietRoad();
  p.x = laneX(2, half);
  Object.assign(r, fresh, { temper: "ace", lane: 2, x: laneX(2, half), z: p.z - 10, speed: p.speed + 6, pace: 1.3, think: 0, nitro: 1 });
  let round = false, went = false;
  for (let i = 0; i < 90 && !went; i++) { H.tick(); if (r.lane !== 2 && r.attackT > 0) round = true; if (r.boost > 0) went = round; }
  add("U4 a rival you're holding up goes round you, and fires its tank as it does", round && went, `round ${round}, fired ${went}`);

  // Anywhere else, a full tank still goes when its lane is clear.
  Object.assign(r, fresh, { temper: "ace", lane: 0, x: laneX(0, half), z: p.z + 40, speed: p.speed, think: 9, nitro: 1 });
  until(() => r.boost > 0, 30);
  const aheadFires = r.boost > 0;
  Object.assign(r, fresh, { temper: "ace", lane: 0, x: laneX(0, half), z: p.z - 70, speed: p.speed, think: 9, nitro: 1 });
  until(() => r.boost > 0, 30);
  add("U5 ahead of you, or far behind, a full tank still goes when its lane is clear", aheadFires && r.boost > 0, `ahead ${aheadFires}, behind ${r.boost > 0}`);
}

// ═══ C. CATCH-UP NITROUS (2026-12-17) ═══════════════════════════════════════
{
  start(); settle(25); quietRoad();
  const p = g.player, half = g.map.roadHalfWidth, r = g.racers[0];
  g.racers.length = 1;
  const step = () => { quietRoad(); p.invuln = 99; p.lives = 3; H.tick(); };
  const place = (dz, extra = {}) => Object.assign(r, fresh, { temper: "ace", lane: 0, x: laneX(0, half), z: p.z + dz,
    speed: p.speed, think: 0, bandOff: 0, catchCharge: 0, catchBlast: false, nitro: 0.5 }, extra);
  // Well behind you (below the screen) it charges a catch-up tank of its own and fires it.
  place(-150);
  let firedAt = -1;
  for (let i = 0; i < 240 && firedAt < 0; i++) { step(); if (r.catchBlast) firedAt = i; }
  add("C1 a rival left well behind charges a catch-up tank and fires it, without spending its own tank",
    firedAt >= 0 && firedAt / 60 <= 1 / RACE.catchFill + 0.5 && r.boost > 0 && r.nitro >= 0.5,
    `fired after ${(firedAt / 60).toFixed(2)} s, boost ${r.boost.toFixed(2)}, own tank ${r.nitro.toFixed(2)}`);
  // It homes in: on your tail at your pace when the blast ends, not blowing past.
  let maxGap = -1e9, endGap = null, endDv = null, gained = 0;
  const g0 = r.z - p.z;
  for (let i = 0; i < 60 * (RACE.catchBlastS + 1) && endGap === null; i++) {
    step();
    maxGap = Math.max(maxGap, r.z - p.z);
    if (!r.catchBlast) { endGap = r.z - p.z; endDv = r.speed - p.speed; gained = endGap - g0; }
  }
  for (let i = 0; i < 60; i++) { step(); maxGap = Math.max(maxGap, r.z - p.z); }
  add("C2 the blast homes in: it ends on your tail at about your speed, and never carries it past you",
    endGap !== null && endGap < 0 && -endGap <= RACE.catchToM + 4 && Math.abs(endDv) < 3 && maxGap < 0 && gained > 100,
    `ended ${endGap == null ? "-" : endGap.toFixed(1)} m at dv ${endDv == null ? "-" : endDv.toFixed(1)}, made up ${gained.toFixed(0)} m, closest after ${maxGap.toFixed(1)}`);
  // A CLOSER saving its tank for the last km still comes back, and keeps its shot.
  place(-150, { temper: "closer", nitro: 1 });
  let cFired = false, cKept = true;
  for (let i = 0; i < 60 * (RACE.catchBlastS + 3); i++) { step(); if (r.catchBlast) cFired = true; if (r.nitro < 1) cKept = false; }
  add("C3 a CLOSER comes back on it too, and keeps its saved tank for the last km", cFired && cKept, `fired ${cFired}, kept ${cKept}`);
  // The marker for a rival behind you trails nitro blue while it's on the blast.
  const flame = (blast) => {
    place(-60, { catchBlast: blast, boost: blast ? 3 : 0, nitro: 0, think: 9 });
    REC.on = true; REC.list.length = 0; step(); REC.on = false;
    return REC.list.filter((o) => o.y === MARKER_Y + 3 && o.w === 3 && o.c === PALETTE[16]).length;
  };
  add("C4 its marker off the bottom of the screen trails nitro blue on the blast (and only then)", flame(true) === 1 && flame(false) === 0);
  // Fair, like the pack push: never in sight, nor just after its own crash, nor
  // in the last 15% (a blast running then goes out); none in the warm-up (below).
  const quiet = (dz, extra, secs = 3) => {
    place(dz, extra);
    let c = 0;
    for (let i = 0; i < secs * 60; i++) { step(); c = Math.max(c, r.catchCharge); if (r.catchBlast) c = 9; }
    return c;
  };
  const inSight = quiet(-30, {});
  const crashed = quiet(-150, { bandOff: RACE.bandCrashOff });
  p.z = g.race.length * 0.86; quietRoad();
  const late = quiet(-150, {});
  place(-150, { catchBlast: true, boost: 5 }); step();
  const goesOut = !r.catchBlast && r.boost === 0;
  start(); settle(4); quietRoad();
  g.racers.length = 1;
  const early = quiet(-150, {}, Math.max(1, RACE.bandWarmup - g.raceTime - 1));
  add("C5 never while it's in sight, just after its own crash, in the warm-up or in your last 15% (a blast then goes out)",
    inSight === 0 && crashed === 0 && late === 0 && goesOut && early === 0,
    `in sight ${inSight}, crashed ${crashed}, late ${late}, goes out ${goesOut}, warm-up ${early}`);
}

// ═══ X. NEAR MISSES KEEP A FULL BLAST BURNING ═══════════════════════════════
{
  start(); settle(12); quietRoad();
  const p = g.player;
  g.racers.length = 0;
  p.nitro = 1; M.fireNitro();
  const b0 = p.boost, c0 = H.audioCalls("sfxNitroCharge").length;
  M.onNearMiss(0.5, 4, 1);
  const nm = p.boost - b0;
  M.onNearMiss(1, 1, 1);
  const pf = p.boost - b0 - nm;
  add("X1 a near miss during a FULL BLAST keeps it burning: +0.3 s, a PERFECT +0.5 s, with a nitro blip",
    near(nm, RACE.blastExtendNM) && near(pf, RACE.blastExtendPerfect) && H.audioCalls("sfxNitroCharge").length >= c0 + 2,
    `+${nm.toFixed(2)} / +${pf.toFixed(2)} s`);
  for (let i = 0; i < 12; i++) M.onNearMiss(0.5, 4, 1);
  add("X2 ...at most 2 s a blast", near(p.blastExtra, RACE.blastExtendMax) && near(p.boost - b0, RACE.blastExtendMax), `+${(p.boost - b0).toFixed(2)} s`);
  REC.on = true; REC.list.length = 0; H.tick(); REC.on = false;
  const bar = REC.list.filter((o) => o.x === 130 && o.y === HGT - 22 + 8 && o.h === 4 && o.w > 0);
  add("X3 the BLAST bar stays inside its box while it's extended", bar.length > 0 && bar.every((o) => o.w <= 26), bar.map((o) => o.w).join(","));
  Object.assign(p, { boost: 0, blast: false });
  p.nitro = 1; M.fireNitro();
  const fresh0 = p.blastExtra, b1 = p.boost;
  M.onNearMiss(0.5, 4, 1);
  const again = p.boost - b1;
  Object.assign(p, { boost: 0, blast: false, nitro: 0.5, nitroHold: true });
  M.onNearMiss(0.5, 4, 1);
  add("X4 the next blast starts with a fresh allowance; a both-sides hold isn't extended (it refills instead)",
    fresh0 === 0 && near(again, RACE.blastExtendNM) && p.boost === 0 && p.nitro > 0.5, `+${again.toFixed(2)}, hold boost ${p.boost}, tank ${p.nitro.toFixed(2)}`);
  p.nitroHold = false;
}

// ═══ M. THE SIDE-SLAM ═══════════════════════════════════════════════════════
{
  start(); settle(12); quietRoad();
  const p = g.player, half = g.map.roadHalfWidth, r = g.racers[0];
  g.racers.length = 1;
  // You in lane 2, it alongside; `gap` px of daylight between you. Steer into
  // it for `holdS` after the first touch, then let go. Returns how far it was
  // knocked past where it started, whether it was dazed, and the touch's buzz.
  const trial = (gap, holdS, extra) => {
    H.run(0.5); quietRoad();
    Object.assign(r, { x: laneX(0, half), lane: 0 }); Object.assign(p, { x: laneX(4, half) }); H.tick();   // apart: a fresh contact next
    Object.assign(p, { x: laneX(2, half), steerEased: 0, bounce: 0, nitro: 0 });
    Object.assign(r, fresh, { temper: "ace", lane: 3, x: p.x + 2 * HALF_X + gap, z: p.z, speed: p.speed, think: 9, crashes: r.crashes });
    const x0 = r.x, hit0 = r.youHitAt, bz0 = buzzes.length;
    H.key("ArrowRight");
    let n = 0;
    while (r.youHitAt === hit0 && n++ < 60) { r.think = 9; r.z = p.z; r.speed = p.speed; H.tick(); }
    const daze = r.daze, steer = p.steerEased, slamBuzz = buzzes.slice(bz0).includes(25);
    if (extra) extra();
    let xmax = r.x;
    for (let i = 0; i < Math.round(holdS * 60); i++) { r.think = 9; r.z = p.z; r.speed = p.speed; H.tick(); xmax = Math.max(xmax, r.x); }
    H.key("ArrowRight", "keyup");
    for (let i = 0; i < 40; i++) { r.think = 9; r.z = p.z; r.speed = p.speed; H.tick(); xmax = Math.max(xmax, r.x); }
    return { push: xmax - x0, daze, steer, slamBuzz, n };
  };
  // The same hit with the slam switched off (as it was before): a plain bump.
  const noSlam = (fn) => { const k = RACE.slamSteerMin; RACE.slamSteerMin = 9; try { return fn(); } finally { RACE.slamSteerMin = k; } };
  const daylight = laneX(3, half) - laneX(2, half) - 2 * HALF_X;     // lane centre to lane centre
  const slam = trial(daylight, 0.15);
  const soft = noSlam(() => trial(daylight, 0.15));
  add("M1 steer into a rival alongside: a SIDE-SLAM knocks it at least twice as far as a plain bump, and dazes it",
    slam.steer >= RACE.slamSteerMin && near(slam.daze, RACE.slamDazeS, 0.02) && slam.slamBuzz
    && soft.daze === 0 && !soft.slamBuzz && slam.push >= 2 * soft.push && slam.push >= RACE.slamShovePx,
    `slam: steer ${slam.steer.toFixed(2)}, daze ${slam.daze.toFixed(2)}, pushed ${slam.push.toFixed(1)} px; bump: pushed ${soft.push.toFixed(1)} px`);

  // Time it for traffic in its far lane: a takedown. A lean into it doesn't get there.
  const into = (gap) => {
    const k0 = r.crashes, t0 = g.takedowns;
    trial(gap, 0.6, () => car(r.z + 22, laneX(4, half), 10));
    return { crashed: r.crashes > k0, takedown: g.takedowns === t0 + 1 };
  };
  const slamTd = into(daylight);
  const slamMsg = g.shieldMsg;
  const leanTd = noSlam(() => into(daylight));
  add("M2 slam a rival with traffic in its far lane: TAKEDOWN! (a plain bump doesn't get it there)",
    slamTd.takedown && slamMsg === "TAKEDOWN!" && !leanTd.crashed, `slam ${JSON.stringify(slamTd)} ${slamMsg}, lean ${JSON.stringify(leanTd)}`);

  // Hold the steer into it: one slam, then plain bumps while it's dazed (not a
  // machine-gun of slams); pinned on the kerb and ground on, just the one.
  const ram = (kerb) => {
    H.run(0.5); quietRoad();
    const rx = kerb ? half - HALF_X : laneX(2, half);
    Object.assign(r, fresh, { temper: "ace", lane: kerb ? 4 : 2, x: rx, z: p.z, speed: p.speed, think: 9 });
    Object.assign(p, { x: rx - 2 * HALF_X - daylight, steerEased: 0, bounce: 0, nitro: 0 });
    const at = [], hits = [];
    let hit = r.youHitAt;
    H.key("ArrowRight");
    for (let i = 0; i < 90; i++) {
      const b0 = buzzes.length;
      r.think = 9; r.z = p.z; r.speed = p.speed; H.tick();
      if (buzzes.slice(b0).includes(25)) at.push(i);
      if (r.youHitAt !== hit) { hits.push(i); hit = r.youHitAt; }
    }
    H.key("ArrowRight", "keyup");
    return { at, hits };
  };
  const mid = ram(false), kerb = ram(true);
  const spaced = mid.at.every((f, k) => k === 0 || f - mid.at[k - 1] >= RACE.slamDazeS * 60 - 1);
  const between = mid.at.length > 0 && mid.hits.some((f) => f > mid.at[0] && f < mid.at[0] + RACE.slamDazeS * 60);
  add("M3 ram on into it: one slam, then plain bumps while it's dazed; ground on against the kerb, just the one",
    mid.at.length >= 1 && mid.at.length <= 3 && spaced && between && kerb.at.length === 1,
    `mid: slams at ${mid.at.join(",")}, hits at ${mid.hits.join(",")}; kerb: slams at ${kerb.at.join(",")}`);

  // A rival coming into YOU while you hold your line is no slam.
  H.run(1); quietRoad();
  Object.assign(p, { x: laneX(2, half), steerEased: 0, bounce: 0 });
  Object.assign(r, fresh, { temper: "ace", lane: 2, x: laneX(3, half) - 4, z: p.z, speed: p.speed, think: 9 });
  const hit0 = r.youHitAt;
  let dazed = false;
  for (let i = 0; i < 40; i++) { r.think = 9; r.lane = 2; r.z = p.z; r.speed = p.speed; H.tick(); if (r.daze > 0) dazed = true; }
  add("M4 a rival coming into you while you hold your line is no slam", r.youHitAt !== hit0 && !dazed, `touched ${r.youHitAt !== hit0}, dazed ${dazed}`);
}

{
  const { MISSING_GLYPHS } = await import("../src/render.js");
  add("G1 nothing drawn fell back to the '?' glyph", MISSING_GLYPHS.size === 0, [...MISSING_GLYPHS].join(" "));
}

console.log("");
let ok = true;
for (const [l, p, d] of R) { if (!p) ok = false; console.log(`   ${p ? "PASS" : "FAIL"}  ${l}${d ? "  [" + d + "]" : ""}`); }
console.log("\n" + (ok ? "=== MECHANICS CLEAN ===" : "=== PROBLEMS ==="));
process.exit(ok ? 0 : 1);

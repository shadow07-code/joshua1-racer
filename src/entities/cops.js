// POLICE HELICOPTER, over the race.
//
// Between RACE.heliFrom and RACE.heliTo of your race a chopper flies in over
// the road ahead every RACE.heliEvery seconds (one on the first run, a pair
// after that) and drops BURNING BARRELS: some on a random lane, some on yours.
// Every drop is telegraphed by a blinking reticle on the road for AIM_TIME
// first, and a drop never leaves fewer than RACE.heliOpenLanes lanes open
// around it, so the road always stays drivable.
//
// A barrel is a static hazard on the road. Whatever runs into it sets it off:
// you (a crash, unless you're flying over it off a ramp), a rival (a crash
// that DAMAGES it, and enough of them put it out; a TAKEDOWN if you'd just
// shoved it there), or a car of traffic (knocked off the road). The blast is
// a fireball on the spot: no flash over the screen, no shake. The choppers fly
// in screen space over the top of the road.
import { W, RACE } from "../config.js";
import { project, yToDist } from "../road.js";
import { drawSprite, rect, disc, ring, groundShadow } from "../render.js";
import { SPR_HELI, SPR_BARREL } from "../sprites.js";
import { checkTrafficHit, smashCar } from "./traffic.js";

const LANES = 5;
const HELI_W = 14, HELI_H = 16;
const HELI_HALF_W = HELI_W / 2, HELI_HALF_H = HELI_H / 2;
const HELI_HOVER_Y = 52;             // hover height once on station (screen px)
// Where its barrels land: on the road a little below the chopper on screen
// (it flies high; its drop spot is its "ground shadow"), so the blinking
// reticle there is never hidden under the chopper itself.
const DROP_Y = HELI_HOVER_Y + 28;
const HELI_OFFSCREEN_Y = -20;        // parked above the top edge (out of frame)
export const AIM_TIME = 1.1;         // reticle telegraph before a drop
const ENTER_TIME = 1.7;              // fly-in
const EXIT_TIME = 1.7;               // fly-out
const DROP_GAP = 0.7;                // a chopper's pause between two drops
const SECOND_DELAY = 0.8;            // the second of a pair starts this much later
export const BARREL_HALF_X = 4;
export const BARREL_HALF_Z = 4;
export const BOOM_TIME = 0.7;        // a blast's fireball

function laneX(i, halfRoad) {
  const w = (halfRoad * 2) / LANES;
  return -halfRoad + w * (i + 0.5);
}
function laneOfX(x, halfRoad) {
  const w = (halfRoad * 2) / LANES;
  return Math.max(0, Math.min(LANES - 1, Math.floor((x + halfRoad) / w)));
}
// How far up the road a barrel lands: at the chopper's drop spot.
export function dropDist() { return yToDist(DROP_Y); }

export function makeCopsSystem() {
  return {
    phase: "off",        // off → wait → enter → drop → exit → wait …
    phaseT: 0,
    sortie: 0,
    helis: [],
    barrels: [],         // { x, z, flame, hit }
    booms: [],           // { x, z, age }: fireballs where barrels went up
    drops: 0,            // barrels dropped this race (tests, tuning)
  };
}

function makeHeli(homeX, lanes, drops, delay) {
  return {
    x: homeX, homeX, y: HELI_OFFSCREEN_Y,
    lanes,               // the lanes this chopper works (a pair splits the road)
    left: drops,         // drops still to make
    wait: delay,         // s before its next aim
    aiming: false, aimT: 0, lockX: 0, lockLane: -1,
    rotorPhase: Math.random() * 6, bobPhase: Math.random() * 6, beaconPhase: Math.random() * 6,
    swayPhase: Math.random() * 6.28,
  };
}

// The lanes a barrel may land in at `dropZ` right now, or [] if none: lanes
// with no traffic (where it will be when you get there), no barrel and no ramp
// within RACE.heliClearM of the drop, and only while that still leaves
// RACE.heliOpenLanes of them open once the barrel is down.
export function dropLanes(sys, env, dropZ) {
  const half = env.map.roadHalfWidth;
  const tArrive = Math.max(0, dropZ - env.playerZ) / Math.max(10, env.playerSpeed);
  const near = (z) => Math.abs(z - dropZ) < RACE.heliClearM;
  const blocked = new Set();
  for (const c of env.traffic.list) {
    if (c.smashed) continue;
    if (!near(c.z + (c.speed || 0) * tArrive)) continue;
    blocked.add(laneOfX(c.x - 5, half)); blocked.add(laneOfX(c.x + 5, half));   // a car changing lanes holds both
  }
  for (const b of sys.barrels) if (!b.hit && near(b.z)) blocked.add(laneOfX(b.x, half));
  for (const r of env.ramps ? env.ramps.list : []) if (near(r.z)) blocked.add(r.lane);
  const free = [0, 1, 2, 3, 4].filter((l) => !blocked.has(l));
  return free.length - 1 >= RACE.heliOpenLanes ? free : [];
}

// Choose where a chopper drops next: your lane RACE.heliAimAtYou of the time,
// otherwise a random OTHER lane of its own, always one dropLanes() allows. -1
// if none.
function pickLane(sys, env, h) {
  const ok = dropLanes(sys, env, env.playerZ + dropDist()).filter((l) => h.lanes.includes(l));
  if (!ok.length) return -1;
  const yours = laneOfX(env.playerX, env.map.roadHalfWidth);
  if (ok.includes(yours) && Math.random() < RACE.heliAimAtYou) return yours;
  const others = ok.filter((l) => l !== yours);
  const pool = others.length ? others : ok;
  return pool[Math.floor(Math.random() * pool.length)];
}

// env: { playerZ, playerX, playerSpeed, map, prog, traffic, ramps, onDrop(),
// onBoom(barrel) }
export function updateCops(sys, dt, env) {
  const half = env.map.roadHalfWidth;
  for (const b of sys.barrels) b.flame += dt;
  for (const m of sys.booms) m.age += dt;
  sys.booms = sys.booms.filter((m) => m.age < BOOM_TIME);

  // Traffic runs into barrels: the car is knocked off the road, the barrel goes up.
  for (const b of sys.barrels) {
    if (b.hit) continue;
    const c = checkTrafficHit(env.traffic, { x1: b.x - BARREL_HALF_X, x2: b.x + BARREL_HALF_X, z1: b.z - BARREL_HALF_Z, z2: b.z + BARREL_HALF_Z });
    if (c) { smashCar(c, b.x); blowUp(sys, b, env); }
  }
  sys.barrels = sys.barrels.filter((b) => !b.hit && b.z > env.playerZ - 50);

  const inWindow = env.prog >= RACE.heliFrom && env.prog < RACE.heliTo;
  for (const h of sys.helis) {
    h.rotorPhase += dt; h.bobPhase += dt; h.beaconPhase += dt; h.swayPhase += dt * 0.8;
  }

  if (sys.phase === "off") {
    if (inWindow) { sys.phase = "wait"; sys.phaseT = 2; }
    return;
  }
  if (sys.phase === "wait") {
    if (!inWindow) return;                         // past the window: no more runs
    sys.phaseT -= dt;
    if (sys.phaseT > 0) return;
    if (sys.sortie === 0) {
      sys.helis = [makeHeli(0, [0, 1, 2, 3, 4], RACE.heliDrops, 0)];
    } else {
      const [lo, hi] = RACE.heliPairDrops;
      const more = () => lo + Math.floor(Math.random() * (hi - lo + 1));
      sys.helis = [
        makeHeli(-half * 0.5, [0, 1, 2], more(), 0),
        makeHeli(half * 0.5, [2, 3, 4], more(), SECOND_DELAY),
      ];
    }
    sys.phase = "enter"; sys.phaseT = ENTER_TIME;
    return;
  }
  if (sys.phase === "enter") {
    sys.phaseT -= dt;
    const f = 1 - Math.max(0, sys.phaseT) / ENTER_TIME;
    for (const h of sys.helis) h.y = HELI_OFFSCREEN_Y + (HELI_HOVER_Y - HELI_OFFSCREEN_Y) * f;
    if (sys.phaseT <= 0) sys.phase = "drop";
    return;
  }
  if (sys.phase === "drop") {
    let busy = false;
    for (const h of sys.helis) {
      h.y = HELI_HOVER_Y + Math.sin(h.bobPhase * 2) * 1.5;
      if (h.left <= 0) {                           // done: sway on station
        h.x += (h.homeX + Math.sin(h.swayPhase) * 10 - h.x) * Math.min(1, dt * 2);
        continue;
      }
      busy = true;
      if (!inWindow) { h.left = 0; h.aiming = false; continue; }   // the window closed: stand down
      if (!h.aiming) {
        h.wait -= dt;
        if (h.wait > 0) continue;
        const lane = pickLane(sys, env, h);
        if (lane < 0) { h.wait = 0.4; continue; } // nowhere fair to drop: look again shortly
        h.aiming = true; h.aimT = 0; h.lockLane = lane; h.lockX = laneX(lane, half);
      }
      // Line up over the lane, the reticle blinking on the road below...
      h.x += Math.sign(h.lockX - h.x) * Math.min(Math.abs(h.lockX - h.x), 60 * dt);
      h.aimT += dt;
      if (h.aimT < AIM_TIME) continue;
      // ...and drop, if that lane is still a fair place for a barrel.
      h.aiming = false; h.left -= 1; h.wait = DROP_GAP;
      if (dropLanes(sys, env, env.playerZ + dropDist()).includes(h.lockLane)) {
        sys.barrels.push({ x: h.lockX, z: env.playerZ + dropDist(), flame: Math.random() * 6.28, hit: false, aimed: h.aimT });
        sys.drops += 1;
        env.onDrop && env.onDrop();
      }
    }
    if (!busy) { sys.phase = "exit"; sys.phaseT = EXIT_TIME; }
    return;
  }
  if (sys.phase === "exit") {
    sys.phaseT -= dt;
    const f = 1 - Math.max(0, sys.phaseT) / EXIT_TIME;
    for (const h of sys.helis) h.y = HELI_HOVER_Y + (HELI_OFFSCREEN_Y - HELI_HOVER_Y) * f;
    if (sys.phaseT <= 0) {
      sys.helis = [];
      sys.sortie += 1;
      sys.phase = "wait"; sys.phaseT = RACE.heliEvery;
    }
  }
}

// A barrel goes up: a fireball where it stood.
export function blowUp(sys, b, env) {
  if (b.hit) return;
  b.hit = true;
  sys.booms.push({ x: b.x, z: b.z, age: 0 });
  env && env.onBoom && env.onBoom(b);
}

// The barrel a car's box (z, x world) runs into, or null.
export function checkBarrelHit(sys, box) {
  for (const b of sys.barrels) {
    if (b.hit) continue;
    const x1 = b.x - BARREL_HALF_X, x2 = b.x + BARREL_HALF_X;
    const z1 = b.z - BARREL_HALF_Z, z2 = b.z + BARREL_HALF_Z;
    if (box.x1 < x2 && box.x2 > x1 && box.z1 < z2 && box.z2 > z1) return b;
  }
  return null;
}

// Is a chopper over the road right now (its rotor should be heard)?
export function helisUp(sys) { return sys.helis.length > 0; }

// ── Drawing ─────────────────────────────────────────────────────────────────
export function drawFlame(ctx, cx, topY, t) {
  const flick = (Math.sin(t * 18) + Math.sin(t * 7.3)) * 0.5;     // -1..1
  const h = 4 + flick;
  disc(ctx, cx, topY - 1, 3, 9);                 // orange base
  disc(ctx, cx, topY - 2, 2, 5);                 // yellow core
  rect(ctx, (cx - 1 + (flick > 0 ? 1 : 0)) | 0, (topY - 2 - h) | 0, 1, (h | 0), 9);
  rect(ctx, cx | 0, (topY - 1 - h) | 0, 1, ((h * 0.7) | 0), 5);   // flicker tip
}

function drawReticle(ctx, sx, sy, t) {
  const on = Math.floor(t * 6) % 2 === 0;
  const c = on ? 6 : 5;                           // blink red / yellow
  rect(ctx, sx - 6, sy - 6, 12, 1, c); rect(ctx, sx - 6, sy + 5, 12, 1, c);
  rect(ctx, sx - 6, sy - 6, 1, 12, c); rect(ctx, sx + 5, sy - 6, 1, 12, c);
  rect(ctx, sx - 1, sy, 2, 1, c);                 // centre tick
  rect(ctx, sx, sy - 1, 1, 2, c);
}

function drawRotor(ctx, cx, cy, t) {
  const ang = t * 26;                             // fast spin
  const blade = (a, len, idx) => {
    const dx = Math.cos(a), dy = Math.sin(a);
    for (let i = -len; i <= len; i++) rect(ctx, (cx + dx * i) | 0, (cy + dy * i) | 0, 1, 1, idx);
  };
  blade(ang, 11, 2);                              // light-gray blade
  blade(ang + Math.PI / 2, 11, 1);                // white blade
  disc(ctx, cx, cy, 2, 4);                        // dark hub
}

// A barrel going up, pinned to its spot: a fireball (white-hot core, yellow,
// orange) that swells and turns to smoke, and sparks flung out. No flash
// over the screen. prog 0 -> 1. (`size`: a takedown's is a size up.)
export function drawBoom(ctx, prog, cx, cy, size = 1) {
  const r = ((3 + prog * 16) * size) | 0;
  if (prog < 0.85) {
    disc(ctx, cx, cy, r, 9);
    disc(ctx, cx, cy, (r * 0.68) | 0, 5);
    if (prog < 0.4) disc(ctx, cx, cy, (r * 0.38) | 0, 1);
  }
  if (prog > 0.5) {
    disc(ctx, cx, cy, (r * 0.7) | 0, 4);
    disc(ctx, cx - 3, cy - 3, (r * 0.4) | 0, 3);
    disc(ctx, cx + 3, cy + 2, (r * 0.4) | 0, 3);
  }
  if (prog < 0.8) {
    const spread = (4 + prog * 20) * size;
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + 0.4;
      rect(ctx, (cx + Math.cos(a) * spread) | 0, (cy + Math.sin(a) * spread) | 0, 2, 2, (i & 1) ? 5 : 9);
    }
  }
}

// YOUR TAKEDOWN going up (main.js rivalCrashed), on the wreck: a fireball a
// size up on a barrel's, a shockwave ring running out ahead of it and debris
// flung clear past its sparks. No flash over the screen.
export const TAKEDOWN_BOOM_S = 0.8;
export function drawTakedownBoom(ctx, prog, cx, cy) {
  if (prog < 0 || prog >= 1) return;
  if (prog < 0.45) ring(ctx, cx, cy, (5 + prog * 34) | 0, prog < 0.2 ? 1 : 5);
  drawBoom(ctx, prog, cx, cy, 1.15);
  if (prog < 0.9) {
    const d = 8 + prog * 22;
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + 1.1;
      rect(ctx, (cx + Math.cos(a) * d) | 0, (cy + Math.sin(a) * d) | 0, 2, 2, (i & 1) ? 4 : 3);
    }
  }
}

export function drawCops(ctx, sys, map, playerZ, playerX) {
  // Barrels on the road, back to front.
  const sorted = sys.barrels.slice().sort((a, b) => b.z - a.z);
  for (const b of sorted) {
    const p = project(map, playerZ, playerX, b);
    if (!p) continue;
    groundShadow(ctx, p.sx, p.sy + BARREL_HALF_Z, BARREL_HALF_X);
    drawSprite(ctx, SPR_BARREL, p.sx - 4, p.sy - 4);
    drawFlame(ctx, p.sx, p.sy - 4, b.flame);
  }
  // Blasts where barrels went up.
  for (const m of sys.booms) {
    const p = project(map, playerZ, playerX, m);
    if (p) drawBoom(ctx, m.age / BOOM_TIME, p.sx, p.sy);
  }
  if (!sys.helis.length) return;
  const screenCx = W / 2 + map.biasX;
  // The reticle on the road under each chopper lining up a drop.
  for (const h of sys.helis) {
    if (!h.aiming) continue;
    const rp = project(map, playerZ, playerX, { x: h.lockX, z: playerZ + dropDist() });
    if (rp) drawReticle(ctx, rp.sx, rp.sy, h.beaconPhase);
  }
  // The choppers.
  for (const h of sys.helis) {
    const hx = (screenCx + h.x) | 0, hy = h.y | 0;
    drawSprite(ctx, SPR_HELI, hx - HELI_HALF_W, hy - HELI_HALF_H);
    if (Math.floor(h.beaconPhase / 0.18) % 2 === 0) rect(ctx, hx - 1, hy - HELI_HALF_H + 5, 2, 1, 1);
    drawRotor(ctx, hx, hy - 1, h.rotorPhase);
  }
}

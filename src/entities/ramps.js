// RAMPS: kickers on the road. Drive over one and the car JUMPS: a short flight
// (longer the faster you hit it) in which nothing on the road can touch it.
// Traffic, a rival, a burning barrel all pass underneath. You can steer in the
// air, and you never come down on a car or a barrel: the flight carries you on
// past it (carryOver). A rival that runs over a ramp flies too.
//
// A ramp is flat road furniture with no motion of its own. The jump is drawn
// on the CAR: it rises off its shadow and grows a little at the top of the
// flight. The camera never moves.
import { PHYS, RACE, PLAYER_Y } from "../config.js";
import { project } from "../road.js";
import { rect } from "../render.js";

const LANES = 5;
export const RAMP_W = 16;                 // px across (a lane is ~22)
export const RAMP_LEN = 6;                // metres long
const HALF_W = RAMP_W / 2;

function laneX(i, halfRoad) {
  const w = (halfRoad * 2) / LANES;
  return -halfRoad + w * (i + 0.5);
}

// rand: the daily's seeded stream (seed.js), or none for Math.random.
export function makeRampSystem(rand = null) {
  return { list: [], nextZ: RACE.rampFirstM, rand };
}
const roll = (sys) => (sys.rand ? sys.rand() : Math.random());

// Nothing in the way where a ramp would sit (traffic within a car's length).
function clearAt(traffic, x, z) {
  for (const c of traffic.list) {
    if (c.smashed) continue;
    if (Math.abs(c.z - z) < 14 && Math.abs(c.x - x) < 14) return false;
  }
  return true;
}

// Lay ramps down the road ahead of you, one every RACE.rampEvery metres, each
// in a lane that's clear of traffic where it sits; none in the run-in to the
// line. Old ones are dropped once they're well behind.
export function updateRamps(sys, playerZ, traffic, map, raceLen) {
  const half = map.roadHalfWidth;
  while (sys.nextZ < playerZ + RACE.rampSpawnAheadM) {
    const z = sys.nextZ;
    // Two rolls for every slot, used or not, so a seeded road (the daily) keeps
    // every later ramp where it was whatever this one does.
    const pick = roll(sys), step = roll(sys);
    if (z < raceLen - RACE.rampEndGapM) {
      const lanes = [0, 1, 2, 3, 4].filter((l) => clearAt(traffic, laneX(l, half), z));
      if (lanes.length) {
        const lane = lanes[Math.floor(pick * lanes.length)];
        sys.list.push({ z, x: laneX(lane, half), lane, used: new WeakSet() });
      }
    }
    sys.nextZ += RACE.rampEvery[0] + step * (RACE.rampEvery[1] - RACE.rampEvery[0]);
  }
  sys.list = sys.list.filter((r) => r.z > playerZ - 40);
}

// The ramp a car is driving onto right now (its centre over the ramp), once
// per car per ramp. null if none.
export function rampUnder(sys, car) {
  for (const r of sys.list) {
    if (Math.abs(car.x - r.x) > HALF_W - 1) continue;
    if (car.z < r.z - RAMP_LEN / 2 || car.z > r.z + RAMP_LEN / 2) continue;
    if (r.used.has(car)) continue;
    r.used.add(car);
    return r;
  }
  return null;
}

// Take off: a flight of RACE.rampAir seconds at top speed, shorter when slow
// and longer under nitro (0.5x - 1.3x).
export function startJump(car, speed) {
  const k = Math.max(0.5, Math.min(1.3, speed / PHYS.maxSpeed));
  car.airT = RACE.rampAir * k;
  car.air = car.airT;
  car.airCarry = 0;
}
// You fly OVER a car or a burning barrel, so never land on one: coming down on
// it (or just short of it, so close that it would be hit within
// RACE.rampCarryReact s of touchdown, too soon for anyone to steer round) the
// flight carries on until the car is past it. Only the rest of the descent is
// stretched, so the height never jumps; at most RACE.rampCarryMax s is added
// to one flight (one it can't clear in that is left as it was), and a flight
// is never cut short. Call it every airborne frame, once for each kind of
// hazard, before updateAir: it follows steering in the air, lane changes and
// late drops.
// hazards: [{ x, z, hit | smashed, speed }]: a barrel sits still, a car drives
// on at its own speed (negative: a wrong-way car), so what counts is how fast
// you close on it; one you don't gain on is left as it is. hx, hz: their half
// sizes, a number or a function of one. dt: this frame's step (updateAir takes
// it off next, so the car comes down v * (air - dt) on; traffic still moves
// this frame).
export function carryOver(car, hazards, hx, hz, dt = 0) {
  if (!(car.air > 0) || !(car.airT > 0) || !hazards || !hazards.length) return;
  const v = Math.max(1, car.speed);
  const cx = PHYS.carHalfWidth, cz = PHYS.carHalfHeight * 0.5;
  const left = Math.max(0, car.air - dt);              // flight to go after this frame
  let need = left;
  for (const b of hazards) {
    if (b.hit || b.smashed) continue;
    if (Math.abs(b.x - car.x) >= (typeof hx === "function" ? hx(b) : hx) + cx) continue;
    const s = b.speed || 0, w = v - s;                 // how fast you close on it
    if (w < 1) continue;                               // never caught in the air
    const touch = (typeof hz === "function" ? hz(b) : hz) + cz;  // centre gap where the two boxes meet
    const gap = b.z + s * dt - car.z - w * left;       // how far ahead it is when you come down
    if (gap > -touch && gap < touch + w * RACE.rampCarryReact) need = Math.max(need, left + (gap + touch + 0.5) / w);
  }
  if (need <= left) return;
  const air = need + dt, more = air - car.air;
  if ((car.airCarry || 0) + more > RACE.rampCarryMax) return;
  const u = 1 - car.air / car.airT;                    // how far through the flight
  car.airCarry = (car.airCarry || 0) + more;
  car.air = air;
  car.airT = air / (1 - u);
}
// Advance a flight; true on the frame it lands.
export function updateAir(car, dt) {
  if (!(car.air > 0)) return false;
  car.air = Math.max(0, car.air - dt);
  return car.air === 0;
}
// How high the car is now, in px: a parabola peaking at RACE.rampHeightPx.
export function airHeight(car) {
  if (!(car.air > 0) || !(car.airT > 0)) return 0;
  const u = 1 - car.air / car.airT;
  return RACE.rampHeightPx * 4 * u * (1 - u);
}
// The car's blit scale in the air: up to RACE.rampGrow bigger at the top.
export function airScale(car, base) {
  return base * (1 + RACE.rampGrow * airHeight(car) / RACE.rampHeightPx);
}

// ── Drawing ───────────────────────────────────────────────────────────────────
// A kerb-striped kicker: red and white bands under a white lip (the high,
// far end) with a dark edge, so it reads as track furniture and not as a car.
export function drawRamps(ctx, sys, map, playerZ, playerX) {
  const len = Math.max(6, Math.round(RAMP_LEN * PLAYER_Y / 100));   // px tall on screen
  for (const r of sys.list) {
    const p = project(map, playerZ, playerX, r);
    if (!p) continue;
    const x0 = Math.round(p.sx - HALF_W), y0 = Math.round(p.sy - len / 2);
    rect(ctx, x0 - 1, y0 - 2, RAMP_W + 2, len + 3, 0);              // dark edge (+ lip shadow)
    for (let y = 1; y < len; y++) {
      const band = Math.floor((y + 1) / 2) % 2 === 0 ? 6 : 1;          // red / white bands
      rect(ctx, x0, y0 + y, RAMP_W, 1, band);
    }
    rect(ctx, x0, y0, RAMP_W, 1, 1);                                  // the lip
    rect(ctx, x0 + 2, y0 + len - 2, 1, 1, 0);                         // two dark bolts at the foot
    rect(ctx, x0 + RAMP_W - 3, y0 + len - 2, 1, 1, 0);
  }
}

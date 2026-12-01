// AI RACERS — the field you race in a career sprint.
//
// Five rivals start on a grid with you and race to the same finish line through
// the same traffic. Each has a top-speed PACE (a fraction of yours) and a SKILL
// (how far ahead it reads traffic, how quickly it reacts, how often it misjudges
// a gap). They change lanes to get round traffic and slower racers, sit in each
// other's slipstream, fill and fire nitro, and crash into traffic when they get
// it wrong. Racers (you included) are SOLID to each other; contact between them
// is paint-trading, never a crash: they shove apart and lose a little speed
// (resolveBumps).
//
// Traffic only exists in a window around YOUR car (it spawns ~220 m ahead of you
// and is culled 50 m behind), so a rival outside that window races an empty
// road. It is simulated abstractly there instead: a small weaving penalty and
// the odd "incident" slowdown, so a rival out of sight neither escapes nor
// stalls. A mild catch-up keeps the pack within a few hundred metres (fairly:
// never at the start, after a rival's crash, or in the last fifth).
import { PHYS, RACE } from "../config.js";
import { project } from "../road.js";
import { drawSpriteNN, drawShadowNN, rect } from "../render.js";
import { checkTrafficHit, knockCar } from "./traffic.js";

const LANES = 5;
const SCALE = 1.05;                         // the player's own blit scale (player.js)
export const HALF_X = PHYS.carHalfWidth;    // racer box: the player's, for everyone
export const HALF_Z = PHYS.carHalfHeight * 0.5;

export function laneX(i, halfRoad) {
  const w = (halfRoad * 2) / LANES;
  return -halfRoad + w * (i + 0.5);
}
function laneOf(x, halfRoad) {
  const w = (halfRoad * 2) / LANES;
  return Math.max(0, Math.min(LANES - 1, Math.round((x + halfRoad) / w - 0.5)));
}
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// A rival on the grid. `pace` scales top speed, `skill` (0..1) its racecraft.
export function makeRacer({ id, name, carId, sprite, swatch, z, lane, halfRoad, pace, skill }) {
  return {
    id, name, carId, sprite, swatch,
    z, x: laneX(lane, halfRoad), lane, speed: 0,
    pace, skill,
    launch: 0.08 + (1 - skill) * 0.25 + Math.random() * 0.15,   // reaction at GO (s)
    think: Math.random() * 0.2,      // seconds to the next lane decision
    lift: 0,                         // > 0: easing off behind a blocked lane
    nitro: Math.random() * 0.3,      // 0..1, fires at 1
    boost: 0,                        // seconds of nitro left
    draft: 0,                        // slipstream strength this frame, 0..1
    invuln: 0,                       // after a crash: ghosts through traffic, blinks
    bandOff: 0,                      // after a crash: s with no catch-up push
    band: 1,                         // this frame's pack-racing factor on its top speed
    knock: 0,                        // lateral shove still to play out (px)
    crashes: 0,
    nmSeen: new WeakSet(),           // traffic it has already scored a near miss off
    finished: false, finishTime: 0,
  };
}

// The acceleration a car pulls at speed v toward top speed `top`: hard off the
// line, tailing off toward the top (0-100 km/h ~3 s, 200 km/h ~12 s), with a
// small floor so the last few km/h still arrive.
export function launchAccel(v, top) {
  const u = Math.min(1, v / Math.max(1, top));
  return Math.max(RACE.accelFloor, RACE.launchAccel * (1 - u * u));
}

// The acceleration toward a target: the launch curve, or nitrous's hard kick
// while boosting (the launch curve has almost nothing left above top speed).
export function carAccel(v, topBase, boosting) {
  const a = launchAccel(v, topBase);
  return boosting ? Math.max(RACE.nitroAccel, a) : a;
}

// Distance ahead (m) to whatever blocks `lane` for racer r: traffic it would
// hit, a slower racer ahead, or anything alongside (which means "you can't move
// in there right now" — returned as 0). Infinity when the lane is open.
function laneClear(r, lane, env, all, look) {
  const half = env.map.roadHalfWidth, lx = laneX(lane, half);
  let best = Infinity, blocker = null;
  for (const c of env.traffic.list) {
    if (c.smashed) continue;
    const dz = c.z - r.z;
    if (dz < -6 || dz > look) continue;
    const reach = (c.skin.w * c.skin.scale / 2) * 0.6 + HALF_X + 3;
    if (Math.abs(c.x - lx) >= reach) continue;
    const d = Math.max(0, dz);
    if (d < best) { best = d; blocker = c; }
  }
  for (const o of all) {
    if (o === r) continue;
    const dz = o.z - r.z;
    if (dz < -2 * HALF_Z - 1 || dz > 30) continue;
    if (Math.abs(o.x - lx) >= 2 * HALF_X + 3) continue;
    if (dz <= 2 * HALF_Z + 1) { best = 0; blocker = o; continue; }   // alongside
    if (o.speed < r.speed - 1 && dz < best) { best = dz; blocker = o; }
  }
  return { d: best, blocker };
}

// One lane decision for an AI: hold, dodge, overtake, or lift behind a block.
// It reads `look` metres ahead (40-80 m with skill: at a 50 m/s closing speed
// that is 0.8-1.6 s of warning), and when its lane is blocked it weighs EVERY
// lane it can actually get to — a lane two over is only reachable if the one in
// between is passable right now (nothing alongside, nothing just ahead) — and
// prefers the nearest of the clearest.
function decide(r, env, all) {
  const cur = r.lane;
  const look = 40 + 40 * r.skill;
  // A misjudged moment: this think is skipped entirely (it reacts late).
  if (Math.random() < (1 - r.skill) * 0.10) return;
  const clear = [];
  for (let l = 0; l < LANES; l++) clear[l] = laneClear(r, l, env, all, look + 40);
  const here = clear[cur];
  r.lift = 0;
  if (here.d >= look) return;
  let bestLane = cur, bestScore = here.d;
  for (let l = 0; l < LANES; l++) {
    if (l === cur) continue;
    const dir = Math.sign(l - cur);
    let ok = true;
    for (let m = cur + dir; m !== l; m += dir) if (clear[m].d < 14) { ok = false; break; }
    if (!ok || clear[l].d < 8) continue;
    const d = Math.min(clear[l].d, look + 40);
    const score = d - 6 * Math.abs(l - cur) - 0.5 * Math.abs(l - 2);
    if (score > bestScore + 4) { bestLane = l; bestScore = score; }
  }
  if (bestLane !== cur) r.lane = bestLane;
  else if (here.blocker) r.lift = Math.max(0, here.blocker.speed - 1);   // boxed in: back off
}

// Advance every AI racer one step. env: { t, traffic, map, player, raceLen,
// onCrash(r, car) }. `player` races too: it is drafted, bumped and counted.
export function updateRacers(racers, dt, env) {
  const half = env.map.roadHalfWidth;
  const all = [...racers, env.player];
  // How much of the pack-racing push is on this frame: none while the field
  // sorts itself out after GO, then blended in; faded out over the last fifth.
  const warm = clamp01((env.t - RACE.bandWarmup) / RACE.bandBlend);
  const prog = env.player.z / env.raceLen;
  const late = 1 - clamp01((prog - RACE.bandLateFrom) / (RACE.bandLateTo - RACE.bandLateFrom));
  for (const r of racers) {
    if (r.bandOff > 0) r.bandOff = Math.max(0, r.bandOff - dt);
    if (env.t < r.launch) continue;                       // still on the line
    // ── Lane choice + lateral motion ──
    r.think -= dt;
    if (r.think <= 0) {
      r.think = 0.12 + (1 - r.skill) * 0.25 + Math.random() * 0.06;
      decide(r, env, all);
    }
    // A shove (contact) plays out while it fights back toward its line at
    // reduced steer — so leaning on a rival is a contest, not a bulldozing.
    const tx = laneX(r.lane, half);
    const steer = 70 * (0.85 + 0.3 * r.skill) * dt * (r.knock ? RACE.aiShovedSteer : 1);
    if (Math.abs(tx - r.x) <= steer) r.x = tx;
    else r.x += Math.sign(tx - r.x) * steer;
    if (r.knock) {
      const step = r.knock * Math.min(1, dt * 12);
      r.x += step; r.knock -= step;
      if (Math.abs(r.knock) < 0.3) r.knock = 0;
    }
    r.x = Math.max(-(half - HALF_X), Math.min(half - HALF_X, r.x));

    // ── Slipstream: tucked in behind another racer ──
    r.draft = draftFor(r, all);

    // ── Nitro: fills from the slipstream, close passes and a slow trickle ──
    if (r.boost > 0) r.boost = Math.max(0, r.boost - dt);
    else {
      r.nitro = Math.min(1, r.nitro + dt * (RACE.nitroDraftRate * r.draft + RACE.aiNitroTrickle));
      if (r.nitro >= 1 && laneClear(r, r.lane, env, all, 70).d > 60) {
        r.nitro = 0;
        r.boost = RACE.nitroDuration;
      }
    }

    // ── Speed ──
    const gap = r.z - env.player.z;
    // PACK RACING: well behind you it pushes on, well ahead it eases off, by a
    // few % growing with the distance — the race keeps coming back to you. No
    // push just after its own crash, nor late in the race.
    const push = r.bandOff > 0 ? 0 : warm * late;
    const band = gap > RACE.bandAheadFrom ? 1 - warm * RACE.bandAhead * clamp01((gap - RACE.bandAheadFrom) / RACE.bandRange)
               : gap < -RACE.bandBehindFrom ? 1 + push * RACE.bandBehind * clamp01((-gap - RACE.bandBehindFrom) / RACE.bandRange) : 1;
    r.band = band;
    // Out of your sight (beyond the top of the screen or below the bottom) the
    // race is simulated abstractly: traffic only exists in a window round YOUR
    // car, so a rival far ahead would meet it spawning right in front of it. It
    // still steers round whatever traffic there is, but it can't crash into it;
    // a small penalty and (up the road, where your traffic will be) the odd
    // incident stand in for the weaving.
    const unseen = gap > 110 || gap < -45;
    if (unseen && gap > 0 && Math.random() < dt * 0.012 * (1.25 - r.skill)) r.speed *= 0.6;
    let top = PHYS.maxSpeed * r.pace * band * (unseen ? 0.985 : 1);
    top *= 1 + RACE.draftSpeedBonus * r.draft;
    if (r.boost > 0) top *= PHYS.boostFactor;
    if (r.lift > 0) top = Math.min(top, r.lift);
    if (r.speed < top) r.speed = Math.min(top, r.speed + carAccel(r.speed, PHYS.maxSpeed * r.pace, r.boost > 0) * dt);
    else r.speed = Math.max(top, r.speed - (r.lift > 0 ? RACE.aiBrake : PHYS.drag) * dt);
    r.z += r.speed * dt;
    if (!r.finished && r.z >= env.raceLen) {
      r.finished = true;
      r.finishTime = env.t - (r.z - env.raceLen) / Math.max(1, r.speed);
    }

    // ── Traffic: close passes feed nitro; contact is a crash ──
    if (r.invuln > 0) r.invuln = Math.max(0, r.invuln - dt);
    for (const c of env.traffic.list) {
      if (c.smashed || r.nmSeen.has(c)) continue;
      const dz = c.z - r.z;
      if (dz > 0 || dz < -6) continue;
      const dx = Math.abs(c.x - r.x);
      if (dx < 16) { r.nmSeen.add(c); r.nitro = Math.min(1, r.nitro + RACE.aiNitroPerPass); }
    }
    if (r.invuln <= 0 && !unseen) {
      const hit = checkTrafficHit(env.traffic, { x1: r.x - HALF_X, x2: r.x + HALF_X, z1: r.z - HALF_Z, z2: r.z + HALF_Z });
      if (hit) {
        r.speed *= 0.45;
        r.invuln = 1.4;
        r.boost = 0;
        r.crashes++;
        r.bandOff = RACE.bandCrashOff;
        const side = r.x > hit.x ? 1 : -1;
        r.knock = side * RACE.crashShovePx;
        knockCar(hit, -side, r.z < hit.z);
        if (env.onCrash) env.onCrash(r, hit);
      }
    }
  }
}

// Racers are SOLID, you included: two cars never overlap. Every frame, any pair
// whose boxes overlap is pushed apart along the axis they meet on:
//  - nose to tail, the car behind is held behind the one in front and can't be
//    faster than it (it has to steer round). Your own z is never moved (the
//    camera rides it): when you are the car behind, the one in front is pushed.
//  - side by side, both slide apart; a car pinned on the fence hands its share
//    of the push to the other. A glancing touch (only a sliver of side overlap)
//    always resolves sideways, so a close pass slides by instead of snagging.
// The IMPACT is paint-trading, never a crash and never a life: sparks, the thud,
// a little speed lost, a punt or a shove, once when two cars first touch and
// again every `bumpGrind` s while they keep grinding together. onBump(a, b,
// kind) reports each one ("rear", "side" or "grind"). `halfRoad` keeps a push
// on the tarmac; `dt` paces the grind.
const contacts = new WeakMap();   // car -> Map(other car -> s until its next impact)
export function resolveBumps(all, onBump, halfRoad = Infinity, dt = 1 / 60) {
  const lim = halfRoad - HALF_X;
  const onRoad = (x) => Math.max(-lim, Math.min(lim, x));
  for (let i = 0; i < all.length; i++) {
    const a = all[i];
    let touching = contacts.get(a);
    if (!touching) contacts.set(a, (touching = new Map()));
    for (let j = i + 1; j < all.length; j++) {
      const b = all[j];
      const dx = b.x - a.x, dz = b.z - a.z;
      const ox = 2 * HALF_X - Math.abs(dx), oz = 2 * HALF_Z - Math.abs(dz);
      // Still pressed together (a hair apart after last frame's push) counts as
      // the SAME contact, so leaning on a car grinds at the bumpGrind pace
      // instead of every frame registering as a fresh hit.
      if (ox <= -RACE.bumpKeepPx || oz <= -RACE.bumpKeepM) { touching.delete(b); continue; }
      if (ox <= 0 || oz <= 0) {
        if (touching.has(b)) touching.set(b, touching.get(b) - dt);
        continue;
      }
      const wait = touching.get(b);
      const fresh = wait === undefined;
      const left = fresh ? 0 : wait - dt;
      const impact = left <= 0;
      touching.set(b, impact ? RACE.bumpGrind : left);
      const sideways = ox <= RACE.bumpGlancePx || oz / (2 * HALF_Z) >= ox / (2 * HALF_X);
      if (!sideways) {
        const rear = dz > 0 ? a : b, front = dz > 0 ? b : a;
        if (rear.isPlayer) front.z = rear.z + 2 * HALF_Z;
        else rear.z = front.z - 2 * HALF_Z;
        if (impact) {
          rear.speed = Math.max(0, rear.speed * (1 - RACE.bumpRearScrub));
          front.speed += RACE.bumpPunt;
          onBump && onBump(rear, front, fresh ? "rear" : "grind");
        }
        rear.speed = Math.min(rear.speed, front.speed);       // it can't drive through
      } else {
        const dir = dx >= 0 ? 1 : -1;                         // b is to the right of a
        const want = ox + 0.01;
        const ax = onRoad(a.x - dir * want / 2);
        const movedA = Math.abs(ax - a.x);
        a.x = ax;
        b.x = onRoad(b.x + dir * (want - movedA));
        if (Math.abs(b.x - a.x) < 2 * HALF_X) a.x = onRoad(b.x - dir * (2 * HALF_X + 0.01));   // b was pinned
        if (impact) {
          shove(a, -dir * RACE.bumpShovePx);
          shove(b, dir * RACE.bumpShovePx);
          a.speed *= 1 - RACE.bumpSideScrub;
          b.speed *= 1 - RACE.bumpSideScrub;
          onBump && onBump(a, b, fresh ? "side" : "grind");
        }
      }
    }
  }
}
function shove(o, px) {
  if (o.isPlayer) o.bounce = (o.bounce || 0) + px;
  else o.knock = (o.knock || 0) + px;
}

// Slipstream strength for any car (the player uses this too): tucked in behind
// another racer, within draftRange and inside its wake.
export function draftFor(me, all) {
  let s = 0;
  for (const o of all) {
    if (o === me) continue;
    const dz = o.z - me.z;
    if (dz <= 2 * HALF_Z || dz > RACE.draftRange) continue;
    if (Math.abs(o.x - me.x) > RACE.draftHalfWidth) continue;
    s = Math.max(s, clamp01((RACE.draftRange - dz) / (RACE.draftRange - RACE.draftFull)));
  }
  return s;
}

// The running order: finishers by finish time, then everyone else by distance.
export function standings(all) {
  return all.slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return b.z - a.z;
  });
}

// When the race ends for you, every rival still racing gets the time it would
// cross the line at its current pace.
export function projectedTime(r, t, raceLen) {
  if (r.finished) return r.finishTime;
  return t + Math.max(0, raceLen - r.z) / Math.max(20, r.speed || 0, PHYS.maxSpeed * r.pace * 0.9);
}

// ── Drawing ───────────────────────────────────────────────────────────────────
// Rivals are drawn like the player's car (same sprites, same 1.05 scale, same
// cast shadow), blinking while they recover from a crash, with nitrous flames
// while they boost.
export function drawRacers(ctx, racers, map, playerZ, playerX, flames) {
  const now = performance.now();
  const list = racers.slice().sort((a, b) => b.z - a.z);
  const hw = 10 * SCALE / 2, hh = 15 * SCALE / 2;
  for (const r of list) {
    const p = project(map, playerZ, playerX, r);
    if (!p) continue;
    if (r.invuln > 0 && Math.floor(now / 60) % 2 === 0) continue;
    if (r.boost > 0 && flames) flames(ctx, p.sx, (p.sy + hh) | 0, now + r.id * 97);
    drawShadowNN(ctx, r.sprite, p.sx - hw, p.sy - hh, SCALE);
    drawSpriteNN(ctx, r.sprite, p.sx - hw, p.sy - hh, SCALE);
  }
}

// Tail lamps after the night shade, the way drawPlayerLights does the player's.
export function drawRacerLights(ctx, racers, map, playerZ, playerX, lit) {
  if (!lit) return;
  const hw = 10 * SCALE / 2, hh = 15 * SCALE / 2;
  const sw = Math.round(hw * 2);
  for (const r of racers) {
    const p = project(map, playerZ, playerX, r);
    if (!p) continue;
    const sx = Math.round(p.sx - hw), ly = Math.round(p.sy - hh + 13 * SCALE);
    rect(ctx, sx + 2, ly, 2, 2, 9);
    rect(ctx, sx + sw - 4, ly, 2, 2, 9);
  }
}

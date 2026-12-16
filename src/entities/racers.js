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
// stalls. A catch-up keeps the pack together (fairly: never at the start or
// just after a rival's crash, and in the last 15% a rival behind you gets none
// while one ahead still eases off, so a late charge can still win it). One that
// falls well back comes charging in on CATCH-UP NITROUS, to your tail.
//
// A burning BARREL is worse than traffic: it DAMAGES a rival (it smokes, and
// it's slower for the rest of the race), and the RACE.barrelsOut-th one puts it
// OUT: a DNF, coasting to a stop on the verge, burning.
//
// Every rival car has a TEMPERAMENT it keeps all career, so you learn who's
// who, and a rival you TAKE DOWN holds a GRUDGE for the rest of the race.
import { PHYS, RACE } from "../config.js";
import { project } from "../road.js";
import { drawSpriteNN, drawShadowNN, drawCharredNN, rect, glow, headCone, paletteRGB } from "../render.js";
import { checkTrafficHit, knockCar, hitHalfX, hitHalfZ } from "./traffic.js";
import { rampUnder, startJump, updateAir, carryOver, airHeight, airScale } from "./ramps.js";
import { checkBarrelHit, blowUp, drawFlame, BARREL_HALF_X, BARREL_HALF_Z } from "./cops.js";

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
const laneW = (halfRoad) => (halfRoad * 2) / LANES;

// TEMPERAMENTS — they change a rival's DECISIONS, never its car (every rival
// keeps the same acceleration, top-speed pace and box):
//  ACE      clean and sharp: rarely misreads a gap, never leans on anyone.
//  BLOCKER  tuck in close behind it and it takes your lane once and holds it,
//           so you have to go round (only while you've a lane to go round in).
//  BULLY    alongside you, it drifts over (half a second's warning) and leans
//           in: never toward traffic, at most every 8 s, not in the last 15 s.
//  WILDCARD streaky: its form swings the most, so it misreads traffic the most
//           (more crashes of its own, the best takedown target).
//  CLOSER   patient: rides tows to fill its tank and saves the nitro for the
//           last kilometre.
// `swing` is how far its form (skill) drifts over a ~100 s cycle, `misjudge`
// scales how often it reacts late.
export const TEMPERS = {
  ace:      { swing: 0.05, misjudge: 0.4 },
  blocker:  { swing: 0.10, misjudge: 1.0 },
  bully:    { swing: 0.10, misjudge: 1.0 },
  wildcard: { swing: 0.22, misjudge: 1.6 },
  closer:   { swing: 0.08, misjudge: 0.8 },
};
const CAR_TEMPER = { rosso: "closer", midnight: "blocker", jade: "ace", phantom: "bully", sunburst: "wildcard", chrome: "ace", elevate: "ace" };
export function temperFor(carId) { return CAR_TEMPER[carId] || "ace"; }

// Metres from `z` to the nearest traffic (or burning barrel) in `lane` within
// `range`, or Infinity: racers don't count.
function trafficFrom(z, lane, env, range) {
  const lx = laneX(lane, env.map.roadHalfWidth);
  let best = Infinity;
  for (const c of env.traffic.list) {
    if (c.smashed) continue;
    const dz = c.z - z;
    if (dz < -6 || dz > range) continue;
    if (Math.abs(c.x - lx) >= (c.skin.w * c.skin.scale / 2) * 0.6 + HALF_X + 3) continue;
    best = Math.min(best, Math.max(0, dz));
  }
  for (const b of env.cops ? env.cops.barrels : []) {
    if (b.hit) continue;
    const dz = b.z - z;
    if (dz < -6 || dz > range || Math.abs(b.x - lx) >= BARREL_HALF_X + HALF_X + 3) continue;
    best = Math.min(best, Math.max(0, dz));
  }
  return best;
}
// A racer (you or a rival), as against traffic or a barrel.
const isRacer = (o) => !!o && (o.isPlayer || o.pace !== undefined);
// Has the player a way out: any of these lanes on the road and clear of
// traffic for RACE.escapeM ahead of them?
function escapeOpen(env, lanes) {
  return lanes.some((l) => l >= 0 && l < LANES && trafficFrom(env.player.z, l, env, RACE.escapeM) >= RACE.escapeM);
}

// A rival on the grid. `pace` scales top speed, `skill` (0..1) its racecraft.
export function makeRacer({ id, name, carId, sprite, swatch, z, lane, halfRoad, pace, skill }) {
  return {
    id, name, carId, sprite, swatch,
    z, x: laneX(lane, halfRoad), lane, speed: 0,
    pace, skill,
    temper: temperFor(carId),
    skillNow: skill,                 // skill this moment: its form swings round it
    formPeriod: 90 + Math.random() * 20, formPhase: Math.random() * Math.PI * 2,
    grudge: 0,                       // takedowns YOU have dealt it this race
    holdT: 0, blockCool: 0,          // BLOCKER: holding your lane / until it may again
    lean: 0, leanT: 0, leanDir: 0,   // BULLY: 1 the drift-over warning, 2 the lean
    leanCool: 4 + Math.random() * 4,
    tuckCool: 0,                     // CLOSER: until it may hunt another tow
    attackT: 0,                      // pulled out to pass you: s its full tank may go
    daze: 0,                         // SIDE-SLAMMED: s it steers back only slowly
    sling: 0,                        // s of a SLINGSHOT left (out of a tow: updateSling)
    towT: 0, towOf: null, towX: 0, towOX: 0,   // the wake it's in, and for how long
    launch: 0.08 + (1 - skill) * 0.25 + Math.random() * 0.15,   // reaction at GO (s)
    think: Math.random() * 0.2,      // seconds to the next lane decision
    lift: 0,                         // > 0: easing off behind a blocked lane
    nitro: Math.random() * 0.3,      // 0..1, fires at 1
    boost: 0,                        // seconds of nitro left
    catchCharge: 0,                  // 0..1: its CATCH-UP tank, filling while it's well behind you
    catchBlast: false,               // the boost burning is a catch-up blast (it homes in on you)
    draft: 0,                        // slipstream strength this frame, 0..1
    invuln: 0,                       // after a crash: ghosts through traffic, blinks
    bandOff: 0,                      // after a crash: s with no catch-up push
    band: 1,                         // this frame's pack-racing factor on its top speed
    knock: 0,                        // lateral shove still to play out (px)
    crashes: 0,
    damage: 0,                       // barrels it has run into (each one costs it top speed)
    out: false,                      // OUT of the race (a DNF): parked on the verge, burning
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
  // A burning barrel blocks a lane like a stopped car.
  for (const b of env.cops ? env.cops.barrels : []) {
    if (b.hit) continue;
    const dz = b.z - r.z;
    if (dz < -6 || dz > look) continue;
    if (Math.abs(b.x - lx) >= BARREL_HALF_X + HALF_X + 3) continue;
    const d = Math.max(0, dz);
    if (d < best) { best = d; blocker = b; }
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
  const cur = r.lane, T = TEMPERS[r.temper] || TEMPERS.ace;
  const look = 40 + 40 * r.skillNow;
  // A misjudged moment: this think is skipped entirely (it reacts late).
  if (Math.random() < (1 - r.skillNow) * 0.10 * T.misjudge) return;
  const clear = [];
  for (let l = 0; l < LANES; l++) clear[l] = laneClear(r, l, env, all, look + 40);
  const here = clear[cur];
  // A lane two over is only reachable if the one in between is passable now.
  const reach = (l) => {
    const dir = Math.sign(l - cur);
    for (let m = cur + dir; m !== l; m += dir) if (clear[m].d < 14) return false;
    return true;
  };
  const p = env.player, half = env.map.roadHalfWidth;
  const pl = laneOf(p.x, half), pdz = p.z - r.z;      // your lane; how far ahead of it you are
  // THE ATTACK: it has sat in your tow long enough to slingshot, and it's
  // close: it pulls out to pass, to the side with more room (with neither
  // clear far enough, it stays put). Its full tank goes once it's out.
  if (!p.finished && r.towOf === p && r.towT >= RACE.slingTowS && pdz > 0 && pdz <= RACE.attackPullM) {
    let to = -1, room = look;
    for (const l of [cur - 1, cur + 1]) {
      if (l < 0 || l >= LANES || clear[l].d < room) continue;
      to = l; room = clear[l].d;
    }
    if (to >= 0) { r.lane = to; r.lift = 0; r.attackT = RACE.attackFireS; return; }
  }
  // RACING YOU FROM BEHIND: up to RACE.huntM back (a GRUDGE, after your
  // takedown: grudgeChaseM) it moves into your lane when that's clear and
  // rides your tow (the slipstream fills its tank) until it's near enough to
  // go for the pass.
  const huntM = r.grudge ? RACE.grudgeChaseM : RACE.huntM;
  if (!p.finished && pdz > RACE.grudgePassM && pdz <= huntM) {
    if (cur === pl ? trafficFrom(r.z, cur, env, look + 40) >= look
                   : reach(pl) && trafficFrom(r.z, pl, env, look + 40) >= look) {
      r.lane = pl; r.lift = 0;
      return;
    }
  }
  // BLOCKER: you've tucked in close behind it, gaining: it takes your lane
  // once and holds it, as long as you've a lane to get round it in.
  if (r.temper === "blocker" && r.blockCool <= 0 && !p.finished && -pdz > 2 * HALF_Z + 1 && -pdz <= RACE.blockRangeM
      && Math.abs(pl - cur) === 1 && p.speed >= r.speed - 1 && clear[pl].d >= look
      && escapeOpen(env, [pl - 1, pl + 1])) {
    r.lane = pl; r.lift = 0;
    r.holdT = RACE.blockHoldS; r.blockCool = RACE.blockCoolS;
    return;
  }
  r.lift = 0;
  const racerAhead = isRacer(here.blocker);
  if (here.d >= look) {
    // CLOSER: an open lane is a lane with no tow in it. A racer just ahead in
    // the next lane is a slipstream to sit in.
    if (r.temper === "closer" && r.tuckCool <= 0 && r.boost <= 0) {
      for (const o of all) {
        const dz = o.z - r.z;
        if (o === r || dz < 10 || dz > RACE.draftRange + 9) continue;
        const ol = laneOf(o.x, half);
        if (Math.abs(ol - cur) !== 1 || trafficFrom(r.z, ol, env, look + 40) < look) continue;
        r.lane = ol; r.tuckCool = 3;
        break;
      }
    }
    return;
  }
  // Holding its line (a BLOCKER's block, a CLOSER filling its tank in a tow):
  // a slower racer ahead is no reason to pull out. Traffic still is.
  if (racerAhead && (r.holdT > 0 || (r.temper === "closer" && r.nitro < 1))) {
    r.lift = Math.max(0, here.blocker.speed - 0.5);
    return;
  }
  let bestLane = cur, bestScore = here.d;
  for (let l = 0; l < LANES; l++) {
    if (l === cur) continue;
    if (!reach(l) || clear[l].d < 8) continue;
    const d = Math.min(clear[l].d, look + 40);
    const score = d - 6 * Math.abs(l - cur) - 0.5 * Math.abs(l - 2);
    if (score > bestScore + 4) { bestLane = l; bestScore = score; }
  }
  if (bestLane !== cur) {
    r.lane = bestLane;
    if (here.blocker === p) r.attackT = RACE.attackFireS;               // going round YOU: an attack
  } else if (here.blocker) r.lift = Math.max(0, here.blocker.speed - 1);   // boxed in: back off
}

// BULLY: alongside you it drifts over for half a second (the warning), then
// leans in until it touches you (resolveBumps ends the lean). Only with an
// open lane on your far side for you to be pushed into, never while you're
// recovering from a crash, at most every RACE.bullyCoolS, and not in the last
// RACE.bullyQuietS of the race unless you took it down.
function updateLean(r, dt, env) {
  const p = env.player, half = env.map.roadHalfWidth;
  if (r.leanCool > 0) r.leanCool -= dt;
  const dz = p.z - r.z, dx = p.x - r.x, dir = Math.sign(dx) || 1;
  const alongside = Math.abs(dz) < 2 * HALF_Z + 2 && Math.abs(dx) > 2 * HALF_X - 1 && Math.abs(dx) < laneW(half) * 1.4;
  const last = (env.raceLen - p.z) / Math.max(10, p.speed) < RACE.bullyQuietS;
  const ok = alongside && !p.finished && !(p.invuln > 0) && !(r.invuln > 0) && !r.knock && !(r.daze > 0) && (!last || r.grudge)
    && escapeOpen(env, [laneOf(p.x, half) + dir]);
  if (r.lean) {
    if (!ok || dir !== r.leanDir) { r.lean = 0; return; }
    r.leanT -= dt;
    if (r.leanT <= 0) {
      if (r.lean === 1) { r.lean = 2; r.leanT = RACE.bullyShoveS; }
      else r.lean = 0;
    }
  } else if (ok && r.leanCool <= 0) {
    r.lean = 1; r.leanT = RACE.bullyWarnS; r.leanDir = dir; r.leanCool = RACE.bullyCoolS;
  }
}

// Advance every AI racer one step. env: { t, traffic, map, player, raceLen,
// onCrash(r, car) }. `player` races too: it is drafted, bumped and counted.
export function updateRacers(racers, dt, env) {
  const half = env.map.roadHalfWidth;
  const all = [...racers.filter((o) => !o.out), env.player];
  // How much of the pack-racing push is on this frame: none while the field
  // sorts itself out after GO, then blended in; gone for the last 15%.
  const warm = clamp01((env.t - RACE.bandWarmup) / RACE.bandBlend);
  const prog = env.player.z / env.raceLen;
  const late = 1 - clamp01((prog - RACE.bandLateFrom) / (RACE.bandLateTo - RACE.bandLateFrom));
  for (const r of racers) {
    if (r.out) { updateOut(r, dt, half); continue; }
    if (r.bandOff > 0) r.bandOff = Math.max(0, r.bandOff - dt);
    for (const k of ["holdT", "blockCool", "tuckCool", "attackT", "daze"]) if (r[k] > 0) r[k] = Math.max(0, r[k] - dt);
    // Its form: skill swings round its base over a ~100 s cycle (by its
    // temperament's swing), and a grudge sharpens it.
    const T = TEMPERS[r.temper] || TEMPERS.ace;
    r.skillNow = Math.max(0.05, Math.min(0.98,
      r.skill + (r.grudge ? RACE.grudgeSkill : 0) + T.swing * Math.sin(env.t * Math.PI * 2 / r.formPeriod + r.formPhase)));
    if (env.t < r.launch) continue;                       // still on the line
    // ── Lane choice + lateral motion ──
    r.think -= dt;
    if (r.think <= 0) {
      r.think = 0.12 + (1 - r.skillNow) * 0.25 + Math.random() * 0.06;
      decide(r, env, all);
    }
    if (r.temper === "bully") updateLean(r, dt, env);
    // A shove (contact) plays out while it fights back toward its line at
    // reduced steer — so leaning on a rival is a contest, not a bulldozing.
    // SLAMMED, it's dazed for a moment and barely steers back at all. A
    // BULLY's warning is a slow drift your way; its lean steers into you.
    let tx = laneX(r.lane, half);
    let rate = 70 * (0.85 + 0.3 * r.skillNow) * (r.daze > 0 ? RACE.slamSteer : r.knock ? RACE.aiShovedSteer : 1);
    if (r.lean === 1) { tx += r.leanDir * RACE.bullyWarnPx; rate = 1.2 * RACE.bullyWarnPx / RACE.bullyWarnS; }
    else if (r.lean === 2) tx = env.player.x - r.leanDir * (2 * HALF_X - 1.5);
    const steer = rate * dt;
    if (Math.abs(tx - r.x) <= steer) r.x = tx;
    else r.x += Math.sign(tx - r.x) * steer;
    if (r.knock) {
      const step = r.knock * Math.min(1, dt * 12);
      r.x += step; r.knock -= step;
      if (Math.abs(r.knock) < 0.3) r.knock = 0;
    }
    r.x = Math.max(-(half - HALF_X), Math.min(half - HALF_X, r.x));

    // ── Slipstream: tucked in behind another racer (and the SLINGSHOT out) ──
    r.draft = draftFor(r, all);
    updateSling(r, all, dt);

    // ── CATCH-UP NITROUS ── Well behind you (below the bottom of the screen)
    // it charges a catch-up tank of its own, fast, and fires it as a blast
    // that homes in on you (see Speed): back on your tail at your pace, then
    // racing you as before (your tow, the slingshot, the attack). Fair like
    // the pack push: never in the warm-up, nor just after its own crash, nor
    // in the last 15%. Its own tank is untouched (a CLOSER keeps its shot).
    const gap = r.z - env.player.z;
    const push = r.bandOff > 0 ? 0 : warm * late;
    if (r.catchBlast && (r.boost <= 0 || -gap <= RACE.catchToM || !(push > 0) || env.player.finished)) {
      r.catchBlast = false;
      r.boost = 0;
    }
    if (!r.catchBlast && r.boost <= 0 && !env.player.finished) {
      const s = push * clamp01((-gap - RACE.catchFromM) / RACE.catchRampM);
      if (s > 0) r.catchCharge = Math.min(1, r.catchCharge + RACE.catchFill * s * dt);
      if (r.catchCharge >= 1 && -gap > RACE.catchFromM && laneClear(r, r.lane, env, all, 70).d > 60) {
        r.catchCharge = 0;
        r.catchBlast = true;
        r.boost = RACE.catchBlastS;
      }
    }

    // ── Nitro: fills from the slipstream, close passes and a slow trickle ──
    if (r.boost > 0) r.boost = Math.max(0, r.boost - dt);
    else {
      r.nitro = Math.min(1, r.nitro + dt * (RACE.nitroDraftRate * r.draft + RACE.aiNitroTrickle));
      // (a CLOSER sits on a full tank until the last kilometre)
      const saving = r.temper === "closer" && r.z < env.raceLen - RACE.closerFromM;
      // (close behind you, it waits to ATTACK: pulling out to pass you)
      const ahead = env.player.z - r.z;
      const stalking = !env.player.finished && ahead > 0 && ahead <= RACE.huntM && !(r.attackT > 0);
      if (r.nitro >= 1 && !saving && !stalking && laneClear(r, r.lane, env, all, 70).d > 60) {
        r.nitro = 0;
        r.boost = RACE.nitroDuration;
      }
    }

    // ── Speed ──
    // PACK RACING: well behind you it pushes on, well ahead it eases off, by a
    // few % growing with the distance — the race keeps coming back to you. No
    // push just after its own crash, nor in the last 15% (a late lead is yours
    // to hold); the ease stays on to the line (so is a late charge). (`gap` and
    // `push` are worked out above, for the catch-up nitrous.)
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
    if (unseen && gap > 0 && Math.random() < dt * 0.012 * (1.25 - r.skillNow)) r.speed *= 0.6;
    let top = PHYS.maxSpeed * r.pace * (1 - RACE.barrelDamage * r.damage) * band * (unseen ? 0.985 : 1);
    top *= 1 + RACE.draftSpeedBonus * r.draft;
    const cruise = top;
    if (r.boost > 0) top *= r.catchBlast ? RACE.blastFactor : PHYS.boostFactor;
    else if (r.sling > 0) top *= 1 + RACE.slingBonus;
    // A catch-up blast HOMES IN: its edge over your speed shrinks as it closes,
    // so it sheds it at drag and arrives catchToM behind you at your pace
    // (never below its own cruise).
    if (r.catchBlast) {
      const edge = Math.sqrt(2 * PHYS.drag * Math.max(0, -gap - RACE.catchToM));
      top = Math.max(cruise, Math.min(top, env.player.speed + edge));
    }
    if (r.lift > 0) top = Math.min(top, r.lift);
    if (r.speed < top) r.speed = Math.min(top, r.speed + carAccel(r.speed, PHYS.maxSpeed * r.pace, r.boost > 0 || r.sling > 0) * dt);
    else r.speed = Math.max(top, r.speed - (r.lift > 0 ? RACE.aiBrake : PHYS.drag) * dt);
    r.z += r.speed * dt;
    // ── RAMPS: run over one and it flies (nothing on the road touches it) ──
    if (r.air > 0) {
      carryOver(r, env.cops ? env.cops.barrels : null, BARREL_HALF_X, BARREL_HALF_Z, dt);
      carryOver(r, env.traffic.list, hitHalfX, hitHalfZ, dt);
      updateAir(r, dt);
    }
    else if (env.ramps && rampUnder(env.ramps, r)) startJump(r, r.speed);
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
    if (r.invuln <= 0 && !unseen && !(r.air > 0)) {
      const box = { x1: r.x - HALF_X, x2: r.x + HALF_X, z1: r.z - HALF_Z, z2: r.z + HALF_Z };
      // Traffic, or a burning barrel (which goes up).
      const barrel = env.cops ? checkBarrelHit(env.cops, box) : null;
      const hit = barrel || checkTrafficHit(env.traffic, box);
      if (hit) {
        // A barrel is the harder hit: it slows it right down, holds off its
        // catch-up for longer and DAMAGES it (or, the last one, puts it out).
        r.speed *= barrel ? RACE.barrelHitKeep : 0.45;
        r.invuln = 1.4;
        r.boost = 0;
        r.catchBlast = false;
        r.sling = 0; r.towT = 0; r.towOf = null;
        r.crashes++;
        r.bandOff = barrel ? RACE.barrelBandOff : RACE.bandCrashOff;
        const side = r.x > hit.x ? 1 : -1;
        r.knock = side * RACE.crashShovePx;
        if (barrel) {
          blowUp(env.cops, barrel, env.copsEnv);
          r.damage += 1;
          if (r.damage >= RACE.barrelsOut) knockOut(r);
        } else knockCar(hit, -side, r.z < hit.z);
        if (env.onCrash) env.onCrash(r, hit);
      }
    }
  }
}

// OUT of the race: a DNF. It stops racing (nothing touches it, it touches
// nothing) and coasts to a stop on the nearer verge, off the tarmac, burning.
function knockOut(r) {
  Object.assign(r, { out: true, boost: 0, nitro: 0, lean: 0, lift: 0, knock: 0, invuln: 0, draft: 0, band: 1,
    sling: 0, towT: 0, towOf: null, attackT: 0, daze: 0, catchBlast: false, catchCharge: 0 });
}
function updateOut(r, dt, half) {
  r.speed = Math.max(0, r.speed - RACE.outBrake * dt);
  r.z += r.speed * dt;
  if (!r.outSide) r.outSide = r.x >= 0 ? 1 : -1;
  const tx = r.outSide * (half + RACE.outVergePx), step = RACE.outSteer * dt;
  r.x = Math.abs(tx - r.x) <= step ? tx : r.x + Math.sign(tx - r.x) * step;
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
          // A SIDE-SLAM: the first hit of a contact, with YOU steering into
          // it, knocks a rival twice as far and dazes it; ram on while it's
          // still dazed and those are plain bumps. A BULLY's lean moves you
          // less than a shove you start yourself.
          const slamA = fresh && slams(a, dir) && !(b.daze > 0), slamB = fresh && slams(b, -dir) && !(a.daze > 0);
          shove(a, -dir * (slamB ? RACE.slamShovePx : a.isPlayer && b.lean === 2 ? RACE.bullyShovePx : RACE.bumpShovePx));
          shove(b, dir * (slamA ? RACE.slamShovePx : b.isPlayer && a.lean === 2 ? RACE.bullyShovePx : RACE.bumpShovePx));
          if (slamA) b.daze = RACE.slamDazeS;
          if (slamB) a.daze = RACE.slamDazeS;
          a.speed *= 1 - RACE.bumpSideScrub;
          b.speed *= 1 - RACE.bumpSideScrub;
          onBump && onBump(a, b, slamA || slamB ? "slam" : fresh ? "side" : "grind");
        }
        if (a.lean === 2) a.lean = 0;                         // it made its contact
        if (b.lean === 2) b.lean = 0;
      }
    }
  }
}
// You, steering hard toward `dir` (+1 = right): a SIDE-SLAM on a rival there.
const slams = (o, dir) => !!o.isPlayer && Math.sign(o.steerEased || 0) === dir && Math.abs(o.steerEased) >= RACE.slamSteerMin;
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

// The racer whose wake `me` is in (its slipstream's reach, right up to its
// bumper), or null.
export function wakeOf(me, all) {
  let best = null, bz = Infinity;
  for (const o of all) {
    if (o === me || o.out) continue;
    const dz = o.z - me.z;
    if (dz <= HALF_Z || dz > RACE.draftRange || Math.abs(o.x - me.x) > RACE.draftHalfWidth) continue;
    if (dz < bz) { bz = dz; best = o; }
  }
  return best;
}

// THE SLINGSHOT, for you and the rivals alike: sat in a racer's wake for
// RACE.slingTowS, pull out of it and you carry the tow past it (c.sling s of
// a lift: player.js, updateRacers). Only when YOU move out of it: if it pulls
// away, or moves over and leaves you, the tow is simply over. Call once a
// frame after the car has moved; true on the frame one fires.
export function updateSling(c, all, dt) {
  if (c.sling > 0) c.sling = Math.max(0, c.sling - dt);
  const o = wakeOf(c, all);
  if (o) {
    if (o !== c.towOf) { c.towOf = o; c.towT = 0; }
    c.towT += dt;
    c.towX = c.x; c.towOX = o.x;
    return false;
  }
  const lead = c.towOf, ready = c.towT >= RACE.slingTowS;
  c.towOf = null; c.towT = 0;
  if (!ready || !lead || lead.out || lead.z - c.z > RACE.draftRange) return false;
  if (Math.abs(c.x - c.towX) <= Math.abs(lead.x - c.towOX)) return false;   // it moved, not you
  c.sling = RACE.slingSeconds;
  return true;
}

// The running order: finishers by finish time, then everyone else by
// distance, then anyone OUT (a DNF).
export function standings(all) {
  return all.slice().sort((a, b) => {
    if (!!a.out !== !!b.out) return a.out ? 1 : -1;
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return b.z - a.z;
  });
}

// When the race ends for you, every rival still racing gets the time it would
// cross the line at its current pace (one that's OUT gets none: a DNF).
export function projectedTime(r, t, raceLen) {
  if (r.out) return Infinity;
  if (r.finished) return r.finishTime;
  return t + Math.max(0, raceLen - r.z) / Math.max(20, r.speed || 0, PHYS.maxSpeed * r.pace * 0.9);
}

// ── Drawing ───────────────────────────────────────────────────────────────────
// Rivals are drawn like the player's car (same sprites, same 1.05 scale, same
// cast shadow), blinking while they recover from a crash, with nitrous flames
// while they boost, smoking once a barrel has damaged them. One that's OUT is
// a scorched wreck on the verge, burning.
export function drawRacers(ctx, racers, map, playerZ, playerX, flames) {
  const now = performance.now();
  const list = racers.slice().sort((a, b) => b.z - a.z);
  const hw = 10 * SCALE / 2, hh = 15 * SCALE / 2;
  for (const r of list) {
    const p = project(map, playerZ, playerX, r);
    if (!p) continue;
    if (r.out) {
      drawShadowNN(ctx, r.sprite, p.sx - hw, p.sy - hh, SCALE);
      drawSpriteNN(ctx, r.sprite, p.sx - hw, p.sy - hh, SCALE);
      drawCharredNN(ctx, r.sprite, p.sx - hw, p.sy - hh, SCALE, 0.6);
      drawFlame(ctx, p.sx, p.sy - 1, now / 1000 + r.id);
      drawDamageSmoke(ctx, p.sx, p.sy - hh, now + r.id * 131, 2);
      continue;
    }
    // In the air (a ramp) it rises off its shadow and grows a little.
    const lift = airHeight(r), sc = airScale(r, SCALE);
    const aw = 10 * sc / 2, ah = 15 * sc / 2;
    // A GRUDGE: a steady chevron in its own colour over the roof.
    if (r.grudge) drawGrudgeMark(ctx, Math.round(p.sx), Math.round(p.sy - ah - lift) - 6, r.swatch);
    if (r.invuln > 0 && Math.floor(now / 60) % 2 === 0) continue;
    if (r.boost > 0 && flames) flames(ctx, p.sx, (p.sy + ah - lift) | 0, now + r.id * 97);
    drawShadowNN(ctx, r.sprite, p.sx - hw, p.sy - hh, SCALE);
    drawSpriteNN(ctx, r.sprite, p.sx - aw, p.sy - ah - lift, sc);
    if (r.damage) drawDamageSmoke(ctx, p.sx, p.sy - ah - lift, now + r.id * 131, r.damage);
  }
}

// Smoke off a damaged car: puffs pinned to the car, rising off the bonnet and
// trailing back over the roof and out past the tail, swelling as they thin
// out. They stay dark (the road is mid-grey: pale smoke vanishes on it).
// Pinned, so it adds no motion of its own to the screen. One barrel: a trail
// of 3 puffs; two or more: thick (5, bigger).
function drawDamageSmoke(ctx, sx, topY, t, level) {
  const heavy = level >= 2, n = heavy ? 5 : 3;
  for (let k = 0; k < n; k++) {
    const ph = (t / 800 + k / n) % 1;
    const size = 2 + Math.round(ph * (heavy ? 3 : 2));
    const x = Math.round(sx + Math.sin(t / 260 + k * 2.1) * (heavy ? 2 : 1.2));
    const shade = Math.round(24 + 30 * ph);
    ctx.fillStyle = `rgba(${shade},${shade},${shade + 4},${((heavy ? 0.9 : 0.75) * (1 - 0.75 * ph)).toFixed(3)})`;
    ctx.fillRect(x - (size >> 1), Math.round(topY + 3 + ph * 22), size, size);
  }
}

// The grudge mark: a 5-px chevron pointing down at the car, outlined, its tip
// white. Steady (no blink): it rides with the car, nothing more.
export function drawGrudgeMark(ctx, x, y, swatch) {
  rect(ctx, x - 3, y - 1, 7, 2, 0);
  rect(ctx, x - 2, y + 1, 5, 1, 0);
  rect(ctx, x - 1, y + 2, 3, 2, 0);
  rect(ctx, x - 2, y, 5, 1, swatch);
  rect(ctx, x - 1, y + 1, 3, 1, swatch);
  rect(ctx, x, y + 2, 1, 1, 1);
}

// Tail lamps after the night shade, the way drawPlayerLights does the player's.
// `k`: how strongly they glow (road.js lightsGlow): a halo round each tail
// lamp and a short throw of headlight up the road ahead.
export function drawRacerLights(ctx, racers, map, playerZ, playerX, lit, k = 1) {
  if (!lit) return;
  for (const r of racers) {
    if (r.out) continue;                       // a burnt-out wreck has no lights
    const p = project(map, playerZ, playerX, r);
    if (!p) continue;
    // Where drawRacers blitted it (lifted and grown in the air).
    const sc = airScale(r, SCALE), lw = Math.round(10 * sc);
    const sx = Math.round(p.sx - 10 * sc / 2), ly = Math.round(p.sy - 15 * sc / 2 - airHeight(r) + 13 * sc);
    headCone(ctx, sx + lw / 2, Math.round(p.sy - 15 * sc / 2 - airHeight(r)), lw / 2 - 1, -1, 9, 0.12 * k);
    glow(ctx, sx + 2, ly, 2, 2, paletteRGB(9), 0.3 * k);
    glow(ctx, sx + lw - 4, ly, 2, 2, paletteRGB(9), 0.3 * k);
    rect(ctx, sx + 2, ly, 2, 2, 9);
    rect(ctx, sx + lw - 4, ly, 2, 2, 9);
  }
}

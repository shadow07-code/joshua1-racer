// Continuous civilian traffic — the player weaves around it.
//
// Spawning is ROW-BASED: each row is a wave of cars across the 5 lanes with one
// designated GAP LANE that's always empty. Adjacent rows' gap lanes shift by at
// most ±1 lane, so the player can ALWAYS thread through with steering alone.
// Rarely (~5%) a "tough row" shifts the gap by 2, forcing the player to brake
// to find the gap.
import { PHYS, RACE, SPAWN } from "../config.js";
import { project, VIEW_AHEAD, lightsGlow } from "../road.js";
import { drawSpriteNN, drawShadowNN, drawTintNN, rect, glow, headCone, paletteRGB, HEADLIGHT_RGB } from "../render.js";
import { TRAFFIC_SKINS, ONCOMING_SKINS, oncomingSkin } from "../sprites.js";

const LANES = 5;
// Turn-signal colour: white (amber vanishes into a yellow car).
export const SIGNAL_IDX = 1;

// Drawn (and collision) half-sizes derived from the sprite size × its scale.
function skinHalfX(skin) { return skin.w * skin.scale / 2; }
function skinHalfZ(skin) { return skin.h * skin.scale / 2; }

// opts.rand: a seeded stream (seed.js) for the rows, or none for Math.random.
export function makeTrafficSystem(opts = {}) {
  return {
    rand: opts.rand || null,     // the daily's seeded stream (null = Math.random)
    rhythm: null,                // (z) -> { densityMul, rowGapZ } for a seeded road (main.js)
    list: [],
    nextRowZ: 80,
    lastGapLane: 2,              // start with center lane open
    lastShift: 0,                // last gap-lane shift direction (drives slalom zig-zags)
    phrase: null,                // current traffic PHRASE (set by the pattern director)
    rowGapZ: opts.rowGapZ || 34, // distance between rows in world meters
    densityMul: 1.0,             // current difficulty density (set by main.js)
    keep: 1,                     // fraction of a row's cars actually placed (< 1 = lighter traffic)
    passedCount: 0,
    rowsSpawned: 0,
    nextOncomingZ: null,         // z of the next wrong-way car (null until unlocked)
    oncomingNear: 0,             // metres to the nearest wrong-way car inside horn range (0 = none)
    oncomingNearX: 0,            // ...and its lateral position (pans the horn)
  };
}

// Every roll that shapes a row goes through here: the daily's seeded stream
// when there is one (the same road for everyone), Math.random otherwise.
const roll = (sys) => (sys.rand ? sys.rand() : Math.random());

function laneToX(laneIdx, halfRoad) {
  const laneW = (halfRoad * 2) / LANES;
  return -halfRoad + laneW * (laneIdx + 0.5);
}

const smooth = (u) => u * u * (3 - 2 * u);   // smoothstep on 0..1

// THE FLINCH: a car you have just shaved reacts like a startled driver, with a
// tap of the brakes (its brake lamps light) and a twitch of 1 px away from you,
// 2 px on a PERFECT, eased back over RACE.flinchSeconds. Drawn only: its lane,
// hitbox and speed are untouched, so it can't change a race.
function flinch(c, dir, px) {
  c.flinchT = RACE.flinchSeconds;
  c.flinchDir = dir || 1;
  c.flinchPx = px;
}
// The twitch in whole pixels: out fast (the first fifth), back slowly.
function flinchDx(c) {
  if (!(c.flinchT > 0)) return 0;
  const u = 1 - c.flinchT / RACE.flinchSeconds;
  const env = u < 0.2 ? u / 0.2 : (1 - u) / 0.8;
  return c.flinchDir * Math.round(c.flinchPx * env);
}

function pickSkin(sys) {
  return TRAFFIC_SKINS[Math.floor(roll(sys) * TRAFFIC_SKINS.length)];
}

// PATTERN DIRECTOR — instead of memoryless rows, traffic comes in short PHRASES
// with a deliberate shape, so weaving has RHYTHM (build → drop → release, like a
// good Mick Gordon track): SLALOM (zig-zag the gap — the core flowing carve),
// SWEEP (the gap walks steadily across the road), GAUNTLET (tight back-to-back
// sandwiches — the "drop"), BREATHER (open road — the release), and a rare TOUGH
// ±2 juke. Every phrase shifts the gap ≤1 lane/row (tough aside), so the road
// stays threadable with steering alone.
function pickPhrase(sys) {
  // The opening (traffic placed before GO) only ever weaves: no squeeze, no
  // juke, no gauntlet while the player is still finding their feet.
  if (sys.opening) {
    const r = roll(sys);
    if (r < 0.2) return { type: "breather", left: 1, dir: 1 };
    if (r < 0.55) return { type: "sweep", left: 2 + (roll(sys) * 2 | 0), dir: roll(sys) < 0.5 ? -1 : 1 };
    return { type: "slalom", left: 3 + (roll(sys) * 2 | 0), dir: 1 };
  }
  const dm = sys.densityMul || 1;
  const last = sys.phrase ? sys.phrase.type : "breather";
  // A gauntlet or a squeeze ("the drop") always resolves to air — a short
  // breather right after, so the pressure has somewhere to release.
  if (last === "gauntlet" || last === "closing") {
    return { type: "breather", left: 1 + (roll(sys) < 0.5 ? 1 : 0), dir: 1 };
  }
  const wG = Math.min(0.32, 0.08 + (dm - 1) * 0.5);   // gauntlets heat up with density
  const wC = RACE.closingRowChance;                   // the one-row squeeze
  // NOTE: these thresholds are CUMULATIVE — inserting or removing a phrase means
  // adjusting every line after it, or the later phrases silently starve.
  const r = roll(sys);
  if (r < 0.04)                  return { type: "tough",    left: 1, dir: roll(sys) < 0.5 ? -2 : 2 };
  // CLOSING: a single row where the flankers pinch the gap shut as you arrive —
  // commit early or bail to the escape lane. Always followed by a breather.
  if (r < 0.04 + wC)             return { type: "closing",  left: 1, dir: 1 };
  if (r < 0.04 + wC + wG)        return { type: "gauntlet", left: 3 + (roll(sys) * 3 | 0), dir: 1 };
  if (r < 0.20 + wC + wG)        return { type: "breather", left: 1 + (roll(sys) < 0.4 ? 1 : 0), dir: 1 };
  if (r < 0.46 + wC + wG)        return { type: "sweep",    left: 3 + (roll(sys) * 3 | 0), dir: roll(sys) < 0.5 ? -1 : 1 };
  return { type: "slalom", left: 4 + (roll(sys) * 4 | 0), dir: 1 };
}

// Generate one row of cars at sys.nextRowZ, leaving a gap lane (plus a flowing
// corridor) the player can thread, shaped by the current phrase.
function spawnRow(sys, map) {
  // A road with a RHYTHM (the daily) takes its density and spacing from where
  // the row is, not from when you get there: the same rows in the same places
  // for everyone, however fast they drive.
  if (sys.rhythm && !sys.opening) Object.assign(sys, sys.rhythm(sys.nextRowZ));
  const wide = sys.rowsSpawned < 2;              // the first two rows: one car each
  let ph = sys.phrase;
  if (wide) ph = { type: "breather", left: 1, dir: 1 };          // gentle opening
  else if (!ph || ph.left <= 0) ph = pickPhrase(sys);

  // Per-phrase gap-lane shift.
  let shift, threadRow = false, closingRow = false;
  if (ph.type === "slalom")        shift = sys.lastShift > 0 ? -1 : 1;      // zig-zag
  else if (ph.type === "sweep")    shift = ph.dir;                          // steady walk
  else if (ph.type === "gauntlet") { shift = sys.lastShift > 0 ? -1 : 1; threadRow = true; }
  else if (ph.type === "closing")  { shift = 0; closingRow = true; }        // squeeze in place
  else if (ph.type === "tough")    shift = ph.dir;                          // ±2 juke
  else                             shift = 0;                               // breather: hold

  let gap = sys.lastGapLane + shift;
  if (gap < 0) gap = 1;                        // bounce off the left edge
  else if (gap >= LANES) gap = LANES - 2;      // bounce off the right edge
  // Both squeeze types need a lane on EACH side of the gap to do the pinching.
  if (threadRow || closingRow) { if (gap <= 0) gap = 1; else if (gap >= LANES - 1) gap = LANES - 2; }
  const effShift = gap - sys.lastGapLane;
  if (ph.type === "sweep" && effShift === 0) ph.dir = -ph.dir;   // reverse a sweep at the wall
  if (effShift !== 0) sys.lastShift = effShift > 0 ? 1 : -1;
  sys.lastGapLane = gap;
  ph.left -= 1;
  sys.phrase = ph;

  // ── Which lanes get cars — the gap + a flowing corridor always stay open ──
  const dm = sys.densityMul || 1;
  let lanesToFill;
  if (threadRow) {
    // GAUNTLET: flank the gap on BOTH sides so threading it is a SANDWICH; a third
    // car two lanes off squeezes harder as density climbs.
    lanesToFill = [gap - 1, gap + 1].filter(l => l >= 0 && l < LANES);
    if (dm > RACE.density2CarFrom + 0.2) {
      const far = gap >= 2 ? gap - 2 : gap + 2;
      if (far >= 0 && far < LANES) lanesToFill.push(far);
    }
  } else if (closingRow) {
    // CLOSING: exactly the two flankers — they'll squeeze the gap shut when the
    // player gets close. Nothing else is placed, so the lanes beyond them stay
    // open as the bail-out (this is a timing test, never a dead end).
    lanesToFill = [gap - 1, gap + 1].filter(l => l >= 0 && l < LANES);
  } else if (ph.type === "breather") {
    // Open road — one distant car so it reads as a real exhale, not an empty void.
    const far = [];
    for (let i = 0; i < LANES; i++) if (Math.abs(i - gap) >= 2) far.push(i);
    lanesToFill = far.length ? [far[Math.floor(roll(sys) * far.length)]] : [];
  } else {
    // SLALOM / SWEEP / TOUGH: wall off every lane EXCEPT the gap and the lane the
    // weave is flowing into, so the open corridor hugs and moves with the gap — the
    // player has to carve the line, but the line is always open and readable.
    const flowDir = sys.lastShift >= 0 ? 1 : -1;
    const open = new Set([gap, gap + flowDir]);
    if (dm < 1.4) open.add(gap - flowDir);     // an extra open lane while it's still warming up
    lanesToFill = [];
    for (let i = 0; i < LANES; i++) if (!open.has(i)) lanesToFill.push(i);
  }

  // LIGHT TRAFFIC (a career race): each car of the row is only placed with
  // probability `keep`. Dropping cars can only open the road, so the gap lane
  // and every corridor stay exactly as threadable as before. A breather keeps
  // its one car (an exhale, not an empty void).
  if (sys.keep < 1 && ph.type !== "breather") lanesToFill = lanesToFill.filter(() => roll(sys) < sys.keep);

  // Wall cars hold their lane (clean, readable weave); only the lone breather car
  // is likely to drift. Gauntlet + closing flanks never take a RANDOM drift
  // (closing cars get their scripted squeeze below instead).
  const driftChance = (threadRow || closingRow) ? 0 : (ph.type === "breather" ? 0.6 : 0.22);
  const gapX = laneToX(gap, map.roadHalfWidth);

  for (const lane of lanesToFill) {
    const skin = pickSkin(sys);
    const x = laneToX(lane, map.roadHalfWidth);
    const jitter = (roll(sys) - 0.5) * 4; // small z stagger inside a row
    const speed = PHYS.cruiseSpeed * (skin.speedMul + (roll(sys) * 0.08 - 0.02)) * (sys.opening ? SPAWN.openingPace : 1);
    // A lane change is decided AT SPAWN — no random mid-screen swerves. Some
    // cars change one lane left or right; the rest hold their lane. A changing
    // car SIGNALS like a real driver: its amber turn indicator blinks for a
    // short lead-in (signalT) before it moves, and keeps blinking until it has
    // settled in the new lane.
    // Thread-row flank cars never drift — keeps the split gap open + readable.
    let drift = roll(sys) < driftChance ? (roll(sys) < 0.5 ? -1 : 1) : 0;
    // Keep the threadable GAP wide enough to drive through: a car sitting right
    // beside the open gap lane must never drift INTO it (that would pinch the
    // line). If its random drift points at the gap, zero it — it just holds its
    // lane, so the gap stays a full lane wide for the (now slightly bigger) car.
    if (drift && Math.abs(lane - gap) === 1 && drift === (gap > lane ? 1 : -1)) {
      drift = 0;
    }
    // A lane change is ONE lane (see updateTraffic), so a car in an edge lane
    // signalling toward the verge has nowhere to go: it just holds its lane.
    if (lane + drift < 0 || lane + drift >= LANES) drift = 0;
    sys.list.push({
      skin,
      z: sys.nextRowZ + jitter,
      x,
      laneIdx: lane,
      laneTo: lane + drift,                            // the ONE lane it changes into
      lcT: 0,                                          // seconds into that lane change
      speed,
      cruise: speed,                                   // preferred speed to recover to
      passed: false,
      nearMissed: false,
      driftVx: 0,                                      // engages after the lead-in
      pendingDriftVx: drift * (6 + roll(sys) * 5),     // lane-change rate, px/s (sets its duration)
      signalT: drift ? 0.7 + roll(sys) * 0.8 : 0,      // blink-before-merge lead-in (s)
      sigPhase: roll(sys) * 560,                       // unsynced blinker phase (ms)
      // CLOSING flankers: hold station, then squeeze toward the gap once the
      // player is inside RACE.closingTriggerZ (see updateTraffic). Blinkers run
      // the whole time so the intent is telegraphed from a long way out.
      closingVx: closingRow ? (x < gapX ? RACE.closingRate : -RACE.closingRate) : 0,
      // Stop a half-car short of the lane centre, so a fully-shut squeeze reads
      // as two cars edge-to-edge (never overlapping sprites). The remaining gap
      // is narrower than the player, so arriving late genuinely means bailing.
      closingLimit: closingRow ? gapX + (x < gapX ? -skinHalfX(skin) : skinHalfX(skin)) : gapX,
    });
  }

  // Advance to next row position with a small spacing jitter.
  sys.nextRowZ += sys.rowGapZ + (roll(sys) * 6 - 3);
  sys.rowsSpawned++;
}

// ── WRONG-WAY CAR ── A lone vehicle coming the other way. It closes at roughly
// double the rate of overtaken traffic, so it has to be spotted and planned for
// EARLY — the one threat that can genuinely corner a good driver. Kept fair by
// construction: it spawns at least 2 lanes clear of the current racing line, it
// never drifts, and it's a single car in one lane out of five.
function spawnOncoming(sys, map, playerZ) {
  // Pick a lane well away from the line the player is currently threading.
  const cands = [];
  for (let l = 0; l < LANES; l++) if (Math.abs(l - sys.lastGapLane) >= 2) cands.push(l);
  if (!cands.length) return;                       // nowhere safe — skip this one
  const lane = cands[Math.floor(roll(sys) * cands.length)];
  const skin = ONCOMING_SKINS[Math.floor(roll(sys) * ONCOMING_SKINS.length)];
  sys.list.push({
    skin: oncomingSkin(skin),
    z: sys.nextOncomingZ,
    x: laneToX(lane, map.roadHalfWidth),
    laneIdx: lane,
    speed: -PHYS.cruiseSpeed * RACE.oncomingSpeedMul,   // NEGATIVE = toward the player
    cruise: null,                                        // never eases back up
    oncoming: true,
    passed: false,
    nearMissed: false,
    driftVx: 0,
    pendingDriftVx: 0,
    signalT: 0,
    sigPhase: roll(sys) * 560,
    closingVx: 0,
  });
  sys.nextOncomingZ += RACE.oncomingSpacingMin +
    roll(sys) * (RACE.oncomingSpacingMax - RACE.oncomingSpacingMin);
}

// CRASH RECOVERY — the breather a crash asks for (main.js takeHit) only helps if
// it arrives while the player is regathering. But rows are spawned ~220 m ahead,
// so it used to reach the player 6-8 s after the crash — AFTER the 1.5 s of
// invulnerability, through the busiest stretch (measured: 2.2 cars/s at 3-6 s).
// Everything past the horizon has never been drawn (project() culls beyond
// VIEW_AHEAD), so those rows are quietly withdrawn and the spawn cursor pulled
// back to the horizon: the breather now starts right there. Wrong-way cars keep
// their own schedule and are left alone.
export function pullSpawnToHorizon(sys, playerZ) {
  const edge = playerZ + VIEW_AHEAD + 2;
  if (sys.nextRowZ <= edge) return;
  sys.list = sys.list.filter((c) => c.oncoming || c.smashed || c.z <= edge);
  sys.nextRowZ = edge;
}

// Initial wave so the road is busy at race start. Does NOT mark anything as passed.
// This is THE OPENING (see SPAWN.openingPace): closer, a little tighter, slow,
// and always gentle, so the first overtakes arrive within seconds of GO.
export function prepopulateTraffic(sys, map, distance = 600) {
  const gap = sys.rowGapZ;
  sys.opening = true;
  sys.nextRowZ = SPAWN.openingFirstRowZ;
  sys.rowGapZ = SPAWN.openingRowGap;
  while (sys.nextRowZ < distance) {
    spawnRow(sys, map);
  }
  sys.opening = false;
  sys.rowGapZ = gap;
}

// Merge safety check: is another car occupying (or nearly occupying) the space
// this car is drifting toward? Blocked drivers HOLD their lane — blinker still
// going — and resume the merge once the gap is clear. This is what keeps
// traffic from ever steering into each other (no snap-apart correction needed).
//
// MIRROR CHECK: the player counts too. A driver who can see you alongside, in
// the lane they want, doesn't pull into your door; they wait, blinker on, and
// go once you're past. It is the same test the cars get, so it only bites when
// you are genuinely beside the car: a car that started over well ahead of you
// still holds its line half across the seam, and you still have to go round.
function driftBlocked(cars, c, pl = null) {
  const dir = c.driftVx > 0 ? 1 : -1;
  const cHx = skinHalfX(c.skin), cHz = skinHalfZ(c.skin);
  if (pl && Math.abs(pl.z - c.z) < cHz + PHYS.carHalfHeight + 6) {
    const dx = (pl.x - c.x) * dir;
    if (dx > 0 && dx < cHx + PHYS.carHalfWidth + 8) return true;
  }
  for (const o of cars) {
    if (o === c || o.smashed || o.oncoming) continue;   // wrong-way cars flash past — don't wait on them
    if (Math.abs(o.z - c.z) >= cHz + skinHalfZ(o.skin) + 6) continue; // not alongside
    const dx = (o.x - c.x) * dir;                  // lateral distance, drift-signed
    if (dx <= 0) continue;                         // on the other side — irrelevant
    if (dx < cHx + skinHalfX(o.skin) + 8) return true;  // gap's taken — wait
  }
  return false;
}

// Knock a car off the road — used by the clear-ahead grace window below. The
// car flings sideways (away from `fromX`) and tumbles back, stops
// driving, and no longer collides.
export function smashCar(c, fromX = 0) {
  if (c.smashed) return;
  c.smashed = true;
  const dir = c.x >= fromX ? 1 : -1;
  c.vx = dir * (140 + Math.random() * 70);
  c.vz = -(20 + Math.random() * 25);
}

// CONTACT — the civilian the player crashes into reacts instead of shrugging
// the hit off: it is jolted sideways AWAY from the player (`dir`), eased out in
// updateTraffic like the player's own shove, and — when rear-ended — punted
// forward, easing back to cruise (resolveTrafficSeparation). A wrong-way car
// hit head-on only takes the sideways jolt.
export function knockCar(c, dir, fromBehind) {
  if (!c || c.smashed) return;
  c.knock = dir * RACE.crashKnockPx;
  if (fromBehind && !c.oncoming) c.speed += RACE.crashKnockSpeed;
}

export function updateTraffic(sys, dt, playerZ, map, cbs, clearAheadDist = 0, allowOncoming = false) {
  // Spawn ahead so the road is always populated up to ~220m ahead. During a
  // clear-ahead grace window (clearAheadDist > 0; nothing asks for one since the
  // rampage went), push the spawn cursor past the cleared zone so no fresh cars
  // appear in the player's path.
  const ahead = playerZ + 220;
  if (clearAheadDist > 0 && sys.nextRowZ < playerZ + clearAheadDist) {
    sys.nextRowZ = playerZ + clearAheadDist;
  }
  while (sys.nextRowZ < ahead) {
    spawnRow(sys, map);
  }

  // ── Wrong-way traffic ── Unlocked once the run has real pace (main.js gates on
  // km/h). The first one is scheduled a comfortable distance out so it never
  // ambushes the player the instant it unlocks.
  if (allowOncoming) {
    if (sys.nextOncomingZ == null) {
      sys.nextOncomingZ = playerZ + 260 + roll(sys) * 200;
    }
    while (sys.nextOncomingZ < ahead) {
      if (clearAheadDist > 0 && sys.nextOncomingZ < playerZ + clearAheadDist) {
        sys.nextOncomingZ = playerZ + clearAheadDist;   // respect the grace window
      }
      spawnOncoming(sys, map, playerZ);
    }
  }

  // Grace window: fling any car that's in the near-ahead corridor off the road so
  // the path in front of the player stays clear for a moment.
  if (clearAheadDist > 0) {
    for (const c of sys.list) {
      if (!c.smashed && c.z > playerZ + 2 && c.z < playerZ + clearAheadDist) {
        smashCar(c, 0);   // fling toward the nearest edge
      }
    }
  }

  const halfRoad = map.roadHalfWidth;
  const laneW = (halfRoad * 2) / LANES;
  const playerX = cbs?.playerX;       // undefined when there's no player (probes)
  let nearDist = 0;                   // nearest wrong-way car inside horn range (metres)
  for (const c of sys.list) {
    // Smashed cars are knocked off the road: they tumble sideways/back and no
    // longer drive, change lanes, get "passed", or collide.
    if (c.smashed) {
      c.x += c.vx * dt;
      c.z += c.vz * dt;
      continue;
    }
    c.z += c.speed * dt;
    if (c.flinchT > 0) c.flinchT = Math.max(0, c.flinchT - dt);
    if (c.nmFlash > 0) c.nmFlash = Math.max(0, c.nmFlash - dt);

    // CONTACT jolt (see knockCar) — eased out, never off the tarmac.
    if (c.knock) {
      const step = c.knock * Math.min(1, dt * 12);
      c.x = Math.max(-(halfRoad - 6), Math.min(halfRoad - 6, c.x + step));
      c.knock -= step;
      if (Math.abs(c.knock) < 0.05) c.knock = 0;
    }

    // Wrong-way car: note the nearest one still ahead and inside horn range, so
    // main.js can blare the horn once as it bears down (no HUD warning at all —
    // it's meant to ambush).
    if (c.oncoming) {
      const d = c.z - playerZ;
      if (d > 0 && d < RACE.oncomingHornDist && (nearDist === 0 || d < nearDist)) { nearDist = d; sys.oncomingNearX = c.x; }
    }

    // ── CLOSING squeeze ── The flankers hold station until the player is inside
    // the trigger distance, then pinch toward the gap. Because it only engages
    // late, the player can always SEE it start and choose: commit through, or
    // bail to the open lane beyond. Stops at the lane centre so the pair can
    // never overlap each other.
    if (c.closingVx) {
      const d = c.z - playerZ;
      if (d > 0 && d < RACE.closingTriggerZ) {
        const nx = c.x + c.closingVx * dt;
        const past = c.closingVx > 0 ? (nx >= c.closingLimit) : (nx <= c.closingLimit);
        c.x = past ? c.closingLimit : nx;
        if (past) c.closingVx = 0;
      }
    }

    // Signal lead-in: the indicator blinks for a moment BEFORE the drift
    // engages (telegraphing the merge), then the car starts tracking.
    if (c.signalT > 0) {
      c.signalT -= dt;
      if (c.signalT <= 0) c.driftVx = c.pendingDriftVx;
    }

    // ── LANE CHANGE (assigned at spawn, engaged after the signal) ──
    // ONE lane, the way a real driver does it: ease out of the lane, cross the
    // seam, settle exactly on the next lane's centre, indicator off. It used to
    // slide across the road at a constant rate until it hit the verge, which
    // read as a drunk driver and left the car straddling seams for seconds;
    // now you can see where it is going and where it will stop. A change takes
    // as long as the old drift took to cross one lane (a lane width at the
    // car's drift rate), on a smoothstep, so it starts and ends gently. It
    // WAITS (blinker on) whenever the space it is moving into is taken, by
    // another car or by you (the mirror check in driftBlocked).
    if (c.driftVx && !driftBlocked(sys.list, c, playerX == null ? null : { x: playerX, z: playerZ })) {
      const from = c.laneIdx, to = c.laneTo ?? Math.max(0, Math.min(LANES - 1, from + Math.sign(c.driftVx)));
      if (to === from) c.driftVx = 0;
      else {
        const dur = laneW / Math.abs(c.driftVx);
        const t0 = c.lcT || 0, t1 = Math.min(dur, t0 + dt);
        // Moved by the eased DELTA, so a crash jolt (knock) on top survives.
        c.x += (laneToX(to, halfRoad) - laneToX(from, halfRoad)) * (smooth(t1 / dur) - smooth(t0 / dur));
        c.lcT = t1;
        if (t1 >= dur) { c.driftVx = 0; c.laneIdx = to; c.lcT = 0; }
        const lim = halfRoad - 6;
        c.x = Math.max(-lim, Math.min(lim, c.x));
      }
    }

    if (!c.passed && c.z < playerZ - 4) {
      c.passed = true;
      sys.passedCount++;
      // SANDWICH: did the player split a tight 2-car gap? Look for a second live
      // car at nearly the same z, on the OPPOSITE side of the car, within a
      // narrow combined gap. Mark both so the pair only scores the bonus once.
      let sandwich = false;
      if (!c.sandwichCounted) {
        const px = cbs?.playerX ?? 0;
        for (const o of sys.list) {
          if (o === c || o.smashed || o.sandwichCounted) continue;
          if (Math.abs(o.z - c.z) > 12) continue;
          if ((o.x - px) * (c.x - px) < 0 && Math.abs(o.x - c.x) < RACE.sandwichDetectPx) {
            sandwich = true; c.sandwichCounted = true; o.sandwichCounted = true; break;
          }
        }
      }
      cbs?.onPassed?.(sandwich);
    }
    // ── NEAR MISS — judged ONCE, as the car leaves the stretch where the two
    // could touch lengthwise, on the CLOSEST it came while alongside. It used to
    // read one arbitrary frame and measure centre-to-centre, which went wrong
    // both ways: the hitbox is narrower than that measure assumed, so the best
    // shave that doesn't crash topped out at tightness 0.57 and PERFECT! (0.6)
    // could only fire while invulnerable — ghosting THROUGH a car — and the car
    // you had just crashed into scored as a near miss too (40 crashes in 48).
    // Contact (daylight < 0) now never counts. Nor does a car you pass in the
    // air off a ramp: nothing on the road can touch you there, so nothing is
    // near (what you clear counts toward BIG AIR! instead).
    if (!c.nearMissed) {
      const dz = c.z - playerZ;
      const zone = shaveZoneZ(c);
      if (dz > -zone && dz < zone && cbs?.playerAir) {
        c.nearMissed = true;
      } else if (dz > -zone && dz < zone) {
        const dx = Math.abs(c.x - (cbs?.playerX ?? 0));
        if (c.minDx == null || dx < c.minDx) c.minDx = dx;
      } else if (dz <= -zone && c.minDx != null) {
        c.nearMissed = true;
        const daylight = c.minDx - shaveEdgeX(c);        // px between the hitboxes
        if (daylight >= 0 && c.minDx < 18) {
          // Score precision keeps its old scale (centre distance over 18 px), so
          // the leaderboard stays comparable; `daylight` drives how it FEELS.
          const tightness = Math.max(0, Math.min(1, 1 - c.minDx / 18));
          const side = Math.sign(c.x - (cbs?.playerX ?? 0));
          cbs?.onNearMiss?.(tightness, daylight, side);
          if (daylight <= RACE.shaveWhooshPx) flinch(c, side, daylight <= RACE.shavePerfectPx ? 2 : 1);
          c.nmFlash = daylight <= RACE.shavePerfectPx ? NM_FLASH_PERFECT_S : NM_FLASH_S;   // (drawNearMissFlash)
        }
      }
    }
  }

  sys.oncomingNear = nearDist;

  // Keep traffic from stacking: cars follow (slow for) the car ahead in their
  // lane and never overlap it — except for a rare bump.
  resolveTrafficSeparation(sys, dt);

  // Keep cars in the list until they've fully slid off the bottom edge (they used
  // to be culled at -30, popping out of view just below the player). -50 lets them
  // scroll all the way past.
  sys.list = sys.list.filter(c => c.z > playerZ - 50);
}

// Traffic-vs-traffic car-following. Each car watches the nearest in-lane car
// ahead: it BRAKES smoothly (harder the closer it gets) through a follow zone
// so it settles behind the leader without ever touching it — no position
// snapping, no teleports. With the lane clear again it eases back up to its
// preferred cruise speed.
function resolveTrafficSeparation(sys, dt) {
  const cars = sys.list;
  cars.sort((a, b) => a.z - b.z);   // rear → front
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    if (c.smashed || c.oncoming) continue;                  // off-road / wrong-way: ignore
    let leader = null, gap = 0, minGap = 0;
    for (let j = i + 1; j < cars.length; j++) {
      const o = cars[j];
      if (o.smashed || o.oncoming) continue;                // never "follow" a wrong-way car
      const dz = o.z - c.z;
      if (dz > 45) break;                                   // nothing close ahead
      const latClear = skinHalfX(c.skin) + skinHalfX(o.skin) + 1.5;
      if (Math.abs(o.x - c.x) >= latClear) continue;        // different lane — ignore
      leader = o; gap = dz;
      minGap = (skinHalfZ(c.skin) + skinHalfZ(o.skin)) * 0.95;
      break;                                                // only the nearest matters
    }
    const followGap = minGap + 10;                          // braking starts 10m out
    if (leader && gap < followGap) {
      if (c.speed > leader.speed) {
        // Ease toward the leader's speed, harder the deeper into the zone.
        const urgency = Math.min(1, (followGap - gap) / 10);
        c.speed += (leader.speed - c.speed) * Math.min(1, dt * (2 + 8 * urgency));
      }
      if (gap < minGap) {
        // Contact imminent (e.g. the leader braked hard): match speed and ease
        // apart at a gentle visible rate instead of snapping positions.
        if (c.speed > leader.speed) c.speed = leader.speed;
        c.z -= Math.min(minGap - gap, 18 * dt);
      }
    } else if (c.cruise != null && c.speed < c.cruise) {
      c.speed = Math.min(c.cruise, c.speed + 6 * dt);       // lane clear — pick back up
    } else if (c.cruise != null && c.speed > c.cruise) {
      c.speed = Math.max(c.cruise, c.speed - 4 * dt);       // punted by a crash — settle back
    }
  }
}

export function drawTraffic(ctx, sys, map, playerZ, playerX) {
  const drawList = sys.list.slice().sort((a, b) => b.z - a.z);
  const tNow = performance.now();
  for (const c of drawList) {
    const p = project(map, playerZ, playerX, c);
    if (!p) continue;
    const hx = skinHalfX(c.skin), hz = skinHalfZ(c.skin);
    const sx = p.sx + flinchDx(c);           // the car's screen x, with any flinch
    // Smashed cars lean into their skid; everyone else draws straight (lateral
    // intent is telegraphed by the turn-signal blinker below, not a lean).
    const spr = c.smashed && c.vx > 0 ? (c.skin.sprR || c.skin.spr)
              : c.smashed && c.vx < 0 ? (c.skin.sprL || c.skin.spr)
              : c.skin.spr;
    // Its own silhouette as a cast shadow (render.js SUN), then the car.
    drawShadowNN(ctx, spr, sx - hx, p.sy - hz, c.skin.scale);
    drawSpriteNN(ctx, spr, sx - hx, p.sy - hz, c.skin.scale);
    // WRONG-WAY: twin headlights blazing at the camera + a blinking hazard bar,
    // so an approaching car is unmistakable long before it arrives. The sprite is
    // already flipped, so its lights lead — this just makes them glow.
    if (c.oncoming && !c.smashed) {
      const sx0 = Math.round(sx - hx), sy0 = Math.round(p.sy + hz) - 2;
      rect(ctx, sx0 + 1, sy0, 2, 2, 1);                     // white headlights
      rect(ctx, sx0 + c.skin.w - 3, sy0, 2, 2, 1);
      if (Math.floor((tNow + (c.sigPhase || 0)) / 200) % 2 === 0) {
        rect(ctx, sx0 + 1, sy0 - 2, c.skin.w - 2, 1, 9);    // orange hazard flash
      }
    }
    // ── BRAKE LIGHTS ── resolveTrafficSeparation() already makes a car ease off
    // when it closes on the one ahead, and that was completely invisible: a car
    // shedding speed in your lane closes on YOU much faster than one at cruise,
    // and there was no way to see it coming. Now it lights up, day or night.
    // Bright red (6) rather than the taillight orange (9) the sprite already
    // carries, so "braking" is a different colour from "tail lamp on". A car
    // flinching from a shave taps its brakes too.
    if (!c.smashed && !c.oncoming && c.cruise != null && (c.speed < c.cruise * 0.90 || c.flinchT > 0)) {
      const bx = Math.round(sx - hx), by = Math.round(p.sy - hz) + c.skin.tailRow;
      rect(ctx, bx + 1, by, 2, 2, 6);
      rect(ctx, bx + c.skin.w - 3, by, 2, 2, 6);
    }
    // Turn-signal indicator — a bright WHITE corner light over the taillight on
    // (white, not amber: amber disappears into a yellow car)
    // the side the car is merging toward, blinking through the lead-in AND the
    // drift itself. Per-car phase offset so the road never flashes in unison.
    // Anchored with the SAME rounding as the sprite blit so it pins exactly to
    // the taillight + outline columns at any fractional screen position.
    if (!c.smashed) {
      // A CLOSING flanker signals from spawn (its squeeze is scripted), so the
      // pinch is telegraphed the whole way in — the timing test stays fair.
      const sig = c.closingVx ? Math.sign(c.closingVx)
                : c.signalT > 0 ? Math.sign(c.pendingDriftVx || 0)
                : Math.sign(c.driftVx || 0);
      if (sig && Math.floor((tNow + (c.sigPhase || 0)) / 280) % 2 === 0) {
        const sx0 = Math.round(sx - hx), sy0 = Math.round(p.sy - hz);
        rect(ctx, sx0 + (sig > 0 ? c.skin.w - 3 : 1), sy0 + c.skin.tailRow, 2, 2, SIGNAL_IDX);
      }
    }
  }
}

// ── NEAR-MISS FLASH ── A car you've just shaved flashes white for a moment
// (a PERFECT shave a little longer), fading out: its silhouette laid over it,
// on the car as it twitches. Drawn after the night shade, so it reads at night.
export const NM_FLASH_S = 0.15, NM_FLASH_PERFECT_S = 0.22, NM_FLASH_ALPHA = 0.75;
export function drawNearMissFlash(ctx, sys, map, playerZ, playerX) {
  for (const c of sys.list) {
    if (!(c.nmFlash > 0) || c.smashed) continue;
    const p = project(map, playerZ, playerX, c);
    if (!p) continue;
    const hx = skinHalfX(c.skin), hz = skinHalfZ(c.skin);
    drawTintNN(ctx, c.skin.spr, p.sx + flinchDx(c) - hx, p.sy - hz, c.skin.scale, 1, NM_FLASH_ALPHA * Math.min(1, c.nmFlash / NM_FLASH_S));
  }
}

// ── NIGHT LIGHTS ────────────────────────────────────────────────────────────
// Drawn AFTER the night shade (see drawWorld), so lamps punch THROUGH the dark
// instead of being dimmed by it — a light the darkness dims isn't a light.
//
// Every car switches its lamps on at its OWN moment, spread over ~1 s after the
// player's headlights click on (and off again the same way at dawn) — the road
// comes alive light by light rather than flipping in unison. The delay is
// derived from the car's existing random blinker phase, so it costs nothing.
function lampDelay(c) { return 0.15 + ((c.sigPhase || 0) / 560) * 0.95; }
function lampLit(ns, c) {
  const d = lampDelay(c);
  return ns.on ? ns.since >= d : ns.since < d;
}
//
// After dark they GLOW too (render.js), coming up with the night: a halo round
// every lamp, and each car's headlights throw a short warm wash up the road
// ahead of it (a wrong-way car's comes down the road at you).
export function drawNightLights(ctx, sys, map, playerZ, playerX, ns) {
  if (!ns || !(ns.dark > 0.2)) return;       // not dark enough for lamps to show
  const bright = ns.dark > 0.6;              // properly dark: lamps bloom
  const k = lightsGlow(ns);
  for (const c of sys.list) {
    if (c.smashed) continue;                 // off the road, engine dead
    const lit = lampLit(ns, c);
    // Brake lights work whether or not the lamps are on — and they are drawn
    // here too, because this pass paints after the shade and would otherwise
    // leave the day-time brake lights (drawn before it) dimmed to nothing.
    const braking = !c.oncoming && c.cruise != null && (c.speed < c.cruise * 0.90 || c.flinchT > 0);
    if (!lit && !braking) continue;
    const p = project(map, playerZ, playerX, c);
    if (!p) continue;
    const hx = skinHalfX(c.skin), hz = skinHalfZ(c.skin);
    const sx0 = Math.round(p.sx + flinchDx(c) - hx);
    if (c.oncoming) {
      // Wrong-way: full-beam headlights straight at the camera. Same anchor the
      // day-time pair uses in drawTraffic, so they sit on the sprite's lights.
      const ly = Math.round(p.sy + hz) - 2;
      headCone(ctx, sx0 + c.skin.w / 2, ly + 1, c.skin.w / 2 - 1, 1, 12, 0.16 * k);
      glow(ctx, sx0 + 1, ly, 2, 2, HEADLIGHT_RGB, 0.45 * k);
      glow(ctx, sx0 + c.skin.w - 3, ly, 2, 2, HEADLIGHT_RGB, 0.45 * k);
      rect(ctx, sx0 + 1, ly, 2, 2, 1);                        // white cores
      rect(ctx, sx0 + c.skin.w - 3, ly, 2, 2, 1);
      if (bright) {                                           // warm spill either side
        rect(ctx, sx0, ly, 1, 2, 5);
        rect(ctx, sx0 + c.skin.w - 1, ly, 1, 2, 5);
      }
      continue;
    }
    const lampIdx = braking ? 6 : 9;                          // brake red / tail orange
    const ly = Math.round(p.sy - hz) + c.skin.tailRow;
    if (lit) headCone(ctx, sx0 + c.skin.w / 2, Math.round(p.sy - hz), c.skin.w / 2 - 1, -1, 9, 0.12 * k);
    const halo = (braking ? 0.4 : 0.3) * k, rgb = paletteRGB(lampIdx);
    glow(ctx, sx0 + 1, ly, 2, 2, rgb, halo);
    glow(ctx, sx0 + c.skin.w - 3, ly, 2, 2, rgb, halo);
    rect(ctx, sx0 + 1, ly, 2, 2, lampIdx);
    rect(ctx, sx0 + c.skin.w - 3, ly, 2, 2, lampIdx);
    if (bright && !braking) {                                 // hot filament core
      rect(ctx, sx0 + 1, ly, 1, 1, 5);
      rect(ctx, sx0 + c.skin.w - 3, ly, 1, 1, 5);
    }
  }
}

// Player-vs-traffic collision is EVASION-FRIENDLY: every vehicle's collidable
// size is 15% smaller than its sprite (HIT_SCALE — sprites stay native-res crisp;
// fractional sprite scaling is the known art-muddying regression), box factors snug
// — especially longitudinally (0.34, was 0.42), so a car closing on a vehicle's
// rear bumper has visibly more room to swerve out before the hit registers.
// Clipping a corner reads as a great dodge, not a cheap death.
const HIT_SCALE = 0.85;
// The same geometry checkTrafficHit() uses, for judging near misses: how far
// apart lengthwise the two can touch, and the centre distance at which the
// hitboxes meet side by side.
function shaveZoneZ(c) { return PHYS.carHalfHeight * 0.5 + skinHalfZ(c.skin) * HIT_SCALE * 0.34; }
function shaveEdgeX(c) { return PHYS.carHalfWidth + skinHalfX(c.skin) * HIT_SCALE * 0.70; }
// A car's collidable half sizes (checkTrafficHit's box), for whatever needs to
// know where it can be touched: a jump coming down (carryOver, ramps.js).
export const hitHalfX = (c) => skinHalfX(c.skin) * HIT_SCALE * 0.70;
export const hitHalfZ = (c) => skinHalfZ(c.skin) * HIT_SCALE * 0.34;
export function checkTrafficHit(sys, box) {
  for (const c of sys.list) {
    if (c.smashed) continue;                 // already knocked off the road
    const hx = hitHalfX(c), hz = hitHalfZ(c);
    if (box.x1 < c.x + hx && box.x2 > c.x - hx && box.z1 < c.z + hz && box.z2 > c.z - hz) return c;
  }
  return null;
}

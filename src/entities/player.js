// Player car — auto gas from a standing start, slipstream, nitrous, steer, slip.
import { PHYS, RACE, PLAYER_Y, W } from "../config.js";
import { drawSpriteNN, drawShadowNN, drawTintNN, rect, glow, paletteRGB } from "../render.js";
import { roadCenterX, headlightsLit, lightsGlow } from "../road.js";
import { selectedSprite } from "../garage.js";
import { carAccel } from "./racers.js";
import { airHeight, airScale } from "./ramps.js";

// Player car scale. Nudged to 1.05 (+5%) per request so the Ferrari reads a
// touch larger on screen. This is a small UPSCALE via nearest-neighbour
// (smoothing off in drawSpriteNN) — it stays sharp (no blur); the only cost is
// one duplicated pixel row/column. NOTE: the old muddy regression was a 0.8
// DOWNSCALE (which dropped pixels) — this is the opposite and keeps the art crisp.
const PLAYER_SCALE = 1.05;

export function makePlayer() {
  return {
    z: 0,            // world distance traveled (meters) — 0 is your grid slot
    x: 0,            // lateral offset from road center (pixels)
    speed: 0,        // a race starts at a standstill on the grid
    boost: 0,        // seconds of a FULL BLAST remaining (speed only)
    blast: false,    // that boost is the full-tank blast (blastFactor)
    nitroHold: false,// both sides held, burning the tank this frame (main.js)
    _both: false,    // both sides were held last frame (steer-ease exit)
    nitro: 0,        // the nitro bar, 0..1 (fills from near misses + the slipstream)
    draft: 0,        // slipstream strength this frame, 0..1 (set by main.js)
    sling: 0,        // seconds of a SLINGSHOT left (pulled out of a tow: racers.updateSling)
    towT: 0, towOf: null, towX: 0, towOX: 0,   // the wake you're in, and for how long
    launchKick: 0,   // a PERFECT START tapped before GO: the speed you leave the line at
    bog: 0,          // seconds left of a jump start's bog
    rolling: false,  // off the grid (from then on there's a crawl minimum)
    isPlayer: true,  // racers.js shoves you through `bounce`, a rival through `knock`
    finished: false, finishTime: 0,
    slip: 0,         // seconds of slip remaining (reverses steering)
    edgeContact: 0,  // which fence the car is currently against (-1/0/+1)
    bounce: 0,       // remaining inward rubber-fence rebound (px)
    multiplier: 1,
    multTime: 0,
    lastSpeedTier: 0,
    invuln: 0,
    raceTime: 0,     // seconds since GO
    lives: RACE.startLives,   // 3 crashes into traffic and your race is over (DNF)
    steerVis: 0,     // raw steer this frame (drives the lean sprite)
    steerEased: 0,   // eased effective steer (gentle from rest, snappy on release/reverse)
    _wasBraking: false,
  };
}

export function updatePlayer(p, dt, input, map, callbacks) {
  p.raceTime += dt;

  // Target speed: top speed, lifted a little by the slipstream (p.draft, set by
  // main.js), a lot by nitrous (p.boost seconds left), or for a moment by a
  // SLINGSHOT out of a tow (p.sling, never on top of nitro). Off the line the car
  // pulls hard and tails off toward the top (carAccel — the rivals use the same
  // curve); above the target (a boost just ended, a bump punted it) it eases
  // back down on drag rather than snapping.
  let target = PHYS.maxSpeed * (1 + RACE.draftSpeedBonus * (p.draft || 0));
  const boosting = p.boost > 0 || p.nitroHold;
  if (p.boost > 0) {
    target *= p.blast ? RACE.blastFactor : PHYS.boostFactor;
    p.boost = Math.max(0, p.boost - dt);
    if (p.boost === 0) p.blast = false;
  } else if (p.nitroHold) {
    target *= PHYS.boostFactor;
  } else if (p.sling > 0) {
    target *= 1 + RACE.slingBonus;
  }
  // A jump start bogs the car off the line (main.js watchStart).
  let accel = carAccel(p.speed, PHYS.maxSpeed, boosting || p.sling > 0);
  if (p.bog > 0) { accel *= RACE.startBogAccel; p.bog = Math.max(0, p.bog - dt); }
  if (p.speed < target) {
    p.speed = Math.min(target, p.speed + accel * dt);
  } else if (p.speed > target) {
    p.speed = Math.max(target, p.speed - PHYS.drag * dt);
  }
  // Off the grid from a standstill, like everyone else; once rolling, never
  // fully stopped again (a slow crawl minimum).
  if (p.speed >= 4) p.rolling = true;
  else if (p.rolling) p.speed = 4;

  // Threshold-crossing accent.
  const tier =
    p.speed >= PHYS.cruiseSpeed * 1.3 ? 2 :
    p.speed >= PHYS.cruiseSpeed * 0.85 ? 1 : 0;
  if (tier > p.lastSpeedTier && callbacks?.onAccelAccent) callbacks.onAccelAccent();
  p.lastSpeedTier = tier;

  // Steering — speed-scaled so high-speed turns are less twitchy.
  let steer = input.steer;
  if (p.slip > 0) {
    steer = -steer;
    p.slip = Math.max(0, p.slip - dt);
  }
  p.steerVis = steer;   // raw direction drives the lean sprite (instant, crisp)

  // Ease the EFFECTIVE steer in from rest so a light touch makes a small, smooth
  // cut — but snap fast when releasing or flicking the other way so a deliberate
  // hard left/right (and emergency reversals) stay responsive. The top steer rate
  // itself is unchanged; only the from-rest onset is gentled.
  const reversing = steer !== 0 && p.steerEased !== 0 && Math.sign(steer) !== Math.sign(p.steerEased);
  const releasing = Math.abs(steer) < Math.abs(p.steerEased);
  // Lifting one thumb out of a both-sides hold (the nitro gesture, or the
  // overlap of a two-thumb reversal) is a deliberate steer: snap, don't ease.
  const fromBoth = p._both && !input.both && steer !== 0;
  p._both = !!input.both;
  const easeRate = (reversing || releasing || fromBoth) ? PHYS.steerEase * 3.5 : PHYS.steerEase;
  p.steerEased += (steer - p.steerEased) * Math.min(1, dt * easeRate);
  const speedFrac = p.speed / PHYS.maxSpeed;
  const steerScale = 1 - (1 - PHYS.steerSpeedFactor) * speedFrac;
  p.x += p.steerEased * PHYS.steerSpeed * steerScale * dt;

  // Rubber-fence boundaries — the car can't leave the asphalt. Driving into an
  // edge pins it there and shaves a little speed (a one-time bump), then a rubber
  // spring pushes it back onto the road the moment the player eases off. The bump
  // (sound + speed loss) is edge-triggered so holding into the fence can't spam it.
  const bound = map.roadHalfWidth - PHYS.carHalfWidth;
  const holdingIntoFence =
    (p.edgeContact > 0 && steer > 0) || (p.edgeContact < 0 && steer < 0);
  if (Math.abs(p.x) >= bound) {
    const side = p.x > 0 ? 1 : -1;
    p.x = side * bound;
    if (p.edgeContact !== side) {                 // fresh contact with this edge
      p.edgeContact = side;
      p.speed = Math.max(PHYS.startSpeed * 0.6, p.speed * PHYS.fenceSpeedKeep);
      if (callbacks?.onFenceBump) callbacks.onFenceBump(side);
    }
    p.bounce = -side * PHYS.fenceBounce;           // arm the inward rebound
  }

  // Release the spring only when the player isn't actively pressing into the
  // fence, so the car bounces back onto the road as soon as they let off.
  if (p.bounce && !holdingIntoFence) {
    const step = p.bounce * Math.min(1, dt * 12);
    p.x += step;
    p.bounce -= step;
    if (Math.abs(p.bounce) < 0.1) p.bounce = 0;
  }

  // Re-arm the bump once the car is clear of the fence and not holding into it.
  if (Math.abs(p.x) < bound - 2 && !holdingIntoFence) p.edgeContact = 0;

  // Forward distance.
  p.z += p.speed * dt;

  if (p.multTime > 0) {
    p.multTime = Math.max(0, p.multTime - dt);
    if (p.multTime === 0) p.multiplier = 1;
  }
  if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
}

// Apply a proportional speed loss for a collision. severity 0..1 (1 = drop to 0).
// e.g., small obstacle severity 0.35; tiger/elephant severity 0.7.
export function applyCollisionLoss(p, severity, invulnSeconds = 0.6) {
  p.speed = Math.max(PHYS.startSpeed * 0.5, p.speed * (1 - severity));
  p.invuln = Math.max(p.invuln, invulnSeconds);
}

// The post-crash blink: hidden every other 60 ms beat, thinning to one beat in
// four over the last RACE.invulnSettleSeconds — the car firms up just before
// invulnerability ends. Shared by the car and its lamps so they blink together.
function invulnHidden(p) {
  if (!(p.invuln > 0)) return false;
  const beat = Math.floor(performance.now() / 60);
  return p.invuln > RACE.invulnSettleSeconds ? beat % 2 === 0 : beat % 4 === 0;
}

export const SLING_RIM_ALPHA = 0.75, SLING_RIM_FADE = 0.4;   // the slingshot rim (and its fade-out, s)
export function drawPlayer(ctx, p, map) {
  if (invulnHidden(p)) return;
  const cx = roadCenterX(map, p.z, p.x, 0);
  // Slight wobble while in the legacy slip state.
  const slipping = p.slip > 0;
  const wobble = slipping ? Math.sin(performance.now() / 28) * 1 : 0;
  // Drawn size of the 10×15 sprite at PLAYER_SCALE (centre-anchored on the car).
  const halfW = 10 * PLAYER_SCALE / 2;   // 5.25 at 1.05× (sprite blits ~11px wide)
  const halfH = 15 * PLAYER_SCALE / 2;   // 7.875 at 1.05× (~16px tall)
  const cxp = (cx + p.x) | 0;
  // IN THE AIR (a ramp): the car rises off its shadow and grows a little.
  const lift = airHeight(p), sc = airScale(p, PLAYER_SCALE);
  const aw = 10 * sc / 2, ah = 15 * sc / 2;
  // NITROUS flames blasting from the twin exhausts (behind the car).
  if (p.boost > 0 || p.nitroHold) drawNitroFlames(ctx, cxp, (PLAYER_Y + ah - lift) | 0);
  // The car's cast shadow (render.js SUN), on the road, then the car itself —
  // always straight (no steering lean).
  const spr = selectedSprite();
  drawShadowNN(ctx, spr, cx + p.x - halfW + wobble, PLAYER_Y - halfH, PLAYER_SCALE);
  // SLINGSHOT: while it carries you past, a crisp rim of light round the car
  // (its silhouette a pixel out each way, under it), fading over its last
  // moments. A rim, not a soft glow: a glow round the car read as clutter.
  if (p.sling > 0) {
    const a = SLING_RIM_ALPHA * Math.min(1, p.sling / SLING_RIM_FADE);
    for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      drawTintNN(ctx, spr, cx + p.x - aw + wobble + ox, PLAYER_Y - ah - lift + oy, sc, 13, a);
    }
  }
  drawSpriteNN(ctx, spr, cx + p.x - aw + wobble, PLAYER_Y - ah - lift, sc);
  if (lift > 0) return;                  // no fence sparks in the air
  // (No combo glow around the car — the red/orange underglow + exhaust streaks
  // read as clutter against the sprite. The COMBO xN banner carries that
  // feedback instead. Nitrous shows as its exhaust flames, nothing more.)
  // Scraping the rubber fence throws sparks off the contact side — three
  // flickering pixels, so pinning the car against the wall finally LOOKS like it
  // costs something (it already costs speed).
  if (p.edgeContact !== 0 && p.speed > PHYS.startSpeed) {
    const t = performance.now();
    // Anchor the spark column to the SPRITE's own blit rect, not to the car's
    // centre: halfW is fractional (10 x 1.05 / 2 = 5.25), so `cxp + halfW | 0`
    // landed ON the sprite's last pixel column instead of beside it, and the
    // spark was painted over the car it was supposed to be flying off.
    const spriteX = Math.round(cx + p.x - halfW + wobble);
    const spriteW = Math.max(1, Math.round(halfW * 2));
    // Straddle the car's own outline column and the first pixel beyond it. The
    // biome edge strip a spark lands on can be cream, gold OR white (see
    // BIOMES), so a 1px gold/white spark sitting purely outside the car is
    // invisible in two biomes out of four; overlapping the black outline
    // guarantees contrast everywhere.
    const sx = p.edgeContact > 0 ? spriteX + spriteW - 1 : spriteX - 1;
    for (let i = 0; i < 3; i++) {
      if (((Math.floor(t / 45) + i * 5) % 3) === 0) continue;
      const sy = (PLAYER_Y - 4 + ((Math.floor(t / 30) + i * 7) % 12)) | 0;
      rect(ctx, sx, sy, 2, 1, (i & 1) ? 5 : 1);
    }
  }
}

// ── The player's OWN tail lamps ────────────────────────────────────────────
// Lit with the headlights (same click-on flicker), drawn after the night shade
// so they glow. Mirrors drawPlayer's invulnerability blink, or the lamps would
// hover over a car that isn't being drawn.
export function drawPlayerLights(ctx, p, map, ns) {
  if (!headlightsLit(ns)) return;
  if (invulnHidden(p)) return;
  const sc = airScale(p, PLAYER_SCALE);
  const halfW = 10 * sc / 2, halfH = 15 * sc / 2;
  const spriteX = Math.round(roadCenterX(map, p.z, p.x, 0) + p.x - halfW);
  const spriteW = Math.max(1, Math.round(halfW * 2));
  // Row 13 of the 15-row Ferrari is its quad taillights; scale to the blit.
  const ly = Math.round(PLAYER_Y - halfH - airHeight(p) + 13 * sc);
  const k = lightsGlow(ns);                          // a halo round each, after dark
  glow(ctx, spriteX + 2, ly, 2, 2, paletteRGB(9), 0.3 * k);
  glow(ctx, spriteX + spriteW - 4, ly, 2, 2, paletteRGB(9), 0.3 * k);
  rect(ctx, spriteX + 2, ly, 2, 2, 9);
  rect(ctx, spriteX + spriteW - 4, ly, 2, 2, 9);
  rect(ctx, spriteX + 2, ly, 1, 1, 5);               // hot filament core
  rect(ctx, spriteX + spriteW - 4, ly, 1, 1, 5);
}

// Where the headlight beam starts, in screen px — or null when the lights are
// off. drawNightShade() carves the beam out of the darkness from here. Kept
// steady through the invulnerability blink: a strobing pool of light would be
// far worse than a strobing car.
export function beamAnchor(p, map, ns) {
  if (!headlightsLit(ns)) return null;
  const halfH = Math.round(15 * PLAYER_SCALE / 2);
  return {
    cx: (roadCenterX(map, p.z, p.x, 0) + p.x) | 0,
    noseY: PLAYER_Y - halfH,
    rearY: PLAYER_Y + halfH,
  };
}

// NITROUS flames from the twin exhausts while a boost runs, the colour of a
// nitrous burn (not the orange of the fire a crash or a barrel makes): hand-
// pixelled frames, a white-hot nozzle, a pale-blue core and a blue lick that
// ends ragged and spits. Cycled ~14 a second, the two exhausts two frames
// apart so they never flicker in unison. Pinned to the car (the frames change
// in place), so they add no optic flow.
const NITRO_KEY = { b: 16, p: 13, w: 1 };
export const NITRO_FRAMES = [
  [".pwp.", ".pwp.", "bpwpb", "bpwpb", ".bpb.", ".bpb.", ".bpb.", "..b..", "..b..", ".....", "....."],
  [".pwp.", "bpwpb", "bpwpb", "bpwpb", "bppb.", ".bpb.", ".bpb.", ".bb..", "..b..", "..p..", "....."],
  [".pwp.", "bpwpb", "bpwpb", "bpppb", ".bpb.", ".bbb.", "..b..", ".....", "..b..", ".....", "....."],
  [".pwp.", ".pwp.", "bpwpb", ".pwpb", ".bpb.", ".bpb.", "..pb.", "..b..", "..b..", "..b..", "..w.."],
].map((rows) => rows.map((r) => [...r].map((ch) => (ch === "." ? -1 : NITRO_KEY[ch]))));
export const NITRO_FRAME_MS = 70;
export function drawNitroFlames(ctx, cx, baseY, t = performance.now()) {
  const f = Math.floor(t / NITRO_FRAME_MS);
  [-3, 3].forEach((ox, i) => {
    drawSpriteNN(ctx, NITRO_FRAMES[(f + i * 2) % NITRO_FRAMES.length], Math.round(cx + ox - 2), baseY);
  });
}

// Hit box in (z, x) world coords.
export function playerBox(p) {
  return {
    x1: p.x - PHYS.carHalfWidth,
    x2: p.x + PHYS.carHalfWidth,
    z1: p.z - PHYS.carHalfHeight * 0.5,
    z2: p.z + PHYS.carHalfHeight * 0.5,
  };
}

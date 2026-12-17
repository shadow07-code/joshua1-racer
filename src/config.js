// Global config — palette, dimensions, tunables.

// Expanded palette with shading tones for richer sprite work.
export const PALETTE = [
  "#000000", //  0 black (outlines)
  "#FFFFFF", //  1 white (highlights, dashes, road edges)
  "#D8D8D8", //  2 light gray (asphalt highlight)
  "#7C7C7C", //  3 mid gray (asphalt)
  "#404040", //  4 dark gray (asphalt shadow)
  "#FCC418", //  5 yellow (lane dashes, headlights, taxi)
  "#E40058", //  6 player red
  "#8C1810", //  7 dark red (player shadow)
  "#FC7460", //  8 light red (player highlight)
  "#E45C10", //  9 orange (taillights, hazard stripes)
  "#22B814", // 10 grass green
  "#0F6E0C", // 11 dark green (jungle bg, tree leaves)
  "#5C94FC", // 12 sky blue (UI panels)
  "#80D0FC", // 13 light blue (windshield)
  "#FCBCB0", // 14 pink (skin / blossom)
  "#A05CFC", // 15 purple
  "#1078E0", // 16 mid blue (kept for cockpit visor)
  "#04A058", // 17 emerald green
  "#B07028", // 18 brown (palm trunk)
  "#6E4814", // 19 dark brown (shadow)
  "#3CB046", // 20 mid green (bush)
  "#FCE070", // 21 light yellow (sand / accent)
  "#A04020", // 22 truck rust orange
  "#202830", // 23 deep gray (bus)
  "#6488A0", // 24 muted blue gray (sedan)
  "#E0D8C0", // 25 cream (van / road shoulder dust)
  "#5A5866", // 26 asphalt wheel-path wear (a shade under the asphalt, 44)
  // ── Neon night (the cyberpunk menus and UI, 2026-12-11) ──
  "#07051A", // 27 night indigo (title sky top)
  "#100A28", // 28 deep indigo
  "#1C0E3C", // 29 violet
  "#33104F", // 30 purple haze
  "#5C1366", // 31 magenta haze (the horizon glow)
  "#FF2A6D", // 32 neon magenta
  "#00E5FF", // 33 neon cyan
  "#0A0614", // 34 near-black violet (silhouettes, plates)
  "#1B1233", // 35 far towers
  "#2E2456", // 36 dim neon edge, grid lines
  "#F2EEFF", // 37 neon white (text)
  "#8E88BC", // 38 lavender grey (quiet text)
  "#15121F", // 39 dark asphalt (title road)
  "#B266FF", // 40 neon violet
  "#0B4A5C", // 41 cyan haze (the glow round a cyan tube)
  "#CFFAFF", // 42 cyan core (the lit tube itself)
  "#FFD0E0", // 43 magenta core
  // ── The race world after dark (2026-12-11): the road and the ground beside
  // it a few shades down, so the city reads as night-time and the bright
  // traffic, hazards and markings carry the screen. ──
  "#63616F", // 44 asphalt (cool slate)
  "#1B6A3B", // 45 city ground
  "#238049", // 46 city verge
  "#2B6CA3", // 47 coast sea
  "#CDAF5C", // 48 coast sand
  "#0F4A8C", // 49 bridge water
  "#8E8C9C", // 50 bridge deck edge
  "#3D4A7C", // 51 distance haze (dusk air)
  // ── Roadside foliage (2026-12-16): one shaded ramp for every tree, palm and
  // bush, lit from the top-left like the cars. ──
  "#16351F", // 52 foliage outline
  "#2C6630", // 53 foliage shade
  "#4E9638", // 54 foliage mid
  "#86C64B", // 55 foliage lit
  "#C6E87A", // 56 foliage glint
];

// Logical canvas. Width is fixed (gameplay is tuned around a 160-wide field);
// height adapts to the device's portrait aspect ratio so the canvas fills the
// screen edge-to-edge with no letterbox bars and no pixel distortion. A taller
// screen simply shows more road ahead — the view-ahead distance (metres) is
// unchanged, so difficulty stays the same. Clamped to a sane band, with a 2:3
// fallback when there's no window (e.g. off-DOM / tests).
export const W = 160;
function computeH() {
  if (typeof window === "undefined") return 240;
  const vw = window.innerWidth || 0;
  const vh = window.innerHeight || 0;
  if (!vw || !vh) return 240;
  return Math.max(240, Math.min(380, Math.round(W * (vh / vw))));
}
export const H = computeH();

export const PHYS = {
  startSpeed: 14,
  // Internal max-speed. The HUD always shows km/h as speed/maxSpeed * topSpeedKmh,
  // so the top of the bar reads 200 regardless of this value — lowering it just
  // slows the actual road-scroll (the main lever against the high-speed "dizzy"
  // feeling). 135 → 108 → 81 → 65 (a further -20%). cruiseSpeed tracks it so
  // traffic stays proportionally paced (relative speeds unchanged).
  maxSpeed: 65,
  cruiseSpeed: 65,
  // NITROUS BOOST overspeed — the target while a boost burns is
  // maxSpeed*boostFactor (230 km/h on the HUD), for a real kick past the field.
  boostFactor: 1.15,
  drag: 5,
  fenceBounce: 7,          // px the car springs back inward after hitting an edge
  fenceSpeedKeep: 0.88,    // speed retained on a fence bump (slight reduction)
  steerSpeed: 112,        // slightly gentler per input (was 120) for finer cuts
  // Ease the EFFECTIVE steer in from rest so a light touch makes a small, smooth
  // cut; releasing or flicking the other way snaps fast (×3.5) so a deliberate
  // hard left/right and emergency reversals stay responsive. Higher = snappier.
  steerEase: 16,
  steerSpeedFactor: 0.65,
  carHalfWidth: 5,    // matches the smaller 10×15 player sprite (was 6)
  carHalfHeight: 7,   // was 8
  // Display: top speed shows as 200 KMH; 100 km/h marker used for ramp phase split.
  topSpeedKmh: 200,
  phase1Kmh: 100,
  kneeKmh: 150,    // above this displayed km/h, acceleration halves (rampUpperRateFactor)
};

// Player car sits in the lower third (not jammed against the bottom edge) so
// there's foreground road below it and more breathing room to read traffic.
// Raised from 0.74 → 0.68 to clear the floating steering joystick at the bottom.
export const PLAYER_Y = Math.round(H * 0.68);

// Endless survival mode.
export const RACE = {
  startLives: 3,
  countdownSeconds: 3,
  // THE START. The cars go on the GO beep (GO! stays up `goShowS` s into the
  // race). A fresh tap on GO, from `startEarlyS` s before it to `startLateS`
  // after, is a PERFECT START: the car leaves the line already doing
  // `startKick` m/s. A tap in the `startJumpS` s before that is TOO EARLY!:
  // the car bogs, pulling `startBogAccel` of its launch for `startBogS` s.
  // Taps earlier in the count don't count. A retry's count starts
  // `retryCountS` s from GO.
  goShowS: 0.6,
  startEarlyS: 0.12,
  startLateS: 0.22,
  startJumpS: 0.5,
  startKick: 5,
  perfectSmokeS: 0.6,       // ...and the rear tyres smoke for this long off the line (smoke.js)
  startBogAccel: 0.3,
  startBogS: 0.5,
  retryCountS: 0.8,
  // After player reaches maxSpeed, traffic density scales up by this fraction
  // every densityStepSeconds, compounding — capped so the road never becomes
  // unwinnable.
  densityStepSeconds: 50,       // ramp bites a bit sooner
  densityStepIncrement: 0.10,   // traffic gets +10% denser each interval
  densityMax: 1.9,
  // ── MID-RUN ESCALATION ──
  // The old shape put a one-shot +20% step at 150 km/h and then held density DEAD
  // FLAT until top speed — ~80 s (44 s → 124 s) in which nothing on the road got
  // harder, which is most of a typical run. Density now climbs CONTINUOUSLY with
  // speed across the knee window (PHYS.kneeKmh → PHYS.topSpeedKmh, i.e.
  // 150 → 200 km/h), reaching `densityRampToTop` at top speed. Raise this to make
  // the middle of a run build harder; it is THE mid-run difficulty lever.
  // densityMax still caps the final product, so peak difficulty is unchanged —
  // only the approach to it. The step ramp + top bump below layer on top of it.
  // `densityRampFrom` is the step the road takes AT the knee, before the climb
  // starts — it keeps 150 km/h feeling like a threshold rather than letting the
  // ramp start from nothing (which would make the 40 s after the knee EASIER
  // than the old one-shot +20%, the wrong trade in exactly the window this
  // change exists to fix). It is deliberately below the old 1.20 so the knee no
  // longer collides head-on with the helicopter arriving at the same moment.
  densityRampFrom: 1.10,
  densityRampToTop: 1.45,
  densityTopBump: 1.20,
  densityTopBumpDelay: 30,
  density2CarFrom: 1.12,        // above this density, some rows spawn a 2nd car
  // ~this fraction of (non-opening) rows flank the gap lane with a car on EACH
  // side, so the player can lane-split the gap for a SANDWICH (threading). The
  // gap stays open, so every row is still solvable — it's just a tempting line.
  threadRowChance: 0.30,
  // Lateral px window for sandwich detection — wide enough that splitting a gap
  // lane flanked by cars (≈2 lanes / 45px apart) registers as a sandwich.
  sandwichDetectPx: 48,
  trafficSidewaysChance: 0.8,   // chance a car actually changes lane on its timer (was 0.6)
  topSpeedThreshold: 0.95,
  // Police helicopter chase: a chopper flies in once the player crosses this KMH
  // and starts dropping flaming barrels. Re-tuned 250 → 150 so the air threat
  // shows up mid-run rather than only at the (now lower) 200 km/h top speed.
  copTriggerKmh: 150,
  copTopSpeedFrac: 0.92,    // cops max out at 92% of player's max speed
  copRamSlowdown: 0.35,     // multiplier on player speed when a cop rams from behind
  copSpawnGapZ: 30,         // initial distance behind the player
  // Near-miss rewards, two tiers:
  //   below comboKmh — every close shave pays a flat, discreet bonus (no combo);
  //   at comboKmh+   — NEAR MISS COMBO territory: each shave bumps the
  //   multiplier, resetting after comboWindow seconds without another, and
  //   fills the nitrous meter (see below).
  comboKmh: 100,
  comboWindow: 2.8,
  // How long the CHAIN BANKED receipt shows once a chain lapses (see
  // drawChainTally). Only chains that reached the x2 banner get one.
  chainTallySeconds: 1.5,
  // The last stretch of the combo window, during which its timer bar strobes
  // red/white — one more shave keeps the chain. It used to drain silently, so
  // a chain died without the player ever being told it was about to.
  comboWarnSeconds: 0.7,
  // A multiplier TIER-UP (x2, x3 ... x8: every third beat of a chain) stamps the
  // COMBO plate gold for this long and rings a two-note chime. The number used
  // to change silently, so the ladder the whole score rides on went unnoticed.
  comboTierStamp: 0.14,
  // ── RACING (career sprints, 2026-11-26) ─────────────────────────────────────
  // A standing start: the car pulls `launchAccel` off the line, tailing off as
  // it nears top speed (~3 s to 100 km/h, ~12 s to 200), never below
  // `accelFloor`. Rivals use the same curve, scaled to their own top speed.
  launchAccel: 12,
  accelFloor: 0.8,
  rivals: 5,
  // NITROUS: the bar fills from close passes through traffic and from riding a
  // rival's SLIPSTREAM; full, the NITRO button fires the whole bar as one boost
  // (PHYS.boostFactor for `nitroDuration` s, with a hard `nitroAccel` kick). It
  // is ONLY a speed boost: a crash still costs a life, and puts it out.
  nitroDuration: 4,
  nitroAccel: 9,
  // Two ways to spend it. HOLD BOTH SIDES burns the tank at any level (a full
  // one lasts `nitroHoldSeconds`) at PHYS.boostFactor, after a short
  // `nitroHoldDelay` so a quick two-thumb reversal can't blip it. A FULL tank
  // can instead go in one tap (the NITRO button): the FULL BLAST, harder —
  // `blastFactor` for `nitroDuration` s. Waiting for full is worth it.
  nitroHoldDelay: 0.12,
  nitroHoldSeconds: 4,
  blastFactor: 1.22,
  // A near miss during a FULL BLAST keeps it burning: `blastExtendNM` s more
  // (a PERFECT, `blastExtendPerfect`), at most `blastExtendMax` s a blast.
  blastExtendNM: 0.3,
  blastExtendPerfect: 0.5,
  blastExtendMax: 2,
  nitroPerNearMiss: 0.14,   // bar per close pass (x up to 1.5 for a tight one)
  nitroDraftRate: 0.22,     // bar per second in a full-strength slipstream
  // SLIPSTREAM (tailgating): tucked in within `draftRange` m behind a racer and
  // inside its wake (`draftHalfWidth` px either side of its line), full
  // strength inside `draftFull` m. It fills the bar and lifts top speed a bit.
  draftRange: 26,
  draftFull: 8,
  draftHalfWidth: 8,
  draftSpeedBonus: 0.04,
  // THE SLINGSHOT: sat in a racer's wake for `slingTowS` s, pull out of it
  // yourself (not it pulling away or moving over) and you carry the tow past:
  // `slingBonus` over top speed for `slingSeconds` s, with nitro's hard kick
  // to get there. Never on top of nitro. The rivals do it too.
  slingTowS: 0.7,
  slingBonus: 0.07,
  slingSeconds: 1.5,
  aiNitroTrickle: 0.02,     // a rival's bar also fills slowly on its own (/s)...
  aiNitroPerPass: 0.06,     // ...and from each close pass through traffic
  aiBrake: 18,              // m/s^2 a boxed-in rival backs off at
  // CONTACT between racers (resolveBumps): solid cars, paint-trading — never a
  // crash, never a life. Overlap is resolved every frame; these are the impact.
  bumpGrind: 0.3,           // s between impacts while two cars keep grinding together
  bumpGlancePx: 2.5,        // side overlap up to this always slides sideways (a close pass)
  aiShovedSteer: 0.5,       // a shoved rival steers back at this fraction of its rate
  bumpKeepPx: 1.5,          // cars this close (px side / m nose-to-tail) are still "in contact"
  bumpKeepM: 0.6,
  bumpRearScrub: 0.06,      // rear-ender: the car behind drops to the front car's speed, less this
  bumpPunt: 0.6,            // m/s the car in front is punted
  bumpShovePx: 4,           // side contact: each car knocked this much further apart
  // THE SIDE-SLAM: the first hit of a contact, you steering into the rival (at
  // least `slamSteerMin` of full lock), knocks it `slamShovePx` (twice a
  // bump) and dazes it for `slamDazeS` s: it steers back at `slamSteer` of its
  // rate. Time it for traffic on its far side: a takedown.
  slamSteerMin: 0.5,
  slamShovePx: 8,
  slamDazeS: 0.45,
  slamSteer: 0.15,
  bumpSideScrub: 0.02,      // ...losing this fraction of its speed
  firstTrafficZ: 170,       // traffic starts this far up the road, so the launch is clean
  // PACK RACING (racers.js): a rival well behind you pushes on (up to
  // +bandBehind of its pace, `bandRange` m past `bandBehindFrom` m back) and one
  // well ahead eases off (up to -bandAhead past `bandAheadFrom` m), so the race
  // keeps coming back together instead of stringing out into a time trial.
  // It plays FAIR: none for the first `bandWarmup` s while the field sorts
  // itself out (then it blends in over `bandBlend` s), none for `bandCrashOff`
  // s after a rival crashes (a takedown stays a takedown), and the PUSH fades
  // out between `bandLateFrom` and `bandLateTo` of the race: the last 15% is
  // yours, a lead there is yours to hold. The EASE stays on to the line, so a
  // late charge from behind can still win it. (Starting the push out of
  // sight, 45 m back, was tried in the audit: a clean leader then raced alone
  // for over two minutes.)
  bandBehindFrom: 15,
  bandAheadFrom: 30,
  bandRange: 100,
  bandBehind: 0.20,
  bandAhead: 0.12,
  bandWarmup: 15,
  bandBlend: 5,
  bandCrashOff: 5,
  bandLateFrom: 0.83,
  bandLateTo: 0.85,
  // CATCH-UP NITROUS (racers.js): a rival more than `catchFromM` behind you,
  // below the bottom of the screen, charges a catch-up tank of its own
  // (`catchFill` of it a second, at the full rate from `catchRampM` m further
  // back) and fires it as a blast: blastFactor with nitro's kick, for up to
  // `catchBlastS` s. The blast HOMES IN: its edge over your speed shrinks as
  // it closes, so it eases off at drag and arrives `catchToM` m behind you at
  // your pace, where it ends: on your tail to race you (your tow, the
  // slingshot, the attack), not blowing past. Gated like the push above (none
  // in the warm-up, none after its own crash, none in the last 15%); its own
  // tank is untouched.
  catchFromM: 45,
  catchRampM: 30,
  catchFill: 0.5,
  catchBlastS: 10,
  catchToM: 14,
  // TRAFFIC RHYTHM in a race: rows every `raceRowGap` m (closer on busier races),
  // filled with probability raceKeep[0] + raceKeep[1] x the race's traffic; the
  // road gets busier toward the line (density raceDensityStart -> End: more
  // squeeze rows, fewer open lanes; rows up to 25% closer) and breathes in
  // surges and lulls (densityWaveAmp/Period).
  raceRowGap: 70,
  raceKeep: [0.45, 0.45],
  raceDensityStart: 1.0,
  raceDensityEnd: 1.4,
  // RIVAL TEMPERAMENTS AND GRUDGES (racers.js). They steer DECISIONS only.
  grudgeSkill: 0.15,        // a rival you took down drives this much sharper...
  grudgeChaseM: 40,         // ...and, up to this far behind you, moves into your lane to ride your tow
  grudgePassM: 12,          // ...until it's this close: then it goes for the pass
  // RACING YOU FROM BEHIND: any rival up to `huntM` behind you moves into your
  // lane when it's clear, to ride your tow (a grudge from grudgeChaseM), and a
  // full tank waits there. Sat in your tow long enough to slingshot and within
  // `attackPullM`, it pulls out to pass (as it does when you hold it up); for
  // `attackFireS` s after, a full tank goes once its new lane is clear. Change
  // lanes and you break its tow: no slingshot for it.
  huntM: 30,
  attackPullM: 14,
  attackFireS: 1.5,
  blockRangeM: 20,          // BLOCKER: you tuck in this close behind it, gaining...
  blockHoldS: 3,            // ...and it takes your lane and holds it this long
  blockCoolS: 10,           // ...at most once this often
  bullyWarnS: 0.5,          // BULLY: alongside, it drifts this long toward you first...
  bullyWarnPx: 4,           // ...this far
  bullyShoveS: 0.6,         // ...then leans in for up to this long (ends at the touch)
  bullyShovePx: 3,          // its lean moves you this much (a contact you start: bumpShovePx)
  bullyCoolS: 8,            // at most once this often
  bullyQuietS: 15,          // never in the last this-many seconds (unless you took it down)
  escapeM: 40,              // blocks and leans only with an open lane for you this far ahead
  closerFromM: 1000,        // CLOSER: saves a full tank for this far from the line
  // RAMPS (entities/ramps.js): a kicker every rampEvery m (the first at
  // rampFirstM), laid rampSpawnAheadM ahead in a lane clear of traffic, none in
  // the last rampEndGapM. A jump lasts rampAir s at top speed (x0.5 - x1.3 with
  // speed) and peaks rampHeightPx up, the car rampGrow bigger there. Landing
  // pays rampNitro, plus rampNitroPerCar for every car you flew over.
  // Coming down ON a car or a burning barrel, or so close short of one that
  // it would be hit within rampCarryReact s of touchdown, the jump carries on
  // past it (a longer, lower descent), adding at most rampCarryMax s to the
  // flight.
  rampFirstM: 700,
  rampEvery: [900, 1400],
  rampSpawnAheadM: 200,
  rampEndGapM: 400,
  rampAir: 0.75,
  rampHeightPx: 9,
  rampGrow: 0.2,
  rampNitro: 0.08,
  rampNitroPerCar: 0.12,
  rampCarryReact: 0.3,
  rampCarryMax: 0.9,
  // POLICE HELICOPTER (entities/cops.js): over the road between heliFrom and
  // heliTo of your race, a run every heliEvery s (one chopper first, then a
  // pair). The first run drops heliDrops burning barrels, each of a pair
  // heliPairDrops [min, max]. A drop is aimed at your lane heliAimAtYou of the
  // time, otherwise at a random OTHER lane, each telegraphed by a blinking
  // reticle, and never leaves fewer than heliOpenLanes lanes open within
  // heliClearM of it.
  heliFrom: 0.12,
  heliTo: 0.85,
  heliEvery: 12,
  heliDrops: 3,
  heliPairDrops: [2, 3],
  heliAimAtYou: 0.3,
  heliOpenLanes: 2,
  heliClearM: 22,
  // BARRELS AND RIVALS (racers.js): a barrel is a harder hit than traffic. A
  // rival that runs into one drops to barrelHitKeep of its speed (traffic:
  // 0.45), gets no catch-up push for barrelBandOff s, and is DAMAGED: it
  // smokes (more after a second) and loses barrelDamage of its top speed for
  // the rest of the race. Its barrelsOut-th barrel puts it OUT (a DNF), like
  // your third life: it brakes at outBrake m/s2 and steers (outSteer px/s)
  // onto the verge, outVergePx past the tarmac. (Measured: rivals run into
  // ~5 barrels a race between them; out after 2 wrecked 1.4 rivals a race, up
  // to 3 of the 5; after 3 it's one every few races, mostly when you're behind.)
  barrelHitKeep: 0.3,
  barrelBandOff: 10,
  barrelDamage: 0.04,
  barrelsOut: 3,
  outBrake: 20,
  outSteer: 45,
  outVergePx: 4,
  // Racing feedback.
  placeCalloutCool: 0.6,    // s between "P3!" callouts
  takedownWindow: 1.5,      // s after you touched a rival that its traffic crash is YOUR takedown
  takedownNitro: 0.35,      // tank a takedown is worth
  finalCallM: 1000,         // "FINAL KM!" this far from the line
  markerRange: 90,          // a rival this far behind (and off screen) gets a marker
  passSoundPx: 48,          // a rival crossing your row this close (about two lanes) is heard going by
  finishCoast: 2.2,         // s of driving on past the line before the results
  biomeLenM: 3000,          // a zone change every 3 km
  // Tension/release pacing: traffic spacing breathes ±densityWaveAmp around the
  // ramped base on a densityWavePeriod-second cycle (surge → breather → surge).
  densityWaveAmp: 0.18,
  densityWavePeriod: 22,
  // Distance milestone banner cadence (metres). Speed milestones are fixed.
  milestoneEveryM: 1000,
  // NITROUS canister pickups — VERY rare, and only after the player has reached
  // 150 km/h (the unlock is gated in main.js). Once unlocked, one spawns every
  // [min..max] metres of road — a long way apart so they're a treat, not a crutch.
  // Driving over one fires a boost instantly.
  boosterSpacingMin: 1800,
  boosterSpacingMax: 3400,
  // The FIRST booster after the 150 km/h unlock uses this much shorter gap. With
  // the normal spacing the first canister landed 1800-3400 m later (~36-68 s), so
  // a typical run saw one late or never — it was a mechanic most players never
  // met. This makes it a dependable mid-run beat (~14 s after the unlock, ≈58 s
  // into a run) without changing how often they come after that.
  boosterFirstGap: 700,
  // Biome cycling: the scene changes (city → tunnel → coast → bridge) every this
  // many seconds of a run — visual freshness + "how far did I get" landmarks.
  biomePeriodSec: 50,
  // ── WRONG-WAY (oncoming) traffic ──
  // A lone car comes the other way down a lane well clear of the racing line.
  // It closes at roughly double the speed of overtaken traffic, so it must be
  // read EARLY — the main answer to "the player is never truly cornered".
  // Gated so it only shows up once the run has real pace.
  oncomingFromKmh: 120,
  oncomingSpacingMin: 420,   // metres of road between wrong-way cars
  oncomingSpacingMax: 900,
  oncomingSpeedMul: 0.42,    // × cruiseSpeed, TOWARD the player
  // Metres out at which the wrong-way car sounds its horn. Deliberately SHORT:
  // there's no HUD warning — the car ambushes you, and the horn lands as it
  // bears down (~0.8s out at racing speed), so it's a shock, not an alert.
  oncomingHornDist: 70,
  // ── CLOSING GAPS ──
  // Occasionally the two cars flanking the open lane squeeze toward each other.
  // They hold station until the player is within closingTriggerZ, so the squeeze
  // is a TIMING test (commit early or bail), never an unwinnable spawn. The
  // adjacent flow lane always stays open as the escape hatch.
  closingRowChance: 0.16,
  closingTriggerZ: 58,       // metres ahead at which the squeeze engages
  closingRate: 7,            // px/s each flanker moves inward
  // Minimum gap between hit-stops. At speed, rows arrive every ~0.35s, so an
  // unthrottled 60ms freeze per tight shave reads as STUTTER instead of impact.
  // This keeps it a rare accent (the whoosh/PERFECT feedback still fires every time).
  hitStopCooldown: 0.45,
  // ── SHAVE TIERS ── Measured as px of DAYLIGHT between the two hitboxes at the
  // closest point of the pass (hitboxes sit ~1.6 px inside the sprites, so 2 px
  // here = the sprites touching). The near-miss window itself (and its score)
  // is unchanged; these only decide how a shave FEELS.
  shaveWhooshPx: 5,     // air-rush whoosh, brighter the closer it was
  shavePerfectPx: 2,    // paint-trading: PERFECT! pop + the (throttled) hit-stop
  // THE FLINCH: a car you shave inside shaveWhooshPx taps its brakes (the brake
  // lamps light) and twitches 1 px away from you (2 px on a PERFECT) for this
  // long. Drawn only: its lane, hitbox and speed don't change.
  flinchSeconds: 0.45,
  // After a crash the next couple of spawned rows are forced open, so the player
  // isn't dropped straight back into the pattern that just killed them.
  crashBreatherRows: 2,
  // The post-crash blink thins out (hidden 1 beat in 4 instead of 1 in 2) over
  // the last stretch of invulnerability, so the car visibly FIRMS UP just before
  // you are solid again. It used to strobe at one rate to the very end — no way
  // to tell when you'd be mortal. (It errs early: you look solid 0.45 s before
  // you are, never after.)
  invulnSettleSeconds: 0.45,
  // ── CONTACT ── A crash is two bodies meeting, so both react. You are SHOVED
  // clear on the fence's own spring (eased over ~0.25 s — it used to be a 9 px
  // teleport in one frame), and the car you hit is jolted the other way, small
  // enough to stay inside its own lane (5 px of 6.7 spare). If you rear-ended
  // it, it is also punted ahead and eases back to its cruise at 4 m/s^2. It used
  // to carry on as if nothing had touched it, like hitting a ghost.
  crashShovePx: 9,
  crashKnockPx: 5,
  crashKnockSpeed: 6,
  // ── CRASH IMPACT ── Losing a life is the single most important thing that
  // happens in a run, and it used to be the QUIETEST: a sound, a 55% speed cut
  // and a blink. These give it the punctuation it earns — a hit-stop (which
  // REDUCES motion, so the dizzy rule is intact), a one-shot red screen pop and
  // a shard burst pinned to the car. Longer than the near-miss freeze (0.06) so
  // the two never read as the same beat.
  crashHitStop: 0.13,
  // Sized AGAINST the hit-stop, not on its own: frame() stops updating during a
  // freeze but keeps rendering, so the flash is held at its first (brightest)
  // frame for the whole 0.13 s before it starts decaying. 0.18 therefore reads
  // as ~0.21 s of bright red then ~0.10 s of dark red — a hard impact, not a
  // third of a second of red screen.
  crashFlashDur: 0.18,
  crashFxDur: 0.38,
  // ── THE WRECK ── The run-ending crash used to cut to the results on the SAME
  // frame: its crash flash and shards never rendered, the music hard-stopped,
  // and the player often never saw what hit them. Now the world plays on in
  // slow motion around the stopped car for wreckSeconds while the music
  // tape-stops and the engine dies, then it closes to black and the results
  // arrive. Slow motion REDUCES motion, so the dizzy rule is intact.
  wreckSeconds: 0.9,
  wreckTimeScale: 0.25,     // world speed during the wreck (1 = real time)
  // Game-over tap-to-retry guard. It was 0.9 s so the fatal touch could not
  // insta-restart; the wreck now does most of that job, so death -> retry costs
  // only ~0.6 s more than before (0.13 freeze + 0.9 wreck + 0.45 guard).
  retryGuard: 0.45,
};

// Spawn rates and traffic-row spacing.
export const SPAWN = {
  // Slightly denser baseline so there's always meaningful weaving to do.
  // Row-based — each row leaves one open lane the player can steer to.
  trafficRowGapCity: 72,
  trafficRowGapJungle: 70,  // unused (jungle removed) — kept for safety
  // ── THE OPENING ── The traffic already on the road at GO. It used to start
  // 80 m out, crawl along at nearly the player's own early speed and open with
  // four single-car breathers, so the first car wasn't overtaken until 5.6-9 s
  // after GO and the road asked nothing of you for ~15 s — on EVERY retry, and
  // in a game whose sense of speed comes from overtaking. The opening rows now
  // start closer, sit a little tighter, and drive at a fraction of normal pace
  // so you reel them in straight away. Always gentle phrases (see pickPhrase).
  openingFirstRowZ: 32,
  openingRowGap: 46,
  openingPace: 0.35,       // opening cars' speed as a fraction of a normal car's
  sceneryPerMeter: 0.22,
  aiInitial: 0,
};

// Scoring — rebuilt so the score scales SANELY instead of exploding. The old
// system multiplied an UNCAPPED combo onto every near-miss/pass/smash (and those
// events kept raising it), a feedback loop that reached tens of millions. Now the
// combo multiplier is CAPPED, frequent events (passes) are flat, and distance +
// survival form a steady backbone — a strong run lands ~80–250k, not millions.
export const SCORE = {
  // ── Steady backbone ──
  distanceWeight: 1.0,     // points per metre travelled (the run's spine)
  survivalSecondBonus: 8,  // per second alive
  passBonus: 8,            // FLAT per car passed — no multiplier (passes are filler)
  cityBonus: 1.0,
  jungleBonus: 1.25,
  mediumBonus: 1.0,
  hardBonus: 1.5,
  // ── Skill beats (scaled by the CAPPED combo multiplier) ──
  // The combo streak still counts up, but the SCORING multiplier is bounded:
  //   mult = min(comboMultMax, 1 + floor(streak / comboPerStep))   → ×1 … ×8
  // so a long unbroken chain can't run the score away.
  comboMultMax: 8,
  comboPerStep: 3,         // +1 to the multiplier every 3 chained beats
  nearMissBonus: 60,       // combo-tier near-miss base   (× mult × precision)
  nearMissLowBonus: 40,    // flat near-miss below comboKmh (no multiplier)
  // Precision (tightness) bonus on a combo near-miss: 1 → 1 + precisionMax.
  precisionMax: 0.5,
  precisionPx: 8,
  // Splitting a tight 2-car gap (a "sandwich"): a flat bonus that ALSO advances
  // the combo streak (no separate uncapped multiplier any more).
  sandwichBonus: 150,
};

// Game-over LETTER GRADE by final score — the instant "did I do well?" verdict
// that triggers the retry reflex. Tuned to the rebuilt scoring (a strong ~2-min
// run ≈ 100k): S is aspirational, C is the encouraging floor (never "fail").
// [minScore, letter, qualifier, paletteIdx]
export const GRADES = [
  [130000, "S", "LEGENDARY!", 5],    // gold
  [70000,  "A", "GREAT RUN",  17],   // emerald
  [30000,  "B", "SOLID",      13],   // light blue
  [0,      "C", "KEEP GOING", 2],    // light gray
];

// ── DAY / NIGHT ──────────────────────────────────────────────────────────────
// A run ALWAYS starts in full daylight, and the cycle then repeats:
//   day (40 s) -> dusk (3 s) -> night (20 s) -> dawn (3 s) -> day ...
// so nights land at 43-63 s, 109-129 s, 175-195 s ...
//
// The previous design was a 120 s colour wash that never got darker than a 32%
// overlay, started tinting AMBER from the first second, and switched the lamps
// on at 13.3 s while the screen was 8% tinted — lamps burned for 96 s of every
// 120. The player read "night" as "the headlights came on for no reason". The
// fix is ordering + contrast: a long unmistakable day, a short but properly
// DARK night, and the lights only switching on once the dark has arrived.
export const DAYNIGHT = {
  daySeconds: 40,       // full daylight — nothing dimmed at all
  duskSeconds: 3,       // dark falls: fast enough to read as a SWITCH, slow enough not to flash
  nightSeconds: 20,     // full night
  dawnSeconds: 3,       // light returns
  lightsOnDelay: 0.5,   // the beat between full dark and the headlights clicking on
  lightsOffAt: 0.5,     // fraction of the way through dawn at which the lights go off
  shade: [6, 10, 38],   // colour of the dark — deep navy, so it reads as NIGHT, not dirt
  shadeAlpha: 0.62,     // how dark full night is (was 0.32)
  beamReach: 0.34,      // headlight throw, as a fraction of PLAYER_Y (~34 m of road)
  beamWarm: 0.10,       // warm wash inside the beam, at the car
};

export const MUSIC = {
  cityBPM: 150,
  jungleBPM: 132,
  bpmSwingPct: 0.10,
};

// Wide multi-lane road.
export const ROAD = {
  cityHalfWidth: 56,
  jungleHalfWidth: 52,
};

// No brake key — game auto-accelerates throughout. Down arrow is unused.
export const KEYS = {
  left:  ["ArrowLeft", "a", "A"],
  right: ["ArrowRight", "d", "D"],
  mute:  ["m", "M"],
  pause: ["p", "P", " "],
  back:  ["Escape"],
  enter: ["Enter", " "],
};

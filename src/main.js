// Main game loop + state machine — CAREER SPRINT RACING.
//
// A race is a straight point-to-point sprint (~12 km: a little over three
// minutes) against five AI racers (entities/racers.js) through light traffic.
// You have three lives: each crash into traffic costs one, and the third ends
// your race as a DNF. Contact with a rival is paint-trading, never a crash.
// Near misses and riding a rival's slipstream fill the nitro bar; full, the
// NITRO button fires the whole bar as one boost. Finishing high enough unlocks
// the next race of the career (career.js).
import { W, H, PHYS, SPAWN, RACE, PLAYER_Y, PALETTE } from "./config.js";
import { getCtx, clear, rect, SUN } from "./render.js";
import { MAPS, MAP_LIST } from "./maps.js";
import {
  initInput, getInput, consumePress, consumeAnyPress, clearPresses, releaseAllInput,
} from "./input.js";
import {
  initAudio, resumeAudio, suspendAudio, startMusic, stopMusic, setMusicIntensity, setMusicTempoFactor, setMusicLift,
  playFlourish, tapeStopMusic, engineWindDown, sfxRivalPass, sfxJump, sfxLand,
  sfxBarrelDrop, sfxExplosion, startHeliSound, stopHeliSound,
  startEngine, setEngine, stopEngine, setEngineNitro, setEngineStrain, getEngineStyle, setEngineStyle,
  sfxAccelAccent, sfxPickup, sfxCrash, sfxBump, sfxCombo, sfxComboTier, sfxChainBank,
  sfxWhoosh, sfxPerfect, sfxHeartbeat, sfxLightsOn,
  sfxNitroCharge, sfxNitroReady, sfxNitrous,
  sfxMenuMove, sfxMenuSelect, sfxCountdownBeep,
  setMusicEnabled, setSfxEnabled, isMusicEnabled, isSfxEnabled, applyMix,
  getMusicTrack, setMusicTrack,
} from "./audio.js";
import {
  BIOMES, drawRoad, drawRoadLine, drawDistanceHaze, drawNightShade, dayNight, project, sunShadow, distToY, lightsGlow,
} from "./road.js";
import {
  makePlayer, updatePlayer, drawPlayer, drawPlayerLights, beamAnchor, playerBox, applyCollisionLoss, drawNitroFlames,
} from "./entities/player.js";
import {
  makeTrafficSystem, updateTraffic, drawTraffic, drawNightLights, drawNearMissFlash, checkTrafficHit, knockCar, pullSpawnToHorizon,
  hitHalfX, hitHalfZ,
} from "./entities/traffic.js";
import {
  makeRacer, updateRacers, resolveBumps, draftFor, updateSling, standings, projectedTime, drawRacers, drawRacerLights,
} from "./entities/racers.js";
import { RACES, raceById, getCareer, selectRace, recordResult } from "./career.js";
import { dailyRace, getDaily, recordDaily, shareLine, roadRandom, dayLabel } from "./dailyrace.js";
import { updateSmoke, drawSmoke } from "./entities/smoke.js";
import { makeRampSystem, updateRamps, rampUnder, startJump, updateAir, carryOver, drawRamps } from "./entities/ramps.js";
import { makeCopsSystem, updateCops, drawCops, checkBarrelHit, blowUp, helisUp, BARREL_HALF_X, BARREL_HALF_Z, drawTakedownBoom, TAKEDOWN_BOOM_S } from "./entities/cops.js";
import { makeScenerySystem, updateScenery, drawScenery, drawSceneryLights } from "./scenery.js";
import {
  drawTitleScreen, drawPaused, drawCountdown, drawTutorialOverlay, drawSteerHints, drawShieldMsg,
  drawCrashImpact, drawCrashFlash, drawPerfect, drawLastLifePulse,
  drawBiomeBanner, drawZoneFlash, drawWreckFade,
  drawRaceHud, drawBumpSparks, drawRaceResults, placeWord, drawRivalMarkers, MARKER_Y,
} from "./hud.js";
import { registerServiceWorker, initInstallBanner, initInstallButton, initInstallSplash, setInstallButtonVisible } from "./pwa.js";
import {
  initUI, setRacesButtonVisible, setSoundControlsVisible, setNameButtonVisible,
  setGarageButtonVisible, showGaragePanel, renderGarage, showRacesPanel, renderRaces,
  showNameEntry, showGameOverActions, setNextRaceVisible, setShareVisible, showPauseMenu,
  showBoardPanel, renderBoard,
} from "./ui.js";
import {
  getPlayerName, setPlayerName, flushPending,
  boardFor, isDefaultName, submitTime, fetchBoard, cachedBoard, myStanding, flushPendingTimes,
} from "./leaderboard.js";
import { CARS, getSelectedId, setSelectedId, carSprite } from "./garage.js";

const canvas = document.getElementById("game");
const ctx = getCtx(canvas);
initInput(canvas);
registerServiceWorker();
initInstallBanner();
initInstallButton();
initInstallSplash();
let _lastUiState = null;   // tracks state changes to sync HTML overlays once per transition

const STATES = {
  TITLE: "TITLE",
  NAME_ENTRY: "NAME_ENTRY",
  GARAGE: "GARAGE",
  RACES: "RACES",
  TUTORIAL: "TUTORIAL",
  COUNTDOWN: "COUNTDOWN",
  RACE: "RACE",
  GAME_OVER: "GAME_OVER",     // the race results screen
  PAUSED: "PAUSED",
  BOARD: "BOARD",             // the world boards panel (over the results or the menu)
};

// First-run steering tutorial — shown once, then remembered.
const TUTORIAL_KEY = "joshua1.tutorialSeen";
// The HOLD BOTH SIDES nitro tip shows until the player has used the gesture once.
const HOLD_TIP_KEY = "joshua1.tip.nitroHold";
function holdTipDone() { try { return localStorage.getItem(HOLD_TIP_KEY) === "1"; } catch { return true; } }
function markHoldTipDone() { try { localStorage.setItem(HOLD_TIP_KEY, "1"); } catch {} }
let _tutorialSeen = false;
function hasSeenTutorial() {
  if (_tutorialSeen) return true;
  try { return localStorage.getItem(TUTORIAL_KEY) === "1"; } catch { return false; }
}
function markTutorialSeen() {
  _tutorialSeen = true;
  try { localStorage.setItem(TUTORIAL_KEY, "1"); } catch {}
}

const g = {
  state: STATES.TITLE,
  prevState: STATES.TITLE,
  mapIdx: 0,
  map: null,
  player: null,
  traffic: null,
  scenery: null,
  career: getCareer(),   // the ladder + your bests (re-read on the title and after a race)
  race: null,            // the career race being run (career.js)
  raceId: 0,             // the race the next start runs (0 = the career's selection)
  dailyOn: false,        // the race on offer is today's DAILY (picked on the RACES panel)
  dailyInfo: null,       // today's daily: its race, your best, the streak (dailyrace.js)
  shareNote: 0,          // s left of the "COPIED!" note on the results
  boardIdx: 0,           // the world board on show (boardList())
  boardFrom: null,       // the screen the boards were opened from (BACK returns there)
  racers: [],            // the five AI rivals (entities/racers.js)
  order: [],             // the running order, you included (racers.js standings)
  place: 0,              // your place right now, 1..6
  finished: false,       // you have crossed the line
  finishCoast: 0,        // s left of driving on past the line before the results
  results: null,         // what the results screen shows (endRace)
  raceTime: 0,           // seconds since GO
  topSpeedKmh: 0,
  chain: 0,              // close passes in quick succession: the blip climbs, the bar fills faster
  chainTimer: 0,
  nitroOn: false,        // a boost is burning (its end drops the engine's snarl)
  nitroFlash: 0,         // the thick edge frame the instant a boost fires
  unleashFlash: 0,       // one-shot full-frame flash on a tap-fired boost
  nitrosUsed: 0,
  bumpFx: [],            // live paint-trading sparks: { sx, sy, age, big }
  takedownFx: [],        // YOUR takedowns going up: { r: the rival, age } (cops.drawTakedownBoom)
  shieldMsg: "",         // the big transient call-out (NITRO!, 2ND PLACE ...)
  shieldMsgTimer: 0,
  msgGold: false,        // ...drawn gold for a podium
  hitStop: 0,            // seconds of gameplay FREEZE left (micro impact-pause)
  hitStopCool: 0,        // lockout so hit-stops stay an accent, not a stutter
  perfectTimer: 0,       // seconds left on the "PERFECT!" micro-pop over the car
  heartTimer: 0,         // countdown to the next heartbeat thump (last-life tension)
  goTime: 0,             // seconds on the results screen (guards the tap-to-retry)
  biome: null,           // current zone (city/tunnel/coast/bridge): road palette + scenery
  biomeIdx: -1,
  biomeName: "",
  biomeBannerTimer: 0,   // transient "- TUNNEL -" landmark banner
  biomeFlash: 0,         // brief zone-change dither flash (masks the palette cut)
  countdownTime: 0,
  countdownLastBeep: -1,
  tut: null,             // first-run steering tutorial sub-state
  playerName: getPlayerName(),
};

// ── Audio toggles ─────────────────────────────────────────────────────────────
// Toolbar buttons (top-right during gameplay) + title-screen sound controls.
const btnMusic = document.getElementById("btn-music");
const btnSfx = document.getElementById("btn-sfx");
const btnPause = document.getElementById("btn-pause");
const btnNitro = document.getElementById("btn-nitro");
const soundControls = document.getElementById("sound-controls");
const pauseSound = document.getElementById("pause-sound");
const SFX_KEY = "joshua1.sfx";
const TRACK_KEY = "joshua1.musicTrack";     // "0" | "1" | "2"
const ENGINE_KEY = "joshua1.engineStyle";   // "0" | "1" | "2"

const BUZZ_KEY = "joshua1.vibrate";         // "1" | "0" (default on, where the phone can)
function loadToggle(key) { try { const v = localStorage.getItem(key); return v === null ? true : v === "1"; } catch { return true; } }
function saveToggle(key, on) { try { localStorage.setItem(key, on ? "1" : "0"); } catch {} }
// Default music = Track 1 ("The Final Bend"): a brand-new player (no saved
// choice) starts with SFX on AND music on. A player who explicitly picked a
// track before — including OFF — keeps their saved choice.
function loadTrack() { try { const v = localStorage.getItem(TRACK_KEY); return v === null ? 1 : parseInt(v) || 0; } catch { return 1; } }
function saveTrack(n) { try { localStorage.setItem(TRACK_KEY, String(n)); } catch {} }
function loadEngine() { try { const v = localStorage.getItem(ENGINE_KEY); return v === null ? 0 : parseInt(v) || 0; } catch { return 0; } }
function saveEngine(n) { try { localStorage.setItem(ENGINE_KEY, String(n)); } catch {} }

function refreshAudioButtons() {
  const track = getMusicTrack();
  btnMusic.textContent = "♪";
  btnMusic.classList.toggle("off", track === 0 || !isMusicEnabled());
  btnSfx.textContent = isSfxEnabled() ? "🔊" : "🔇";
  btnSfx.classList.toggle("off", !isSfxEnabled());
}
// ── Title-screen sound CYCLES ────────────────────────────────────────────────
// One chip per setting; tapping advances it. The PAUSE menu still shows the
// full option rows, so no option is lost, and both routes share
// applySoundChoice() below.
const CYCLE_ORDER = { sfx: [1, 0], music: [1, 2, 0], engine: [0, 1, 2] };
const ENGINE_NAMES = ["SOFT", "DEEP", "RACE"];
function cycleValue(kind) {
  if (kind === "sfx") return isSfxEnabled() ? 1 : 0;
  if (kind === "music") return isMusicEnabled() ? getMusicTrack() : 0;
  return getEngineStyle();
}
function cycleLabel(kind, v) {
  if (kind === "sfx") return "SOUND " + (v ? "ON" : "OFF");
  if (kind === "music") return v === 0 ? "MUSIC OFF" : "MUSIC " + v;
  return "ENG " + (ENGINE_NAMES[v] || "SOFT");
}
function refreshSoundCycles() {
  if (!soundControls) return;
  soundControls.querySelectorAll(".snd-cycle").forEach((btn) => {
    const kind = btn.dataset.cycle;
    const v = cycleValue(kind);
    btn.textContent = cycleLabel(kind, v);
    btn.classList.toggle("off", (kind === "sfx" && !v) || (kind === "music" && v === 0));
  });
}

function refreshSoundControls() {
  const track = getMusicTrack();
  const sfx = isSfxEnabled();
  refreshSoundCycles();
  for (const cont of [soundControls, pauseSound]) {
    if (!cont) continue;
    cont.querySelectorAll("[data-sfx]").forEach(btn => {
      btn.classList.toggle("active", (btn.dataset.sfx === "1") === sfx);
    });
    cont.querySelectorAll("[data-music]").forEach(btn => {
      btn.classList.toggle("active", parseInt(btn.dataset.music) === track);
    });
    cont.querySelectorAll("[data-engine]").forEach(btn => {
      btn.classList.toggle("active", parseInt(btn.dataset.engine) === getEngineStyle());
    });
    cont.querySelectorAll("[data-buzz]").forEach(btn => {
      btn.classList.toggle("active", (btn.dataset.buzz === "1") === buzzOn);
    });
  }
}

// Toolbar: turn music on/off mid-race. If music was OFF (no track), turning it
// on selects the default track and starts playback live; turning it off stops it.
function toggleMusic() {
  ensureAudio();
  const turningOn = getMusicTrack() === 0 || !isMusicEnabled();
  if (turningOn) {
    if (getMusicTrack() === 0) { setMusicTrack(1); saveTrack(1); }
    setMusicEnabled(true); applyMix();
    if (g.state === STATES.RACE) startRaceMusic();
  } else {
    setMusicEnabled(false); applyMix();
    stopMusic();
  }
  refreshAudioButtons(); refreshSoundControls();
}
function toggleSfx() {
  ensureAudio();
  const on = !isSfxEnabled();
  setSfxEnabled(on); saveToggle(SFX_KEY, on);
  refreshAudioButtons(); refreshSoundControls();
}

// HAPTICS: a short buzz for the big moments only (a crash, a takedown, a full
// blast, a perfect start, a side-slam; never the frequent near misses). Phones
// with the Vibration API only
// (Android; iOS Safari has none): the pause menu's VIBRATE row turns it off,
// and is hidden where it couldn't do anything.
let buzzOn = loadToggle(BUZZ_KEY);
const canBuzz = () => typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
function buzz(pattern) {
  if (!buzzOn || !canBuzz()) return;
  try { navigator.vibrate(pattern); } catch {}
}
{
  const row = document.getElementById("buzz-row");
  if (row && !canBuzz()) row.style.display = "none";
}

// Restore persisted preferences.
const _initTrack = loadTrack();
setMusicTrack(_initTrack);
setMusicEnabled(_initTrack > 0);
setSfxEnabled(loadToggle(SFX_KEY));
setEngineStyle(loadEngine());
refreshAudioButtons();
refreshSoundControls();
btnMusic.addEventListener("click", toggleMusic);
btnSfx.addEventListener("click", toggleSfx);
btnPause.addEventListener("click", () => pauseGame());
// The hovering NITRO button — fires on pointerdown (zero tap latency), only
// meaningful while the bar is full. Visibility is synced per-frame.
btnNitro.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  e.stopPropagation();
  if (g.state === STATES.RACE && nitroReady()) {
    ensureAudio();
    fireNitro();
  }
});

// Show the NITRO button exactly while it can be pressed. Called every frame
// from render() — cheap (touches the DOM only when the state flips).
let _nitroBtnShown = false;
function syncNitroButton() {
  const show = g.state === STATES.RACE && !(g.wreck > 0) && nitroReady();
  if (show !== _nitroBtnShown) {
    _nitroBtnShown = show;
    btnNitro.classList.toggle("show", show);
  }
}

// Shared handler for a .snd-opt tap — used by BOTH the title-screen controls and
// the pause-menu controls.
function applySoundChoice(btn) {
  ensureAudio();
  if (btn.dataset.sfx !== undefined) {
    const on = btn.dataset.sfx === "1";
    setSfxEnabled(on); saveToggle(SFX_KEY, on);
  }
  if (btn.dataset.music !== undefined) {
    const track = parseInt(btn.dataset.music);
    setMusicTrack(track); saveTrack(track);
    stopMusic();
    if (track > 0) {
      setMusicEnabled(true); applyMix();
      // Live race → the map's track; title → a preview. (Paused: context is
      // suspended, so resume restarts the chosen track.)
      if (g.state === STATES.RACE) startRaceMusic();
      else if (g.state !== STATES.PAUSED) startMusic("city");
    } else {
      setMusicEnabled(false); applyMix();
    }
  }
  if (btn.dataset.engine !== undefined) {
    const style = parseInt(btn.dataset.engine);
    setEngineStyle(style); saveEngine(style);   // rebuilds the engine live if it's running
  }
  if (btn.dataset.buzz !== undefined) {
    buzzOn = btn.dataset.buzz === "1"; saveToggle(BUZZ_KEY, buzzOn);
    if (buzzOn) buzz(25);                      // a taste of it
  }
  refreshAudioButtons();
  refreshSoundControls();
}
const onSndClick = (e) => { const btn = e.target.closest(".snd-opt"); if (btn) applySoundChoice(btn); };
const onCycleClick = (e) => {
  const btn = e.target.closest(".snd-cycle");
  if (!btn) return;
  const kind = btn.dataset.cycle;
  const order = CYCLE_ORDER[kind];
  if (!order) return;
  const cur = cycleValue(kind);
  const next = order[(Math.max(0, order.indexOf(cur)) + 1) % order.length];
  applySoundChoice({ dataset: { [kind]: String(next) } });
};
soundControls.addEventListener("click", onCycleClick);
if (pauseSound) pauseSound.addEventListener("click", onSndClick);

function ensureAudio() { initAudio(); resumeAudio(); applyMix(); }
// The race's music from the top: in the last kilometre it comes back lifted.
function startRaceMusic() {
  startMusic(g.map.music);
  const last = !!(g.finalCalled && !g.finished);
  setMusicIntensity(last ? 2 : 0);
  if (last) setMusicLift(true);
}
function stopAllLoopingSfx() { stopEngine(); setEngineNitro(false); stopHeliSound(); g._heliSoundOn = false; }

// Pause/resume helpers — pausing silences music + engine (and suspends the audio
// context) so sound stops IMMEDIATELY, even mid-note. Resuming restarts both.
function pauseGame() {
  if (g.state !== STATES.RACE) return;
  // Mid-wreck the race is already over: finish it now (a DNF) instead of
  // pausing a dead race that RESTART or QUIT would then throw away. Covers the
  // auto-pause too — a phone locking during the wreck.
  if (g.wreck > 0) { g.wreck = 0; endRace(true); return; }
  g.prevState = g.state;
  g.state = STATES.PAUSED;
  clearPresses();          // don't let race input leak in and instantly resume
  stopMusic();
  stopAllLoopingSfx();
  suspendAudio();
}
function resumeGame() {
  if (g.state !== STATES.PAUSED) return;
  g.state = g.prevState || STATES.RACE;
  if (g.state === STATES.RACE) {
    startRaceMusic();
    startEngine();
    if (g.player && g.player.boost > 0) setEngineNitro(true);
  }
}

// Auto-pause whenever the app is backgrounded — minimised, tab/app switched, or
// the phone's BACK button is pressed. A race pauses; the player taps to resume.
function autoPause() {
  // Release everything HELD first: backgrounding takes a touch or key away
  // without the browser ever delivering touchend/keyup, so the steer would
  // stay latched and the car would turn by itself on resume.
  releaseAllInput();
  if (g.state === STATES.RACE) pauseGame();
  else { stopMusic(); stopAllLoopingSfx(); }
  suspendAudio();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) autoPause(); else resumeAudio();
});
window.addEventListener("pagehide", autoPause);   // back button / navigation away
window.addEventListener("blur", autoPause);       // app switch / minimise
window.addEventListener("focus", () => resumeAudio());

// ── RACE SETUP ────────────────────────────────────────────────────────────────
// The grid: three rivals on the front row, you in the middle of the back row
// between the two quickest. Paces and skills spread across the race's range;
// the liveries rotate with the race so the same car isn't always the slowest.
function makeField(race, map) {
  const mine = getSelectedId();
  const liveries = CARS.filter((c) => !c.sprite && c.id !== mine);   // the Ferrari paint jobs
  // A staggered grid, slowest at the back: you start last in lane 2 with a clear
  // lane to launch into (the cars are solid — a car right in front of you would
  // box you in off the line), the two slowest rivals diagonally ahead, the three
  // quickest on the front row with the very quickest up your lane, 24 m away.
  const slots = [{ lane: 1, z: 12 }, { lane: 3, z: 12 }, { lane: 0, z: 24 }, { lane: 4, z: 24 }, { lane: 2, z: 24 }];
  const n = Math.min(RACE.rivals, slots.length);
  const field = [];
  for (let i = 0; i < n; i++) {
    const f = n > 1 ? i / (n - 1) : 0;                  // 0 the slowest .. 1 the quickest
    const car = liveries[(i + (race.daily ? race.liveryShift : race.id)) % liveries.length];
    field.push(makeRacer({
      id: i + 1, name: car.name, carId: car.id, sprite: carSprite(car.id), swatch: car.swatch,
      z: slots[i].z, lane: slots[i].lane, halfRoad: map.roadHalfWidth,
      pace: race.pace[0] + (race.pace[1] - race.pace[0]) * f,
      skill: race.skill[0] + (race.skill[1] - race.skill[0]) * f,
    }));
  }
  return field;
}

function newRaceSetup() {
  g.map = MAPS[MAP_LIST[g.mapIdx]];
  g.career = getCareer();
  g.race = g.dailyOn ? dailyRace() : raceById(g.raceId || g.career.selected);
  g.raceId = g.race.id;
  g.player = makePlayer();
  g.player.name = (g.playerName || "PLAYER1").slice(0, 10);
  g.player.swatch = (CARS.find((c) => c.id === getSelectedId()) || CARS[0]).swatch;
  // TRAFFIC: rows spaced and partly filled per the race (updateRace then makes
  // it busier toward the line and breathe in surges and lulls).
  const tr = g.race.traffic;
  g.trafficGap0 = RACE.raceRowGap / (0.6 + 0.4 * tr);
  // THE DAILY'S ROAD is the same for everyone, so its board is a fair fight:
  // its traffic rows and its ramps roll the day's own seeded streams, and the
  // traffic's density and spacing follow the distance down the road
  // (roadRhythm), not the clock. A career race rolls fresh every time.
  const daily = !!g.race.daily;
  g.traffic = makeTrafficSystem({ rowGapZ: g.trafficGap0, rand: daily ? roadRandom(g.race.day, "traffic") : null });
  if (daily) g.traffic.rhythm = roadRhythm;
  g.traffic.keep = RACE.raceKeep[0] + RACE.raceKeep[1] * tr;
  g.traffic.nextRowZ = RACE.firstTrafficZ;              // a clean launch off the grid
  g.racers = makeField(g.race, g.map);
  g.ramps = makeRampSystem(daily ? roadRandom(g.race.day, "ramps") : null);
  g.cops = makeCopsSystem();
  g._heliSoundOn = false;
  g.order = standings([g.player, ...g.racers]);
  g.place = g.order.indexOf(g.player) + 1;
  g.scenery = makeScenerySystem();
  g.biomeIdx = -1;
  setBiomeAt(0);
  for (let i = 0; i < 25; i++) updateScenery(g.scenery, 0, g.map, 0.016, SPAWN.sceneryPerMeter, 0, g.biome);
  startEngine();
  g.raceTime = 0;
  g.topSpeedKmh = 0;
  g.finished = false;
  g.finishCoast = 0;
  g.results = null;
  g.chain = 0;
  g.chainTimer = 0;
  g.nitroOn = false;
  g.nitroFlash = 0;
  g.unleashFlash = 0;
  g.nitrosUsed = 0;
  g.lastPlace = 0;       // last frame's place (callouts on a gain)
  g.placeCool = 0;
  g.placeFlash = 0;      // the HUD place flashes after a change...
  g.placeUp = false;     // ...green for a gain, red for a loss
  g.takedowns = 0;
  g.finalCalled = false;
  g.bothT = 0;           // how long both sides have been held
  g.holdOn = false;      // a both-sides nitro burn is running
  g.holdTip = !holdTipDone();
  g.bumpFx = [];
  g.takedownFx = [];
  g.biomeBannerTimer = 0;
  g.biomeFlash = 0;
  g.shieldMsg = "";
  g.shieldMsgTimer = 0;
  g.msgGold = false;
  g.crashFx = 0;            // metal-on-metal impact burst at the car
  g.crashFlash = 0;         // the red screen pop that goes with it
  g.crashX = 0;             // screen x the burst is pinned to
  g.lightsOn = false;       // headlights state last frame (fires the click once)
  g.wreck = 0;              // seconds left of the race-ending wreck beat (0 = racing)
  g.hitStop = 0;
  g.hitStopCool = 0;
  g.perfectTimer = 0;
  g.heartTimer = 0;
}

// The daily's traffic rhythm, by DISTANCE: the career's rhythm (busier toward
// the line, breathing in surges and lulls), with the wave laid along the road,
// one surge and lull every RACE.densityWavePeriod seconds at top speed. Asked
// for each row as it's laid (traffic.js spawnRow), so every driver meets the
// same rows in the same places however fast they go.
function roadRhythm(z) {
  const prog = Math.min(1, Math.max(0, z / g.race.length));
  const wave = Math.sin((z / (RACE.densityWavePeriod * PHYS.maxSpeed)) * Math.PI * 2);
  return {
    densityMul: RACE.raceDensityStart + (RACE.raceDensityEnd - RACE.raceDensityStart) * prog,
    rowGapZ: g.trafficGap0 * (1 - RACE.densityWaveAmp * wave) / (1 + 0.25 * prog),
  };
}

// The zone you're driving through: a change every RACE.biomeLenM, starting from
// the race's own opening zone, announced by a banner and a masking flash.
function setBiomeAt(z) {
  const idx = (g.race.biome + Math.floor(Math.max(0, z) / RACE.biomeLenM)) % BIOMES.length;
  if (idx === g.biomeIdx) return;
  const first = g.biomeIdx < 0;
  g.biomeIdx = idx;
  g.biome = BIOMES[idx];
  g.biomeName = g.biome.name;
  if (!first) {
    g.biomeBannerTimer = 2.0;
    g.biomeFlash = 0.22;
    sfxMenuMove();                 // a soft "new zone" chirp
  }
}

// One callout at a time. A low-priority one (a place gained, prio 0) never
// covers a more important one still on screen (FULL TANK!, TAKEDOWN!...).
function callout(msg, secs, gold = false, prio = 1) {
  if (g.shieldMsgTimer > 0 && prio < (g.msgPrio || 0)) return;
  g.shieldMsg = msg;
  g.shieldMsgTimer = secs;
  g.msgGold = gold;
  g.msgPrio = prio;
}

// ── NITRO ─────────────────────────────────────────────────────────────────────
function nitroReady() {
  return !!g.player && g.player.nitro >= 1 && g.player.boost <= 0 && !g.finished;
}
function addNitro(v) {
  const p = g.player;
  if (p.boost > 0 || g.finished || p.nitro >= 1) return;
  p.nitro = Math.min(1, p.nitro + v);
  if (p.nitro >= 1) { callout("FULL TANK!", 1.4); sfxNitroReady(); }
  // First time there's something in the tank (until they've used it once):
  // tell them how to spend it.
  else if (g.holdTip && p.nitro >= 0.3 && !p.nitroHold) {
    g.holdTip = false;
    callout("HOLD BOTH: NITRO", 2.2);
  }
}
// FULL BLAST: a full tank fired in one tap (the NITRO button, or Enter): the car
// surges to RACE.blastFactor x top speed for RACE.nitroDuration seconds — harder
// than burning it by holding both sides. It is ONLY a speed boost — a crash during
// it is a crash like any other, and puts it out. Spectacle within the dizzy
// rule: an 80 ms hit-stop beat, a one-shot dither flash + the thick edge frame,
// and the engine's nitrous snarl.
function fireNitro() {
  const p = g.player;
  p.nitro = 0;
  p.boost = RACE.nitroDuration;
  p.blast = true;
  p.blastExtra = 0;          // near misses can keep it burning (onNearMiss)
  p.nitroHold = false;
  g.nitroOn = true;
  g.nitrosUsed += 1;
  g.nitroFlash = 0.18;
  g.unleashFlash = 0.25;
  g.hitStop = Math.max(g.hitStop, 0.08);
  callout("FULL BLAST!", 1.2);
  sfxNitrous();
  buzz(30);
  setEngineNitro(true);
}

// HOLD BOTH SIDES: burn the tank, any amount, while two thumbs stay down (after
// RACE.nitroHoldDelay, so a reversal's overlap can't blip it). Not during a full
// blast, and never past the line.
function updateNitroHold(dt, input) {
  const p = g.player;
  g.bothT = input.both ? g.bothT + dt : 0;
  const hold = g.bothT >= RACE.nitroHoldDelay && p.boost <= 0 && p.nitro > 0 && !g.finished;
  if (hold) {
    p.nitro = Math.max(0, p.nitro - dt / RACE.nitroHoldSeconds);
    if (!g.holdOn) {
      g.holdOn = true;
      g.nitrosUsed += 1;
      sfxNitroCharge(2);
      if (g.holdTip || !holdTipDone()) { g.holdTip = false; markHoldTipDone(); }
    }
  } else g.holdOn = false;
  p.nitroHold = hold;
}

// Stereo position of something at lateral x on the road, relative to the car
// (-0.8 … +0.8 — never hard-panned, it should still read as "here").
function panFor(x) {
  return Math.max(-1, Math.min(1, (x - g.player.x) / g.map.roadHalfWidth)) * 0.8;
}

// A close pass through traffic: the feel (whoosh, PERFECT! and its throttled
// freeze) plus nitro. Passes in quick succession are a CHAIN: the blip climbs
// and each one fills a little more.
function onNearMiss(tightness, daylight = 99, side = 0) {
  if (daylight <= RACE.shaveWhooshPx) sfxWhoosh(1 - daylight / RACE.shaveWhooshPx, side * 0.6);
  if (daylight <= RACE.shavePerfectPx) {
    g.perfectTimer = 0.5;
    sfxPerfect();
    if (g.hitStopCool <= 0) {
      g.hitStop = Math.max(g.hitStop, 0.06);
      g.hitStopCool = RACE.hitStopCooldown;
    }
  }
  g.chain += 1;
  g.chainTimer = RACE.comboWindow;
  sfxCombo(g.chain);
  // A near miss during a FULL BLAST keeps it burning, up to blastExtendMax.
  const p = g.player;
  if (p.boost > 0 && p.blast && !g.finished) {
    const add = Math.min(daylight <= RACE.shavePerfectPx ? RACE.blastExtendPerfect : RACE.blastExtendNM,
      RACE.blastExtendMax - (p.blastExtra || 0));
    if (add > 0) { p.boost += add; p.blastExtra = (p.blastExtra || 0) + add; sfxNitroCharge(2); }
  }
  const before = g.player.nitro;
  addNitro(RACE.nitroPerNearMiss * (1 + 0.5 * (tightness || 0)) * (1 + 0.1 * Math.min(5, g.chain - 1)));
  if (before < 0.7 && g.player.nitro >= 0.7 && g.player.nitro < 1) sfxNitroCharge(1);
}

// Paint-trading between racers: sparks where they touched; the thud when it's you.
// A rival you touch is marked: if it hits traffic in the next moments, that's
// YOUR takedown (rivalCrashed).
function onBump(a, b, kind) {
  const p = g.player;
  if (kind === "slam") buzz(25);
  if (a === p) b.youHitAt = g.raceTime;
  else if (b === p) a.youHitAt = g.raceTime;
  const mid = { z: (a.z + b.z) / 2, x: (a.x + b.x) / 2 };
  const s = project(g.map, p.z, p.x, mid);
  if (s && s.sy > 9 && s.sy < H - 22) {
    // (a SIDE-SLAM you're in throws the bigger burst)
    g.bumpFx.push({ sx: s.sx, sy: s.sy, age: 0, big: kind === "slam" && (a === p || b === p) });
    if (g.bumpFx.length > 8) g.bumpFx.shift();
  }
  if (a === p || b === p) sfxBump(panFor((a === p ? b : a).x));
}
// A rival ran into traffic: you see (and hear) it when it happens in view. If
// you'd just shoved it, it's a TAKEDOWN: a callout, a chime and a slug of nitro
// — and it holds a GRUDGE (racers.js) for the rest of the race. Take the same
// rival down AGAIN and the tank fills right up. A barrel that puts it OUT is
// called: WRECKED! when you put it there, else its name.
function rivalCrashed(r, what) {
  if (Math.abs(r.z - g.player.z) < 100) {
    onBump(r, r);
    if (!(what && what.flame !== undefined)) sfxBump(panFor(r.x));   // (a barrel has its own bang)
  }
  if (!g.finished && g.raceTime - (r.youHitAt ?? -99) < RACE.takedownWindow) {
    r.youHitAt = -99;
    g.takedowns += 1;
    const again = r.grudge > 0;
    r.grudge = (r.grudge || 0) + 1;
    sfxChainBank(again ? 6 : 4);
    buzz([20, 50, 25]);
    if (again) { addNitro(1); callout("TAKEDOWN X2!", 1.6, true); }
    else { callout("TAKEDOWN!", 1.4, true); addNitro(RACE.takedownNitro); }
    // ...and it goes up, on the car as it spins out (drawn in drawWorld).
    if (Math.abs(r.z - g.player.z) < 100) {
      g.takedownFx.push({ r, age: 0 });
      if (g.takedownFx.length > 4) g.takedownFx.shift();
    }
    if (r.out) callout("WRECKED!", 1.6, true);
  } else if (r.out && !g.finished) callout(r.name + " OUT!", 1.6, true);
}

function raceEnv() {
  return { t: g.raceTime, traffic: g.traffic, map: g.map, player: g.player, raceLen: g.race.length, onCrash: rivalCrashed, ramps: g.ramps,
    cops: g.cops, copsEnv: copsEnv() };
}
// What the choppers need each frame (and the sound of a barrel going up near you).
function copsEnv() {
  const p = g.player;
  return {
    playerZ: p.z, playerX: p.x, playerSpeed: p.speed, map: g.map, traffic: g.traffic, ramps: g.ramps,
    prog: Math.min(1, p.z / g.race.length),
    onDrop: sfxBarrelDrop,
    onBoom: (b) => { if (Math.abs(b.z - g.player.z) < 110) sfxExplosion(); },
  };
}

// Back on the ground after a ramp: a thump, and nitro for the air, more for
// every car you flew over (one you'd have come down on included: carryOver).
function landed() {
  const p = g.player, n = p.airOver || 0;
  p.airOver = 0;
  sfxLand();
  buzz(20);
  if (g.finished) return;
  addNitro(RACE.rampNitro + RACE.rampNitroPerCar * n);
  callout(n ? "BIG AIR!" : "AIR!", 1.0, n > 0, 0);
}

// Take a hit from traffic: lose a life, the chain and the nitro. Returns true if
// that was the third (the race is over: the wreck plays, then a DNF).
function takeHit() {
  sfxCrash();
  buzz(45);
  // The crash BEAT — a red screen pop plus a shard burst pinned to the car. The
  // hit-stop is added by the caller only when the race continues.
  g.crashFx = RACE.crashFxDur;
  g.crashFlash = RACE.crashFlashDur;
  g.crashX = (W / 2 + g.map.biasX + g.player.x) | 0;
  g.player.lives -= 1;
  g.chain = 0; g.chainTimer = 0;
  g.player.nitro = 0;                   // a crash costs your nitro...
  g.player.boost = 0;                   // ...and puts out a running boost
  g.player.blast = false;
  g.player.nitroHold = false;
  g.player.sling = 0; g.player.towT = 0; g.player.towOf = null;   // ...and any tow
  // RECOVERY BEAT: the next couple of spawned rows open up, starting at the
  // horizon, so one crash doesn't chain straight into the next.
  if (g.traffic) {
    pullSpawnToHorizon(g.traffic, g.player.z);
    g.traffic.phrase = { type: "breather", left: RACE.crashBreatherRows, dir: 1 };
  }
  if (g.player.lives <= 0) { beginWreck(); return true; }
  return false;
}

// THE WRECK — the race-ending crash plays out before the results: an impact
// freeze, then the world rolls on in slow motion round the stopped car while
// the music tape-stops and the engine dies, then the results (a DNF).
function beginWreck() {
  g.wreck = RACE.wreckSeconds;
  g.hitStop = Math.max(g.hitStop, RACE.crashHitStop);
  g.player.invuln = 0;          // a wreck is solid, not the respawn blink
  tapeStopMusic(RACE.wreckSeconds);
  engineWindDown(RACE.wreckSeconds);
}

function updateWreck(dt) {
  const sdt = dt * RACE.wreckTimeScale;
  const p = g.player;
  p.speed = Math.max(0, p.speed * (1 - Math.min(1, dt * 3)));
  p.z += p.speed * sdt;
  if (p.bounce) {
    const step = p.bounce * Math.min(1, sdt * 12);
    const bound = g.map.roadHalfWidth - PHYS.carHalfWidth;
    p.x = Math.max(-bound, Math.min(bound, p.x + step));
    p.bounce -= step;
    if (Math.abs(p.bounce) < 0.1) p.bounce = 0;
  }
  g.raceTime += sdt;
  updateTraffic(g.traffic, sdt, p.z, g.map, { playerX: p.x }, 0, false);
  updateRacers(g.racers, sdt, raceEnv());
  updateCops(g.cops, sdt, copsEnv());
  updateSmoke(p, sdt);
  decayFx(dt);
  g.wreck = Math.max(0, g.wreck - dt);
  if (g.wreck === 0) endRace(true);
}

// You crossed the line: your time is taken at the line itself, the place is
// called, and the race runs on for RACE.finishCoast before the results.
function crossLine() {
  const p = g.player;
  g.finished = true;
  p.finished = true;
  p.finishTime = g.raceTime - (p.z - g.race.length) / Math.max(1, p.speed);
  g.finishCoast = RACE.finishCoast;
  g.order = standings([p, ...g.racers]);
  g.place = g.order.indexOf(p) + 1;
  callout(g.place === 1 ? "YOU WIN!" : placeWord(g.place) + " PLACE", RACE.finishCoast, g.place <= 3);
  if (g.place <= 3) playFlourish(); else sfxMenuSelect();
  p.boost = 0;
  p.blast = false;
  p.nitroHold = false;
  p.sling = 0;
  if (g.nitroOn) { g.nitroOn = false; setEngineNitro(false); }
}

function beginCountdown() {
  stopMusic();                 // stop any title-screen preview music
  newRaceSetup();
  g.countdownTime = 0;
  g.countdownLastBeep = -1;
  armStart();
  g.state = STATES.COUNTDOWN;
}

// THE START: the cars go on the GO beep. A fresh tap right on GO is a PERFECT
// START (the car leaves the line already rolling); one in the half second
// before is TOO EARLY! (it bogs). `rel` is the time from GO, negative before
// it. The first tap in that window decides it; a thumb already down when the
// count began never counts, nor does a tap earlier in the count.
function armStart() {
  const inp = getInput();
  g.startHeld = inp.steer !== 0 || inp.both;
  g.startCall = null;
}
function watchStart(rel) {
  if (g.startCall) return;
  const inp = getInput(), held = inp.steer !== 0 || inp.both;
  const press = held && !g.startHeld;
  g.startHeld = held;
  if (rel > RACE.startLateS) { g.startCall = "none"; return; }
  if (!press || rel < -RACE.startJumpS) return;
  const p = g.player;
  if (rel < -RACE.startEarlyS) {
    g.startCall = "early";
    p.bog = RACE.startBogS;
    callout("TOO EARLY!", 1.0);
    sfxBump(0);
  } else {
    g.startCall = "perfect";
    if (rel < 0) p.launchKick = RACE.startKick;
    else p.speed += RACE.startKick;
    callout("PERFECT START!", 1.2, true);
    p.tyreSmoke = RACE.perfectSmokeS;        // the rear tyres light up off the line
    sfxPerfect();
    buzz(20);
  }
}

function beginRace() {
  startRaceMusic();
  startEngine();              // safe no-op if already running (e.g. from countdown)
  g.player.raceTime = 0;
  g.raceTime = 0;
  // A PERFECT START tapped just before GO: off the line already rolling.
  g.player.speed += g.player.launchKick || 0;
  g.player.launchKick = 0;
  g.state = STATES.RACE;
}

// The race is over for you — finished, or a DNF. Every rival still racing is
// given the time it would cross the line at its current pace, the order is
// settled, and the career takes the result.
function endRace(dnf) {
  stopMusic();
  stopAllLoopingSfx();
  const p = g.player, L = g.race.length, t = g.raceTime;
  const rows = [p, ...g.racers].map((r) => ({
    name: r.isPlayer ? p.name : r.name,
    swatch: r.swatch,
    sprite: r.isPlayer ? null : r.sprite,   // the podium parks the top three (yours: your livery)
    isPlayer: !!r.isPlayer,
    time: r.isPlayer ? (dnf ? Infinity : p.finishTime) : projectedTime(r, t, L),
  })).sort((a, b) => a.time - b.time);
  const place = dnf ? null : rows.findIndex((r) => r.isPlayer) + 1;
  if (g.race.daily) {
    // TODAY'S DAILY: your best and first try of the day, and the streak. The
    // career is untouched.
    const d = recordDaily(place, dnf ? 0 : p.finishTime, g.race.day);
    g.dailyInfo = getDaily(g.race.day);
    g.results = {
      raceId: 0, raceName: g.race.name, rows, place, dnf,
      time: dnf ? 0 : p.finishTime, newBest: d.newBest, unlockedNext: 0, nextId: 0,
      daily: true, day: g.race.day, streak: d.streak, streakUp: d.streakUp, milestone: d.milestone,
      freezeUsed: d.freezeUsed, freezeEarned: d.freezeEarned,
      first: g.dailyInfo.first, best: g.dailyInfo.best, tries: g.dailyInfo.tries,
    };
    if (d.milestone) playFlourish();
  } else {
    const res = recordResult(g.race.id, place, dnf ? 0 : p.finishTime);
    g.career = getCareer();
    g.results = {
      raceId: g.race.id, raceName: g.race.name, rows, place, dnf,
      time: dnf ? 0 : p.finishTime,
      newBest: res.newBest, unlockedNext: res.unlockedNext,
      nextId: g.race.id < RACES.length && g.career.unlocked > g.race.id ? g.race.id + 1 : 0,
      need: g.race.unlock, lastRace: g.race.id === RACES.length,
    };
    if (res.unlockedNext) playFlourish();
  }
  postToBoard(g.results);
  g.shareNote = 0;
  g.goTime = 0;        // guards the tap-to-retry so the final touch can't insta-restart
  // Drop any input queued during the race, or the tap the player was holding
  // would auto-retry the moment the guard expires.
  clearPresses();
  g.state = STATES.GAME_OVER;
}

// THE WORLD BOARD: a finished race goes up on its board (the career race, or
// today's daily) under your name, and the results say where it put you once
// the board answers. Never a DNF, and never under PLAYER1, the name everyone
// starts with: the results ask for a name instead.
function postToBoard(res) {
  res.boardId = boardFor(g.race);
  if (res.dnf || !res.boardId) return;
  if (isDefaultName(g.playerName)) { res.board = { state: "noname" }; return; }
  res.board = { state: "sending" };
  submitTime({ board: res.boardId, name: g.playerName, time: res.time, car: getSelectedId() }).then((r) => {
    if (r.ok) {
      res.board = { state: "ok", rank: r.rank, total: r.total, pb: r.pb, record: r.rank === 1 && r.pb };
      if (res.board.record && g.results === res && g.state === STATES.GAME_OVER) sfxComboTier(7);
    } else res.board = { state: r.offline ? "offline" : "none" };
  }, () => { res.board = { state: "offline" }; });
}

// ── World boards ── the top 20 on each race's board, flipped through with the
// arrows: today's daily first, then the eight career races.
function boardList() { return [boardFor(dailyRace()), ...RACES.map((r) => boardFor(r))]; }
function boardTitle(id) {
  if (id[0] === "d") { const day = id.slice(1); return "DAILY " + dayLabel(day) + " - " + dailyRace(day).name; }
  const r = raceById(Number(id.slice(1)));
  return "RACE " + r.id + " - " + r.name;
}
function swatchColor(carId) {
  const car = CARS.find((c) => c.id === carId);
  return car && car.swatch != null ? PALETTE[car.swatch] : null;
}
function showBoard(id, data, loading) {
  renderBoard({
    title: boardTitle(id),
    entries: ((data && data.entries) || []).map((e) => ({ ...e, color: swatchColor(e.car) })),
    total: data ? data.total : 0,
    loading, offline: !!(data && data.offline), unconfigured: !!(data && data.unconfigured),
    me: isDefaultName(g.playerName) ? null : { name: g.playerName, standing: myStanding(id, g.playerName) },
  });
}
// Show the board on the list at g.boardIdx: this phone's last copy at once,
// then the live one when it lands (unless you've flipped on by then).
function loadBoard() {
  const id = boardList()[g.boardIdx];
  g.boardShown = id;
  showBoard(id, cachedBoard(id), true);
  fetchBoard(id).then((data) => { if (g.state === STATES.BOARD && g.boardShown === id) showBoard(id, data, false); });
}
function openBoard(id) {
  ensureAudio();
  sfxMenuSelect();
  const list = boardList();
  g.boardFrom = g.state;
  g.boardIdx = Math.max(0, list.indexOf(id));
  g.state = STATES.BOARD;
  clearPresses();
  loadBoard();
}
function stepBoard(d) {
  const n = boardList().length;
  g.boardIdx = (g.boardIdx + d + n) % n;
  sfxMenuMove();
  loadBoard();
}
function closeBoard() {
  ensureAudio();
  sfxMenuSelect();
  g.state = g.boardFrom || STATES.TITLE;
  g.boardFrom = null;
  clearPresses();
}
function updateBoard() {
  if (consumePress("ArrowLeft")) stepBoard(-1);
  else if (consumePress("ArrowRight")) stepBoard(1);
  else if (consumePress("Escape", "Enter", " ")) { closeBoard(); return; }
  consumeAnyPress();
}

// ─── Updates ──────────────────────────────────────────────────────────────────
function updateTitle() {
  // While the first-load install splash is up it overlays the canvas (so taps
  // are already blocked) — swallow any stray keypress too.
  const splash = document.getElementById("install-splash");
  if (splash && splash.classList.contains("show")) { consumeAnyPress(); return; }
  if (consumeAnyPress()) {
    ensureAudio();
    sfxMenuSelect();
    beginPlay();
  }
}

// Start the race the career has selected. First-timers get the interactive
// steering tutorial first; everyone else drops into the countdown.
function beginPlay() {
  g.raceId = getCareer().selected;
  if (hasSeenTutorial()) beginCountdown();
  else enterTutorial();
}

function openNameEntry() {
  ensureAudio();
  sfxMenuSelect();
  g.state = STATES.NAME_ENTRY;
}
function confirmName(name) {
  g.playerName = setPlayerName(name);
  ensureAudio();
  sfxMenuSelect();
  g.state = STATES.TITLE;
}
function updateNameEntry() {
  if (consumePress("Escape")) g.state = STATES.TITLE;
  consumeAnyPress();   // swallow other stray presses while typing
}

// ── Garage ── Every car is yours from the first run; this is about CHOOSING.
function openGarage() {
  ensureAudio();
  sfxMenuSelect();
  g.state = STATES.GARAGE;
}
function refreshGarage() {
  renderGarage({ cars: CARS, selected: getSelectedId(), spriteFor: carSprite });
}
function updateGarage() {
  if (consumePress("Escape", "Enter", " ")) g.state = STATES.TITLE;
  consumeAnyPress();
}

// ── Races ── The career ladder: pick any race you've unlocked.
function openRaces() {
  ensureAudio();
  sfxMenuSelect();
  g.state = STATES.RACES;
}
function refreshRaces() {
  g.career = getCareer();
  g.dailyInfo = getDaily();
  renderRaces({ races: RACES, career: g.career, daily: g.dailyInfo, dailyOn: g.dailyOn });
}
// SHARE (daily results): the phone's share sheet where there is one, else the
// clipboard, with a "COPIED!" note on the results.
function shareDaily() {
  const r = g.results;
  if (!r || !r.daily || r.dnf) return;
  ensureAudio(); sfxMenuSelect();
  const b = r.board && r.board.state === "ok" ? r.board : null;
  const text = shareLine({ day: r.day, name: r.raceName, place: r.place, time: r.time, streak: r.streak,
    rank: b ? b.rank : 0, total: b ? b.total : 0 });
  try {
    if (navigator.share) { navigator.share({ text }).catch(() => {}); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => { g.shareNote = 1.6; }, () => {});
    }
  } catch {}
}
function updateRacesPanel() {
  if (consumePress("Escape", "Enter", " ")) g.state = STATES.TITLE;
  consumeAnyPress();
}

function playAgain() {
  ensureAudio();
  sfxMenuSelect();
  if (g.race) g.raceId = g.race.id;
  beginCountdown();
  // INSTANT RETRY: skip most of the 3-2-1 so a retry starts in ~0.8 s.
  g.countdownTime = Math.max(0, RACE.countdownSeconds - RACE.retryCountS);
  g.countdownLastBeep = Math.floor(g.countdownTime);   // suppress the earlier beeps
}
function nextRace() {
  if (!g.results || !g.results.nextId) return;
  ensureAudio();
  sfxMenuSelect();
  selectRace(g.results.nextId);
  g.raceId = g.results.nextId;
  beginCountdown();
}

// Build a minimal demo world (road + car + scenery) as the backdrop for the
// first-run interactive steering tutorial.
function enterTutorial() {
  g.map = MAPS[MAP_LIST[g.mapIdx]];
  g.player = makePlayer();
  g.scenery = makeScenerySystem();
  for (let i = 0; i < 25; i++) updateScenery(g.scenery, 0, g.map, 0.016, SPAWN.sceneryPerMeter);
  g.tut = { phase: "demo", timer: 0, targetX: 0, demoSide: 0, rightDone: false, leftDone: false, nudgeUntil: 0 };
  g.state = STATES.TUTORIAL;
}

// Interactive tutorial: a "watch" auto-demo, then a "practice" gate (tap right
// → nudge ✓, tap left → nudge ✓), then "done" (tap to race). Esc skips.
function updateTutorial(dt) {
  if (consumePress("Escape")) { markTutorialSeen(); beginCountdown(); return; }
  const tut = g.tut;
  const input = getInput();
  g.player.z += 28 * dt;
  updateScenery(g.scenery, g.player.z, g.map, dt, SPAWN.sceneryPerMeter);
  tut.timer += dt;
  if (tut.phase === "demo") {
    if (tut.timer < 1.2) { tut.demoSide = 1; tut.targetX = 26; }
    else if (tut.timer < 2.4) { tut.demoSide = -1; tut.targetX = -26; }
    else if (tut.timer < 3.0) { tut.demoSide = 0; tut.targetX = 0; }
    else { tut.phase = "practice"; tut.targetX = 0; }
  } else if (tut.phase === "practice") {
    if (performance.now() > tut.nudgeUntil) tut.targetX = 0;
    if (!tut.rightDone) {
      if (input.steer > 0.5) { tut.rightDone = true; tut.targetX = 22; tut.nudgeUntil = performance.now() + 450; ensureAudio(); sfxPickup(); }
    } else if (!tut.leftDone) {
      if (input.steer < -0.5) { tut.leftDone = true; tut.targetX = -22; tut.nudgeUntil = performance.now() + 450; ensureAudio(); sfxPickup(); }
    } else {
      tut.targetX = 0;
      consumeAnyPress();
      tut.phase = "done";
    }
  } else {
    if (consumePress("Enter", " ", "Touch")) { ensureAudio(); sfxMenuSelect(); markTutorialSeen(); beginCountdown(); return; }
  }
  g.player.x += (tut.targetX - g.player.x) * Math.min(1, dt * 8);
}

function updateCountdown(dt) {
  if (consumePress("Escape")) { stopAllLoopingSfx(); g.state = STATES.TITLE; return; }
  g.countdownTime += dt;
  const step = Math.floor(g.countdownTime);
  if (step !== g.countdownLastBeep && step <= RACE.countdownSeconds) {
    g.countdownLastBeep = step;
    sfxCountdownBeep(step >= RACE.countdownSeconds);
  }
  watchStart(g.countdownTime - RACE.countdownSeconds);
  if (g.countdownTime >= RACE.countdownSeconds) beginRace();     // GO: off the line on the beep
}

function updateRace(dt) {
  const input = getInput();
  // The race is over — play out the wreck instead of racing. Ahead of the key
  // shortcuts on purpose: Escape must not quit a dead race before it's settled.
  if (g.wreck > 0) { updateWreck(dt); return; }
  if (consumePress("p", "P")) { pauseGame(); return; }
  if (consumePress("m", "M")) { toggleMusic(); }
  if (consumePress("Escape")) { stopMusic(); stopAllLoopingSfx(); g.state = STATES.TITLE; return; }
  // FIRE a full nitro bar: the big round NITRO button (pointerdown, wired near
  // the toolbar buttons); Enter is the desktop fallback.
  if (nitroReady() && consumePress("Enter")) fireNitro();

  g.raceTime += dt;
  if (!g.startCall) watchStart(g.raceTime);
  const p = g.player;
  const field = [p, ...g.racers];
  const racing = field.filter((c) => !c.out);       // a rival that's OUT is a wreck on the verge
  updateNitroHold(dt, input);
  // TRAFFIC RHYTHM: busier toward the line, breathing in surges and lulls.
  // (The daily's road sets its own as each row is laid: roadRhythm.)
  if (!g.traffic.rhythm) {
    const prog = Math.min(1, p.z / g.race.length);
    g.traffic.densityMul = RACE.raceDensityStart + (RACE.raceDensityEnd - RACE.raceDensityStart) * prog;
    const wave = Math.sin((g.raceTime / RACE.densityWavePeriod) * Math.PI * 2);
    g.traffic.rowGapZ = g.trafficGap0 * (1 - RACE.densityWaveAmp * wave) / (1 + 0.25 * prog);
  }

  // ── You ── tucked into a rival's slipstream, you go a little faster and the
  // nitro bar fills.
  p.draft = g.finished ? 0 : draftFor(p, racing);
  updatePlayer(p, dt, input, g.map, { onAccelAccent: sfxAccelAccent, onFenceBump: (side) => sfxBump(side * 0.7) });
  // THE SLINGSHOT: pull out of a tow you've sat in and you carry it past.
  if (!g.finished && updateSling(p, racing, dt)) {
    callout("SLINGSHOT!", 1.0, false, 0);
    sfxWhoosh(1, 0);
  }
  const speed01 = p.speed / PHYS.maxSpeed;
  setEngine(speed01);
  setMusicTempoFactor(speed01);
  const kmh = Math.round(speed01 * PHYS.topSpeedKmh);
  if (kmh > g.topSpeedKmh) g.topSpeedKmh = kmh;
  if (p.boost <= 0) addNitro(dt * RACE.nitroDraftRate * p.draft);

  // ── RAMPS ── run over one and you take off; in the air nothing on the road
  // can touch you, every car that passes under you counts on landing, and a
  // car or a burning barrel where you'd come down is carried over (carryOver).
  updateRamps(g.ramps, p.z, g.traffic, g.map, g.race.length);
  if (p.air > 0) {
    for (const c of [...g.traffic.list, ...g.cops.barrels]) {
      if (c.smashed || c.hit || c.flownBy === p) continue;
      if (c.z < p.z && c.z > p.z - 10 && Math.abs(c.x - p.x) < 12) { c.flownBy = p; p.airOver = (p.airOver || 0) + 1; }
    }
    carryOver(p, g.cops.barrels, BARREL_HALF_X, BARREL_HALF_Z, dt);
    carryOver(p, g.traffic.list, hitHalfX, hitHalfZ, dt);
    if (updateAir(p, dt)) landed();
  } else if (!g.finished && rampUnder(g.ramps, p)) {
    startJump(p, p.speed);
    p.airOver = 0;
    sfxJump();
  }

  // ── Traffic, then the rivals, then contact between racers (not in the air) ──
  updateTraffic(g.traffic, dt, p.z, g.map, { playerX: p.x, playerAir: p.air > 0, onNearMiss }, 0, false);
  // ── The police helicopter ── runs over the road, dropping burning barrels.
  updateCops(g.cops, dt, copsEnv());
  const choppers = helisUp(g.cops);
  if (choppers !== g._heliSoundOn) { g._heliSoundOn = choppers; if (choppers) startHeliSound(); else stopHeliSound(); }
  updateRacers(g.racers, dt, raceEnv());
  resolveBumps(racing.filter((c) => !(c.air > 0)), onBump, g.map.roadHalfWidth, dt);
  // A rival going past you (or you past it) within a lane or two: its engine
  // note drops as it crosses your row, from its side.
  for (const r of g.racers) {
    if (r.out) continue;
    const side = r.z >= p.z ? 1 : -1;
    if (r.passSide && side !== r.passSide && !g.finished && Math.abs(r.x - p.x) < RACE.passSoundPx) {
      const closing = Math.abs(r.speed - p.speed);
      if (closing > 2) sfxRivalPass(panFor(r.x), closing / 12);
    }
    r.passSide = side;
  }

  // The engine snarls while nitro burns (a blast or a hold) and drops it after.
  const burning = p.boost > 0 || p.nitroHold;
  if (burning !== g.nitroOn) { g.nitroOn = burning; setEngineNitro(burning); }
  if (g.chainTimer > 0) { g.chainTimer -= dt; if (g.chainTimer <= 0) g.chain = 0; }
  decayFx(dt);
  if (g.hitStopCool > 0) g.hitStopCool = Math.max(0, g.hitStopCool - dt);

  // ── LAST-LIFE TENSION ── On the final life the engine strains and a
  // heartbeat thumps ~once a second.
  const lastLife = p.lives === 1 && !g.finished;
  setEngineStrain(lastLife);
  if (lastLife) {
    g.heartTimer -= dt;
    if (g.heartTimer <= 0) { sfxHeartbeat(); g.heartTimer = 1.05; }
  } else {
    g.heartTimer = 0;
  }
  // ── Night falls ── the headlights click on once it's properly dark.
  const lightsNow = dayNight(g.raceTime).on;
  if (lightsNow && !g.lightsOn) sfxLightsOn();
  g.lightsOn = lightsNow;
  // ── Zones ── a change every RACE.biomeLenM along the course.
  setBiomeAt(p.z);
  if (g.biomeBannerTimer > 0) g.biomeBannerTimer = Math.max(0, g.biomeBannerTimer - dt);
  if (g.biomeFlash > 0) g.biomeFlash = Math.max(0, g.biomeFlash - dt);
  updateScenery(g.scenery, p.z, g.map, dt, SPAWN.sceneryPerMeter, speed01, g.biome);
  updateSmoke(p, dt);

  // ── Crashing into traffic ── (a rival is never a crash: resolveBumps; in
  // the air you fly over it all)
  if (!g.finished && p.invuln <= 0 && !(p.air > 0)) {
    const t = checkTrafficHit(g.traffic, playerBox(p));
    if (t) {
      applyCollisionLoss(p, 0.55, 1.5);
      // CONTACT — both bodies react: you are shoved clear on the fence's own
      // spring, the car you hit is jolted the other way (and punted ahead if
      // you rear-ended it). The impact freeze holds the moment of contact.
      const side = p.x > t.x ? 1 : -1;
      p.bounce = side * RACE.crashShovePx;
      knockCar(t, -side, p.z < t.z);
      if (takeHit()) return;
      g.hitStop = Math.max(g.hitStop, RACE.crashHitStop);
    }
  }
  // ── A burning barrel ── it goes up, and it's a crash (fly over it off a ramp).
  if (!g.finished && p.invuln <= 0 && !(p.air > 0)) {
    const b = checkBarrelHit(g.cops, playerBox(p));
    if (b) {
      blowUp(g.cops, b, null);
      sfxExplosion();
      applyCollisionLoss(p, 0.55, 1.5);
      p.bounce = (p.x > b.x ? 1 : -1) * RACE.crashShovePx;
      if (takeHit()) return;
      g.hitStop = Math.max(g.hitStop, RACE.crashHitStop);
    }
  }

  // ── The running order, and the line ──
  g.order = standings(field);
  g.place = g.order.indexOf(p) + 1;
  // A place gained gets its own callout and chime (higher the better the
  // place); any change flashes the HUD's place, green up, red down.
  if (g.lastPlace && g.place !== g.lastPlace && !g.finished) {
    g.placeUp = g.place < g.lastPlace;
    g.placeFlash = 0.6;
    if (g.placeUp && g.placeCool <= 0) {
      callout("P" + g.place + "!", 1.0, g.place <= 3, 0);
      sfxComboTier(8 - g.place);
      g.placeCool = RACE.placeCalloutCool;
    }
  }
  g.lastPlace = g.place;
  // The last kilometre: called, and the music lifts.
  if (!g.finalCalled && !g.finished && g.race.length - p.z <= RACE.finalCallM) {
    g.finalCalled = true;
    callout("FINAL KM!", 1.6, true);
    setMusicIntensity(2);
    setMusicLift(true);
  }
  if (!g.finished && p.z >= g.race.length) crossLine();
  if (g.finished) {
    g.finishCoast -= dt;
    if (g.finishCoast <= 0) endRace(false);
  }
}

// Screen-FX timers — banners, flashes, bursts. They count down in REAL time,
// shared by the race and the wreck (whose world runs in slow motion).
function decayFx(dt) {
  if (g.shieldMsgTimer > 0) g.shieldMsgTimer = Math.max(0, g.shieldMsgTimer - dt);
  if (g.placeCool > 0) g.placeCool = Math.max(0, g.placeCool - dt);
  if (g.placeFlash > 0) g.placeFlash = Math.max(0, g.placeFlash - dt);
  if (g.nitroFlash > 0) g.nitroFlash = Math.max(0, g.nitroFlash - dt);
  if (g.unleashFlash > 0) g.unleashFlash = Math.max(0, g.unleashFlash - dt);
  if (g.crashFx > 0) g.crashFx = Math.max(0, g.crashFx - dt);
  if (g.crashFlash > 0) g.crashFlash = Math.max(0, g.crashFlash - dt);
  if (g.perfectTimer > 0) g.perfectTimer = Math.max(0, g.perfectTimer - dt);
  for (let i = g.bumpFx.length - 1; i >= 0; i--) {
    g.bumpFx[i].age += dt;
    if (g.bumpFx[i].age >= bumpLife(g.bumpFx[i])) g.bumpFx.splice(i, 1);
  }
  for (let i = g.takedownFx.length - 1; i >= 0; i--) {
    g.takedownFx[i].age += dt;
    if (g.takedownFx[i].age >= TAKEDOWN_BOOM_S) g.takedownFx.splice(i, 1);
  }
}
// How long a burst of sparks lasts (a side-slam's a little longer).
function bumpLife(f) { return f.big ? 0.35 : 0.25; }

function updatePaused() {
  // Keyboard shortcuts; the on-screen pause menu (RESUME/RESTART/QUIT) handles taps.
  if (consumePress("p", "P", "Enter", " ")) { ensureAudio(); resumeGame(); }
  if (consumePress("Escape")) { stopMusic(); stopAllLoopingSfx(); g.state = STATES.TITLE; }
}

function updateGameOver(dt) {
  g.goTime += dt;
  if (g.shareNote > 0) g.shareNote = Math.max(0, g.shareNote - dt);
  // Keyboard shortcuts; the HTML action bar does the same (RETRY / NEXT / MENU).
  if (consumePress("Enter", " ")) { playAgain(); return; }
  if (consumePress("n", "N")) { nextRace(); return; }
  if (consumePress("Escape")) { g.state = STATES.TITLE; return; }
  // One-tap INSTANT RETRY — a tap anywhere on the canvas, after a short guard.
  if (consumePress("Touch") && g.goTime > RACE.retryGuard) { playAgain(); return; }
}

// ─── Render ──────────────────────────────────────────────────────────────────
function drawWorld() {
  const p = g.player;
  const biome = g.biome || BIOMES[0];
  const ns = dayNight(g.raceTime);
  Object.assign(SUN, sunShadow(biome, ns));   // which way every vehicle's shadow falls
  drawRoad(ctx, g.map, p.z, p.speed, biome);
  drawRoadLine(ctx, g.map, p.z, 31, "start");    // just ahead of the front row (24 m)
  drawRoadLine(ctx, g.map, p.z, g.race.length, "finish");
  drawScenery(ctx, g.scenery, g.map, p.z);
  drawSmoke(ctx, g.map, p.z, p.x, p);
  drawRamps(ctx, g.ramps, g.map, p.z, p.x);
  drawTraffic(ctx, g.traffic, g.map, p.z, p.x);
  drawRacers(ctx, g.racers, g.map, p.z, p.x, drawNitroFlames);
  drawDistanceHaze(ctx, biome);   // atmosphere over the far field — cars emerge from it
  // ── NIGHT ── everything above is darkened, the headlight beam carved out of
  // it; lamps and your own car are drawn after, so they glow.
  drawNightShade(ctx, ns, beamAnchor(p, g.map, ns));
  drawSceneryLights(ctx, g.scenery, g.map, p.z, ns);
  drawNightLights(ctx, g.traffic, g.map, p.z, p.x, ns);
  drawNearMissFlash(ctx, g.traffic, g.map, p.z, p.x);
  drawRacerLights(ctx, g.racers, g.map, p.z, p.x, ns.on && ns.dark > 0.2, lightsGlow(ns));
  // The choppers, their barrels and reticles, over the night (a burning barrel
  // you can't see in the dark would be a cheap crash).
  drawCops(ctx, g.cops, g.map, p.z, p.x);
  // Your takedowns going up, on the wrecks.
  for (const f of g.takedownFx) {
    const s = project(g.map, p.z, p.x, f.r);
    if (s) drawTakedownBoom(ctx, f.age / TAKEDOWN_BOOM_S, s.sx, s.sy);
  }
  drawPlayer(ctx, p, g.map);
  drawPlayerLights(ctx, p, g.map, ns);
}

// Rivals closing from behind that you can't see yet (their car's nose is still
// below the bottom of the play area): one marker each, at its line.
function rivalMarks() {
  const p = g.player, out = [];
  if (g.finished) return out;
  for (const r of g.racers) {
    const dz = r.z - p.z;
    if (r.out || dz >= 0 || dz < -RACE.markerRange) continue;
    if (distToY(dz) - 8 < MARKER_Y) continue;          // its nose is on screen already
    out.push({ sx: W / 2 + g.map.biasX + r.x, swatch: r.swatch, near: 1 + dz / RACE.markerRange, blast: !!r.catchBlast });
  }
  return out;
}

function hudData() {
  const p = g.player, L = g.race.length;
  const i = g.order.indexOf(p);
  let gap = null, lead = false;
  if (!g.finished && i > 0) {
    gap = (g.order[i - 1].z - p.z) / Math.max(10, p.speed);        // s behind the car ahead
  } else if (!g.finished && i === 0 && g.order.length > 1) {
    gap = (p.z - g.order[1].z) / Math.max(10, g.order[1].speed);    // s you lead by
    lead = true;
  }
  return {
    place: g.place, total: g.order.length, gap, lead,
    pct: p.z / L,
    time: g.finished ? p.finishTime : g.raceTime,
    speed: p.speed, lives: p.lives,
    nitro: p.nitro, boostFrac: Math.min(1, p.boost / RACE.nitroDuration), ready: nitroReady(), draft: p.draft || 0,
    holding: !!p.nitroHold, blast: !!p.blast,
    placeFlash: g.placeFlash || 0, placeUp: !!g.placeUp,
    field: g.order.filter((r) => !r.out).map((r) => ({ p: r.z / L, swatch: r.swatch, isPlayer: !!r.isPlayer })),
  };
}

// Toggle the HTML overlays once per state change. Cheap to call every frame.
function syncOverlays() {
  if (g.state === _lastUiState) return;
  _lastUiState = g.state;
  const onTitle = g.state === STATES.TITLE;
  if (onTitle) { g.career = getCareer(); g.dailyInfo = getDaily(); }
  setInstallButtonVisible(onTitle);
  setRacesButtonVisible(onTitle);
  setNameButtonVisible(onTitle);
  setGarageButtonVisible(onTitle);
  setSoundControlsVisible(onTitle);
  refreshSoundControls();
  const playing = g.state === STATES.RACE || g.state === STATES.PAUSED || g.state === STATES.COUNTDOWN;
  // Hide toolbar on the title screen (sound controls replace it); show elsewhere.
  const toolbar = document.getElementById("toolbar");
  toolbar.style.display = onTitle ? "none" : "";
  toolbar.classList.toggle("playing", playing);
  // Steer pads during active play only (not while the pause menu is up).
  document.getElementById("steer-controls").classList.toggle("show", g.state === STATES.RACE || g.state === STATES.COUNTDOWN);
  document.getElementById("btn-pause").style.display = (g.state === STATES.RACE) ? "inline-flex" : "none";
  showNameEntry(g.state === STATES.NAME_ENTRY);
  showGameOverActions(g.state === STATES.GAME_OVER);
  if (g.state === STATES.GAME_OVER) {
    setNextRaceVisible(!!(g.results && g.results.nextId));
    setShareVisible(!!(g.results && g.results.daily && !g.results.dnf));
  }
  showPauseMenu(g.state === STATES.PAUSED);
  showGaragePanel(g.state === STATES.GARAGE);
  if (g.state === STATES.GARAGE) refreshGarage();
  showRacesPanel(g.state === STATES.RACES);
  if (g.state === STATES.RACES) refreshRaces();
  showBoardPanel(g.state === STATES.BOARD);
}

function render() {
  clear(ctx, 12);
  syncOverlays();
  syncNitroButton();
  // The title screen also backs the name-entry, garage and races panels, and
  // the boards when they were opened from the menu (over the results, the
  // results stay behind them).
  const boardOverResults = g.state === STATES.BOARD && g.boardFrom === STATES.GAME_OVER;
  if (g.state === STATES.TITLE || g.state === STATES.NAME_ENTRY
      || g.state === STATES.GARAGE || g.state === STATES.RACES
      || (g.state === STATES.BOARD && !boardOverResults)) {
    const daily = g.dailyInfo || (g.dailyInfo = getDaily());
    drawTitleScreen(ctx, { name: g.playerName, career: g.career, races: RACES.length, daily,
      race: g.dailyOn ? daily.race : raceById(g.career.selected) });
    return;
  }
  if (g.state === STATES.TUTORIAL) {
    drawRoad(ctx, g.map, g.player.z);
    drawScenery(ctx, g.scenery, g.map, g.player.z);
    drawPlayer(ctx, g.player, g.map);
    drawTutorialOverlay(ctx, g.tut);
    return;
  }
  if (g.state === STATES.COUNTDOWN) {
    drawWorld();
    drawRaceHud(ctx, hudData());
    const t = g.countdownTime;
    const label = t < 1 ? "3" : t < 2 ? "2" : t < 3 ? "1" : "GO!";
    drawCountdown(ctx, label);
    drawSteerHints(ctx, 1, true);   // steer-zone ripples and the start tip — every race
    return;
  }
  if (g.state === STATES.RACE || g.state === STATES.PAUSED) {
    drawWorld();
    // Crash impact — the shard burst at the car, then the red screen pop over it.
    if (g.crashFx > 0) drawCrashImpact(ctx, 1 - g.crashFx / RACE.crashFxDur, g.crashX, PLAYER_Y);
    if (g.crashFlash > 0) drawCrashFlash(ctx, 1 - g.crashFlash / RACE.crashFlashDur);
    // Zone-change flash — a one-shot dither pop that masks the biome palette cut.
    if (g.biomeFlash > 0) drawZoneFlash(ctx, 1 - g.biomeFlash / 0.22);
    // Fire flash — the same one-shot pop, the instant a nitrous boost is tapped.
    if (g.unleashFlash > 0) drawZoneFlash(ctx, 1 - g.unleashFlash / 0.25);
    // Last-life danger frame — a red edge pulse (RACE only, not while paused).
    if (g.state === STATES.RACE && g.player.lives === 1 && !g.finished) drawLastLifePulse(ctx);
    // A thick flashing frame the instant a boost fires — a brief, static pop.
    if (g.nitroFlash > 0) {
      const c = (Math.floor(performance.now() / 40) % 2) ? 1 : 13;
      rect(ctx, 0, 9, W, 3, c);
      rect(ctx, 0, H - 25, W, 3, c);
      rect(ctx, 0, 9, 3, H - 34, c);
      rect(ctx, W - 3, 9, 3, H - 34, c);
    }
    for (const f of g.bumpFx) drawBumpSparks(ctx, f.age / bumpLife(f), f.sx, f.sy, f.big);
    drawRivalMarkers(ctx, rivalMarks());
    if (g.perfectTimer > 0) drawPerfect(ctx, g.perfectTimer, (W / 2 + g.map.biasX + g.player.x) | 0);
    if (g.biomeBannerTimer > 0) drawBiomeBanner(ctx, g.biomeName, g.biomeBannerTimer, true);
    if (g.shieldMsgTimer > 0) drawShieldMsg(ctx, g.shieldMsg, g.msgGold);
    drawRaceHud(ctx, hudData());
    // GO! stays up a moment into the race (the cars went on the beep).
    if (g.state === STATES.RACE && g.raceTime < RACE.goShowS) drawCountdown(ctx, "GO!");
    // Keep the steer-zone ripples for the first moment of the race.
    if (g.state === STATES.RACE && g.raceTime < 1.6) drawSteerHints(ctx, Math.min(1, (1.6 - g.raceTime) / 0.8));
    if (g.wreck > 0) drawWreckFade(ctx, 1 - g.wreck / RACE.wreckSeconds);
    if (g.state === STATES.PAUSED) drawPaused(ctx);
    return;
  }
  if (g.state === STATES.GAME_OVER || boardOverResults) {
    drawRaceResults(ctx, g.results, g.shareNote > 0);
    return;
  }
}

const FIXED_DT = 1 / 60;
let acc = 0;
let lastT = performance.now();
function frame(now) {
  let dt = (now - lastT) / 1000;
  if (dt > 0.25) dt = 0.25;
  lastT = now;
  // HIT-STOP: a deliberate micro freeze. The world holds perfectly still for a
  // beat — an impact pause that sells the moment with LESS motion, not more
  // (still renders, so banners/pops show).
  if (g.hitStop > 0) {
    g.hitStop = Math.max(0, g.hitStop - dt);
    acc = 0;
    render();
    requestAnimationFrame(frame);
    return;
  }
  acc += dt;
  while (acc >= FIXED_DT) { update(FIXED_DT); acc -= FIXED_DT; }
  render();
  requestAnimationFrame(frame);
}
function update(dt) {
  switch (g.state) {
    case STATES.TITLE: updateTitle(); break;
    case STATES.NAME_ENTRY: updateNameEntry(); break;
    case STATES.GARAGE: updateGarage(); break;
    case STATES.RACES: updateRacesPanel(); break;
    case STATES.TUTORIAL: updateTutorial(dt); break;
    case STATES.COUNTDOWN: updateCountdown(dt); break;
    case STATES.RACE: updateRace(dt); break;
    case STATES.PAUSED: updatePaused(); break;
    case STATES.GAME_OVER: updateGameOver(dt); break;
    case STATES.BOARD: updateBoard(); break;
  }
}
// Wire the HTML overlays to game state.
initUI({
  onNameConfirm: (name) => confirmName(name),
  onNameBack: () => { g.state = STATES.TITLE; },
  onOpenNameEdit: () => openNameEntry(),
  onOpenGarage: () => openGarage(),
  onGarageBack: () => { g.state = STATES.TITLE; },
  onGaragePick: (id) => {
    ensureAudio(); sfxMenuSelect();
    setSelectedId(id);
    refreshGarage();          // repaint so EQUIPPED moves to the new pick
  },
  onOpenRaces: () => openRaces(),
  onRacesBack: () => { g.state = STATES.TITLE; },
  onRacePick: (id) => {
    ensureAudio(); sfxMenuSelect();
    if (selectRace(id)) { g.career = getCareer(); g.dailyOn = false; g.state = STATES.TITLE; }
  },
  onDailyPick: () => {
    ensureAudio(); sfxMenuSelect();
    g.dailyOn = true; g.dailyInfo = getDaily(); g.state = STATES.TITLE;
  },
  onShareScore: () => shareDaily(),
  onResultsBoard: () => openBoard((g.results && g.results.boardId) || boardFor(g.race)),
  onOpenBoards: () => openBoard(boardFor(g.dailyOn ? dailyRace() : raceById(g.career.selected))),
  onBoardStep: (d) => stepBoard(d),
  onBoardBack: () => closeBoard(),
  onPlayAgain: () => playAgain(),
  onNextRace: () => nextRace(),
  onExit: () => { g.state = STATES.TITLE; },
  onPauseResume: () => { ensureAudio(); resumeGame(); },
  onPauseRestart: () => { ensureAudio(); sfxMenuSelect(); beginCountdown(); },
  onPauseQuit: () => { stopMusic(); stopAllLoopingSfx(); g.state = STATES.TITLE; },
});
// Retry any leaderboard submission a previous (offline) endless run left behind,
// and send any race time an offline finish left waiting for its board.
flushPending();
flushPendingTimes();

requestAnimationFrame((t) => { lastT = t; requestAnimationFrame(frame); });

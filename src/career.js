// CAREER — a ladder of sprint races. Each one is a straight point-to-point race
// against five AI racers through light traffic; finishing high enough unlocks
// the next. Progress lives on the device.
//
// length   metres from the back of the grid to the finish line. After a ~12 s
//          launch a clean run covers ~65 m/s, so 11,800 m is a little over
//          3 minutes and every race is at least that.
// pace     the rivals' top speeds as a fraction of yours, [slowest, fastest].
// skill    how well they read traffic (lookahead, reactions, mistakes), 0..1.
// traffic  how full the road is, 0..1 (sparser rows, further apart, at 0).
// unlock   the place you must finish in (or better) to open the next race.
// biome    the zone the race starts in: 0 CITY, 1 TUNNEL, 2 COAST, 3 BRIDGE.
export const RACES = [
  { id: 1, name: "CITY SPRINT",   length: 11800, pace: [0.94, 0.985], skill: [0.35, 0.55], traffic: 0.50, unlock: 3, biome: 0 },
  { id: 2, name: "HARBOUR DASH",  length: 12000, pace: [0.95, 0.99],  skill: [0.40, 0.60], traffic: 0.55, unlock: 3, biome: 2 },
  { id: 3, name: "TUNNEL RUN",    length: 12200, pace: [0.955, 0.995], skill: [0.45, 0.65], traffic: 0.60, unlock: 3, biome: 1 },
  { id: 4, name: "COAST HIGHWAY", length: 12400, pace: [0.96, 1.0],   skill: [0.50, 0.70], traffic: 0.65, unlock: 3, biome: 2 },
  { id: 5, name: "BRIDGE BATTLE", length: 12600, pace: [0.965, 1.005], skill: [0.55, 0.75], traffic: 0.70, unlock: 2, biome: 3 },
  { id: 6, name: "SUNSET SPRINT", length: 12800, pace: [0.97, 1.01],  skill: [0.60, 0.80], traffic: 0.75, unlock: 2, biome: 0 },
  { id: 7, name: "HIGH STAKES",   length: 13000, pace: [0.98, 1.02],  skill: [0.65, 0.85], traffic: 0.80, unlock: 1, biome: 1 },
  { id: 8, name: "GRAND FINAL",   length: 13500, pace: [0.99, 1.03],  skill: [0.70, 0.90], traffic: 0.85, unlock: 1, biome: 0 },
];

const KEY = "joshua1.career.v1";

export function raceById(id) {
  return RACES.find((r) => r.id === id) || RACES[0];
}

// ── Persistence ───────────────────────────────────────────────────────────────
// { unlocked, selected, best: { [id]: { place, time } } }. Every field is
// coerced on read: a corrupt save falls back to a fresh career, never a crash.
function fresh() { return { unlocked: 1, selected: 1, best: {} }; }
function load() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(KEY) || "null"); } catch {}
  const s = fresh();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return s;
  const n = (v, lo, hi) => { const x = Math.floor(Number(v)); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : lo; };
  s.unlocked = n(raw.unlocked, 1, RACES.length);
  s.selected = Math.min(n(raw.selected, 1, RACES.length), s.unlocked);
  if (raw.best && typeof raw.best === "object") {
    for (const r of RACES) {
      const b = raw.best[r.id];
      const place = b ? Math.floor(Number(b.place)) : NaN;
      const time = b ? Number(b.time) : NaN;
      if (place >= 1 && place <= 6 && time > 0 && Number.isFinite(time)) s.best[r.id] = { place, time };
    }
  }
  return s;
}
function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {}
}

export function getCareer() { return load(); }

// Pick the race the title screen will start. Only an unlocked race can be picked.
export function selectRace(id) {
  const s = load();
  if (!(id >= 1 && id <= s.unlocked)) return false;
  s.selected = id;
  save(s);
  return true;
}

// Fold one finished race into the career. `place` is 1..6, or null for a DNF.
// Returns { unlockedNext, newBest } — unlockedNext is the id of a race this
// result has just opened (0 if none).
export function recordResult(id, place, time) {
  const s = load();
  const race = raceById(id);
  let newBest = false, unlockedNext = 0;
  if (place) {
    const b = s.best[id];
    if (!b || place < b.place || (place === b.place && time < b.time)) {
      s.best[id] = { place, time };
      newBest = true;
    }
    if (place <= race.unlock && id === s.unlocked && id < RACES.length) {
      s.unlocked = id + 1;
      s.selected = id + 1;       // the title now offers the race just earned
      unlockedNext = id + 1;
    }
  }
  save(s);
  return { unlockedNext, newBest };
}

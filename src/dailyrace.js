// DAILY RACE: one race a day, the same one for everyone. Its length, starting
// zone, field and traffic level come from the DATE (UTC, so the whole world
// resets at once), and every phone builds the same race with no server.
//
// Unlimited tries: your best time of the day counts, and your FIRST attempt is
// kept beside it (the honest one). Finishing a daily (any place) keeps your
// STREAK going; a missed day spends a FREEZE if you hold one (you start with
// one, earn another every 7 days, and hold at most 2), so one busy day doesn't
// wipe a long streak. It pays nothing but the streak and a line to share:
// never speed, lives or score, and nothing the career needs.
import { RACES } from "./career.js";
import { hashSeed, seededRandom } from "./seed.js";

const KEY = "joshua1.raceDaily.v1";
const ZONES = ["CITY", "TUNNEL", "COAST", "BRIDGE"];          // the biome order (career.js)
const WORDS = ["SPRINT", "DASH", "RUSH", "CHASE", "RUN", "BLITZ"];
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100, 365];
const MAX_FREEZES = 2;

// "2026-12-01" for a moment in time, by the UTC calendar.
export function dayKey(d = new Date()) { return d.toISOString().slice(0, 10); }
// "1 DEC" for a day key.
export function dayLabel(day) {
  const m = Number(day.slice(5, 7)), d = Number(day.slice(8, 10));
  return d + " " + (MONTHS[m - 1] || "");
}
function daysBetween(a, b) {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
}
// The road itself is the same for everyone too: `day`'s traffic rows and
// ramps each roll their own seeded stream (seed.js), so one part can't shift
// another. Different every day, and for every part.
export function roadRandom(day, part) { return seededRandom(hashSeed("joshua1-daily-" + part + "-" + day)); }

// Today's race. Its field sits somewhere between the career's races 2 and 6
// (a fair fight for a mid-ladder driver, a stiff one for a newcomer); the
// livery shift picks who you face, so the five rivals change day to day.
export function dailyRace(day = dayKey()) {
  const r = seededRandom(hashSeed("joshua1-daily-" + day));
  const lo = RACES[1], hi = RACES[5];
  const f = r();
  const mix = (a, b) => a + (b - a) * f;
  const biome = Math.floor(r() * ZONES.length);
  const word = WORDS[Math.floor(r() * WORDS.length)];
  return {
    id: 0, daily: true, day,
    name: ZONES[biome] + " " + word,
    length: 11800 + 100 * Math.floor(r() * 13),               // 11.8 - 13.0 km
    pace: [mix(lo.pace[0], hi.pace[0]), mix(lo.pace[1], hi.pace[1])],
    skill: [mix(lo.skill[0], hi.skill[0]), mix(lo.skill[1], hi.skill[1])],
    traffic: mix(lo.traffic, hi.traffic),
    unlock: 0, biome,
    liveryShift: Math.floor(r() * 60),
  };
}

// ── Persistence ───────────────────────────────────────────────────────────────
// { day, best, bestPlace, first, firstPlace, tries, streak, lastDay, freezes,
//   topStreak }. Every field is coerced on read: a corrupt save is a fresh one.
function fresh() {
  return { day: "", best: 0, bestPlace: 0, first: 0, firstPlace: 0, tries: 0, streak: 0, lastDay: "", freezes: 1, topStreak: 0 };
}
const isDay = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
function load() {
  const s = fresh();
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(KEY) || "null"); } catch {}
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return s;
  const num = (v, lo, hi) => { const x = Number(v); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : lo; };
  const int = (v, lo, hi) => Math.floor(num(v, lo, hi));
  if (isDay(raw.day)) s.day = raw.day;
  if (isDay(raw.lastDay)) s.lastDay = raw.lastDay;
  s.best = num(raw.best, 0, 3600);
  s.first = num(raw.first, 0, 3600);
  s.bestPlace = int(raw.bestPlace, 0, 6);
  s.firstPlace = int(raw.firstPlace, 0, 6);
  s.tries = int(raw.tries, 0, 1e6);
  s.streak = int(raw.streak, 0, 1e5);
  s.freezes = raw.freezes === undefined ? 1 : int(raw.freezes, 0, MAX_FREEZES);
  s.topStreak = Math.max(s.streak, int(raw.topStreak, 0, 1e5));
  return s;
}
function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {}
}

// The streak as it stands on `day`: alive if the last finished daily was that
// day or the one before, or the days missed since are covered by freezes.
function liveStreak(s, day) {
  if (!s.lastDay || !s.streak) return 0;
  const d = daysBetween(s.lastDay, day);
  if (d <= 1) return s.streak;
  return d - 1 <= s.freezes ? s.streak : 0;
}

// Everything the title, the RACES panel and the results need about `day`.
export function getDaily(day = dayKey()) {
  const s = load();
  const today = s.day === day;
  return {
    day, race: dailyRace(day),
    best: today ? s.best : 0, bestPlace: today ? s.bestPlace : 0,
    first: today ? s.first : 0, firstPlace: today ? s.firstPlace : 0,
    tries: today ? s.tries : 0,
    streak: liveStreak(s, day), freezes: s.freezes, topStreak: s.topStreak,
    doneToday: s.lastDay === day,
  };
}

// Fold one attempt at `day`'s daily in. `place` 1..6, or null for a DNF (a try
// that neither sets a time nor keeps the streak). Returns { newBest, firstTry,
// streak, streakUp, milestone, freezeUsed, freezeEarned }.
export function recordDaily(place, time, day = dayKey()) {
  const s = load();
  if (s.day !== day) Object.assign(s, { day, best: 0, bestPlace: 0, first: 0, firstPlace: 0, tries: 0 });
  s.tries += 1;
  const out = { newBest: false, firstTry: false, streak: liveStreak(s, day), streakUp: false, milestone: 0, freezeUsed: 0, freezeEarned: false };
  if (place && time > 0) {
    if (!s.first) { s.first = time; s.firstPlace = place; out.firstTry = true; }
    if (!s.best || time < s.best) { s.best = time; s.bestPlace = place; out.newBest = true; }
    const d = s.lastDay ? daysBetween(s.lastDay, day) : Infinity;
    if (d >= 1) {                                    // the first finish on a new day
      const missed = d - 1;
      if (s.streak && missed <= s.freezes) { s.freezes -= missed; out.freezeUsed = missed; s.streak += 1; }
      else { s.streak = 1; s.freezes = Math.max(1, Math.min(s.freezes, MAX_FREEZES)); }
      s.lastDay = day;
      out.streakUp = true;
      if (s.streak % 7 === 0 && s.freezes < MAX_FREEZES) { s.freezes += 1; out.freezeEarned = true; }
      if (STREAK_MILESTONES.includes(s.streak)) out.milestone = s.streak;
      s.topStreak = Math.max(s.topStreak, s.streak);
    }
    out.streak = s.streak;
  }
  save(s);
  return out;
}

// The line a player shares: the day, the race, the place, the time, the world
// rank (once the board has answered) and the streak, and where to play it.
export function shareLine({ day, name, place, time, streak, rank = 0, total = 0 }) {
  const p = place === 1 ? "1ST" : place === 2 ? "2ND" : place === 3 ? "3RD" : place + "TH";
  const m = Math.floor(time / 60), s = time - m * 60;
  const clock = m + ":" + (s < 10 ? "0" : "") + s.toFixed(2);
  return "JOSHUA 1 RACER - DAILY " + dayLabel(day) + " - " + name + "\n"
    + p + " " + clock + (rank > 0 ? " - WORLD #" + rank + " OF " + total : "")
    + (streak > 1 ? " - STREAK " + streak + " DAYS" : "") + "\n"
    + "joshua1-racer.vercel.app";
}

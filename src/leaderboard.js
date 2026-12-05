// Client-side leaderboard helper — talks to /api/leaderboard, with graceful
// offline behavior (cached results + one-shot pending-submit retry) and the
// player's remembered name. The racing game's per-race TIME BOARDS are at the
// bottom; the score board above them is the endless game's.

const API = "/api/leaderboard";
const NAME_KEY = "joshua1.playerName";   // NOT versioned — the player keeps their name
// Default handle for a brand-new player — shown at the top of the title screen
// and used for high scores until the player changes it via the CHANGE NAME button.
const DEFAULT_NAME = "PLAYER1";
// `.v3` namespace = a clean slate, in step with the server's v3 board (coins
// and the rampage left the scoring 2026-11-17): drops the cached old board and
// any stale pending submit scored under the old rules.
const CACHE_KEY = "joshua1.lb.cache.v3";
const PENDING_KEY = "joshua1.lb.pending.v3";
// The champion's ghost, cached so a race can start against it instantly and
// still have a rival to chase when the player is offline.
const CHAMP_KEY = "joshua1.lb.champion.v3";
const TIMEOUT_MS = 6000;
const NAME_MAX = 12;

// Keep this in lockstep with the server's sanitizeName so the local echo of a
// name matches what actually lands on the board.
export function sanitizeName(raw) {
  let s = String(raw == null ? "" : raw).toUpperCase();
  s = s.replace(/[^A-Z0-9 ]/g, "");
  s = s.replace(/\s+/g, " ").trim();
  s = s.slice(0, NAME_MAX).trim();
  return s;                       // may be "" — caller decides on a fallback
}

export function getPlayerName() {
  try { return sanitizeName(localStorage.getItem(NAME_KEY) || "") || DEFAULT_NAME; }
  catch { return DEFAULT_NAME; }
}

export function setPlayerName(name) {
  const clean = sanitizeName(name) || DEFAULT_NAME;
  try { localStorage.setItem(NAME_KEY, clean); } catch {}
  return clean;
}

function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    const j = raw ? JSON.parse(raw) : null;
    return Array.isArray(j?.entries) ? j.entries : [];
  } catch { return []; }
}

function writeCache(entries) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ entries, ts: Date.now() })); } catch {}
}

function writeChampion(champ) {
  try {
    if (champ && Array.isArray(champ.samples) && champ.samples.length >= 3) {
      localStorage.setItem(CHAMP_KEY, JSON.stringify(champ));
    }
  } catch {}
}

// The reigning #1's recorded line, or null. Read at race start.
export function cachedChampion() {
  try {
    const raw = localStorage.getItem(CHAMP_KEY);
    const j = raw ? JSON.parse(raw) : null;
    return j && Array.isArray(j.samples) && j.samples.length >= 3 ? j : null;
  } catch { return null; }
}

// Best score currently on the cached board — used to decide whether this run is
// even a candidate for the crown before spending bandwidth on its ghost.
function cachedWorldBest() {
  const e = readCache();
  return e.length ? Math.max(0, Math.floor(e[0].score || 0)) : 0;
}

async function request(method, body, query = "") {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(API + query, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    const json = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, json };
  } finally {
    clearTimeout(timer);
  }
}

// Fetch the top entries. On network failure, returns the cached list with
// offline:true so the UI can still render something.
export async function fetchTop() {
  try {
    const { ok, status, json } = await request("GET");
    if (ok && Array.isArray(json.entries)) {
      writeCache(json.entries);
      writeChampion(json.champion);
      return { entries: json.entries, offline: false, champion: json.champion || null };
    }
    if (status === 503) return { entries: readCache(), offline: false, unconfigured: true };
    return { entries: readCache(), offline: true };
  } catch {
    return { entries: readCache(), offline: true };
  }
}

// Submit a finished run. On failure, stash for a one-shot retry next load.
export async function submitScore(run) {
  const payload = {
    name: sanitizeName(run.name) || "AAA",
    score: Math.max(0, Math.floor(run.score || 0)),
    time: Math.max(0, Math.floor(run.time || 0)),
    passed: Math.max(0, Math.floor(run.passed || 0)),
    topSpeed: Math.max(0, Math.floor(run.topSpeed || 0)),
  };
  // Only ship the ghost when this run could actually take the crown — players
  // die a lot, and 2-3 KB on every single death is bandwidth for nothing. The
  // SERVER still decides whether to keep it (it stores only at rank 1); this is
  // purely an early-out. An empty cache means we cannot tell, so we send.
  if (Array.isArray(run.samples) && run.samples.length >= 3 &&
      payload.score >= cachedWorldBest()) {
    payload.samples = run.samples;
  }
  try {
    const { ok, json } = await request("POST", payload);
    if (ok && Array.isArray(json.entries)) {
      writeCache(json.entries);
      clearPending();
      return {
        entries: json.entries, offline: false,
        rank: json.rank || null, total: json.total || null,
      };
    }
    stashPending(payload);
    return { entries: readCache(), offline: true };
  } catch {
    stashPending(payload);
    return { entries: readCache(), offline: true };
  }
}

function stashPending(payload) {
  try { localStorage.setItem(PENDING_KEY, JSON.stringify(payload)); } catch {}
}
function clearPending() {
  try { localStorage.removeItem(PENDING_KEY); } catch {}
}

// Retry a previously-failed submission once, on app load. Safe no-op if none.
export async function flushPending() {
  let payload = null;
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    payload = raw ? JSON.parse(raw) : null;
  } catch {}
  if (!payload) return;
  try {
    const { ok, json } = await request("POST", payload);
    if (ok) { if (Array.isArray(json.entries)) writeCache(json.entries); clearPending(); }
  } catch {}
}

export function cachedTop() {
  return readCache();
}

// ── PER-RACE TIME BOARDS ──────────────────────────────────────────────────────
// Every finished race goes up on its board: one per career race ("r1".."r8"),
// one per day for the DAILY ("d2026-12-02"). The server keeps each name's
// best time. These post a time, read a board, remember where your best stood,
// and keep a time that couldn't be sent (offline) to send on the next load.
const BOARD_CACHE_KEY = "joshua1.board.cache.v1";     // { [board]: { entries, total, ts } }
const BOARD_MINE_KEY = "joshua1.board.mine.v1";       // { [board]: { name, rank, total, best } }
const BOARD_PENDING_KEY = "joshua1.board.pending.v1"; // { [board]: the quickest unsent post }
const KEEP_DAILIES = 3;                                // dailies remembered per map

export function boardFor(race) {
  if (!race) return "";
  return race.daily ? "d" + race.day : "r" + race.id;
}
// Everyone starts as PLAYER1, so a board under that name would be everyone's.
export function isDefaultName(name) { return (sanitizeName(name) || DEFAULT_NAME) === DEFAULT_NAME; }

const count = (v) => Math.max(0, Math.floor(Number(v) || 0));
function readMap(key) {
  try {
    const j = JSON.parse(localStorage.getItem(key) || "null");
    return j && typeof j === "object" && !Array.isArray(j) ? j : {};
  } catch { return {}; }
}
// Written back with only the newest few dailies (the career boards all stay).
function writeMap(key, m) {
  const days = Object.keys(m).filter((k) => k[0] === "d").sort();
  for (const k of days.slice(0, Math.max(0, days.length - KEEP_DAILIES))) delete m[k];
  try { localStorage.setItem(key, JSON.stringify(m)); } catch {}
}
// Rows from the server or a cache: only well-formed ones get through.
function cleanEntries(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((e) => e && typeof e.name === "string" && Number(e.time) > 0).slice(0, 50).map((e, i) => ({
    rank: count(e.rank) || i + 1,
    name: sanitizeName(e.name) || "AAA",
    time: Number(e.time),
    car: typeof e.car === "string" ? e.car : "",
  }));
}

// The copy of `board` this phone saw last, or null.
export function cachedBoard(board) {
  const c = readMap(BOARD_CACHE_KEY)[board];
  return c ? { entries: cleanEntries(c.entries), total: count(c.total) } : null;
}
function cacheBoard(board, entries, total) {
  const m = readMap(BOARD_CACHE_KEY);
  m[board] = { entries, total, ts: Date.now() };
  writeMap(BOARD_CACHE_KEY, m);
}

// Where your best stood on `board` the last time you posted there, under the
// name you're using now: { rank, total, best } or null.
export function myStanding(board, name) {
  const s = readMap(BOARD_MINE_KEY)[board];
  if (!s || s.name !== sanitizeName(name)) return null;
  const rank = count(s.rank), total = count(s.total), best = Number(s.best);
  return rank > 0 && total >= rank && best > 0 ? { rank, total, best } : null;
}
function rememberStanding(board, name, json) {
  const rank = count(json.rank), total = count(json.total), best = Number(json.best);
  if (!(rank > 0 && best > 0)) return;
  const m = readMap(BOARD_MINE_KEY);
  m[board] = { name, rank, total, best };
  writeMap(BOARD_MINE_KEY, m);
}

// A post that couldn't be sent waits here, the quickest per board.
function keepPending(payload) {
  const m = readMap(BOARD_PENDING_KEY), old = m[payload.board];
  if (old && old.name === payload.name && Number(old.time) <= payload.time) return;
  m[payload.board] = payload;
  writeMap(BOARD_PENDING_KEY, m);
}
function dropPending(payload) {
  const m = readMap(BOARD_PENDING_KEY), old = m[payload.board];
  if (!old || old.name !== payload.name || Number(old.time) < payload.time) return;
  delete m[payload.board];
  writeMap(BOARD_PENDING_KEY, m);
}

// Read a board. Offline, the copy this phone saw last (offline: true).
export async function fetchBoard(board) {
  const last = cachedBoard(board) || { entries: [], total: 0 };
  try {
    const { ok, status, json } = await request("GET", null, "?board=" + encodeURIComponent(board));
    if (ok && Array.isArray(json.entries)) {
      const entries = cleanEntries(json.entries), total = count(json.total);
      cacheBoard(board, entries, total);
      return { entries, total, offline: false };
    }
    if (status === 503) return { ...last, unconfigured: true };
    return { ...last, offline: true };
  } catch {
    return { ...last, offline: true };
  }
}

// Post a finished race: { board, name, time (s), car }. Returns
//   { ok: true, rank, total, best, pb, entries } when the board took it,
//   { ok: false, offline: true } when it couldn't be reached (the time waits
//     on the phone and goes up with flushPendingTimes on the next load),
//   { ok: false } when the board refused it (it never would take it).
export async function submitTime(run) {
  const payload = {
    board: String(run.board || ""),
    name: sanitizeName(run.name) || "AAA",
    // Whole milliseconds, rounded DOWN like the race clock, so the board and
    // the results always show the same hundredths.
    time: Math.floor(Number(run.time) * 1000) / 1000,
    car: String(run.car || ""),
  };
  try {
    const { ok, status, json } = await request("POST", payload);
    if (ok && Array.isArray(json.entries)) {
      const entries = cleanEntries(json.entries), total = count(json.total);
      cacheBoard(payload.board, entries, total);
      rememberStanding(payload.board, payload.name, json);
      dropPending(payload);
      return { ok: true, rank: count(json.rank) || null, total, best: Number(json.best) || payload.time, pb: !!json.pb, entries };
    }
    if (status === 400) return { ok: false };
    if (status === 503) return { ok: false, unconfigured: true };
    keepPending(payload);
    return { ok: false, offline: true };
  } catch {
    keepPending(payload);
    return { ok: false, offline: true };
  }
}

// Send whatever an offline race left waiting. A board that refuses a time
// (a daily long gone, say) drops it; one that can't be reached keeps it.
export async function flushPendingTimes() {
  const waiting = readMap(BOARD_PENDING_KEY);
  for (const board of Object.keys(waiting)) {
    const p = waiting[board];
    if (!p || typeof p !== "object" || p.board !== board || typeof p.name !== "string" || !(Number(p.time) > 0)) {
      const m = readMap(BOARD_PENDING_KEY); delete m[board]; writeMap(BOARD_PENDING_KEY, m);
      continue;
    }
    try {
      const { ok, status, json } = await request("POST", p);
      if (ok && Array.isArray(json.entries)) {
        cacheBoard(board, cleanEntries(json.entries), count(json.total));
        rememberStanding(board, p.name, json);
      }
      if (ok || status === 400 || status === 503) dropPending(p);
    } catch { /* still offline: it waits */ }
  }
}

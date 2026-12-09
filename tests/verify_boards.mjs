// THE WORLD BOARDS, end to end: api/leaderboard.js's per-race time boards (the
// REAL handler, over an in-memory Redis), the client in src/leaderboard.js, and
// their wiring in main.js, ui.js and hud.js — a finished race posting to its
// board, the results line, the BOARD panel, offline finishes sent later. Plus
// the DAILY's seeded road: the same rows and ramps for every driver, however
// they drive.
import { createRequire } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.UPSTASH_REDIS_REST_URL = "https://mock.upstash.io";
process.env.UPSTASH_REDIS_REST_TOKEN = "mock-token";
globalThis.__EXTRA_EXPORTS = ["roadRhythm"];
const H = await import("./harness.mjs");
const { M } = H;
const { g, STATES } = M;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const handler = require(path.join(ROOT, "api", "leaderboard.js"));
const LB = await import("../src/leaderboard.js");
const D = await import("../src/dailyrace.js");
const { RACES, selectRace, getCareer } = await import("../src/career.js");
const { RACE } = await import("../src/config.js");
const T = await import("../src/entities/traffic.js");
const { MISSING_GLYPHS } = await import("../src/render.js");
const { getSelectedId } = await import("../src/garage.js");
const { raceClock } = await import("../src/hud.js");

const R = [];
const add = (label, pass, detail = "") => R.push([label, !!pass, detail]);
const until = (cond, max = 30) => { for (let i = 0; i < max && !cond(); i++) H.tick(); return cond(); };
// Every request here resolves through promises alone, so one macrotask turn
// lets a whole post (client -> handler -> Redis -> back) land.
const settle = async () => { for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0)); };
const click = (el) => { for (const fn of el._l.click || []) fn({ stopPropagation() {}, preventDefault() {} }); };
const $ = (id) => document.getElementById(id);
const plus = (day, n) => new Date(Date.parse(day + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const TODAY = D.dayKey();

// ── an in-memory Redis, answering the Upstash REST API ──────────────────────
const DB = new Map();      // key -> { t: "z" | "h" | "s", v, ttl }
const CMDS = [];           // every command the handler sent
let redisDown = false;
function entry(k, t, init) { let e = DB.get(k); if (!e) { e = { t, v: init() }; DB.set(k, e); } return e; }
const zset = (k) => entry(k, "z", () => new Map()).v;
const byScore = (k) => [...(DB.has(k) ? DB.get(k).v : new Map())].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
function exec(c) {
  const op = String(c[0]).toUpperCase(), k = c[1];
  switch (op) {
    case "ZADD": {
      let i = 2;
      const flags = new Set();
      while (["LT", "GT", "NX", "XX", "CH"].includes(String(c[i]).toUpperCase())) flags.add(String(c[i++]).toUpperCase());
      const z = zset(k);
      let added = 0;
      for (; i < c.length; i += 2) {
        const s = Number(c[i]), m = String(c[i + 1]);
        if (!z.has(m)) { z.set(m, s); added++; continue; }   // LT/GT never stop a new member
        if (flags.has("LT") && !(s < z.get(m))) continue;
        if (flags.has("GT") && !(s > z.get(m))) continue;
        z.set(m, s);
      }
      return added;
    }
    case "ZRANGE": case "ZREVRANGE": {
      const all = byScore(k);
      if (op === "ZREVRANGE") all.reverse();
      const a = Number(c[2]), b = Number(c[3]);
      const part = all.slice(a, (b < 0 ? all.length + b : b) + 1);
      return String(c[4] || "").toUpperCase() === "WITHSCORES" ? part.flatMap(([m, s]) => [m, String(s)]) : part.map(([m]) => m);
    }
    case "ZCARD": return DB.has(k) ? DB.get(k).v.size : 0;
    case "ZRANK": case "ZREVRANK": {
      const all = byScore(k);
      if (op === "ZREVRANK") all.reverse();
      const i = all.findIndex(([m]) => m === String(c[2]));
      return i < 0 ? null : i;
    }
    case "ZSCORE": { const e = DB.get(k); return e && e.v.has(String(c[2])) ? String(e.v.get(String(c[2]))) : null; }
    case "HSET": {
      const h = entry(k, "h", () => new Map()).v;
      let n = 0;
      for (let i = 2; i < c.length; i += 2) { if (!h.has(c[i])) n++; h.set(c[i], String(c[i + 1])); }
      return n;
    }
    case "HMGET": { const e = DB.get(k); return c.slice(2).map((f) => (e && e.v.has(f) ? e.v.get(f) : null)); }
    case "EXPIRE": { const e = DB.get(k); if (!e) return 0; e.ttl = Number(c[2]); return 1; }
    case "INCR": { const e = entry(k, "s", () => 0); e.v = Number(e.v) + 1; return e.v; }
    case "GET": { const e = DB.get(k); return e ? e.v : null; }
    case "SET": DB.set(k, { t: "s", v: c[2] }); return "OK";
    default: throw new Error("mock redis: no " + op);
  }
}
async function upstash(url, opts) {
  if (redisDown) return { ok: false, status: 500, json: async () => ({}) };
  const body = JSON.parse(opts.body);
  const pipe = url.endsWith("/pipeline");
  const out = (pipe ? body : [body]).map((c) => { CMDS.push(c); return exec(c); });
  return { ok: true, status: 200, json: async () => (pipe ? out.map((r) => ({ result: r })) : { result: out[0] }) };
}
function mockRes() {
  const r = { code: 0, body: null, headers: {} };
  r.status = (c) => { r.code = c; return r; };
  r.json = (j) => { r.body = j; return r; };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  return r;
}
// The game's own requests reach the real handler, body as the raw string a
// platform that doesn't parse JSON would hand over.
let online = true;
const POSTS = [];
const PHONE_IP = "9.9.9.9";
async function api(method, { body, query, url = "/api/leaderboard", ip = "1.2.3.4" } = {}) {
  const res = mockRes();
  await handler({ method, body, query, url, headers: { "x-forwarded-for": ip }, socket: { remoteAddress: ip } }, res);
  return res;
}
globalThis.fetch = async (url, opts = {}) => {
  const s = String(url);
  if (s.startsWith("https://mock.upstash.io")) return upstash(s, opts);
  if (s.startsWith("/api/leaderboard")) {
    if (!online) throw new Error("offline (test)");
    if (opts.method === "POST") POSTS.push(JSON.parse(opts.body));
    const res = await api(opts.method || "GET", { body: opts.body, url: s, ip: PHONE_IP });
    return { ok: res.code >= 200 && res.code < 300, status: res.code, json: async () => res.body };
  }
  if (s.endsWith(".mp3")) return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
  throw new Error("offline (harness)");
};
const KEY = (board) => "joshua1:race:v1:" + board;
const wrote = () => CMDS.some((c) => String(c[0]).toUpperCase() === "ZADD" && String(c[1]).startsWith("joshua1:race:"));
const freshRL = () => { for (const k of [...DB.keys()]) if (k.startsWith("joshua1:rl:")) DB.delete(k); };
const post = (body, ip) => { CMDS.length = 0; return api("POST", { body, ip }); };
const getB = (board) => { CMDS.length = 0; return api("GET", { query: { board } }); };

// ═══ A. THE API ══════════════════════════════════════════════════════════════
{
  let r = await post({ board: "r1", name: "alice", time: 190.123, car: "jade" });
  const zadd = CMDS.find((c) => String(c[0]).toUpperCase() === "ZADD");
  add("A1 a time goes up on its race's board: rank 1 of 1, a best, the car beside it",
    r.code === 200 && r.body.ok && r.body.rank === 1 && r.body.total === 1 && r.body.pb === true && r.body.best === 190.123
    && r.body.entries.length === 1 && r.body.entries[0].name === "ALICE" && r.body.entries[0].time === 190.123 && r.body.entries[0].car === "jade",
    JSON.stringify(r.body));
  add("A2 ...stored in milliseconds with ZADD LT, which only ever lowers a name's time",
    !!zadd && zadd[1] === KEY("r1") && String(zadd[2]).toUpperCase() === "LT" && zadd[3] === "190123" && zadd[4] === "ALICE", JSON.stringify(zadd));
  let gb = await getB("r1");
  add("A3 GET ?board= reads it back, never cached at the edge",
    gb.code === 200 && gb.body.board === "r1" && gb.body.total === 1 && gb.body.entries[0].name === "ALICE" && gb.body.entries[0].car === "jade"
    && gb.headers["Cache-Control"] === "no-store", JSON.stringify([gb.code, gb.body, gb.headers]));
  const viaUrl = mockRes();
  await handler({ method: "GET", url: "/api/leaderboard?board=r1", headers: {}, socket: {} }, viaUrl);
  add("A4 ...the board read from the URL too, when the platform hasn't parsed the query",
    viaUrl.code === 200 && viaUrl.body.board === "r1" && viaUrl.body.entries.length === 1, JSON.stringify(viaUrl.body));

  r = await post({ board: "r1", name: "ALICE", time: 200.5, car: "rosso" });
  gb = await getB("r1");
  add("A5 a slower time: no best, the stored time and its car stay",
    r.code === 200 && r.body.pb === false && r.body.best === 190.123 && r.body.rank === 1
    && gb.body.entries[0].time === 190.123 && gb.body.entries[0].car === "jade", JSON.stringify([r.body.pb, r.body.best, gb.body.entries[0]]));
  r = await post({ board: "r1", name: "ALICE", time: 185, car: "rosso" });
  gb = await getB("r1");
  add("A6 a quicker one: a new best, and the car that set it",
    r.body.pb === true && r.body.best === 185 && gb.body.entries[0].time === 185 && gb.body.entries[0].car === "rosso",
    JSON.stringify([r.body.pb, r.body.best, gb.body.entries[0]]));
  await post({ board: "r1", name: "BOB", time: 180.004, car: "chrome" });
  r = await post({ board: "r1", name: "CAROL", time: 199, car: "jade" });
  gb = await getB("r1");
  add("A7 the board runs quickest first, with every driver counted",
    gb.body.entries.map((e) => e.name + "@" + e.time).join(",") === "BOB@180.004,ALICE@185,CAROL@199" && gb.body.total === 3
    && r.body.rank === 3 && r.body.total === 3, JSON.stringify(gb.body.entries));

  // Boards that don't exist.
  const bad = ["r0", "r9", "R1", "x1", "", "r1 ", "__proto__", "constructor", "toString", "d2026-13-01", "d2026-02-30", "d26-1-1", "d" + TODAY + "x"];
  let refused = true, bads = [];
  for (const b of bad) {
    const p = await post({ board: b, name: "EVE", time: 200 });
    const q = await getB(b);
    if (p.code !== 400 || q.code !== 400 || wrote()) { refused = false; bads.push(b + ":" + p.code + "/" + q.code); }
  }
  add("A8 a board that doesn't exist is refused, to read or to write, and nothing is stored", refused, bads.join(" "));

  // The daily's boards.
  r = await post({ board: "d" + TODAY, name: "ALICE", time: 190, car: "jade" });
  const ex = CMDS.filter((c) => String(c[0]).toUpperCase() === "EXPIRE").map((c) => c[1] + "=" + c[2]);
  add("A9 today's daily takes a time, and its board and cars expire 40 days after the last write",
    r.code === 200 && r.body.rank === 1 && ex.includes(KEY("d" + TODAY) + "=3456000") && ex.includes(KEY("d" + TODAY) + ":meta=3456000"), ex.join(" "));
  const y = await post({ board: "d" + plus(TODAY, -1), name: "ALICE", time: 190 });
  const tm = await post({ board: "d" + plus(TODAY, 1), name: "ALICE", time: 190 });
  const old = await post({ board: "d" + plus(TODAY, -3), name: "ALICE", time: 190 });
  const oldRead = await getB("d" + plus(TODAY, -3));
  add("A10 a day either side of today still posts (clocks, midnight); an old daily can be read but not written",
    y.code === 200 && tm.code === 200 && old.code === 400 && oldRead.code === 200 && oldRead.body.entries.length === 0,
    [y.code, tm.code, old.code, oldRead.code].join(" "));
  const car1 = await post({ board: "r1", name: "DAN", time: 170 });
  add("A11 career boards never expire", r.code === 200 && car1.code === 200 && !CMDS.some((c) => String(c[0]).toUpperCase() === "EXPIRE"),
    JSON.stringify(CMDS.filter((c) => String(c[0]).toUpperCase() === "EXPIRE")));

  // Times nobody could have driven.
  const floor1 = 11800 / 85, floor8 = 13500 / 85;
  const cases = [["r1", floor1 - 0.01, 400], ["r1", floor1 + 0.01, 200], ["r8", floor1 + 0.01, 400], ["r8", floor8 + 0.01, 200],
    ["r1", 3600.5, 400], ["r1", "abc", 400], ["r1", -5, 400], ["r1", null, 400], ["d" + TODAY, floor1 - 0.01, 400]];
  let timesOk = true, tdet = [];
  for (const [b, t, want] of cases) {
    freshRL();
    const p = await post({ board: b, name: "FRANK", time: t });
    if (p.code !== want || (want === 400 && wrote())) { timesOk = false; tdet.push(`${b}:${t}->${p.code}`); }
  }
  add("A12 a time quicker than the race can be driven (its length at 85 m/s), over an hour, or not a number is refused unstored",
    timesOk, tdet.join(" "));

  // Names and cars from the client are cleaned.
  r = await post({ board: "r2", name: "  dr. who?!  ", time: 200, car: "GT-1" });
  const r2 = await post({ board: "r2", name: "abcdefghijklmnopq", time: 201, car: "a".repeat(17) });
  const r3 = await post({ board: "r2", name: "", time: 202, car: "<b>" });
  gb = await getB("r2");
  add("A13 names are cleaned like the score board's (A-Z 0-9 space, 12 at most), and an odd car id is dropped",
    gb.body.entries.map((e) => e.name + "/" + e.car).join(",") === "DR WHO/,ABCDEFGHIJKL/,AAA/" && r.code === 200 && r2.code === 200 && r3.code === 200,
    JSON.stringify(gb.body.entries));
  // A raw-string body, as some platforms hand it over.
  freshRL();
  r = await post(JSON.stringify({ board: "r2", name: "RAW", time: 210, car: "jade" }));
  add("A14 a body that arrives as a raw JSON string is read the same", r.code === 200 && r.body.rank === 4, JSON.stringify(r.body));

  // The top 20, and a rank below it.
  freshRL();
  for (let i = 0; i < 24; i++) await post({ board: "r3", name: "N" + i, time: 200 + i }, "7.7.7." + i);
  r = await post({ board: "r3", name: "SLOWPOKE", time: 400 }, "7.7.8.1");
  gb = await getB("r3");
  add("A15 a board shows its top 20; a post below them still learns its rank",
    gb.body.entries.length === 20 && gb.body.total === 25 && gb.body.entries[0].name === "N0" && gb.body.entries[19].name === "N19"
    && gb.body.entries.every((e, i) => e.rank === i + 1) && r.body.rank === 25 && r.body.entries.length === 20,
    `${gb.body.entries.length} ${gb.body.total} ${r.body.rank}`);

  // Rate limit: the same 30 a minute as the score board.
  freshRL();
  let codes = [];
  for (let i = 0; i < 31; i++) codes.push((await post({ board: "r4", name: "SPAM", time: 300 - i }, "6.6.6.6")).code);
  const lastWrote = wrote();
  add("A16 more than 30 posts a minute from one address are turned away, unstored",
    codes.slice(0, 30).every((c) => c === 200) && codes[30] === 429 && !lastWrote, codes.slice(28).join(","));

  // The endless game's board is still answered for old clients.
  freshRL();
  gb = mockRes();
  await handler({ method: "GET", url: "/api/leaderboard", headers: {}, socket: {} }, gb);
  r = await post({ name: "OLDTIMER", score: 1234, time: 60, passed: 10, topSpeed: 200 });
  add("A17 the old score board still answers: GET without a board, POST without one",
    gb.code === 200 && Array.isArray(gb.body.entries) && "champion" in gb.body && /s-maxage/.test(gb.headers["Cache-Control"] || "")
    && r.code === 200 && CMDS.some((c) => String(c[0]).toUpperCase() === "ZADD" && c[1] === "joshua1:lb:v3"),
    JSON.stringify([gb.code, r.code, r.body]));

  // Redis down; Redis never set up.
  redisDown = true;
  const d1 = await post({ board: "r1", name: "ZED", time: 200 });
  const d2 = await getB("r1");
  redisDown = false;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_URL;
  const u1 = await post({ board: "r1", name: "ZED", time: 200 });
  const u2 = await getB("r1");
  process.env.UPSTASH_REDIS_REST_URL = url;
  add("A18 Redis down answers 502; no Redis at all answers 503", d1.code === 502 && d2.code === 502 && u1.code === 503 && u2.code === 503,
    [d1.code, d2.code, u1.code, u2.code].join(" "));
}

// ═══ B. THE GAME POSTS ITS RACES ═════════════════════════════════════════════
DB.clear();
freshRL();
for (const k of ["joshua1.career.v1", "joshua1.raceDaily.v1", "joshua1.board.cache.v1", "joshua1.board.mine.v1", "joshua1.board.pending.v1"]) H.LS.delete(k);
g.career = getCareer();

// Run a race from the title to its results, `time` s on the clock at the line
// (null: crash out for a DNF). The results come back as soon as they're up,
// before the board has answered. Always race 1 (a win lines up the next).
function race(time, daily = false) {
  g.dailyOn = daily;
  selectRace(1); g.career = getCareer();
  g.state = STATES.TITLE; H.tick();
  H.startRace();
  for (let i = 0; i < 30; i++) { g.player.invuln = 99; g.player.lives = 3; H.tick(); }
  if (time == null) { g.player.invuln = 0; g.player.lives = 1; M.takeHit(); }
  else {
    g.raceTime = time;
    g.player.z = g.race.length - 3;
    for (const r of g.racers) r.z = g.player.z - 400;
  }
  until(() => g.state === STATES.GAME_OVER, 60 * 12);
  return g.results;
}
// One results frame: its draw list, and the glyph check.
function resultsFrame() { H.REC.on = true; H.REC.list.length = 0; M.render(); H.REC.on = false; return H.REC.list.slice(); }
const comboSevens = () => H.audioCalls("sfxComboTier").filter((c) => c[1] === 7).length;

{
  add("B1 a race's board: \"r\" + the career race, \"d\" + the day for the daily",
    LB.boardFor(RACES[2]) === "r3" && LB.boardFor(D.dailyRace("2026-12-02")) === "d2026-12-02" && LB.boardFor(null) === "");
  add("B2 PLAYER1 (everyone's first name) doesn't count as a name for the board",
    LB.isDefaultName("PLAYER1") && LB.isDefaultName("player1") && LB.isDefaultName("") && !LB.isDefaultName("TESTER"));

  g.playerName = "PLAYER1";
  let res = race(190);
  await settle();
  add("B3 finishing as PLAYER1 posts nothing; the results ask for a name",
    res && !res.dnf && res.boardId === "r1" && res.board && res.board.state === "noname" && POSTS.length === 0,
    JSON.stringify(res && { boardId: res.boardId, board: res.board, posts: POSTS.length }));
  const plain = (() => { const b = res.board; res.board = null; const l = resultsFrame(); res.board = b; return l; })();
  const asked = resultsFrame();
  add("B4 ...a line of its own on the results", asked.length > plain.length, `${plain.length} -> ${asked.length}`);

  g.playerName = LB.setPlayerName("TESTER");
  res = race(190);
  const sevens0 = comboSevens();
  const sending = res.board && res.board.state;
  await settle();
  const p0 = POSTS[POSTS.length - 1] || {};
  add("B5 a named finish goes up on its race's board: the name, the time to the millisecond (rounded down), the car",
    POSTS.length === 1 && p0.board === "r1" && p0.name === "TESTER" && p0.car === getSelectedId()
    && p0.time === Math.floor(res.time * 1000) / 1000 && DB.get(KEY("r1")).v.get("TESTER") === Math.round(p0.time * 1000),
    JSON.stringify(p0) + " " + res.time);
  add("B6 the results say WORLD BOARD... until it answers, then the rank; first on the board is a WORLD RECORD, with a fanfare",
    sending === "sending" && res.board?.state === "ok" && res.board.rank === 1 && res.board.total === 1 && res.board.pb && res.board.record
    && comboSevens() === sevens0 + 1, JSON.stringify(res.board) + " sevens " + (comboSevens() - sevens0));
  const best1 = p0.time;

  res = race(200);
  const sevens1 = comboSevens();
  await settle();
  add("B7 a slower race: ranked, no best, no record, no fanfare",
    res.board?.state === "ok" && res.board.rank === 1 && !res.board.pb && !res.board.record && comboSevens() === sevens1
    && DB.get(KEY("r1")).v.get("TESTER") === Math.round(best1 * 1000), JSON.stringify(res.board));
  await api("POST", { body: { board: "r1", name: "BOB", time: 150, car: "chrome" }, ip: "2.2.2.2" });
  res = race(180);
  await settle();
  add("B8 behind a quicker driver: WORLD RANK 2 OF 2, a best of your own but no record",
    res.board?.state === "ok" && res.board.rank === 2 && res.board.total === 2 && res.board.pb && !res.board.record, JSON.stringify(res.board));
  const shown = resultsFrame();
  add("B9 the results draw every board line in the pixel font", shown.length > 0 && MISSING_GLYPHS.size === 0,
    [...MISSING_GLYPHS].join(""));

  const n0 = POSTS.length;
  res = race(null);
  await settle();
  add("B10 a DNF never goes on the board", res.dnf && !res.board && POSTS.length === n0 && res.boardId === "r1",
    JSON.stringify({ dnf: res.dnf, board: res.board, posts: POSTS.length - n0 }));

  // Offline: the time waits on the phone, and goes up on the next load.
  online = false;
  res = race(170);
  await settle();
  const waiting = JSON.parse(H.LS.get("joshua1.board.pending.v1") || "{}");
  add("B11 a finish with no signal: OFFLINE - SENDS LATER, and the time waits on the phone",
    res.board?.state === "offline" && waiting.r1 && waiting.r1.name === "TESTER" && waiting.r1.time === Math.floor(res.time * 1000) / 1000,
    JSON.stringify([res.board, waiting]));
  race(175);
  await settle();
  const still = JSON.parse(H.LS.get("joshua1.board.pending.v1") || "{}");
  add("B12 ...a slower one offline doesn't replace it", still.r1 && still.r1.time === waiting.r1.time, JSON.stringify(still));
  // A daily that's long gone by the time the phone's back online.
  const gone = { board: "d" + plus(TODAY, -5), name: "TESTER", time: 200, car: "jade" };
  H.LS.set("joshua1.board.pending.v1", JSON.stringify({ ...still, [gone.board]: gone }));
  await LB.flushPendingTimes();
  const left0 = JSON.parse(H.LS.get("joshua1.board.pending.v1") || "{}");
  add("B13 still offline, the next load keeps them waiting", left0.r1 && left0[gone.board], JSON.stringify(left0));
  online = true;
  const before = POSTS.length;
  await LB.flushPendingTimes();
  const left = JSON.parse(H.LS.get("joshua1.board.pending.v1") || "{}");
  add("B14 back online, the waiting time goes up (a new best here); a board that refuses one drops it",
    POSTS.length === before + 2 && Object.keys(left).length === 0 && DB.get(KEY("r1")).v.get("TESTER") === Math.round(waiting.r1.time * 1000)
    && LB.myStanding("r1", "TESTER") && LB.myStanding("r1", "TESTER").rank === 2 && LB.myStanding("r1", "SOMEONE") === null,
    JSON.stringify([left, LB.myStanding("r1", "TESTER")]));

  // The daily.
  res = race(205, true);
  await settle();
  const pd = POSTS[POSTS.length - 1];
  add("B15 the daily goes up on today's board", res.daily && res.boardId === "d" + TODAY && pd?.board === "d" + TODAY && res.board?.state === "ok"
    && res.board.rank === 1 && DB.get(KEY("d" + TODAY)).ttl === 40 * 86400, JSON.stringify([res.boardId, pd, res.board]));
  let copied = "";
  navigator.clipboard = { writeText: (t) => { copied = t; return Promise.resolve(); } };
  click($("go-share"));
  await settle();
  delete navigator.clipboard;
  add("B16 ...and the daily's SHARE line carries the world rank", /^1ST \d:\d\d\.\d\d - WORLD #1 OF 1$/.test(copied.split("\n")[1] || ""),
    JSON.stringify(copied));
  // The phone keeps its copies of the career boards, and of the newest dailies only.
  for (let i = 1; i <= 5; i++) await LB.fetchBoard("d" + plus(TODAY, -10 - i));
  const cache = JSON.parse(H.LS.get("joshua1.board.cache.v1") || "{}");
  const dailies = Object.keys(cache).filter((k) => k[0] === "d").sort();
  add("B17 the phone remembers the career boards and its three newest dailies, no more",
    dailies.length === 3 && dailies[2] === "d" + TODAY && !cache["d" + plus(TODAY, -15)] && !!cache.r1, Object.keys(cache).join(","));
}

// ═══ C. THE BOARDS PANEL ═════════════════════════════════════════════════════
const list = () => $("lb-list").children;
const clearList = () => { $("lb-list").children.length = 0; };
const rowText = (row) => row.children.map((c) => c.textContent).join("|");
{
  // From the daily's results.
  clearList();
  click($("go-board"));
  H.tick();
  const openedFrom = g.boardFrom;
  const cachedRows = list().length;
  clearList();
  await settle();
  const day = D.dailyRace();
  const rows = list();
  add("C1 BOARD on the results opens the world boards at that race's board",
    g.state === STATES.BOARD && openedFrom === STATES.GAME_OVER && $("leaderboard").classList.contains("show")
    && $("lb-title").textContent === "DAILY " + D.dayLabel(TODAY) + " - " + day.name, `${g.state} ${$("lb-title").textContent}`);
  add("C2 this phone's copy shows at once, then the live board: your row highlighted, your time as the race clock shows it",
    cachedRows === 1 && rows.length === 1 && rowText(rows[0]) === "01||TESTER|" + raceClock(g.results.time) && rows[0].classList.contains("me")
    && $("lb-status").textContent === "1 DRIVER", rows.map(rowText).join(" / ") + " · " + $("lb-status").textContent);
  const swatch = rows[0] && rows[0].children[1];
  add("C3 each row carries a swatch in the livery of the car that set it", swatch && swatch.className === "lb-swatch" && /^#|^rgb/.test(swatch.style.background || ""),
    JSON.stringify(swatch && swatch.style));
  // The same instant drawn as the board and as the results: the same picture.
  const boardFrame = resultsFrame();
  g.state = STATES.GAME_OVER; const resFrame = resultsFrame(); g.state = STATES.BOARD; resultsFrame();
  add("C4 the results stay behind the panel", JSON.stringify(boardFrame) === JSON.stringify(resFrame) && $("leaderboard").classList.contains("show"));

  // Flip through.
  click($("lb-next"));
  clearList();
  await settle();
  add("C5 the arrow flips to the next board: race 1, quickest first",
    g.boardIdx === 1 && $("lb-title").textContent === "RACE 1 - " + RACES[0].name && list().length === 2 && rowText(list()[0]).startsWith("01||BOB|")
    && rowText(list()[1]).startsWith("02||TESTER|") && list()[1].classList.contains("me"), $("lb-title").textContent + " " + list().map(rowText).join(" / "));
  click($("lb-prev")); click($("lb-prev"));
  await settle();
  add("C6 ...and wraps round, back past the daily to race 8", g.boardIdx === RACES.length && $("lb-title").textContent === "RACE 8 - " + RACES[7].name,
    `${g.boardIdx} ${$("lb-title").textContent}`);
  H.key("ArrowRight"); H.key("ArrowRight", "keyup"); H.tick();
  await settle();
  add("C7 the arrow keys flip boards too", g.boardIdx === 0 && $("lb-title").textContent.startsWith("DAILY "), `${g.boardIdx}`);
  click($("lb-next")); click($("lb-next"));
  clearList();
  await settle();
  add("C8 a board nobody's raced yet invites you", g.boardIdx === 2 && list().length === 0 && $("lb-status").textContent === "NO TIMES YET — BE THE FIRST!",
    `${g.boardIdx} ${$("lb-status").textContent}`);
  // A board's answer that lands after you've flipped on is ignored: race 1's
  // (two rows) is still on its way when the daily's (one) is asked for.
  click($("lb-prev")); click($("lb-prev"));
  clearList();
  await settle();
  add("C9 a slow answer for a board you've flipped past never replaces the one on show",
    g.boardIdx === 0 && $("lb-title").textContent.startsWith("DAILY ") && list().length === 1 && rowText(list()[0]).includes("TESTER"),
    list().map(rowText).join(" / "));
  // Close with Enter: back on the results, and the Enter doesn't retry the race.
  H.key("Enter"); H.tick(); H.key("Enter", "keyup");
  for (let i = 0; i < 20; i++) H.tick();
  add("C10 Enter (or Escape, or BACK) closes it: back on the results, without retrying the race",
    g.state === STATES.GAME_OVER && !$("leaderboard").classList.contains("show") && $("gameover-actions").classList.contains("show"), g.state);
  click($("go-board"));
  click($("lb-back"));
  H.tick();
  add("C11 BACK closes it the same way", g.state === STATES.GAME_OVER, g.state);

  // From the RACES panel: opened at the race lined up, BACK to the panel.
  g.dailyOn = false;
  g.state = STATES.RACES; H.tick(); H.tick();
  click($("races-boards"));
  H.tick();
  clearList();
  await settle();
  const c12 = [g.state === STATES.BOARD, g.boardFrom === STATES.RACES, $("lb-title").textContent === "RACE 1 - " + RACES[0].name, !$("races").classList.contains("show")];
  const overMenu = resultsFrame();
  g.state = STATES.RACES; const racesFrame = resultsFrame(); g.state = STATES.BOARD; resultsFrame();
  c12.push(JSON.stringify(overMenu) === JSON.stringify(racesFrame));
  add("C12 BOARDS on the RACES panel opens the board of the race lined up, over the menu", c12.every(Boolean), c12.join(","));
  click($("lb-back"));
  H.tick();
  add("C13 ...and BACK returns to the RACES panel", g.state === STATES.RACES && $("races").classList.contains("show"), g.state);

  // Below the top 20: your row at the foot, with your rank.
  for (let i = 0; i < 25; i++) zset(KEY("r3")).set("Q" + i, 200000 + i);
  const r3 = await LB.submitTime({ board: "r3", name: "TESTER", time: 300, car: "jade" });
  click($("races-boards"));
  click($("lb-next")); click($("lb-next"));
  H.tick();
  clearList();
  await settle();
  const foot = list();
  add("C14 ranked below the top 20: the top 20, a gap, then your row with its rank",
    r3.ok && r3.rank === 26 && foot.length === 22 && foot[20].className === "lb-gap" && rowText(foot[21]) === "26||TESTER|" + raceClock(300)
    && foot[21].classList.contains("me") && $("lb-status").textContent === "26 DRIVERS", foot.slice(19).map((r) => r.className + ":" + (r.children.length ? rowText(r) : r.textContent)).join(" / "));
  // Offline: the last copy seen, or nothing.
  online = false;
  click($("lb-prev")); click($("lb-prev"));
  clearList();
  await settle();
  const offRows = list().length;
  const offStatus = $("lb-status").textContent;
  for (let i = 0; i < 4; i++) click($("lb-next"));
  clearList();
  await settle();
  add("C15 offline, a board shows the copy this phone saw last (OFFLINE — LAST SEEN), or says OFFLINE",
    offRows === 2 && offStatus === "OFFLINE — LAST SEEN" && $("lb-status").textContent === "OFFLINE" && list().length === 0,
    `${offRows} ${offStatus} / ${$("lb-status").textContent}`);
  online = true;
  // As PLAYER1: no row of yours, and how to get one.
  g.playerName = LB.setPlayerName("PLAYER1");
  click($("lb-next"));
  clearList();
  await settle();
  const hint = list().find((r) => r.className === "lb-hint");
  add("C16 as PLAYER1, the foot of the board says how to join it",
    !!hint && hint.textContent === "SET A NAME (✎ NAME) TO JOIN THE BOARD" && !list().some((r) => r.classList && r.classList.contains("me")),
    list().map((r) => r.className).join(","));
  // The board API not set up on this deployment.
  const url = process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_URL;
  click($("lb-next"));
  clearList();
  await settle();
  process.env.UPSTASH_REDIS_REST_URL = url;
  add("C17 a deployment with no board says BOARD UNAVAILABLE", $("lb-status").textContent === "BOARD UNAVAILABLE", $("lb-status").textContent);
  click($("lb-back"));
  H.tick();
  g.playerName = LB.setPlayerName("TESTER");
  // A career race's results open that race's board.
  race(195);
  await settle();
  click($("go-board"));
  H.tick();
  add("C18 BOARD on a career race's results opens that race's board", g.state === STATES.BOARD && $("lb-title").textContent === "RACE 1 - " + RACES[0].name,
    $("lb-title").textContent);
  click($("lb-back"));
  H.tick();
}

// ═══ D. THE DAILY'S ROAD IS THE SAME FOR EVERYONE ════════════════════════════
{
  // The game sets it up: the daily's traffic and ramps roll the day's streams,
  // a career race rolls fresh.
  race(190, false);
  const career = { rand: g.traffic.rand, rhythm: g.traffic.rhythm, ramps: g.ramps.rand };
  race(190, true);
  add("D1 a daily race seeds its traffic and ramps, and lays its rhythm by distance; a career race doesn't",
    career.rand === null && career.rhythm === null && career.ramps === null
    && typeof g.traffic.rand === "function" && g.traffic.rhythm === M.roadRhythm && typeof g.ramps.rand === "function");
  const r1 = M.roadRhythm(5000);
  g.raceTime = 77;
  const r2 = M.roadRhythm(5000);
  const r3 = M.roadRhythm(5000 + RACE.densityWavePeriod * 65 / 4);
  add("D2 the daily's rhythm depends on where you are, not when you get there",
    JSON.stringify(r1) === JSON.stringify(r2) && r1.rowGapZ !== r3.rowGapZ && r1.densityMul > 0, JSON.stringify([r1, r3]));

  // Lay the day's road as two drivers would reach it: one in short steps, one
  // in long strides. The same cars, in the same places.
  const skinIds = new Map();
  const skin = (s) => { if (!skinIds.has(s)) skinIds.set(s, skinIds.size); return skinIds.get(s); };
  function layRoad(day, stride, rhythm = true) {
    const sys = T.makeTrafficSystem({ rowGapZ: g.trafficGap0, rand: D.roadRandom(day, "traffic") });
    sys.rhythm = rhythm ? M.roadRhythm : null;
    sys.keep = g.traffic.keep;
    sys.nextRowZ = RACE.firstTrafficZ;
    const out = [], seen = new WeakSet();
    for (let z = 0; z < 6000; z += stride) {
      T.updateTraffic(sys, 0, z, g.map, null, 0, false);
      for (const c of sys.list) if (!seen.has(c)) { seen.add(c); if (c.z < 6000) out.push([c.z.toFixed(6), c.laneIdx, c.laneTo, skin(c.skin), c.cruise.toFixed(6)].join("|")); }
    }
    return out;
  }
  const a = layRoad(TODAY, 7), b = layRoad(TODAY, 113), other = layRoad(plus(TODAY, 1), 7), flat = layRoad(TODAY, 7, false);
  add("D3 the daily lays the same cars in the same places however you reach them",
    a.length > 100 && JSON.stringify(a) === JSON.stringify(b), `${a.length} vs ${b.length}; first diff at ${a.findIndex((x, i) => x !== b[i])}`);
  add("D3b ...breathing as it goes: laid without its rhythm, it's a different road", JSON.stringify(a) !== JSON.stringify(flat));
  add("D4 ...and tomorrow's road is a different one", JSON.stringify(a.slice(0, 30)) !== JSON.stringify(other.slice(0, 30)));

  // Two whole races of the day, driven differently with different luck for
  // everything else (rivals, the helicopter): the same traffic and ramps.
  function drive(seedN, style) {
    H.seed(seedN);
    g.dailyOn = true;
    g.state = STATES.TITLE; H.tick();
    H.startRace();
    const seen = new WeakSet(), cars = [], ramps = [];
    for (let i = 0; i < 60 * 60 && g.state === STATES.RACE; i++) {
      const p = g.player;
      p.invuln = 99; p.lives = 3;
      if (style === "fast" && i % 300 === 0) { p.nitro = 1; M.fireNitro(); }
      if (i % 90 === 0) { const k = (i / 90) % 2 ? "ArrowLeft" : "ArrowRight"; H.key(style === "fast" ? k : "ArrowLeft"); }
      if (i % 90 === 45) { H.key("ArrowLeft", "keyup"); H.key("ArrowRight", "keyup"); }
      H.tick();
      for (const c of g.traffic.list) if (!seen.has(c) && !c.oncoming) { seen.add(c); cars.push([c.laneIdx, c.laneTo, skin(c.skin), c.cruise.toFixed(6)].join("|")); }
      for (const r of g.ramps.list) if (!seen.has(r)) { seen.add(r); ramps.push(r.z); }
    }
    H.key("ArrowLeft", "keyup"); H.key("ArrowRight", "keyup");
    return { cars, ramps, z: g.player.z, x: g.player.x };
  }
  const slow = drive(11, "slow"), fast = drive(12, "fast");
  const n = Math.min(slow.cars.length, fast.cars.length), nr = Math.min(slow.ramps.length, fast.ramps.length);
  add("D5 two drivers on the day's road, one quicker, with different rivals: the same cars and the same ramps",
    Math.abs(fast.z - slow.z) > 100 && n > 50 && nr >= 2
    && JSON.stringify(slow.cars.slice(0, n)) === JSON.stringify(fast.cars.slice(0, n))
    && JSON.stringify(slow.ramps.slice(0, nr)) === JSON.stringify(fast.ramps.slice(0, nr)),
    `z ${slow.z.toFixed(0)} / ${fast.z.toFixed(0)}, cars ${n}, ramps ${nr}, first car diff ${slow.cars.findIndex((x, i) => x !== fast.cars[i])}`);
  g.state = STATES.TITLE; H.tick();
}

// ═══ E. THE FONT ═════════════════════════════════════════════════════════════
add("E1 nothing on the results fell back to the '?' glyph", MISSING_GLYPHS.size === 0, [...MISSING_GLYPHS].join(""));

// ═══ F. THE PRIVACY POLICY ═══════════════════════════════════════════════════
// Play wants a policy URL and a link inside the app, and the page must say what
// the boards really keep: its numbers are read from the API, not retyped.
{
  const read = (rel) => { try { return readFileSync(path.join(ROOT, rel), "utf8"); } catch { return ""; } };
  const html = read("index.html"), api = read("api/leaderboard.js");
  const policy = read("privacy.html").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const panel = html.slice(html.indexOf('id="leaderboard"'), html.indexOf("<!-- Garage"));
  const link = (panel.match(/<a\b[^>]*>/g) || []).find((a) => /href="\/privacy"/.test(a)) || "";
  add("F1 the boards panel links the policy at /privacy, opened beside the game",
    /target="_blank"/.test(link) && /rel="noopener"/.test(link), link || "no link in the panel");
  const keepDays = Number((api.match(/DAILY_KEEP_SEC\s*=\s*(\d+)\s*\*\s*86400/) || [])[1]);
  const rlSec = Number((api.match(/RL_WINDOW_SEC\s*=\s*(\d+)/) || [])[1]);
  const facts = {
    [`dailies kept ${keepDays} days`]: keepDays > 0 && policy.includes(`deleted automatically ${keepDays} days after its last entry`),
    [`IP counted ${rlSec} seconds`]: rlSec > 0 && policy.includes(`per IP address for ${rlSec} seconds`),
    "PLAYER1 never sent": policy.includes("Nothing is sent while your nickname is still PLAYER1"),
    "unfinished never sent": policy.includes("a race you don't finish is never sent"),
    "the car is named": policy.includes("which car you drove"),
    "public contact": policy.includes("thekineticsilence@gmail.com"),
  };
  const wrong = Object.keys(facts).filter((k) => !facts[k]);
  add("F2 the policy states what the boards keep, with the API's own numbers", policy.length > 0 && !wrong.length,
    policy.length ? wrong.join(", ") : "privacy.html missing");
  const ignored = read(".vercelignore").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  let clean = false; try { clean = JSON.parse(read("vercel.json")).cleanUrls === true; } catch {}
  add("F3 /privacy is deployed: cleanUrls on, privacy.html not ignored",
    clean && existsSync(path.join(ROOT, "privacy.html")) && !ignored.some((l) => /privacy|^\*\.html$/.test(l)),
    `cleanUrls ${clean}, ignored ${ignored.filter((l) => /html|privacy/.test(l)).join(" ") || "-"}`);
}

console.log("");
let ok = true;
for (const [l, p, d] of R) { if (!p) ok = false; console.log(`   ${p ? "PASS" : "FAIL"}  ${l}${p || !d ? "" : "  [" + d + "]"}`); }
console.log("\n" + (ok ? "=== BOARDS CLEAN ===" : "=== PROBLEMS ==="));
process.exit(ok ? 0 : 1);

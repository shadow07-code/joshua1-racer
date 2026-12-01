// The DAILY RACE (dailyrace.js + its wiring in main.js, ui.js and hud.js): the
// race the date builds, the streak and its freezes, picking it on the RACES
// panel, racing it, the results and the SHARE line — and that it never touches
// the career.
const H = await import("./harness.mjs");
const { M } = H;
const { g, STATES } = M;
const D = await import("../src/dailyrace.js");
const { RACES, getCareer } = await import("../src/career.js");
const { MISSING_GLYPHS } = await import("../src/render.js");
const { CARS, getSelectedId } = await import("../src/garage.js");

const R = [];
const add = (label, pass, detail = "") => R.push([label, !!pass, detail]);
const KEY = "joshua1.raceDaily.v1";
const until = (cond, max = 30) => { for (let i = 0; i < max && !cond(); i++) H.tick(); return cond(); };
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const click = (el) => { for (const fn of el._l.click || []) fn({ stopPropagation() {}, preventDefault() {} }); };
// The day after `day`, n times over.
const plus = (day, n) => new Date(Date.parse(day + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);

// ═══ 1. THE RACE THE DATE BUILDS ═══════════════════════════════════════════
{
  const a = D.dailyRace("2026-12-01"), a2 = D.dailyRace("2026-12-01"), b = D.dailyRace("2026-12-02");
  add("D1 the same date builds the same race; the next day a different one",
    JSON.stringify(a) === JSON.stringify(a2) && JSON.stringify(a) !== JSON.stringify(b), `${a.name} ${a.length} / ${b.name} ${b.length}`);
  let inRange = true, glyphs = true, worst = "";
  const lo = RACES[1], hi = RACES[5];
  for (let i = 0; i < 400; i++) {
    const r = D.dailyRace(plus("2026-01-01", i));
    const ok = r.daily && r.id === 0 && r.length >= 11800 && r.length <= 13000 && r.biome >= 0 && r.biome <= 3
      && r.pace[0] >= lo.pace[0] - 1e-9 && r.pace[1] <= hi.pace[1] + 1e-9 && r.pace[0] < r.pace[1]
      && r.skill[0] >= lo.skill[0] - 1e-9 && r.skill[1] <= hi.skill[1] + 1e-9
      && r.traffic >= lo.traffic - 1e-9 && r.traffic <= hi.traffic + 1e-9;
    if (!ok) { inRange = false; worst = JSON.stringify(r); }
    if (!/^[A-Z ]+$/.test(r.name) || r.name.length > 13) { glyphs = false; worst = r.name; }
  }
  add("D2 every day's race sits inside the career (races 2-6), 11.8-13 km, with a name the pixel font can draw", inRange && glyphs, worst);
  add("D3 the date's label reads like the HUD's font", D.dayLabel("2026-12-01") === "1 DEC" && D.dayLabel("2027-01-31") === "31 JAN");
}

// ═══ 2. THE STREAK ══════════════════════════════════════════════════════════
{
  H.LS.delete(KEY);
  const d0 = "2026-03-01";
  const r1 = D.recordDaily(2, 190.5, d0);
  const again = D.recordDaily(1, 186.2, d0);
  const slower = D.recordDaily(3, 199.9, d0);
  const day = D.getDaily(d0);
  add("D4 a day's first finish starts the streak; more finishes that day don't add to it",
    r1.streak === 1 && r1.streakUp && again.streak === 1 && !again.streakUp && day.streak === 1 && day.tries === 3,
    JSON.stringify([r1.streak, again.streak, day.streak, day.tries]));
  add("D5 the day keeps your FIRST try, and your best only improves on a faster time",
    day.first === 190.5 && day.firstPlace === 2 && day.best === 186.2 && day.bestPlace === 1 && again.newBest && !slower.newBest && r1.firstTry && !again.firstTry,
    JSON.stringify(day));
  const dnf = D.recordDaily(null, 0, plus(d0, 1));
  add("D6 a DNF is a try, but it neither sets a time nor keeps the streak",
    !dnf.streakUp && D.getDaily(plus(d0, 1)).best === 0 && D.getDaily(plus(d0, 1)).tries === 1 && D.getDaily(plus(d0, 1)).streak === 1,
    JSON.stringify(D.getDaily(plus(d0, 1))));
  // Day 2 missed (the DNF doesn't count), day 3 finished: the starting freeze covers it.
  const f = D.recordDaily(4, 200, plus(d0, 2));
  add("D7 a missed day spends a FREEZE and the streak lives on", f.streak === 2 && f.freezeUsed === 1 && D.getDaily(plus(d0, 2)).freezes === 0,
    JSON.stringify(f));
  // Two more missed with no freeze left: it starts again.
  const gone = D.getDaily(plus(d0, 5));
  const fresh = D.recordDaily(5, 210, plus(d0, 5));
  add("D8 ...but with no freeze left, missing days ends it: the next finish starts again at 1",
    gone.streak === 0 && fresh.streak === 1 && fresh.streakUp, `${gone.streak} -> ${fresh.streak}`);
  // A week in a row: milestones at 3 and 7, a freeze earned at 7 (two at most).
  H.LS.delete(KEY);
  const ms = [];
  let earned = 0;
  for (let i = 0; i < 14; i++) {
    const o = D.recordDaily(1, 180, plus("2026-05-01", i));
    if (o.milestone) ms.push(o.milestone);
    if (o.freezeEarned) earned++;
  }
  const end = D.getDaily(plus("2026-05-01", 13));
  add("D9 every 7 days earns a freeze (hold 2 at most); 3, 7 and 14 days are milestones",
    end.streak === 14 && ms.join(",") === "3,7,14" && earned === 1 && end.freezes === 2 && end.topStreak === 14,
    `streak ${end.streak}, milestones ${ms}, earned ${earned}, freezes ${end.freezes}`);
  // A clock that runs backwards can't farm the streak.
  const back = D.recordDaily(1, 170, plus("2026-05-01", 10));
  add("D10 a phone clock set back a few days doesn't add to the streak", !back.streakUp && D.getDaily(plus("2026-05-01", 13)).streak === 14,
    JSON.stringify(back));
  // A corrupt save is a fresh one.
  H.LS.set(KEY, '{"streak":"lots","freezes":99,"best":-5,"day":"yesterday","lastDay":7}');
  const c = D.getDaily("2026-06-01");
  H.LS.set(KEY, "not json");
  const c2 = D.getDaily("2026-06-01");
  add("D11 a corrupt daily save reads as a fresh one, never a crash", c.streak === 0 && c.best === 0 && c.freezes <= 2 && c2.streak === 0 && c2.freezes === 1,
    JSON.stringify([c, c2].map((x) => [x.streak, x.best, x.freezes])));
  H.LS.delete(KEY);
}

// ═══ 3. PICKING IT, RACING IT ═══════════════════════════════════════════════
{
  H.LS.delete("joshua1.career.v1");
  H.LS.delete(KEY);
  const before = JSON.stringify(getCareer());
  // RACES panel: the DAILY row sits on top; tapping it lines today's daily up.
  g.state = STATES.TITLE; H.tick();
  click(document.getElementById("btn-races"));
  until(() => g.state === STATES.RACES);
  H.tick();
  const list = document.getElementById("races-list").children;
  const row = [...list].reverse().find((e) => /daily-row/.test(e.className));
  add("D12 the RACES panel lists today's DAILY", !!row && row.children[1].textContent === "DAILY RACE" && /NEW TODAY/.test(row.children[2].textContent),
    row ? row.children.map((c) => c.textContent).join(" | ") : "no row");
  click(row);
  until(() => g.state === STATES.TITLE);
  add("D13 tapping it lines the daily up on the title", g.state === STATES.TITLE && g.dailyOn === true);
  H.REC.on = true; H.REC.list.length = 0; H.tick(); H.REC.on = false;
  // Start it.
  H.seed(3);
  const ok = H.startRace();
  const today = D.dailyRace();
  const liveries = CARS.filter((c) => !c.sprite && c.id !== getSelectedId());
  const roster = [0, 1, 2, 3, 4].map((i) => liveries[(i + today.liveryShift) % liveries.length].id).join(",");
  add("D14 TAP TO START runs today's daily: its length, its zone, the day's own five rivals", ok && g.race.daily && g.race.length === today.length && g.race.name === today.name
    && g.racers.map((r) => r.carId).join(",") === roster, `${g.race && g.race.name} ${g.race && g.race.length} ${g.racers.map((r) => r.carId)} vs ${roster}`);
  const ids1 = g.racers.map((r) => r.carId).join(",");
  // Win it: rivals well back, you over the line.
  const p = g.player;
  for (let i = 0; i < 60 * 4; i++) { p.invuln = 99; p.lives = 3; H.tick(); }
  p.z = g.race.length - 20;
  for (const r of g.racers) r.z = p.z - 300;
  until(() => g.state === STATES.GAME_OVER, 60 * 5);
  const res = g.results;
  add("D15 the results are the daily's: place, time, streak started; no NEXT RACE, a SHARE button",
    g.state === STATES.GAME_OVER && res && res.daily && res.place === 1 && res.streak === 1 && res.streakUp
    && !document.getElementById("go-next").classList.contains("show") && document.getElementById("go-share").classList.contains("show"),
    JSON.stringify(res && { daily: res.daily, place: res.place, streak: res.streak }));
  add("D16 the daily never touches the career", JSON.stringify(getCareer()) === before, JSON.stringify(getCareer()));
  // SHARE: the phone's sheet if it has one, else the clipboard.
  let copied = "";
  navigator.clipboard = { writeText: (t) => { copied = t; return Promise.resolve(); } };
  click(document.getElementById("go-share"));
  await flush();
  H.REC.on = true; H.REC.list.length = 0; H.tick(); H.REC.on = false;
  const lines = copied.split("\n");
  add("D17 SHARE copies the day's line (date, race, place, time, where to play) and says COPIED!",
    lines.length === 3 && lines[0].includes("DAILY " + D.dayLabel(D.dayKey())) && lines[0].includes(today.name) && /^1ST \d:\d\d\.\d\d/.test(lines[1])
    && lines[2] === "joshua1-racer.vercel.app" && g.shareNote > 0, JSON.stringify(copied));
  let shared = null;
  navigator.share = (o) => { shared = o; return Promise.resolve(); };
  click(document.getElementById("go-share"));
  add("D18 ...and on a phone with a share sheet it opens that instead", shared && shared.text === copied, JSON.stringify(shared));
  delete navigator.share; delete navigator.clipboard;
  // RETRY runs the daily again; a slower second go keeps the first as best.
  H.seed(4);
  H.key("Enter"); H.key("Enter", "keyup");
  until(() => g.state === STATES.RACE, 200);
  add("D19 RETRY runs the daily again, with the same field", g.state === STATES.RACE && g.race.daily && g.racers.map((r) => r.carId).join(",") === ids1,
    `${g.race && g.race.daily} ${g.racers.map((r) => r.carId).join(",")} vs ${ids1}`);
  for (let i = 0; i < 60 * 8; i++) { g.player.invuln = 99; g.player.lives = 3; H.tick(); }
  g.player.z = g.race.length - 20;
  for (const r of g.racers) r.z = g.player.z + 200;
  until(() => g.state === STATES.GAME_OVER, 60 * 5);
  const day = D.getDaily();
  add("D20 a second go the same day: a try counted, the streak unchanged, the first try kept",
    g.results.daily && day.tries === 2 && day.streak === 1 && !g.results.streakUp && day.first === res.time, JSON.stringify(day));
  // Picking a career race turns the daily off.
  g.state = STATES.RACES; H.tick(); H.tick();
  const rows = document.getElementById("races-list").children;
  const race1 = [...rows].reverse().find((e) => !/daily-row/.test(e.className) && e.children[1] && e.children[1].textContent === RACES[0].name);
  click(race1);
  until(() => g.state === STATES.TITLE);
  H.seed(5);
  H.startRace();
  add("D21 picking a career race on the panel turns the daily off", !g.dailyOn && g.race && !g.race.daily && g.race.id === 1, `${g.dailyOn} ${g.race && g.race.id}`);
}

// ═══ 4. THE FONT ═════════════════════════════════════════════════════════════
add("D22 nothing on the daily's title card or results fell back to the '?' glyph", MISSING_GLYPHS.size === 0,
  "missing: " + [...MISSING_GLYPHS].map((c) => JSON.stringify(c)).join(" "));

console.log("");
let ok = true;
for (const [l, p, d] of R) { if (!p) ok = false; console.log(`   ${p ? "PASS" : "FAIL"}  ${l}${p || !d ? "" : "  [" + d + "]"}`); }
console.log("\n" + (ok ? "=== DAILY CLEAN ===" : "=== PROBLEMS ==="));
process.exit(ok ? 0 : 1);

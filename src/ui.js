// DOM wiring for the HTML overlays layered over the canvas: the title-screen
// buttons, the name-entry panel, the RACES and GARAGE panels, the world boards
// panel, and the results action bar. main.js owns game state; this module just shows/hides
// the overlays and reports user intent back through callbacks.

import { sanitizeName, getPlayerName } from "./leaderboard.js";
import { W, H, PALETTE } from "./config.js";
import { TITLE_BAND, raceClock } from "./hud.js";

let el = {};            // cached elements
let cb = {};            // callbacks supplied by main.js

export function initUI(callbacks) {
  cb = callbacks || {};
  el = {
    btnLeaderboard: document.getElementById("btn-leaderboard"),
    btnRaces: document.getElementById("btn-races"),
    racesPanel: document.getElementById("races"),
    racesList: document.getElementById("races-list"),
    racesBack: document.getElementById("races-back"),
    racesBoards: document.getElementById("races-boards"),
    goNext: document.getElementById("go-next"),
    btnName: document.getElementById("btn-name"),
    btnGarage: document.getElementById("btn-garage"),
    btnInstall: document.getElementById("btn-install"),
    titleControls: document.getElementById("title-controls"),
    garagePanel: document.getElementById("garage"),
    garageList: document.getElementById("garage-list"),
    garageBack: document.getElementById("garage-back"),
    soundControls: document.getElementById("sound-controls"),
    namePanel: document.getElementById("name-entry"),
    nameInput: document.getElementById("name-input"),
    nameStart: document.getElementById("name-start"),
    nameBack: document.getElementById("name-back"),
    lbPanel: document.getElementById("leaderboard"),
    lbList: document.getElementById("lb-list"),
    lbStatus: document.getElementById("lb-status"),
    lbBack: document.getElementById("lb-back"),
    lbTitle: document.getElementById("lb-title"),
    lbPrev: document.getElementById("lb-prev"),
    lbNext: document.getElementById("lb-next"),
    goActions: document.getElementById("gameover-actions"),
    goAgain: document.getElementById("go-again"),
    goShare: document.getElementById("go-share"),
    goBoard: document.getElementById("go-board"),
    goExit: document.getElementById("go-exit"),
    pausePanel: document.getElementById("pause-menu"),
    pauseResume: document.getElementById("pause-resume"),
    pauseRestart: document.getElementById("pause-restart"),
    pauseQuit: document.getElementById("pause-quit"),
  };

  // Title LEADERBOARD button.
  if (el.btnLeaderboard) {
    el.btnLeaderboard.addEventListener("click", (e) => {
      e.stopPropagation();
      cb.onOpenLeaderboard && cb.onOpenLeaderboard();
    });
  }

  // Title RACES button + the panel's BACK.
  if (el.btnRaces) {
    el.btnRaces.addEventListener("click", (e) => {
      e.stopPropagation();
      cb.onOpenRaces && cb.onOpenRaces();
    });
  }
  if (el.racesBack) {
    el.racesBack.addEventListener("click", (e) => {
      e.stopPropagation();
      cb.onRacesBack && cb.onRacesBack();
    });
  }
  // ...and its BOARDS: the world boards, opened at the race lined up.
  if (el.racesBoards) {
    el.racesBoards.addEventListener("click", (e) => {
      e.stopPropagation();
      cb.onOpenBoards && cb.onOpenBoards();
    });
  }

  // Title CHANGE NAME button — opens the rename dialog (never on Play).
  if (el.btnName) {
    el.btnName.addEventListener("click", (e) => {
      e.stopPropagation();
      cb.onOpenNameEdit && cb.onOpenNameEdit();
    });
  }

  // Title GARAGE button + the panel's BACK.
  if (el.btnGarage) {
    el.btnGarage.addEventListener("click", (e) => {
      e.stopPropagation();
      cb.onOpenGarage && cb.onOpenGarage();
    });
  }
  if (el.garageBack) {
    el.garageBack.addEventListener("click", (e) => {
      e.stopPropagation();
      cb.onGarageBack && cb.onGarageBack();
    });
  }

  // Name entry.
  const confirmName = () => {
    const clean = sanitizeName(el.nameInput ? el.nameInput.value : "") || "AAA";
    cb.onNameConfirm && cb.onNameConfirm(clean);
  };
  if (el.nameStart) el.nameStart.addEventListener("click", (e) => { e.stopPropagation(); confirmName(); });
  if (el.nameBack) el.nameBack.addEventListener("click", (e) => { e.stopPropagation(); cb.onNameBack && cb.onNameBack(); });
  if (el.nameInput) {
    el.nameInput.addEventListener("keydown", (e) => {
      e.stopPropagation();   // keep typing out of the game's global key handlers
      if (e.key === "Enter") { e.preventDefault(); confirmName(); }
      else if (e.key === "Escape") { e.preventDefault(); cb.onNameBack && cb.onNameBack(); }
    });
    el.nameInput.addEventListener("keyup", (e) => e.stopPropagation());
  }

  // World boards panel: flip through the boards, BACK to where it was opened.
  if (el.lbBack) el.lbBack.addEventListener("click", (e) => { e.stopPropagation(); cb.onBoardBack && cb.onBoardBack(); });
  if (el.lbPrev) el.lbPrev.addEventListener("click", (e) => { e.stopPropagation(); cb.onBoardStep && cb.onBoardStep(-1); });
  if (el.lbNext) el.lbNext.addEventListener("click", (e) => { e.stopPropagation(); cb.onBoardStep && cb.onBoardStep(1); });

  // Game-over actions.
  if (el.goAgain) el.goAgain.addEventListener("click", (e) => { e.stopPropagation(); cb.onPlayAgain && cb.onPlayAgain(); });
  if (el.goNext) el.goNext.addEventListener("click", (e) => { e.stopPropagation(); cb.onNextRace && cb.onNextRace(); });
  if (el.goShare) el.goShare.addEventListener("click", (e) => { e.stopPropagation(); cb.onShareScore && cb.onShareScore(); });
  if (el.goBoard) el.goBoard.addEventListener("click", (e) => { e.stopPropagation(); cb.onResultsBoard && cb.onResultsBoard(); });
  if (el.goExit) el.goExit.addEventListener("click", (e) => { e.stopPropagation(); cb.onExit && cb.onExit(); });

  // Pause menu.
  if (el.pauseResume) el.pauseResume.addEventListener("click", (e) => { e.stopPropagation(); cb.onPauseResume && cb.onPauseResume(); });
  if (el.pauseRestart) el.pauseRestart.addEventListener("click", (e) => { e.stopPropagation(); cb.onPauseRestart && cb.onPauseRestart(); });
  if (el.pauseQuit) el.pauseQuit.addEventListener("click", (e) => { e.stopPropagation(); cb.onPauseQuit && cb.onPauseQuit(); });

  // Keep the control console aligned when the viewport changes (rotation,
  // browser chrome collapsing, desktop resize).
  window.addEventListener("resize", () => {
    if (el.titleControls && el.titleControls.classList.contains("show")) positionTitleUI();
  });
}

function toggle(node, show) { if (node) node.classList.toggle("show", !!show); }

// Map a canvas-Y (0..H) to a screen-Y in px, honouring object-fit:contain
// letterboxing, so the HTML pills line up with what the canvas actually draws.
function titleMetrics() {
  const cv = document.getElementById("game");
  if (!cv) return { offY: 0, scale: (window.innerHeight || H) / H };
  const r = cv.getBoundingClientRect();
  const arC = W / H, arB = r.width / Math.max(1, r.height);
  let drawH, offY;
  if (arB > arC) { drawH = r.height; offY = r.top; }                     // bars left/right
  else { drawH = r.width / arC; offY = r.top + (r.height - drawH) / 2; } // bars top/bottom
  return { offY, scale: drawH / H };
}

// Centre the ONE control console inside TITLE_BAND — the band hud.js paints on
// the canvas for exactly this purpose. Because both sides read the same two
// numbers, the controls can never land on top of canvas text the way the old
// hard-coded y67 stack landed on the daily strip. If the console is taller than
// the band (very short canvases), it top-aligns and is allowed to spill down
// over the hero car rather than being clipped.
// Resolved lazily: pwa.js can show the install button at import time, BEFORE
// initUI() has cached any elements, and the console must still appear.
function consoleNode() {
  if (!el.titleControls) el.titleControls = document.getElementById("title-controls");
  return el.titleControls;
}

export function positionTitleUI() {
  const node = consoleNode();
  if (!node || !node.classList.contains("show")) return;
  const m = titleMetrics();
  const bandTop = m.offY + TITLE_BAND.top * m.scale;
  const bandH = (TITLE_BAND.bottom - TITLE_BAND.top) * m.scale;
  const h = node.offsetHeight || 0;
  node.style.top = Math.round(bandTop + Math.max(0, (bandH - h) / 2)) + "px";
}

// The console is shown whenever any of its controls is. EVERY setter routes
// through here — including pwa.js's install toggle — so a control can never be
// marked visible while the container that holds it is still display:none.
export function syncTitleControls() {
  const node = consoleNode();
  if (!node) return;
  const any = ["btn-install", "btn-leaderboard", "btn-races", "btn-garage", "btn-name", "sound-controls"]
    .some(id => document.getElementById(id)?.classList.contains("show"));
  node.classList.toggle("show", any);
  if (any) positionTitleUI();
}

export function setLeaderboardButtonVisible(show) {
  toggle(el.btnLeaderboard, show);
  syncTitleControls();
}

export function setRacesButtonVisible(show) {
  toggle(el.btnRaces, show);
  syncTitleControls();
}

export function setNameButtonVisible(show) {
  toggle(el.btnName, show);
  syncTitleControls();
}

export function setGarageButtonVisible(show) {
  toggle(el.btnGarage, show);
  syncTitleControls();
}

export function showGaragePanel(show) { toggle(el.garagePanel, show); }

// Render a pixel sprite (2D palette-index array, -1 = transparent) into a canvas
// element for the garage rows — keeps the car previews true to the in-game art.
function spriteCanvas(sprite, scale = 2) {
  const h = sprite.length;
  let w = 0;
  for (const row of sprite) if (row.length > w) w = row.length;
  const cv = document.createElement("canvas");
  cv.width = w * scale; cv.height = h * scale;
  const c = cv.getContext("2d");
  for (let y = 0; y < h; y++) {
    const row = sprite[y];
    for (let x = 0; x < row.length; x++) {
      const idx = row[x];
      if (idx < 0) continue;
      c.fillStyle = PALETTE[idx];
      c.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  return cv;
}

// Build the garage list. data = { cars, selected, spriteFor }. Every car is
// yours: tap one to drive it.
export function renderGarage(data) {
  if (!el.garageList) return;
  const { cars = [], selected = "rosso", spriteFor } = data || {};
  el.garageList.innerHTML = "";

  for (const car of cars) {
    const isEquipped = car.id === selected;

    const row = document.createElement("div");
    row.className = "garage-row" + (isEquipped ? " equipped" : "");

    if (spriteFor) row.appendChild(spriteCanvas(spriteFor(car.id), 2));

    const name = document.createElement("span");
    name.className = "car-name";
    name.textContent = car.name;

    const state = document.createElement("span");
    state.className = "car-state";
    state.textContent = isEquipped ? "EQUIPPED" : "TAP TO USE";

    row.appendChild(name);
    row.appendChild(state);

    if (!isEquipped) {
      row.addEventListener("click", (e) => {
        e.stopPropagation();
        cb.onGaragePick && cb.onGaragePick(car.id);
      });
    }
    el.garageList.appendChild(row);
  }
}

export function setSoundControlsVisible(show) {
  toggle(el.soundControls, show);
  syncTitleControls();
}

export function showNameEntry(show) {
  toggle(el.namePanel, show);
  if (show && el.nameInput) {
    el.nameInput.value = getPlayerName();
    // Focus + select so the remembered name can be confirmed or typed over.
    setTimeout(() => { try { el.nameInput.focus(); el.nameInput.select(); } catch {} }, 30);
  }
}

export function showGameOverActions(show) { toggle(el.goActions, show); }

// The results bar's NEXT RACE button: only when the next race is open.
export function setNextRaceVisible(show) { toggle(el.goNext, show); }
// ...and its SHARE button: a finished daily.
export function setShareVisible(show) { toggle(el.goShare, show); }

export function showRacesPanel(show) { toggle(el.racesPanel, show); }

// Build the career list. data = { races, career: { unlocked, selected, best } }.
// Unlocked races are tappable (they line that race up on the title); locked
// ones say what opens them.
const PLACE = (p) => p + (p === 1 ? "ST" : p === 2 ? "ND" : p === 3 ? "RD" : "TH");
function clock(t) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return m + ":" + (s < 10 ? "0" : "") + s.toFixed(2);
}
export function renderRaces(data) {
  if (!el.racesList) return;
  const { races = [], career = { unlocked: 1, selected: 1, best: {} }, daily = null, dailyOn = false } = data || {};
  el.racesList.innerHTML = "";
  // TODAY'S DAILY on top: open to everyone, a new race every day.
  if (daily) {
    const row = document.createElement("div");
    row.className = "garage-row daily-row" + (dailyOn ? " equipped" : "");
    const num = document.createElement("span");
    num.className = "race-num";
    num.textContent = "★";
    const name = document.createElement("span");
    name.className = "car-name";
    name.textContent = "DAILY RACE";
    const state = document.createElement("span");
    state.className = "car-state";
    const streak = daily.streak > 0 ? "🔥" + daily.streak + " " : "";
    state.textContent = streak + (daily.best ? PLACE(daily.bestPlace) + " " + clock(daily.best) : "NEW TODAY");
    row.appendChild(num);
    row.appendChild(name);
    row.appendChild(state);
    row.addEventListener("click", (e) => {
      e.stopPropagation();
      cb.onDailyPick && cb.onDailyPick();
    });
    el.racesList.appendChild(row);
  }
  for (const race of races) {
    const open = race.id <= career.unlocked;
    const picked = !dailyOn && race.id === career.selected;
    const row = document.createElement("div");
    row.className = "garage-row" + (open ? "" : " locked") + (picked ? " equipped" : "");

    const num = document.createElement("span");
    num.className = "race-num";
    num.textContent = open ? String(race.id) : "🔒";

    const name = document.createElement("span");
    name.className = "car-name";
    name.textContent = race.name;

    const state = document.createElement("span");
    state.className = "car-state";
    const best = career.best && career.best[race.id];
    if (!open) {
      const prev = races.find((r) => r.id === race.id - 1);
      const need = prev ? prev.unlock : 3;
      state.textContent = (need === 1 ? "WIN" : "TOP " + need) + " RACE " + (race.id - 1);
    } else if (best) state.textContent = PLACE(best.place) + " " + clock(best.time);
    else state.textContent = picked ? "NEXT UP" : "TAP TO RACE";

    row.appendChild(num);
    row.appendChild(name);
    row.appendChild(state);
    if (open) {
      row.addEventListener("click", (e) => {
        e.stopPropagation();
        cb.onRacePick && cb.onRacePick(race.id);
      });
    }
    el.racesList.appendChild(row);
  }
}

export function showPauseMenu(show) { toggle(el.pausePanel, show); }

export function showBoardPanel(show) { toggle(el.lbPanel, show); }

// One world board. data = { title, entries: [{ rank, name, time, color }],
// total, loading, offline, unconfigured, me: { name, standing } | null }.
// Your row is highlighted; when your best is below the top 20 it's added at
// the foot with its rank (from your last post). me = null: you're still
// PLAYER1, so the foot says how to get on the board.
export function renderBoard(data) {
  if (!el.lbList) return;
  const { title = "", entries = [], total = 0, loading = false, offline = false, unconfigured = false, me = null } = data || {};
  if (el.lbTitle) el.lbTitle.textContent = title;
  el.lbList.innerHTML = "";
  if (el.lbStatus) {
    let s;
    if (unconfigured) s = "BOARD UNAVAILABLE";
    else if (offline) s = entries.length ? "OFFLINE — LAST SEEN" : "OFFLINE";
    else if (!entries.length) s = loading ? "LOADING…" : "NO TIMES YET — BE THE FIRST!";
    else s = total + (total === 1 ? " DRIVER" : " DRIVERS");
    el.lbStatus.textContent = s;
    el.lbStatus.classList.toggle("show", !!s);
  }
  const mine = me ? sanitizeName(me.name) : "";
  let seen = false;
  for (const en of entries) {
    const row = boardRow(en.rank, en.name, en.time, en.color);
    if (mine && !seen && en.name === mine) { row.classList.add("me"); seen = true; }
    el.lbList.appendChild(row);
  }
  const st = me && me.standing;
  if (mine && !seen && st && st.rank > entries.length) {
    if (entries.length) {
      const gap = document.createElement("div");
      gap.className = "lb-gap";
      gap.textContent = "···";
      el.lbList.appendChild(gap);
    }
    const row = boardRow(st.rank, mine, st.best, null);
    row.classList.add("me");
    el.lbList.appendChild(row);
  }
  if (!me) {
    const hint = document.createElement("div");
    hint.className = "lb-hint";
    hint.textContent = "SET A NAME (✎ NAME) TO JOIN THE BOARD";
    el.lbList.appendChild(hint);
  }
}
function boardRow(rank, name, time, color) {
  const row = document.createElement("div");
  row.className = "lb-row";
  const r = document.createElement("span");
  r.className = "lb-rank";
  r.textContent = String(rank).padStart(2, "0");
  const sw = document.createElement("span");
  sw.className = "lb-swatch";
  if (color) sw.style.background = color;
  const n = document.createElement("span");
  n.className = "lb-name";
  n.textContent = name;
  const tm = document.createElement("span");
  tm.className = "lb-score";
  tm.textContent = raceClock(time);
  row.appendChild(r);
  row.appendChild(sw);
  row.appendChild(n);
  row.appendChild(tm);
  return row;
}

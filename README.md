# Joshua 1 Racer

A top-down pixel-art racing game. Weave through traffic, burn nitrous and beat
five rivals over eight career races, then take on the daily race, which gives
everyone the same road. World boards keep the best times for every race. The car
accelerates on its own: you only steer.

Plain HTML5 Canvas and ES modules, no build step and no dependencies. Installs as
a PWA and plays offline after the first visit.

Play it: https://joshua1-racer.vercel.app

## Run locally

Serve the folder with any static server and open the URL it prints:

```
npx serve .
# or
python -m http.server 5500
```

## Controls

- **Phone:** tap the left or right side of the screen to steer; hold both for nitrous.
- **Keyboard:** arrows or A/D steer (both together for nitrous), Enter fires a full
  tank, M mutes, P pauses, Esc goes back.

## Tests

```
node tests/run_all.mjs
```

Runs the shipped game headlessly in Node (see `tests/README.md`).

## Icons

`node tools/make-icons.mjs` draws every icon from the game's own sprites into
`icons/` and `store/icon-512.png`. Bump `VERSION` in `sw.js` afterwards: installed
copies serve icons from their cache.

## Deploy

Pushing to `main` deploys to Vercel. `.vercelignore` keeps the tests, tools, Play
Store files and the Android project off the site.

## Layout

| Path | What it is |
| --- | --- |
| `index.html`, `manifest.webmanifest`, `sw.js` | The page, install info and offline support |
| `src/main.js` | The game loop, states and collisions |
| `src/config.js` | The palette and every tuning number |
| `src/entities/` | Your car, rivals, traffic, ramps, the helicopter and smoke |
| `src/hud.js`, `src/ui.js` | Everything drawn on the canvas, and the HTML menus |
| `api/leaderboard.js` | The world boards |
| `store/` | Google Play listing art and text |

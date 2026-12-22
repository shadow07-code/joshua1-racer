# Google Play listing art

Made 2026-12-17. Upload these in Play Console > Grow > Store presence > Main
store listing. This folder is for the Play Console only: `.vercelignore` keeps
it off the website. The words to paste are in [listing.md](listing.md).

| File | Play slot | Size |
| --- | --- | --- |
| `icon-512.png` | App icon | 512 x 512 PNG, 32-bit |
| `feature-graphic-1024x500.png` | Feature graphic | 1024 x 500 PNG |
| `screenshot-1-title.png` to `screenshot-6-podium.png` | Phone screenshots | 1080 x 1920 (9:16) PNG |

How they were made (all crisp pixel art, enlarged by whole numbers only):

- **Icon**: the hero car (the default red livery) with nitrous flames on the
  neon road, drawn at 64 x 64 with the game's own sprites, then x8 (by
  `tools/make-icons.mjs`). Play rounds the corners itself, so nothing
  important sits in them.
- **Feature graphic**: the city panorama was painted by Creative Claw (Nano
  Banana 3) from the title screen's city, then mapped onto the game's palette
  at 256 x 125. The neon signs, the logo and the car were redrawn on top with
  the game's own font and sprites, then x4.
- **Screenshots**: real game frames (160 x 284), x6, under a caption in the
  game's pixel font. Every caption describes something in the game.

The Android app's home-screen icon is the same art: Bubblewrap takes it from the
live `icons/icon-512.png` and `icons/icon-maskable-512.png` (`iconUrl` and
`maskableIconUrl` in `twa-manifest.json`) when it updates the project.

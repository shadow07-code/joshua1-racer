// Roadside scenery — trees / palms / rocks / lamps. Decorative only.
import { drawSpriteNN, drawShadowNN } from "./render.js";
import { distToY } from "./road.js";
import {
  SPR_TREE, SPR_PINE, SPR_PALM, SPR_BUSH, SPR_ROCK_SCEN, SPR_LAMP,
  SPR_BUILDING, SPR_BUILDING2,
} from "./sprites.js";
import { W, H } from "./config.js";

// `reach`: how far each one's shadow falls, in car-shadow lengths. The taller
// the thing, the longer its shadow under the low sun.
const SPRITES = {
  tree: { sprite: SPR_TREE,      w: 14, h: 16, halfX: 7, halfZ: 8,  reach: 2 },
  pine: { sprite: SPR_PINE,      w: 14, h: 16, halfX: 7, halfZ: 8,  reach: 2 },
  palm: { sprite: SPR_PALM,      w: 14, h: 22, halfX: 7, halfZ: 11, reach: 3 },
  bush: { sprite: SPR_BUSH,      w: 8,  h: 6,  halfX: 4, halfZ: 3,  reach: 1 },
  rock: { sprite: SPR_ROCK_SCEN, w: 9,  h: 5,  halfX: 4, halfZ: 2,  reach: 1 },
  lamp: { sprite: SPR_LAMP,      w: 8,  h: 15, halfX: 4, halfZ: 7,  reach: 3 },
  building:  { sprite: SPR_BUILDING,  w: 14, h: 30, halfX: 7, halfZ: 15, reach: 3 },
  building2: { sprite: SPR_BUILDING2, w: 11, h: 22, halfX: 5, halfZ: 11, reach: 2 },
};

export function makeScenerySystem() {
  return { list: [], nextSpawnZ: -10 };
}

function pickKind(set) {
  const total = set.reduce((s, e) => s + e.weight, 0);
  let r = Math.random() * total;
  for (const e of set) {
    r -= e.weight;
    if (r <= 0) return e.kind;
  }
  return set[0].kind;
}

export function updateScenery(sys, playerZ, map, dt, spawnPerMeter, speed01 = 0, biome = null) {
  // The roadside set follows the current biome (city buildings, coast palms,
  // tunnel lamps…). Only NEW spawns switch, so a biome change eases in over the
  // view distance instead of popping.
  const set = (biome && biome.scenery) ? biome.scenery : map.scenery;
  // Thin the roadside out as speed climbs: fewer objects whip past the camera at
  // pace, which cuts the peripheral "optic flow" that drives the high-speed dizzy
  // feeling. At top speed the spacing roughly doubles. Smooth — only new spawns
  // are affected, so the roadside eases from dense (slow start) to open (at pace)
  // instead of anything popping in or out.
  const sparse = 1 + Math.max(0, Math.min(1, speed01));
  while (sys.nextSpawnZ < playerZ + 110) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const minOff = map.roadHalfWidth + 8;
    const maxOff = minOff + 28;
    const x = side * (minOff + Math.random() * (maxOff - minOff));
    sys.list.push({ kind: pickKind(set), z: sys.nextSpawnZ, x });
    sys.nextSpawnZ += (1 / spawnPerMeter) * (0.5 + Math.random() * 1.2) * sparse;
  }
  // Keep roadside objects until they've fully scrolled off the bottom (was -12,
  // which popped them out of view just below the player).
  sys.list = sys.list.filter(s => s.z > playerZ - 50);
}

export function drawScenery(ctx, sys, map, playerZ) {
  const screenCx = W / 2 + map.biasX;
  // Two passes: every shadow first, then every object back-to-front, so the
  // shadows lie on the ground under everything (a far tree's shadow never
  // darkens a nearer tree). A shadow travels with its object.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = sys.list.length - 1; i >= 0; i--) {
      const s = sys.list[i];
      const dist = s.z - playerZ;
      if (dist > 110) continue;                 // not in view yet (too far ahead)
      const sy = distToY(dist);
      if (sy > H + 28) continue;                // fully scrolled off the bottom
      const def = SPRITES[s.kind];
      if (!def) continue;
      const x = (screenCx + s.x - def.halfX) | 0, y = (sy - def.halfZ) | 0;
      if (pass === 0) drawShadowNN(ctx, def.sprite, x, y, 1, def.reach);
      else drawSpriteNN(ctx, def.sprite, x, y);
    }
  }
}

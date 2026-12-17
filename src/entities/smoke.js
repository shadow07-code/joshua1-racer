// Exhaust trail for player + AI cars.
//
// Each car carries its own particle list (`car.smoke = [{x, z, age, fire}, ...]`).
// Normal: gray smoke puffs fading dark→light. During a NITROUS BOOST: a
// nitrous burn (blue→pale blue→white sparks) from the twin exhausts.
// A PERFECT START lights the rear tyres up off the line (`car.tyreSmoke` s of
// it, set by main.js): pale smoke from both, left where it was made as the car
// pulls away, in a list of its own (`car.tyre`).
import { project } from "../road.js";
import { rect } from "../render.js";

const PARTICLE_LIFE = 0.50;     // seconds
const FIRE_LIFE = 0.35;         // fire particles burn out faster
const EMIT_INTERVAL = 0.07;     // seconds between puffs
const FIRE_EMIT_INTERVAL = 0.03; // fire sprays faster for a denser trail
const MIN_EMIT_SPEED = 18;      // car must be moving for smoke to puff
export const TYRE_LIFE = 0.8;   // a tyre-smoke puff lingers and spreads
const TYRE_EMIT_INTERVAL = 0.05;

export function updateSmoke(car, dt) {
  car.smoke = car.smoke || [];
  car._smokeTimer = (car._smokeTimer || 0) - dt;
  const nitro = (car.boost || 0) > 0;
  const interval = nitro ? FIRE_EMIT_INTERVAL : EMIT_INTERVAL;
  if (car._smokeTimer <= 0 && (car.speed || 0) > MIN_EMIT_SPEED) {
    car._smokeTimer = interval;
    const jitter = (Math.random() - 0.5) * 0.6;
    car.smoke.push({ x: car.x - 2 + jitter, z: car.z - 7, age: 0, fire: nitro });
    car.smoke.push({ x: car.x + 2 + jitter, z: car.z - 7, age: 0, fire: nitro });
    const cap = nitro ? 28 : 14;
    while (car.smoke.length > cap) car.smoke.shift();
  }
  for (let i = car.smoke.length - 1; i >= 0; i--) {
    const p = car.smoke[i];
    p.age += dt;
    if (p.age >= (p.fire ? FIRE_LIFE : PARTICLE_LIFE)) car.smoke.splice(i, 1);
  }
  // Tyre smoke off a perfect start: from both rear wheels, whatever the speed.
  car.tyre = car.tyre || [];
  if (car.tyreSmoke > 0) {
    car.tyreSmoke = Math.max(0, car.tyreSmoke - dt);
    car._tyreTimer = (car._tyreTimer || 0) - dt;
    if (car._tyreTimer <= 0) {
      car._tyreTimer = TYRE_EMIT_INTERVAL;
      for (const side of [-1, 1]) car.tyre.push({ x: car.x + side * 4 + (Math.random() - 0.5), z: car.z - 5, age: 0 });
    }
  }
  for (let i = car.tyre.length - 1; i >= 0; i--) {
    car.tyre[i].age += dt;
    if (car.tyre[i].age >= TYRE_LIFE) car.tyre.splice(i, 1);
  }
}

export function drawSmoke(ctx, map, playerZ, playerX, car) {
  // Tyre smoke: a pale puff that swells and thins as it hangs in the air.
  for (const p of car.tyre || []) {
    const proj = project(map, playerZ, playerX, p);
    if (!proj) continue;
    const f = p.age / TYRE_LIFE, size = 3 + Math.round(f * 4);
    const shade = Math.round(196 + 40 * f);
    ctx.fillStyle = `rgba(${shade},${shade},${shade + 4},${(0.6 * (1 - f)).toFixed(3)})`;
    ctx.fillRect((proj.sx - size / 2) | 0, (proj.sy - size / 2) | 0, size, size);
  }
  if (!car.smoke || car.smoke.length === 0) return;
  for (const p of car.smoke) {
    const proj = project(map, playerZ, playerX, p);
    if (!proj) continue;
    if (p.fire) {
      const life = FIRE_LIFE;
      const ageFrac = p.age / life;
      const size = Math.max(1, 4 - Math.round(ageFrac * 3));
      // Nitrous burn: deep blue at the nozzle, paling as it spreads, ending in
      // white sparks (the old fire's saturated -> bright -> white order).
      const col = ageFrac < 0.25 ? 16  // blue
                : ageFrac < 0.55 ? 13  // pale blue
                : 1;                    // white sparks
      const sx = (proj.sx - size / 2) | 0;
      const sy = (proj.sy - size / 2) | 0;
      rect(ctx, sx, sy, size, size, col);
    } else {
      // A translucent puff that pales and thins as it cools. Solid grey squares
      // read as debris dropped on the road, not exhaust in the air.
      const ageFrac = p.age / PARTICLE_LIFE;
      const size = ageFrac < 0.35 ? 2 : 3;
      const shade = Math.round(70 + 130 * ageFrac);
      ctx.fillStyle = `rgba(${shade},${shade},${shade + 6},${(0.45 * (1 - ageFrac)).toFixed(3)})`;
      ctx.fillRect((proj.sx - size / 2) | 0, (proj.sy - size / 2) | 0, size, size);
    }
  }
}

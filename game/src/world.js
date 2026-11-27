// The valley, the route and the sortie state, with no drawing and no browser in it.
// Terrain is a seeded ridge line: control points every 300 m, cosine-smoothed, with two
// flat runway strips cut into it. Rings hang over the route. step() advances one fixed step
// and returns what happened as bit flags, so the caller can react without the world knowing
// about screens or sound.

import { DAMAGE, FUEL, LANDING, PLANE, RING, SORTIES } from './config.js';
import { range } from './random.js';
import { flyStep } from './physics.js';

export const EVENT_RING = 1;
export const EVENT_HIT = 2;
export const EVENT_LANDED = 4;
export const EVENT_OVER = 8;
export const EVENT_FUEL = 16;

export const STATUS_FLYING = 'flying';
export const STATUS_LANDED = 'landed';
export const STATUS_CLEAR = 'clear';
export const STATUS_CRASHED = 'crashed';
export const STATUS_FUEL = 'fuel';

const TERRAIN_STEP = 300;
const TERRAIN_POINTS = 16;
const ROUTE_END = 3600;

function smooth(a, b, t) {
  const s = (1 - Math.cos(t * Math.PI)) / 2;
  return a + (b - a) * s;
}

export function createWorld(random, sortieId) {
  const sortie = SORTIES.find((entry) => entry.id === sortieId) ?? SORTIES[0];

  // --- Terrain: seeded control points, low valley floor with gentle rises. The second
  // point stays low so the departure corridor out of Home Field never climbs steeply. ---
  const heights = [];
  for (let index = 0; index < TERRAIN_POINTS; index += 1) {
    heights.push(index === 0 ? 18 : index === 1 ? range(random, 8, 40) : range(random, 8, 95));
  }

  // --- Runway strips: flat ground with a name, cut into the terrain. ---
  const strips = [
    { name: 'HOME FIELD', x0: 60, x1: 260, y: 18 },
    { name: 'PINE CREEK', x0: 1560, x1: 1760, y: 34 },
    { name: 'FAR FIELD', x0: 3300, x1: 3520, y: 22 },
  ];

  function rawHeightAt(x) {
    const clamped = Math.max(0, Math.min(x, (TERRAIN_POINTS - 1) * TERRAIN_STEP));
    const index = Math.floor(clamped / TERRAIN_STEP);
    const next = Math.min(index + 1, TERRAIN_POINTS - 1);
    return smooth(heights[index], heights[next], (clamped - index * TERRAIN_STEP) / TERRAIN_STEP);
  }

  function terrainHeightAt(x) {
    for (const strip of strips) {
      if (x >= strip.x0 && x <= strip.x1) return strip.y;
      // Blend the ground down into the strip over the 250 m before it, and back up
      // after it, so approaches descend on a slope instead of a cliff.
      const approach = 250;
      const after = 120;
      if (x >= strip.x0 - approach && x < strip.x0) {
        const t = (x - (strip.x0 - approach)) / approach;
        return smooth(rawHeightAt(x), strip.y, t);
      }
      if (x > strip.x1 && x <= strip.x1 + after) {
        const t = (x - strip.x1) / after;
        return smooth(strip.y, rawHeightAt(x), t);
      }
    }
    return rawHeightAt(x);
  }

  function stripAt(x) {
    for (const strip of strips) {
      if (x >= strip.x0 - 10 && x <= strip.x1 + 10) return strip;
    }
    return null;
  }

  // --- Rings along the route, hung above the terrain at flyable altitudes. The altitude
  // follows a gentle ramp over the valley, never jumping far between neighbours, and the
  // first ring sits low enough to catch on the climb out of Home Field. ---
  const rings = [];
  for (let index = 0; index < sortie.rings; index += 1) {
    // The last ring sits 600 m short of Far Field, so there is room to descend and land.
    const x = 620 + index * ((2700 - 620) / Math.max(1, sortie.rings - 1));
    const alt = Math.min(135, Math.max(75, terrainHeightAt(x) + 40 + index * 5));
    const lat = range(random, -26, 26);
    rings.push({
      x,
      alt,
      lat,
      radius: RING.radius,
      index,
      home: { x, alt, lat },
      done: false,
      lost: false,
      pendingMiss: false,
    });
  }

  // --- Scenery: clouds, pines and ridge silhouettes, all seeded. ---
  const clouds = [];
  for (let index = 0; index < 14; index += 1) {
    clouds.push({ x: random() * 4200, y: range(random, 40, 260), size: range(random, 40, 110), speed: range(random, 1, 4) });
  }
  const trees = [];
  for (let index = 0; index < 260; index += 1) {
    const x = random() * (ROUTE_END + 400);
    trees.push({ x, size: range(random, 9, 20), shade: random() });
  }

  const plane = {
    x: 160, lat: 0, alt: 0, speed: 0, throttle: 0,
    pitch: 0, bank: 0, vspeed: 0, heading: 90, fuel: sortie.fuel,
    damage: 0, invulnerable: 0, onGround: true,
  };
  const state = {
    plane, sortie, rings, strips, clouds, trees,
    score: 0, ringsDone: 0, ringsLost: 0, streak: 0, stripsDone: 0, elapsed: 0,
    status: STATUS_FLYING, message: '', windGust: 0, gustTimer: 0,
    lastTouchVspeed: 0,
    landedStrips: [],
    terrainHeightAt, stripAt, routeEnd: ROUTE_END,
  };

  /** The touchdown style grade for a sink rate at contact (see LANDING.grades). */
  function landingGrade(touchVspeed) {
    const sink = Math.abs(touchVspeed);
    for (const grade of LANDING.grades) {
      if (sink <= grade.maxSink) return grade;
    }
    return LANDING.grades[LANDING.grades.length - 1];
  }

  function reset() {
    plane.x = 160;
    plane.lat = 0;
    plane.alt = strips[0].y;
    plane.speed = 0;
    plane.throttle = 0;
    plane.pitch = 0;
    plane.bank = 0;
    plane.vspeed = 0;
    plane.heading = 90;
    plane.fuel = sortie.fuel;
    plane.damage = 0;
    plane.invulnerable = 0;
    plane.onGround = true;
    for (const ring of rings) {
      ring.x = ring.home.x;
      ring.alt = ring.home.alt;
      ring.lat = ring.home.lat;
      ring.done = false;
      ring.lost = false;
      ring.pendingMiss = false;
    }
    state.score = 0;
    state.ringsDone = 0;
    state.ringsLost = 0;
    state.streak = 0;
    state.lastTouchVspeed = 0;
    state.stripsDone = 0;
    state.landedStrips = [];
    state.elapsed = 0;
    state.status = STATUS_FLYING;
    state.message = '';
    state.windGust = 0;
    state.gustTimer = 0;
  }

  /**
   * One fixed step. `controls` is { throttle, bank, pitch } in [-1, 1] (throttle 0..1).
   * With `harmless` set (the title screen's backdrop) the plane idles on the runway and
   * nothing scores, crashes or runs out of fuel.
   */
  function step(dt, controls, harmless) {
    if (state.status !== STATUS_FLYING) return 0;
    state.elapsed += dt;
    let events = flyStep(state, dt, controls, harmless);
    // --- Missed rings, flagged by physics: one crossed outside its circle reappears
    // further on, placed like a fresh ring from the seeded random; one with no room
    // left ahead is lost instead, and the clear rule below forgives it. A later event
    // in the same step (a strike, a landing) overwrites this message with its own. ---
    for (const ring of rings) {
      if (!ring.pendingMiss) continue;
      ring.pendingMiss = false;
      if (ring.x + RING.recycleAhead > RING.recycleLimit) {
        ring.lost = true;
        state.ringsLost += 1;
        state.message = 'Ring lost';
      } else {
        ring.x = Math.min(ring.x + RING.recycleAhead, RING.recycleLimit);
        ring.alt = Math.min(135, Math.max(75, terrainHeightAt(ring.x) + 40 + ring.index * 5));
        ring.lat = range(random, -26, 26);
        state.message = 'Ring missed — it reappears ahead';
      }
    }
    if (events & EVENT_RING) {
      // Combo: the streak grows per ring and pays a growing bonus until it is capped;
      // a terrain strike (below) resets it to zero.
      state.streak += 1;
      const streakBonus = Math.min(RING.streakCap, RING.streakStep * (state.streak - 1));
      state.score += RING.points + streakBonus;
      state.ringsDone += 1;
    }
    if (events & EVENT_HIT) {
      state.streak = 0;
      state.plane.damage += 1;
      if (state.plane.damage >= DAMAGE.hitsToCrash) {
        state.status = STATUS_CRASHED;
        state.message = 'Three strikes — the mail is scattered across the valley.';
        events |= EVENT_OVER;
      } else {
        state.message = `Terrain strike ${state.plane.damage} of ${DAMAGE.hitsToCrash} — pull up!`;
      }
    }
    if (events & EVENT_FUEL) {
      state.status = STATUS_FUEL;
      state.message = 'Out of fuel — the valley wins this round.';
      events |= EVENT_OVER;
    }
    if (events & EVENT_LANDED) {
      // Only landings away from home count, and each strip counts once.
      const landedStrip = stripAt(state.plane.x);
      const isHome = landedStrip !== null && landedStrip.name === 'HOME FIELD';
      const alreadyCounted = landedStrip !== null && state.landedStrips.includes(landedStrip.name);
      if (!isHome && landedStrip !== null && !alreadyCounted) {
        state.landedStrips.push(landedStrip.name);
        state.stripsDone += 1;
        const grade = landingGrade(state.lastTouchVspeed);
        const stylePart = grade.bonus > 0 ? `, +${grade.bonus} style` : '';
        const timeBonus = Math.max(0, Math.round((sortie.parTime - state.elapsed) * LANDING.timeBonusPerSecond));
        state.score += LANDING.bonus + grade.bonus + timeBonus;
        if (state.ringsDone >= sortie.rings - state.ringsLost && state.stripsDone >= sortie.strips) {
          state.status = STATUS_CLEAR;
          state.message = `Sortie clear! ${grade.label} touchdown at ${landedStrip.name}, +${LANDING.bonus} landing${stylePart}, +${timeBonus} time bonus.`;
          events |= EVENT_OVER;
        } else {
          const left = sortie.strips - state.stripsDone;
          state.message = `${grade.label} landing at ${landedStrip.name}${grade.bonus > 0 ? ` (+${grade.bonus} style)` : ''} — ${left} landing${left === 1 ? '' : 's'} to go.`;
        }
      } else if (isHome) {
        state.message = 'Back at Home Field — throttle up to take off again.';
      } else {
        state.message = `Landed at ${landedStrip ? landedStrip.name : 'a strip'} — already counted.`;
      }
      // A landing after the rings are done also clears the sortie, even on a strip
      // already counted: the sortie ends the moment the plane is parked with the work done.
      if (state.status === STATUS_FLYING && state.ringsDone >= sortie.rings - state.ringsLost
        && state.stripsDone >= sortie.strips && state.plane.onGround) {
        state.status = STATUS_CLEAR;
        state.message = `Sortie clear! ${landedStrip ? landedStrip.name : 'Runway'} landing — all mail delivered.`;
        events |= EVENT_OVER;
      }
    }
    return events;
  }

  reset();
  return { state, reset, step, terrainHeightAt, stripAt, sortie };
}

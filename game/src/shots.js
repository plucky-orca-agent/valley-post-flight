// The screenshot scenes behind ?shot=start|play|chase|end. Each one plays the real rules
// forward from a fresh world for a fixed number of steps, steered by a simple autopilot
// (bank toward the next ring's line, climb toward its height, ease the throttle off when
// close, descend gently onto a strip when the work is done), so the frame is what real play
// looks like and the same seed always gives the same frame.

import { STEP } from './config.js';
import { EVENT_OVER, STATUS_CLEAR, STATUS_FLYING } from './world.js';
import { SCREEN_CLEAR, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 24;
const CHASE_SECONDS = 15;
const END_LIMIT_SECONDS = 420;
const SAMPLE = STEP;

/** Controls that steer the plane toward `target` (an {x, alt, lat} point, or a strip). */
function autopilot(state, target, gentle) {
  const plane = state.plane;
  // On the ground after a landing: full throttle and rotate for takeoff.
  if (plane.onGround) return { throttle: 0.85, bank: 0, pitch: 0.8 };
  const dAlt = target.alt - plane.alt;
  const dLat = target.lat - plane.lat;
  const distance = Math.max(1, target.x - plane.x);
  let throttle = 0.72;
  let pitch = Math.max(-1, Math.min(1, dAlt / 15));
  let bank = Math.max(-1, Math.min(1, dLat / 26));
  if (target.landing) {
    // Final approach: hold speed, stay above the ground ahead until over the strip,
    // then slow down and flare so the sink rate is gentle at touchdown.
    throttle = distance < 350 ? 0.38 : distance < 700 ? 0.5 : 0.55;
    const ahead = state.terrainHeightAt(plane.x + 150);
    const approachAlt = distance > 400 ? Math.max(target.alt + 30, ahead + 30) : target.alt - 2;
    pitch = Math.max(-1, Math.min(1, (approachAlt - plane.alt) / 12));
    bank = Math.max(-0.2, Math.min(0.2, bank));
  } else if (distance < 120) {
    throttle = gentle ? 0.5 : 0.62;
  }
  return { throttle, bank, pitch };
}

/** The strips this sortie must land on, in order. */
function requiredStrips(state) {
  if (state.sortie.id === 2) return [state.strips[1], state.strips[2]];
  return [state.strips[2]];
}

/** The next thing to fly to: the nearest unfinished ring still ahead of the plane (a missed
 * ring is gone — the valley does not let you turn back), else the next required strip. */
function nextTarget(state) {
  for (const ring of state.rings) {
    if (!ring.done && ring.x > state.plane.x - 10) return { x: ring.x, alt: ring.alt, lat: ring.lat, landing: false };
  }
  for (const strip of requiredStrips(state)) {
    if (!state.landedStrips.includes(strip.name) && strip.x1 > state.plane.x + 20) {
      return { x: (strip.x0 + strip.x1) / 2, alt: strip.y, lat: 0, landing: true };
    }
  }
  // Nothing left ahead to land on: hold a safe altitude and fly on.
  const holdAlt = state.terrainHeightAt(state.plane.x + 300) + 60;
  return { x: state.plane.x + 500, alt: holdAlt, lat: 0, landing: false };
}

/** Fly the autopilot for up to `limitSeconds`; stop early when the sortie ends. */
function flyFor(world, limitSeconds) {
  const steps = Math.floor(limitSeconds / SAMPLE);
  for (let index = 0; index < steps; index += 1) {
    if (world.state.status !== STATUS_FLYING) break;
    const target = nextTarget(world.state);
    const events = world.step(SAMPLE, autopilot(world.state, target, false), false);
    if (events & EVENT_OVER) break;
  }
}

/**
 * Set `world` to the named scene (start, play, chase or end; any other name is start) and
 * return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'play') {
    flyFor(world, PLAY_SECONDS);
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'chase') {
    // Low pass over the river valley: same rules, but the pilot holds a low line.
    const steps = Math.floor(CHASE_SECONDS / SAMPLE);
    for (let index = 0; index < steps; index += 1) {
      if (world.state.status !== STATUS_FLYING) break;
      const ground = world.state.terrainHeightAt(world.state.plane.x);
      const target = { x: world.state.plane.x + 400, alt: ground + 28, lat: 0, landing: false };
      world.step(SAMPLE, autopilot(world.state, target, true), false);
    }
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'end') {
    flyFor(world, END_LIMIT_SECONDS);
    const clear = world.state.status === STATUS_CLEAR;
    return { screen: clear ? SCREEN_CLEAR : SCREEN_OVER, best: world.state.score };
  }
  for (let index = 0; index < START_SECONDS / STEP; index += 1) {
    world.step(STEP, { throttle: 0, bank: 0, pitch: 0 }, true);
  }
  return { screen: SCREEN_TITLE, best: 0 };
}

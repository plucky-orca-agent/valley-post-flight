// The flight model, pure arithmetic on the world state: throttle and speed, bank and turn,
// climb and sink, wind gusts, fuel burn, ring passes, terrain strikes and landings.
// No drawing and no browser here, so the screenshot scenes can run the same rules.

import { FUEL, LANDING, PLANE, RING } from './config.js';
import { EVENT_FUEL, EVENT_HIT, EVENT_LANDED, EVENT_RING } from './world.js';

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** Valley direction at distance x, degrees: the valley bends gently as it runs. */
export function valleyHeading(x) {
  return 90 + 12 * Math.sin(x / 900);
}

/** Wind gust for this step: a slow swell plus seeded-feeling chop from the clock. */
function gustAt(state, dt) {
  const wind = state.sortie.wind;
  if (wind === 0) return 0;
  state.gustTimer -= dt;
  if (state.gustTimer <= 0) {
    state.gustTimer = 1.5 + Math.sin(state.elapsed * 1.7) * 0.5 + 1.2;
    state.windGust = (Math.sin(state.elapsed * 2.3) * 0.7 + Math.sin(state.elapsed * 5.1) * 0.3) * wind;
  }
  return state.windGust;
}

/**
 * One fixed step of flight. `controls` is { throttle 0..1, bank -1..1, pitch -1..1 }.
 * Returns EVENT_* bit flags. `harmless` freezes fuel, damage and scoring (title backdrop).
 */
export function flyStep(state, dt, controls, harmless) {
  const plane = state.plane;
  let events = 0;
  if (plane.invulnerable > 0) plane.invulnerable = Math.max(0, plane.invulnerable - dt);

  // --- Throttle and speed: speed chases the throttle target; banked turns cost energy. ---
  plane.throttle = clamp(controls.throttle ?? plane.throttle, 0, 1);
  const drag = 1 + PLANE.bankDrag * Math.abs(plane.bank);
  const targetSpeed = plane.throttle * PLANE.maxSpeed / drag;
  plane.speed += (targetSpeed - plane.speed) * Math.min(1, PLANE.accel * dt);
  if (plane.speed < 0) plane.speed = 0;

  // --- Bank and turn: stick rolls the wing, the wing turns the nose and slides the plane
  // across the valley; heading follows the valley plus the bank. ---
  const bankTarget = (controls.bank ?? 0) * PLANE.maxBank;
  plane.bank += (bankTarget - plane.bank) * Math.min(1, 6 * dt);
  plane.lat = clamp(plane.lat + Math.sin(plane.bank) * PLANE.lateralSpeed * dt, -PLANE.lateralLimit, PLANE.lateralLimit);
  plane.heading = valleyHeading(plane.x) + plane.bank * 28;

  // --- Climb and sink: pitch trades speed for altitude; slow and the wing gives up. ---
  const pitchTarget = (controls.pitch ?? 0) * PLANE.maxPitch;
  plane.pitch += (pitchTarget - plane.pitch) * Math.min(1, 5 * dt);
  const speedFactor = clamp(plane.speed / PLANE.maxSpeed, 0, 1);
  let climb = Math.sin(plane.pitch) * PLANE.climbRate * (0.35 + 0.65 * speedFactor);
  if (plane.speed < PLANE.stallSpeed) climb -= PLANE.sinkRate * (1 - plane.speed / PLANE.stallSpeed);
  if (plane.throttle < 0.15 && !plane.onGround) climb -= PLANE.sinkRate * 0.4;
  const gust = gustAt(state, dt);
  plane.vspeed = climb + gust * 2.5;
  plane.alt += plane.vspeed * dt;

  // --- Forward motion, slowed when the nose is off the valley line. ---
  const headingError = Math.abs(plane.heading - valleyHeading(plane.x)) / 28;
  plane.x += plane.speed * Math.max(0.55, 1 - 0.25 * headingError) * dt;
  if (plane.x > state.routeEnd + 400) plane.x = state.routeEnd + 400;

  // --- Takeoff: fast enough on a strip and the wing lifts the plane off the ground. ---
  const ground = state.terrainHeightAt(plane.x);
  if (plane.onGround) {
    plane.alt = ground;
    if (plane.speed > PLANE.stallSpeed + 2 && plane.pitch > 0.02) {
      plane.onGround = false;
      plane.alt = ground + 1;
    }
  }

  // --- Fuel: throttle is what drinks it. ---
  if (!harmless) {
    plane.fuel -= (FUEL.base + FUEL.throttle * plane.throttle) * dt;
    if (plane.fuel <= 0) {
      plane.fuel = 0;
      if (!plane.onGround) return EVENT_FUEL;
    }
  }

  // --- Rings: crossing a ring's line inside its circle collects it (and remembers the
  // ring on the state, so world.step can pay the streak and place the collect effect).
  // Crossing outside the circle only flags the miss here; world.step recycles or retires
  // the ring, since repositioning it needs the seeded random and the terrain, which are
  // world's. A crossing within the near-miss band also flags the near miss, once per
  // placement: world.step pays the bonus before the ring recycles as usual. ---
  if (!harmless && !plane.onGround) {
    for (const ring of state.rings) {
      if (ring.done || ring.lost) continue;
      const crossed = plane.x - plane.speed * dt < ring.x && plane.x >= ring.x;
      if (!crossed) continue;
      const dAlt = plane.alt - ring.alt;
      const dLat = plane.lat - ring.lat;
      const distSq = dAlt * dAlt + dLat * dLat;
      if (distSq <= ring.radius * ring.radius) {
        ring.done = true;
        state.lastRing = ring;
        events |= EVENT_RING;
      } else {
        const nearMissReach = ring.radius * RING.nearMissFactor;
        if (!ring.nearMissed && distSq <= nearMissReach * nearMissReach) {
          ring.nearMissed = true;
          ring.pendingNearMiss = true;
        }
        ring.pendingMiss = true;
      }
    }
  }

  // --- Ground contact: a strip landing is judged, rough ground is a strike. ---
  if (!plane.onGround && plane.alt <= ground) {
    const strip = state.stripAt(plane.x);
    const gentle = Math.abs(plane.vspeed) <= LANDING.maxSink
      && plane.speed <= LANDING.maxTouchSpeed && Math.abs(plane.bank) <= LANDING.maxBank;
    if (strip !== null && gentle) {
      plane.onGround = true;
      plane.alt = ground;
      // Keep the sink rate at contact before it is zeroed: world.step grades the landing by it.
      state.lastTouchVspeed = plane.vspeed;
      plane.vspeed = 0;
      plane.speed = Math.min(plane.speed, 30);
      events |= EVENT_LANDED;
    } else if (plane.invulnerable === 0) {
      plane.alt = ground + 6;
      plane.vspeed = 5;
      plane.speed *= 0.78;
      plane.invulnerable = PLANE.invulnerable;
      events |= EVENT_HIT;
    } else {
      plane.alt = ground + 1;
    }
  }

  // --- Rolling on the ground bleeds a little speed; a stopped plane waits for throttle. ---
  if (plane.onGround) {
    plane.speed = Math.max(0, plane.speed - 4 * dt);
    plane.alt = ground;
  }

  return events;
}

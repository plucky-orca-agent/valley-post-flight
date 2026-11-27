// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred. Flat-shaded alpine valley: dawn sky,
// sun, drifting clouds, layered ridges, a pine-covered valley floor with a river, runway
// strips, glowing target rings and a red-and-cream bush plane in chase view, with a lit
// instrument HUD (altitude, speed, heading, fuel, score, timer, rings, damage).

import { FIELD, FONT, PALETTE, PLANE_SCREEN_X, SCALE, SORTIES } from './config.js';
import { STATUS_CLEAR, STATUS_CRASHED, STATUS_FUEL, STATUS_LANDED } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_CLEAR = 'clear';

const PANEL = { width: 680, line: 32 };

function pad2(value) {
  return String(value).padStart(2, '0');
}

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

/** The next ring still to fly: the first one neither collected nor lost. */
function nextRing(state) {
  for (const ring of state.rings) {
    if (!ring.done && !ring.lost) return ring;
  }
  return null;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, bold) {
    if (!fonts.has(size + (bold ? 'b' : ''))) fonts.set(size + (bold ? 'b' : ''), `${bold ? '700 ' : ''}${size}px ${FONT}`);
    context.font = fonts.get(size + (bold ? 'b' : ''));
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.fillText(value, x, y);
  }

  function groundScreenY(alt) {
    return FIELD.groundY - alt * SCALE.alt;
  }

  function drawSky(state) {
    const gradient = context.createLinearGradient(0, 0, 0, FIELD.groundY);
    gradient.addColorStop(0, PALETTE.skyTop);
    gradient.addColorStop(0.55, PALETTE.skyMid);
    gradient.addColorStop(1, PALETTE.skyLow);
    context.fillStyle = gradient;
    context.fillRect(0, 0, FIELD.width, FIELD.groundY + 4);
    // Low dawn sun, top right.
    context.fillStyle = PALETTE.sunGlow;
    context.beginPath();
    context.arc(1080, 120, 86, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.sun;
    context.beginPath();
    context.arc(1080, 120, 46, 0, Math.PI * 2);
    context.fill();
  }

  function drawClouds(state) {
    const cameraX = state.plane.x - PLANE_SCREEN_X / SCALE.x;
    context.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (const cloud of state.clouds) {
      let x = (cloud.x - cameraX * 0.35) % 1500;
      if (x < -160) x += 1500;
      const y = cloud.y;
      const s = cloud.size;
      context.beginPath();
      context.ellipse(x, y, s, s * 0.32, 0, 0, Math.PI * 2);
      context.ellipse(x + s * 0.55, y + 6, s * 0.6, s * 0.26, 0, 0, Math.PI * 2);
      context.ellipse(x - s * 0.55, y + 8, s * 0.55, s * 0.24, 0, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawRidges(state) {
    const cameraX = state.plane.x - PLANE_SCREEN_X / SCALE.x;
    const layers = [
      { color: PALETTE.ridgeFar, factor: 0.12, base: 430, amp: 90, period: 520 },
      { color: PALETTE.ridgeNear, factor: 0.28, base: 500, amp: 110, period: 340 },
    ];
    for (const layer of layers) {
      context.fillStyle = layer.color;
      context.beginPath();
      context.moveTo(0, FIELD.groundY);
      for (let sx = 0; sx <= FIELD.width; sx += 16) {
        const wx = cameraX * layer.factor + sx;
        const y = layer.base
          + Math.sin(wx / layer.period) * layer.amp
          + Math.sin(wx / 173 + 2) * layer.amp * 0.4;
        context.lineTo(sx, y);
      }
      context.lineTo(FIELD.width, FIELD.groundY);
      context.closePath();
      context.fill();
      // Snow caps on the far ridge's high points.
      if (layer === layers[0]) {
        context.fillStyle = PALETTE.snow;
        for (let sx = 0; sx <= FIELD.width; sx += 16) {
          const wx = cameraX * layer.factor + sx;
          const y = layer.base + Math.sin(wx / layer.period) * layer.amp + Math.sin(wx / 173 + 2) * layer.amp * 0.4;
          if (y < layer.base - layer.amp * 0.55) {
            context.beginPath();
            context.ellipse(sx, y + 6, 26, 12, 0, 0, Math.PI * 2);
            context.fill();
          }
        }
      }
    }
  }

  function drawTerrain(state) {
    const cameraX = state.plane.x - PLANE_SCREEN_X / SCALE.x;
    context.beginPath();
    context.moveTo(0, FIELD.height);
    for (let sx = 0; sx <= FIELD.width; sx += 8) {
      const wx = cameraX + sx / SCALE.x;
      const h = state.terrainHeightAt(wx);
      context.lineTo(sx, groundScreenY(h));
    }
    context.lineTo(FIELD.width, FIELD.height);
    context.closePath();
    const gradient = context.createLinearGradient(0, FIELD.groundY - 220, 0, FIELD.height);
    gradient.addColorStop(0, PALETTE.terrain);
    gradient.addColorStop(1, '#2c5230');
    context.fillStyle = gradient;
    context.fill();
    // River: a bright band where the valley floor runs low.
    context.strokeStyle = PALETTE.river;
    context.lineWidth = 7;
    context.beginPath();
    let drawing = false;
    for (let sx = 0; sx <= FIELD.width; sx += 8) {
      const wx = cameraX + sx / SCALE.x;
      const h = state.terrainHeightAt(wx);
      if (h < 27) {
        const y = groundScreenY(h) + 4;
        if (!drawing) {
          context.moveTo(sx, y);
          drawing = true;
        } else context.lineTo(sx, y);
      } else if (drawing) {
        context.stroke();
        context.beginPath();
        drawing = false;
      }
    }
    if (drawing) context.stroke();
    context.strokeStyle = PALETTE.riverLight;
    context.lineWidth = 2;
    context.beginPath();
    drawing = false;
    for (let sx = 0; sx <= FIELD.width; sx += 8) {
      const wx = cameraX + sx / SCALE.x;
      const h = state.terrainHeightAt(wx);
      if (h < 27) {
        const y = groundScreenY(h) + 2 + Math.sin(wx / 40) * 1.5;
        if (!drawing) {
          context.moveTo(sx, y);
          drawing = true;
        } else context.lineTo(sx, y);
      } else if (drawing) {
        context.stroke();
        context.beginPath();
        drawing = false;
      }
    }
    if (drawing) context.stroke();
  }

  function drawTrees(state) {
    const cameraX = state.plane.x - PLANE_SCREEN_X / SCALE.x;
    for (const tree of state.trees) {
      const sx = PLANE_SCREEN_X + (tree.x - state.plane.x) * SCALE.x;
      if (sx < -30 || sx > FIELD.width + 30) continue;
      const h = state.terrainHeightAt(tree.x);
      if (h < 24) continue;
      const y = groundScreenY(h);
      const s = tree.size;
      context.fillStyle = tree.shade > 0.5 ? PALETTE.pine : PALETTE.pineDark;
      context.beginPath();
      context.moveTo(sx, y - s * 1.9);
      context.lineTo(sx - s * 0.55, y);
      context.lineTo(sx + s * 0.55, y);
      context.closePath();
      context.fill();
      context.fillStyle = '#5a3a22';
      context.fillRect(sx - 1.5, y - 2, 3, 4);
    }
  }

  function drawStrips(state) {
    const cameraX = state.plane.x - PLANE_SCREEN_X / SCALE.x;
    for (const strip of state.strips) {
      const x0 = PLANE_SCREEN_X + (strip.x0 - state.plane.x) * SCALE.x;
      const x1 = PLANE_SCREEN_X + (strip.x1 - state.plane.x) * SCALE.x;
      if (x1 < -50 || x0 > FIELD.width + 50) continue;
      const y = groundScreenY(strip.y);
      context.fillStyle = PALETTE.strip;
      context.fillRect(x0, y - 3, x1 - x0, 8);
      context.fillStyle = PALETTE.stripLine;
      for (let x = x0 + 8; x < x1 - 8; x += 26) context.fillRect(x, y, 14, 2);
      // Windsock at the strip's near end.
      context.strokeStyle = '#d8d8d8';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(x0 + 6, y - 3);
      context.lineTo(x0 + 6, y - 34);
      context.stroke();
      context.fillStyle = '#ff7a2d';
      context.beginPath();
      context.moveTo(x0 + 6, y - 34);
      context.lineTo(x0 + 26, y - 30);
      context.lineTo(x0 + 6, y - 26);
      context.closePath();
      context.fill();
      text(strip.name, (x0 + x1) / 2, y - 14, 15, PALETTE.text, 'center', true);
    }
  }

  function drawRings(state) {
    const plane = state.plane;
    for (const ring of state.rings) {
      const dx = ring.x - plane.x;
      if (dx < -60 || dx > 950) continue;
      const proximity = Math.max(0.15, 1 - Math.max(0, dx) / 950);
      const sx = PLANE_SCREEN_X + dx * SCALE.x + (ring.lat - plane.lat) * 2.0;
      const sy = groundScreenY(ring.alt);
      const radius = ring.radius * SCALE.alt * (0.55 + 0.45 * proximity);
      const ringColor = ring.lost ? PALETTE.ringLost : ring.done ? PALETTE.ringDone : PALETTE.ring;
      context.strokeStyle = ringColor;
      context.lineWidth = ring.done || ring.lost ? 5 : 7;
      context.beginPath();
      context.arc(sx, sy, radius, 0, Math.PI * 2);
      context.stroke();
      if (!ring.done && !ring.lost) {
        context.strokeStyle = PALETTE.ringGlow;
        context.lineWidth = 14;
        context.beginPath();
        context.arc(sx, sy, radius, 0, Math.PI * 2);
        context.stroke();
        context.fillStyle = 'rgba(255, 207, 61, 0.25)';
        context.beginPath();
        context.arc(sx, sy, radius * 0.55, 0, Math.PI * 2);
        context.fill();
      }
      if (dx > 0 && dx < 950) {
        text(ring.lost ? 'LOST' : 'RING', sx, sy - radius - 10, 13, ringColor, 'center', true);
      }
    }
  }

  function drawPlane(state, time) {
    const plane = state.plane;
    const sx = PLANE_SCREEN_X + plane.lat * 1.2;
    const sy = groundScreenY(plane.alt);
    // Soft shadow on the ground below.
    const groundY = groundScreenY(state.terrainHeightAt(plane.x));
    const heightAbove = Math.max(0, groundY - sy);
    if (heightAbove < 260) {
      context.fillStyle = `rgba(10, 20, 30, ${0.28 * (1 - heightAbove / 260)})`;
      context.beginPath();
      context.ellipse(sx, groundY + 4, 46 * (1 - heightAbove / 520), 7, 0, 0, Math.PI * 2);
      context.fill();
    }
    // Blink while invulnerable after a strike.
    if (plane.invulnerable > 0 && Math.floor(plane.invulnerable * 10) % 2 === 0) return;
    context.save();
    context.translate(sx, sy);
    context.rotate(-plane.pitch * 0.9 - plane.bank * 0.12);
    const scale = 1 + plane.lat * 0.0015;
    context.scale(scale, scale);
    // Tail.
    context.fillStyle = PALETTE.planeRed;
    context.beginPath();
    context.moveTo(-34, -2);
    context.lineTo(-52, -26);
    context.lineTo(-44, -28);
    context.lineTo(-26, -8);
    context.closePath();
    context.fill();
    // Fuselage: cream belly, red spine.
    context.fillStyle = PALETTE.planeCream;
    context.beginPath();
    context.ellipse(0, 0, 46, 13, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.planeRed;
    context.beginPath();
    context.ellipse(0, -4, 46, 8, 0, Math.PI, 0);
    context.fill();
    // High wing.
    context.fillStyle = PALETTE.planeRed;
    context.beginPath();
    context.moveTo(-6, -10);
    context.lineTo(16, -12);
    context.lineTo(20, -6);
    context.lineTo(-10, -4);
    context.closePath();
    context.fill();
    // Windows.
    context.fillStyle = '#bfe3f5';
    context.beginPath();
    context.ellipse(20, -6, 7, 5, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.planeDark;
    context.font = `700 9px ${FONT}`;
    context.textAlign = 'center';
    context.fillText('VALLEY POST', -4, 5);
    // Propeller: spinning disc at the nose.
    const propAngle = time * (6 + plane.throttle * 30);
    context.strokeStyle = 'rgba(44, 44, 52, 0.75)';
    context.lineWidth = 3;
    context.beginPath();
    context.ellipse(48, 0, 4, 26, 0, 0, Math.PI * 2);
    context.stroke();
    context.beginPath();
    context.moveTo(48, -24);
    context.lineTo(48, 24);
    context.stroke();
    context.save();
    context.translate(48, 0);
    context.rotate(propAngle % Math.PI);
    context.beginPath();
    context.moveTo(-4, -24);
    context.lineTo(4, 24);
    context.stroke();
    context.restore();
    context.fillStyle = PALETTE.planeDark;
    context.beginPath();
    context.arc(48, 0, 4, 0, Math.PI * 2);
    context.fill();
    // Fixed gear.
    context.strokeStyle = PALETTE.planeDark;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(-14, 10);
    context.lineTo(-14, 18);
    context.moveTo(14, 10);
    context.lineTo(14, 18);
    context.stroke();
    context.fillStyle = '#1c1c22';
    context.beginPath();
    context.arc(-14, 19, 4, 0, Math.PI * 2);
    context.arc(14, 19, 4, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawSpeedLines(state) {
    const plane = state.plane;
    if (plane.speed < 34 || plane.onGround) return;
    context.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    context.lineWidth = 2;
    const count = Math.floor((plane.speed - 30) / 6);
    for (let index = 0; index < count; index += 1) {
      const seed = index * 137.5 + plane.x * 0.7;
      const y = 60 + ((seed * 7.3) % 560);
      const x = 100 + ((seed * 13.7) % 1080);
      const length = 30 + plane.speed;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + length, y);
      context.stroke();
    }
  }

  /** The next-ring guidance line in the side panel: the distance ahead, a climb/descend
   * cue from the height difference (a flat dash when level, inside the deadband), and a
   * lateral bar whose dot sits where the ring lies across the valley relative to the plane. */
  function drawNextRing(state, ring) {
    const plane = state.plane;
    const y = 148;
    const distance = Math.max(0, Math.round(ring.x - plane.x));
    text(`NEXT ${distance} m`, 24, y, 17, PALETTE.text, 'left', true);
    const cueX = 140;
    const cueY = y - 5;
    context.fillStyle = PALETTE.ring;
    context.beginPath();
    if (ring.alt - plane.alt > 3) {
      context.moveTo(cueX, cueY - 6);
      context.lineTo(cueX - 6, cueY + 5);
      context.lineTo(cueX + 6, cueY + 5);
    } else if (ring.alt - plane.alt < -3) {
      context.moveTo(cueX, cueY + 6);
      context.lineTo(cueX - 6, cueY - 5);
      context.lineTo(cueX + 6, cueY - 5);
    } else {
      context.rect(cueX - 6, cueY - 2, 12, 4);
    }
    context.closePath();
    context.fill();
    const barX0 = 164;
    const barX1 = 256;
    const barMid = (barX0 + barX1) / 2;
    context.strokeStyle = PALETTE.muted;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(barX0, cueY);
    context.lineTo(barX1, cueY);
    context.moveTo(barMid, cueY - 4);
    context.lineTo(barMid, cueY + 4);
    context.stroke();
    const offset = Math.max(-1, Math.min(1, (ring.lat - plane.lat) / 42));
    context.fillStyle = PALETTE.ring;
    context.beginPath();
    context.arc(barMid + offset * (barX1 - barMid), cueY, 4.5, 0, Math.PI * 2);
    context.fill();
  }

  /** Gust readout for the windy sorties: an arrow for the gust's push (up lifts, down
   * presses, a dash when calm) and strength bars filled against the sortie's wind. */
  function drawGust(state) {
    const gust = state.windGust;
    text('GUST', 574, 26, 13, PALETTE.muted, 'left', true);
    const arrowX = 580;
    const arrowY = 40;
    context.fillStyle = PALETTE.warn;
    context.beginPath();
    if (gust > 0.05) {
      context.moveTo(arrowX, arrowY - 7);
      context.lineTo(arrowX - 6, arrowY + 6);
      context.lineTo(arrowX + 6, arrowY + 6);
    } else if (gust < -0.05) {
      context.moveTo(arrowX, arrowY + 7);
      context.lineTo(arrowX - 6, arrowY - 6);
      context.lineTo(arrowX + 6, arrowY - 6);
    } else {
      context.rect(arrowX - 6, arrowY - 2, 12, 4);
    }
    context.closePath();
    context.fill();
    const fraction = Math.min(1, Math.abs(gust) / Math.max(0.05, state.sortie.wind));
    const filled = Math.round(fraction * 4);
    for (let bar = 0; bar < 4; bar += 1) {
      context.fillStyle = bar < filled ? PALETTE.warn : '#22344a';
      const height = 5 + bar * 3;
      context.fillRect(594 + bar * 10, 46 - height, 7, height);
    }
  }

  /** Route progress along the bottom: a thin track for the whole 0..routeEnd run, a
   * block per strip with its initial, a tick per ring (gold pending, green done, grey
   * lost) and a white marker for the plane. */
  function drawRouteBar(state) {
    const x0 = 24;
    const x1 = FIELD.width - 24;
    const y = 711;
    const toX = (wx) => x0 + (Math.max(0, Math.min(state.routeEnd, wx)) / state.routeEnd) * (x1 - x0);
    context.fillStyle = '#22344a';
    context.fillRect(x0, y - 2, x1 - x0, 4);
    for (const strip of state.strips) {
      const sx0 = toX(strip.x0);
      const sx1 = toX(strip.x1);
      context.fillStyle = PALETTE.strip;
      context.fillRect(sx0, y - 4, Math.max(3, sx1 - sx0), 8);
      context.fillStyle = PALETTE.stripLine;
      context.fillRect(sx0, y - 1, Math.max(3, sx1 - sx0), 2);
      text(strip.name[0], (sx0 + sx1) / 2, y - 8, 10, PALETTE.muted, 'center', true);
    }
    for (const ring of state.rings) {
      context.fillStyle = ring.lost ? PALETTE.ringLost : ring.done ? PALETTE.ringDone : PALETTE.ring;
      context.fillRect(toX(ring.x) - 1, y - 5, 2, 10);
    }
    const px = toX(state.plane.x);
    context.fillStyle = PALETTE.text;
    context.beginPath();
    context.moveTo(px - 5, y - 11);
    context.lineTo(px + 5, y - 11);
    context.lineTo(px, y - 4);
    context.closePath();
    context.fill();
    context.beginPath();
    context.arc(px, y, 2.5, 0, Math.PI * 2);
    context.fill();
  }

  function drawHud(state) {
    const plane = state.plane;
    const sortie = state.sortie;
    context.fillStyle = PALETTE.panel;
    context.fillRect(0, 0, FIELD.width, 64);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(0, 64, FIELD.width, 2);
    text(`ALT ${Math.round(plane.alt)} m`, 24, 40, 26, PALETTE.text, 'left', true);
    text(`SPD ${Math.round(plane.speed * 3.6)} km/h`, 210, 40, 26, PALETTE.text, 'left', true);
    text(`HDG ${String(Math.round(((plane.heading % 360) + 360) % 360)).padStart(3, '0')}°`, 430, 40, 26, PALETTE.text, 'left', true);
    // Compass strip, clear of the HDG readout.
    const compassX = 740;
    context.fillStyle = PALETTE.muted;
    for (let offset = -3; offset <= 3; offset += 1) {
      const heading = Math.round(plane.heading / 10) * 10 + offset * 10;
      const label = String(((heading % 360) + 360) % 360).padStart(3, '0');
      text(label, compassX + offset * 30, 40, 14, offset === 0 ? PALETTE.ring : PALETTE.muted, 'center', offset === 0);
    }
    context.fillStyle = PALETTE.ring;
    context.beginPath();
    context.moveTo(compassX, 14);
    context.lineTo(compassX - 6, 6);
    context.lineTo(compassX + 6, 6);
    context.closePath();
    context.fill();
    // Gust readout on any sortie with wind, between the heading and the compass.
    if (sortie.wind > 0) drawGust(state);
    // Fuel gauge.
    const fuelX = 900;
    text('FUEL', fuelX, 26, 15, PALETTE.muted, 'left', true);
    context.fillStyle = '#22344a';
    context.fillRect(fuelX, 32, 120, 14);
    const fuelFraction = Math.max(0, plane.fuel / sortie.fuel);
    context.fillStyle = fuelFraction > 0.3 ? PALETTE.good : PALETTE.danger;
    context.fillRect(fuelX, 32, 120 * fuelFraction, 14);
    text(`${Math.ceil(plane.fuel)}`, fuelX + 128, 46, 16, PALETTE.text, 'left', true);
    // Score, time, rings, damage.
    text(`SCORE ${state.score}`, 1060, 26, 18, PALETTE.text, 'left', true);
    text(`TIME ${formatTime(state.elapsed)}`, 1060, 48, 18, PALETTE.text, 'left', true);
    // Dark backing so the side readouts stay readable over bright cloud and sun. The
    // panel grows a third line when a next ring exists, for the guidance readout.
    const next = nextRing(state);
    context.fillStyle = 'rgba(12, 24, 42, 0.55)';
    context.fillRect(8, 74, 262, next ? 86 : 58);
    if (sortie.rings > 0) {
      text(`RINGS ${state.ringsDone}/${sortie.rings}`, 24, 96, 20, PALETTE.ring, 'left', true);
      if (state.streak >= 2) text(`STREAK ×${state.streak}`, 152, 96, 17, PALETTE.warn, 'left', true);
    }
    text(`LANDINGS ${state.stripsDone}/${sortie.strips}`, 24, 122, 20, PALETTE.text, 'left', true);
    if (next) drawNextRing(state, next);
    context.fillStyle = 'rgba(12, 24, 42, 0.55)';
    context.fillRect(1110, 78, 162, 34);
    for (let hit = 0; hit < 3; hit += 1) {
      context.fillStyle = hit < 3 - plane.damage ? PALETTE.good : PALETTE.danger;
      context.beginPath();
      context.arc(1230 - hit * 26, 96, 9, 0, Math.PI * 2);
      context.fill();
    }
    text('HULL', 1150, 100, 14, PALETTE.muted, 'right', true);
    // Throttle bar, bottom right.
    const throttleX = 1060;
    text('THR', throttleX, 692, 15, PALETTE.muted, 'left', true);
    context.fillStyle = '#22344a';
    context.fillRect(throttleX + 44, 678, 140, 14);
    context.fillStyle = PALETTE.warn;
    context.fillRect(throttleX + 44, 678, 140 * plane.throttle, 14);
    // Wind warning on the storm sortie.
    if (state.sortie.wind > 0.5 && Math.abs(state.windGust) > 0.35) {
      text(`GUST ${state.windGust > 0 ? '→' : '←'} WIND`, FIELD.width / 2, 100, 22, PALETTE.warn, 'center', true);
    }
    // Objective and message lines, bottom left.
    text(state.sortie.goal, 24, 692, 17, PALETTE.muted, 'left');
    if (state.message) text(state.message, 24, 664, 19, PALETTE.ring, 'left', true);
    // Route progress, a thin track under everything else at the very bottom.
    drawRouteBar(state);
  }

  function drawPanel(title, lines, prompt, accent) {
    const height = 150 + lines.length * PANEL.line + 70;
    const width = PANEL.width;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = accent ?? PALETTE.panelEdge;
    context.lineWidth = 3;
    context.strokeRect(x, y, width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 72, 46, PALETTE.text, 'center', true);
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 128 + index * PANEL.line, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 30, 23, PALETTE.ring, 'center', true);
  }

  function drawTitle(state, best) {
    const lines = [
      'A bush plane, a mountain valley, and the morning mail.',
      'Fly the rings, land the strips, mind the fuel.',
      '',
      '1  Ring Run — 8 rings, then land at Far Field',
      '2  Valley Delivery — land at Pine Creek, then Far Field',
      '3  Storm Pass — 6 rings in gusting wind, tight fuel',
      '',
      'W/S throttle · A/D bank · Up/Down climb · P pause',
      'Mouse steers too — hold and point where to fly',
      `Best score ${best}`,
    ];
    drawPanel('VALLEY POST', lines, 'Press 1, 2 or 3 to fly a sortie — or Space for Ring Run');
  }

  /** Paint one frame: the valley, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best, time) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawSky(state);
    drawClouds(state);
    drawRidges(state);
    drawTerrain(state);
    drawTrees(state);
    drawStrips(state);
    drawRings(state);
    drawPlane(state, time ?? 0);
    drawSpeedLines(state);
    if (screen === SCREEN_TITLE) {
      drawTitle(state, best);
      return;
    }
    drawHud(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The valley will wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const title = state.status === STATUS_FUEL ? 'Out of Fuel' : 'Crashed';
      drawPanel(title, [state.message, `Score ${state.score}`, `Best ${best}`], 'Press Space or click to fly again', PALETTE.danger);
    } else if (screen === SCREEN_CLEAR) {
      drawPanel('Sortie Clear', [state.message, `Score ${state.score}`, `Best ${best}`, 'The valley mail is delivered.'], 'Press Space or click to fly again', PALETTE.good);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}

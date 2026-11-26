// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), the engine hum follows the throttle,
// and the renderer paints what is there. The game moves between five screens: title, play,
// paused, game over and sortie clear.
//
// ?seed=N fixes the valley. ?shot=start|play|chase|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.

import { BEST_KEY, SORTIES, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_HIT, EVENT_LANDED, EVENT_OVER, EVENT_RING, STATUS_CLEAR, STATUS_CRASHED, STATUS_FUEL } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_SORTIE_1, ACTION_SORTIE_2, ACTION_SORTIE_3, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_CLEAR, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const world = createWorld(createRandom(seed), 1);
  const scene = stageShot(name, world);
  const renderer = createRenderer(canvas);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, 12);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  const audio = createAudio();
  const renderer = createRenderer(canvas);
  let world = createWorld(createRandom(seed), 1);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the screen changes and each event.
  function announce(message) {
    status.textContent = message;
  }

  function startSortie(sortieId) {
    world = createWorld(createRandom(seed), sortieId);
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce(`Flying ${SORTIES[sortieId - 1].name}. ${SORTIES[sortieId - 1].goal}`);
  }

  function endSortie() {
    const statusValue = world.state.status;
    screen = statusValue === STATUS_CLEAR ? SCREEN_CLEAR : SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    if (statusValue === STATUS_CLEAR) audio.fanfare();
    announce(`${screen === SCREEN_CLEAR ? 'Sortie clear' : 'Game over'}. Score ${world.state.score}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_SORTIE_1 && screen === SCREEN_TITLE) startSortie(1);
    else if (actions & ACTION_SORTIE_2 && screen === SCREEN_TITLE) startSortie(2);
    else if (actions & ACTION_SORTIE_3 && screen === SCREEN_TITLE) startSortie(3);
    else if (actions & ACTION_CONFIRM && screen === SCREEN_TITLE) startSortie(1);
    else if (actions & ACTION_CONFIRM && (screen === SCREEN_OVER || screen === SCREEN_CLEAR)) startSortie(world.state.sortie.id);
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { throttle: 0, bank: 0, pitch: 0 }, true);
      return;
    }
    const controls = input.controls(world.state.plane.throttle);
    const events = world.step(STEP, controls, false);
    audio.update(world.state.plane.throttle, world.state.plane.speed, screen === SCREEN_PLAY);
    if (events & EVENT_RING) {
      audio.ring();
      announce(`Ring ${world.state.ringsDone} of ${world.state.sortie.rings}. Score ${world.state.score}.`);
    } else if (events & EVENT_HIT) {
      audio.thud();
      announce(world.state.message);
    } else if (events & EVENT_LANDED) {
      audio.thud();
      announce(world.state.message);
    }
    if (events & EVENT_OVER) endSortie();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, now / 1000);
  }

  // Leaving the tab pauses a running game rather than letting the fuel burn unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Valley Post. Press 1, 2 or 3 to fly a sortie.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();

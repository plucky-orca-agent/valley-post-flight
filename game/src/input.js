// Keyboard and mouse input. Held keys give smoothed flight controls; one-shot presses
// (start, restart, pause, sortie choice) are queued as bit flags and taken once by the loop,
// so a press between two frames is never lost and never counted twice.
// Keys: W/S throttle, A/D bank, Up/Down climb and descend, Space start, P pause, 1/2/3/4 sortie.
// The mouse steers too: hold the pointer to one side and the plane banks that way.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_SORTIE_1 = 4;
export const ACTION_SORTIE_2 = 8;
export const ACTION_SORTIE_3 = 16;
export const ACTION_SORTIE_4 = 32;

const THROTTLE_UP = new Set(['KeyW']);
const THROTTLE_DOWN = new Set(['KeyS']);
const BANK_LEFT = new Set(['KeyA', 'ArrowLeft']);
const BANK_RIGHT = new Set(['KeyD', 'ArrowRight']);
const CLIMB = new Set(['ArrowUp']);
const DESCEND = new Set(['ArrowDown']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const SORTIE = new Map([['Digit1', ACTION_SORTIE_1], ['Digit2', ACTION_SORTIE_2], ['Digit3', ACTION_SORTIE_3], ['Digit4', ACTION_SORTIE_4]]);

export function createInput(target) {
  const keys = new Set();
  let actions = 0;
  let mouseX = null;
  let mouseY = null;
  let mouseDown = false;

  window.addEventListener('keydown', (event) => {
    if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (SORTIE.has(event.code)) {
      if (!event.repeat) actions |= SORTIE.get(event.code);
    } else if ([...THROTTLE_UP, ...THROTTLE_DOWN, ...BANK_LEFT, ...BANK_RIGHT, ...CLIMB, ...DESCEND].includes(event.code)) {
      keys.add(event.code);
    } else {
      return;
    }
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    keys.clear();
    mouseDown = false;
  });

  target.addEventListener('pointermove', (event) => {
    const rect = target.getBoundingClientRect();
    mouseX = (event.clientX - rect.left) / rect.width;
    mouseY = (event.clientY - rect.top) / rect.height;
  });
  target.addEventListener('pointerdown', (event) => {
    mouseDown = true;
    const rect = target.getBoundingClientRect();
    mouseX = (event.clientX - rect.left) / rect.width;
    mouseY = (event.clientY - rect.top) / rect.height;
    actions |= ACTION_CONFIRM;
  });
  target.addEventListener('pointerup', () => {
    mouseDown = false;
  });

  function held(set) {
    for (const code of set) if (keys.has(code)) return true;
    return false;
  }

  return {
    /**
     * Smoothed flight controls for this frame. `current` is the plane's throttle, so the
     * throttle key moves it up or down instead of snapping. Mouse steering blends in while
     * the button is held: bank toward the pointer's side, climb toward its height.
     */
    controls(current) {
      let throttle = current;
      if (held(THROTTLE_UP)) throttle += 0.9 / 60;
      if (held(THROTTLE_DOWN)) throttle -= 0.9 / 60;
      let bank = (held(BANK_RIGHT) ? 1 : 0) - (held(BANK_LEFT) ? 1 : 0);
      let pitch = (held(CLIMB) ? 1 : 0) - (held(DESCEND) ? 1 : 0);
      if (mouseDown && mouseX !== null) {
        bank += Math.max(-1, Math.min(1, (mouseX - 0.5) * 2.4));
        pitch += Math.max(-1, Math.min(1, (0.5 - (mouseY ?? 0.5)) * 2.0));
      }
      return {
        throttle: Math.max(0, Math.min(1, throttle)),
        bank: Math.max(-1, Math.min(1, bank)),
        pitch: Math.max(-1, Math.min(1, pitch)),
      };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}

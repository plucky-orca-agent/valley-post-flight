// Valley Post — every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the window,
// so no rule below depends on the screen size. Distances are metres, speeds metres per second.

export const FIELD = { width: 1280, height: 720, groundY: 640 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Pixels per metre: horizontal (distance ahead) and vertical (altitude). */
export const SCALE = { x: 2.2, alt: 2.0 };

/** Screen x of the aircraft when it sits on the flight line. */
export const PLANE_SCREEN_X = 400;

export const PLANE = {
  /** Cruise speed the throttle aims at when fully open, m/s. */
  maxSpeed: 62,
  /** Speed below which the wing stops flying and the aircraft sinks. */
  stallSpeed: 24,
  /** How fast speed chases the throttle target, per second. */
  accel: 0.7,
  /** Extra drag while banked hard: tight turns bleed energy. */
  bankDrag: 0.3,
  /** Climb rate at full pitch and full speed, m/s. */
  climbRate: 26,
  /** Sink rate when stalled or throttled back, m/s. */
  sinkRate: 9,
  /** Bank angle at full stick, radians. */
  maxBank: 0.65,
  /** Pitch angle at full stick, radians. */
  maxPitch: 0.42,
  /** Lateral speed across the valley at full bank, m/s. */
  lateralSpeed: 26,
  /** Lateral range the valley allows, metres either side of the flight line. */
  lateralLimit: 42,
  /** Seconds of grace after a terrain strike before another can hurt. */
  invulnerable: 1.5,
};

export const DAMAGE = { hitsToCrash: 3 };

/** Fuel burn, units per second: a base draw plus throttle. */
export const FUEL = { base: 0.18, throttle: 0.7 };

export const RING = {
  radius: 16,
  points: 100,
  /** Combo scoring: each ring in an unbroken streak past the first adds this much… */
  streakStep: 20,
  /** …up to this much extra per ring. A terrain strike resets the streak. */
  streakCap: 100,
  /** A missed ring reappears this many metres further on, unless that passes the last
   * placement line, in which case the ring is lost (and forgiven by the clear rule). */
  recycleAhead: 800,
  recycleLimit: 2900,
};

export const LANDING = {
  maxTouchSpeed: 55,
  maxSink: 8,
  maxBank: 0.28,
  bonus: 250,
  /** Time bonus: this many points per second under the sortie's par time. */
  timeBonusPerSecond: 5,
  /** Touchdown style grades by sink rate at contact, best first: the first grade whose
   * maxSink covers the touchdown pays its bonus on a landing that counts. */
  grades: [
    { maxSink: 2.5, label: 'Silky', bonus: 150 },
    { maxSink: 5, label: 'Smooth', bonus: 75 },
    { maxSink: Infinity, label: 'Firm', bonus: 0 },
  ],
};

/** The three sorties the title screen offers. */
export const SORTIES = [
  {
    id: 1,
    name: 'Ring Run',
    goal: 'Fly 8 rings, then land on the far strip before the fuel runs out. A missed ring reappears ahead; a lost ring is forgiven.',
    rings: 8,
    fuel: 100,
    parTime: 95,
    wind: 0,
    strips: 1,
  },
  {
    id: 2,
    name: 'Valley Delivery',
    goal: 'Land on the Pine Creek strip, then on the far strip. Two soft landings.',
    rings: 0,
    fuel: 110,
    parTime: 150,
    wind: 0.15,
    strips: 2,
  },
  {
    id: 3,
    name: 'Storm Pass',
    goal: 'Six rings through gusting wind on a tight tank. Mind the gusts — a lost ring is forgiven.',
    rings: 6,
    fuel: 72,
    parTime: 90,
    wind: 1,
    strips: 1,
  },
];

export const PALETTE = {
  backdrop: '#0e1a2e',
  skyTop: '#7fb2e5',
  skyMid: '#bcd9f2',
  skyLow: '#f6d9a8',
  sun: '#ffd66e',
  sunGlow: 'rgba(255, 214, 110, 0.35)',
  ridgeFar: '#8aa8c8',
  ridgeNear: '#5d7ea6',
  terrain: '#4a7a45',
  terrainRock: '#6b6f75',
  snow: '#eef3f8',
  pine: '#1f4d2e',
  pineDark: '#163a22',
  river: '#4fa8d8',
  riverLight: '#8fd0ee',
  strip: '#3a3f46',
  stripLine: '#f5f0e0',
  ring: '#ffcf3d',
  ringGlow: 'rgba(255, 207, 61, 0.4)',
  ringDone: '#7fd08a',
  ringLost: '#8a97a5',
  planeRed: '#c0392b',
  planeCream: '#f7ead0',
  planeDark: '#2c2c34',
  panel: 'rgba(12, 24, 42, 0.82)',
  panelEdge: '#4a6b8a',
  text: '#f2f6fa',
  muted: '#b9c9d8',
  warn: '#ff9d3d',
  danger: '#ff5a4e',
  good: '#7fd08a',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'valley-post.best';

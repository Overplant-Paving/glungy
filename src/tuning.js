/**
 * Glungy! - every tuning constant in the game.
 *
 * design/tech-plan.md s11: nothing numeric or colour-valued is written inline anywhere else
 * in src/. Sizes come from design/style-bible.md s6, scoring from design/gdd.md s5, and wave
 * parameters are NOT here at all - they live in data/waves.json.
 */

/** Fixed design space. All game logic and layout use these units; the renderer scales. */
export const VIEW = Object.freeze({ W: 1536, H: 864 });

/** style-bible s3. The five GLUNG hues are reserved - no chrome may use them dominant. */
export const PALETTE = Object.freeze({
  ruby: '#FF4D6D',
  tangerine: '#FF9A2E',
  limeade: '#3ED47C',
  cobalt: '#4D9BFF',
  grape: '#B06CFF',

  volt: '#2FE8E0',
  plum: '#1A1030',
  slate: '#2C2148',
  slateRim: '#463A6E',
  cream: '#FFF3E0',
  lilac: '#8A7BC8',
  alarm: '#FF3FB0',
  gold: '#FFD166',
});

/** The five playable hues, in cell order. Index === the `hue` value stored in a bin cell. */
export const HUES = Object.freeze([
  Object.freeze({ key: 'ruby', name: 'Ruby', css: PALETTE.ruby, glyph: 'circle' }),
  Object.freeze({ key: 'tangerine', name: 'Tangerine', css: PALETTE.tangerine, glyph: 'triangle' }),
  Object.freeze({ key: 'limeade', name: 'Limeade', css: PALETTE.limeade, glyph: 'diamond' }),
  Object.freeze({ key: 'cobalt', name: 'Cobalt', css: PALETTE.cobalt, glyph: 'square' }),
  Object.freeze({ key: 'grape', name: 'Grape', css: PALETTE.grape, glyph: 'star' }),
]);

/** Special cell values that are not one of the five hue indices. */
export const PRISM = 'prism';
export const CHUNK = 'chunk';

/** 1-based row-major cell indices into each generated pack sheet. */
export const GLUNG_CELL = Object.freeze({
  RUBY: 1, TANGERINE: 2, LIMEADE: 3, COBALT: 4, GRAPE: 5,
  PRISM: 6, CHUNK: 7, CHARGE_BADGE: 8, MEND_BADGE: 9,
});
export const BIN_CELL = Object.freeze({ SOCKET: 1, BASE_TRAY: 2, DANGER_RIM: 3, DROP_CHEVRON: 4 });
export const LANE_CELL = Object.freeze({ TREAD: 1, RAIL: 2, CATCH_BAR: 3, SPOTLIGHT: 4 });
export const UI_CELL = Object.freeze({
  LIGHT_ON: 1, LIGHT_OFF: 2, SCORE: 3, WAVE: 4, STREAK: 5,
  AUDIO_ON: 6, AUDIO_OFF: 7, PAUSE: 8, RESTART: 9,
});
export const OBJ_CELL = Object.freeze({ glungs: 1, diagonal: 2, big: 3, catch: 4 });

/** Board shape. LANES === COLS is what makes "lane i lands in column i" true. */
export const BOARD = Object.freeze({ LANES: 5, COLS: 5, ROWS: 5 });

/**
 * Layout, in design units. The chute's near half-width is exactly half the bin width, so
 * lane i at depth 1 sits dead over column i. main.js asserts this at boot.
 */
export const LAYOUT = Object.freeze({
  CX: VIEW.W / 2,

  // These are pinned to the ACCEPTED playfield-rig art, measured from the plate rather than
  // guessed: its chute bottom edge spans x 614..929 at y 378, and its well's inner opening
  // runs y 484..791. The bin is sized to sit inside that opening with an even margin.
  CHUTE_TOP: 56,
  CATCH_LINE_Y: 378,
  CHUTE_HALF_FAR: 75,
  CHUTE_HALF_NEAR: 150,   // === BIN_W / 2, which is what makes lane i land in column i
  DEPTH_EASE: 1.35,

  MITT_CONTACT_Y: 378,

  // The tray is a HORIZONTAL row across the mitt's mouth (see render/catcher.js): a vertical
  // stack rose into the chute and occluded incoming glungs. 5 slots at 26 px pitch span
  // 104 px, which is exactly the mitt's body width.
  TRAY_Y: 346,
  TRAY_PITCH: 22,

  DROP_CHEVRON_Y: 484,

  BIN_TOP: 490,
  BIN_CELL: 60,
  get BIN_W() { return BOARD.COLS * this.BIN_CELL; },
  get BIN_H() { return BOARD.ROWS * this.BIN_CELL; },
  get BIN_LEFT() { return this.CX - this.BIN_W / 2; },
  get BIN_BOTTOM() { return this.BIN_TOP + this.BIN_H; },

  PANEL_L: Object.freeze({ x: 40, y: 60, w: 540, h: 760 }),
  PANEL_R: Object.freeze({ x: 956, y: 60, w: 540, h: 760 }),
});

/** style-bible s6 on-screen size table. Nothing is scaled ad hoc. */
export const SIZES = Object.freeze({
  GLUNG_BIN: 56,
  GLUNG_TRAY: 32,
  GLUNG_QUEUE: 40,
  GLUNG_FAR: 28,
  GLUNG_NEAR: 56,
  BADGE: 26,
  BADGE_QUEUE: 18,
  // The mitt is drawn as a whole 128 px sheet cell scaled to MITT_CELL. The accepted
  // catcher art is 1.27:1, not the 2.06:1 the size table originally guessed, so the table
  // was corrected to the art instead of the art being squashed to the table. At 128 the
  // body lands at ~104 x 84 - about 1.6 lanes wide, so the overhang reads.
  MITT_CELL: 128,
  SOCKET: 64,
  DROP_CHEVRON_W: 40,
  DROP_CHEVRON_H: 24,
  TREAD_FAR: 22,
  TREAD_NEAR: 44,
  RAIL_FAR: 10,
  RAIL_NEAR: 20,
  CATCH_BAR_W: 300,   // === chute near width, so the bar spans exactly the catch line
  CATCH_BAR_H: 16,
  SPOTLIGHT: 68,
  FX_POP: 120,
  FX_CASCADE: 190,
  FX_FUMBLE: 130,
  UI_ICON: 36,
  FUMBLE_LIGHT: 40,
  OBJ_ICON: 44,
});

/**
 * Per-overlay plaque geometry, in design units.
 *
 * One shared 900x520 plaque was not enough. The plate's USABLE face - the flat area inside
 * the rim, seam and vent, measured from the art in render/screens.js - is only about
 * 69% x 61% of the image box, so an overlay whose copy is taller than that spills onto the
 * frame. (It did: the how-to control footer was drawn across the lower frame and the vent
 * grille.) Each overlay therefore gets a plaque sized to its own copy.
 *
 * `buttonY` is the centre line of that screen's button row, kept below the plate's bottom
 * edge, vent lug and glow so no button is ever obstructed.
 */
export const PLAQUES = Object.freeze({
  howto: Object.freeze({ w: 1180, h: 740, cy: 392, buttonY: 764 }),
  pause: Object.freeze({ w: 800, h: 380, cy: 432, buttonY: 652 }),
  waveClear: Object.freeze({ w: 860, h: 380, cy: 432 }),
  end: Object.freeze({ w: 980, h: 620, cy: 432, buttonY: 772 }),
});

/** Seconds. style-bible s8 owns the fps column. */
export const TIMING = Object.freeze({
  MOVE_TWEEN: 0.09,
  DROP_COOLDOWN: 0.12,
  KEY_REPEAT_DELAY: 0.22,
  KEY_REPEAT_INTERVAL: 1 / 8,

  DROP_FALL: 0.16,
  CLEAR_FLASH: 0.22,
  COLLAPSE: 0.14,
  CASCADE_GAP: 0.10,

  WAVE_BANNER: 1.6,
  WAVE_CLEAR: 2.2,
  CAPTION: 2.5,
  SHAKE_DECAY: 0.30,

  DT_CLAMP: 0.05,

  // Hit-pause: a few frames of frozen simulation on impact, scaled to weight. Rendering
  // continues, so the freeze reads as impact rather than as a stutter (quality-bar s4).
  HIT_PAUSE: Object.freeze({
    clear: 0.045,
    big: 0.080,
    fumble: 0.060,
  }),
  POPUP_LIFE: 0.95,

  FPS: Object.freeze({
    catcherIdle: 6,
    catcherCatch: 18,
    catcherDrop: 18,
    pop: 20,
    cascade: 18,
    fumble: 16,
  }),
});

/** gdd.md s5. */
export const SCORE = Object.freeze({
  LINE: Object.freeze({ 3: 100, 4: 250, 5: 600 }),
  DIAGONAL_MULT: 2,
  CHARGE_MULT: 2,
  CHUNK_SHATTER: 75,
  WAVE_CLEAR_BASE: 500,
  WAVE_CLEAR_PER_LIGHT: 250,
  STREAK_MIN: 3,
  STREAK_BONUS: 100,
});

export const CAPS = Object.freeze({
  TRAY: 5,
  FUMBLE_LIGHTS: 3,
  CASCADE_MULT: 6,
  PARTICLES: 260,
  SHAKE_PX: 8,
  GLUNG_POOL: 60,
  FX_POOL: 24,
});

/**
 * Conveyor fairness rules (gdd.md s4.3) - the player can always reach an incoming glung.
 *
 * MIN_LANE_GAP / MAX_DEPTH_FOR_REUSE constrain crowding WITHIN one lane. They are not
 * sufficient on their own: a fairness probe found 53 unreachable frames on wave 8 and 42 on
 * wave 12, i.e. glungs that no player could reach however well they moved, because nothing
 * constrained the distance BETWEEN consecutive arrivals in different lanes. LANE_STEP_TIME
 * plus REACH_SLACK add that cross-lane constraint at spawn time.
 */
export const SPAWN = Object.freeze({
  MIN_LANE_GAP: 0.42,
  MAX_DEPTH_FOR_REUSE: 0.75,
  /** Seconds to move one lane at the documented sustained repeat rate (8 lanes/sec). */
  LANE_STEP_TIME: 1 / 8,
  /** Reaction margin granted on top of pure travel time, so it is reachable, not frame-perfect. */
  REACH_SLACK: 0.12,
});

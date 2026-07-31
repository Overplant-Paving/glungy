/**
 * Canvas setup, responsive fit, screen shake, and the depth projection shared by every
 * renderer that draws something on the conveyor.
 *
 * The context is scaled once per resize so all drawing happens in 1536x864 design units.
 * Offscreen caches are allocated in DEVICE pixels and their contexts pre-scaled by the same
 * DPR - a cache sized in CSS px resamples every frame, which is both slow and soft.
 */
import { VIEW, LAYOUT, BOARD, CAPS, TIMING } from '../tuning.js';

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.dpr = 1;
    this.fit = 1;
    this.shake = 0;
    this.shakeT = 0;
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const fit = Math.min(window.innerWidth / VIEW.W, window.innerHeight / VIEW.H);
    this.dpr = dpr;
    this.fit = fit;

    const cssW = Math.floor(VIEW.W * fit);
    const cssH = Math.floor(VIEW.H * fit);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.canvas.width = Math.floor(cssW * dpr);
    this.canvas.height = Math.floor(cssH * dpr);

    this.ctx.setTransform(fit * dpr, 0, 0, fit * dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    return { cssW, cssH };
  }

  /** Allocate an offscreen layer in device pixels, pre-scaled so callers draw in design units. */
  makeLayer(w, h) {
    const c = document.createElement('canvas');
    const s = this.fit * this.dpr;
    c.width = Math.max(1, Math.ceil(w * s));
    c.height = Math.max(1, Math.ceil(h * s));
    const g = c.getContext('2d');
    g.setTransform(s, 0, 0, s, 0, 0);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    return { canvas: c, ctx: g, w, h, scale: s };
  }

  drawLayer(layer, x, y) {
    this.ctx.drawImage(layer.canvas, x, y, layer.w, layer.h);
  }

  /** Amplitude-capped, never stacking: a new shake takes the max, and decays inside 300 ms. */
  addShake(px) {
    this.shake = Math.min(CAPS.SHAKE_PX, Math.max(this.shake, px));
    this.shakeT = TIMING.SHAKE_DECAY;
  }

  update(dt) {
    if (this.shakeT > 0) {
      this.shakeT = Math.max(0, this.shakeT - dt);
      this.shake *= Math.max(0, this.shakeT / TIMING.SHAKE_DECAY);
      if (this.shakeT === 0) this.shake = 0;
    }
  }

  beginShake() {
    if (this.shake <= 0.01) return false;
    const a = this.shake;
    this.ctx.save();
    this.ctx.translate((Math.random() * 2 - 1) * a, (Math.random() * 2 - 1) * a);
    return true;
  }

  endShake(applied) { if (applied) this.ctx.restore(); }
}

// ---------------------------------------------------------------- projection

/** Perspective ease: a real run accelerates toward the viewer. */
export function depthEase(d) {
  return Math.pow(Math.max(0, Math.min(1, d)), LAYOUT.DEPTH_EASE);
}

export function laneY(d) {
  return LAYOUT.CHUTE_TOP + (LAYOUT.CATCH_LINE_Y - LAYOUT.CHUTE_TOP) * depthEase(d);
}

export function laneHalfWidth(d) {
  return LAYOUT.CHUTE_HALF_FAR + (LAYOUT.CHUTE_HALF_NEAR - LAYOUT.CHUTE_HALF_FAR) * depthEase(d);
}

export function laneScale(d) {
  return 0.5 + 0.5 * depthEase(d);
}

/** Centre x of `lane` (0..4) at depth d. At d = 1 this equals the centre of bin column `lane`. */
export function laneX(lane, d) {
  const half = laneHalfWidth(d);
  const w = (half * 2) / BOARD.LANES;
  return LAYOUT.CX + (lane - (BOARD.LANES - 1) / 2) * w;
}

export function colX(col) {
  return LAYOUT.BIN_LEFT + (col + 0.5) * LAYOUT.BIN_CELL;
}

export function rowY(row) {
  return LAYOUT.BIN_TOP + (row + 0.5) * LAYOUT.BIN_CELL;
}

/**
 * The identity the whole layout rests on: lane i at the catch line sits dead over column i.
 * Asserted at boot so a future tuning edit cannot silently break the game's core readability.
 */
export function assertLaneColumnIdentity() {
  const errs = [];
  for (let i = 0; i < BOARD.LANES; i++) {
    const dx = Math.abs(laneX(i, 1) - colX(i));
    if (dx > 0.5) errs.push(`lane ${i} at the catch line is ${dx.toFixed(2)}px off column ${i}`);
  }
  if (LAYOUT.CHUTE_HALF_NEAR * 2 !== LAYOUT.BIN_W) {
    errs.push(`chute near width ${LAYOUT.CHUTE_HALF_NEAR * 2} !== bin width ${LAYOUT.BIN_W}`);
  }
  if (LAYOUT.BIN_BOTTOM > VIEW.H) errs.push(`bin bottom ${LAYOUT.BIN_BOTTOM} overflows the ${VIEW.H}px canvas`);
  if (errs.length) throw new Error('layout assertion failed:\n  ' + errs.join('\n  '));
  return true;
}

/**
 * Guard against the silent killer in canvas code: a constant that moved between tuning
 * groups leaves `undefined` at the draw call, drawImage is handed NaN, and the sprite simply
 * never appears - no exception, no console error, nothing to grep for. (This cost a debug
 * cycle when SIZES.MITT_CELL was read as LAYOUT.MITT_CELL.) Every constant the renderers
 * index by name is asserted finite at boot instead.
 */
export function assertTuningComplete(groups) {
  const bad = [];
  const check = (path, group) => {
    for (const [key, value] of Object.entries(group)) {
      const name = `${path}.${key}`;
      if (value === undefined) bad.push(`${name} is undefined`);
      else if (typeof value === 'number' && !Number.isFinite(value)) bad.push(`${name} = ${value}`);
      // One level of nesting: TIMING.HIT_PAUSE, TIMING.FPS and every PLAQUES entry are
      // tables of numbers, and a NaN in one of those is exactly as invisible as a NaN at
      // the top level.
      else if (value && typeof value === 'object' && !Array.isArray(value)) check(name, value);
    }
  };
  for (const [groupName, group] of Object.entries(groups)) check(groupName, group);
  if (bad.length) throw new Error('tuning assertion failed:\n  ' + bad.join('\n  '));
  return true;
}

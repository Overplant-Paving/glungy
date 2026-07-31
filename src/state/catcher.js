/**
 * The Glungmitt - lane position and the tray stack.
 *
 * `lane` is an integer and is authoritative for catching the instant the player presses a
 * key; `x` is a purely visual tween. Catching is therefore never lost to animation, which is
 * what keeps a fast wave feeling fair rather than laggy.
 *
 * tray[0] is the FRONT of the stack - the one nearest the player and the next to drop.
 */
import { BOARD, CAPS, TIMING } from '../tuning.js';

export class Catcher {
  constructor() {
    this.lane = Math.floor(BOARD.LANES / 2);
    this.x = this.lane;
    this.tray = [];
    this.dropCooldown = 0;
    this.squash = 0;        // 0..1, drives the catch/drop reaction
  }

  reset() {
    this.lane = Math.floor(BOARD.LANES / 2);
    this.x = this.lane;
    this.tray.length = 0;
    this.dropCooldown = 0;
    this.squash = 0;
  }

  get full() { return this.tray.length >= CAPS.TRAY; }
  get empty() { return this.tray.length === 0; }
  hasRoom() { return this.tray.length < CAPS.TRAY; }

  step(dir) {
    const next = Math.min(BOARD.LANES - 1, Math.max(0, this.lane + dir));
    if (next === this.lane) return false;
    this.lane = next;
    return true;
  }

  /** Add a caught glung to the BACK of the stack, so the front stays the next to drop. */
  catch(spec) {
    if (!this.hasRoom()) return false;
    this.tray.push({ hue: spec.hue, badge: spec.badge });
    return true;
  }

  /** Peek the glung a drop would release. */
  get front() { return this.tray[0] ?? null; }

  /**
   * Release the front glung. Returns it, or null if the tray is empty or still cooling down.
   * The caller asks the bin to accept it and, if the column is full, hands it back via
   * `returnToFront` - a blocked drop must cost the player nothing (gdd.md s4.2).
   */
  drop() {
    if (this.dropCooldown > 0 || this.empty) return null;
    this.dropCooldown = TIMING.DROP_COOLDOWN;
    return this.tray.shift();
  }

  returnToFront(glung) {
    this.tray.unshift(glung);
  }

  update(dt) {
    if (this.dropCooldown > 0) this.dropCooldown = Math.max(0, this.dropCooldown - dt);
    // critically damped-ish approach to the target lane
    const k = Math.min(1, dt / TIMING.MOVE_TWEEN);
    this.x += (this.lane - this.x) * k;
    if (Math.abs(this.x - this.lane) < 0.001) this.x = this.lane;
    if (this.squash > 0) this.squash = Math.max(0, this.squash - dt / 0.18);
  }
}

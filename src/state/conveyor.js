/**
 * The conveyor - five lanes of glungs travelling toward the player.
 *
 * Depth d runs 0 (far hopper) to 1 (catch line). The spawn scheduler enforces gdd.md s4.3's
 * fairness rules, which are the reason a fumble is always the player's read and never the
 * game's ambush: two glungs never arrive in one lane closer than MIN_LANE_GAP apart, and a
 * lane is never re-used while its deepest glung is past MAX_DEPTH_FOR_REUSE.
 *
 * Entities come from a fixed pool: the hot loop allocates nothing (quality-bar s5).
 */
import { BOARD, CAPS, SPAWN, PRISM, CHUNK } from '../tuning.js';

let nextId = 1;

class Glung {
  constructor() { this.reset(); }
  reset() {
    this.alive = false;
    this.lane = 0;
    this.d = 0;
    this.hue = 0;
    this.badge = null;
    this.id = 0;
  }
}

export class Conveyor {
  constructor(rng = Math.random) {
    this.rng = rng;
    this.pool = Array.from({ length: CAPS.GLUNG_POOL }, () => new Glung());
    this.active = [];
    this.queue = [];            // upcoming glungs, shown in the NEXT panel
    this.spawnTimer = 0;
    this.traversal = 3.2;
    this.spawnGap = 1.7;
    this.rates = { prism: 0, charge: 0, mend: 0, chunk: 0 };
    this.hues = 3;
    this.running = false;
  }

  configure({ traversal, spawnGap, hues, rates }) {
    this.traversal = traversal;
    this.spawnGap = spawnGap;
    this.hues = hues;
    this.rates = { ...rates };
    this.refillQueue();
  }

  clear() {
    for (const g of this.active) { g.reset(); this.pool.push(g); }
    this.active.length = 0;
    this.spawnTimer = 0;
  }

  _take() {
    return this.pool.pop() ?? this.active.shift();
  }

  /** Roll one glung's identity. Kept separate from spawning so the NEXT panel can show it. */
  rollGlung() {
    const r = this.rng();
    let hue;
    if (r < this.rates.prism) hue = PRISM;
    else if (r < this.rates.prism + this.rates.chunk) hue = CHUNK;
    else hue = Math.floor(this.rng() * this.hues) % this.hues;

    let badge = null;
    if (hue !== CHUNK) {
      const b = this.rng();
      if (b < this.rates.charge) badge = 'charge';
      else if (b < this.rates.charge + this.rates.mend) badge = 'mend';
    }
    return { hue, badge, lane: Math.floor(this.rng() * BOARD.LANES) % BOARD.LANES };
  }

  refillQueue(n = 4) {
    while (this.queue.length < n) this.queue.push(this.rollGlung());
  }

  /** True when `lane` currently has room for a new glung, per the fairness rules. */
  laneFree(lane) {
    for (const g of this.active) {
      if (g.lane !== lane) continue;
      if (g.d > SPAWN.MAX_DEPTH_FOR_REUSE) return false;
      if (g.d < SPAWN.MIN_LANE_GAP / this.traversal) return false;
    }
    return true;
  }

  /**
   * Seconds until the glung currently closest to the catch line arrives, plus its lane.
   * A new glung must land far enough after it that the player can cross the gap between them.
   */
  _lastArrival() {
    let best = null;
    for (const g of this.active) if (!best || g.d > best.d) best = g;
    if (!best) return null;
    return { lane: best.lane, at: (1 - best.d) * this.traversal };
  }

  /**
   * Can a player who is standing in `fromLane` when the previous glung lands still reach
   * `lane` before this one does? This is the cross-lane fairness rule; laneFree() only
   * covers crowding within a single lane.
   */
  laneReachable(lane) {
    const prev = this._lastArrival();
    if (!prev) return true;
    const gap = this.traversal - prev.at;              // seconds between the two arrivals
    const need = Math.abs(lane - prev.lane) * SPAWN.LANE_STEP_TIME;
    return need <= gap + SPAWN.REACH_SLACK;
  }

  spawn() {
    this.refillQueue();
    // A lane is legal only if it is both uncrowded AND reachable in time.
    const legal = (l) => this.laneFree(l) && this.laneReachable(l);

    let idx = this.queue.findIndex((q) => legal(q.lane));
    if (idx < 0) {
      const free = [];
      for (let l = 0; l < BOARD.LANES; l++) if (legal(l)) free.push(l);
      if (free.length === 0) {
        // Nothing fair is available this beat. Skipping is correct: the machine simply does
        // not fling a glung the player could not have caught. Difficulty still ramps through
        // traversal time and hue count.
        return null;
      }
      idx = 0;
      this.queue[0].lane = free[Math.floor(this.rng() * free.length) % free.length];
    }
    const spec = this.queue.splice(idx, 1)[0];
    this.refillQueue();

    const g = this._take();
    g.alive = true;
    g.lane = spec.lane;
    g.d = 0;
    g.hue = spec.hue;
    g.badge = spec.badge;
    g.id = nextId++;
    this.active.push(g);
    return g;
  }

  /**
   * Advance every glung. Returns arrivals so the caller can resolve catch vs fumble; this
   * module deliberately knows nothing about the catcher.
   */
  update(dt, out = []) {
    out.length = 0;
    if (!this.running) return out;

    this.spawnTimer += dt;
    if (this.spawnTimer >= this.spawnGap) {
      this.spawnTimer -= this.spawnGap;
      this.spawn();
    }

    const step = dt / this.traversal;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const g = this.active[i];
      g.d += step;
      if (g.d >= 1) {
        out.push(g);
        this.active.splice(i, 1);
      }
    }
    return out;
  }

  /** Return a spent glung to the pool. */
  release(g) {
    g.reset();
    if (this.pool.length < CAPS.GLUNG_POOL) this.pool.push(g);
  }

  /** Deepest glung per lane, for the HUD's lane-threat readout. */
  deepestInLane(lane) {
    let best = -1;
    for (const g of this.active) if (g.lane === lane && g.d > best) best = g.d;
    return best;
  }
}

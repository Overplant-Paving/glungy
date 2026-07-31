/**
 * Run state: waves, objectives, scoring, win/lose.
 *
 * Wave parameters live in data/waves.json and are never duplicated here (tech-plan.md s5).
 * Only the PLAYING state advances simulation time; every overlay passes dt = 0 to all
 * systems, so pause genuinely halts the world rather than just hiding it.
 */
import { BOARD, CAPS, SCORE, TIMING, PRISM, CHUNK } from '../tuning.js';
import { Bin } from './bin.js';
import { Conveyor } from './conveyor.js';
import { Catcher } from './catcher.js';

export const S = Object.freeze({
  LOADING: 'LOADING',
  TITLE: 'TITLE',
  HOWTO: 'HOWTO',
  WAVE_BANNER: 'WAVE_BANNER',
  PLAYING: 'PLAYING',
  RESOLVING: 'RESOLVING',
  PAUSED: 'PAUSED',
  WAVE_CLEAR: 'WAVE_CLEAR',
  GAME_OVER: 'GAME_OVER',
  VICTORY: 'VICTORY',
});

/** Tutorial captions fire once each per run, on first occurrence (gdd.md s9). */
const CAPTIONS = {
  firstCatch: 'Caught! Press ↓ to drop it into the bin.',
  firstGlung: 'Three in a row — that is a glung!',
  trayFull: 'Tray full — drop one!',
  firstDiagonal: 'Diagonals count too — and they score double!',
  firstCascade: 'Cascade! Chains multiply your score.',
  firstChunk: 'A dud glung. Clear something next to it to shatter it.',
  firstPrism: 'A prism glung matches any colour.',
  blocked: 'That column is full — try another.',
};

export class Game {
  constructor(waves, rng = Math.random) {
    this.wavesData = waves;
    this.rng = rng;
    this.bin = new Bin();
    this.conveyor = new Conveyor(rng);
    this.catcher = new Catcher();
    this.state = S.TITLE;
    /** What pause resumes to. Owned by togglePause() alone - see howtoFrom. */
    this.prevState = S.TITLE;
    /**
     * What closing the How to Play overlay returns to.
     *
     * This used to share `prevState` with pause, and the two uses trod on each other:
     * pause stored PLAYING, then opening the how-to overwrote it with PAUSED, so closing
     * the how-to and pressing P resumed "to" PAUSED. The game soft-locked - P, Esc and the
     * Resume button all became no-ops, with only Restart left as an exit.
     */
    this.howtoFrom = S.TITLE;
    this.best = Number(localStorage.getItem('glungy.best') || 0);
    this.events = [];               // drained by main.js each frame for FX + audio
    this.reset();
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }
  drain() { const e = this.events; this.events = []; return e; }

  reset() {
    this.bin = new Bin();
    this.catcher.reset();
    this.conveyor.clear();
    this.score = 0;
    this.waveNo = 1;
    this.lights = CAPS.FUMBLE_LIGHTS;
    this.streak = 0;
    this.bestCascade = 0;
    this.bestStreak = 0;
    this.totalGlungs = 0;
    this.totalCatches = 0;
    this.endless = false;
    this.timer = 0;
    this.shownCaptions = new Set();
    this.caption = null;
    this.captionT = 0;
    this.resolveIter = null;
    this.resolveT = 0;
    this.lastStep = null;
    this.pendingWaveClear = false;
    this.objective = null;
    this.progress = 0;
  }

  // ---------------------------------------------------------------- waves

  waveConfig(n) {
    const authored = this.wavesData.waves.find((w) => w.n === n);
    if (authored) return authored;

    const e = this.wavesData.endless;
    const over = n - e.fromWave;
    const type = e.objectiveCycle[over % e.objectiveCycle.length];
    const growth = Math.floor(over / e.targetGrowthEveryWaves) * e.targetGrowth;
    const last = this.wavesData.waves[this.wavesData.waves.length - 1];
    return {
      n,
      hues: e.hues,
      traversal: Math.max(e.traversalFloor, last.traversal + e.traversalStep * (over + 1)),
      spawnGap: Math.max(e.spawnGapFloor, last.spawnGap + e.spawnGapStep * (over + 1)),
      objective: { type, target: e.objectiveBase[type] + growth },
      rates: e.rates,
    };
  }

  startRun() {
    this.reset();
    this.beginWave(1);
  }

  beginWave(n) {
    this.waveNo = n;
    const cfg = this.waveConfig(n);
    this.objective = { ...cfg.objective };
    this.progress = 0;
    this.conveyor.configure(cfg);
    this.conveyor.running = false;
    this.state = S.WAVE_BANNER;
    this.timer = TIMING.WAVE_BANNER;
    this.emit('waveBanner', { wave: n, objective: this.objective });
  }

  get objectiveLabel() {
    const t = this.wavesData.objectiveLabels[this.objective.type] ?? '{n}';
    return t.replace('{n}', String(this.objective.target));
  }

  get objectiveHint() {
    return this.wavesData.objectiveHints[this.objective.type] ?? '';
  }

  bumpObjective(kind, amount = 1) {
    if (this.objective.type !== kind) return;
    this.progress = Math.min(this.objective.target, this.progress + amount);
    if (this.progress >= this.objective.target) this.pendingWaveClear = true;
  }

  // ---------------------------------------------------------------- captions

  say(key) {
    if (this.shownCaptions.has(key)) return;
    this.shownCaptions.add(key);
    this.caption = CAPTIONS[key];
    this.captionT = TIMING.CAPTION;
  }

  // ---------------------------------------------------------------- input verbs

  move(dir) {
    if (this.state !== S.PLAYING && this.state !== S.RESOLVING) return;
    if (this.catcher.step(dir)) this.emit('move', { lane: this.catcher.lane });
  }

  dropGlung() {
    if (this.state !== S.PLAYING && this.state !== S.RESOLVING) return;
    const col = this.catcher.lane;
    const g = this.catcher.drop();
    if (!g) return;

    const row = this.bin.drop(col, g);
    if (row < 0) {
      // Blocked, not punished: hand it straight back (gdd.md s4.2).
      this.catcher.returnToFront(g);
      this.catcher.dropCooldown = TIMING.DROP_COOLDOWN;
      this.say('blocked');
      this.emit('blocked', { col });
      return;
    }

    this.catcher.squash = 1;
    this.emit('drop', { col, row, glung: g });
    if (g.hue === CHUNK) this.say('firstChunk');
    if (g.hue === PRISM) this.say('firstPrism');

    // Dropping mid-cascade must NOT restart resolution. bin.resolve() re-scans the live grid
    // on every step, so the running generator already accounts for a glung that lands during
    // a chain; restarting it would silently reset the cascade multiplier to 1 and rob the
    // player of the chain they earned.
    if (!this.resolveIter) this.beginResolve();
  }

  togglePause() {
    if (this.state === S.PLAYING || this.state === S.RESOLVING) {
      this.prevState = this.state;
      this.state = S.PAUSED;
      this.conveyor.running = false;
      this.emit('pause');
    } else if (this.state === S.PAUSED) {
      this.state = this.prevState;
      this.conveyor.running = this.state === S.PLAYING || this.state === S.RESOLVING;
      this.emit('resume');
    }
  }

  // ---------------------------------------------------------------- resolution

  beginResolve() {
    this.resolveIter = this.bin.resolve();
    this.resolveT = 0;
    this.lastStep = null;
    this.state = S.RESOLVING;
    this.advanceResolve();
  }

  advanceResolve() {
    const next = this.resolveIter.next();
    if (next.done) {
      this.resolveIter = null;
      this.lastStep = null;
      const cleared = this._clearedThisDrop;
      this._clearedThisDrop = false;
      this.finishTurn(cleared);
      return;
    }

    const step = next.value;
    this._clearedThisDrop = true;
    this.lastStep = step;
    this.resolveT = TIMING.CLEAR_FLASH + TIMING.COLLAPSE + TIMING.CASCADE_GAP;

    this.score += step.score;
    this.bestCascade = Math.max(this.bestCascade, step.cascadeMult);
    this.totalGlungs += step.stats.glungs;

    if (step.badges.mend > 0) {
      const before = this.lights;
      this.lights = Math.min(CAPS.FUMBLE_LIGHTS, this.lights + step.badges.mend);
      if (this.lights > before) this.emit('mend', { lights: this.lights });
    }
    if (step.badges.charge > 0) this.emit('charge');

    this.bumpObjective('glungs', step.stats.glungs);
    this.bumpObjective('diagonal', step.stats.diagonal);
    this.bumpObjective('big', step.stats.big);

    if (step.stats.diagonal > 0) this.say('firstDiagonal');
    if (step.step > 1) this.say('firstCascade');
    this.say('firstGlung');

    this.emit('clear', { step });
  }

  /** `cleared` is whether THIS drop produced at least one line - it drives the hot streak. */
  finishTurn(cleared) {
    if (cleared) {
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      if (this.streak >= SCORE.STREAK_MIN) {
        this.score += SCORE.STREAK_BONUS;
        this.emit('streak', { streak: this.streak });
      }
    } else {
      this.streak = 0;
    }
    if (this.pendingWaveClear) { this.completeWave(); return; }
    this.state = S.PLAYING;
    this.conveyor.running = true;
  }

  completeWave() {
    this.pendingWaveClear = false;
    this.conveyor.running = false;
    this.conveyor.clear();
    const bonus = SCORE.WAVE_CLEAR_BASE + SCORE.WAVE_CLEAR_PER_LIGHT * this.lights;
    this.score += bonus;
    this.waveBonus = bonus;
    this.state = S.WAVE_CLEAR;
    this.timer = TIMING.WAVE_CLEAR;
    this.emit('waveClear', { wave: this.waveNo, bonus });
  }

  // ---------------------------------------------------------------- arrivals

  resolveArrival(g) {
    if (g.lane === this.catcher.lane && this.catcher.hasRoom()) {
      this.catcher.catch(g);
      this.catcher.squash = 1;
      this.totalCatches++;
      this.bumpObjective('catch', 1);
      this.say('firstCatch');
      if (this.catcher.full) this.say('trayFull');
      this.emit('catch', { glung: { hue: g.hue, badge: g.badge }, depth: this.catcher.tray.length });
      if (this.pendingWaveClear && this.state === S.PLAYING) this.completeWave();
    } else {
      this.lights--;
      this.streak = 0;
      this.emit('fumble', { lane: g.lane, lights: this.lights });
      if (this.lights <= 0) this.gameOver();
    }
    this.conveyor.release(g);
  }

  gameOver() {
    this.conveyor.running = false;
    this.state = S.GAME_OVER;
    this.recordBest();
    this.emit('gameOver', { score: this.score, wave: this.waveNo });
  }

  victory() {
    this.conveyor.running = false;
    this.state = S.VICTORY;
    this.recordBest();
    this.emit('victory', { score: this.score });
  }

  recordBest() {
    if (this.score > this.best) {
      this.best = this.score;
      try { localStorage.setItem('glungy.best', String(this.best)); } catch { /* private mode */ }
    }
  }

  continueEndless() {
    this.endless = true;
    this.beginWave(this.waveNo + 1);
  }

  // ---------------------------------------------------------------- tick

  update(dt) {
    if (this.captionT > 0) {
      this.captionT -= dt;
      if (this.captionT <= 0) this.caption = null;
    }

    switch (this.state) {
      case S.WAVE_BANNER:
        this.timer -= dt;
        if (this.timer <= 0) {
          this.state = S.PLAYING;
          this.conveyor.running = true;
          this.emit('waveStart', { wave: this.waveNo });
        }
        break;

      case S.WAVE_CLEAR:
        this.timer -= dt;
        if (this.timer <= 0) {
          if (this.waveNo >= this.wavesData.victoryWave && !this.endless) this.victory();
          else this.beginWave(this.waveNo + 1);
        }
        break;

      case S.RESOLVING:
        this.catcher.update(dt);
        // the conveyor keeps moving during a cascade - the machine never waits for you
        this.tickConveyor(dt);
        this.resolveT -= dt;
        if (this.resolveT <= 0 && this.resolveIter) this.advanceResolve();
        break;

      case S.PLAYING:
        this.catcher.update(dt);
        this.tickConveyor(dt);
        break;

      default:
        break;      // TITLE / HOWTO / PAUSED / GAME_OVER / VICTORY advance nothing
    }
  }

  tickConveyor(dt) {
    const arrivals = this.conveyor.update(dt, this._arrivals ??= []);
    for (const g of arrivals) {
      this.resolveArrival(g);
      if (this.state === S.GAME_OVER) break;
    }
  }

  // ---------------------------------------------------------------- readouts

  get danger() {
    return this.bin.maxHeight >= BOARD.ROWS - 1;
  }

  get summary() {
    return {
      score: this.score,
      wave: this.waveNo,
      glungs: this.totalGlungs,
      catches: this.totalCatches,
      bestCascade: this.bestCascade,
      bestStreak: this.bestStreak,
      best: this.best,
    };
  }
}

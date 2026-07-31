/**
 * The Glungbin - pure board logic.
 *
 * No rendering, no audio, no DOM, no randomness. This is the piece that has to be provably
 * correct, so it is exercised headlessly by .forge/bin-selftest.mjs.
 *
 * grid[row][col], row 0 = TOP, row ROWS-1 = floor. An empty cell is null.
 * A filled cell is { hue, badge, id } where
 *   hue   : 0..4 (a HUES index) | PRISM | CHUNK
 *   badge : null | 'charge' | 'mend'
 */
import { BOARD, PRISM, CHUNK, SCORE, CAPS } from '../tuning.js';

/** The four scan axes. Diagonals score double (gdd.md s5). */
const AXES = [
  { dr: 0, dc: 1, diagonal: false },
  { dr: 1, dc: 0, diagonal: false },
  { dr: 1, dc: 1, diagonal: true },
  { dr: -1, dc: 1, diagonal: true },
];

export class Bin {
  constructor(rows = BOARD.ROWS, cols = BOARD.COLS) {
    this.rows = rows;
    this.cols = cols;
    this.grid = Array.from({ length: rows }, () => Array(cols).fill(null));
    this._nextId = 1;
  }

  cell(r, c) {
    return r >= 0 && r < this.rows && c >= 0 && c < this.cols ? this.grid[r][c] : undefined;
  }

  isFull(col) {
    return this.grid[0][col] !== null;
  }

  /** Height of the tallest column, 0..rows. Used for the danger rim and the HUD. */
  get maxHeight() {
    let best = 0;
    for (let c = 0; c < this.cols; c++) {
      for (let r = 0; r < this.rows; r++) {
        if (this.grid[r][c]) { best = Math.max(best, this.rows - r); break; }
      }
    }
    return best;
  }

  get count() {
    let n = 0;
    for (const row of this.grid) for (const cell of row) if (cell) n++;
    return n;
  }

  /**
   * Place a glung at the bottom of `col`.
   * Returns the row it landed in, or -1 if the column is full (caller plays the blocked
   * feedback and keeps the glung - a blocked drop is never a penalty, gdd.md s4.2).
   */
  drop(col, { hue, badge = null }) {
    if (col < 0 || col >= this.cols || this.isFull(col)) return -1;
    for (let r = this.rows - 1; r >= 0; r--) {
      if (!this.grid[r][col]) {
        this.grid[r][col] = { hue, badge, id: this._nextId++ };
        return r;
      }
    }
    return -1;
  }

  /** A cell can be part of a line for hue h if it is h, or a Prism standing in for h. */
  _matches(cell, h) {
    if (!cell || cell.hue === CHUNK) return false;
    return cell.hue === h || cell.hue === PRISM;
  }

  _lineScore(cells, diagonal) {
    const base = SCORE.LINE[Math.min(cells.length, 5)] ?? SCORE.LINE[5];
    let s = base;
    if (diagonal) s *= SCORE.DIAGONAL_MULT;
    if (cells.some((p) => this.grid[p.r][p.c]?.badge === 'charge')) s *= SCORE.CHARGE_MULT;
    return s;
  }

  /**
   * Every maximal run of >= 3 along all four axes.
   *
   * Prisms are wild, so a run is sought once per candidate hue. A Prism may satisfy at most
   * one line per scan (gdd.md s4.1) - otherwise one lucky Prism could detonate the whole bin.
   * Lines are taken greedily by score, which is deterministic and always prefers the payout
   * the player can see coming.
   */
  findLines() {
    const seen = new Set();
    const candidates = [];

    for (let ai = 0; ai < AXES.length; ai++) {
      const { dr, dc, diagonal } = AXES[ai];
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const start = this.grid[r][c];
          if (!start || start.hue === CHUNK) continue;

          // Candidate hues: this cell's own hue, or - if it is a Prism - every hue, since a
          // run may be anchored on a Prism and completed by concrete cells further along.
          const hues = start.hue === PRISM ? [0, 1, 2, 3, 4, PRISM] : [start.hue];
          for (const h of hues) {
            // only start a run at a run boundary, so every run is found exactly once maximal
            const prev = this.cell(r - dr, c - dc);
            if (this._matches(prev, h)) continue;

            const cells = [];
            let rr = r, cc = c;
            while (this._matches(this.cell(rr, cc), h)) { cells.push({ r: rr, c: cc }); rr += dr; cc += dc; }
            if (cells.length < 3) continue;

            // an all-Prism run is only a line under the PRISM pseudo-hue, so it is counted once
            const allPrism = cells.every((p) => this.grid[p.r][p.c].hue === PRISM);
            if (allPrism && h !== PRISM) continue;
            if (!allPrism && h === PRISM) continue;

            const key = `${ai}:${r},${c}:${h}:${cells.length}`;
            if (seen.has(key)) continue;
            seen.add(key);
            candidates.push({ cells, hue: h, diagonal, axis: ai, score: this._lineScore(cells, diagonal) });
          }
        }
      }
    }

    candidates.sort((a, b) => b.score - a.score || a.axis - b.axis);

    const usedPrism = new Set();
    const lines = [];
    for (const line of candidates) {
      const prisms = line.cells.filter((p) => this.grid[p.r][p.c].hue === PRISM);
      if (prisms.some((p) => usedPrism.has(`${p.r},${p.c}`))) continue;
      prisms.forEach((p) => usedPrism.add(`${p.r},${p.c}`));
      lines.push(line);
    }
    return lines;
  }

  /** Chunks orthogonally touching a cleared cell shatter too (gdd.md s4.1). */
  _chunksTouching(cleared) {
    const out = new Set();
    for (const key of cleared) {
      const [r, c] = key.split(',').map(Number);
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const cell = this.cell(r + dr, c + dc);
        if (cell && cell.hue === CHUNK) out.add(`${r + dr},${c + dc}`);
      }
    }
    return out;
  }

  /** Gravity: compact each column downward, preserving order. */
  collapse() {
    let moved = 0;
    for (let c = 0; c < this.cols; c++) {
      let write = this.rows - 1;
      for (let r = this.rows - 1; r >= 0; r--) {
        if (this.grid[r][c]) {
          if (write !== r) { this.grid[write][c] = this.grid[r][c]; this.grid[r][c] = null; moved++; }
          write--;
        }
      }
    }
    return moved;
  }

  /**
   * Resolve the board one cascade step at a time.
   *
   * Yields { step, lines, cleared, chunks, badges, score, stats } so the caller can animate
   * and sound each step separately - the cascade multiplier is only legible if the player
   * sees the steps happen one after another.
   */
  *resolve() {
    for (let step = 1; ; step++) {
      const lines = this.findLines();
      if (lines.length === 0) return;

      const cleared = new Set();
      for (const line of lines) for (const p of line.cells) cleared.add(`${p.r},${p.c}`);
      const chunks = this._chunksTouching(cleared);

      const badges = { charge: 0, mend: 0 };
      for (const key of cleared) {
        const [r, c] = key.split(',').map(Number);
        const b = this.grid[r][c]?.badge;
        if (b) badges[b]++;
      }

      const cascadeMult = Math.min(step, CAPS.CASCADE_MULT);
      const lineMult = lines.length;
      const raw = lines.reduce((s, l) => s + l.score, 0) + chunks.size * SCORE.CHUNK_SHATTER;
      const score = raw * cascadeMult * lineMult;

      const stats = {
        glungs: lines.length,
        diagonal: lines.filter((l) => l.diagonal).length,
        big: lines.filter((l) => l.cells.length >= 4).length,
        chunks: chunks.size,
      };

      // snapshot the cells before removing them, so the caller can draw the pop FX in place
      const clearedCells = [...cleared].map((key) => {
        const [r, c] = key.split(',').map(Number);
        return { r, c, cell: this.grid[r][c] };
      });
      const chunkCells = [...chunks].map((key) => {
        const [r, c] = key.split(',').map(Number);
        return { r, c, cell: this.grid[r][c] };
      });

      for (const { r, c } of clearedCells) this.grid[r][c] = null;
      for (const { r, c } of chunkCells) this.grid[r][c] = null;

      yield { step, lines, cleared: clearedCells, chunks: chunkCells, badges, score, cascadeMult, lineMult, stats };

      this.collapse();
    }
  }

  /** Debug/test helper: build a bin from rows of chars. '.' empty, 0-4 hue, P prism, C chunk. */
  static from(rows) {
    const b = new Bin(rows.length, rows[0].length);
    rows.forEach((line, r) => {
      [...line].forEach((ch, c) => {
        if (ch === '.') return;
        const hue = ch === 'P' ? PRISM : ch === 'C' ? CHUNK : Number(ch);
        b.grid[r][c] = { hue, badge: null, id: b._nextId++ };
      });
    });
    return b;
  }

  toString() {
    return this.grid
      .map((row) => row.map((c) => (!c ? '.' : c.hue === PRISM ? 'P' : c.hue === CHUNK ? 'C' : String(c.hue))).join(''))
      .join('\n');
  }
}

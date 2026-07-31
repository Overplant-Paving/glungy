/**
 * Title, how-to-play, wave banner, pause, wave clear, game over, victory.
 *
 * Every overlay draws its copy over the generated `modal-plaque` art; the plaque's central
 * face was accepted specifically because it is flat and empty, so text sits on it cleanly.
 * Entry animations ease rather than teleport (quality-bar s4).
 */
import { VIEW, LAYOUT, PALETTE, PLAQUES, CAPS } from '../tuning.js';
import { text, panel, wordmark, editionMark, commas, bar } from './text.js';
import { S } from '../state/game.js';

const ease = (k) => 1 - Math.pow(1 - Math.max(0, Math.min(1, k)), 3);

/** Breathing room between the measured face and the first pixel of type, as a fraction. */
const FACE_PAD = 0.035;

/** Used only when the plaque art is missing and plaque() falls back to a drawn panel. */
const PANEL_FACE = { x0: 0.06, y0: 0.06, x1: 0.94, y1: 0.94 };

export class Screens {
  constructor(sheets) {
    this.sheets = sheets;
    this.t = 0;
    this.enter = 0;
    this.last = null;
  }

  update(dt, state) {
    this.t += dt;
    if (state !== this.last) { this.last = state; this.enter = 0; }
    this.enter = Math.min(1, this.enter + dt * 3.2);
  }

  dim(ctx, a = 0.72) {
    ctx.save();
    ctx.fillStyle = `rgba(10,6,22,${a})`;
    ctx.fillRect(0, 0, VIEW.W, VIEW.H);
    ctx.restore();
  }

  /**
   * The safe text area inside a drawn plaque.
   *
   * Laying text out against the plaque's IMAGE box is wrong twice over: the art carries a
   * transparent glow margin, and inside that a thick decorated rim, a light seam and a
   * moulded vent lug. This used to model all of that as a flat 8.5% / 10.5% inset of the
   * image box, which was a guess and was much too small - the frame really eats ~21% of the
   * height at the top and ~18% at the bottom, so the how-to control footer was drawn across
   * the lower frame and behind the vent grille. assets.js now measures the flat face from
   * the art itself; this maps it onto the drawn rect and insets a safety margin so no glyph
   * ever touches the frame.
   */
  face(p) {
    const m = this.sheets['modal-plaque']?.anchor?.face ?? PANEL_FACE;
    const x = p.x + m.x0 * p.w;
    const y = p.y + m.y0 * p.h;
    const w = (m.x1 - m.x0) * p.w;
    const h = (m.y1 - m.y0) * p.h;
    const pad = Math.min(w, h) * FACE_PAD;
    return { x: x + pad, y: y + pad, w: w - pad * 2, h: h - pad * 2, cx: x + w / 2 };
  }

  /**
   * The generated plaque, or a plain panel if it is not loaded (loading screen only).
   * `spec` is the overlay's entry in tuning.PLAQUES - one plaque size per overlay, because
   * one size cannot hold five different blocks of copy inside the face measured above.
   */
  plaque(ctx, spec) {
    const sheet = this.sheets['modal-plaque'];
    const k = ease(this.enter);
    const { w, h } = spec;
    const x = LAYOUT.CX - w / 2;
    const y = spec.cy - h / 2 + (1 - k) * 28;
    ctx.save();
    ctx.globalAlpha = k;
    if (sheet) {
      const s = sheet.cell(1);
      ctx.drawImage(sheet.img, s.sx, s.sy, s.sw, s.sh, x, y, w, h);
    } else {
      panel(ctx, x, y, w, h, { r: 22, fill: 'rgba(44,33,72,0.96)' });
    }
    ctx.restore();
    return { x, y, w, h, k };
  }

  // ---------------------------------------------------------------- title

  title(ctx, game) {
    const scene = this.sheets['title-scene'];
    if (scene) ctx.drawImage(scene.img, 0, 0, VIEW.W, VIEW.H);
    else { ctx.fillStyle = PALETTE.plum; ctx.fillRect(0, 0, VIEW.W, VIEW.H); }

    const k = ease(this.enter);
    const bob = Math.sin(this.t * 1.6) * 6;
    wordmark(ctx, LAYOUT.CX, 236 + bob - (1 - k) * 30, 132, { t: this.t, alpha: k });
    editionMark(ctx, LAYOUT.CX, 324 + bob, 20, { alpha: k });

    text(ctx, 'Catch the glungs. Stack them. Drop them. Make three in a row.',
      LAYOUT.CX, 372, { size: 24, weight: 600, align: 'center', color: PALETTE.cream, alpha: k * 0.95 });

    if (game.best > 0) {
      text(ctx, `BEST  ${commas(game.best)}`, LAYOUT.CX, VIEW.H - 92, {
        size: 22, weight: 800, align: 'center', spacing: 2, color: PALETTE.gold, alpha: k,
      });
    }
    text(ctx, 'Press ENTER to start · H for how to play · M to mute',
      LAYOUT.CX, VIEW.H - 44, { size: 18, weight: 600, align: 'center', color: PALETTE.lilac, alpha: k });
  }

  // ---------------------------------------------------------------- how to play

  howto(ctx) {
    this.dim(ctx, 0.80);
    const p = this.plaque(ctx, PLAQUES.howto);
    const f = this.face(p);

    text(ctx, 'HOW TO PLAY', f.cx, f.y + 42, {
      size: 36, weight: 800, align: 'center', spacing: 4, color: PALETTE.volt,
    });

    const lines = [
      ['1 · CATCH', 'Glungs ride five lanes toward you. Move with ← → or A D.', 'Catching is automatic — just be in the right lane.'],
      ['2 · STACK', `The tray holds ${CAPS.TRAY}. The front glung drops next.`, 'A full tray means the next glung is fumbled.'],
      ['3 · DROP', 'Press ↓ or SPACE to drop into the column below you.', 'Lane 3 always lands in column 3.'],
      ['4 · MATCH', 'Three of a colour in a row, column OR diagonal clears.', 'Diagonals double. Chains multiply. Four-plus scores big.'],
      ['LOSE', `Miss ${CAPS.FUMBLE_LIGHTS} glungs and the shift ends.`, 'A full column just blocks — it never costs a fumble.'],
    ];
    const headX = f.x + 4;
    const bodyX = f.x + 168;
    const bodyW = f.w - 172;
    let y = f.y + 100;
    for (const [head, a, b] of lines) {
      text(ctx, head, headX, y, { size: 20, weight: 800, spacing: 1.6, color: PALETTE.gold });
      text(ctx, a, bodyX, y, { size: 19, weight: 600, color: PALETTE.cream, maxWidth: bodyW });
      // Dimmed Cream Light rather than Dusk Lilac: lilac on the plate runs at 3.9:1, under
      // the contrast the GDD's accessibility section asks for. Alpha keeps the hierarchy
      // (this is the secondary line) while staying above 5:1.
      text(ctx, b, bodyX, y + 24, { size: 18, weight: 500, color: PALETTE.cream, alpha: 0.62, maxWidth: bodyW });
      y += 58;
    }

    // The control footer belongs INSIDE the measured face. It used to be drawn at the old
    // face's bottom edge, which sat 43 px out on the plate's lower frame, half of it behind
    // the vent grille. A hairline rule separates it from the numbered steps.
    const footY = f.y + f.h - 6;
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = PALETTE.volt;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(f.x, footY - 28);
    ctx.lineTo(f.x + f.w, footY - 28);
    ctx.stroke();
    ctx.restore();

    text(ctx, 'P or ESC pause · M mute · R restart · H closes this',
      f.cx, footY, { size: 18, weight: 600, align: 'center', color: PALETTE.cream });
  }

  // ---------------------------------------------------------------- banners

  waveBanner(ctx, game) {
    const k = ease(this.enter);
    const h = 176;
    const y = VIEW.H / 2 - h / 2;
    ctx.save();
    ctx.globalAlpha = k;
    panel(ctx, 0, y, VIEW.W, h, { r: 0, fill: 'rgba(10,6,22,0.86)', stroke: null });
    ctx.strokeStyle = PALETTE.volt;
    ctx.lineWidth = 3;
    ctx.globalAlpha = k * 0.85;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(VIEW.W, y);
    ctx.moveTo(0, y + h); ctx.lineTo(VIEW.W, y + h); ctx.stroke();
    ctx.restore();

    const slide = (1 - k) * 60;
    text(ctx, game.endless ? 'ENDLESS SHIFT' : `SHIFT ${game.waveNo}`, LAYOUT.CX - slide, y + 58, {
      size: 46, weight: 800, align: 'center', spacing: 6, color: PALETTE.cream, alpha: k,
    });
    text(ctx, game.objectiveLabel, LAYOUT.CX + slide, y + 108, {
      size: 28, weight: 800, align: 'center', spacing: 2, color: PALETTE.volt, alpha: k,
    });
    text(ctx, game.objectiveHint, LAYOUT.CX, y + 144, {
      size: 18, weight: 600, align: 'center', color: PALETTE.lilac, alpha: k,
    });
  }

  waveClear(ctx, game) {
    const k = ease(this.enter);
    const p = this.plaque(ctx, PLAQUES.waveClear);
    const f = this.face(p);
    text(ctx, 'SHIFT COMPLETE', f.cx, f.y + 46, {
      size: 38, weight: 800, align: 'center', spacing: 4, color: PALETTE.gold, alpha: k,
    });
    text(ctx, game.objectiveLabel, f.cx, f.y + 84, {
      size: 20, weight: 600, align: 'center', color: PALETTE.lilac, alpha: k,
    });
    text(ctx, `+ ${commas(game.waveBonus ?? 0)}`, f.cx, f.y + 148, {
      size: 50, weight: 800, align: 'center', color: PALETTE.cream, alpha: k,
      shadow: 'rgba(255,209,102,0.5)',
    });
    text(ctx, `${game.lights} fumble ${game.lights === 1 ? 'light' : 'lights'} left`,
      f.cx, f.y + 186, { size: 18, weight: 600, align: 'center', color: PALETTE.lilac, alpha: k });
  }

  // ---------------------------------------------------------------- end states

  pause(ctx) {
    this.dim(ctx, 0.7);
    const p = this.plaque(ctx, PLAQUES.pause);
    const f = this.face(p);
    text(ctx, 'PAUSED', f.cx, f.y + 88, {
      size: 50, weight: 800, align: 'center', spacing: 6, color: PALETTE.volt,
    });
    text(ctx, 'The machine is holding. Nothing moves while you are away.',
      f.cx, f.y + 132, { size: 18, weight: 600, align: 'center', color: PALETTE.cream, alpha: 0.72, maxWidth: f.w });
  }

  summary(ctx, f, game, topY) {
    const rows = [
      ['SCORE', commas(game.score)],
      ['SHIFT REACHED', String(game.waveNo)],
      ['GLUNGS MADE', String(game.totalGlungs)],
      ['BEST CASCADE', `×${game.bestCascade}`],
      ['LONGEST STREAK', String(game.bestStreak)],
    ];
    let y = topY;
    for (const [label, value] of rows) {
      text(ctx, label, f.x + 40, y, { size: 19, weight: 600, spacing: 2, color: PALETTE.cream, alpha: 0.68 });
      text(ctx, value, f.x + f.w - 40, y, { size: 22, weight: 800, align: 'right', color: PALETTE.cream });
      y += 37;
    }
    return y;
  }

  gameOver(ctx, game) {
    this.dim(ctx, 0.78);
    const p = this.plaque(ctx, PLAQUES.end);
    const f = this.face(p);
    text(ctx, 'SHIFT OVER', f.cx, f.y + 48, {
      size: 46, weight: 800, align: 'center', spacing: 5, color: PALETTE.alarm,
    });
    text(ctx, 'Three glungs got past you. The foreman pulled the plug.',
      f.cx, f.y + 86, { size: 18, weight: 600, align: 'center', color: PALETTE.cream, alpha: 0.72, maxWidth: f.w });
    const y = this.summary(ctx, f, game, f.y + 140);
    if (game.score >= game.best && game.score > 0) {
      text(ctx, 'NEW BEST!', f.cx, y + 16, {
        size: 26, weight: 800, align: 'center', spacing: 3, color: PALETTE.gold,
        alpha: 0.65 + 0.35 * Math.abs(Math.sin(this.t * 4)),
      });
    }
  }

  victory(ctx, game) {
    this.dim(ctx, 0.78);
    const p = this.plaque(ctx, PLAQUES.end);
    const f = this.face(p);
    text(ctx, 'MACHINE MASTERED', f.cx, f.y + 48, {
      size: 42, weight: 800, align: 'center', spacing: 3, color: PALETTE.gold,
      shadow: 'rgba(255,209,102,0.55)',
    });
    text(ctx, 'Twelve shifts, start to finish. The Glungworks salutes you.',
      f.cx, f.y + 86, { size: 18, weight: 600, align: 'center', color: PALETTE.cream, maxWidth: f.w });
    this.summary(ctx, f, game, f.y + 140);
  }

  loading(ctx, done, total) {
    ctx.fillStyle = PALETTE.plum;
    ctx.fillRect(0, 0, VIEW.W, VIEW.H);
    wordmark(ctx, LAYOUT.CX, VIEW.H / 2 - 60, 100, { t: this.t });
    editionMark(ctx, LAYOUT.CX, VIEW.H / 2 - 6, 18);
    bar(ctx, LAYOUT.CX - 260, VIEW.H / 2 + 40, 520, 16, total ? done / total : 0);
    text(ctx, `Warming up the Glungworks…  ${done} / ${total}`, LAYOUT.CX, VIEW.H / 2 + 92, {
      size: 19, weight: 600, align: 'center', color: PALETTE.lilac,
    });
  }

  error(ctx, message) {
    ctx.fillStyle = PALETTE.plum;
    ctx.fillRect(0, 0, VIEW.W, VIEW.H);
    text(ctx, 'The Glungworks could not start', LAYOUT.CX, VIEW.H / 2 - 40, {
      size: 32, weight: 800, align: 'center', color: PALETTE.alarm,
    });
    text(ctx, message, LAYOUT.CX, VIEW.H / 2 + 10, {
      size: 18, weight: 600, align: 'center', color: PALETTE.cream, maxWidth: 1200,
    });
    text(ctx, 'Serve this folder over HTTP — see README.md', LAYOUT.CX, VIEW.H / 2 + 56, {
      size: 17, weight: 600, align: 'center', color: PALETTE.lilac,
    });
  }
}

export { S };

/**
 * The two side panels.
 *
 * Left: wordmark + Desktop Edition marker, score, multiplier readout, wave, objective card.
 * Right: NEXT queue with lane numbers, tray capacity gauge, fumble lights, control legend.
 *
 * Score and multiplier ease toward their targets rather than snapping (quality-bar s4:
 * no instantly-teleporting UI).
 */
import { LAYOUT, SIZES, UI_CELL, OBJ_CELL, PALETTE, CAPS, BOARD, VIEW } from '../tuning.js';
import { text, panel, bar, commas, wordmark, editionMark } from './text.js';
import { drawGlung } from './glungs.js';

export class Hud {
  constructor(sheets) {
    this.sheets = sheets;
    this.shownScore = 0;
    this.pop = 0;
  }

  update(dt, game) {
    const target = game.score;
    if (this.shownScore !== target) {
      const diff = target - this.shownScore;
      const step = Math.max(1, Math.abs(diff) * Math.min(1, dt * 9));
      this.shownScore += Math.sign(diff) * Math.min(Math.abs(diff), step);
      if (Math.abs(target - this.shownScore) < 1) this.shownScore = target;
      this.pop = Math.min(1, this.pop + dt * 4);
    } else {
      this.pop = Math.max(0, this.pop - dt * 2.4);
    }
  }

  icon(ctx, cell, x, y, size = SIZES.UI_ICON, alpha = 1) {
    const sheet = this.sheets['ui-icon-pack'];
    if (!sheet) return;
    const s = sheet.cell(cell);
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.drawImage(sheet.img, s.sx, s.sy, s.sw, s.sh, x - size / 2, y - size / 2, size, size);
    ctx.restore();
  }

  objIcon(ctx, type, x, y, size = SIZES.OBJ_ICON, alpha = 1) {
    const sheet = this.sheets['objective-icon-pack'];
    if (!sheet) return;
    const s = sheet.cell(OBJ_CELL[type] ?? 1);
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.drawImage(sheet.img, s.sx, s.sy, s.sw, s.sh, x - size / 2, y - size / 2, size, size);
    ctx.restore();
  }

  // ---------------------------------------------------------------- left

  drawLeft(ctx, game, t) {
    const P = LAYOUT.PANEL_L;
    const cx = P.x + P.w / 2;

    wordmark(ctx, cx, P.y + 44, 62, { t });
    editionMark(ctx, cx, P.y + 92, 15);

    // score
    panel(ctx, P.x, P.y + 122, P.w, 128, { r: 16 });
    this.icon(ctx, UI_CELL.SCORE, P.x + 42, P.y + 160, 32);
    text(ctx, 'SCORE', P.x + 70, P.y + 166, { size: 17, spacing: 3.2, color: PALETTE.lilac });
    const s = 1 + this.pop * 0.06;
    ctx.save();
    ctx.translate(cx, P.y + 214);
    ctx.scale(s, s);
    text(ctx, commas(this.shownScore), 0, 0, {
      size: 52, weight: 800, align: 'center', baseline: 'middle',
      color: PALETTE.cream, shadow: 'rgba(47,232,224,0.4)',
    });
    ctx.restore();

    // multiplier / streak readout
    const step = game.lastStep;
    if (step) {
      const label = step.cascadeMult > 1 ? `CASCADE ×${step.cascadeMult}` : 'GLUNG!';
      text(ctx, label, cx, P.y + 276, {
        size: 30, weight: 800, align: 'center', color: PALETTE.volt,
        shadow: 'rgba(47,232,224,0.6)',
      });
      if (step.lineMult > 1) {
        text(ctx, `×${step.lineMult} LINES`, cx, P.y + 308, {
          size: 21, weight: 700, align: 'center', color: PALETTE.gold,
        });
      }
    } else if (game.streak >= 3) {
      this.icon(ctx, UI_CELL.STREAK, cx - 78, P.y + 268, 30);
      text(ctx, `HOT STREAK ×${game.streak}`, cx + 12, P.y + 276, {
        size: 23, weight: 800, align: 'center', color: PALETTE.gold,
      });
    }

    // wave + objective
    const oy = P.y + 340;
    panel(ctx, P.x, oy, P.w, 156, { r: 16 });
    this.icon(ctx, UI_CELL.WAVE, P.x + 42, oy + 38, 30);
    text(ctx, game.endless ? 'ENDLESS SHIFT' : `SHIFT ${game.waveNo}`, P.x + 70, oy + 44, {
      size: 22, weight: 800, spacing: 2, color: PALETTE.cream,
    });

    if (game.objective) {
      this.objIcon(ctx, game.objective.type, P.x + 46, oy + 96, 44);
      text(ctx, game.objectiveLabel, P.x + 78, oy + 90, {
        size: 19, weight: 700, spacing: 1.2, color: PALETTE.cream, maxWidth: P.w - 100,
      });
      const k = game.progress / game.objective.target;
      bar(ctx, P.x + 78, oy + 104, P.w - 108, 12, k, { fg: k >= 1 ? PALETTE.gold : PALETTE.volt });
      text(ctx, `${game.progress} / ${game.objective.target}`, P.x + P.w - 30, oy + 138, {
        size: 17, weight: 700, align: 'right', color: PALETTE.lilac,
      });
    }
  }

  // ---------------------------------------------------------------- right

  drawRight(ctx, game, t) {
    const P = LAYOUT.PANEL_R;
    const cx = P.x + P.w / 2;

    // NEXT queue
    panel(ctx, P.x, P.y, P.w, 208, { r: 16 });
    text(ctx, 'NEXT UP', P.x + 26, P.y + 34, { size: 17, spacing: 3.2, color: PALETTE.lilac });
    const q = game.conveyor.queue.slice(0, 4);
    q.forEach((g, i) => {
      const y = P.y + 74 + i * 40;
      drawGlung(ctx, this.sheets, g.hue, P.x + 48, y, SIZES.GLUNG_QUEUE, {
        badge: g.badge, badgeSize: SIZES.BADGE_QUEUE, alpha: 1 - i * 0.16,
      });
      text(ctx, `LANE ${g.lane + 1}`, P.x + 86, y + 6, {
        size: 18, weight: 700, spacing: 1.6, color: PALETTE.cream, alpha: 1 - i * 0.16,
      });
    });

    // tray capacity gauge
    const ty = P.y + 232;
    panel(ctx, P.x, ty, P.w, 104, { r: 16 });
    text(ctx, 'TRAY', P.x + 26, ty + 32, { size: 17, spacing: 3.2, color: PALETTE.lilac });
    const full = game.catcher.full;
    text(ctx, `${game.catcher.tray.length} / ${CAPS.TRAY}`, P.x + P.w - 26, ty + 32, {
      size: 19, weight: 800, align: 'right', color: full ? PALETTE.alarm : PALETTE.cream,
    });
    for (let i = 0; i < CAPS.TRAY; i++) {
      const x = P.x + 30 + i * 46;
      const g = game.catcher.tray[i];
      ctx.save();
      ctx.globalAlpha = g ? 1 : 0.34;
      ctx.beginPath();
      ctx.roundRect(x, ty + 50, 38, 34, 8);
      ctx.strokeStyle = full ? PALETTE.alarm : PALETTE.slateRim;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      if (g) drawGlung(ctx, this.sheets, g.hue, x + 19, ty + 67, 30, { badge: null });
    }
    if (full) {
      text(ctx, 'TRAY FULL — DROP!', cx, ty + 100, {
        size: 17, weight: 800, align: 'center', color: PALETTE.alarm,
        alpha: 0.6 + 0.4 * Math.abs(Math.sin(t * 5)),
      });
    }

    // fumble lights
    const fy = ty + 128;
    panel(ctx, P.x, fy, P.w, 92, { r: 16 });
    text(ctx, 'FUMBLES LEFT', P.x + 26, fy + 32, { size: 17, spacing: 3.2, color: PALETTE.lilac });
    for (let i = 0; i < CAPS.FUMBLE_LIGHTS; i++) {
      const lit = i < game.lights;
      this.icon(ctx, lit ? UI_CELL.LIGHT_ON : UI_CELL.LIGHT_OFF,
        P.x + 44 + i * 52, fy + 62, SIZES.FUMBLE_LIGHT,
        lit ? 1 : 0.75);
    }

    // control legend
    const cy = fy + 116;
    text(ctx, '← →  or  A D    move', P.x + 26, cy + 4, { size: 17, weight: 600, color: PALETTE.lilac });
    text(ctx, '↓  or  SPACE    drop', P.x + 26, cy + 30, { size: 17, weight: 600, color: PALETTE.lilac });
    text(ctx, 'P  or  ESC    pause', P.x + 26, cy + 56, { size: 17, weight: 600, color: PALETTE.lilac });
    text(ctx, 'M  mute      H  help', P.x + 26, cy + 82, { size: 17, weight: 600, color: PALETTE.lilac });
  }

  /** Tutorial caption, centred under the bin. */
  drawCaption(ctx, game) {
    if (!game.caption) return;
    const k = Math.min(1, game.captionT / 0.35);
    const y = VIEW.H - 26;
    const w = Math.min(760, 24 + game.caption.length * 12);
    panel(ctx, LAYOUT.CX - w / 2, y - 34, w, 44, { r: 12, alpha: k * 0.95, fill: 'rgba(44,33,72,0.94)' });
    text(ctx, game.caption, LAYOUT.CX, y - 4, {
      size: 20, weight: 700, align: 'center', color: PALETTE.cream, alpha: k,
    });
  }
}

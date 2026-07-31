/**
 * The Glungmitt and its tray stack.
 *
 * The mitt is positioned by its CONTACT EDGE, not by the top-left of its frame: assets.js
 * measures the alpha bbox bottom of frame 0 once at load, and every draw offsets by that
 * fraction. All three mitt sheets were accepted with the contact edge at exactly y = 118 of
 * 128, so switching animation never moves the machine.
 *
 * The tray leans forward toward the player. tray[0] is the FRONT - nearest the player, next
 * to drop - and it carries the pulsing marker, so "which one drops next" is never ambiguous.
 */
import { LAYOUT, SIZES, CAPS, TIMING, PALETTE } from '../tuning.js';
import { laneX } from './scene.js';
import { frameAt, animDone } from '../assets.js';
import { drawGlung } from './glungs.js';

export class CatcherRenderer {
  constructor(sheets) {
    this.sheets = sheets;
    this.anim = 'idle';
    this.t = 0;
  }

  play(name) { this.anim = name; this.t = 0; }

  update(dt) {
    this.t += dt;
    if (this.anim !== 'idle') {
      const sheet = this.sheets[`catcher-${this.anim}`];
      const fps = this.anim === 'catch' ? TIMING.FPS.catcherCatch : TIMING.FPS.catcherDrop;
      if (!sheet || animDone(this.t, fps, sheet.frames)) this.play('idle');
    }
  }

  x(catcher) { return laneX(catcher.x, 1); }

  draw(ctx, catcher) {
    const id = `catcher-${this.anim}`;
    const sheet = this.sheets[id] ?? this.sheets['catcher-idle'];
    if (!sheet) return;

    const fps = this.anim === 'idle' ? TIMING.FPS.catcherIdle
      : this.anim === 'catch' ? TIMING.FPS.catcherCatch : TIMING.FPS.catcherDrop;
    const i = this.anim === 'idle'
      ? frameAt(this.t, fps, sheet.frames, { pingpong: true })
      : frameAt(this.t, fps, sheet.frames, { loop: false });
    const s = sheet.frame(i);

    const size = SIZES.MITT_CELL;
    const x = this.x(catcher);
    // contact edge sits on the catch line: shift up by the measured bottom fraction
    const bottomFrac = sheet.anchor?.bottomFrac ?? 1;
    const y = LAYOUT.MITT_CONTACT_Y - size * bottomFrac;

    ctx.drawImage(sheet.img, s.sx, s.sy, s.sw, s.sh, x - size / 2, y, size, size);
  }

  /**
   * Five tray slots, always drawn: filled ones hold glungs, empty ones are visible sockets.
   * That is what makes capacity "clearly communicated" rather than something the player has
   * to infer by counting.
   *
   * The row is HORIZONTAL, across the mitt's own mouth. An earlier vertical stack rose up
   * into the chute and occluded incoming glungs in the lanes above the catcher, which cost
   * the player exactly the information the game is asking them to read. Laid out sideways it
   * fits inside the mitt's existing footprint and adds no occlusion at all. Slot 0 is the
   * leftmost and is the next to drop, matching the left-to-right order of the HUD gauge.
   */
  drawTray(ctx, catcher, t) {
    const cx = this.x(catcher);
    const full = catcher.full;
    const s = SIZES.GLUNG_TRAY;
    const pitch = LAYOUT.TRAY_PITCH;
    const span = (CAPS.TRAY - 1) * pitch;
    const x0 = cx - span / 2;
    const y = LAYOUT.TRAY_Y;

    for (let i = 0; i < CAPS.TRAY; i++) {
      const x = x0 + i * pitch;
      const g = catcher.tray[i];

      if (!g) {
        ctx.save();
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.roundRect(x - s * 0.34, y - s * 0.34, s * 0.68, s * 0.68, 7);
        ctx.fillStyle = 'rgba(10,6,22,0.55)';
        ctx.fill();
        ctx.strokeStyle = full ? PALETTE.alarm : PALETTE.slateRim;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
        continue;
      }

      if (i === 0) {
        ctx.save();
        ctx.globalAlpha = 0.45 + 0.35 * Math.abs(Math.sin(t * 5));
        ctx.strokeStyle = PALETTE.volt;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(x - s * 0.56, y - s * 0.56, s * 1.12, s * 1.12, 10);
        ctx.stroke();
        ctx.restore();
      }

      drawGlung(ctx, this.sheets, g.hue, x, y, s, {
        badge: g.badge,
        badgeSize: SIZES.BADGE * 0.8,
      });
    }

    if (full) {
      ctx.save();
      ctx.globalAlpha = 0.55 + 0.45 * Math.abs(Math.sin(t * 5));
      ctx.strokeStyle = PALETTE.alarm;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(x0 - s * 0.62, y - s * 0.62, span + s * 1.24, s * 1.24, 12);
      ctx.stroke();
      ctx.restore();
    }
  }
}

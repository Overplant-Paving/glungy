/**
 * The machine: playfield backdrop, conveyor lane furniture, and the glungs travelling on it.
 *
 * The chute's perspective is computed in code (scene.js) rather than baked into art, so the
 * lane/column identity is exact and the tread scroll is real motion rather than a looping
 * texture. Conveyor contents are drawn far-to-near, which is this genre's reading of the
 * y-sort rule: the sort key is depth.
 */
import { LAYOUT, BOARD, SIZES, LANE_CELL, PALETTE, VIEW } from '../tuning.js';
import { laneX, laneY, laneScale, laneHalfWidth, depthEase } from './scene.js';
import { drawGlung, drawContactShadow } from './glungs.js';

const TREADS_PER_LANE = 7;

export class MachineRenderer {
  constructor(sheets) {
    this.sheets = sheets;
    this.scroll = 0;
  }

  update(dt, speed = 0.28) { this.scroll = (this.scroll + dt * speed) % 1; }

  drawBackdrop(ctx) {
    const rig = this.sheets['playfield-rig'];
    if (rig) ctx.drawImage(rig.img, 0, 0, VIEW.W, VIEW.H);
    else { ctx.fillStyle = PALETTE.plum; ctx.fillRect(0, 0, VIEW.W, VIEW.H); }
  }

  /** Lane rails down the dividers and tread chevrons scrolling toward the player. */
  drawLanes(ctx) {
    const sheet = this.sheets['lane-deco-pack'];
    if (!sheet) return;
    const tread = sheet.cell(LANE_CELL.TREAD);
    const rail = sheet.cell(LANE_CELL.RAIL);

    // rails on the 4 interior dividers plus the 2 outer edges
    for (let i = 0; i <= BOARD.LANES; i++) {
      for (let k = 0; k < TREADS_PER_LANE; k++) {
        const d = (k + 0.5) / TREADS_PER_LANE;
        const s = laneScale(d);
        const w = SIZES.RAIL_FAR + (SIZES.RAIL_NEAR - SIZES.RAIL_FAR) * depthEase(d);
        const h = (LAYOUT.CATCH_LINE_Y - LAYOUT.CHUTE_TOP) / TREADS_PER_LANE * 1.15;
        const half = laneHalfWidth(d);
        const x = LAYOUT.CX + (i - BOARD.LANES / 2) * ((half * 2) / BOARD.LANES);
        ctx.save();
        ctx.globalAlpha = 0.30 + 0.45 * s;
        ctx.drawImage(sheet.img, rail.sx, rail.sy, rail.sw, rail.sh,
          x - w / 2, laneY(d) - h / 2, w, h);
        ctx.restore();
      }
    }

    // scrolling treads: real motion, one chevron per step, scaled by its own depth
    for (let lane = 0; lane < BOARD.LANES; lane++) {
      for (let k = 0; k < TREADS_PER_LANE; k++) {
        const d = ((k + this.scroll) % TREADS_PER_LANE) / TREADS_PER_LANE;
        const s = laneScale(d);
        const w = SIZES.TREAD_FAR + (SIZES.TREAD_NEAR - SIZES.TREAD_FAR) * depthEase(d);
        const h = w * 0.55;
        ctx.save();
        ctx.globalAlpha = 0.16 + 0.34 * s;
        ctx.drawImage(sheet.img, tread.sx, tread.sy, tread.sw, tread.sh,
          laneX(lane, d) - w / 2, laneY(d) - h / 2, w, h);
        ctx.restore();
      }
    }
  }

  /** The bright bar the catcher sits on, plus the spotlight under its current lane. */
  drawCatchLine(ctx, catcherX, t) {
    const sheet = this.sheets['lane-deco-pack'];
    if (!sheet) return;

    const spot = sheet.cell(LANE_CELL.SPOTLIGHT);
    const sp = SIZES.SPOTLIGHT;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.78 + 0.16 * Math.sin(t * 4);   // strong enough that the mitt reads against the dark deck
    ctx.drawImage(sheet.img, spot.sx, spot.sy, spot.sw, spot.sh,
      catcherX - sp / 2, LAYOUT.CATCH_LINE_Y - sp / 2, sp, sp);
    ctx.restore();

    const bar = sheet.cell(LANE_CELL.CATCH_BAR);
    const w = SIZES.CATCH_BAR_W;
    const h = SIZES.CATCH_BAR_H;
    ctx.drawImage(sheet.img, bar.sx, bar.sy, bar.sw, bar.sh,
      LAYOUT.CX - w / 2, LAYOUT.CATCH_LINE_Y - h / 2, w, h);
  }

  /** Conveyor contents, far to near. */
  drawGlungs(ctx, conveyor) {
    const list = conveyor.active;
    // sort ascending by depth so nearer glungs paint over farther ones
    const order = list.slice().sort((a, b) => a.d - b.d);
    for (const g of order) {
      const d = Math.min(1, g.d);
      const size = SIZES.GLUNG_FAR + (SIZES.GLUNG_NEAR - SIZES.GLUNG_FAR) * depthEase(d);
      const x = laneX(g.lane, d);
      const y = laneY(d);
      drawContactShadow(ctx, x, y, size, 0.22 + 0.18 * depthEase(d));
      drawGlung(ctx, this.sheets, g.hue, x, y, size, {
        badge: g.badge,
        badgeSize: SIZES.BADGE * (size / SIZES.GLUNG_NEAR),
      });
    }
  }

  /** Depth fog: a runtime colour-grade layer, exempt from the manifest rule (quality-bar s2). */
  drawDepthFog(ctx) {
    const grad = ctx.createLinearGradient(0, LAYOUT.CHUTE_TOP, 0, LAYOUT.CATCH_LINE_Y);
    grad.addColorStop(0, 'rgba(26,16,48,0.72)');
    grad.addColorStop(0.45, 'rgba(26,16,48,0.20)');
    grad.addColorStop(1, 'rgba(26,16,48,0)');
    ctx.save();
    ctx.fillStyle = grad;
    ctx.fillRect(LAYOUT.CX - LAYOUT.CHUTE_HALF_NEAR - 30, LAYOUT.CHUTE_TOP,
      LAYOUT.CHUTE_HALF_NEAR * 2 + 60, LAYOUT.CATCH_LINE_Y - LAYOUT.CHUTE_TOP);
    ctx.restore();
  }
}

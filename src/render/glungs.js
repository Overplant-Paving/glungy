/**
 * Draws glungs and their badges from the accepted `glung-core-set` anchor sheet.
 *
 * Every crop comes from the sheet's own pipeline-meta via assets.js. Glungs are
 * CENTRE-anchored (style-bible s7's genre reading of the feet-anchor rule), so every draw
 * here is "centre at (x, y), size s" and never "top-left at (x, y)".
 */
import { GLUNG_CELL, PRISM, CHUNK, SIZES } from '../tuning.js';

/** Map a cell value (0..4 | PRISM | CHUNK) to its 1-based sheet cell index. */
export function glungCell(hue) {
  if (hue === PRISM) return GLUNG_CELL.PRISM;
  if (hue === CHUNK) return GLUNG_CELL.CHUNK;
  return GLUNG_CELL.RUBY + hue;     // cells 1..5 are the five hues in order
}

export function badgeCell(badge) {
  return badge === 'charge' ? GLUNG_CELL.CHARGE_BADGE : GLUNG_CELL.MEND_BADGE;
}

/**
 * Draw one glung centred on (x, y) at `size` px.
 * `alpha`, `scale` and `rot` drive runtime juice (spawn pop, clear flash, fumble tumble);
 * none of them change which art is used.
 */
export function drawGlung(ctx, sheets, hue, x, y, size, {
  alpha = 1, scale = 1, rot = 0, badge = null, badgeSize = SIZES.BADGE, tint = null, tintAmount = 0,
} = {}) {
  const sheet = sheets['glung-core-set'];
  if (!sheet) return;
  const s = sheet.cell(glungCell(hue));
  const w = size * scale;

  ctx.save();
  ctx.globalAlpha *= alpha;
  if (rot) { ctx.translate(x, y); ctx.rotate(rot); ctx.translate(-x, -y); }
  ctx.drawImage(sheet.img, s.sx, s.sy, s.sw, s.sh, x - w / 2, y - w / 2, w, w);

  // runtime tint layer (clear flash / danger wash) - a colour-grade pass, exempt per quality-bar s2
  if (tint && tintAmount > 0) {
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha *= tintAmount;
    ctx.fillStyle = tint;
    ctx.fillRect(x - w / 2, y - w / 2, w, w);
  }
  ctx.restore();

  if (badge) drawBadge(ctx, sheets, badge, x + w * 0.28, y - w * 0.28, badgeSize * scale, alpha);
}

export function drawBadge(ctx, sheets, badge, x, y, size, alpha = 1) {
  const sheet = sheets['glung-core-set'];
  if (!sheet) return;
  const s = sheet.cell(badgeCell(badge));
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.drawImage(sheet.img, s.sx, s.sy, s.sw, s.sh, x - size / 2, y - size / 2, size, size);
  ctx.restore();
}

/** A soft contact shadow, drawn at runtime so it follows the object instead of being baked in. */
export function drawContactShadow(ctx, x, y, size, alpha = 0.35) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = '#0A0616';
  ctx.beginPath();
  ctx.ellipse(x, y + size * 0.42, size * 0.40, size * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

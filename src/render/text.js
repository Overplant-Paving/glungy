/**
 * Every string in Glungy! is drawn here, at runtime.
 *
 * style-bible s10 forbids readable text in any generated image, so the `Glungy!` wordmark,
 * the DESKTOP EDITION marker, the score, wave numbers, objective copy, tutorial captions and
 * every button label are canvas text. Nothing in assets/ contains a letter.
 */
import { PALETTE } from '../tuning.js';

const STACK = '"Segoe UI", system-ui, -apple-system, Arial, sans-serif';

export function font(ctx, size, weight = 700, spacing = 0) {
  ctx.font = `${weight} ${size}px ${STACK}`;
  ctx.letterSpacing = `${spacing}px`;
}

export function text(ctx, str, x, y, {
  size = 20, weight = 700, color = PALETTE.cream, align = 'left', baseline = 'alphabetic',
  spacing = 0, alpha = 1, shadow = null, maxWidth = null,
} = {}) {
  ctx.save();
  font(ctx, size, weight, spacing);
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.globalAlpha *= alpha;
  if (shadow) {
    ctx.shadowColor = shadow;
    ctx.shadowBlur = size * 0.55;
  }
  ctx.fillStyle = color;
  if (maxWidth) ctx.fillText(str, x, y, maxWidth);
  else ctx.fillText(str, x, y);
  ctx.restore();
}

/** The wordmark. Always spelled exactly "Glungy!" — that spelling is a hard requirement. */
export function wordmark(ctx, x, y, size, { alpha = 1, t = 0 } = {}) {
  const str = 'Glungy!';
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  font(ctx, size, 800, size * 0.01);
  const grad = ctx.createLinearGradient(0, y - size * 0.6, 0, y + size * 0.6);
  grad.addColorStop(0, PALETTE.cream);
  grad.addColorStop(0.55, PALETTE.volt);
  grad.addColorStop(1, '#1CA9A6');

  ctx.shadowColor = 'rgba(47,232,224,0.55)';
  ctx.shadowBlur = size * 0.42 + Math.sin(t * 2) * size * 0.06;
  ctx.fillStyle = grad;
  ctx.fillText(str, x, y);

  ctx.shadowBlur = 0;
  ctx.lineWidth = Math.max(2, size * 0.035);
  ctx.strokeStyle = 'rgba(26,16,48,0.65)';
  ctx.strokeText(str, x, y);
  ctx.restore();
}

/** The visible Desktop Edition marker required by the pitch. */
export function editionMark(ctx, x, y, size = 15, { align = 'center', alpha = 1 } = {}) {
  text(ctx, 'DESKTOP EDITION', x, y, {
    size, weight: 700, spacing: size * 0.32, color: PALETTE.lilac, align, alpha,
  });
}

export function panel(ctx, x, y, w, h, { fill = 'rgba(26,16,48,0.72)', stroke = PALETTE.slateRim, r = 14, alpha = 1, lw = 2 } = {}) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
  ctx.restore();
}

export function bar(ctx, x, y, w, h, k, { bg = 'rgba(70,58,110,0.55)', fg = PALETTE.volt, r = 6 } = {}) {
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = bg; ctx.fill();
  const fw = Math.max(0, Math.min(1, k)) * w;
  if (fw > 1) {
    ctx.beginPath(); ctx.roundRect(x, y, fw, h, r); ctx.fillStyle = fg; ctx.fill();
  }
  ctx.restore();
}

export function commas(n) {
  return Math.floor(n).toLocaleString('en-US');
}

/**
 * Sheet-based FX players and the code-driven particle pool.
 *
 * Particles are exempt from the manifest rule (quality-bar s2) and are the core-verb feedback
 * required by s4. Both pools are pre-sized and reused - the hot loop allocates nothing, and
 * the particle cap is enforced by the pool itself rather than by a hopeful check.
 */
import { CAPS, TIMING, SIZES, PALETTE, HUES, PRISM, CHUNK } from '../tuning.js';
import { frameAt, animDone } from '../assets.js';

export function hueCss(hue) {
  if (hue === PRISM) return PALETTE.volt;
  if (hue === CHUNK) return PALETTE.lilac;
  return HUES[hue]?.css ?? PALETTE.cream;
}

class Fx {
  constructor() { this.alive = false; this.kind = 'pop'; this.x = 0; this.y = 0; this.t = 0; this.size = 0; this.tint = null; this.rot = 0; }
}

class Particle {
  constructor() { this.alive = false; this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.life = 0; this.max = 1; this.size = 3; this.color = '#fff'; this.grav = 900; this.spin = 0; this.rot = 0; }
}

/** A floating score/label popup. Runtime UI text + tween, not art. */
class Popup {
  constructor() { this.alive = false; this.x = 0; this.y = 0; this.t = 0; this.text = ''; this.color = ''; this.size = 26; }
}

export class FxSystem {
  constructor(sheets) {
    this.sheets = sheets;
    this.fx = Array.from({ length: CAPS.FX_POOL }, () => new Fx());
    this.parts = Array.from({ length: CAPS.PARTICLES }, () => new Particle());
    this.popups = Array.from({ length: 16 }, () => new Popup());
    this._pnext = 0;
  }

  /**
   * Retire every live effect without reallocating a pool.
   *
   * Called on restart: the pools outlive a run, so the fumble splat and "FUMBLE!" popup that
   * ended the last shift were still on screen over the new shift's wave banner.
   */
  clear() {
    for (const f of this.fx) f.alive = false;
    for (const p of this.parts) p.alive = false;
    for (const p of this.popups) p.alive = false;
  }

  /** Score popups: scale in, rise, fade. Never teleports (quality-bar s4). */
  popup(x, y, str, { color = PALETTE.cream, size = 26 } = {}) {
    let p = this.popups.find((q) => !q.alive);
    if (!p) p = this.popups.reduce((a, b) => (a.t > b.t ? a : b));
    p.alive = true; p.x = x; p.y = y; p.t = 0; p.text = str; p.color = color; p.size = size;
    return p;
  }

  spawnFx(kind, x, y, { size = null, tint = null, rot = 0 } = {}) {
    let slot = this.fx.find((f) => !f.alive);
    if (!slot) slot = this.fx.reduce((a, b) => (a.t > b.t ? a : b));   // recycle the oldest
    slot.alive = true; slot.kind = kind; slot.x = x; slot.y = y; slot.t = 0; slot.rot = rot;
    slot.tint = tint;
    slot.size = size ?? (kind === 'pop' ? SIZES.FX_POP : kind === 'cascade' ? SIZES.FX_CASCADE : SIZES.FX_FUMBLE);
    return slot;
  }

  /** Hard cap: an overflow request reuses the oldest slot rather than growing the pool. */
  spawnParticle(x, y, vx, vy, { life = 0.6, size = 4, color = PALETTE.cream, grav = 900, spin = 0 } = {}) {
    let p = null;
    for (let i = 0; i < this.parts.length; i++) {
      const k = (this._pnext + i) % this.parts.length;
      if (!this.parts[k].alive) { p = this.parts[k]; this._pnext = (k + 1) % this.parts.length; break; }
    }
    if (!p) { p = this.parts[this._pnext]; this._pnext = (this._pnext + 1) % this.parts.length; }
    p.alive = true; p.x = x; p.y = y; p.vx = vx; p.vy = vy;
    p.life = life; p.max = life; p.size = size; p.color = color; p.grav = grav;
    p.spin = spin; p.rot = 0;
    return p;
  }

  burst(x, y, color, n = 12, { speed = 260, life = 0.55, size = 5, grav = 900 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const v = speed * (0.5 + Math.random() * 0.7);
      this.spawnParticle(x, y, Math.cos(a) * v, Math.sin(a) * v - 60, {
        life: life * (0.7 + Math.random() * 0.6),
        size: size * (0.6 + Math.random() * 0.8),
        color, grav, spin: (Math.random() - 0.5) * 12,
      });
    }
  }

  confetti(x, y, n = 18) {
    const cols = [PALETTE.volt, PALETTE.cream, PALETTE.gold];
    for (let i = 0; i < n; i++) {
      this.spawnParticle(x + (Math.random() - 0.5) * 240, y, (Math.random() - 0.5) * 200,
        -180 - Math.random() * 220, {
          life: 1.2 + Math.random() * 0.7, size: 4 + Math.random() * 4,
          color: cols[i % cols.length], grav: 620, spin: (Math.random() - 0.5) * 16,
        });
    }
  }

  update(dt) {
    for (const f of this.fx) {
      if (!f.alive) continue;
      f.t += dt;
      const sheet = this.sheets[`${f.kind}-fx`];
      const fps = TIMING.FPS[f.kind] ?? 18;
      if (!sheet || animDone(f.t, fps, sheet.frames)) f.alive = false;
    }
    for (const p of this.popups) {
      if (!p.alive) continue;
      p.t += dt;
      if (p.t >= TIMING.POPUP_LIFE) p.alive = false;
    }
    for (const p of this.parts) {
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) { p.alive = false; continue; }
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
    }
  }

  draw(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const f of this.fx) {
      if (!f.alive) continue;
      const sheet = this.sheets[`${f.kind}-fx`];
      if (!sheet) continue;
      const fps = TIMING.FPS[f.kind] ?? 18;
      const s = sheet.frame(frameAt(f.t, fps, sheet.frames, { loop: false }));
      ctx.save();
      if (f.rot) { ctx.translate(f.x, f.y); ctx.rotate(f.rot); ctx.translate(-f.x, -f.y); }
      const half = f.size / 2;
      if (f.tint) {
        // tint a neutral FX sheet to the cleared glung's hue: draw the sheet, then a
        // source-atop fill. Done on a per-FX basis, still no per-frame canvas allocation.
        ctx.drawImage(sheet.img, s.sx, s.sy, s.sw, s.sh, f.x - half, f.y - half, f.size, f.size);
        ctx.globalCompositeOperation = 'source-atop';
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = f.tint;
        ctx.fillRect(f.x - half, f.y - half, f.size, f.size);
      } else {
        ctx.drawImage(sheet.img, s.sx, s.sy, s.sw, s.sh, f.x - half, f.y - half, f.size, f.size);
      }
      ctx.restore();
    }
    for (const p of this.parts) {
      if (!p.alive) continue;
      const k = Math.max(0, p.life / p.max);
      ctx.save();
      ctx.globalAlpha = Math.min(1, k * 1.4);
      ctx.fillStyle = p.color;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      const s = p.size * (0.4 + k * 0.6);
      ctx.fillRect(-s / 2, -s / 2, s, s);
      ctx.restore();
    }
    ctx.restore();

    // popups draw in normal blending so their text stays readable over bright FX
    for (const p of this.popups) {
      if (!p.alive) continue;
      const k = p.t / TIMING.POPUP_LIFE;
      const pop = k < 0.18 ? 0.55 + (k / 0.18) * 0.55 : 1.1 - (k - 0.18) * 0.12;
      ctx.save();
      ctx.globalAlpha = k < 0.7 ? 1 : Math.max(0, 1 - (k - 0.7) / 0.3);
      ctx.translate(p.x, p.y - k * 46);
      ctx.scale(pop, pop);
      ctx.font = `800 ${p.size}px "Segoe UI", system-ui, Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(3, p.size * 0.16);
      ctx.strokeStyle = 'rgba(10,6,22,0.85)';
      ctx.strokeText(p.text, 0, 0);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, 0, 0);
      ctx.restore();
    }
  }

  get liveParticles() { return this.parts.reduce((n, p) => n + (p.alive ? 1 : 0), 0); }
}

/**
 * The Glungbin: static socket layer (cached), bin contents, column highlight, drop chevron.
 *
 * The 25 sockets, the base tray and the danger rim never change, so they are rendered once
 * into a DPR-sized offscreen layer and blitted (tech-plan.md s9 layer 3). Only contents and
 * the highlight are redrawn per frame.
 */
import { LAYOUT, BOARD, SIZES, BIN_CELL, PALETTE, TIMING } from '../tuning.js';
import { colX, rowY } from './scene.js';
import { drawGlung, drawContactShadow } from './glungs.js';

export class BinRenderer {
  constructor(scene, sheets) {
    this.scene = scene;
    this.sheets = sheets;
    this.layer = null;
    this.buildLayer();
  }

  buildLayer() {
    const pad = 40;
    const layer = this.scene.makeLayer(LAYOUT.BIN_W + pad * 2, LAYOUT.BIN_H + pad * 2);
    const g = layer.ctx;
    const sheet = this.sheets['bin-socket-pack'];
    this.layerOrigin = { x: LAYOUT.BIN_LEFT - pad, y: LAYOUT.BIN_TOP - pad };
    if (!sheet) { this.layer = layer; return; }

    const socket = sheet.cell(BIN_CELL.SOCKET);
    const tray = sheet.cell(BIN_CELL.BASE_TRAY);
    const rim = sheet.cell(BIN_CELL.DANGER_RIM);
    const cell = LAYOUT.BIN_CELL;

    for (let r = 0; r < BOARD.ROWS; r++) {
      for (let c = 0; c < BOARD.COLS; c++) {
        const x = colX(c) - this.layerOrigin.x;
        const y = rowY(r) - this.layerOrigin.y;
        g.drawImage(sheet.img, socket.sx, socket.sy, socket.sw, socket.sh,
          x - cell / 2, y - cell / 2, cell, cell);
      }
    }

    // base tray runs along the floor, danger rim along the top lip
    const trayH = cell * 0.55;
    for (let c = 0; c < BOARD.COLS; c++) {
      const x = colX(c) - this.layerOrigin.x;
      g.drawImage(sheet.img, tray.sx, tray.sy, tray.sw, tray.sh,
        x - cell / 2, LAYOUT.BIN_BOTTOM - this.layerOrigin.y - trayH * 0.25, cell, trayH);
      g.drawImage(sheet.img, rim.sx, rim.sy, rim.sw, rim.sh,
        x - cell / 2, LAYOUT.BIN_TOP - this.layerOrigin.y - trayH * 0.72, cell, trayH);
    }

    this.layer = layer;
  }

  /** Re-render the cached layer after a resize changes the device scale. */
  onResize() { this.buildLayer(); }

  drawStatic(ctx) {
    if (this.layer) this.scene.drawLayer(this.layer, this.layerOrigin.x, this.layerOrigin.y);
  }

  /** Translucent column highlight + the chevron marker, showing exactly where a drop lands. */
  drawTarget(ctx, col, blocked, t) {
    const x = colX(col);
    const pulse = 0.5 + 0.5 * Math.sin(t * 6);

    ctx.save();
    ctx.globalAlpha = blocked ? 0.30 : 0.12 + pulse * 0.06;
    ctx.fillStyle = blocked ? PALETTE.alarm : PALETTE.volt;
    ctx.fillRect(x - LAYOUT.BIN_CELL / 2, LAYOUT.BIN_TOP, LAYOUT.BIN_CELL, LAYOUT.BIN_H);
    ctx.restore();

    const sheet = this.sheets['bin-socket-pack'];
    if (!sheet) return;
    const chev = sheet.cell(BIN_CELL.DROP_CHEVRON);
    const w = SIZES.DROP_CHEVRON_W;
    const h = SIZES.DROP_CHEVRON_H;
    ctx.save();
    ctx.globalAlpha = 0.75 + pulse * 0.25;
    const bob = Math.sin(t * 6) * 3;
    ctx.drawImage(sheet.img, chev.sx, chev.sy, chev.sw, chev.sh,
      x - w / 2, LAYOUT.DROP_CHEVRON_Y - h / 2 + bob, w, h);
    ctx.restore();
  }

  /**
   * Bin contents, bottom row first so nearer glungs overlap farther ones.
   * `clearing` maps "r,c" to a 0..1 flash amount during a clear step.
   */
  drawContents(ctx, bin, { clearing = null, fallT = 0 } = {}) {
    for (let r = BOARD.ROWS - 1; r >= 0; r--) {
      for (let c = 0; c < BOARD.COLS; c++) {
        const cell = bin.grid[r][c];
        if (!cell) continue;
        const x = colX(c);
        const y = rowY(r);
        const key = `${r},${c}`;
        const flash = clearing?.get(key) ?? 0;
        drawContactShadow(ctx, x, y, SIZES.GLUNG_BIN, 0.30);
        drawGlung(ctx, this.sheets, cell.hue, x, y, SIZES.GLUNG_BIN, {
          badge: cell.badge,
          scale: 1 + flash * 0.18,
          alpha: 1 - flash * 0.35,
          tint: PALETTE.cream,
          tintAmount: flash * 0.7,
        });
      }
    }
  }

}

/**
 * Boot, preload gate, rAF loop, state dispatch.
 *
 * The loop is requestAnimationFrame with a clamped delta; every motion is delta-scaled, so
 * behaviour is identical at 60 Hz and 144 Hz. Only PLAYING/RESOLVING advance simulation time -
 * every overlay passes dt = 0, so pause genuinely halts the world.
 */
import { VIEW, LAYOUT, TIMING, PALETTE, SIZES, PLAQUES, UI_CELL, CAPS, BOARD } from './tuning.js';
import { loadAll } from './assets.js';
import { Input, ButtonLayer, Announcer } from './input.js';
import { Audio } from './audio.js';
import { Game, S } from './state/game.js';
import { Scene, assertLaneColumnIdentity, assertTuningComplete, colX, rowY, laneX, laneY } from './render/scene.js';
import { MachineRenderer } from './render/machine.js';
import { BinRenderer } from './render/bin.js';
import { CatcherRenderer } from './render/catcher.js';
import { FxSystem, hueCss } from './render/fx.js';
import { Hud } from './render/hud.js';
import { Screens } from './render/screens.js';
import { text } from './render/text.js';

const canvas = document.getElementById('game');
const scene = new Scene(canvas);
const screens = new Screens({});
const announcer = new Announcer(document.getElementById('sr'));

let sheets = {};
let game = null;
let machine = null;
let binR = null;
let catcherR = null;
let fx = null;
let hud = null;
let input = null;
let audio = null;
let buttons = null;
let bootError = null;
let progress = { done: 0, total: 1 };
let hitPause = 0;   // seconds of frozen simulation remaining (rendering continues)

// ---------------------------------------------------------------- layout of the button layer

/** Position the real <button> elements in canvas space so they track the letterboxed fit. */
function layoutButtons() {
  const rect = canvas.getBoundingClientRect();
  const host = document.getElementById('ui');
  host.style.left = `${rect.left}px`;
  host.style.top = `${rect.top}px`;
  host.style.width = `${rect.width}px`;
  host.style.height = `${rect.height}px`;

  const sizeFor = (el) => { el.style.fontSize = `${Math.max(12, 16 * scene.fit)}px`; };

  const place = (action, dx, dy) => {
    const el = buttons?.buttons.get(action);
    if (!el || el.hidden) return;
    sizeFor(el);
    el.style.left = `${dx * scene.fit}px`;
    el.style.top = `${dy * scene.fit}px`;
    el.style.transform = 'translate(-50%, -50%)';
  };

  /**
   * Lay a row of buttons out CENTRED, from their measured widths.
   *
   * Hardcoded x offsets per button drift the moment a label's width changes: the victory row
   * (Continue Endless / Restart / Title) sat ~37 px left of centre because its three offsets
   * were chosen for three equal-width buttons it does not have. `dy` comes from the screen's
   * PLAQUES entry, which keeps the row clear of that plaque's bottom edge and vent lug.
   */
  const placeRow = (actions, dy, gap = 56) => {
    const els = actions.map((a) => buttons?.buttons.get(a)).filter((el) => el && !el.hidden);
    if (!els.length) return;
    for (const el of els) sizeFor(el);
    const widths = els.map((el) => el.offsetWidth / scene.fit);
    const total = widths.reduce((a, b) => a + b, 0) + gap * (els.length - 1);
    let x = VIEW.W / 2 - total / 2;
    els.forEach((el, i) => {
      el.style.left = `${(x + widths[i] / 2) * scene.fit}px`;
      el.style.top = `${dy * scene.fit}px`;
      el.style.transform = 'translate(-50%, -50%)';
      x += widths[i] + gap;
    });
  };

  const st = game?.state ?? S.LOADING;
  if (st === S.TITLE) {
    place('start', VIEW.W / 2 - 130, 466);
    place('howto', VIEW.W / 2 + 130, 466);
    place('mute', VIEW.W / 2, 530);
  } else if (st === S.HOWTO) {
    placeRow(['closeHow'], PLAQUES.howto.buttonY);
  } else if (st === S.PAUSED) {
    placeRow(['resume', 'restart', 'mute'], PLAQUES.pause.buttonY);
  } else if (st === S.GAME_OVER) {
    placeRow(['restart', 'title'], PLAQUES.end.buttonY);
  } else if (st === S.VICTORY) {
    placeRow(['endless', 'restart', 'title'], PLAQUES.end.buttonY);
  } else {
    place('pause', VIEW.W - 96, 34);
    place('mute', VIEW.W - 232, 34);
  }
}

function syncButtons() {
  if (!buttons || !game) return;
  const st = game.state;
  const sets = {
    [S.TITLE]: ['start', 'howto', 'mute'],
    [S.HOWTO]: ['closeHow'],
    [S.PAUSED]: ['resume', 'restart', 'mute'],
    [S.GAME_OVER]: ['restart', 'title'],
    [S.VICTORY]: ['endless', 'restart', 'title'],
  };
  buttons.show(sets[st] ?? ['pause', 'mute']);
  buttons.label('mute', audio?.muted ? 'Audio Off' : 'Audio On');
  layoutButtons();
}

// ---------------------------------------------------------------- actions

function startRun() {
  audio.ensure();
  fx.clear();          // no debris from the previous run bleeding over the new wave banner
  game.startRun();
  audio.setWave(1);
  audio.startMusic(1);
  audio.uiConfirm();
  announcer.say('Shift 1 started.');
}

function toTitle() {
  audio.stopMusic();
  game.state = S.TITLE;
  game.reset();
  audio.uiTick();
}

const actions = {
  start: startRun,
  restart: startRun,
  title: toTitle,
  // The how-to keeps its OWN return slot. Writing pause's `prevState` here is what soft-locked
  // the game: pause -> H -> H left prevState = PAUSED, so P then resumed PAUSED to PAUSED.
  howto: () => { game.howtoFrom = game.state; game.state = S.HOWTO; audio.ensure(); audio.uiTick(); },
  closeHow: () => { game.state = game.howtoFrom === S.HOWTO ? S.TITLE : game.howtoFrom; audio.uiTick(); },
  resume: () => { game.togglePause(); audio.uiTick(); },
  pause: () => { game.togglePause(); audio.uiTick(); },
  endless: () => { audio.ensure(); game.continueEndless(); audio.startMusic(game.waveNo); audio.uiConfirm(); },
  mute: () => { audio.ensure(); const m = audio.toggleMute(); announcer.say(m ? 'Audio muted.' : 'Audio on.'); syncButtons(); },
};

// ---------------------------------------------------------------- events -> juice

function handleEvents() {
  for (const e of game.drain()) {
    switch (e.type) {
      case 'move': audio.move(e.lane); break;

      case 'catch': {
        audio.catchGlung(e.depth);
        catcherR.play('catch');
        const x = laneX(game.catcher.lane, 1);
        fx.burst(x, LAYOUT.CATCH_LINE_Y - 10, hueCss(e.glung.hue), 7, { speed: 150, life: 0.32, size: 4 });
        break;
      }

      case 'drop': {
        audio.drop();
        catcherR.play('drop');
        // landing feedback: a puff of goo where it settles, so a drop that clears nothing
        // still feels like it landed
        fx.burst(colX(e.col), rowY(e.row), hueCss(e.glung.hue), 5,
          { speed: 120, life: 0.28, size: 3, grav: 700 });
        break;
      }

      case 'blocked': {
        audio.blocked();
        scene.addShake(4);
        fx.popup(colX(e.col), LAYOUT.BIN_TOP - 20, 'COLUMN FULL', { color: PALETTE.alarm, size: 22 });
        fx.burst(colX(e.col), LAYOUT.BIN_TOP + 12, PALETTE.alarm, 8, { speed: 170, life: 0.35, size: 4 });
        break;
      }

      case 'clear': {
        const st = e.step;
        audio.clear(st.cascadeMult, Math.max(...st.lines.map((l) => l.cells.length)),
          st.lines.some((l) => l.diagonal));
        for (const c of st.cleared) {
          const x = colX(c.c), y = rowY(c.r);
          fx.spawnFx('pop', x, y, { tint: hueCss(c.cell.hue) });
          fx.burst(x, y, hueCss(c.cell.hue), 9, { speed: 230, life: 0.5, size: 5 });
        }
        for (const c of st.chunks) {
          fx.burst(colX(c.c), rowY(c.r), PALETTE.lilac, 12, { speed: 250, life: 0.55, size: 4 });
          audio.chunkShatter();
        }
        // score popup at the centre of the cleared cells, so the payout lands where the
        // player was looking
        const cs = st.cleared;
        const px = cs.reduce((a, c) => a + colX(c.c), 0) / cs.length;
        const py = cs.reduce((a, c) => a + rowY(c.r), 0) / cs.length;
        const big = st.lines.some((l) => l.cells.length >= 4);
        fx.popup(px, py - 18, `+${st.score.toLocaleString('en-US')}`, {
          color: st.cascadeMult > 1 ? PALETTE.volt : PALETTE.cream,
          size: st.cascadeMult > 1 ? 34 : 27,
        });
        if (st.cascadeMult > 1) {
          fx.popup(LAYOUT.CX, LAYOUT.BIN_TOP - 28, `CASCADE ×${st.cascadeMult}`,
            { color: PALETTE.volt, size: 30 });
        }
        if (st.lineMult > 1) {
          fx.popup(LAYOUT.CX, LAYOUT.BIN_TOP - 62, `×${st.lineMult} LINES`,
            { color: PALETTE.gold, size: 26 });
        }
        if (st.stats.diagonal > 0) {
          fx.popup(px, py - 54, 'DIAGONAL ×2', { color: PALETTE.gold, size: 22 });
        }

        if (st.cascadeMult > 1 || st.lineMult > 1) {
          fx.spawnFx('cascade', LAYOUT.CX, LAYOUT.BIN_TOP + LAYOUT.BIN_H / 2);
          scene.addShake(Math.min(7, 2 + st.cascadeMult));
          hitPause = Math.max(hitPause, TIMING.HIT_PAUSE.big);
        } else {
          scene.addShake(2.5);
          hitPause = Math.max(hitPause, big ? TIMING.HIT_PAUSE.big : TIMING.HIT_PAUSE.clear);
        }
        announcer.say(`Glung! Score ${game.score}.`);
        break;
      }

      case 'charge': audio.charge(); break;
      case 'mend':
        audio.mend();
        fx.popup(LAYOUT.CX, LAYOUT.BIN_TOP - 28, '+1 FUMBLE LIGHT', { color: PALETTE.gold, size: 26 });
        announcer.say(`Fumble light restored. ${e.lights} left.`);
        break;
      case 'streak':
        audio.streak();
        fx.popup(LAYOUT.CX, LAYOUT.BIN_TOP - 96, `HOT STREAK ×${e.streak}`, { color: PALETTE.gold, size: 26 });
        break;

      case 'fumble': {
        audio.fumble();
        scene.addShake(7);
        fx.spawnFx('fumble', laneX(e.lane, 1), LAYOUT.CATCH_LINE_Y + 14);
        fx.burst(laneX(e.lane, 1), LAYOUT.CATCH_LINE_Y + 14, PALETTE.alarm, 14, { speed: 260, life: 0.6, size: 5 });
        fx.popup(laneX(e.lane, 1), LAYOUT.CATCH_LINE_Y - 30, 'FUMBLE!', { color: PALETTE.alarm, size: 30 });
        hitPause = Math.max(hitPause, TIMING.HIT_PAUSE.fumble);
        announcer.say(`Fumble. ${e.lights} ${e.lights === 1 ? 'light' : 'lights'} left.`);
        break;
      }

      case 'waveBanner': announcer.say(`Shift ${e.wave}. ${game.objectiveLabel}.`); break;
      case 'waveStart': audio.fanfare(true); audio.setWave(e.wave); break;

      case 'waveClear':
        audio.fanfare(true);
        fx.confetti(LAYOUT.CX, LAYOUT.BIN_TOP + 40, 26);
        announcer.say(`Shift ${e.wave} complete. Bonus ${e.bonus}.`);
        break;

      case 'gameOver':
        audio.stopMusic();
        audio.gameOver();
        scene.addShake(8);
        announcer.say(`Shift over. Final score ${e.score}, shift ${e.wave}.`);
        break;

      case 'victory':
        audio.stopMusic();
        audio.victory();
        fx.confetti(LAYOUT.CX, 200, 40);
        announcer.say(`Machine mastered! Final score ${e.score}.`);
        break;

      case 'pause': audio.stopMusic(); announcer.say('Paused.'); break;
      case 'resume': audio.startMusic(game.waveNo); announcer.say('Resumed.'); break;
      default: break;
    }
  }
}

// ---------------------------------------------------------------- input dispatch

function handleInput(dt) {
  const pressed = input.drainPressed();
  const st = game.state;

  for (const code of pressed) {
    if (code === 'KeyM') { actions.mute(); continue; }
    if (code === 'KeyH' || code === 'Slash') {
      if (st === S.HOWTO) actions.closeHow(); else actions.howto();
      continue;
    }
    if (code === 'KeyP' || code === 'Escape') {
      if (st === S.HOWTO) actions.closeHow();
      else if (st === S.PLAYING || st === S.RESOLVING || st === S.PAUSED) { game.togglePause(); syncButtons(); }
      continue;
    }
    if (code === 'KeyR') {
      if (st === S.PAUSED || st === S.GAME_OVER || st === S.VICTORY) { startRun(); syncButtons(); }
      continue;
    }
    if (code === 'Enter' || code === 'Space') {
      if (st === S.TITLE) { startRun(); syncButtons(); continue; }
      if (st === S.GAME_OVER || st === S.VICTORY) { startRun(); syncButtons(); continue; }
      if (st === S.HOWTO) { actions.closeHow(); continue; }
    }
    if ((code === 'ArrowDown' || code === 'Space') && (st === S.PLAYING || st === S.RESOLVING)) {
      game.dropGlung();
      continue;
    }
    // Movement is EDGE-triggered so a fast tap is never dropped between frames.
    if (st === S.PLAYING || st === S.RESOLVING) {
      const dir = Input.dirOf(code);
      if (dir) game.move(dir);
    }
  }

  if (st === S.PLAYING || st === S.RESOLVING) {
    const dir = input.moveRepeat(dt);      // hold-to-repeat only
    if (dir) game.move(dir);
  }
}

// ---------------------------------------------------------------- draw

function drawPlayfield(dt) {
  const ctx = scene.ctx;
  const t = screens.t;

  machine.drawBackdrop(ctx);
  machine.drawLanes(ctx);
  machine.drawDepthFog(ctx);

  binR.drawStatic(ctx);

  const clearing = new Map();
  if (game.lastStep) {
    const k = Math.max(0, Math.min(1, game.resolveT / TIMING.CLEAR_FLASH));
    for (const c of game.lastStep.cleared) clearing.set(`${c.r},${c.c}`, k);
  }
  binR.drawContents(ctx, game.bin, { clearing });

  if (game.state === S.PLAYING || game.state === S.RESOLVING || game.state === S.PAUSED) {
    binR.drawTarget(ctx, game.catcher.lane, game.bin.isFull(game.catcher.lane), t);
  }

  machine.drawGlungs(ctx, game.conveyor);
  machine.drawCatchLine(ctx, catcherR.x(game.catcher), t);
  catcherR.draw(ctx, game.catcher);
  catcherR.drawTray(ctx, game.catcher, t);

  fx.draw(ctx);

  hud.drawLeft(ctx, game, t);
  hud.drawRight(ctx, game, t);
  hud.drawCaption(ctx, game);

  // danger wash: a runtime colour-grade layer (quality-bar s2 exemption)
  if (game.danger) {
    ctx.save();
    ctx.globalAlpha = 0.10 + 0.06 * Math.abs(Math.sin(t * 4));
    ctx.fillStyle = PALETTE.alarm;
    ctx.fillRect(LAYOUT.BIN_LEFT - 8, LAYOUT.BIN_TOP - 8, LAYOUT.BIN_W + 16, LAYOUT.BIN_H + 16);
    ctx.restore();
  }
}

function draw(dt) {
  const ctx = scene.ctx;
  ctx.fillStyle = PALETTE.plum;
  ctx.fillRect(0, 0, VIEW.W, VIEW.H);

  if (bootError) { screens.error(ctx, bootError); return; }
  if (!game) { screens.loading(ctx, progress.done, progress.total); return; }

  const st = game.state;
  const shaken = scene.beginShake();

  switch (st) {
    case S.TITLE:
      screens.title(ctx, game);
      break;
    case S.HOWTO:
      if (game.howtoFrom === S.TITLE || game.howtoFrom === S.HOWTO) screens.title(ctx, game);
      else drawPlayfield(dt);
      screens.howto(ctx);
      break;
    case S.WAVE_BANNER:
      drawPlayfield(dt);
      screens.waveBanner(ctx, game);
      break;
    case S.WAVE_CLEAR:
      drawPlayfield(dt);
      screens.dim(ctx, 0.45);
      screens.waveClear(ctx, game);
      break;
    case S.PAUSED:
      drawPlayfield(dt);
      screens.pause(ctx);
      break;
    case S.GAME_OVER:
      drawPlayfield(dt);
      screens.gameOver(ctx, game);
      break;
    case S.VICTORY:
      drawPlayfield(dt);
      screens.victory(ctx, game);
      break;
    default:
      drawPlayfield(dt);
      break;
  }

  scene.endShake(shaken);

  if (window.__glungyFps) {
    text(ctx, `${window.__glungyFps.toFixed(0)} fps · ${fx?.liveParticles ?? 0}p`, 12, 22,
      { size: 15, color: PALETTE.lilac });
  }
}

// ---------------------------------------------------------------- loop

/** States where simulation time genuinely stops. Pause must halt the world; banners must not. */
const FROZEN_STATES = new Set([S.TITLE, S.HOWTO, S.PAUSED, S.GAME_OVER, S.VICTORY, S.LOADING]);

let last = performance.now();
let fpsAcc = 0;
let fpsN = 0;

function frame(now) {
  const raw = (now - last) / 1000;
  last = now;
  const dt = Math.min(TIMING.DT_CLAMP, Math.max(0, raw));

  fpsAcc += raw; fpsN++;
  if (fpsAcc >= 0.5) { window.__glungyFpsLive = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }

  screens.update(dt, game?.state ?? S.LOADING);

  if (game) {
    // Only these states truly stop time. WAVE_BANNER and WAVE_CLEAR must still advance,
    // because their own countdown timers are what dismiss them - freezing those left the
    // game stuck on the banner forever.
    const frozen = FROZEN_STATES.has(game.state);
    // Hit-pause freezes SIMULATION only; rendering keeps running, so an impact reads as
    // weight rather than as a dropped frame.
    if (hitPause > 0) hitPause = Math.max(0, hitPause - dt);
    const simDt = frozen || hitPause > 0 ? 0 : dt;
    const live = game.state === S.PLAYING || game.state === S.RESOLVING;
    handleInput(dt);
    game.update(simDt);
    handleEvents();
    machine.update(simDt, 0.24 + (game.waveNo - 1) * 0.02);
    catcherR.update(live ? simDt : 0);
    fx.update(simDt);
    hud.update(dt, game);
    scene.update(dt);
    if (game.state !== lastState) { lastState = game.state; syncButtons(); }
  }

  draw(dt);
  requestAnimationFrame(frame);
}

let lastState = null;

// ---------------------------------------------------------------- boot

window.addEventListener('resize', () => {
  scene.resize();
  binR?.onResize();
  layoutButtons();
});

async function boot() {
  try {
    assertLaneColumnIdentity();
    assertTuningComplete({ LAYOUT, SIZES, TIMING, CAPS, PLAQUES });

    const loaded = await loadAll((done, total) => { progress = { done, total }; });
    sheets = loaded.sheets;

    game = new Game(loaded.waves);
    machine = new MachineRenderer(sheets);
    binR = new BinRenderer(scene, sheets);
    catcherR = new CatcherRenderer(sheets);
    fx = new FxSystem(sheets);
    hud = new Hud(sheets);
    screens.sheets = sheets;
    audio = new Audio();
    input = new Input(window);
    buttons = new ButtonLayer(document.getElementById('ui'), actions);

    document.getElementById('boot')?.remove();
    game.state = S.TITLE;
    syncButtons();

    // AudioContext must be created from a gesture; any first interaction will do.
    const kick = () => { audio.ensure(); window.removeEventListener('pointerdown', kick); window.removeEventListener('keydown', kick); };
    window.addEventListener('pointerdown', kick);
    window.addEventListener('keydown', kick);

    window.__glungy = { game, scene, fx, sheets, S };
  } catch (err) {
    bootError = err?.message ?? String(err);
    document.getElementById('boot')?.remove();
    console.error(err);
  }
  requestAnimationFrame(frame);
}

boot();

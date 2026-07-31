/**
 * Keyboard + focusable button layer.
 *
 * Keys are tracked in a Set and read by the loop - no per-key closure is allocated per frame
 * (quality-bar s5). Arrow keys and Space call preventDefault so the page never scrolls under
 * the player.
 *
 * The on-screen buttons are real <button> elements in index.html, so Tab order, Enter/Space
 * activation and :focus-visible rings come from the platform rather than being reimplemented.
 */
import { TIMING } from './tuning.js';

const MOVE_LEFT = new Set(['ArrowLeft', 'KeyA']);
const MOVE_RIGHT = new Set(['ArrowRight', 'KeyD']);
const DROP = new Set(['ArrowDown', 'Space']);
const PAUSE = new Set(['KeyP', 'Escape']);
const CONFIRM = new Set(['Enter', 'Space']);
const SWALLOW = new Set([
  'ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space', 'KeyP', 'KeyM', 'KeyH', 'KeyR', 'Slash',
]);

export class Input {
  constructor(target = window) {
    this.down = new Set();
    this.pressed = [];        // edge-triggered codes, drained each frame
    this.repeatTimer = 0;
    this.repeatDir = 0;
    this.repeatPrimed = false;

    this._onKeyDown = (e) => {
      if (SWALLOW.has(e.code)) e.preventDefault();
      // Let the browser handle activation when a real button has focus.
      if (document.activeElement?.tagName === 'BUTTON' && CONFIRM.has(e.code)) return;
      if (e.repeat) return;
      this.down.add(e.code);
      this.pressed.push(e.code);
    };
    this._onKeyUp = (e) => {
      this.down.delete(e.code);
      if (MOVE_LEFT.has(e.code) || MOVE_RIGHT.has(e.code)) { this.repeatDir = 0; this.repeatPrimed = false; }
    };
    this._onBlur = () => { this.down.clear(); this.repeatDir = 0; };

    target.addEventListener('keydown', this._onKeyDown, { passive: false });
    target.addEventListener('keyup', this._onKeyUp);
    target.addEventListener('blur', this._onBlur);
  }

  drainPressed() { const p = this.pressed; this.pressed = []; return p; }

  anyOf(codes, list) { return list.some((c) => codes.has(c)); }

  /** Direction of a movement key, or 0. Used to turn a keydown EDGE into a step. */
  static dirOf(code) {
    if (MOVE_LEFT.has(code)) return -1;
    if (MOVE_RIGHT.has(code)) return 1;
    return 0;
  }

  /**
   * Auto-repeat ONLY. The first step of any press is driven by the keydown edge in
   * main.js, never by polling this.
   *
   * Polling held state for the first step silently drops fast taps: a keydown and keyup
   * that both land between two animation frames leave `down` empty at every poll, so the
   * press vanishes. That made rapid lane changes unreliable for a human and made the
   * headless playtest catch nothing at all.
   */
  moveRepeat(dt) {
    const left = [...MOVE_LEFT].some((c) => this.down.has(c));
    const right = [...MOVE_RIGHT].some((c) => this.down.has(c));
    const dir = (right ? 1 : 0) - (left ? 1 : 0);

    if (dir === 0) { this.repeatDir = 0; return 0; }
    if (dir !== this.repeatDir) {
      this.repeatDir = dir;
      this.repeatTimer = TIMING.KEY_REPEAT_DELAY;   // the edge already produced step one
      return 0;
    }
    this.repeatTimer -= dt;
    if (this.repeatTimer <= 0) {
      this.repeatTimer += TIMING.KEY_REPEAT_INTERVAL;
      return dir;
    }
    return 0;
  }

  dropHeld() { return [...DROP].some((c) => this.down.has(c)); }
}

export const KEYS = { MOVE_LEFT, MOVE_RIGHT, DROP, PAUSE, CONFIRM };

/**
 * Wire the HTML button layer. Buttons for screens that are not active are disabled and
 * aria-hidden, so Tab never lands on an invisible control.
 */
export class ButtonLayer {
  constructor(root, handlers) {
    this.root = root;
    this.buttons = new Map();
    for (const el of root.querySelectorAll('button[data-action]')) {
      const action = el.dataset.action;
      this.buttons.set(action, el);
      el.addEventListener('click', (e) => { e.preventDefault(); handlers[action]?.(); });
    }
  }

  /** Show exactly the buttons named in `actions`; hide and disable every other one. */
  show(actions) {
    for (const [action, el] of this.buttons) {
      const on = actions.includes(action);
      el.hidden = !on;
      el.disabled = !on;
      el.setAttribute('aria-hidden', on ? 'false' : 'true');
      el.tabIndex = on ? 0 : -1;
    }
  }

  label(action, text) {
    const el = this.buttons.get(action);
    if (el && el.textContent !== text) el.textContent = text;
  }
}

/** Screen-reader announcements for state the canvas cannot expose. */
export class Announcer {
  constructor(el) { this.el = el; this.last = ''; }
  say(text) {
    if (!this.el || text === this.last) return;
    this.last = text;
    this.el.textContent = text;
  }
}

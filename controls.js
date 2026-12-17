// Mouse & keyboard control system with accurate 1280x720 Canvas coordinate scaling

import { clamp } from './physics.js';

export const LOGICAL_WIDTH = 1280;
export const LOGICAL_HEIGHT = 720;

export class ControlManager {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.draggingPotId = null;
    this.hoveredTarget = null;
    this.hoveredHit = null;
    this.pointerPos = { x: 0, y: 0 };
    this.keysDown = new Set();
    this.lastEnterAt = 0;

    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);

    this.attach();
  }

  attach() {
    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
  }

  detach() {
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
  }

  toCanvasCoords(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 0, y: 0 };
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_WIDTH,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_HEIGHT
    };
  }

  _hitTest(x, y, state) {
    if (!state) return null;

    // 1. Potentiometers (track & wiper hitbox)
    for (const pot of state.potentiometers) {
      const halfW = pot.width / 2 + 18;
      if (Math.abs(x - pot.x) <= halfW && Math.abs(y - pot.y) <= 28) {
        return { type: 'pot', id: pot.id, obj: pot };
      }
    }

    // 2. Switches
    for (const sw of state.switches) {
      if (Math.abs(x - sw.x) <= 56 && Math.abs(y - sw.y) <= 24) {
        return { type: 'switch', id: sw.id, obj: sw };
      }
    }

    // 3. Floodgates (hover telemetry)
    for (const fg of state.floodgates || []) {
      if (Math.abs(x - fg.config.x) <= 36 && Math.abs(y - fg.config.y) <= 26) {
        return { type: 'floodgate', id: fg.config.id, obj: fg };
      }
    }

    // 4. Nodes (selectable for inspection)
    for (const node of state.nodes) {
      const dist = Math.hypot(x - node.x, y - node.y);
      if (dist <= 32) {
        return { type: 'node', id: node.id, obj: node };
      }
    }

    return null;
  }

  _potValueFromX(pot, x) {
    const left = pot.x - pot.width / 2;
    const raw = ((x - left) / pot.width) * 100;
    return clamp(Math.round(raw * 2) / 2, pot.min, pot.max);
  }

  _onPointerDown(e) {
    if (e.button !== 0) return;
    const state = this.callbacks.getGameState();
    if (!state || state.mode !== 'PLAYING') return;

    const { x, y } = this.toCanvasCoords(e.clientX, e.clientY);
    const hit = this._hitTest(x, y, state);
    if (!hit) return;

    if (hit.type === 'pot') {
      this.callbacks.selectControl(hit.id);
      if (hit.obj.lockTimer > 0) {
        this.callbacks.onLockedAttempt(hit.obj.id);
        return;
      }
      this.draggingPotId = hit.id;
      const newVal = this._potValueFromX(hit.obj, x);
      this.callbacks.setPotValue(hit.id, newVal, true);
    } else if (hit.type === 'switch') {
      this.callbacks.selectControl(hit.id);
      this.callbacks.toggleSwitch(hit.id);
    } else if (hit.type === 'node') {
      this.callbacks.selectNode(hit.id);
    }
  }

  _onPointerMove(e) {
    const state = this.callbacks.getGameState();
    if (!state || state.mode !== 'PLAYING') {
      this.canvas.style.cursor = 'default';
      return;
    }

    const { x, y } = this.toCanvasCoords(e.clientX, e.clientY);
    this.pointerPos = { x, y };

    if (this.draggingPotId) {
      const pot = state.potentiometers.find((p) => p.id === this.draggingPotId);
      if (pot && pot.lockTimer <= 0) {
        const newVal = this._potValueFromX(pot, x);
        this.callbacks.setPotValue(pot.id, newVal, false);
      } else {
        this.draggingPotId = null;
      }
      this.hoveredHit = null;
      this.canvas.style.cursor = 'ew-resize';
      return;
    }

    const hit = this._hitTest(x, y, state);
    this.hoveredTarget = hit ? hit.id : null;
    this.hoveredHit = hit;
    if (!hit) {
      this.canvas.style.cursor = 'default';
    } else if (hit.type === 'pot') {
      this.canvas.style.cursor = hit.obj.lockTimer > 0 ? 'not-allowed' : 'ew-resize';
    } else if (hit.type === 'floodgate') {
      this.canvas.style.cursor = 'help';
    } else {
      this.canvas.style.cursor = 'pointer';
    }
  }

  _onPointerUp() {
    if (this.draggingPotId) {
      this.draggingPotId = null;
      this.callbacks.onDragEnd();
    }
  }

  _onKeyDown(e) {
    const state = this.callbacks.getGameState();
    if (!state) return;

    const code = e.code;
    const key = e.key.toLowerCase();

    // Prevent browser scrolling on gameplay keys
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }

    // Ignore key-repeat for toggle/action keys to prevent accidental double-triggers
    if (code === 'Space' && !e.repeat) {
      if (state.mode === 'PLAYING') this.callbacks.pauseGame();
      else if (state.mode === 'PAUSED') this.callbacks.resumeGame();
      return;
    }

    if (code === 'Escape' && !e.repeat) {
      this.callbacks.handleEscape();
      return;
    }

    if (key === 'r' && !e.repeat) {
      if (['PLAYING', 'PAUSED', 'GAME_OVER', 'LEVEL_COMPLETE'].includes(state.mode)) {
        this.callbacks.restartLevel();
      }
      return;
    }

    if (key === 'm' && !e.repeat) {
      this.callbacks.toggleMute();
      return;
    }

    if (state.mode !== 'PLAYING') {
      if ((code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight') && !e.repeat) {
        const activeScreen = document.querySelector('.overlay-screen.active');
        if (!activeScreen) return;
        const buttons = Array.from(activeScreen.querySelectorAll('button:not(:disabled)'));
        if (buttons.length === 0) return;
        const currentIdx = buttons.indexOf(document.activeElement);
        const step = code === 'ArrowUp' || code === 'ArrowLeft' ? -1 : 1;
        const nextIdx = currentIdx === -1 ? 0 : (currentIdx + step + buttons.length) % buttons.length;
        buttons[nextIdx].focus();
      }
      return;
    }

    if ((code === 'ArrowUp' || code === 'ArrowDown' || code === 'Tab') && !e.repeat) {
      e.preventDefault();
      const dir = code === 'ArrowUp' || (code === 'Tab' && e.shiftKey) ? -1 : 1;
      this.callbacks.cycleControl(dir);
      return;
    }

    if (code === 'Enter' && !e.repeat) {
      const now = performance.now();
      if (now - this.lastEnterAt < 180) return;
      this.lastEnterAt = now;
      this.callbacks.confirmSelected();
      return;
    }

    if (!e.repeat && ['1', '2', '3', '4', '5', '6', '7'].includes(e.key)) {
      const num = Number(e.key);
      if (num <= 4) {
        this.callbacks.selectPotByIndex(num - 1);
      } else {
        this.callbacks.toggleSwitchByIndex(num - 5);
      }
      return;
    }

    if (key === 'a' || key === 'd' || code === 'ArrowLeft' || code === 'ArrowRight') {
      this.keysDown.add(code);
      if (!e.repeat) {
        const delta = (key === 'a' || code === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 0.5 : 2);
        this.callbacks.nudgeSelectedPot(delta, true);
      }
    }
  }

  _onKeyUp(e) {
    this.keysDown.delete(e.code);
  }

  updateContinuousKeyboard(dt, shiftHeld = false) {
    const state = this.callbacks.getGameState();
    if (!state || state.mode !== 'PLAYING') return;

    const left = this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft');
    const right = this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight');
    if (left === right) return;

    const speed = shiftHeld ? 14 : 42;
    const delta = (right ? 1 : -1) * speed * dt;
    this.callbacks.nudgeSelectedPot(delta, false);
  }
}

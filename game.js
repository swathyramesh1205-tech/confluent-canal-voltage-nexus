// Main game engine, state machine, Canvas renderer, and loop for Confluent Canal: Voltage Nexus

import { LEVELS, getLevelById } from './levels.js';
import {
  clamp,
  evaluateNetwork,
  computeAccuracyRatio,
  calculateLevelScore,
  computeMotorDelta
} from './physics.js';
import { AudioEngine, EffectsManager, drawAnimatedCanal } from './effects.js';
import { ControlManager, LOGICAL_WIDTH, LOGICAL_HEIGHT } from './controls.js';
import {
  loadSaveData,
  writeSaveData,
  getDefaultSaveData,
  UIManager
} from './ui.js';

const FIXED_TIMESTEP = 1 / 60;
const MAX_FRAME_DELTA = 0.05;
const MAX_ACCUMULATOR = 0.15;

class VoltageNexusGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.ctx = this.canvas.getContext('2d');

    this.saveData = loadSaveData();
    this.audio = new AudioEngine();
    this.audio.setSettings(this.saveData.settings);
    this.effects = new EffectsManager();

    this.ui = new UIManager({
      onButtonClick: () => this.audio.playClick(),
      startCampaign: () => {
        const nextId = Math.min(LEVELS.length, this.saveData.unlockedLevel || 1);
        this.startLevel(nextId);
      },
      startLevel: (id) => this.startLevel(id),
      pauseGame: () => this.pauseGame(),
      resumeGame: () => this.resumeGame(),
      restartLevel: () => this.restartLevel(),
      nextLevel: () => {
        const nextId = this.state.level.id + 1;
        if (nextId <= LEVELS.length) {
          this.startLevel(nextId);
        } else {
          this.returnToMenu();
        }
      },
      returnToMenu: () => this.returnToMenu(),
      toggleMute: () => this.toggleMute(),
      updateSettings: (partial) => this.updateSettings(partial),
      resetProgress: () => this.resetProgress()
    });

    this.controls = new ControlManager(this.canvas, {
      getGameState: () => this.state,
      selectControl: (id) => this.selectControl(id),
      selectNode: (id) => this.selectNode(id),
      setPotValue: (id, val, isInitial) => this.setPotValue(id, val, isInitial),
      nudgeSelectedPot: (delta, countMove) => this.nudgeSelectedPot(delta, countMove),
      toggleSwitch: (id) => this.toggleSwitch(id),
      cycleControl: (dir) => this.cycleControl(dir),
      selectPotByIndex: (idx) => this.selectPotByIndex(idx),
      toggleSwitchByIndex: (idx) => this.toggleSwitchByIndex(idx),
      confirmSelected: () => this.confirmSelected(),
      onLockedAttempt: (id) => this.onLockedAttempt(id),
      onDragEnd: () => {},
      pauseGame: () => this.pauseGame(),
      resumeGame: () => this.resumeGame(),
      restartLevel: () => this.restartLevel(),
      handleEscape: () => this.handleEscape(),
      toggleMute: () => this.toggleMute()
    });

    this.state = {
      mode: 'MENU', // MENU, PLAYING, PAUSED, LEVEL_COMPLETE, GAME_OVER, VICTORY
      level: getLevelById(1),
      elapsedTime: 0,
      integrity: 100,
      holdProgress: 0,
      liveScore: 0,
      projectedStars: 3,
      adjustments: 0,
      hazardHits: 0,
      accuracyAccumulator: 0,
      accuracySamples: 0,
      potentiometers: [],
      switches: [],
      nodes: [],
      floodgates: [],
      selectedControlId: 'P1',
      selectedNodeId: null,
      lastUsedControlId: 'P1',
      empCountdown: 0,
      empWarningPlayed: false,
      empLockedId: null,
      motorARpmAngle: 0,
      motorBRpmAngle: 0,
      motorAActiveSounded: false,
      motorBActiveSounded: false,
      backpressureCooldown: 0,
      lastFloodgateWarningId: null,
      tutorialStep: 0,
      snapshot: null,
      victoryBurstTimer: 0
    };

    this.ui.syncSaveUI(this.saveData);
    this.ui.setHudVisible(false);
    this.ui.openScreen('menu');

    this.lastFrameTime = performance.now();
    this.physicsAccumulator = 0;
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  // ==================== STATE TRANSITIONS ====================

  startLevel(levelId) {
    const level = getLevelById(levelId);
    this.effects.reset();
    this.controls.draggingPotId = null;
    this.physicsAccumulator = 0;

    this.state = {
      mode: 'PLAYING',
      level,
      elapsedTime: 0,
      integrity: 100,
      holdProgress: 0,
      liveScore: 0,
      projectedStars: 3,
      adjustments: 0,
      hazardHits: 0,
      accuracyAccumulator: 0,
      accuracySamples: 0,
      potentiometers: level.potentiometers.map((p) => ({
        ...p,
        lockTimer: 0
      })),
      switches: level.switches.map((s) => ({
        ...s,
        lockTimer: 0
      })),
      nodes: level.nodes.map((n) => ({ ...n })),
      floodgates: level.floodgates.map((fg) => ({
        config: fg,
        status: 'OPEN',
        remaining: fg.openDuration,
        progress: 0
      })),
      selectedControlId: level.potentiometers[0]?.id || null,
      selectedNodeId: null,
      lastUsedControlId: level.potentiometers[0]?.id || null,
      empCountdown: level.emp.enabled ? level.emp.interval : 0,
      empWarningPlayed: false,
      empLockedId: null,
      motorARpmAngle: 0,
      motorBRpmAngle: 0,
      motorAActiveSounded: false,
      motorBActiveSounded: false,
      backpressureCooldown: 0,
      lastFloodgateWarningId: null,
      tutorialStep: 0,
      snapshot: null,
      victoryBurstTimer: 0
    };

    this.state.snapshot = evaluateNetwork(this.state);
    this.ui.hideAllScreens();
    this.ui.setHudVisible(true);
    this.ui.updateHUD(this.state, this.state.snapshot);
    this.audio.playMotorActivate();
  }

  restartLevel() {
    if (!this.state.level) return;
    this.startLevel(this.state.level.id);
  }

  pauseGame() {
    if (this.state.mode !== 'PLAYING') return;
    this.state.mode = 'PAUSED';
    this.controls.draggingPotId = null;
    this.controls.keysDown.clear();
    this.audio.stopMotorHum();
    this.ui.showPause(this.state.level, this.state);
  }

  resumeGame() {
    if (this.state.mode !== 'PAUSED') return;
    this.state.mode = 'PLAYING';
    this.ui.hideAllScreens();
    this.physicsAccumulator = 0;
    this.lastFrameTime = performance.now();
  }

  returnToMenu() {
    this.state.mode = 'MENU';
    this.controls.draggingPotId = null;
    this.controls.keysDown.clear();
    this.audio.stopMotorHum();
    this.ui.setHudVisible(false);
    this.ui.syncSaveUI(this.saveData);
    this.ui.openScreen('menu');
  }

  handleEscape() {
    if (this.state.mode === 'PLAYING') {
      this.pauseGame();
    } else if (this.state.mode === 'PAUSED') {
      if (this.ui.screens.settings.classList.contains('active')) {
        this.ui.showPause(this.state.level, this.state);
      } else {
        this.resumeGame();
      }
    } else if (this.state.mode === 'MENU') {
      this.ui.openScreen('menu');
    }
  }

  // ==================== SETTINGS & SAVE DATA ====================

  toggleMute() {
    const muted = !this.saveData.settings.muted;
    this.updateSettings({ muted });
  }

  updateSettings(partial) {
    this.saveData.settings = { ...this.saveData.settings, ...partial };
    this.audio.setSettings(this.saveData.settings);
    writeSaveData(this.saveData);
    this.ui.syncSaveUI(this.saveData);
  }

  resetProgress() {
    const keepSettings = { ...this.saveData.settings };
    this.saveData = getDefaultSaveData();
    this.saveData.settings = keepSettings;
    writeSaveData(this.saveData);
    this.ui.syncSaveUI(this.saveData);
  }

  // ==================== PLAYER CONTROL ACTIONS ====================

  selectControl(id) {
    this.state.selectedControlId = id;
  }

  selectNode(nodeId) {
    this.state.selectedNodeId = this.state.selectedNodeId === nodeId ? null : nodeId;
    this.audio.playClick();
  }

  setPotValue(id, newValue, countAdjustment = false) {
    const pot = this.state.potentiometers.find((p) => p.id === id);
    if (!pot || pot.lockTimer > 0) return;

    const clamped = clamp(newValue, pot.min, pot.max);
    if (Math.abs(clamped - pot.value) < 0.01) return;

    pot.value = clamped;
    this.state.lastUsedControlId = id;
    if (countAdjustment) {
      this.state.adjustments += 1;
    }
    if (this.state.level.id === 1 && this.state.tutorialStep === 0) {
      this.state.tutorialStep = 1;
    }
    this.audio.playSliderTick(clamped);
  }

  nudgeSelectedPot(delta, countAdjustment = false) {
    let pot = this.state.potentiometers.find((p) => p.id === this.state.selectedControlId);
    if (!pot) {
      pot = this.state.potentiometers.find((p) => p.lockTimer <= 0) || this.state.potentiometers[0];
      if (pot) this.state.selectedControlId = pot.id;
    }
    if (!pot) return;
    if (pot.lockTimer > 0) {
      if (countAdjustment) this.onLockedAttempt(pot.id);
      return;
    }
    this.setPotValue(pot.id, pot.value + delta, countAdjustment);
  }

  toggleSwitch(id) {
    const sw = this.state.switches.find((s) => s.id === id);
    if (!sw) return;
    if (sw.lockTimer > 0) {
      this.onLockedAttempt(id);
      return;
    }
    sw.modeIndex = (sw.modeIndex + 1) % sw.modes.length;
    this.state.lastUsedControlId = id;
    this.state.adjustments += 1;
    this.audio.playSwitchToggle();
    this.effects.spawnSparks(sw.x, sw.y, 10, '#00f3ff', 95);
  }

  cycleControl(dir) {
    const allIds = [
      ...this.state.potentiometers.map((p) => p.id),
      ...this.state.switches.map((s) => s.id)
    ];
    if (allIds.length === 0) return;
    const idx = allIds.indexOf(this.state.selectedControlId);
    const nextIdx = (idx + dir + allIds.length) % allIds.length;
    this.state.selectedControlId = allIds[nextIdx];
    this.audio.playClick();
  }

  selectPotByIndex(idx) {
    const pot = this.state.potentiometers[idx];
    if (!pot) return;
    this.state.selectedControlId = pot.id;
    this.audio.playClick();
  }

  toggleSwitchByIndex(idx) {
    const sw = this.state.switches[idx];
    if (!sw) return;
    this.state.selectedControlId = sw.id;
    this.toggleSwitch(sw.id);
  }

  confirmSelected() {
    const sw = this.state.switches.find((s) => s.id === this.state.selectedControlId);
    if (sw) {
      this.toggleSwitch(sw.id);
    }
  }

  onLockedAttempt(id) {
    const ctrl =
      this.state.potentiometers.find((p) => p.id === id) ||
      this.state.switches.find((s) => s.id === id);
    if (ctrl) {
      this.effects.spawnSparks(ctrl.x, ctrl.y, 8, '#ff3d57', 80);
    }
    this.audio.playEmpWarning();
  }

  // ==================== MAIN UPDATE & LOOP ====================

  _loop(now) {
    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(Math.max(rawDt, 0), MAX_FRAME_DELTA);

    this.effects.update(dt);

    if (this.state.mode === 'PLAYING') {
      this.physicsAccumulator = Math.min(this.physicsAccumulator + dt, MAX_ACCUMULATOR);
      const shiftHeld =
        this.controls.keysDown.has('ShiftLeft') || this.controls.keysDown.has('ShiftRight');

      while (this.physicsAccumulator >= FIXED_TIMESTEP && this.state.mode === 'PLAYING') {
        this.controls.updateContinuousKeyboard(FIXED_TIMESTEP, shiftHeld);
        this._updatePlaying(FIXED_TIMESTEP);
        this.physicsAccumulator -= FIXED_TIMESTEP;
      }
    } else if (this.state.mode === 'VICTORY') {
      this.state.victoryBurstTimer -= dt;
      if (this.state.victoryBurstTimer <= 0) {
        this.state.victoryBurstTimer = 0.75;
        this.effects.spawnVictoryBurst(
          260 + Math.random() * 760,
          170 + Math.random() * 340
        );
      }
    }

    this._render();
    requestAnimationFrame(this._loop);
  }

  _updatePlaying(dt) {
    const st = this.state;
    const lvl = st.level;
    st.elapsedTime += dt;

    // 1. Update EMP locks and countdown
    let activeLockId = null;
    for (const p of st.potentiometers) {
      if (p.lockTimer > 0) {
        p.lockTimer = Math.max(0, p.lockTimer - dt);
        if (p.lockTimer > 0) activeLockId = p.id;
      }
    }
    for (const s of st.switches) {
      if (s.lockTimer > 0) {
        s.lockTimer = Math.max(0, s.lockTimer - dt);
        if (s.lockTimer > 0) activeLockId = s.id;
      }
    }
    st.empLockedId = activeLockId;

    if (lvl.emp.enabled) {
      st.empCountdown -= dt;
      if (!st.empWarningPlayed && st.empCountdown <= lvl.emp.warningDuration) {
        st.empWarningPlayed = true;
        this.audio.playEmpWarning();
      }
      if (st.empCountdown <= 0) {
        this._triggerEmpPulse();
        st.empCountdown = lvl.emp.interval;
        st.empWarningPlayed = false;
      }
    }

    // 2. Evaluate hydro-electric network
    const snap = evaluateNetwork(st);
    st.snapshot = snap;

    // 3. Floodgate warning audio alert
    const warnGate = st.floodgates.find((g) => g.status === 'WARNING');
    if (warnGate && st.lastFloodgateWarningId !== warnGate.config.id) {
      st.lastFloodgateWarningId = warnGate.config.id;
      this.audio.playFloodgateAlarm();
    } else if (!warnGate) {
      st.lastFloodgateWarningId = null;
    }

    // 4. Motor rotation & sparks
    const rpmA = 0.8 + (snap.motorA / Math.max(1, snap.inputVoltage)) * 9.5;
    const rpmB = 0.8 + (snap.motorB / Math.max(1, snap.inputVoltage)) * 9.5;
    st.motorARpmAngle += rpmA * dt;
    st.motorBRpmAngle += rpmB * dt;

    if (snap.motorAStatus === 'OVERCHARGE' && Math.random() < 0.25) {
      this.effects.spawnSparks(1110, 215, 3, '#ff5252', 110);
    }
    if (snap.motorBStatus === 'OVERCHARGE' && Math.random() < 0.25) {
      this.effects.spawnSparks(1110, 525, 3, '#ff5252', 110);
    }
    this.audio.updateMotorHum(true, snap.motorA, snap.motorB, snap.inputVoltage);

    // 5. Integrity & hazard penalties
    if (st.backpressureCooldown > 0) st.backpressureCooldown -= dt;

    let integrityDelta = 0;
    if (snap.motorAStatus === 'OVERCHARGE' || snap.motorBStatus === 'OVERCHARGE') {
      integrityDelta -= 13 * dt;
    } else if (snap.motorAStatus === 'UNDERVOLT' || snap.motorBStatus === 'UNDERVOLT') {
      integrityDelta -= 6 * dt;
    }

    if (snap.backpressures.length > 0) {
      integrityDelta -= 15 * dt;
      if (st.backpressureCooldown <= 0) {
        st.hazardHits += 1;
        st.backpressureCooldown = 1.4;
        this.audio.playFloodgateAlarm();
        this.effects.triggerFlash('rgba(255, 61, 87, 0.38)', 0.45);
        for (const bp of snap.backpressures) {
          const fg = st.floodgates.find((g) => g.config.id === bp.gateId);
          if (fg) this.effects.spawnSparks(fg.config.x, fg.config.y, 12, '#ff3d57', 130);
        }
      }
    }

    if (snap.allTargetsMet) {
      integrityDelta += 3.5 * dt;
      st.holdProgress += dt;
      if (lvl.id === 1) st.tutorialStep = 2;
    } else {
      st.holdProgress = Math.max(0, st.holdProgress - dt * 0.45);
      if (lvl.id === 1 && st.tutorialStep > 1) st.tutorialStep = 1;
    }

    if (lvl.allowGameOver) {
      st.integrity = clamp(st.integrity + integrityDelta, 0, 100);
    } else {
      // Tutorial keeps integrity safe >= 35%
      st.integrity = clamp(st.integrity + integrityDelta, 35, 100);
    }

    // 6. Accuracy & live projected score/stars tracking
    const acc = computeAccuracyRatio(snap, lvl);
    st.accuracyAccumulator += acc;
    st.accuracySamples += 1;
    const liveProj = calculateLevelScore(st);
    st.liveScore = liveProj.score;
    st.projectedStars = liveProj.stars;

    // 7. Check win / loss conditions
    if (st.holdProgress >= lvl.holdRequired) {
      this._completeCurrentLevel();
      return;
    }

    if (lvl.allowGameOver) {
      if (st.integrity <= 0) {
        const reason =
          snap.backpressures.length > 0
            ? 'Silted floodgate backpressure ruptured the aqueduct.'
            : snap.motorAStatus === 'OVERCHARGE' || snap.motorBStatus === 'OVERCHARGE'
            ? 'Motor overcharge cascade depleted system integrity.'
            : 'Critical motor undervoltage caused grid desynchronization.';
        this._triggerGameOver(reason);
        return;
      }

      if (lvl.timeLimit > 0 && st.elapsedTime >= lvl.timeLimit) {
        this._triggerGameOver('Grid synchronization window expired before Nexus lock-in.');
        return;
      }
    }

    this.ui.updateHUD(st, snap);
  }

  _triggerEmpPulse() {
    const st = this.state;
    const lvl = st.level;

    // Target the most recently used control (potentiometer or switch)
    let targetCtrl =
      st.potentiometers.find((p) => p.id === st.lastUsedControlId) ||
      st.switches.find((s) => s.id === st.lastUsedControlId) ||
      st.potentiometers[0];

    if (!targetCtrl) return;

    // Clear previous lock so another control stays usable
    for (const p of st.potentiometers) p.lockTimer = 0;
    for (const s of st.switches) s.lockTimer = 0;

    targetCtrl.lockTimer = lvl.emp.lockDuration;
    st.empLockedId = targetCtrl.id;

    // Release active drag if locked
    if (this.controls.draggingPotId === targetCtrl.id) {
      this.controls.draggingPotId = null;
    }

    this.effects.spawnShockwave(targetCtrl.x, targetCtrl.y, '#00f3ff', 520);
    this.effects.spawnSparks(targetCtrl.x, targetCtrl.y, 24, '#7df9ff', 190);
    this.effects.triggerFlash('rgba(0, 243, 255, 0.32)', 0.45);
    this.effects.triggerShake(7, 0.35);
    this.audio.playEmpPulse();
  }

  _completeCurrentLevel() {
    const st = this.state;
    const lvl = st.level;
    const results = calculateLevelScore(st);

    const prev = this.saveData.levels[lvl.id] || {
      completed: false,
      bestScore: 0,
      stars: 0,
      bestTime: 0,
      bestAccuracy: 0
    };

    const bestScore = Math.max(prev.bestScore || 0, results.score);
    const bestStars = Math.max(prev.stars || 0, results.stars);
    const bestAccuracy = Math.max(prev.bestAccuracy || 0, results.accuracyPct);
    const bestTime =
      prev.bestTime && prev.bestTime > 0
        ? Math.min(prev.bestTime, results.elapsedTime)
        : results.elapsedTime;

    this.saveData.levels[lvl.id] = {
      completed: true,
      bestScore,
      stars: bestStars,
      bestTime,
      bestAccuracy
    };

    if (lvl.id >= this.saveData.unlockedLevel && lvl.id < LEVELS.length) {
      this.saveData.unlockedLevel = lvl.id + 1;
    }
    writeSaveData(this.saveData);
    this.ui.syncSaveUI(this.saveData);

    this.controls.draggingPotId = null;
    this.controls.keysDown.clear();
    this.audio.stopMotorHum();

    if (lvl.id === LEVELS.length) {
      st.mode = 'VICTORY';
      st.victoryBurstTimer = 0.2;
      this.effects.spawnVictoryBurst(640, 360);
      this.effects.triggerFlash('rgba(0, 230, 118, 0.36)', 0.7);
      this.audio.playVictory();
      this.ui.showVictory(results, this.saveData);
    } else {
      st.mode = 'LEVEL_COMPLETE';
      this.effects.spawnVictoryBurst(640, 360);
      this.effects.triggerFlash('rgba(0, 230, 118, 0.32)', 0.6);
      this.audio.playLevelComplete();
      this.ui.showLevelComplete(lvl, results, bestScore, lvl.id < LEVELS.length);
    }
  }

  _triggerGameOver(reason) {
    this.state.mode = 'GAME_OVER';
    this.controls.draggingPotId = null;
    this.controls.keysDown.clear();
    this.audio.stopMotorHum();
    this.effects.triggerShake(9, 0.45);
    this.effects.triggerFlash('rgba(255, 61, 87, 0.5)', 0.65);
    this.audio.playGameOver();
    this.ui.showGameOver(this.state.level, reason, this.state.elapsedTime);
  }

  // ==================== CANVAS RENDERER ====================

  _render() {
    const ctx = this.ctx;
    ctx.save();
    ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Background gradient & cyber grid
    this._drawBackground(ctx);

    if (this.state.mode === 'MENU') {
      this._drawMenuBackdrop(ctx);
      ctx.restore();
      return;
    }

    const shake = this.effects.getShakeOffset(this.saveData.settings.screenShake);
    ctx.translate(shake.x, shake.y);

    const st = this.state;
    const snap = st.snapshot || evaluateNetwork(st);

    this._drawCanals(ctx, st, snap);
    this._drawNodes(ctx, st, snap);
    this._drawFloodgates(ctx, st, snap);
    this._drawSwitches(ctx, st);
    this._drawPotentiometers(ctx, st, snap);
    this._drawMotors(ctx, st, snap);
    this._drawSourceReservoir(ctx, st, snap);
    this._drawEmpWarningReticle(ctx, st);
    this._drawNodeInspector(ctx, st, snap);
    this._drawTutorialOverlay(ctx, st);
    this._drawHoverTooltip(ctx, st, snap);
    this.effects.render(ctx);

    ctx.restore();
  }

  _drawBackground(ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
    grad.addColorStop(0, '#040a18');
    grad.addColorStop(0.5, '#07142b');
    grad.addColorStop(1, '#040916');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Technical grid
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 175, 255, 0.06)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= LOGICAL_WIDTH; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, LOGICAL_HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y <= LOGICAL_HEIGHT; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(LOGICAL_WIDTH, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawMenuBackdrop(ctx) {
    const t = this.effects.ambientTime;
    const demoPaths = [
      [{ x: 60, y: 200 }, { x: 340, y: 200 }, { x: 520, y: 360 }, { x: 840, y: 360 }, { x: 1220, y: 210 }],
      [{ x: 60, y: 520 }, { x: 340, y: 520 }, { x: 520, y: 360 }, { x: 840, y: 360 }, { x: 1220, y: 510 }],
      [{ x: 220, y: 120 }, { x: 640, y: 120 }, { x: 1060, y: 260 }],
      [{ x: 220, y: 600 }, { x: 640, y: 600 }, { x: 1060, y: 460 }]
    ];

    demoPaths.forEach((pts, idx) => {
      drawAnimatedCanal(ctx, pts, {
        voltage: 60 + Math.sin(t + idx) * 20,
        maxVoltage: 100,
        time: t,
        width: idx < 2 ? 22 : 14,
        highlight: true
      });
    });

    // Pulsing circuit nodes
    const nodes = [
      { x: 340, y: 200 },
      { x: 340, y: 520 },
      { x: 520, y: 360 },
      { x: 840, y: 360 }
    ];
    for (const n of nodes) {
      const r = 14 + Math.sin(t * 2.5) * 2.5;
      ctx.save();
      ctx.fillStyle = '#071b3d';
      ctx.strokeStyle = '#00f3ff';
      ctx.lineWidth = 2.5;
      ctx.shadowColor = '#00f3ff';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawCanals(ctx, st, snap) {
    const t = this.effects.ambientTime;
    const topo = st.level.topology;
    const maxV = Math.max(100, snap.inputVoltage);

    const motorA = { x: 1110, y: 215 };
    const motorB = { x: 1110, y: 525 };

    if (topo === 'single') {
      const p1 = st.potentiometers[0];
      drawAnimatedCanal(
        ctx,
        [{ x: 135, y: 375 }, { x: p1.x - p1.width / 2, y: 375 }],
        { voltage: snap.inputVoltage, maxVoltage: maxV, time: t, width: 26, highlight: true }
      );
      drawAnimatedCanal(
        ctx,
        [{ x: p1.x + p1.width / 2, y: 355 }, { x: 760, y: 215 }, motorA],
        { voltage: snap.motorA, maxVoltage: maxV, time: t, width: 20 }
      );
      drawAnimatedCanal(
        ctx,
        [{ x: p1.x + p1.width / 2, y: 395 }, { x: 760, y: 525 }, motorB],
        { voltage: snap.motorB, maxVoltage: maxV, time: t, width: 20 }
      );
      return;
    }

    if (topo === 'dual_parallel') {
      const p1 = st.potentiometers[0];
      const p2 = st.potentiometers[1];

      // Source to P1 & P2
      drawAnimatedCanal(
        ctx,
        [{ x: 140, y: 375 }, { x: 235, y: 255 }, { x: p1.x - p1.width / 2, y: 255 }],
        { voltage: snap.flows.primaryIn, maxVoltage: maxV, time: t, width: 20 }
      );
      drawAnimatedCanal(
        ctx,
        [{ x: 140, y: 375 }, { x: 235, y: 495 }, { x: p2.x - p2.width / 2, y: 495 }],
        { voltage: snap.flows.auxIn, maxVoltage: maxV, time: t, width: 16 }
      );

      // P1 outputs to Motors
      drawAnimatedCanal(
        ctx,
        [{ x: p1.x + p1.width / 2, y: 245 }, { x: 900, y: 225 }, motorA],
        { voltage: snap.flows.p1ToA, maxVoltage: maxV, time: t, width: 18 }
      );
      drawAnimatedCanal(
        ctx,
        [{ x: p1.x + p1.width / 2, y: 265 }, { x: 740, y: 375 }, { x: 940, y: 495 }, motorB],
        { voltage: snap.flows.p1ToB, maxVoltage: maxV, time: t, width: 16 }
      );

      // P2 outputs to Motors
      drawAnimatedCanal(
        ctx,
        [{ x: p2.x + p2.width / 2, y: 485 }, { x: 740, y: 375 }, { x: 940, y: 245 }, motorA],
        { voltage: snap.flows.p2ToA, maxVoltage: maxV, time: t, width: 14 }
      );
      drawAnimatedCanal(
        ctx,
        [{ x: p2.x + p2.width / 2, y: 505 }, { x: 900, y: 515 }, motorB],
        { voltage: snap.flows.p2ToB, maxVoltage: maxV, time: t, width: 16 }
      );
      return;
    }

    // Braided 3-node / Nexus 4-node
    const p1 = st.potentiometers[0];
    const p2 = st.potentiometers[1];
    const p3 = st.potentiometers[2];
    const alphaNode = st.nodes.find((n) => n.id === 'ALPHA');
    const betaNode = st.nodes.find((n) => n.id === 'BETA');
    const gammaNode = st.nodes.find((n) => n.id === 'GAMMA');

    const fgNorth = st.floodgates.find((g) => g.config.route === 'alphaDirect');
    const fgSouth = st.floodgates.find((g) => g.config.route === 'gammaDirect');
    const fgCenter = st.floodgates.find((g) => g.config.route === 'betaOut');

    const northBypass = fgNorth && st.switches.find((s) => s.id === fgNorth.config.bypassSwitchId)?.modeIndex === 1;
    const southBypass = fgSouth && st.switches.find((s) => s.id === fgSouth.config.bypassSwitchId)?.modeIndex === 1;
    const centerBypass = fgCenter && st.switches.find((s) => s.id === fgCenter.config.bypassSwitchId)?.modeIndex === 1;

    // Intake -> P1 -> Alpha & Gamma
    drawAnimatedCanal(
      ctx,
      [{ x: 135, y: 375 }, { x: p1.x - p1.width / 2, y: 375 }],
      { voltage: snap.inputVoltage, maxVoltage: maxV, time: t, width: 24, highlight: true }
    );
    drawAnimatedCanal(
      ctx,
      [{ x: p1.x + p1.width / 2, y: 365 }, { x: 405, y: 205 }, alphaNode],
      { voltage: snap.flows.toAlpha, maxVoltage: maxV, time: t, width: 18 }
    );
    drawAnimatedCanal(
      ctx,
      [{ x: p1.x + p1.width / 2, y: 385 }, { x: 405, y: 545 }, gammaNode],
      { voltage: snap.flows.toGamma, maxVoltage: maxV, time: t, width: 18 }
    );

    // Alpha -> P2 & Gamma -> P3
    drawAnimatedCanal(ctx, [alphaNode, { x: p2.x - p2.width / 2, y: p2.y }], {
      voltage: snap.flows.toAlpha,
      maxVoltage: maxV,
      time: t,
      width: 16
    });
    drawAnimatedCanal(ctx, [gammaNode, { x: p3.x - p3.width / 2, y: p3.y }], {
      voltage: snap.flows.toGamma,
      maxVoltage: maxV,
      time: t,
      width: 16
    });

    // P2 & P3 -> Beta Confluence
    drawAnimatedCanal(
      ctx,
      [{ x: p2.x + p2.width / 2, y: p2.y + 12 }, { x: betaNode.x, y: p2.y + 52 }, betaNode],
      { voltage: snap.flows.alphaToBeta, maxVoltage: maxV, time: t, width: 14 }
    );
    drawAnimatedCanal(
      ctx,
      [{ x: p3.x + p3.width / 2, y: p3.y - 12 }, { x: betaNode.x, y: p3.y - 52 }, betaNode],
      { voltage: snap.flows.gammaToBeta, maxVoltage: maxV, time: t, width: 14 }
    );

    // Alpha Direct -> Motor A (with floodgate/bypass)
    const northBlocked = fgNorth && fgNorth.status === 'SILTED' && !northBypass && snap.flows.alphaDirect > 15;
    drawAnimatedCanal(
      ctx,
      [{ x: p2.x + p2.width / 2, y: p2.y }, { x: 940, y: 205 }, motorA],
      {
        voltage: snap.flows.alphaDirect,
        maxVoltage: maxV,
        time: t,
        width: 18,
        blocked: northBlocked
      }
    );
    if (northBypass && fgNorth) {
      drawAnimatedCanal(
        ctx,
        [{ x: 750, y: 205 }, { x: 810, y: 148 }, { x: 940, y: 148 }, motorA],
        { voltage: snap.flows.alphaDirect, maxVoltage: maxV, time: t, width: 14, bypassed: true }
      );
    }

    // Gamma Direct -> Motor B (with floodgate/bypass)
    const southBlocked = fgSouth && fgSouth.status === 'SILTED' && !southBypass && snap.flows.gammaDirect > 15;
    drawAnimatedCanal(
      ctx,
      [{ x: p3.x + p3.width / 2, y: p3.y }, { x: 940, y: 545 }, motorB],
      {
        voltage: snap.flows.gammaDirect,
        maxVoltage: maxV,
        time: t,
        width: 18,
        blocked: southBlocked
      }
    );
    if (southBypass && fgSouth) {
      drawAnimatedCanal(
        ctx,
        [{ x: 750, y: 545 }, { x: 810, y: 605 }, { x: 940, y: 605 }, motorB],
        { voltage: snap.flows.gammaDirect, maxVoltage: maxV, time: t, width: 14, bypassed: true }
      );
    }

    // Beta Confluence -> Motor A & Motor B
    const betaBlocked = fgCenter && fgCenter.status === 'SILTED' && !centerBypass && (snap.nodeVoltages.BETA || 0) > 15;
    const betaStartX = topo === 'nexus_4node' ? 805 : betaNode.x + 22;
    drawAnimatedCanal(
      ctx,
      [betaNode, { x: betaStartX, y: 375 }, { x: 950, y: 310 }, motorA],
      {
        voltage: snap.flows.betaToA,
        maxVoltage: maxV,
        time: t,
        width: 14,
        blocked: betaBlocked,
        bypassed: centerBypass
      }
    );
    drawAnimatedCanal(
      ctx,
      [betaNode, { x: betaStartX, y: 375 }, { x: 950, y: 440 }, motorB],
      {
        voltage: snap.flows.betaToB,
        maxVoltage: maxV,
        time: t,
        width: 14,
        blocked: betaBlocked,
        bypassed: centerBypass
      }
    );
  }

  _drawSourceReservoir(ctx, st, snap) {
    const x = 105;
    const y = 375;
    const t = this.effects.ambientTime;

    ctx.save();
    ctx.fillStyle = '#071b3c';
    ctx.strokeStyle = '#00f3ff';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#00f3ff';
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(x, y, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner hydro rotor
    ctx.translate(x, y);
    ctx.rotate(t * 2.2);
    ctx.strokeStyle = '#8efaff';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(24, 0);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8fb3d9';
    ctx.font = '700 11px Segoe UI, sans-serif';
    ctx.fillText('HYDRO INTAKE', x, y - 54);
    ctx.fillStyle = '#00f3ff';
    ctx.font = '800 16px Segoe UI, sans-serif';
    ctx.fillText(`${snap.inputVoltage.toFixed(1)}V`, x, y + 64);

    // Surge oscilloscope preview for levels with oscillating input voltage
    const surge = st.level.inputSurge;
    if (surge && surge.amplitude > 0) {
      const boxW = 112;
      const boxH = 44;
      const bx = x - boxW / 2;
      const by = y + 76;

      ctx.fillStyle = 'rgba(5, 16, 40, 0.9)';
      ctx.strokeStyle = 'rgba(0, 243, 255, 0.35)';
      ctx.lineWidth = 1.2;
      this._roundRect(ctx, bx, by, boxW, boxH, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#8fb3d9';
      ctx.font = '700 9px Segoe UI, sans-serif';
      ctx.fillText(`SURGE ±${surge.amplitude}V`, x, by + 11);

      const midY = by + 28;
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.moveTo(bx + 8, midY);
      ctx.lineTo(bx + boxW - 8, midY);
      ctx.stroke();

      ctx.strokeStyle = '#00f3ff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      const spanW = boxW - 16;
      for (let i = 0; i <= 28; i++) {
        const frac = i / 28;
        const px = bx + 8 + frac * spanW;
        const phase = ((st.elapsedTime + frac * surge.period) / surge.period) * Math.PI * 2;
        const py = midY - Math.sin(phase) * 9;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      const nowPhase = (st.elapsedTime / surge.period) * Math.PI * 2;
      const dotY = midY - Math.sin(nowPhase) * 9;
      ctx.fillStyle = '#ffd54f';
      ctx.beginPath();
      ctx.arc(bx + 8, dotY, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawNodes(ctx, st, snap) {
    for (const node of st.nodes) {
      if (node.type === 'source') continue;

      const v = snap.nodeVoltages[node.id];
      const status = snap.nodeStatuses[node.id];
      const isSelected = st.selectedNodeId === node.id;
      const cb = Boolean(this.saveData.settings.colorblindMode);

      let stroke = '#2979ff';
      if (status) {
        stroke = status.ok ? (cb ? '#5cf2ff' : '#00e676') : '#ffab00';
      }

      ctx.save();
      ctx.fillStyle = '#081838';
      ctx.strokeStyle = isSelected ? '#ffffff' : stroke;
      ctx.lineWidth = isSelected ? 3.5 : 2.5;
      ctx.shadowColor = stroke;
      ctx.shadowBlur = isSelected ? 18 : 10;
      ctx.beginPath();
      ctx.arc(node.x, node.y, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#eaf6ff';
      ctx.font = '700 11px Segoe UI, sans-serif';
      ctx.fillText(node.label.toUpperCase(), node.x, node.y - 32);

      if (typeof v === 'number') {
        ctx.fillStyle = stroke;
        ctx.font = '800 12px Segoe UI, sans-serif';
        ctx.fillText(`${v.toFixed(0)}V`, node.x, node.y + 4);
      } else {
        ctx.fillStyle = '#7df9ff';
        ctx.font = '800 11px Segoe UI, sans-serif';
        ctx.fillText(node.id, node.x, node.y + 4);
      }

      if (status && (isSelected || this.saveData.settings.showHints)) {
        ctx.fillStyle = status.ok ? '#8efac3' : '#ffd180';
        ctx.font = '600 10px Segoe UI, sans-serif';
        const badge = cb ? (status.ok ? '✓ ' : '! ') : '';
        ctx.fillText(`${badge}[${status.min}–${status.max}V]`, node.x, node.y + 39);
      }
      ctx.restore();
    }
  }

  _drawPotentiometers(ctx, st, snap) {
    for (const pot of st.potentiometers) {
      const left = pot.x - pot.width / 2;
      const right = pot.x + pot.width / 2;
      const wiperX = left + (pot.value / 100) * pot.width;
      const isSelected = st.selectedControlId === pot.id;
      const isLocked = pot.lockTimer > 0;
      const isEmpWarn =
        st.level.emp.enabled &&
        st.empCountdown <= st.level.emp.warningDuration &&
        st.lastUsedControlId === pot.id;

      ctx.save();

      // Housing plate
      const boxW = pot.width + 36;
      const boxH = 54;
      ctx.fillStyle = isLocked ? 'rgba(62, 14, 28, 0.92)' : 'rgba(8, 23, 52, 0.92)';
      ctx.strokeStyle = isLocked
        ? '#ff3d57'
        : isEmpWarn
        ? '#ffab00'
        : isSelected
        ? '#00f3ff'
        : 'rgba(41, 121, 255, 0.55)';
      ctx.lineWidth = isSelected || isLocked ? 2.5 : 1.5;
      if (isSelected || isLocked || isEmpWarn) {
        ctx.shadowColor = isLocked ? '#ff3d57' : isEmpWarn ? '#ffab00' : '#00f3ff';
        ctx.shadowBlur = 14;
      }

      this._roundRect(ctx, pot.x - boxW / 2, pot.y - boxH / 2, boxW, boxH, 10);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Label above
      ctx.textAlign = 'center';
      ctx.fillStyle = isSelected ? '#00f3ff' : '#9cc8f0';
      ctx.font = '700 11px Segoe UI, sans-serif';
      ctx.fillText(`${pot.shortLabel}: ${pot.label}`, pot.x, pot.y - 34);

      // Track background
      ctx.fillStyle = '#030b1a';
      this._roundRect(ctx, left, pot.y - 5, pot.width, 10, 5);
      ctx.fill();

      // Active fill from min to wiper
      const grad = ctx.createLinearGradient(left, 0, right, 0);
      grad.addColorStop(0, '#2979ff');
      grad.addColorStop(1, '#00f3ff');
      ctx.fillStyle = isLocked ? '#ff5252' : grad;
      this._roundRect(ctx, left, pot.y - 5, Math.max(8, wiperX - left), 10, 5);
      ctx.fill();

      // Min / Max limit ticks
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.5;
      const minX = left + (pot.min / 100) * pot.width;
      const maxX = left + (pot.max / 100) * pot.width;
      ctx.beginPath();
      ctx.moveTo(minX, pot.y - 10);
      ctx.lineTo(minX, pot.y + 10);
      ctx.moveTo(maxX, pot.y - 10);
      ctx.lineTo(maxX, pot.y + 10);
      ctx.stroke();

      // Wiper contact knob
      ctx.fillStyle = isLocked ? '#ff8a80' : '#ffffff';
      ctx.strokeStyle = isLocked ? '#ff3d57' : '#00f3ff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(wiperX, pot.y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Value readout inside bottom of plate
      ctx.fillStyle = '#eaf6ff';
      ctx.font = '700 11px Segoe UI, sans-serif';
      ctx.fillText(`${pot.value.toFixed(1)}%`, pot.x, pot.y + 21);

      if (isLocked) {
        ctx.fillStyle = '#ff6e82';
        ctx.font = '800 11px Segoe UI, sans-serif';
        ctx.fillText(`⚡ EMP LOCKED (${pot.lockTimer.toFixed(1)}s)`, pot.x, pot.y + 39);
      } else if (pot.id === 'P1' && st.level.topology === 'single') {
        ctx.fillStyle = '#7df9ff';
        ctx.font = '600 10px Segoe UI, sans-serif';
        ctx.fillText(
          `Split: A ${snap.motorA.toFixed(1)}V  |  B ${snap.motorB.toFixed(1)}V`,
          pot.x,
          pot.y + 39
        );
      }

      ctx.restore();
    }
  }

  _drawSwitches(ctx, st) {
    for (const sw of st.switches) {
      const isSelected = st.selectedControlId === sw.id;
      const isLocked = sw.lockTimer > 0;
      const activeMode = sw.modes[sw.modeIndex];
      const isBypass = sw.modeIndex > 0;

      ctx.save();
      ctx.fillStyle = isLocked
        ? 'rgba(65, 16, 28, 0.92)'
        : isBypass
        ? 'rgba(10, 48, 38, 0.92)'
        : 'rgba(10, 27, 60, 0.92)';
      ctx.strokeStyle = isLocked
        ? '#ff3d57'
        : isSelected
        ? '#00f3ff'
        : isBypass
        ? '#00e676'
        : '#3d8bff';
      ctx.lineWidth = isSelected ? 2.5 : 1.5;
      if (isSelected || isBypass || isLocked) {
        ctx.shadowColor = isLocked ? '#ff3d57' : isBypass ? '#00e676' : '#00f3ff';
        ctx.shadowBlur = 12;
      }

      this._roundRect(ctx, sw.x - 56, sw.y - 22, 112, 44, 8);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      ctx.textAlign = 'center';
      ctx.fillStyle = '#9cc8f0';
      ctx.font = '700 10px Segoe UI, sans-serif';
      ctx.fillText(`${sw.id}: ${sw.label}`, sw.x, sw.y - 6);

      ctx.fillStyle = isLocked ? '#ff8a9b' : isBypass ? '#69f0ae' : '#ffffff';
      ctx.font = '800 11px Segoe UI, sans-serif';
      ctx.fillText(
        isLocked ? `LOCKED ${sw.lockTimer.toFixed(1)}s` : activeMode,
        sw.x,
        sw.y + 12
      );
      ctx.restore();
    }
  }

  _drawFloodgates(ctx, st) {
    for (const fg of st.floodgates) {
      const { x, y, label, bypassSwitchId } = fg.config;
      const sw = st.switches.find((s) => s.id === bypassSwitchId);
      const bypassed = sw?.modeIndex === 1;

      const color =
        fg.status === 'SILTED'
          ? bypassed
            ? '#00e676'
            : '#ff3d57'
          : fg.status === 'WARNING'
          ? '#ffab00'
          : '#2979ff';

      // Control link line connecting floodgate to its bypass switch
      if (sw) {
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.lineDashOffset = -(this.effects.ambientTime * 22);
        ctx.strokeStyle = bypassed
          ? 'rgba(0, 230, 118, 0.75)'
          : fg.status === 'OPEN'
          ? 'rgba(41, 121, 255, 0.35)'
          : color;
        ctx.lineWidth = fg.status === 'OPEN' ? 1.4 : 2.2;
        ctx.beginPath();
        ctx.moveTo(sw.x + 28, sw.y - 22);
        ctx.lineTo(x - 14, y + 24);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.fillStyle = 'rgba(7, 18, 40, 0.94)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.shadowColor = color;
      ctx.shadowBlur = fg.status === 'OPEN' ? 6 : 16;

      this._roundRect(ctx, x - 34, y - 24, 68, 48, 7);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Gate bars (positioned at top/bottom edges when open so status text stays crisp)
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      const barSpan = fg.status === 'SILTED' ? 12 : fg.status === 'WARNING' ? 15 : 18;
      ctx.beginPath();
      ctx.moveTo(x - 22, y - barSpan);
      ctx.lineTo(x + 22, y - barSpan);
      ctx.moveTo(x - 22, y + barSpan);
      ctx.lineTo(x + 22, y + barSpan);
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#eaf6ff';
      ctx.font = '700 10px Segoe UI, sans-serif';
      ctx.fillText(label.toUpperCase(), x, y - 30);

      ctx.fillStyle = color;
      ctx.font = '800 10px Segoe UI, sans-serif';
      const txt =
        fg.status === 'SILTED'
          ? bypassed
            ? `BYPASSED`
            : `SILT ${fg.remaining.toFixed(1)}s`
          : fg.status === 'WARNING'
          ? `WARN ${fg.remaining.toFixed(1)}s`
          : 'OPEN';
      ctx.fillText(txt, x, y + 4);
      ctx.restore();
    }
  }

  _drawMotors(ctx, st, snap) {
    const motors = [
      {
        name: 'MOTOR A',
        x: 1110,
        y: 215,
        voltage: snap.motorA,
        status: snap.motorAStatus,
        target: st.level.targets.motorA,
        angle: st.motorARpmAngle
      },
      {
        name: 'MOTOR B',
        x: 1110,
        y: 525,
        voltage: snap.motorB,
        status: snap.motorBStatus,
        target: st.level.targets.motorB,
        angle: st.motorBRpmAngle
      }
    ];

    for (const m of motors) {
      const cb = Boolean(this.saveData.settings.colorblindMode);
      const color =
        m.status === 'OPTIMAL'
          ? cb ? '#5cf2ff' : '#00e676'
          : m.status === 'OVERCHARGE'
          ? cb ? '#ff85b3' : '#ff3d57'
          : m.status === 'UNDERVOLT'
          ? '#ffab00'
          : '#00f3ff';

      ctx.save();
      // Outer housing
      ctx.fillStyle = '#071734';
      ctx.strokeStyle = color;
      ctx.lineWidth = 3.5;
      ctx.shadowColor = color;
      ctx.shadowBlur = m.status === 'OPTIMAL' ? 22 : 14;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Rotating turbine blades
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(42, 0);
        ctx.stroke();
      }
      ctx.fillStyle = '#eaf6ff';
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Label & Telemetry card below/beside motor
      ctx.textAlign = 'center';
      ctx.fillStyle = '#eaf6ff';
      ctx.font = '800 14px Segoe UI, sans-serif';
      const symbol = cb
        ? m.status === 'OPTIMAL'
          ? '✓ '
          : m.status === 'OVERCHARGE'
          ? '▲ '
          : m.status === 'UNDERVOLT'
          ? '▼ '
          : '◆ '
        : '';
      ctx.fillText(`${symbol}${m.name}`, m.x, m.y - 68);

      ctx.fillStyle = color;
      ctx.font = '800 19px Segoe UI, sans-serif';
      ctx.fillText(`${m.voltage.toFixed(1)}V`, m.x, m.y + 80);

      ctx.fillStyle = '#9cc8f0';
      ctx.font = '600 11px Segoe UI, sans-serif';
      const deltaInfo = computeMotorDelta(m.voltage, m.target);
      ctx.fillText(
        `Target ${m.target.min}–${m.target.max}V • ${deltaInfo.label}`,
        m.x,
        m.y + 98
      );

      // Voltage gauge bar
      const barW = 136;
      const barX = m.x - barW / 2;
      const barY = m.y + 106;
      const maxScale = Math.max(120, m.target.overcharge + 15);
      ctx.fillStyle = '#040c1d';
      this._roundRect(ctx, barX, barY, barW, 10, 5);
      ctx.fill();

      // Green target band & optimal midpoint marker
      const minX = barX + (m.target.min / maxScale) * barW;
      const maxX = barX + (m.target.max / maxScale) * barW;
      const midX = (minX + maxX) / 2;
      ctx.fillStyle = 'rgba(0, 230, 118, 0.32)';
      ctx.fillRect(minX, barY, Math.max(4, maxX - minX), 10);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.fillRect(midX - 0.75, barY, 1.5, 10);

      // Current voltage needle
      const vX = barX + clamp(m.voltage / maxScale, 0, 1) * barW;
      ctx.fillStyle = color;
      ctx.fillRect(vX - 2, barY - 2, 4, 14);

      ctx.restore();
    }

    // Nexus Lock-In Core indicator between motors
    const pct = clamp(st.holdProgress / st.level.holdRequired, 0, 1);
    ctx.save();
    ctx.fillStyle = '#071734';
    ctx.strokeStyle = snap.allTargetsMet ? '#00e676' : 'rgba(0, 243, 255, 0.4)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(1110, 392, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (pct > 0) {
      ctx.strokeStyle = '#00e676';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(1110, 392, 23, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = snap.allTargetsMet ? '#00e676' : '#8fb3d9';
    ctx.font = '700 9px Segoe UI, sans-serif';
    ctx.fillText('LOCK-IN', 1110, 388);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 12px Segoe UI, sans-serif';
    ctx.fillText(`${Math.round(pct * 100)}%`, 1110, 404);
    ctx.restore();
  }

  _drawEmpWarningReticle(ctx, st) {
    const emp = st.level.emp;
    if (!emp.enabled || st.empCountdown > emp.warningDuration) return;

    const target =
      st.potentiometers.find((p) => p.id === st.lastUsedControlId) ||
      st.switches.find((s) => s.id === st.lastUsedControlId);
    if (!target) return;

    const t = this.effects.ambientTime;
    const pulse = 1 + Math.sin(t * 14) * 0.14;
    const radius = (target.width ? 42 : 34) * pulse;

    ctx.save();
    ctx.translate(target.x, target.y);
    ctx.rotate(t * 2.4);
    ctx.strokeStyle = 'rgba(255, 171, 0, 0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffab00';
    ctx.font = '800 10px Segoe UI, sans-serif';
    ctx.fillText(`⚡ EMP LOCK TARGET (${st.empCountdown.toFixed(1)}s)`, target.x, target.y + 42);
    ctx.restore();
  }

  _drawNodeInspector(ctx, st, snap) {
    if (!st.selectedNodeId) return;
    const node = st.nodes.find((n) => n.id === st.selectedNodeId);
    if (!node) return;

    const v = snap.nodeVoltages[node.id];
    const status = snap.nodeStatuses[node.id];
    if (typeof v !== 'number') return;

    const lines = [
      `${node.label.toUpperCase()} (${node.id})`,
      `Live Voltage: ${v.toFixed(1)}V`
    ];

    if (status) {
      const hint =
        v < status.min
          ? `Low by ${(status.min - v).toFixed(1)}V — increase inflow`
          : v > status.max
          ? `High by ${(v - status.max).toFixed(1)}V — divert flow`
          : 'Optimal — within target range';
      lines.push(`Target: ${status.min}–${status.max}V`);
      lines.push(hint);
    }

    if (node.id === 'ALPHA' && typeof snap.flows.alphaDirect === 'number') {
      lines.push(
        `Outflow: A ${snap.flows.alphaDirect.toFixed(1)}V | Beta ${snap.flows.alphaToBeta.toFixed(1)}V`
      );
    } else if (node.id === 'GAMMA' && typeof snap.flows.gammaDirect === 'number') {
      lines.push(
        `Outflow: Beta ${snap.flows.gammaToBeta.toFixed(1)}V | B ${snap.flows.gammaDirect.toFixed(1)}V`
      );
    } else if (node.id === 'BETA' && typeof snap.flows.betaToA === 'number') {
      lines.push(
        `Split: To A ${snap.flows.betaToA.toFixed(1)}V | To B ${snap.flows.betaToB.toFixed(1)}V`
      );
    }

    ctx.save();
    const bx = 24;
    const bw = 264;
    const bh = 22 + lines.length * 16;
    const by = 656 - bh;

    ctx.fillStyle = 'rgba(5, 16, 40, 0.94)';
    ctx.strokeStyle = status?.ok ? '#00e676' : '#00f3ff';
    ctx.lineWidth = 1.6;
    this._roundRect(ctx, bx, by, bw, bh, 9);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    lines.forEach((line, idx) => {
      ctx.fillStyle = idx === 0 ? '#00f3ff' : idx === 3 && status && !status.ok ? '#ffab00' : '#dcf2ff';
      ctx.font = idx === 0 ? '800 11px Segoe UI, sans-serif' : '600 11px Segoe UI, sans-serif';
      ctx.fillText(line, bx + 12, by + 20 + idx * 16);
    });
    ctx.restore();
  }

  _drawTutorialOverlay(ctx, st) {
    if (!this.saveData.settings.showHints && st.level.id !== 1) return;
    const steps = st.level.tutorialSteps;
    if (!steps || steps.length === 0) return;

    const msg =
      st.level.id === 1
        ? steps[Math.min(st.tutorialStep, steps.length - 1)]
        : steps[0];

    ctx.save();
    ctx.fillStyle = 'rgba(6, 20, 46, 0.88)';
    ctx.strokeStyle = 'rgba(0, 243, 255, 0.42)';
    ctx.lineWidth = 1.5;
    this._roundRect(ctx, 210, 88, 860, 34, 8);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#bdf8ff';
    ctx.font = '600 13px Segoe UI, sans-serif';
    ctx.fillText(msg, 640, 110);
    ctx.restore();
  }

  _drawHoverTooltip(ctx, st, snap) {
    if (st.mode !== 'PLAYING' || !this.controls.hoveredHit) return;
    const hit = this.controls.hoveredHit;
    const lines = [];

    if (hit.type === 'pot') {
      const pot = hit.obj;
      lines.push(`${pot.id} • ${pot.label}`);
      lines.push(`Position: ${pot.value.toFixed(1)}% (Range ${pot.min}–${pot.max}%)`);
      lines.push(
        pot.lockTimer > 0
          ? `Status: EMP LOCKED (${pot.lockTimer.toFixed(1)}s)`
          : 'Drag slider or use A/D (Shift for fine)'
      );
    } else if (hit.type === 'switch') {
      const sw = hit.obj;
      const nextMode = sw.modes[(sw.modeIndex + 1) % sw.modes.length];
      lines.push(`${sw.id} • ${sw.label}`);
      lines.push(`Active: ${sw.modes[sw.modeIndex]}`);
      lines.push(
        sw.lockTimer > 0
          ? `Status: EMP LOCKED (${sw.lockTimer.toFixed(1)}s)`
          : `Click / Enter to switch → ${nextMode}`
      );
    } else if (hit.type === 'floodgate') {
      const fg = hit.obj;
      const bypassed =
        st.switches.find((s) => s.id === fg.config.bypassSwitchId)?.modeIndex === 1;
      lines.push(`${fg.config.label} (${fg.status})`);
      lines.push(`Protected by Switch ${fg.config.bypassSwitchId}`);
      lines.push(
        bypassed
          ? 'Bypass Active — Flow Safe'
          : `Phase Timer: ${fg.remaining.toFixed(1)}s`
      );
    } else if (hit.type === 'node') {
      const node = hit.obj;
      const v = snap.nodeVoltages[node.id];
      const status = snap.nodeStatuses[node.id];
      lines.push(`${node.label} (${node.id})`);
      if (typeof v === 'number') lines.push(`Live Voltage: ${v.toFixed(1)}V`);
      if (status) {
        lines.push(`Target: ${status.min}–${status.max}V (${status.ok ? 'OK' : 'ADJUST'})`);
      } else {
        lines.push('Click to inspect node');
      }
    }

    if (lines.length === 0) return;

    ctx.save();
    ctx.font = '600 11px Segoe UI, sans-serif';
    const maxTextW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const boxW = maxTextW + 22;
    const boxH = lines.length * 16 + 14;
    let tx = this.controls.pointerPos.x + 16;
    let ty = this.controls.pointerPos.y - boxH - 10;
    if (tx + boxW > LOGICAL_WIDTH - 16) tx = this.controls.pointerPos.x - boxW - 14;
    if (ty < 84) ty = this.controls.pointerPos.y + 18;

    ctx.fillStyle = 'rgba(4, 13, 32, 0.94)';
    ctx.strokeStyle = 'rgba(0, 243, 255, 0.6)';
    ctx.lineWidth = 1.5;
    this._roundRect(ctx, tx, ty, boxW, boxH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    lines.forEach((line, idx) => {
      ctx.fillStyle = idx === 0 ? '#00f3ff' : '#d6eeff';
      ctx.font = idx === 0 ? '700 11px Segoe UI, sans-serif' : '600 11px Segoe UI, sans-serif';
      ctx.fillText(line, tx + 11, ty + 18 + idx * 16);
    });
    ctx.restore();
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.gameApp = new VoltageNexusGame();
});

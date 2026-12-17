// UI manager, HUD synchronization, screen overlays, and localStorage progression

import { LEVELS } from './levels.js';

const STORAGE_KEY = 'confluent_canal_voltage_nexus_v1';

export function getDefaultSaveData() {
  return {
    unlockedLevel: 1,
    levels: {},
    settings: {
      volume: 0.7,
      muted: false,
      screenShake: true,
      showHints: true,
      colorblindMode: false
    }
  };
}

export function loadSaveData() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultSaveData();
    const parsed = JSON.parse(raw);
    const base = getDefaultSaveData();
    return {
      unlockedLevel: Math.max(1, Math.min(LEVELS.length, Number(parsed.unlockedLevel) || 1)),
      levels: parsed.levels && typeof parsed.levels === 'object' ? parsed.levels : {},
      settings: {
        ...base.settings,
        ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {})
      }
    };
  } catch {
    return getDefaultSaveData();
  }
}

export function writeSaveData(data) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota / privacy mode errors cleanly
  }
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export class UIManager {
  constructor(handlers) {
    this.handlers = handlers;
    this.settingsReturnScreen = 'menu';
    this.resetArmed = false;
    this._cacheElements();
    this._bindEvents();
  }

  _cacheElements() {
    this.screens = {
      menu: document.getElementById('screen-menu'),
      levels: document.getElementById('screen-levels'),
      howto: document.getElementById('screen-howto'),
      settings: document.getElementById('screen-settings'),
      credits: document.getElementById('screen-credits'),
      pause: document.getElementById('screen-pause'),
      complete: document.getElementById('screen-complete'),
      gameover: document.getElementById('screen-gameover'),
      victory: document.getElementById('screen-victory')
    };

    this.hud = document.getElementById('game-hud');
    this.hudFooter = document.getElementById('hud-footer');
    this.stage = document.getElementById('game-stage');

    this.el = {
      menuProgress: document.getElementById('menu-progress-summary'),
      levelGrid: document.getElementById('level-grid'),
      levelsOverall: document.getElementById('levels-overall-progress'),

      hudLevelName: document.getElementById('hud-level-name'),
      hudTimer: document.getElementById('hud-timer'),
      hudScore: document.getElementById('hud-score'),
      hudScoreStars: document.getElementById('hud-score-stars'),
      hudInputV: document.getElementById('hud-input-v'),
      hudMotorA: document.getElementById('hud-motor-a'),
      hudMotorATarget: document.getElementById('hud-motor-a-target'),
      hudMotorB: document.getElementById('hud-motor-b'),
      hudMotorBTarget: document.getElementById('hud-motor-b-target'),
      hudPotLabel: document.getElementById('hud-pot-label'),
      hudPotPos: document.getElementById('hud-pot-pos'),
      hudObjPct: document.getElementById('hud-obj-pct'),
      hudObjFill: document.getElementById('hud-obj-fill'),
      hudIntegrity: document.getElementById('hud-integrity'),
      hudEmpBadge: document.getElementById('hud-emp-badge'),
      hudEmpText: document.getElementById('hud-emp-text'),
      hudGateBadge: document.getElementById('hud-gate-badge'),
      hudGateText: document.getElementById('hud-gate-text'),
      hudMuteBtn: document.getElementById('btn-hud-mute'),
      hudSelectionInfo: document.getElementById('hud-selection-info'),
      hudTutorialBanner: document.getElementById('hud-tutorial-banner'),

      pauseLevelInfo: document.getElementById('pause-level-info'),
      pauseMotorA: document.getElementById('pause-motor-a'),
      pauseMotorB: document.getElementById('pause-motor-b'),
      pauseIntegrity: document.getElementById('pause-integrity'),
      pauseLock: document.getElementById('pause-lock'),

      settingVolume: document.getElementById('setting-volume'),
      settingVolumeVal: document.getElementById('setting-volume-val'),
      settingMute: document.getElementById('setting-mute'),
      settingShake: document.getElementById('setting-shake'),
      settingHints: document.getElementById('setting-hints'),
      settingColorblind: document.getElementById('setting-colorblind'),
      resetConfirmMsg: document.getElementById('reset-confirm-msg'),
      btnResetProgress: document.getElementById('btn-reset-progress'),

      completeTitle: document.getElementById('complete-title'),
      completeStars: document.getElementById('complete-stars'),
      resScore: document.getElementById('res-score'),
      resBest: document.getElementById('res-best'),
      resTime: document.getElementById('res-time'),
      resAccuracy: document.getElementById('res-accuracy'),
      resIntegrity: document.getElementById('res-integrity'),
      resEfficiency: document.getElementById('res-efficiency'),
      completeMessage: document.getElementById('complete-message'),
      btnNextLevel: document.getElementById('btn-next-level'),

      goReason: document.getElementById('gameover-reason'),
      goLevel: document.getElementById('go-level'),
      goTime: document.getElementById('go-time'),

      vicStars: document.getElementById('victory-stars'),
      vicLevelScore: document.getElementById('vic-level-score'),
      vicTotalScore: document.getElementById('vic-total-score'),
      vicTotalStars: document.getElementById('vic-total-stars'),
      vicAccuracy: document.getElementById('vic-accuracy')
    };
  }

  _bindEvents() {
    const click = (id, fn) => {
      const btn = document.getElementById(id);
      if (btn) {
        btn.addEventListener('click', () => {
          this.handlers.onButtonClick();
          fn();
        });
      }
    };

    // Main menu
    click('btn-start-game', () => this.handlers.startCampaign());
    click('btn-level-select', () => this.openScreen('levels'));
    click('btn-how-to-play', () => this.openScreen('howto'));
    click('btn-settings', () => {
      this.settingsReturnScreen = 'menu';
      this.openScreen('settings');
    });
    click('btn-credits', () => this.openScreen('credits'));

    // Modal backs
    click('btn-levels-back', () => this.openScreen('menu'));
    click('btn-howto-back', () => this.openScreen('menu'));
    click('btn-credits-back', () => this.openScreen('menu'));
    click('btn-settings-back', () => {
      this.resetArmed = false;
      this.el.btnResetProgress.textContent = 'Reset Data';
      this.el.resetConfirmMsg.classList.add('hidden');
      this.openScreen(this.settingsReturnScreen);
    });

    // HUD buttons
    click('btn-hud-mute', () => this.handlers.toggleMute());
    click('btn-hud-restart', () => this.handlers.restartLevel());
    click('btn-hud-pause', () => this.handlers.pauseGame());

    // Pause menu
    click('btn-resume', () => this.handlers.resumeGame());
    click('btn-pause-restart', () => this.handlers.restartLevel());
    click('btn-pause-settings', () => {
      this.settingsReturnScreen = 'pause';
      this.openScreen('settings');
    });
    click('btn-pause-menu', () => this.handlers.returnToMenu());

    // Level complete
    click('btn-next-level', () => this.handlers.nextLevel());
    click('btn-replay-level', () => this.handlers.restartLevel());
    click('btn-complete-menu', () => this.handlers.returnToMenu());

    // Game over
    click('btn-retry-level', () => this.handlers.restartLevel());
    click('btn-gameover-menu', () => this.handlers.returnToMenu());

    // Victory
    click('btn-victory-replay', () => this.handlers.restartLevel());
    click('btn-victory-levels', () => {
      this.handlers.returnToMenu();
      this.openScreen('levels');
    });
    click('btn-victory-menu', () => this.handlers.returnToMenu());

    // Settings controls
    this.el.settingVolume.addEventListener('input', (e) => {
      const vol = Number(e.target.value) / 100;
      this.el.settingVolumeVal.textContent = `${Math.round(vol * 100)}%`;
      this.handlers.updateSettings({ volume: vol });
    });

    this.el.settingMute.addEventListener('change', (e) => {
      this.handlers.updateSettings({ muted: e.target.checked });
    });

    this.el.settingShake.addEventListener('change', (e) => {
      this.handlers.updateSettings({ screenShake: e.target.checked });
    });

    this.el.settingHints.addEventListener('change', (e) => {
      this.handlers.updateSettings({ showHints: e.target.checked });
    });

    this.el.settingColorblind.addEventListener('change', (e) => {
      this.handlers.updateSettings({ colorblindMode: e.target.checked });
    });

    this.el.btnResetProgress.addEventListener('click', () => {
      this.handlers.onButtonClick();
      if (!this.resetArmed) {
        this.resetArmed = true;
        this.el.btnResetProgress.textContent = 'Confirm Reset?';
        this.el.resetConfirmMsg.textContent = 'Click again to confirm clearing all saved stars and scores.';
        this.el.resetConfirmMsg.classList.remove('hidden');
        return;
      }
      this.resetArmed = false;
      this.el.btnResetProgress.textContent = 'Reset Data';
      this.handlers.resetProgress();
      this.el.resetConfirmMsg.textContent = 'Saved progress reset to Sector 1.';
      this.el.resetConfirmMsg.classList.remove('hidden');
    });
  }

  openScreen(name) {
    Object.entries(this.screens).forEach(([key, node]) => {
      if (!node) return;
      node.classList.toggle('active', key === name);
    });
  }

  hideAllScreens() {
    Object.values(this.screens).forEach((node) => {
      if (node) node.classList.remove('active');
    });
  }

  setHudVisible(visible) {
    this.hud.classList.toggle('hidden', !visible);
    this.hudFooter.classList.toggle('hidden', !visible);
  }

  syncSaveUI(saveData) {
    const levelsData = saveData.levels || {};
    let cleared = 0;
    let totalStars = 0;
    for (const lvl of LEVELS) {
      const rec = levelsData[lvl.id];
      if (rec && rec.completed) cleared += 1;
      if (rec && rec.stars) totalStars += rec.stars;
    }

    this.el.menuProgress.textContent = `Campaign Progress: ${cleared} / ${LEVELS.length} Sectors Cleared • Total Stars: ${totalStars} / ${LEVELS.length * 3} ★`;
    this.el.levelsOverall.textContent = `${saveData.unlockedLevel} / ${LEVELS.length} Unlocked`;

    // Sync settings inputs
    const s = saveData.settings;
    this.el.settingVolume.value = String(Math.round(s.volume * 100));
    this.el.settingVolumeVal.textContent = `${Math.round(s.volume * 100)}%`;
    this.el.settingMute.checked = Boolean(s.muted);
    this.el.settingShake.checked = Boolean(s.screenShake);
    this.el.settingHints.checked = Boolean(s.showHints);
    this.el.settingColorblind.checked = Boolean(s.colorblindMode);
    if (this.stage) {
      this.stage.classList.toggle('colorblind-mode', Boolean(s.colorblindMode));
    }
    this.el.hudMuteBtn.textContent = s.muted ? '🔇' : '🔊';

    this._renderLevelGrid(saveData);
  }

  _renderLevelGrid(saveData) {
    const grid = this.el.levelGrid;
    grid.innerHTML = '';

    for (const lvl of LEVELS) {
      const unlocked = lvl.id <= saveData.unlockedLevel;
      const rec = saveData.levels[lvl.id] || {};
      const starsCount = rec.stars || 0;
      const starsStr = '★'.repeat(starsCount) + '☆'.repeat(3 - starsCount);

      const tags = [`${lvl.inputVoltage}V`];
      if (lvl.inputSurge?.amplitude > 0) tags.push('Surge');
      if (lvl.emp?.enabled) tags.push('EMP');
      if (lvl.floodgates?.length > 0) tags.push(`${lvl.floodgates.length} Gates`);
      if (Object.keys(lvl.targets?.nodes || {}).length > 0) {
        tags.push(`${Object.keys(lvl.targets.nodes).length} Nodes`);
      }
      if (lvl.timeLimit > 0) tags.push(`${lvl.timeLimit}s`);

      const card = document.createElement('div');
      card.className = `level-card ${unlocked ? 'unlocked' : 'locked'}`;
      card.innerHTML = `
        <div class="level-card-top">
          <span class="diff-badge">${lvl.code} • ${lvl.difficulty}</span>
          <span class="level-stars">${starsStr}</span>
        </div>
        <h3>${lvl.name}</h3>
        <p>${lvl.description}</p>
        <div class="level-tags">${tags.map((t) => `<span class="level-tag">${t}</span>`).join('')}</div>
        <div class="level-card-meta">
          <span>${rec.bestTime ? `Best Time: ${rec.bestTime.toFixed(1)}s` : `Status: ${unlocked ? 'Ready' : 'Locked'}`}</span>
          <span>Best: ${rec.bestScore ? `${rec.bestScore}${rec.bestAccuracy ? ` (${rec.bestAccuracy}%)` : ''}` : '—'}</span>
        </div>
      `;

      const btn = document.createElement('button');
      btn.className = `btn ${unlocked ? 'btn-primary' : 'btn-secondary'}`;
      btn.disabled = !unlocked;
      btn.textContent = unlocked ? (rec.completed ? '↻ Replay Sector' : '▶ Deploy') : '🔒 Locked';
      btn.addEventListener('click', () => {
        if (!unlocked) return;
        this.handlers.onButtonClick();
        this.handlers.startLevel(lvl.id);
      });

      card.appendChild(btn);
      grid.appendChild(card);
    }
  }

  updateHUD(state, snapshot) {
    const lvl = state.level;
    this.el.hudLevelName.textContent = `${lvl.code}: ${lvl.name}`;

    if (lvl.timeLimit > 0) {
      const rem = Math.max(0, lvl.timeLimit - state.elapsedTime);
      this.el.hudTimer.textContent = formatTime(rem);
      this.el.hudTimer.className = rem <= 15 ? 'danger-text' : rem <= 30 ? 'warn-text' : '';
    } else {
      this.el.hudTimer.textContent = formatTime(state.elapsedTime);
      this.el.hudTimer.className = '';
    }

    this.el.hudScore.textContent = String(Math.round(state.liveScore));
    if (this.el.hudScoreStars) {
      const stars = Math.max(1, Math.min(3, state.projectedStars || 1));
      this.el.hudScoreStars.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
      this.el.hudScoreStars.style.color = stars === 3 ? '#ffd54f' : stars === 2 ? '#8efac3' : '#9dc5ec';
    }
    this.el.hudInputV.textContent = `${snapshot.inputVoltage.toFixed(1)}V`;

    this.el.hudMotorA.textContent = `${snapshot.motorA.toFixed(1)}V`;
    this.el.hudMotorA.className = this._statusClass(snapshot.motorAStatus);
    this.el.hudMotorATarget.textContent = `Target ${lvl.targets.motorA.min}–${lvl.targets.motorA.max}V`;

    this.el.hudMotorB.textContent = `${snapshot.motorB.toFixed(1)}V`;
    this.el.hudMotorB.className = this._statusClass(snapshot.motorBStatus);
    this.el.hudMotorBTarget.textContent = `Target ${lvl.targets.motorB.min}–${lvl.targets.motorB.max}V`;

    const activePot =
      state.potentiometers.find((p) => p.id === state.selectedControlId) || state.potentiometers[0];
    if (activePot) {
      this.el.hudPotLabel.textContent = `POT ${activePot.shortLabel}`;
      this.el.hudPotPos.textContent = `${activePot.value.toFixed(0)}%`;
    }

    const objPct = Math.round(Math.min(1, state.holdProgress / lvl.holdRequired) * 100);
    this.el.hudObjPct.textContent = `${objPct}%`;
    this.el.hudObjFill.style.width = `${objPct}%`;

    const integ = Math.round(state.integrity);
    this.el.hudIntegrity.textContent = `${integ}%`;
    this.el.hudIntegrity.className = integ <= 30 ? 'danger-text' : integ <= 60 ? 'warn-text' : 'ok-text';

    // EMP badge
    if (!lvl.emp.enabled) {
      this.el.hudEmpBadge.className = 'hud-status-badge status-clear';
      this.el.hudEmpText.textContent = 'EMP: NONE';
    } else if (state.empLockedId) {
      const lockedObj =
        state.potentiometers.find((p) => p.id === state.empLockedId) ||
        state.switches.find((s) => s.id === state.empLockedId);
      const remLock = lockedObj ? lockedObj.lockTimer.toFixed(1) : '0.0';
      this.el.hudEmpBadge.className = 'hud-status-badge status-alert';
      this.el.hudEmpText.textContent = `LOCK ${state.empLockedId} ${remLock}s`;
    } else if (state.empCountdown <= lvl.emp.warningDuration) {
      this.el.hudEmpBadge.className = 'hud-status-badge status-warn';
      this.el.hudEmpText.textContent = `EMP ${state.empCountdown.toFixed(1)}s`;
    } else {
      this.el.hudEmpBadge.className = 'hud-status-badge status-clear';
      this.el.hudEmpText.textContent = `EMP: ${Math.ceil(state.empCountdown)}s`;
    }

    // Floodgate badge
    if (state.floodgates.length === 0) {
      this.el.hudGateBadge.className = 'hud-status-badge status-clear';
      this.el.hudGateText.textContent = 'GATES: CLEAR';
    } else {
      const silted = state.floodgates.find((g) => g.status === 'SILTED');
      const warn = state.floodgates.find((g) => g.status === 'WARNING');
      if (silted) {
        this.el.hudGateBadge.className = 'hud-status-badge status-alert';
        this.el.hudGateText.textContent = `SILT: ${silted.config.label.replace(' Gate', '').toUpperCase()}`;
      } else if (warn) {
        this.el.hudGateBadge.className = 'hud-status-badge status-warn';
        this.el.hudGateText.textContent = `SILT ${warn.remaining.toFixed(1)}s`;
      } else {
        this.el.hudGateBadge.className = 'hud-status-badge status-clear';
        this.el.hudGateText.textContent = 'GATES: OPEN';
      }
    }

    // Footer context
    const selPot = state.potentiometers.find((p) => p.id === state.selectedControlId);
    const selSw = state.switches.find((s) => s.id === state.selectedControlId);
    if (selPot) {
      const lockTxt = selPot.lockTimer > 0 ? ` [EMP LOCKED ${selPot.lockTimer.toFixed(1)}s]` : '';
      this.el.hudSelectionInfo.innerHTML = `Selected: <strong>${selPot.id} (${selPot.label})</strong> — ${selPot.value.toFixed(1)}%${lockTxt}`;
    } else if (selSw) {
      const lockTxt = selSw.lockTimer > 0 ? ` [EMP LOCKED ${selSw.lockTimer.toFixed(1)}s]` : '';
      this.el.hudSelectionInfo.innerHTML = `Selected: <strong>${selSw.id} (${selSw.label})</strong> — ${selSw.modes[selSw.modeIndex]}${lockTxt}`;
    }
  }

  _statusClass(status) {
    if (status === 'OPTIMAL') return 'ok-text';
    if (status === 'OVERCHARGE' || status === 'UNDERVOLT') return 'danger-text';
    return 'warn-text';
  }

  showPause(level, state = null) {
    this.el.pauseLevelInfo.textContent = `${level.code}: ${level.name} (${level.difficulty})`;
    if (state && state.snapshot) {
      this.el.pauseMotorA.textContent = `${state.snapshot.motorA.toFixed(1)}V`;
      this.el.pauseMotorB.textContent = `${state.snapshot.motorB.toFixed(1)}V`;
      this.el.pauseIntegrity.textContent = `${Math.round(state.integrity)}%`;
      const pct = Math.round(Math.min(1, state.holdProgress / level.holdRequired) * 100);
      this.el.pauseLock.textContent = `${pct}%`;
    }
    this.openScreen('pause');
  }

  showLevelComplete(level, results, bestScore, hasNext) {
    this.el.completeTitle.textContent = `${level.code}: ${level.name} Cleared!`;
    this.el.completeStars.textContent = '★'.repeat(results.stars) + '☆'.repeat(3 - results.stars);
    this.el.resScore.textContent = String(results.score);
    this.el.resBest.textContent = String(bestScore);
    this.el.resTime.textContent = `${results.elapsedTime.toFixed(1)}s`;
    this.el.resAccuracy.textContent = `${results.accuracyPct}%`;
    this.el.resIntegrity.textContent = `${results.integrityPct}%`;
    this.el.resEfficiency.textContent = `${results.efficiencyPct}%`;
    this.el.completeMessage.textContent =
      results.stars === 3
        ? 'Exemplary hydro-electrical calibration! All tolerances exceeded.'
        : results.stars === 2
        ? 'Strong grid stabilization. Fine-tune speed & accuracy for 3 stars!'
        : 'Sector stabilized. Minimize adjustments and boost accuracy for higher ratings.';
    this.el.btnNextLevel.style.display = hasNext ? 'inline-flex' : 'none';
    this.openScreen('complete');
  }

  showGameOver(level, reason, elapsedTime) {
    this.el.goReason.textContent = reason;
    this.el.goLevel.textContent = `${level.code}: ${level.name}`;
    this.el.goTime.textContent = `${elapsedTime.toFixed(1)}s`;
    this.openScreen('gameover');
  }

  showVictory(results, saveData) {
    let totalScore = 0;
    let totalStars = 0;
    for (const lvl of LEVELS) {
      const rec = saveData.levels[lvl.id];
      if (rec) {
        totalScore += rec.bestScore || 0;
        totalStars += rec.stars || 0;
      }
    }
    this.el.vicStars.textContent = '★'.repeat(results.stars) + '☆'.repeat(3 - results.stars);
    this.el.vicLevelScore.textContent = String(results.score);
    this.el.vicTotalScore.textContent = String(totalScore);
    this.el.vicTotalStars.textContent = `${totalStars} / ${LEVELS.length * 3} ★`;
    this.el.vicAccuracy.textContent = `${results.accuracyPct}%`;
    this.openScreen('victory');
  }
}

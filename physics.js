// Voltage division, canal network physics, floodgate & EMP hazards, and scoring

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * Core potentiometer voltage divider:
 * Motor A / Upper = Input Voltage * (Slider Position / 100)
 * Motor B / Lower = Input Voltage * (1 - Slider Position / 100)
 */
export function splitVoltage(inputVoltage, sliderPos) {
  const pos = clamp(sliderPos, 0, 100);
  const ratio = pos / 100;
  return {
    upper: inputVoltage * ratio,
    lower: inputVoltage * (1 - ratio)
  };
}

export function computeInputVoltage(level, elapsedTime) {
  const base = level.inputVoltage;
  const surge = level.inputSurge;
  if (!surge || !surge.amplitude) return base;
  return base + Math.sin((elapsedTime / surge.period) * Math.PI * 2) * surge.amplitude;
}

export function computeFloodgateState(gateConfig, elapsedTime) {
  const period = gateConfig.openDuration + gateConfig.warningDuration + gateConfig.closedDuration;
  const t = (elapsedTime + gateConfig.cycleOffset) % period;
  if (t < gateConfig.openDuration) {
    return {
      status: 'OPEN',
      remaining: gateConfig.openDuration - t,
      progress: t / gateConfig.openDuration
    };
  }
  if (t < gateConfig.openDuration + gateConfig.warningDuration) {
    const wt = t - gateConfig.openDuration;
    return {
      status: 'WARNING',
      remaining: gateConfig.warningDuration - wt,
      progress: wt / gateConfig.warningDuration
    };
  }
  const ct = t - gateConfig.openDuration - gateConfig.warningDuration;
  return {
    status: 'SILTED',
    remaining: gateConfig.closedDuration - ct,
    progress: ct / gateConfig.closedDuration
  };
}

function getPotValue(state, id, fallback = 50) {
  const p = state.potentiometers.find((item) => item.id === id);
  return p ? p.value : fallback;
}

function getSwitchModeIndex(state, id) {
  const s = state.switches.find((item) => item.id === id);
  return s ? s.modeIndex : 0;
}

export function evaluateNetwork(state) {
  const level = state.level;
  const inputVoltage = computeInputVoltage(level, state.elapsedTime);
  const nodeVoltages = {};
  const flows = {};
  const backpressures = [];

  let motorA = 0;
  let motorB = 0;

  // Update floodgate states
  const gateMap = {};
  for (const fg of state.floodgates) {
    const fgState = computeFloodgateState(fg.config, state.elapsedTime);
    fg.status = fgState.status;
    fg.remaining = fgState.remaining;
    fg.progress = fgState.progress;
    gateMap[fg.config.route] = fg;
  }

  if (level.topology === 'single') {
    const p1 = getPotValue(state, 'P1', 50);
    const split = splitVoltage(inputVoltage, p1);
    motorA = split.upper;
    motorB = split.lower;
    flows.main = inputVoltage;
    flows.toA = motorA;
    flows.toB = motorB;
  } else if (level.topology === 'dual_parallel') {
    const p1 = getPotValue(state, 'P1', 50);
    const p2 = getPotValue(state, 'P2', 50);
    const s1 = getSwitchModeIndex(state, 'S1');

    const vPrimary = inputVoltage * (2 / 3);
    const vAux = inputVoltage * (1 / 3);

    const split1 = splitVoltage(vPrimary, p1);
    const split2 = splitVoltage(vAux, p2);

    const shift = s1 === 1 ? 8 : s1 === 2 ? -8 : 0;
    motorA = clamp(split1.upper + split2.upper + shift, 0, inputVoltage);
    motorB = clamp(split1.lower + split2.lower - shift, 0, inputVoltage);

    flows.primaryIn = vPrimary;
    flows.auxIn = vAux;
    flows.p1ToA = split1.upper;
    flows.p1ToB = split1.lower;
    flows.p2ToA = split2.upper;
    flows.p2ToB = split2.lower;
    flows.toA = motorA;
    flows.toB = motorB;
  } else if (level.topology === 'braided_3node' || level.topology === 'nexus_4node') {
    const p1 = getPotValue(state, 'P1', 50);
    const p2 = getPotValue(state, 'P2', 50);
    const p3 = getPotValue(state, 'P3', 50);

    const split1 = splitVoltage(inputVoltage, p1);
    let alphaV = split1.upper;
    let gammaV = split1.lower;

    // Optional equalizer switch in Level 3
    if (level.id === 3) {
      const eqMode = getSwitchModeIndex(state, 'S2');
      if (eqMode === 1) {
        alphaV += 6;
        gammaV -= 6;
      } else if (eqMode === 2) {
        alphaV -= 6;
        gammaV += 6;
      }
    }

    nodeVoltages.ALPHA = alphaV;
    nodeVoltages.GAMMA = gammaV;

    const splitAlpha = splitVoltage(alphaV, p2);
    const splitGamma = splitVoltage(gammaV, p3);

    let alphaDirect = splitAlpha.upper;
    const alphaToBeta = splitAlpha.lower;
    const gammaToBeta = splitGamma.upper;
    let gammaDirect = splitGamma.lower;

    let betaV = alphaToBeta + gammaToBeta;
    nodeVoltages.BETA = betaV;

    // Check floodgate obstructions & bypass switches
    const fgNorth = gateMap.alphaDirect;
    if (fgNorth && fgNorth.status === 'SILTED') {
      const bypass = getSwitchModeIndex(state, fgNorth.config.bypassSwitchId) === 1;
      if (!bypass && alphaDirect > 15) {
        backpressures.push({
          gateId: fgNorth.config.id,
          label: fgNorth.config.label,
          excess: alphaDirect - 15
        });
        alphaDirect *= 0.35; // Blocked flow loss
      }
    }

    const fgSouth = gateMap.gammaDirect;
    if (fgSouth && fgSouth.status === 'SILTED') {
      const bypass = getSwitchModeIndex(state, fgSouth.config.bypassSwitchId) === 1;
      if (!bypass && gammaDirect > 15) {
        backpressures.push({
          gateId: fgSouth.config.id,
          label: fgSouth.config.label,
          excess: gammaDirect - 15
        });
        gammaDirect *= 0.35;
      }
    }

    let effectiveBeta = betaV;
    const fgCenter = gateMap.betaOut;
    if (fgCenter && fgCenter.status === 'SILTED') {
      const bypass = getSwitchModeIndex(state, fgCenter.config.bypassSwitchId) === 1;
      if (!bypass && betaV > 15) {
        backpressures.push({
          gateId: fgCenter.config.id,
          label: fgCenter.config.label,
          excess: betaV - 15
        });
        effectiveBeta *= 0.35;
      }
    }

    let betaSplitRatio = 50;
    if (level.topology === 'nexus_4node') {
      betaSplitRatio = getPotValue(state, 'P4', 50);
    } else if (level.id === 3) {
      const routerMode = getSwitchModeIndex(state, 'S1');
      betaSplitRatio = routerMode === 1 ? 70 : routerMode === 2 ? 30 : 50;
    }

    const splitBeta = splitVoltage(effectiveBeta, betaSplitRatio);
    motorA = alphaDirect + splitBeta.upper;
    motorB = gammaDirect + splitBeta.lower;

    flows.main = inputVoltage;
    flows.toAlpha = alphaV;
    flows.toGamma = gammaV;
    flows.alphaDirect = alphaDirect;
    flows.alphaToBeta = alphaToBeta;
    flows.gammaToBeta = gammaToBeta;
    flows.gammaDirect = gammaDirect;
    flows.betaToA = splitBeta.upper;
    flows.betaToB = splitBeta.lower;
    flows.toA = motorA;
    flows.toB = motorB;
  }

  // Evaluate target status for motors and nodes
  const tA = level.targets.motorA;
  const tB = level.targets.motorB;

  const motorAStatus = classifyVoltage(motorA, tA);
  const motorBStatus = classifyVoltage(motorB, tB);

  let allNodesOk = true;
  const nodeStatuses = {};
  for (const [nodeId, range] of Object.entries(level.targets.nodes || {})) {
    const val = nodeVoltages[nodeId] ?? 0;
    const ok = val >= range.min && val <= range.max;
    nodeStatuses[nodeId] = { value: val, ok, min: range.min, max: range.max };
    if (!ok) allNodesOk = false;
  }

  const allTargetsMet =
    motorAStatus === 'OPTIMAL' &&
    motorBStatus === 'OPTIMAL' &&
    allNodesOk &&
    backpressures.length === 0;

  return {
    inputVoltage,
    motorA,
    motorB,
    motorAStatus,
    motorBStatus,
    nodeVoltages,
    nodeStatuses,
    flows,
    backpressures,
    allTargetsMet
  };
}

export function classifyVoltage(v, target) {
  if (v > target.overcharge) return 'OVERCHARGE';
  if (v < target.undervolt) return 'UNDERVOLT';
  if (v >= target.min && v <= target.max) return 'OPTIMAL';
  return 'ADJUSTING';
}

export function computeMotorDelta(v, target) {
  const midpoint = (target.min + target.max) / 2;
  if (v >= target.min && v <= target.max) {
    return {
      delta: v - midpoint,
      inRange: true,
      label: `Δ ${(v - midpoint >= 0 ? '+' : '') + (v - midpoint).toFixed(1)}V`
    };
  }
  const edgeDelta = v < target.min ? v - target.min : v - target.max;
  return {
    delta: edgeDelta,
    inRange: false,
    label: edgeDelta < 0 ? `${edgeDelta.toFixed(1)}V LOW` : `+${edgeDelta.toFixed(1)}V HIGH`
  };
}

export function computeAccuracyRatio(snapshot, level) {
  const tA = level.targets.motorA;
  const tB = level.targets.motorB;
  const midA = (tA.min + tA.max) / 2;
  const halfA = Math.max(1, (tA.max - tA.min) / 2);
  const midB = (tB.min + tB.max) / 2;
  const halfB = Math.max(1, (tB.max - tB.min) / 2);

  const errA = Math.abs(snapshot.motorA - midA) / (halfA * 2.5);
  const errB = Math.abs(snapshot.motorB - midB) / (halfB * 2.5);
  return clamp(1 - (errA + errB) / 2, 0, 1);
}

export function calculateLevelScore(state) {
  const level = state.level;
  const accuracy = clamp(state.accuracyAccumulator / Math.max(1, state.accuracySamples), 0, 1);
  const integrityRatio = clamp(state.integrity / 100, 0, 1);

  const timeFactor =
    level.parTime > 0
      ? clamp(1.3 - (state.elapsedTime / (level.parTime * 2.2)) * 0.8, 0.4, 1.25)
      : 1.0;

  const expectedMoves = 14 + level.id * 8;
  const efficiency = clamp(1 - Math.max(0, state.adjustments - expectedMoves) * 0.015, 0.45, 1.0);
  const hazardPenalty = state.hazardHits * 45;

  const rawScore =
    (1200 * accuracy + 900 * integrityRatio + 850 * timeFactor + 650 * efficiency) *
      (0.85 + level.id * 0.12) -
    hazardPenalty;

  const score = Math.max(400, Math.round(rawScore));
  const [s1, s2, s3] = level.starThresholds;
  let stars = 1;
  if (score >= s3) stars = 3;
  else if (score >= s2) stars = 2;
  else if (score >= s1) stars = 1;

  return {
    score,
    stars,
    accuracyPct: Math.round(accuracy * 100),
    integrityPct: Math.round(state.integrity),
    efficiencyPct: Math.round(efficiency * 100),
    elapsedTime: state.elapsedTime
  };
}

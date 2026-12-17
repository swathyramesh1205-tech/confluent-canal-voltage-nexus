import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, getLevelById } from '../levels.js';
import {
  clamp,
  splitVoltage,
  computeInputVoltage,
  computeFloodgateState,
  evaluateNetwork,
  classifyVoltage,
  computeAccuracyRatio,
  calculateLevelScore,
  computeMotorDelta
} from '../physics.js';

function buildTestState(levelId, potValues = {}, switchModes = {}, elapsedTime = 0) {
  const level = getLevelById(levelId);
  return {
    level,
    elapsedTime,
    integrity: 100,
    adjustments: 10,
    hazardHits: 0,
    accuracyAccumulator: 50,
    accuracySamples: 50,
    potentiometers: level.potentiometers.map((p) => ({
      ...p,
      value: potValues[p.id] ?? p.value,
      lockTimer: 0
    })),
    switches: level.switches.map((s) => ({
      ...s,
      modeIndex: switchModes[s.id] ?? s.modeIndex,
      lockTimer: 0
    })),
    floodgates: level.floodgates.map((fg) => ({
      config: fg,
      status: 'OPEN',
      remaining: fg.openDuration,
      progress: 0
    }))
  };
}

test('splitVoltage obeys exact voltage-divider math and clamping', () => {
  assert.deepEqual(splitVoltage(100, 60), { upper: 60, lower: 40 });
  assert.deepEqual(splitVoltage(120, 0), { upper: 0, lower: 120 });
  assert.deepEqual(splitVoltage(120, 100), { upper: 120, lower: 0 });
  assert.deepEqual(splitVoltage(100, -15), { upper: 0, lower: 100 });
  assert.deepEqual(splitVoltage(100, 150), { upper: 100, lower: 0 });
  assert.equal(clamp(42, 10, 90), 42);
});

test('computeInputVoltage stays flat without surge and oscillates with surge', () => {
  const l1 = getLevelById(1);
  assert.equal(computeInputVoltage(l1, 5), 100);

  const l5 = getLevelById(5);
  const v0 = computeInputVoltage(l5, 0);
  const vQuarter = computeInputVoltage(l5, l5.inputSurge.period / 4);
  const vThreeQuarter = computeInputVoltage(l5, (l5.inputSurge.period * 3) / 4);
  assert.equal(v0, 160);
  assert.ok(Math.abs(vQuarter - 170) < 1e-6);
  assert.ok(Math.abs(vThreeQuarter - 150) < 1e-6);
});

test('all 5 levels have valid target configurations and solvable solutions', () => {
  assert.equal(LEVELS.length, 5);

  const s1 = evaluateNetwork(buildTestState(1, { P1: 60 }));
  assert.equal(s1.allTargetsMet, true);

  const s2 = evaluateNetwork(buildTestState(2, { P1: 60, P2: 55 }));
  assert.equal(s2.allTargetsMet, true);

  const s3 = evaluateNetwork(buildTestState(3, { P1: 55, P2: 70, P3: 30 }));
  assert.equal(s3.allTargetsMet, true);

  const s4 = evaluateNetwork(buildTestState(4, { P1: 54, P2: 65, P3: 35 }, { S1: 1, S2: 1 }, 14));
  assert.equal(s4.backpressures.length, 0);
  assert.equal(s4.allTargetsMet, true);

  const s5 = evaluateNetwork(
    buildTestState(5, { P1: 56, P2: 64, P3: 36, P4: 50 }, { S1: 1, S2: 1, S3: 1 }, 15)
  );
  assert.equal(s5.backpressures.length, 0);
  assert.equal(s5.allTargetsMet, true);
});

test('silted floodgates generate backpressure without bypass and clear when bypassed', () => {
  const gate = getLevelById(4).floodgates[0];
  const siltedAt = gate.openDuration + gate.warningDuration - gate.cycleOffset + 1;
  const fgState = computeFloodgateState(gate, siltedAt);
  assert.equal(fgState.status, 'SILTED');

  const unbypassed = evaluateNetwork(buildTestState(4, { P1: 60, P2: 70, P3: 30 }, { S1: 0 }, siltedAt));
  assert.ok(unbypassed.backpressures.length >= 1);
  assert.equal(unbypassed.allTargetsMet, false);

  const bypassed = evaluateNetwork(buildTestState(4, { P1: 54, P2: 65, P3: 35 }, { S1: 1 }, siltedAt));
  assert.equal(bypassed.backpressures.length, 0);
});

test('classifyVoltage and scoring produce accurate statuses and star thresholds', () => {
  const target = { min: 55, max: 65, overcharge: 85, undervolt: 20 };
  assert.equal(classifyVoltage(60, target), 'OPTIMAL');
  assert.equal(classifyVoltage(50, target), 'ADJUSTING');
  assert.equal(classifyVoltage(90, target), 'OVERCHARGE');
  assert.equal(classifyVoltage(10, target), 'UNDERVOLT');

  const st = buildTestState(1, { P1: 60 }, {}, 10);
  const snap = evaluateNetwork(st);
  assert.ok(computeAccuracyRatio(snap, st.level) > 0.9);
  const result = calculateLevelScore(st);
  assert.equal(result.stars, 3);
  assert.ok(result.score >= st.level.starThresholds[2]);
});

test('computeMotorDelta reports exact low, high, and in-range offsets', () => {
  const target = { min: 55, max: 65, overcharge: 85, undervolt: 20 };
  const low = computeMotorDelta(51.5, target);
  assert.equal(low.inRange, false);
  assert.equal(low.label, '-3.5V LOW');

  const high = computeMotorDelta(69.2, target);
  assert.equal(high.inRange, false);
  assert.equal(high.label, '+4.2V HIGH');

  const mid = computeMotorDelta(60, target);
  assert.equal(mid.inRange, true);
  assert.equal(mid.label, 'Δ +0.0V');
});

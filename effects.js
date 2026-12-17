// Procedural Web Audio API sound effects & Canvas particle/visual effects

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.volume = 0.7;
    this.muted = false;
    this.lastSliderSoundAt = 0;
    this.humNodes = null;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setSettings({ volume, muted }) {
    if (typeof volume === 'number') this.volume = Math.max(0, Math.min(1, volume));
    if (typeof muted === 'boolean') this.muted = muted;
    if (this.muted || this.volume <= 0) {
      this.stopMotorHum();
    }
  }

  updateMotorHum(active, motorA = 50, motorB = 50, maxVoltage = 120) {
    if (!active || this.muted || this.volume <= 0) {
      this.stopMotorHum();
      return;
    }
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    if (!this.humNodes) {
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      const gain = ctx.createGain();
      oscA.type = 'sine';
      oscB.type = 'triangle';
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      oscA.connect(gain);
      oscB.connect(gain);
      gain.connect(ctx.destination);
      oscA.start();
      oscB.start();
      this.humNodes = { oscA, oscB, gain };
    }

    const normA = Math.max(0, Math.min(1.2, motorA / Math.max(1, maxVoltage)));
    const normB = Math.max(0, Math.min(1.2, motorB / Math.max(1, maxVoltage)));
    const now = ctx.currentTime;
    this.humNodes.oscA.frequency.setTargetAtTime(58 + normA * 82, now, 0.08);
    this.humNodes.oscB.frequency.setTargetAtTime(64 + normB * 82, now, 0.08);
    this.humNodes.gain.gain.setTargetAtTime(this.volume * 0.022, now, 0.08);
  }

  stopMotorHum() {
    if (!this.humNodes || !this.ctx) return;
    try {
      this.humNodes.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
    } catch {
      // Ignore audio state errors on teardown
    }
  }

  _gain(scale = 1) {
    return Math.max(0.0001, this.volume * scale * 0.25);
  }

  playTone({ freq = 440, endFreq = null, type = 'sine', duration = 0.12, gain = 1, delay = 0 }) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted || this.volume <= 0) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    const peak = this._gain(gain);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playClick() {
    this.playTone({ freq: 620, endFreq: 880, type: 'triangle', duration: 0.065, gain: 0.65 });
  }

  playSliderTick(value) {
    const now = performance.now();
    if (now - this.lastSliderSoundAt < 48) return;
    this.lastSliderSoundAt = now;
    const freq = 260 + (value / 100) * 320;
    this.playTone({ freq, endFreq: freq * 1.06, type: 'sine', duration: 0.04, gain: 0.3 });
  }

  playSwitchToggle() {
    this.playTone({ freq: 340, endFreq: 520, type: 'square', duration: 0.06, gain: 0.45 });
    this.playTone({ freq: 680, endFreq: 960, type: 'triangle', duration: 0.08, gain: 0.45, delay: 0.04 });
  }

  playMotorActivate() {
    this.playTone({ freq: 180, endFreq: 360, type: 'sawtooth', duration: 0.2, gain: 0.35 });
  }

  playEmpWarning() {
    this.playTone({ freq: 520, endFreq: 780, type: 'sawtooth', duration: 0.14, gain: 0.42 });
    this.playTone({ freq: 520, endFreq: 780, type: 'sawtooth', duration: 0.14, gain: 0.42, delay: 0.18 });
  }

  playEmpPulse() {
    this.playTone({ freq: 440, endFreq: 65, type: 'sawtooth', duration: 0.42, gain: 0.9 });
    this.playTone({ freq: 1120, endFreq: 180, type: 'square', duration: 0.25, gain: 0.45 });
  }

  playFloodgateAlarm() {
    this.playTone({ freq: 680, endFreq: 460, type: 'triangle', duration: 0.18, gain: 0.65 });
    this.playTone({ freq: 680, endFreq: 460, type: 'triangle', duration: 0.18, gain: 0.65, delay: 0.22 });
  }

  playLevelComplete() {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => {
      this.playTone({ freq: n, type: 'triangle', duration: 0.24, gain: 0.7, delay: idx * 0.08 });
    });
  }

  playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((n, idx) => {
      this.playTone({ freq: n, type: 'triangle', duration: 0.35, gain: 0.78, delay: idx * 0.09 });
    });
  }

  playGameOver() {
    this.playTone({ freq: 320, endFreq: 110, type: 'sawtooth', duration: 0.45, gain: 0.8 });
    this.playTone({ freq: 210, endFreq: 75, type: 'triangle', duration: 0.5, gain: 0.7, delay: 0.18 });
  }
}

export class EffectsManager {
  constructor() {
    this.particles = [];
    this.shockwaves = [];
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.flashTimer = 0;
    this.flashDuration = 0.4;
    this.flashColor = 'rgba(0, 243, 255, 0.25)';
    this.ambientTime = 0;
  }

  reset() {
    this.particles = [];
    this.shockwaves = [];
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.flashTimer = 0;
  }

  triggerFlash(color = 'rgba(0, 243, 255, 0.25)', duration = 0.4) {
    this.flashColor = color;
    this.flashDuration = Math.max(0.05, duration);
    this.flashTimer = this.flashDuration;
  }

  triggerShake(intensity = 6, duration = 0.35) {
    this.shakeIntensity = intensity;
    this.shakeTimer = duration;
  }

  spawnShockwave(x, y, color = '#00f3ff', maxRadius = 480) {
    this.shockwaves.push({
      x,
      y,
      radius: 12,
      maxRadius,
      alpha: 1,
      color
    });
  }

  spawnSparks(x, y, count = 12, color = '#00f3ff', speed = 130) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const mag = (0.35 + Math.random() * 0.65) * speed;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * mag,
        vy: Math.sin(angle) * mag,
        life: 0.35 + Math.random() * 0.45,
        maxLife: 0.8,
        size: 1.8 + Math.random() * 2.5,
        color,
        glow: true
      });
    }
  }

  spawnVictoryBurst(cx, cy) {
    const palette = ['#00f3ff', '#2979ff', '#00e676', '#ffd54f', '#ffffff'];
    for (let i = 0; i < 42; i++) {
      const angle = (i / 42) * Math.PI * 2 + Math.random() * 0.15;
      const mag = 80 + Math.random() * 240;
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * mag,
        vy: Math.sin(angle) * mag,
        life: 0.9 + Math.random() * 0.9,
        maxLife: 1.8,
        size: 2.5 + Math.random() * 3.5,
        color: palette[i % palette.length],
        glow: true
      });
    }
  }

  update(dt) {
    this.ambientTime += dt;

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.radius += (s.maxRadius - s.radius) * Math.min(1, dt * 6.5) + 180 * dt;
      s.alpha = Math.max(0, 1 - s.radius / s.maxRadius);
      if (s.alpha <= 0.02 || s.radius >= s.maxRadius) {
        this.shockwaves.splice(i, 1);
      }
    }
  }

  getShakeOffset(enabled) {
    if (!enabled || this.shakeTimer <= 0) return { x: 0, y: 0 };
    const damper = this.shakeTimer * 2.5;
    return {
      x: (Math.random() * 2 - 1) * this.shakeIntensity * damper,
      y: (Math.random() * 2 - 1) * this.shakeIntensity * damper
    };
  }

  render(ctx) {
    // Shockwaves
    for (const s of this.shockwaves) {
      ctx.save();
      ctx.globalAlpha = s.alpha * 0.85;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 4;
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.glow) {
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (this.flashTimer > 0) {
      const alpha = this.flashTimer / this.flashDuration;
      ctx.save();
      ctx.globalAlpha = alpha;
      const grad = ctx.createRadialGradient(640, 360, 220, 640, 360, 740);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(1, this.flashColor);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1280, 720);
      ctx.restore();
    }
  }
}

/**
 * Draw an animated hydro-electric canal path between polyline points.
 */
export function drawAnimatedCanal(ctx, points, options = {}) {
  const {
    voltage = 40,
    maxVoltage = 100,
    time = 0,
    width = 20,
    blocked = false,
    bypassed = false,
    highlight = false
  } = options;

  if (!points || points.length < 2) return;

  const intensity = Math.max(0.12, Math.min(1, voltage / Math.max(1, maxVoltage)));

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Outer concrete/metallic aqueduct walls
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.strokeStyle = blocked ? '#441a24' : '#0f2854';
  ctx.lineWidth = width + 8;
  ctx.stroke();

  // Inner channel bed
  ctx.strokeStyle = blocked ? '#1c0b12' : '#06142e';
  ctx.lineWidth = width;
  ctx.stroke();

  // Flowing luminous water stream
  ctx.strokeStyle = blocked
    ? 'rgba(255, 70, 96, 0.5)'
    : bypassed
    ? `rgba(0, 230, 118, ${0.35 + intensity * 0.55})`
    : `rgba(0, 210, 255, ${0.28 + intensity * 0.65})`;
  ctx.lineWidth = Math.max(4, width * (0.4 + intensity * 0.45));
  if (highlight || intensity > 0.55) {
    ctx.shadowColor = blocked ? '#ff3d57' : bypassed ? '#00e676' : '#00f3ff';
    ctx.shadowBlur = 12;
  }
  ctx.stroke();

  // Animated flow dashes (water pulses)
  const flowSpeed = blocked ? 12 : 45 + intensity * 120;
  ctx.setLineDash([12, 16]);
  ctx.lineDashOffset = -(time * flowSpeed);
  ctx.strokeStyle = blocked
    ? 'rgba(255, 160, 175, 0.7)'
    : `rgba(195, 252, 255, ${0.35 + intensity * 0.6})`;
  ctx.lineWidth = Math.max(2, width * 0.26);
  ctx.stroke();

  ctx.restore();
}

/**
 * Zero-asset procedural Web Audio foley synthesizer for 2d.wtf.
 * Produces tactile clacks, boings, katana slices, cute creature chirps,
 * vortex hums, and 1D glitch sweeps without loading any external files.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;
  private lastClackAt = 0;
  private vortexOsc: OscillatorNode | null = null;
  private vortexGain: GainNode | null = null;

  public unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setEnabled(val: boolean) {
    this.enabled = val;
    if (!val) {
      this.stopVortex();
    }
  }

  /** Tactile impact clack scaled by collision speed */
  public playClack(intensity: number, metallic = false) {
    if (!this.enabled || !this.ctx) return;
    const now = performance.now();
    if (now - this.lastClackAt < 38) return;
    this.lastClackAt = now;

    const clamped = Math.min(1, Math.max(0.08, intensity));
    const t = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    if (metallic) {
      osc.type = 'triangle';
      const base = 180 + Math.random() * 60;
      osc.frequency.setValueAtTime(base * 1.4, t);
      osc.frequency.exponentialRampToValueAtTime(base * 0.5, t + 0.14);
      gain.gain.setValueAtTime(clamped * 0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    } else {
      osc.type = 'sine';
      const base = 140 + Math.random() * 190;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(45, base * 0.35), t + 0.065);
      gain.gain.setValueAtTime(clamped * 0.13, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    }

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  /** Springy rubber boing */
  public playBoing(pitchMul = 1) {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190 * pitchMul, t);
    osc.frequency.exponentialRampToValueAtTime(480 * pitchMul, t + 0.09);
    osc.frequency.exponentialRampToValueAtTime(260 * pitchMul, t + 0.22);

    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  /** Crisp katana slice shing + snap */
  public playSlice() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;

    // Metallic sweep
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1400, t);
    osc.frequency.exponentialRampToValueAtTime(320, t + 0.13);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2200, t);
    filter.Q.value = 3;

    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  /** Cute doodle creature squeak/chirp */
  public playChirp(excited = false) {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const startF = excited ? 520 + Math.random() * 200 : 380 + Math.random() * 160;
    const endF = excited ? startF * 1.65 : startF * 1.3;
    osc.frequency.setValueAtTime(startF, t);
    osc.frequency.exponentialRampToValueAtTime(endF, t + 0.07);
    osc.frequency.exponentialRampToValueAtTime(startF * 0.9, t + 0.12);

    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  /** Explosive shockwave boom */
  public playBoom() {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;

    // Sub drop
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(32, t + 0.32);
    gain.gain.setValueAtTime(0.28, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.36);

    // Filtered noise burst
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.18);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.exponentialRampToValueAtTime(140, t + 0.18);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.2, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(t);
  }

  /** Dramatic break-the-plane chord */
  public playShatter() {
    if (!this.enabled || !this.ctx) return;
    this.playBoom();
    const notes = [330, 415, 523, 660];
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const t = this.ctx.currentTime + idx * 0.025;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.65, t + 0.12);
      gain.gain.setValueAtTime(0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  /** Dimension squash / pop */
  public playFlatten(toFlat: boolean) {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1200;

    if (toFlat) {
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(75, t + 0.25);
    } else {
      osc.frequency.setValueAtTime(85, t);
      osc.frequency.exponentialRampToValueAtTime(560, t + 0.2);
    }
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.28);
  }

  /** Subtle UI click */
  public playTick(high = false) {
    if (!this.enabled || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(high ? 880 : 620, t);
    osc.frequency.exponentialRampToValueAtTime(high ? 440 : 280, t + 0.035);
    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.045);
  }

  public startVortex() {
    if (!this.enabled || !this.ctx || this.vortexOsc) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(68, t);
    osc.frequency.linearRampToValueAtTime(115, t + 1.2);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.14, t + 0.2);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    this.vortexOsc = osc;
    this.vortexGain = gain;
  }

  public stopVortex() {
    if (!this.ctx || !this.vortexOsc || !this.vortexGain) return;
    const t = this.ctx.currentTime;
    try {
      this.vortexGain.gain.cancelScheduledValues(t);
      this.vortexGain.gain.setValueAtTime(this.vortexGain.gain.value, t);
      this.vortexGain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      this.vortexOsc.stop(t + 0.1);
    } catch {
      // ignore if already stopped
    }
    this.vortexOsc = null;
    this.vortexGain = null;
  }

  /** Victory fanfare when catching runaway button */
  public playFanfare() {
    if (!this.enabled || !this.ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      if (!this.ctx) return;
      const t = this.ctx.currentTime + i * 0.075;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }
}

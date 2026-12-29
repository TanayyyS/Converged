/**
 * Original procedural sound design (Web Audio API, no audio assets).
 * Everything is synthesised: a very quiet cosmic bed, airy movement, a low
 * absorption pulse, a warm tactile landing tick and a restrained final chord.
 * Audio stays off until a user gesture enables it, and failures are silent —
 * the experience never depends on sound.
 */

type ToneOpts = {
  freq: number;
  endFreq?: number;
  type?: OscillatorType;
  gain: number;
  attack?: number;
  decay: number;
  when?: number;
};

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bedFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = false;
  private bedStarted = false;
  private lastLand = 0;
  private lastWhoosh = 0;

  get isEnabled(): boolean {
    return this.enabled;
  }

  private ensure(): boolean {
    if (typeof window === 'undefined') return false;
    if (this.ctx) return true;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return false;
    try {
      this.ctx = new Ctor();
    } catch {
      return false;
    }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.attack.value = 0.01;
    comp.release.value = 0.25;
    this.master.connect(comp).connect(ctx.destination);

    // 2 s of pink-ish noise shared by every textured cue.
    const len = Math.floor(ctx.sampleRate * 2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099;
      b1 = 0.963 * b1 + white * 0.2965;
      b2 = 0.57 * b2 + white * 1.0526;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.18;
    }
    this.noiseBuffer = buf;
    return true;
  }

  async setEnabled(on: boolean): Promise<void> {
    this.enabled = on;
    if (!this.ensure() || !this.ctx || !this.master) return;
    const ctx = this.ctx;
    try {
      if (on) {
        if (ctx.state === 'suspended') await ctx.resume();
        this.master.gain.cancelScheduledValues(ctx.currentTime);
        this.master.gain.setTargetAtTime(0.24, ctx.currentTime, 0.35);
        this.startBed();
      } else {
        this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
      }
    } catch {
      this.enabled = false;
    }
  }

  private startBed(): void {
    if (this.bedStarted || !this.ctx || !this.master || !this.noiseBuffer) return;
    this.bedStarted = true;
    const ctx = this.ctx;

    const bed = ctx.createGain();
    bed.gain.value = 0.0;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 220;
    filter.Q.value = 0.6;
    this.bedFilter = filter;
    bed.connect(filter).connect(this.master);
    bed.gain.setTargetAtTime(0.22, ctx.currentTime, 2.5);

    // Deep, slow-moving drone (fifth, slightly detuned).
    const oscA = ctx.createOscillator();
    oscA.type = 'sine';
    oscA.frequency.value = 55;
    const oscB = ctx.createOscillator();
    oscB.type = 'sine';
    oscB.frequency.value = 82.6;
    const gA = ctx.createGain();
    gA.gain.value = 0.5;
    const gB = ctx.createGain();
    gB.gain.value = 0.22;
    oscA.connect(gA).connect(bed);
    oscB.connect(gB).connect(bed);
    oscA.start();
    oscB.start();

    // Slow filter breathing (period ~19 s).
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 1 / 19;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 70;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();

    // Almost inaudible air.
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;
    const nf = ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.value = 520;
    nf.Q.value = 0.4;
    const ng = ctx.createGain();
    ng.gain.value = 0.05;
    noise.connect(nf).connect(ng).connect(bed);
    noise.start();
  }

  /** 0 idle → 1 high energy. Moves the bed filter and a sub pulse. */
  setEnergy(level: number): void {
    if (!this.enabled || !this.ctx || !this.bedFilter) return;
    const t = this.ctx.currentTime;
    this.bedFilter.frequency.setTargetAtTime(170 + level * 260, t, 0.6);
  }

  private tone({ freq, endFreq, type = 'sine', gain, attack = 0.02, decay, when = 0 }: ToneOpts): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + decay);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + attack + decay + 0.05);
  }

  private noiseBurst(opts: {
    type: BiquadFilterType;
    freq: number;
    endFreq?: number;
    q?: number;
    gain: number;
    attack?: number;
    decay: number;
    when?: number;
  }): void {
    if (!this.ctx || !this.master || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + (opts.when ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = opts.type;
    f.frequency.setValueAtTime(opts.freq, t);
    if (opts.endFreq) f.frequency.exponentialRampToValueAtTime(Math.max(30, opts.endFreq), t + opts.decay);
    f.Q.value = opts.q ?? 0.8;
    const g = ctx.createGain();
    const attack = opts.attack ?? 0.02;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(opts.gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + opts.decay);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + attack + opts.decay + 0.05);
  }

  /** Soft airy entry of a batch of photographs. */
  arrival(): void {
    if (!this.enabled) return;
    const now = performance.now();
    if (now - this.lastWhoosh < 400) return;
    this.lastWhoosh = now;
    this.noiseBurst({ type: 'bandpass', freq: 500, endFreq: 1500, q: 0.7, gain: 0.11, attack: 0.25, decay: 0.9 });
  }

  /** Accelerating orbital texture. */
  orbit(intensity: number): void {
    if (!this.enabled) return;
    this.noiseBurst({ type: 'bandpass', freq: 260, endFreq: 620 + intensity * 500, q: 1.2, gain: 0.05, attack: 0.4, decay: 1.6 });
  }

  /** Restrained low-frequency pulse as photographs cross the horizon. */
  absorb(): void {
    if (!this.enabled) return;
    const now = performance.now();
    if (now - this.lastLand < 90) return;
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, t);
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.5);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.62);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.7);
  }

  /** Warm tactile tick when a photograph settles into a folder. */
  land(folderIndex: number): void {
    if (!this.enabled) return;
    const now = performance.now();
    if (now - this.lastLand < 65) return;
    this.lastLand = now;
    const scale = [392, 440, 523.25, 587.33, 659.25, 783.99, 880];
    const base = scale[Math.abs(folderIndex) % scale.length];
    this.noiseBurst({ type: 'highpass', freq: 2400, gain: 0.05, attack: 0.004, decay: 0.05 });
    this.tone({ freq: base, endFreq: base * 0.985, gain: 0.035, attack: 0.006, decay: 0.2 });
  }

  /** Short, elegant harmonic resolution on completion. */
  complete(): void {
    if (!this.enabled) return;
    const notes = [146.83, 220, 329.63, 440, 659.25];
    notes.forEach((f, i) => {
      this.tone({ freq: f, gain: 0.055 - i * 0.006, attack: 0.18, decay: 2.4, when: i * 0.07 });
    });
    this.noiseBurst({ type: 'lowpass', freq: 900, endFreq: 300, gain: 0.03, attack: 0.4, decay: 2.2 });
  }
}

export const sound = new SoundEngine();

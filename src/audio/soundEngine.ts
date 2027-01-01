const key = 'converged.sound';
const names = ['film', 'mark', 'click', 'undo', 'latch', 'paper', 'dip', 'rush', 'release'] as const;
type Cue = (typeof names)[number];
type Bus = 'air' | 'motion' | 'ui';
class SoundEngine {
  private ctx?: AudioContext;
  private buses?: Record<Bus, GainNode>;
  private buffers = new Map<Cue, AudioBuffer>();
  private active = new Set<AudioBufferSourceNode>();
  private loading?: Promise<void>;
  private enabled = false;
  private filmStart?: number;
  private rush?: ReturnType<SoundEngine['play']>;
  private captured = false;
  private ticks = new Map<Cue, number>();

  restore() {
    try {
      if (localStorage.getItem(key) !== 'on' || !window.AudioContext) return false;
      this.init();
      if (this.ctx?.state !== 'running') {
        // Wait for an activation without playing deferred one-shots.
        document.addEventListener('pointerdown', this.unlock, { once: true });
        document.addEventListener('keydown', this.unlock, { once: true });
      }
      this.enabled = true;
      return true;
    } catch {
      return false;
    }
  }
  private unlock = () => {
    if (this.enabled) void this.ctx?.resume().catch(() => {});
    document.removeEventListener('pointerdown', this.unlock);
    document.removeEventListener('keydown', this.unlock);
  };
  private init() {
    if (this.ctx) return;
    const ctx = (this.ctx = new AudioContext());
    const master = ctx.createGain();
    master.gain.value = 0.52;
    master.connect(ctx.destination);
    const bus = () => {
      const node = ctx.createGain();
      node.connect(master);
      return node;
    };
    this.buses = { air: bus(), motion: bus(), ui: bus() };
    this.loading = Promise.all(
      names.map(async (name) => {
        const res = await fetch('/sounds/' + name + '.mp3');
        const decoded = await ctx.decodeAudioData(await res.arrayBuffer());
        if (ctx === this.ctx) this.buffers.set(name, decoded);
      }),
    )
      .then(() => {})
      .catch(() => {
        /* Leave usable cues available. */
      });
  }
  async setEnabled(on: boolean) {
    this.enabled = on;
    try {
      localStorage.setItem(key, on ? 'on' : 'off');
    } catch {
      /* Private window */
    }
    if (!on) {
      this.fade();
      return true;
    }
    try {
      this.init();
      await this.ctx!.resume();
      await this.loading;
      if (!this.buffers.size) throw Error('No playable effects');
      return true;
    } catch {
      this.enabled = false;
      return false;
    }
  }
  private play(name: Cue, volume: number, bus: Bus = 'ui', offset = 0) {
    const ctx = this.ctx,
      buffer = this.buffers.get(name);
    if (
      !ctx ||
      !buffer ||
      !this.enabled ||
      document.hidden ||
      ctx.state !== 'running' ||
      !this.buses ||
      this.active.size >= 6 ||
      offset >= buffer.duration
    )
      return;
    const now = ctx.currentTime;
    if (bus === 'ui') {
      if (now - (this.ticks.get(name) ?? -1) < (name === 'paper' ? 0.28 : 0.075)) return;
      this.ticks.set(name, now);
      const air = this.buses.air.gain;
      air.cancelScheduledValues(now);
      air.setTargetAtTime(0.48, now, 0.014);
      air.setTargetAtTime(1, now + 0.13, 0.09);
    }
    const src = ctx.createBufferSource(),
      pan = ctx.createStereoPanner(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain();
    src.buffer = buffer;
    filter.frequency.value = 18500;
    gain.gain.value = 0;
    gain.gain.linearRampToValueAtTime(volume, now + 0.006);
    src.connect(filter).connect(pan).connect(gain).connect(this.buses[bus]);
    this.active.add(src);
    src.onended = () => {
      this.active.delete(src);
      src.disconnect();
      pan.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    src.start(now, offset);
    return { src, pan, filter, gain };
  }
  fade() {
    const now = this.ctx?.currentTime ?? 0;
    for (const bus of Object.values(this.buses ?? {}) as GainNode[]) {
      bus.gain.cancelScheduledValues(now);
      bus.gain.setTargetAtTime(0, now, 0.004);
      bus.gain.setTargetAtTime(1, now + 0.021, 0.005);
    }
    for (const src of this.active) src.stop(now + 0.02);
    this.active.clear();
    this.filmStart = undefined;
    this.rush = undefined;
  }
  opening(seconds: number) {
    if (!this.enabled || !this.ctx) return;
    if (this.filmStart !== undefined) {
      if (Math.abs(this.ctx.currentTime - this.filmStart - seconds) < 0.085 || seconds > 10.9) return;
      this.fade();
    }
    if (this.play('film', 0.58, 'air', seconds)) this.filmStart = this.ctx.currentTime - seconds;
  }
  motion(x: number, z: number, t: number, total: number) {
    if (!this.enabled || !this.ctx || this.captured) return;
    if (t >= total - 0.065) {
      this.captured = true;
      this.fade();
      if (t < total + 0.12) this.play('dip', 0.68);
      return;
    }
    this.rush ??= this.play('rush', 0.18, 'motion', t);
    if (!this.rush) return;
    const { pan, filter, gain, src } = this.rush;
    const now = this.ctx.currentTime,
      k = Math.max(0, 1 - (total - t) / 0.65);
    src.playbackRate.setTargetAtTime(0.85 + k * 0.7, now, 0.05);
    pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, x * 0.48 * (1 - k))), now, 0.045);
    filter.frequency.setTargetAtTime(1350 + z * 1120 + k * 1200, now, 0.056);
    gain.gain.setTargetAtTime((0.24 + z * 0.12 + k * 0.13) * (1 - k ** 6), now, 0.03);
  }
  mark() {
    this.play('mark', 0.52);
  }
  tick() {
    this.play('click', 0.38);
  }
  paper() {
    this.play('paper', 0.27);
  }
  edit(undo: boolean) {
    if (undo) this.play('undo', 0.44);
    else this.tick();
  }
  capture() {
    this.captured = false;
    this.tick();
  }
  shuffle() {
    this.play('release', 0.37, 'motion');
  }
  complete() {
    this.play('mark', 0.39);
  }
  exportDone() {
    this.play('latch', 0.57);
  }
  error() {
    this.play('dip', 0.56);
  }
  cancel() {
    this.fade();
    this.play('release', 0.32);
  }
  dispose() {
    this.enabled = false;
    this.unlock();
    this.fade();
    void this.ctx?.close();
    this.ctx = undefined;
    this.buses = undefined;
    this.loading = undefined;
    this.buffers.clear();
    this.ticks.clear();
    this.enabled = false;
  }
}
export const sound = new SoundEngine();

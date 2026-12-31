// Short, user-enabled cues only. No audio graph is created on page load.
class SoundEngine {
  private ctx?: AudioContext;
  private enabled = false;
  async setEnabled(on: boolean) {
    this.enabled = on;
    try {
      if (on) {
        this.ctx ??= new AudioContext();
        await this.ctx.resume();
        this.converge();
      } else await this.ctx?.suspend();
    } catch {
      this.enabled = false;
    }
  }
  private pulse(start: number, end: number, delay: number) {
    const ctx = this.ctx;
    if (!ctx || !this.enabled) return;
    const osc = ctx.createOscillator(),
      gain = ctx.createGain(),
      t = ctx.currentTime + delay;
    osc.frequency.setValueAtTime(start, t);
    osc.frequency.exponentialRampToValueAtTime(end, t + 0.32);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.025, t + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.64);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.66);
  }
  converge() {
    this.pulse(247, 330, 0);
    this.pulse(440, 330, 0.08);
  }
  complete() {
    this.pulse(523, 525, 0);
  }
}
export const sound = new SoundEngine();

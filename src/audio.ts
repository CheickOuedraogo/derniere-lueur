// Effets sonores synthétisés (aucun fichier audio nécessaire).

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private last: Record<string, number> = {};
  muted = localStorage.getItem('derniere-lueur:muted') === '1';

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.3;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    } catch {
      this.ctx = null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('derniere-lueur:muted', this.muted ? '1' : '0');
    return this.muted;
  }

  private tone(f1: number, f2: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, freq: number, delay = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(60, freq / 5), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t);
    s.stop(t + dur + 0.02);
  }

  play(name: string) {
    if (this.muted || !this.ctx) return;
    const now = performance.now();
    if (now - (this.last[name] ?? 0) < 45) return;
    this.last[name] = now;
    switch (name) {
      case 'swing': this.noise(0.12, 0.12, 3000); break;
      case 'hit': this.tone(260, 90, 0.1, 'square', 0.14); this.noise(0.08, 0.1, 1800); break;
      case 'gather': this.tone(420, 640, 0.09, 'triangle', 0.2); break;
      case 'chop': this.noise(0.1, 0.18, 900); this.tone(180, 110, 0.08, 'triangle', 0.16); break;
      case 'kill': this.tone(500, 160, 0.16, 'sawtooth', 0.12); break;
      case 'build': this.tone(330, 520, 0.09, 'sine', 0.22); this.noise(0.07, 0.1, 1200); break;
      case 'remove': this.tone(380, 200, 0.1, 'triangle', 0.18); break;
      case 'error': this.tone(150, 110, 0.14, 'square', 0.14); break;
      case 'turret': this.tone(900, 420, 0.07, 'square', 0.07); break;
      case 'spit': this.tone(300, 600, 0.12, 'sine', 0.14); break;
      case 'boom': this.noise(0.5, 0.45, 1400); this.tone(110, 35, 0.4, 'sine', 0.4); break;
      case 'hurt': this.tone(200, 70, 0.2, 'sawtooth', 0.2); break;
      case 'lhhit': this.tone(120, 60, 0.18, 'square', 0.18); break;
      case 'dash': this.noise(0.18, 0.14, 4000); break;
      case 'pour': this.tone(180 + Math.random() * 60, 120, 0.06, 'sine', 0.08); break;
      case 'door': this.noise(0.15, 0.12, 600); this.tone(220, 160, 0.12, 'triangle', 0.12); break;
      case 'block': this.tone(1200, 900, 0.06, 'square', 0.08); this.tone(600, 500, 0.08, 'triangle', 0.1); break;
      case 'card': this.tone(660, 990, 0.18, 'sine', 0.18); this.tone(880, 1320, 0.22, 'sine', 0.12, 0.08); break;
      case 'banner': this.tone(220, 220, 0.5, 'triangle', 0.14); this.tone(330, 330, 0.5, 'triangle', 0.1, 0.05); break;
      case 'upgrade':
        [440, 554, 659, 880].forEach((f, i) => this.tone(f, f, 0.14, 'triangle', 0.2, i * 0.07));
        break;
      case 'horn':
        this.tone(110, 98, 1.1, 'sawtooth', 0.22);
        this.tone(165, 147, 1.1, 'sawtooth', 0.12);
        break;
      case 'dawn':
        [392, 523, 659, 784].forEach((f, i) => this.tone(f, f, 0.3, 'sine', 0.2, i * 0.12));
        break;
      case 'boss':
        this.tone(70, 50, 1.4, 'sawtooth', 0.3);
        this.noise(1.0, 0.3, 700);
        break;
      case 'over':
        [330, 294, 247, 196].forEach((f, i) => this.tone(f, f * 0.95, 0.4, 'triangle', 0.25, i * 0.25));
        break;
    }
  }
}

// Tout l'audio est synthétisé avec WebAudio : aucun fichier son.
//  - effets sonores (bruitages)
//  - ambiance : vagues, vent la nuit, grillons, bourdonnement du faisceau
//  - musique générative qui suit l'ambiance du jeu (menu, jour, crépuscule, nuit, boss)

export type Mood = 'none' | 'menu' | 'day' | 'dusk' | 'night' | 'boss';

export interface AudioState {
  mood: Mood;
  /** 0..1 : tension de la nuit (nombre de monstres, phare touché…) */
  intensity: number;
  /** 0..1 : obscurité */
  dark: number;
  /** 0 éteint, 1 faisceau tenu, 2 faisceau concentré */
  beam: number;
}

const SETTINGS_KEY = 'derniere-lueur:audio';
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

interface Song {
  bpm: number;
  /** accords (notes MIDI), un par mesure */
  chords: number[][];
  /** gamme pour les mélodies */
  scale: number[];
}

// A = 57 (la grave), C = 60 (do du milieu)
const SONGS: Record<Exclude<Mood, 'none'>, Song> = {
  menu: { bpm: 68, chords: [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 60, 64], [55, 59, 62, 67]], scale: [69, 72, 74, 76, 79, 81, 84] },
  day: { bpm: 96, chords: [[48, 55, 60, 64], [45, 52, 57, 60], [41, 48, 57, 60], [43, 50, 55, 59]], scale: [72, 74, 76, 79, 81, 84, 86, 88] },
  dusk: { bpm: 84, chords: [[45, 52, 57, 60], [41, 48, 57, 60], [38, 50, 53, 57], [40, 52, 56, 59]], scale: [69, 71, 72, 74, 76, 77, 80, 81] },
  night: { bpm: 80, chords: [[45, 52, 57, 60], [45, 52, 57, 60], [41, 48, 53, 57], [40, 47, 52, 56]], scale: [69, 72, 74, 76, 79, 81] },
  boss: { bpm: 132, chords: [[38, 50, 53, 57], [46, 50, 53, 58], [48, 52, 55, 60], [45, 49, 52, 57]], scale: [62, 64, 65, 67, 69, 70, 73, 74] },
};

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicFade: GainNode | null = null;
  private ambBus: GainNode | null = null;
  private verb: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private last: Record<string, number> = {};

  // réglages (mémorisés dans le navigateur)
  muted = false;
  music = 0.55;
  effects = 0.8;

  // ambiance continue
  private waves: GainNode | null = null;
  private wind: GainNode | null = null;
  private hum: { gain: GainNode; filt: BiquadFilterNode; osc: OscillatorNode[] } | null = null;

  // séquenceur musical
  private mood: Mood = 'none';
  private playing: Mood = 'none';
  private switchAt = 0;
  private nextStep = 0;
  private step = 0;
  private bar = 0;
  private timer = 0;
  private melody = 3;
  private state: AudioState = { mood: 'none', intensity: 0, dark: 0, beam: 0 };

  constructor() {
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
      if (typeof s.music === 'number') this.music = s.music;
      if (typeof s.effects === 'number') this.effects = s.effects;
      this.muted = s.muted ?? localStorage.getItem('derniere-lueur:muted') === '1';
    } catch {
      /* ignore */
    }
  }

  private saveSettings() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ music: this.music, effects: this.effects, muted: this.muted }));
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      comp.connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(comp);

      this.sfxBus = ctx.createGain();
      this.musicBus = ctx.createGain();
      this.musicFade = ctx.createGain();
      this.ambBus = ctx.createGain();
      this.sfxBus.connect(this.master);
      this.musicFade.connect(this.musicBus).connect(this.master);
      this.ambBus.connect(this.master);
      this.applyVolumes();

      // bruit blanc (2 s, en boucle pour les ambiances)
      const len = ctx.sampleRate * 2;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      // réverbération : réponse impulsionnelle synthétique
      const conv = ctx.createConvolver();
      const ir = ctx.createBuffer(2, ctx.sampleRate * 2.4, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
      }
      conv.buffer = ir;
      this.verb = ctx.createGain();
      this.verb.gain.value = 0.35;
      this.verb.connect(conv).connect(this.master);

      this.startAmbience();
      this.nextStep = ctx.currentTime + 0.1;
      this.timer = window.setInterval(() => this.schedule(), 50);
    } catch {
      this.ctx = null;
    }
  }

  /* ------------------------------------------------------------------ */
  /* réglages                                                            */
  /* ------------------------------------------------------------------ */

  private applyVolumes() {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.musicBus || !this.ambBus || !this.master) return;
    const t = ctx.currentTime;
    this.sfxBus.gain.setTargetAtTime(0.42 * this.effects, t, 0.05);
    this.ambBus.gain.setTargetAtTime(0.5 * this.effects, t, 0.05);
    this.musicBus.gain.setTargetAtTime(1.2 * this.music, t, 0.05);
    this.master.gain.setTargetAtTime(this.muted ? 0 : 1, t, 0.05);
  }

  toggleMute() {
    this.muted = !this.muted;
    this.saveSettings();
    this.applyVolumes();
    return this.muted;
  }

  setVolumes(music: number, effects: number) {
    this.music = Math.max(0, Math.min(1, music));
    this.effects = Math.max(0, Math.min(1, effects));
    if (this.muted && (music > 0 || effects > 0)) this.muted = false;
    this.saveSettings();
    this.applyVolumes();
  }

  /** appelé à chaque image : ambiance et musique suivent l'état du jeu */
  update(s: AudioState) {
    this.state = s;
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    if (s.mood !== this.mood) {
      this.mood = s.mood;
      // fondu de sortie, puis le nouveau morceau démarre en début de mesure
      this.musicFade?.gain.setTargetAtTime(0, t, 0.35);
      this.switchAt = t + 1.3;
    }
    if (this.waves) this.waves.gain.setTargetAtTime(0.1 + 0.04 * s.dark, t, 0.5);
    if (this.wind) this.wind.gain.setTargetAtTime(0.09 * s.dark + 0.05 * s.intensity * s.dark, t, 0.8);
    if (this.hum) {
      const on = s.beam > 0 ? 1 : 0;
      this.hum.gain.gain.setTargetAtTime(on * (s.beam > 1 ? 0.075 : 0.04), t, 0.08);
      this.hum.filt.frequency.setTargetAtTime(s.beam > 1 ? 1500 : 520, t, 0.1);
      const base = s.beam > 1 ? 62 : 55;
      this.hum.osc[0].frequency.setTargetAtTime(base, t, 0.15);
      this.hum.osc[1].frequency.setTargetAtTime(base * 2.01, t, 0.15);
    }
  }

  /* ------------------------------------------------------------------ */
  /* briques de synthèse                                                 */
  /* ------------------------------------------------------------------ */

  private env(g: GainNode, t: number, a: number, peak: number, dur: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  private tone(f1: number, f2: number, dur: number, type: OscillatorType, vol: number, delay = 0, wet = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    this.env(g, t, 0.005, vol, dur);
    o.connect(g).connect(this.sfxBus);
    if (wet && this.verb) {
      const w = ctx.createGain();
      w.gain.value = wet;
      g.connect(w).connect(this.verb);
    }
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noise(dur: number, vol: number, freq: number, delay = 0, type: BiquadFilterType = 'lowpass', sweep = 5) {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.noiseBuf) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(60, freq / sweep), t + dur);
    const g = ctx.createGain();
    this.env(g, t, 0.004, vol, dur);
    s.connect(f).connect(g).connect(this.sfxBus);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }

  /* instruments de la musique (programmés à un instant précis) */

  private mOut(g: GainNode, wet: number) {
    g.connect(this.musicFade!);
    if (wet && this.verb && this.ctx) {
      const w = this.ctx.createGain();
      w.gain.value = wet;
      g.connect(w).connect(this.verb);
    }
  }

  private pad(notes: number[], t: number, dur: number, vol: number, bright = 1400) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.3);
    g.gain.linearRampToValueAtTime(vol * 0.8, t + dur * 0.75);
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.4);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = bright;
    f.connect(g);
    this.mOut(g, 0.6);
    for (const n of notes) {
      for (const det of [-6, 6]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = mtof(n);
        o.detune.value = det;
        o.connect(f);
        o.start(t);
        o.stop(t + dur + 0.5);
      }
    }
  }

  private pluck(n: number, t: number, vol: number, dur = 0.4, type: OscillatorType = 'triangle', wet = 0.35) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = mtof(n);
    this.env(g, t, 0.004, vol, dur);
    o.connect(g);
    this.mOut(g, wet);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private bell(n: number, t: number, vol: number) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    this.env(g, t, 0.003, vol, 2.2);
    this.mOut(g, 0.8);
    for (const [ratio, v] of [[1, 1], [2.76, 0.35], [5.4, 0.12]]) {
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = mtof(n) * ratio;
      og.gain.value = v;
      o.connect(og).connect(g);
      o.start(t);
      o.stop(t + 2.3);
    }
  }

  private bass(n: number, t: number, dur: number, vol: number, type: OscillatorType = 'triangle') {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = mtof(n);
    f.type = 'lowpass';
    f.frequency.value = 420;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.setValueAtTime(vol, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g);
    this.mOut(g, 0);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private kick(t: number, vol: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(130, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
    this.env(g, t, 0.003, vol, 0.28);
    o.connect(g);
    this.mOut(g, 0);
    o.start(t);
    o.stop(t + 0.3);
  }

  private perc(t: number, vol: number, freq: number, dur: number, type: BiquadFilterType = 'highpass') {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    this.env(g, t, 0.002, vol, dur);
    s.connect(f).connect(g);
    this.mOut(g, 0.15);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }

  private cricket(t: number) {
    const ctx = this.ctx!;
    if (!this.ambBus) return;
    const f = 4200 + Math.random() * 900;
    for (let k = 0; k < 3; k++) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      const s = t + k * 0.055;
      this.env(g, s, 0.006, 0.018, 0.04);
      o.connect(g).connect(this.ambBus);
      o.start(s);
      o.stop(s + 0.06);
    }
  }

  /* ------------------------------------------------------------------ */
  /* ambiance continue                                                   */
  /* ------------------------------------------------------------------ */

  private loopNoise(type: BiquadFilterType, freq: number, q: number, lfoHz: number, lfoDepth: number): GainNode {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    // la houle : le filtre s'ouvre et se ferme lentement
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = lfoHz;
    lg.gain.value = lfoDepth;
    lfo.connect(lg).connect(f.frequency);
    s.connect(f).connect(g).connect(this.ambBus!);
    s.start();
    lfo.start();
    return g;
  }

  private startAmbience() {
    const ctx = this.ctx!;
    this.waves = this.loopNoise('lowpass', 420, 0.4, 0.09, 260);
    this.wind = this.loopNoise('bandpass', 520, 0.8, 0.05, 300);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 520;
    filt.Q.value = 6;
    const osc = [ctx.createOscillator(), ctx.createOscillator()];
    osc[0].type = 'sawtooth';
    osc[1].type = 'sawtooth';
    osc[0].frequency.value = 55;
    osc[1].frequency.value = 110.5;
    for (const o of osc) {
      o.connect(filt);
      o.start();
    }
    filt.connect(gain).connect(this.sfxBus!);
    this.hum = { gain, filt, osc };
  }

  /* ------------------------------------------------------------------ */
  /* séquenceur musical                                                  */
  /* ------------------------------------------------------------------ */

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (this.nextStep < now - 0.5) this.nextStep = now + 0.05; // onglet en arrière-plan : on se recale
    while (this.nextStep < now + 0.25) {
      const t = this.nextStep;
      if (this.playing !== this.mood && t >= this.switchAt) {
        this.playing = this.mood;
        this.step = 0;
        this.bar = 0;
        this.musicFade!.gain.cancelScheduledValues(t);
        this.musicFade!.gain.setTargetAtTime(1, t, 0.6);
      }
      const song = this.playing === 'none' ? null : SONGS[this.playing];
      const bpm = song?.bpm ?? 80;
      if (song) this.playStep(song, t);
      if (this.state.dark > 0.6 && this.state.intensity < 0.5 && Math.random() < 0.035) this.cricket(t);
      this.nextStep += 60 / bpm / 4; // double-croche
      this.step = (this.step + 1) % 16;
      if (this.step === 0) this.bar++;
    }
  }

  private playStep(song: Song, t: number) {
    const st = this.step;
    const beat = 60 / song.bpm;
    const chord = song.chords[this.bar % song.chords.length];
    const root = chord[0];
    const I = this.state.intensity;
    const mood = this.playing;
    const r = Math.random;

    // mélodie : marche aléatoire dans la gamme (reste chantante)
    const walk = () => {
      this.melody = Math.max(0, Math.min(song.scale.length - 1, this.melody + Math.floor(r() * 5) - 2));
      return song.scale[this.melody];
    };

    switch (mood) {
      case 'menu':
        if (st === 0) this.pad(chord.map((n) => n + 12), t, beat * 4, 0.035, 1100);
        if (st % 4 === 0 && r() < 0.45) this.bell(walk(), t, 0.05);
        break;

      case 'day':
        if (st === 0) this.pad(chord.slice(1).map((n) => n + 12), t, beat * 4, 0.022, 1600);
        if (st === 0 || st === 8) this.bass(root - 12 + (st === 8 && r() < 0.4 ? 7 : 0), t, beat * 1.6, 0.16);
        if (st % 2 === 0) {
          const arp = [0, 1, 2, 3, 2, 1, 2, 3];
          this.pluck(chord[arp[(st / 2) % 8]] + 12, t, 0.05, 0.35);
        }
        if ((st === 2 || st === 6 || st === 10 || st === 14) && r() < 0.42) this.pluck(walk(), t, 0.06, 0.55, 'sine', 0.5);
        if (st % 4 === 2) this.perc(t, 0.018, 7000, 0.04);
        break;

      case 'dusk':
        if (st === 0) this.pad(chord.map((n) => n + 12), t, beat * 4, 0.03, 1000);
        if (st === 0) this.bass(root - 12, t, beat * 3.6, 0.15);
        if (st % 4 === 0) this.pluck(chord[1 + ((st / 4) % 3)] + 12, t, 0.045, 0.6);
        if (st === 8 && r() < 0.6) this.bell(walk(), t, 0.04);
        break;

      case 'night': {
        if (st === 0) this.pad(chord.slice(1), t, beat * 4, 0.03, 650 + I * 900);
        if (st === 0) this.bass(root - 12, t, beat * 3.8, 0.18, 'sine');
        // battement de cœur, plus pressé quand la pression monte
        if (st === 0 || st === 3) this.kick(t, 0.22 + I * 0.15);
        if (I > 0.55 && (st === 8 || st === 11)) this.kick(t, 0.25);
        if (I > 0.3 && st % 2 === 0) this.perc(t, 0.012 + I * 0.018, 6500, 0.035);
        if (I > 0.45 && st % 2 === 1) this.pluck(chord[1 + (st % 3)] + 12, t, 0.03 + I * 0.02, 0.18, 'square', 0.2);
        if (st % 8 === 4 && r() < 0.35 + I * 0.2) this.bell(walk(), t, 0.04);
        break;
      }

      case 'boss':
        if (st === 0) this.pad(chord.slice(1), t, beat * 4, 0.03, 1400);
        if (st % 2 === 0) this.bass(root - 12 + (st % 8 === 6 ? 12 : 0), t, beat * 0.45, 0.2, 'sawtooth');
        if (st % 4 === 0) this.kick(t, 0.34);
        if (st === 4 || st === 12) this.perc(t, 0.08, 1800, 0.16, 'bandpass');
        if (st % 2 === 1) this.perc(t, 0.02, 8000, 0.03);
        if ((st === 0 || st === 3 || st === 6 || st === 10) && r() < 0.8) this.pluck(walk() - 12, t, 0.05, 0.22, 'sawtooth', 0.25);
        break;
    }
  }

  /* ------------------------------------------------------------------ */
  /* bruitages                                                           */
  /* ------------------------------------------------------------------ */

  private static GAP: Record<string, number> = { portal: 260, step: 120, pour: 70, deposit: 150, kill: 60, hit: 40 };

  play(name: string) {
    if (!this.ctx || this.muted) return;
    const now = performance.now();
    if (now - (this.last[name] ?? 0) < (Sfx.GAP[name] ?? 45)) return;
    this.last[name] = now;
    const r = Math.random;
    switch (name) {
      case 'swing': this.noise(0.13, 0.16, 3600, 0, 'bandpass', 3); break;
      case 'hit': this.tone(260 + r() * 40, 90, 0.1, 'square', 0.13); this.noise(0.08, 0.12, 1800); break;
      case 'gather': this.tone(420, 660, 0.09, 'triangle', 0.18); this.tone(660, 880, 0.08, 'sine', 0.08, 0.05); break;
      case 'chop': this.noise(0.1, 0.22, 1000); this.tone(190 + r() * 30, 110, 0.08, 'triangle', 0.16); break;
      case 'kill': this.tone(520, 150, 0.18, 'sawtooth', 0.1); this.noise(0.2, 0.12, 2400, 0.02); this.tone(880, 1320, 0.08, 'sine', 0.05, 0.08, 0.4); break;
      case 'build': this.noise(0.06, 0.16, 1400); this.tone(200, 160, 0.08, 'triangle', 0.18); this.tone(330, 520, 0.09, 'sine', 0.14, 0.05); break;
      case 'remove': this.tone(380, 200, 0.12, 'triangle', 0.16); this.noise(0.18, 0.1, 900); break;
      case 'error': this.tone(170, 120, 0.1, 'square', 0.1); this.tone(150, 105, 0.12, 'square', 0.1, 0.09); break;
      case 'turret': this.tone(900, 420, 0.07, 'square', 0.06); this.noise(0.05, 0.06, 5000); break;
      case 'spit': this.tone(300, 620, 0.12, 'sine', 0.13); this.noise(0.1, 0.05, 2000, 0.02); break;
      case 'boom': this.noise(0.6, 0.5, 1500, 0, 'lowpass', 8); this.tone(110, 32, 0.45, 'sine', 0.45); break;
      case 'hurt': this.tone(220, 70, 0.22, 'sawtooth', 0.18); this.noise(0.1, 0.1, 1200); break;
      case 'lhhit': this.tone(120, 58, 0.2, 'square', 0.15); this.tone(760, 700, 0.35, 'sine', 0.05, 0, 0.5); break;
      case 'dash': this.noise(0.2, 0.16, 4500, 0, 'bandpass', 4); break;
      case 'step': this.noise(0.045, 0.045 + r() * 0.02, 700 + r() * 300); break;
      case 'pour': this.tone(180 + r() * 80, 110, 0.07, 'sine', 0.08); break;
      case 'door': this.noise(0.16, 0.12, 600); this.tone(240, 170, 0.14, 'triangle', 0.12); this.tone(170, 150, 0.1, 'triangle', 0.08, 0.12); break;
      case 'block': this.tone(1300, 900, 0.06, 'square', 0.07); this.tone(620, 520, 0.09, 'triangle', 0.1); break;
      case 'card': this.tone(660, 990, 0.18, 'sine', 0.16, 0, 0.5); this.tone(880, 1320, 0.24, 'sine', 0.11, 0.08, 0.5); break;
      case 'click': this.tone(700, 560, 0.05, 'triangle', 0.08); break;
      case 'banner': this.tone(220, 220, 0.6, 'triangle', 0.12, 0, 0.5); this.tone(330, 330, 0.6, 'triangle', 0.09, 0.05, 0.5); break;
      case 'upgrade':
        [440, 554, 659, 880].forEach((f, i) => this.tone(f, f, 0.16, 'triangle', 0.17, i * 0.07, 0.4));
        break;
      case 'chest':
        this.noise(0.12, 0.12, 900);
        [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, f, 0.22, 'sine', 0.13, 0.1 + i * 0.06, 0.6));
        break;
      case 'oil':
        [0, 0.09, 0.18].forEach((d, i) => this.tone(260 - i * 30, 140, 0.12, 'sine', 0.14, d));
        this.noise(0.25, 0.06, 700, 0.05);
        break;
      case 'shrine':
        [392, 494, 587, 740, 880].forEach((f, i) => this.tone(f, f * 1.002, 0.9, 'sine', 0.08, i * 0.1, 0.9));
        break;
      case 'rescue':
        [392, 523, 659].forEach((f, i) => this.tone(f, f, 0.2, 'triangle', 0.15, i * 0.09, 0.5));
        this.tone(784, 784, 0.4, 'sine', 0.1, 0.27, 0.6);
        break;
      case 'deposit': this.tone(520, 780, 0.08, 'sine', 0.09); this.tone(780, 1040, 0.08, 'sine', 0.06, 0.06); break;
      case 'relight': this.noise(0.3, 0.12, 2500, 0, 'bandpass', 2); this.tone(300, 600, 0.2, 'sine', 0.08); break;
      case 'portal': this.tone(180, 90, 0.5, 'sawtooth', 0.04, 0, 0.6); this.noise(0.4, 0.04, 900, 0, 'bandpass', 2); break;
      case 'mimic': this.noise(0.3, 0.2, 700); this.tone(90, 160, 0.35, 'sawtooth', 0.16); break;
      case 'achieve':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.3, 'triangle', 0.13, i * 0.08, 0.6));
        this.tone(1568, 1568, 0.6, 'sine', 0.06, 0.32, 0.8);
        break;
      case 'horn':
        this.tone(110, 98, 1.3, 'sawtooth', 0.18, 0, 0.6);
        this.tone(165, 147, 1.3, 'sawtooth', 0.1, 0, 0.6);
        break;
      case 'dawn':
        [392, 523, 659, 784].forEach((f, i) => this.tone(f, f, 0.5, 'sine', 0.16, i * 0.14, 0.7));
        break;
      case 'boss':
        this.tone(70, 48, 1.5, 'sawtooth', 0.26, 0, 0.5);
        this.noise(1.1, 0.28, 700);
        break;
      case 'over':
        [330, 294, 247, 196].forEach((f, i) => this.tone(f, f * 0.95, 0.6, 'triangle', 0.2, i * 0.3, 0.7));
        break;
    }
  }
}

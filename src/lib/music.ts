/**
 * Boîte à musique synthétisée : « Mon beau sapin » puis « Douce nuit »
 * (airs du domaine public), sur un souffle de vent.
 */

type Note = [midi: number, beats: number];

const F = { C4: 60, E4: 64, F4: 65, G4: 67, A4: 69, Bb4: 70, C5: 72, D5: 74 };

const A: Note[] = [
  [F.C4, 1], [F.F4, 0.75], [F.F4, 0.25], [F.F4, 1], [F.G4, 1],
  [F.A4, 0.75], [F.A4, 0.25], [F.A4, 1.5], [F.A4, 0.5],
  [F.G4, 0.5], [F.A4, 0.5], [F.Bb4, 1], [F.E4, 1], [F.G4, 1], [F.F4, 1],
];
const B: Note[] = [
  [0, 0.5], [F.C5, 0.5], [F.A4, 0.5], [F.D5, 1.5], [F.C5, 0.5],
  [F.C5, 0.5], [F.Bb4, 0.5], [F.Bb4, 1.5], [F.Bb4, 0.5],
  [F.G4, 0.5], [F.C5, 1.5], [F.Bb4, 0.5], [F.Bb4, 0.5], [F.A4, 0.5], [F.A4, 1],
];
const TANNENBAUM: Note[] = [...A, ...A, ...B, ...A, [0, 3]];

const q = (n: [number, number][]): Note[] => n.map(([m, u]) => [m, u / 4]);
const NIGHT: Note[] = q([
  [67, 3], [69, 1], [67, 2], [64, 6], [67, 3], [69, 1], [67, 2], [64, 6],
  [74, 4], [74, 2], [71, 6], [72, 4], [72, 2], [67, 6],
  [69, 4], [69, 2], [72, 3], [71, 1], [69, 2], [67, 3], [69, 1], [67, 2], [64, 6],
  [69, 4], [69, 2], [72, 3], [71, 1], [69, 2], [67, 3], [69, 1], [67, 2], [64, 6],
  [74, 4], [74, 2], [77, 3], [74, 1], [71, 2], [72, 6], [76, 6],
  [72, 3], [67, 1], [64, 2], [67, 3], [65, 1], [62, 2], [60, 12], [0, 8],
]);

export class MusicBox {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private echo: DelayNode | null = null;
  private timer = 0;
  private next = 0;
  private i = 0;
  private score: { note: Note; spb: number }[] = [
    ...TANNENBAUM.map((note) => ({ note, spb: 0.62 })),
    ...NIGHT.map((note) => ({ note, spb: 0.86 })),
  ];

  start() {
    if (!this.ctx) this.setup();
    const ctx = this.ctx!;
    void ctx.resume();
    this.out!.gain.cancelScheduledValues(ctx.currentTime);
    this.out!.gain.setTargetAtTime(0.5, ctx.currentTime, 0.4);
    this.next = Math.max(this.next, ctx.currentTime + 0.15);
    clearInterval(this.timer);
    this.timer = window.setInterval(() => this.schedule(), 120);
  }

  stop() {
    clearInterval(this.timer);
    if (!this.ctx || !this.out) return;
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    window.setTimeout(() => {
      if (this.out && this.out.gain.value < 0.05) void this.ctx?.suspend();
    }, 900);
  }

  private setup() {
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(ctx.destination);
    this.echo = ctx.createDelay(1);
    this.echo.delayTime.value = 0.31;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    this.echo.connect(fb).connect(this.echo);
    this.echo.connect(wet).connect(this.out);

    // Vent
    const buf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let v = 0;
    for (let i = 0; i < d.length; i++) {
      v = v * 0.985 + (Math.random() * 2 - 1) * 0.015;
      d[i] = v * 6 * Math.min(1, i / 4000, (d.length - i) / 4000);
    }
    const wind = ctx.createBufferSource();
    wind.buffer = buf;
    wind.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 420;
    f.Q.value = 0.6;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.11;
    const depth = ctx.createGain();
    depth.gain.value = 190;
    lfo.connect(depth).connect(f.frequency);
    const g = ctx.createGain();
    g.gain.value = 0.16;
    wind.connect(f).connect(g).connect(this.out);
    wind.start();
    lfo.start();
  }

  private schedule() {
    const ctx = this.ctx!;
    while (this.next < ctx.currentTime + 0.5) {
      const { note, spb } = this.score[this.i];
      if (note[0]) {
        this.pluck(note[0] + 12, this.next, 0.22);
        if (note[1] >= 1) this.pluck(note[0] - 12, this.next + 0.012, 0.07);
      }
      this.next += note[1] * spb;
      this.i = (this.i + 1) % this.score.length;
    }
  }

  private pluck(midi: number, t: number, vol: number) {
    const ctx = this.ctx!;
    const f = 440 * 2 ** ((midi - 69) / 12);
    [
      [1, 1, 1.6],
      [3.01, 0.22, 0.5],
      [5.4, 0.08, 0.22],
    ].forEach(([ratio, amp, decay]) => {
      const o = ctx.createOscillator();
      o.frequency.value = f * ratio;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol * amp, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      o.connect(g);
      g.connect(this.out!);
      g.connect(this.echo!);
      o.start(t);
      o.stop(t + decay + 0.05);
    });
  }
}

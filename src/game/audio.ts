/* Procedural chiptune SFX — square/triangle/noise, NES flavored */

export class SoundFX {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  muted = false;

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.5;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.01);
    }
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType = "square",
    vol = 0.16,
    slideTo?: number,
    delay = 0
  ) {
    if (!this.ctx || !this.master || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, vol = 0.3, filterFreq = 1200, delay = 0) {
    if (!this.ctx || !this.master || !this.noiseBuf || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(filterFreq, t0);
    f.frequency.exponentialRampToValueAtTime(120, t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  /* -------- game events -------- */
  shoot() {
    this.tone(900, 0.09, "square", 0.1, 240);
  }
  enemyShoot() {
    this.tone(520, 0.1, "square", 0.07, 180);
  }
  hitBrick() {
    this.noise(0.12, 0.22, 900);
    this.tone(160, 0.08, "triangle", 0.12, 90);
  }
  hitSteel() {
    this.tone(1400, 0.06, "square", 0.08, 1100);
    this.noise(0.05, 0.1, 3000);
  }
  explodeBig() {
    this.noise(0.42, 0.4, 1000);
    this.tone(120, 0.35, "triangle", 0.25, 40);
  }
  explodeSmall() {
    this.noise(0.18, 0.25, 1400);
    this.tone(220, 0.14, "triangle", 0.14, 70);
  }
  spawn() {
    this.tone(660, 0.06, "square", 0.05, 990);
  }
  powerup() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.09, "square", 0.12, undefined, i * 0.07));
  }
  extraLife() {
    [392, 523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.1, "triangle", 0.14, undefined, i * 0.08));
  }
  freeze() {
    this.tone(1568, 0.3, "triangle", 0.12, 392);
  }
  shovel() {
    [262, 330, 392, 330, 392, 523].forEach((f, i) => this.tone(f, 0.07, "square", 0.1, undefined, i * 0.06));
  }
  pause() {
    this.tone(880, 0.08, "square", 0.1);
    this.tone(440, 0.1, "square", 0.1, undefined, 0.09);
  }
  menuMove() {
    this.tone(700, 0.05, "square", 0.08);
  }
  stageStart() {
    const melody: Array<[number, number]> = [
      [392, 0.12],
      [523, 0.12],
      [659, 0.12],
      [784, 0.2],
      [659, 0.1],
      [784, 0.3],
    ];
    let t = 0;
    melody.forEach(([f, d]) => {
      this.tone(f, d, "square", 0.11, undefined, t);
      this.tone(f / 2, d, "triangle", 0.1, undefined, t);
      t += d;
    });
  }
  stageClear() {
    const melody: Array<[number, number]> = [
      [523, 0.12],
      [659, 0.12],
      [784, 0.12],
      [1047, 0.3],
    ];
    let t = 0;
    melody.forEach(([f, d]) => {
      this.tone(f, d, "square", 0.12, undefined, t);
      t += d;
    });
  }
  gameOver() {
    const melody: Array<[number, number]> = [
      [330, 0.22],
      [262, 0.22],
      [220, 0.22],
      [165, 0.5],
    ];
    let t = 0;
    melody.forEach(([f, d]) => {
      this.tone(f, d, "triangle", 0.16, undefined, t);
      t += d;
    });
  }
  eagleDown() {
    this.noise(0.7, 0.5, 800);
    this.tone(200, 0.6, "sawtooth", 0.2, 40);
  }
  bulletClash() {
    this.tone(1200, 0.05, "square", 0.07, 700);
  }
}

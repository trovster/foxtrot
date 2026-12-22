/** Synthesised countryside sounds and a soft generative pad: no audio files to load. */
export class Sound {
  private ctx: AudioContext
  private master: GainNode
  private noise: AudioBuffer
  private pink: AudioBuffer
  private beds: { wind: GainNode; rain: GainNode; windFilter: BiquadFilterNode }
  private birds = 2
  private crickets = 0
  private pad = 1
  private padStep = 0
  /** Pitch under a dandelion's slow time. */
  rate = 1

  /** Must be constructed from a user gesture (tap, click or key) so iOS lets audio start. */
  constructor() {
    const ctx = (this.ctx = new AudioContext())
    this.master = ctx.createGain()
    this.master.gain.value = 0.8
    this.master.connect(ctx.destination)
    this.noise = this.makeNoise(false)
    this.pink = this.makeNoise(true)
    const bed = (buf: AudioBuffer, type: BiquadFilterType, freq: number) => {
      const src = ctx.createBufferSource()
      src.buffer = buf
      src.loop = true
      const filter = ctx.createBiquadFilter()
      filter.type = type
      filter.frequency.value = freq
      const gain = ctx.createGain()
      gain.gain.value = 0
      src.connect(filter).connect(gain).connect(this.master)
      src.start()
      return { gain, filter }
    }
    const wind = bed(this.pink, 'bandpass', 500)
    const rain = bed(this.noise, 'highpass', 2500)
    this.beds = { wind: wind.gain, windFilter: wind.filter, rain: rain.gain }
    if (ctx.state === 'suspended') void ctx.resume()
  }

  /** One buffer of noise made once: white for rain and splashes, pink (Paul Kellet's filter) for wind and whooshes. */
  private makeNoise(pink: boolean) {
    const rate = this.ctx.sampleRate
    const buf = this.ctx.createBuffer(1, rate * 2, rate)
    const data = buf.getChannelData(0)
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
    for (let i = 0; i < data.length; i++) {
      const w = Math.random() * 2 - 1
      if (!pink) {
        data[i] = w
        continue
      }
      b0 = 0.99886 * b0 + w * 0.0555179
      b1 = 0.99332 * b1 + w * 0.0750759
      b2 = 0.969 * b2 + w * 0.153852
      b3 = 0.8665 * b3 + w * 0.3104856
      b4 = 0.55 * b4 + w * 0.5329522
      b5 = -0.7616 * b5 - w * 0.016898
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
      b6 = w * 0.115926
    }
    return buf
  }

  /** One note: frequency (Hz), start delay and length (s), waveform, volume, optional slide to another frequency. */
  private tone(freq: number, at: number, len: number, type: OscillatorType = 'triangle', vol = 0.12, to?: number, attack = 0.005) {
    if (this.ctx.state !== 'running') return // suspended time stands still: nodes would never reach their stop
    const t = this.ctx.currentTime + at
    const o = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq * this.rate, t)
    if (to) o.frequency.exponentialRampToValueAtTime(to * this.rate, t + len)
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(vol, t + attack)
    gain.gain.exponentialRampToValueAtTime(0.001, t + len)
    o.connect(gain).connect(this.master)
    o.start(t)
    o.stop(t + len + 0.02)
  }

  /** A burst of filtered noise: filter type, start/end cutoff (Hz), Q, delay and length (s), volume. */
  private burst(type: BiquadFilterType, from: number, to: number, q: number, at: number, len: number, vol: number, pink = false) {
    if (this.ctx.state !== 'running') return
    const t = this.ctx.currentTime + at
    const src = this.ctx.createBufferSource()
    src.buffer = pink ? this.pink : this.noise
    const filter = this.ctx.createBiquadFilter()
    filter.type = type
    filter.Q.value = q
    filter.frequency.setValueAtTime(from * this.rate, t)
    filter.frequency.exponentialRampToValueAtTime(to * this.rate, t + len)
    const gain = this.ctx.createGain()
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(vol, t + Math.min(0.01, len / 4))
    gain.gain.exponentialRampToValueAtTime(0.001, t + len)
    src.connect(filter).connect(gain).connect(this.master)
    src.start(t, Math.random() * 1.5)
    src.stop(t + len + 0.02)
  }

  /** A soft paw on grass (or a muffled one in the tunnel). */
  patter(soft = false) {
    this.burst('lowpass', soft ? 500 : 900, 200, 0.7, 0, 0.05, soft ? 0.05 : 0.09, true)
  }

  jump() {
    this.burst('bandpass', 500, 1700, 1.4, 0, 0.26, 0.22, true)
  }

  duck() {
    this.burst('bandpass', 1400, 400, 1.2, 0, 0.2, 0.18, true)
  }

  land() {
    this.tone(120, 0, 0.1, 'sine', 0.18, 70)
    this.burst('lowpass', 700, 200, 0.7, 0, 0.08, 0.12, true)
  }

  /** A clean clear: a little chime that climbs with the combo. */
  clear(combo: number) {
    const f = 660 * 2 ** ([0, 2, 4, 7, 9, 12][Math.min(5, combo - 1)] / 12)
    this.tone(f, 0, 0.18, 'sine', 0.06)
  }

  near() {
    this.tone(880, 0, 0.12, 'triangle', 0.07)
    this.tone(1320, 0.08, 0.2, 'triangle', 0.07)
  }

  pickup(kind: string) {
    if (kind === 'apple') {
      this.burst('bandpass', 2600, 1800, 2, 0, 0.05, 0.25)
      this.burst('bandpass', 2200, 1500, 2, 0.06, 0.05, 0.2)
      this.tone(1047, 0.04, 0.25, 'sine', 0.07)
      this.tone(1568, 0.1, 0.3, 'sine', 0.05)
    } else if (kind === 'berries') [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, i * 0.06, 0.3, 'triangle', 0.06))
    else if (kind === 'feather') this.burst('bandpass', 1500, 4000, 2, 0, 0.5, 0.12, true)
    else {
      this.burst('highpass', 3000, 2000, 0.6, 0, 0.6, 0.1, true)
      this.tone(1175, 0, 0.8, 'sine', 0.05, 880)
    }
  }

  /** Clipping something: brambles rustle, wood knocks, sheep complain. */
  hit(kind: string) {
    if (kind === 'bramble') this.burst('highpass', 3000, 1500, 0.8, 0, 0.3, 0.25, true)
    else if (kind === 'sheep') this.tone(360, 0.05, 0.45, 'sawtooth', 0.05, 300)
    else {
      const f = 260 + Math.random() * 60
      this.tone(f, 0, 0.1, 'sine', 0.25, f * 0.6)
      this.burst('bandpass', 1200, 500, 1.5, 0, 0.04, 0.15)
    }
  }

  mud() {
    this.burst('lowpass', 700, 180, 1.5, 0, 0.25, 0.25)
    this.tone(180, 0, 0.18, 'sine', 0.1, 90)
  }

  splash() {
    this.burst('lowpass', 4000, 300, 0.8, 0, 0.6, 0.4)
    this.tone(500, 0.05, 0.2, 'sine', 0.12, 160)
  }

  /** The sheepdog: a short double woof. */
  woof() {
    for (const at of [0, 0.2]) {
      this.tone(300, at, 0.13, 'sawtooth', 0.07, 170)
      this.burst('bandpass', 900, 400, 3, at, 0.1, 0.12)
    }
  }

  dive() {
    this.burst('lowpass', 1500, 200, 1, 0, 0.35, 0.25, true)
  }

  /** Caught or swept away: three gentle falling notes, never grim. */
  over() {
    ;[659, 523, 392].forEach((f, i) => this.tone(f, 0.15 + i * 0.22, 0.4, 'triangle', 0.07))
  }

  click() {
    this.tone(1100, 0, 0.05, 'triangle', 0.07, 700)
  }

  /** Ambient beds and the pad, from the scene: weather amounts 0..1, darkness 0..1, dawn 0..1. */
  update(dt: number, a: { wind: number; rain: number; dark: number; dawn: number; gust: number }) {
    const t = this.ctx.currentTime
    this.beds.wind.gain.setTargetAtTime(Math.min(0.35, a.wind * 0.18 + a.gust * 0.2), t, 0.4)
    this.beds.windFilter.frequency.setTargetAtTime(350 + a.gust * 500 + Math.sin(t * 0.7) * 120, t, 0.3)
    this.beds.rain.gain.setTargetAtTime(a.rain * 0.08, t, 0.6)

    // birdsong at dawn and in the day, crickets at night
    if ((this.birds -= dt) < 0) {
      this.birds = 1.5 + Math.random() * (a.dawn > 0.3 ? 2 : 6)
      if (a.dark < 0.5 && a.rain < 0.5) this.chirp(a.dawn > 0.3 ? 0.05 : 0.025)
    }
    if ((this.crickets -= dt) < 0) {
      this.crickets = 0.6 + Math.random() * 0.8
      if (a.dark > 0.6 && a.rain < 0.5) for (let i = 0; i < 3; i++) this.tone(4400 + Math.random() * 200, i * 0.05, 0.03, 'square', 0.006)
    }
    if ((this.pad -= dt) < 0) {
      this.pad = 4
      this.chord(a.dark)
    }
  }

  private chirp(vol: number) {
    const f = 2600 + Math.random() * 1600
    const n = 2 + Math.floor(Math.random() * 4)
    for (let i = 0; i < n; i++) this.tone(f, i * 0.09, 0.07, 'sine', vol, f * (1.2 + Math.random() * 0.3))
  }

  /** A slow, quiet chord from a pentatonic walk: brighter by day, lower at night. */
  private chord(dark: number) {
    const scale = [0, 2, 4, 7, 9]
    const root = dark > 0.5 ? 196 : 262
    this.padStep = (this.padStep + 1 + Math.floor(Math.random() * 2)) % scale.length
    for (const k of [0, 2, 4]) {
      const n = scale[(this.padStep + k) % scale.length] + (k === 4 ? 12 : 0)
      this.tone(root * 2 ** (n / 12), 0, 5, 'sine', 0.018, undefined, 1.6)
    }
  }

  /** Mute or unmute everything, ramping the master gain so it doesn't click. */
  setMuted(muted: boolean) {
    this.master.gain.setTargetAtTime(muted ? 0 : 0.8, this.ctx.currentTime, 0.02)
  }

  /** Another gesture: iOS may only let a context run after a tap has ended. */
  resume() {
    if (!this.paused && this.ctx.state === 'suspended') void this.ctx.resume()
  }

  private paused = false
  /** Silence everything (rain, wind, the pad) while the game is paused or the tab hidden; taps meanwhile don't wake it. */
  setPaused(paused: boolean) {
    this.paused = paused
    if (paused) void this.ctx.suspend()
    else void this.ctx.resume()
  }
}

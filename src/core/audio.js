// Generated music and sound. No audio files. A slow chord pad, sparse echoing plucks,
// and a ticking pulse that grows when the Hollow (danger) is close.
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12)
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
// D minor, four slow chords: Dm9 -> Bbmaj7 -> Gm7 -> Asus
const CHORDS = [[50, 57, 60, 64], [46, 57, 62, 65], [43, 58, 62, 65], [45, 57, 62, 64]]
const SCALE = [0, 3, 5, 7, 10] // D minor pentatonic, used for the collect bells

class AudioEngine {
  constructor() {
    this.ctx = null
    this.level = 0    // 0..1 energy: more notes, faster tempo
    this.tension = 0  // 0..1 danger: ticking pulse, rising noise
    this.open = 0     // 0..1 after the world unfolds: brighter, wider
    this.step = 0; this.chord = 0; this.next = 0
  }

  init() {
    if (this.ctx) { this.ctx.resume(); return }
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    const ctx = (this.ctx = new AC())

    const comp = ctx.createDynamicsCompressor()
    comp.connect(ctx.destination)
    this.master = ctx.createGain()
    this.master.gain.value = 0
    this.master.gain.linearRampToValueAtTime(0.85, ctx.currentTime + 4)
    this.master.connect(comp)

    // Reverb from a generated impulse (decaying noise)
    const len = Math.floor(ctx.sampleRate * 3.2)
    const ir = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c)
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6)
    }
    this.reverb = ctx.createConvolver(); this.reverb.buffer = ir
    const wet = ctx.createGain(); wet.gain.value = 0.6
    this.reverb.connect(wet); wet.connect(this.master)
    this.dry = ctx.createGain(); this.dry.gain.value = 0.7; this.dry.connect(this.master)

    // Echo for the plucks
    this.echo = ctx.createDelay(1.0); this.echo.delayTime.value = 0.46
    const fb = ctx.createGain(); fb.gain.value = 0.4
    const ef = ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 2400
    this.echo.connect(ef); ef.connect(fb); fb.connect(this.echo)
    const eo = ctx.createGain(); eo.gain.value = 0.5
    ef.connect(eo); eo.connect(this.master); eo.connect(this.reverb)

    // Pad: four soft voices that glide from chord to chord
    this.padGain = ctx.createGain(); this.padGain.gain.value = 0
    this.padFilter = ctx.createBiquadFilter(); this.padFilter.type = 'lowpass'; this.padFilter.frequency.value = 500; this.padFilter.Q.value = 0.6
    this.padGain.connect(this.padFilter)
    this.padFilter.connect(this.dry); this.padFilter.connect(this.reverb)
    this.voices = CHORDS[0].map((m) => {
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator()
      o1.type = 'sawtooth'; o2.type = 'triangle'
      o1.detune.value = -7; o2.detune.value = 8
      o1.frequency.value = o2.frequency.value = mtof(m)
      const g = ctx.createGain(); g.gain.value = 0.045
      o1.connect(g); o2.connect(g); g.connect(this.padGain)
      o1.start(); o2.start()
      return { o1, o2 }
    })

    // Noise bed that rises with danger
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1
    this.noiseBuf = nb
    const ns = ctx.createBufferSource(); ns.buffer = nb; ns.loop = true
    this.noiseBP = ctx.createBiquadFilter(); this.noiseBP.type = 'bandpass'; this.noiseBP.frequency.value = 1000; this.noiseBP.Q.value = 0.8
    this.noiseGain = ctx.createGain(); this.noiseGain.gain.value = 0
    ns.connect(this.noiseBP); this.noiseBP.connect(this.noiseGain); this.noiseGain.connect(this.master)
    ns.start()

    this.next = ctx.currentTime + 0.3
    this.timer = setInterval(() => this._tick(), 50)
  }

  setLevel(v) { this.level = clamp(v) }
  setTension(v) { this.tension = clamp(v) }
  setOpen(v) { this.open = clamp(v) }

  _tick() {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    while (this.next < ctx.currentTime + 0.25) {
      this._step(this.next)
      const bpm = 60 + this.level * 22 + this.tension * 14
      this.next += 60 / bpm / 2 // one eighth note
    }
    const t = ctx.currentTime
    this.padFilter.frequency.setTargetAtTime(380 + 800 * this.level + 1500 * this.open + 500 * this.tension, t, 0.7)
    this.padGain.gain.setTargetAtTime(0.5 + 0.6 * this.level + 0.4 * this.open, t, 1.0)
    this.noiseGain.gain.setTargetAtTime(this.tension * 0.07, t, 0.3)
    this.noiseBP.frequency.setTargetAtTime(900 + this.tension * 2600, t, 0.5)
  }

  _step(time) {
    const s = this.step++
    if (s % 16 === 0) {
      this.chord = (s / 16) % 4
      this.voices.forEach((v, i) => {
        const f = mtof(CHORDS[this.chord][i])
        v.o1.frequency.setTargetAtTime(f, time, 0.9); v.o2.frequency.setTargetAtTime(f, time, 0.9)
      })
    }
    // Danger: a ticking clock and a low heartbeat
    if (this.tension > 0.1) {
      if (s % 2 === 0) this._tick1(time, 0.04 + this.tension * 0.16)
      if (s % 4 === 0) this._thump(time, this.tension * 0.35)
    }
    // Sparse plucks that follow the chord. More of them as energy grows.
    const density = 0.1 + 0.5 * this.level + 0.2 * this.open
    const onBeat = s % 2 === 0
    if ((onBeat && Math.random() < density) || (!onBeat && this.open > 0.4 && Math.random() < 0.28 * this.open)) {
      const tones = CHORDS[this.chord]
      this._pluck(time, tones[Math.floor(Math.random() * 4)] + 12 * (1 + Math.floor(Math.random() * 2)), 0.05 + 0.05 * this.level)
    }
  }

  _pluck(time, midi, vel) {
    const ctx = this.ctx, o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain()
    o.type = 'sine'; o2.type = 'triangle'
    o.frequency.value = mtof(midi); o2.frequency.value = mtof(midi) * 2.003
    g.gain.setValueAtTime(0, time); g.gain.linearRampToValueAtTime(vel, time + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, time + 1.8)
    o.connect(g); o2.connect(g)
    g.connect(this.dry); g.connect(this.reverb); g.connect(this.echo)
    o.start(time); o2.start(time); o.stop(time + 2); o2.stop(time + 2)
  }

  _tick1(time, vol) {
    const ctx = this.ctx, src = ctx.createBufferSource(), g = ctx.createGain(), hp = ctx.createBiquadFilter()
    src.buffer = this.noiseBuf; hp.type = 'highpass'; hp.frequency.value = 3500
    g.gain.setValueAtTime(vol, time); g.gain.exponentialRampToValueAtTime(0.0001, time + 0.05)
    src.connect(hp); hp.connect(g); g.connect(this.master)
    src.start(time, Math.random(), 0.06)
  }

  _thump(time, vol) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain()
    o.type = 'sine'; o.frequency.setValueAtTime(110, time); o.frequency.exponentialRampToValueAtTime(48, time + 0.25)
    g.gain.setValueAtTime(0.0001, time); g.gain.exponentialRampToValueAtTime(vol, time + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, time + 0.4)
    o.connect(g); g.connect(this.master); o.start(time); o.stop(time + 0.5)
  }

  /** The bell you hear when you collect something. */
  note(index) {
    if (!this.ctx) return
    const ctx = this.ctx, t = ctx.currentTime
    const f = mtof(62 + SCALE[index % 5] + 12 * Math.floor(index / 5)) // starts at D4
    for (const [mult, vol, type] of [[1, 0.2, 'sine'], [2, 0.06, 'sine'], [3.01, 0.025, 'triangle']]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f * mult
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.4)
      o.connect(g); g.connect(this.dry); g.connect(this.reverb); g.connect(this.echo)
      o.start(t); o.stop(t + 3.6)
    }
  }

  /** A hit: the Hollow catches you. */
  thud() {
    if (!this.ctx) return
    this._thump(this.ctx.currentTime, 0.8)
    const ctx = this.ctx, t = ctx.currentTime, n = ctx.createBufferSource(), g = ctx.createGain()
    n.buffer = this.noiseBuf; g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6)
    n.connect(g); g.connect(this.master); n.start(t, Math.random(), 0.7)
  }

  /** The great opening when the world unfolds. */
  bloom() {
    if (!this.ctx) return
    this.setOpen(1)
    for (let i = 0; i < 8; i++) setTimeout(() => this.note(i + 2), i * 240)
  }
}
export const audio = new AudioEngine()
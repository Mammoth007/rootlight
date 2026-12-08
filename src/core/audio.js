// Generated sound: no audio files needed. Each element you collect is a note.
const PENTATONIC = [0, 2, 4, 7, 9] // major pentatonic: every combination sounds pleasant

class AudioEngine {
  constructor() { this.ctx = null; this.level = 0 }

  init() {
    if (this.ctx) { this.ctx.resume(); return }
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    const ctx = (this.ctx = new AC())
    this.master = ctx.createGain()
    this.master.gain.value = 0.0
    this.master.gain.linearRampToValueAtTime(0.8, ctx.currentTime + 3)
    this.master.connect(ctx.destination)

    // Simple reverb from a generated impulse response (decaying noise)
    const len = ctx.sampleRate * 3.2
    const ir = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c)
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6)
    }
    this.reverb = ctx.createConvolver()
    this.reverb.buffer = ir
    const wet = ctx.createGain()
    wet.gain.value = 0.55
    this.reverb.connect(wet).connect(this.master)
    this.dry = ctx.createGain()
    this.dry.gain.value = 0.7
    this.dry.connect(this.master)

    // The hum of the line: two soft low tones that grow as you gather light
    this.drone = ctx.createGain()
    this.drone.gain.value = 0.0
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'; lp.frequency.value = 600
    this.drone.connect(lp); lp.connect(this.dry); lp.connect(this.reverb)
    this.droneOscs = [73.42, 110.0, 146.83].map((f, i) => {
      const o = ctx.createOscillator()
      o.type = i === 0 ? 'sine' : 'triangle'
      o.frequency.value = f
      o.detune.value = (i - 1) * 4
      const g = ctx.createGain(); g.gain.value = i === 0 ? 0.5 : 0.18
      o.connect(g).connect(this.drone)
      o.start()
      return { o, g }
    })
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.12
    const lfoG = ctx.createGain(); lfoG.gain.value = 40
    lfo.connect(lfoG).connect(lp.frequency); lfo.start()
    this.setLevel(0)
  }

  /** 0..1: how much of the star's chord has been gathered. */
  setLevel(v) {
    this.level = v
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.drone.gain.cancelScheduledValues(t)
    this.drone.gain.linearRampToValueAtTime(0.05 + v * 0.22, t + 2)
    this.droneOscs[2].g.gain.linearRampToValueAtTime(0.05 + v * 0.35, t + 2)
  }

  note(index) {
    if (!this.ctx) return
    const ctx = this.ctx, t = ctx.currentTime
    const step = PENTATONIC[index % 5] + 12 * Math.floor(index / 5)
    const f = 293.66 * Math.pow(2, step / 12) // starts at D4
    for (const [mult, vol, type] of [[1, 0.22, 'sine'], [2, 0.06, 'sine'], [3.01, 0.025, 'triangle']]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f * mult
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(vol, t + 0.015)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 3.4)
      o.connect(g); g.connect(this.dry); g.connect(this.reverb)
      o.start(t); o.stop(t + 3.6)
    }
  }

  thud() {
    if (!this.ctx) return
    const ctx = this.ctx, t = ctx.currentTime
    const o = ctx.createOscillator(); o.type = 'sine'
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.6)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9)
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 1)
    // static hiss
    const n = ctx.createBufferSource()
    const b = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate)
    const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length)
    n.buffer = b
    const ng = ctx.createGain(); ng.gain.value = 0.12
    n.connect(ng); ng.connect(this.master); n.start(t)
  }

  /** The great chord when the world unfolds. */
  bloom() {
    if (!this.ctx) return
    for (let i = 0; i < 8; i++) setTimeout(() => this.note(i + 2), i * 240)
  }
}
export const audio = new AudioEngine()

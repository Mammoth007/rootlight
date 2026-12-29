import * as THREE from 'three'
import { world, tween, sleep } from '../core/state.js'
import { audio } from '../core/audio.js'
import { say, codex, hint } from '../ui/voice.js'

// Chapter 2: The Cold.
// A frozen, empty world. Icy comets crash down and leave water. Gather water, minerals and warmth,
// dodge the lightning, then sink into the pool at the end. The spark becomes a seed.

const NEED = 3
const FACTS = {
  water:   ['Water from space', 'Many scientists think icy comets and asteroids delivered part of Earth\u2019s water. How much is still debated.'],
  mineral: ['Minerals', 'Water slowly dissolves minerals out of rock. One day, roots will drink them.'],
  warmth:  ['Warmth', 'Liquid water needs the right heat: not frozen, not boiling.'],
}
const COLORS = { water: 0x6fc2ff, mineral: 0x9affc8, warmth: 0xff8a45 }
const additive = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending }
const QV = `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`
// Ground height: must match the JavaScript version (gy) below
const GH = `float gh(float x, float bx){ return -3.0 + 0.6 * (1.2 * sin(0.35 * x) + 0.7 * sin(0.13 * x + 1.3) + 0.4 * sin(0.9 * x + 2.0)) - 1.8 * exp(-pow((x - bx) / 6.0, 2.0)); }`
const HASH = `float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`

function glow(color) {
  return new THREE.ShaderMaterial({
    ...additive, uniforms: { uColor: { value: new THREE.Color(color) }, uI: { value: 1 } },
    vertexShader: QV,
    fragmentShader: `varying vec2 vUv; varying vec3 vW; uniform vec3 uColor; uniform float uI;
      void main(){ float d = length(vUv - 0.5) * 2.0; float a = (exp(-d*d*18.0) + exp(-d*d*3.2) * 0.5) * uI * (1.0 - smoothstep(0.88, 1.0, d)); gl_FragColor = vec4(uColor * a, 1.0); }`,
  })
}

export class Chapter2 {
  constructor(host, U) {
    this.h = host; this.U = U
    this.active = false; this.seeded = false; this.allDone = false
    this.x0 = 0; this.bx = 0; this.time = 0
    this.counts = { water: 0, mineral: 0, warmth: 0 }
    this.items = []; this.plan = []; this.comets = []
    this.strike = null; this.strikeWait = 6; this.biteCool = 0
    this.seedT = 0
    this.u = { uBX: { value: 0 }, uPool: { value: 0 }, uCamX: { value: 0 } }
    this.group = new THREE.Group(); this.group.visible = false
    host.scene.add(this.group)
    this.quest = document.createElement('div'); this.quest.id = 'quest'; document.body.appendChild(this.quest)
    this._build()
  }

  gy(x) {
    return -3 + 0.6 * (1.2 * Math.sin(0.35 * x) + 0.7 * Math.sin(0.13 * x + 1.3) + 0.4 * Math.sin(0.9 * x + 2.0)) - 1.8 * Math.exp(-Math.pow((x - this.bx) / 6, 2))
  }

  _build() {
    const U = this.U, u = this.u, G = this.group
    // Sky: deep navy to a pale icy horizon
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(1200, 600), new THREE.ShaderMaterial({
      uniforms: { uCamY: { value: 0 } }, depthTest: false, depthWrite: false, vertexShader: QV,
      fragmentShader: `varying vec2 vUv; varying vec3 vW; uniform float uCamY;
        void main(){ float t = clamp((vW.y - uCamY) / 60.0, -1.0, 1.0);
          vec3 top = vec3(0.012, 0.02, 0.06), mid = vec3(0.04, 0.1, 0.22), hor = vec3(0.32, 0.5, 0.64) * 0.75;
          vec3 c = mix(hor, mid, smoothstep(-0.5, 0.0, t)); c = mix(c, top, smoothstep(0.0, 0.8, t));
          gl_FragColor = vec4(c, 1.0); }`,
    }))
    sky.position.z = -120; sky.renderOrder = -2; G.add(sky); this.sky = sky

    // Two far ridges (parallax) and the playable ground
    const ridge = (z, par, base, amp, freq, seed, col, order) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(420, 60), new THREE.ShaderMaterial({
        transparent: true, depthTest: false, depthWrite: false, vertexShader: QV,
        uniforms: { uPar: { value: par }, uCamX: u.uCamX, uBase: { value: base }, uAmp: { value: amp }, uFreq: { value: freq }, uSeed: { value: seed }, uCol: { value: new THREE.Color(col) } },
        fragmentShader: `varying vec2 vUv; varying vec3 vW; uniform float uPar, uCamX, uBase, uAmp, uFreq, uSeed; uniform vec3 uCol;
          void main(){ float x = vW.x - uCamX * (1.0 - uPar);
            float h = uBase + uAmp * (0.6 * sin(x * uFreq + uSeed) + 0.3 * sin(x * uFreq * 2.3 + uSeed * 1.7) + 0.15 * sin(x * uFreq * 5.1));
            float a = 1.0 - smoothstep(h - 0.06, h + 0.06, vW.y);
            vec3 c = mix(uCol, vec3(0.45, 0.62, 0.78) * 0.7, exp(-(h - vW.y) * 0.45) * 0.55);
            gl_FragColor = vec4(c, a); }`,
      }))
      m.position.z = z; m.renderOrder = order; G.add(m); return m
    }
    this.ridges = [ridge(-26, 0.3, 3.0, 3.0, 0.06, 2.0, 0x2c4a73, 4.6), ridge(-11, 0.55, -1.0, 1.5, 0.11, 5.0, 0x18305a, 4.7)]

    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 36), new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, vertexShader: QV,
      uniforms: { uBX: u.uBX, uPool: u.uPool, uLight: U.uLight, uTime: U.uTime },
      fragmentShader: `${HASH} ${GH} varying vec2 vUv; varying vec3 vW; uniform float uBX, uPool, uLight, uTime;
        void main(){
          float g = gh(vW.x, uBX), depth = g - vW.y;
          float lit = 0.5 + 0.5 * min(uLight, 1.0);
          vec4 o = vec4(0.0);
          if (depth > 0.0) {
            float n = hash(floor(vec2(vW.x * 4.0, vW.y * 4.0)));
            vec3 c = mix(vec3(0.11, 0.14, 0.22), vec3(0.02, 0.03, 0.06), clamp(depth / 7.0, 0.0, 1.0)) + (n - 0.5) * 0.03;
            c += vec3(0.55, 0.78, 1.0) * exp(-depth * 4.0) * 1.1;           // frost on the surface
            o = vec4(c * lit, 1.0);
          } else {
            float wl = gh(uBX, uBX) + 1.15;
            if (abs(vW.x - uBX) < 7.5 && vW.y < wl && vW.y > g) {          // the pool
              float s = 0.5 + 0.5 * sin(vW.x * 3.0 + uTime * 1.5 + vW.y * 2.0);
              vec3 c = vec3(0.08, 0.26, 0.5) + vec3(0.04, 0.08, 0.12) * s + vec3(0.25, 0.55, 0.85) * uPool * (0.5 + 0.5 * s);
              float top = smoothstep(wl - 0.25, wl, vW.y);
              o = vec4(c * lit + vec3(0.6, 0.85, 1.0) * top * (0.3 + uPool), 0.92);
            }
          }
          gl_FragColor = o; }`,
    }))
    this.ground.renderOrder = 4.8; G.add(this.ground)

    // Lightning: a telegraph line, then a flash
    this.strikeMat = new THREE.ShaderMaterial({
      ...additive, uniforms: { uI: { value: 0 } }, vertexShader: QV,
      fragmentShader: `varying vec2 vUv; varying vec3 vW; uniform float uI;
        void main(){ float d = abs(vUv.x - 0.5) * 2.0; float a = (exp(-d*d*30.0) + exp(-d*d*4.0) * 0.35) * uI; gl_FragColor = vec4(vec3(0.8, 0.9, 1.0) * a, 1.0); }`,
    })
    this.strikeMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 30), this.strikeMat); this.strikeMesh.renderOrder = 12; this.strikeMesh.visible = false; G.add(this.strikeMesh)

    // Comets: glowing streaks that fall from the sky
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(7, 0.7), new THREE.ShaderMaterial({
        ...additive, uniforms: { uI: { value: 1 } }, vertexShader: QV,
        fragmentShader: `varying vec2 vUv; varying vec3 vW; uniform float uI;
          void main(){ float t = vUv.x, d = abs(vUv.y - 0.5) * 2.0; float a = pow(t, 3.0) * exp(-d * d * 5.0) * uI + exp(-pow((t - 0.93) / 0.05, 2.0)) * exp(-d * d * 3.0) * uI;
            gl_FragColor = vec4(mix(vec3(0.45, 0.75, 1.0), vec3(1.0), pow(t, 6.0)) * a, 1.0); }`,
      }))
      m.renderOrder = 11; m.visible = false; G.add(m)
      this.comets.push({ mesh: m, busy: false, t: 0, dur: 2.6, from: new THREE.Vector2(), to: new THREE.Vector2(), tx: 0 })
    }
  }

  _item(kind, x, y) {
    const mat = glow(COLORS[kind])
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); m.scale.setScalar(1.5); m.renderOrder = 9
    this.group.add(m); m.position.set(x, y, 0)
    const it = { kind, mesh: m, mat, got: false, baseY: y, ph: Math.random() * 6, live: true }
    this.items.push(it); return it
  }

  async begin() {
    const h = this.h
    await tween('light', 0, 1.8, 'inOut')
    this.x0 = h.p.x + 6; this.bx = this.x0 + 100
    this.u.uBX.value = this.bx
    h.ch1.group.visible = false; h.ch1.active = false
    h.line.visible = false
    this.group.visible = true; this.active = true
    h.teleport(this.x0, this.gy(this.x0) + 3.2)
    audio.setLevel(0.3); audio.setOpen(0.6); audio.setTension(0)
    for (let i = 0; i < NEED; i++) {
      const mx = this.x0 + 24 + i * 24, wx = this.x0 + 36 + i * 24
      this._item('mineral', mx, this.gy(mx) + 1.0)
      this._item('warmth', wx, this.gy(wx) + 2.6)
      this.plan.push({ x: this.x0 + 16 + i * 24, fired: false })
    }
    this._hud()
    tween('light', 0.55, 3, 'inOut')
    await say('The world was cold.', 2600)
    say('Nothing grows here. Not yet.', 2800)
    hint('Gather water, minerals and warmth. Watch the sky.')
    await sleep(9000); hint(null)
  }

  _hud() {
    const c = this.counts
    const row = (k, label) => `<span style="--c:#${COLORS[k].toString(16).padStart(6, '0')}"><i></i>${label} <b>${c[k]}/${NEED}</b></span>`
    this.quest.innerHTML = row('water', 'Water') + row('mineral', 'Minerals') + row('warmth', 'Warmth')
    this.quest.classList.add('on')
  }

  launch(x) {
    const c = this.comets.find((k) => !k.busy); if (!c) return
    c.busy = true; c.t = 0; c.tx = x
    c.to.set(x, this.gy(x) + 0.4); c.from.set(x + 16, c.to.y + 15)
    c.mesh.visible = true
    audio.setTension(0.25)
  }

  armStrike(x) { this.strike = { x, t: 0, hit: false }; this.strikeMesh.visible = true; this.strikeMesh.position.set(x, this.gy(x) + 14, 0) }

  constrain(p, v) {
    const g = this.gy(p.x)
    if (p.y < g + 0.8) { p.y = g + 0.8; if (v.y < 0) v.y = 0 }
    if (p.y > g + 10) { p.y = g + 10; if (v.y > 0) v.y = 0 }
  }

  update(dt) {
    if (!this.active) return
    const h = this.h, p = h.p
    this.time += dt; this.biteCool = Math.max(0, this.biteCool - dt)
    let tension = 0

    // Items bob, glow and get collected
    for (const it of this.items) {
      if (it.got) continue
      it.mesh.position.y = it.baseY + Math.sin(this.time * 1.8 + it.ph) * 0.18
      it.mesh.scale.setScalar(1.4 + 0.25 * Math.sin(this.time * 2.6 + it.ph))
      it.mat.uniforms.uI.value = 0.9 + 0.3 * Math.sin(this.time * 3 + it.ph)
      if (!this.seeded && Math.hypot(it.mesh.position.x - p.x, it.mesh.position.y - p.y) < 1.25) this._collect(it)
    }

    // Comets: telegraphed by a falling streak, then the crash leaves water behind
    for (const pl of this.plan) if (!pl.fired && p.x > pl.x - 20) { pl.fired = true; this.launch(pl.x) }
    for (const c of this.comets) {
      if (!c.busy) continue
      c.t += dt
      const k = Math.min(1, c.t / c.dur), e = k * k
      const x = c.from.x + (c.to.x - c.from.x) * e, y = c.from.y + (c.to.y - c.from.y) * e
      const ang = Math.atan2(c.to.y - c.from.y, c.to.x - c.from.x)
      c.mesh.rotation.z = ang
      c.mesh.position.set(x - Math.cos(ang) * 3.2, y - Math.sin(ang) * 3.2, 0)
      tension = Math.max(tension, 0.3)
      if (k >= 1) {
        c.busy = false; c.mesh.visible = false
        h.burst(c.to.x, c.to.y, 0x9fd8ff); h.shake = Math.max(h.shake, 0.35)
        audio.thud()
        this._item('water', c.to.x, c.to.y + 1.2)
      }
    }

    // Lightning
    this.strikeWait -= dt
    if (!this.strike && !this.seeded && p.x > this.x0 + 10 && this.strikeWait <= 0) { this.armStrike(p.x + 3 + Math.random() * 6); this.strikeWait = 7 + Math.random() * 4 }
    if (this.strike) {
      const s = this.strike; s.t += dt
      if (s.t < 1.5) { this.strikeMat.uniforms.uI.value = 0.12 + 0.12 * Math.sin(s.t * 40); tension = Math.max(tension, 0.65) }
      else if (s.t < 1.85) {
        this.strikeMat.uniforms.uI.value = 2.2 * (1 - (s.t - 1.5) / 0.35)
        if (!s.hit) {
          s.hit = true; h.shake = 0.8; audio.thud()
          tween('light', 1.5, 0.05, 'out').then(() => tween('light', 0.55, 0.7, 'out'))
          if (Math.abs(p.x - s.x) < 1.3 && this.biteCool <= 0) {
            this.biteCool = 2; h.v.x = p.x < s.x ? -7 : 7; h.v.y = 4
            tween('hollow', 0.6, 0.1, 'out').then(() => tween('hollow', 0, 1.2, 'out'))
          }
        }
      } else { this.strike = null; this.strikeMesh.visible = false; this.strikeMat.uniforms.uI.value = 0 }
    }

    // The pool and the seed
    const inPool = Math.abs(p.x - this.bx) < 4.5
    if (this.allDone && !this.seeded && inPool && p.y < this.gy(this.bx) + 3.5) this._seed()
    if (this.seeded) {
      this.seedT += dt
      p.x += (this.bx - p.x) * (1 - Math.exp(-dt * 1.6)); p.y += (this.gy(this.bx) + 0.5 - p.y) * (1 - Math.exp(-dt * 1.2))
      tension = 0
    }
    audio.setTension(tension)
  }

  _collect(it) {
    it.got = true; it.mesh.visible = false
    const k = it.kind, first = this.counts[k] === 0
    this.counts[k]++
    audio.note(2 + this.counts.water + this.counts.mineral + this.counts.warmth)
    this.h.burst(it.mesh.position.x, it.mesh.position.y, COLORS[k])
    if (first) codex(...FACTS[k])
    this._hud()
    audio.setLevel(0.3 + 0.1 * (this.counts.water + this.counts.mineral + this.counts.warmth) / 3)
    if (!this.allDone && this.counts.water >= NEED && this.counts.mineral >= NEED && this.counts.warmth >= NEED) {
      this.allDone = true
      say('Everything the dark needs is here.', 2800)
      hint('Follow the glow to the pool')
      setTimeout(() => hint(null), 9000)
    }
  }

  async _seed() {
    this.seeded = true; this.h.mode = 'seed'
    hint(null)
    this.quest.classList.remove('on')
    audio.bloom()
    codex('A seed', 'A seed packs a tiny plant and a store of food inside a tough coat, then waits for water and warmth.')
    await say('Water. Stone. Warmth.', 2600)
    await say('Three quiet things, meeting in the dark.', 3200)
    await say('And the spark folded in on itself.', 3400)
    await say('Small. Hard. Waiting.', 3000)
    await say('A beginning.', 3000)
    await sleep(1200)
    say('Chapter 3 \u2014 The Root', 3200)
    say('To be continued.', 3200)
  }

  prepare() {
    if (!this.active) return
    const h = this.h
    this.u.uCamX.value = h.camX
    this.ground.position.set(h.camX, -10, 0)
    this.ridges.forEach((r) => { r.position.x = h.camX; r.position.y = -4 })
    this.sky.position.x = h.camX; this.sky.position.y = h.camY
    this.sky.material.uniforms.uCamY.value = h.camY
    // the pool wakes up as ingredients arrive; the spark shrinks into a seed
    const done = this.counts.water + this.counts.mineral + this.counts.warmth
    const target = this.seeded ? 1 : (this.allDone ? 0.55 + 0.25 * Math.sin(this.time * 2.2) : done / 18)
    this.u.uPool.value += (target - this.u.uPool.value) * 0.05
    if (this.seeded) {
      const k = Math.min(1, this.seedT / 4)
      h.spark.scale.setScalar(2.4 - 1.5 * k); h.sparkMat.uniforms.uI.value = 1.2 + 0.6 * k
    }
  }
}
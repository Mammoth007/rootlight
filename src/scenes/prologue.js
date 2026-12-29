import * as THREE from 'three'
import { world, tween, sleep } from '../core/state.js'
import { input } from '../core/input.js'
import { audio } from '../core/audio.js'
import { say, codex, hint } from '../ui/voice.js'
import { Chapter1 } from './chapter1.js'
import { Chapter2 } from './chapter2.js'

// Real stellar nucleosynthesis: the elements a massive star builds, in order, until iron ends it.
const GLINTS = [
  { x: 28,  sym: 'C',  name: 'Carbon',    line: 'Carbon. The backbone of everything that will ever grow.',   fact: 'Forged when three helium nuclei fuse inside a star.',                       color: 0xffb454 },
  { x: 52,  sym: 'O',  name: 'Oxygen',    line: 'Oxygen. Water, rust, air: all of it waiting to happen.',     fact: 'Made in massive stars. Much of what you breathe was born in one.',          color: 0xffd08a },
  { x: 78,  sym: 'Ne', name: 'Neon',      line: 'Neon. The star burns hotter now, and faster.',               fact: 'Created as a star burns carbon late in its life.',                          color: 0xff8f6b },
  { x: 106, sym: 'Mg', name: 'Magnesium', line: 'Magnesium. Every leaf will one day hold a little of it.',    fact: 'Built deep in the core, in the star\u2019s final stretch. Chlorophyll contains magnesium.', color: 0xffe3a8 },
  { x: 136, sym: 'Si', name: 'Silicon',   line: 'Silicon. The bones of mountains that do not exist yet.',     fact: 'Burns in the last days of a massive star. The rock of worlds starts here.', color: 0xb9d4ff },
  { x: 168, sym: 'S',  name: 'Sulfur',    line: 'Sulfur. There is very little time left.',                    fact: 'Forged in the final weeks, alongside silicon.',                             color: 0xfff1b0 },
  { x: 202, sym: 'Fe', name: 'Iron',      line: 'Iron. The end of the line.',                                 fact: 'Fusing iron takes energy instead of making it. The core collapses. The star ends.', color: 0xffffff },
]

// ---- shared uniforms (one object, used by every material) ----
const U = {
  uTime: { value: 0 }, uDist: { value: 100 }, uPx: { value: 100 }, uCamX: { value: 0 },
  uLight: { value: 0.12 }, uSparkX: { value: 0 }, uAlpha: { value: 0 },
}

const NOISE = /* glsl */ `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1.,0.)), f.x), mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.,1.)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
`
const QUAD_VERT = `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`
const additive = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending }

function glowMaterial(color) {
  return new THREE.ShaderMaterial({
    ...additive, uniforms: { uColor: { value: new THREE.Color(color) }, uI: { value: 1 } },
    vertexShader: QUAD_VERT,
    fragmentShader: `varying vec2 vUv; varying vec3 vW; uniform vec3 uColor; uniform float uI;
      void main(){ float d = length(vUv - 0.5) * 2.0;
        float a = (exp(-d*d*20.0) + exp(-d*d*3.5) * 0.5) * uI * (1.0 - smoothstep(0.88, 1.0, d));
        gl_FragColor = vec4(uColor * a, 1.0); }`,
  })
}

export class Prologue {
  constructor() {
    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(30, 1, 1, 1500)
    this.aspect = 1
    this.p = new THREE.Vector2(0, 0)
    this.v = new THREE.Vector2(0, 0)
    this.camX = 0; this.camY = 0
    this.hollowX = -14
    this.biteCool = 0; this.shake = 0
    this.collected = 0
    this.mode = 'intro' // intro -> line -> unfolding -> free
    this.idle = 0
    this.time = 0
    this.hollowEdge = -1
    this.reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches
    this._build()
    this.ch1 = new Chapter1(this, U)
    this.ch2 = new Chapter2(this, U)
  }

  _build() {
    const S = this.scene

    // Nebula layers: invisible while the world is a line, they appear as it unfolds
    const neb = [
      { z: -48, w: 300, h: 150, a: 0x1b2a6b, b: 0x7a3fa0, par: 0.6, seed: 3.1 },
      { z: -95, w: 520, h: 260, a: 0x0d3b4f, b: 0xb5683a, par: 0.3, seed: 11.7 },
    ]
    this.nebulae = neb.map((n, i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(n.w, n.h), new THREE.ShaderMaterial({
        ...additive,
        uniforms: { uA: { value: new THREE.Color(n.a) }, uB: { value: new THREE.Color(n.b) }, uSeed: { value: n.seed }, uPar: { value: n.par },
          uAlpha: U.uAlpha, uTime: U.uTime, uCamX: U.uCamX },
        vertexShader: QUAD_VERT,
        fragmentShader: `${NOISE} varying vec2 vUv; varying vec3 vW; uniform vec3 uA, uB; uniform float uSeed, uPar, uAlpha, uTime, uCamX;
          void main(){
            vec2 p = vUv * vec2(5.0, 3.0) + vec2(uCamX * uPar * 0.02, 0.0) + uSeed;
            float n = fbm(p + uTime * 0.004);
            float m = smoothstep(0.36, 0.86, n);
            vec3 col = mix(uA, uB, smoothstep(0.3, 0.9, n));
            float edge = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x) * smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
            gl_FragColor = vec4(col * m * edge * uAlpha * 1.9, 1.0); }`,
      }))
      m.position.z = n.z; m.renderOrder = i
      S.add(m); return m
    })

    // Star layers: three depths. Parallax appears by itself once the camera gains perspective.
    const W = 260
    this.starMats = []
    ;[{ z: -12, n: 260, s: 0.12 }, { z: -34, n: 340, s: 0.22 }, { z: -70, n: 420, s: 0.4 }].forEach((L, li) => {
      const pos = new Float32Array(L.n * 3), col = new Float32Array(L.n * 3), size = new Float32Array(L.n), ph = new Float32Array(L.n)
      const tints = [new THREE.Color(0xfff1d6), new THREE.Color(0xaec6ff), new THREE.Color(0xffc48a)]
      for (let i = 0; i < L.n; i++) {
        pos.set([(Math.random() - 0.5) * W, (Math.random() - 0.5) * 90, L.z + (Math.random() - 0.5) * 6], i * 3)
        const t = tints[Math.floor(Math.random() * 3)]; const b = 0.35 + Math.random() * 0.65
        col.set([t.r * b, t.g * b, t.b * b], i * 3)
        size[i] = L.s * (0.5 + Math.random()); ph[i] = Math.random()
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aColor', new THREE.BufferAttribute(col, 3))
      g.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1))
      const mat = new THREE.ShaderMaterial({
        ...additive, uniforms: { uW: { value: W }, uCamX: U.uCamX, uTime: U.uTime, uDist: U.uDist, uPx: U.uPx, uAlpha: U.uAlpha },
        vertexShader: `attribute vec3 aColor; attribute float aSize; attribute float aPhase;
          uniform float uW, uCamX, uTime, uDist, uPx; varying vec3 vC;
          void main(){ vec3 p = position; p.x = mod(p.x - uCamX + uW * 0.5, uW) - uW * 0.5 + uCamX;
            vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
            float tw = 0.65 + 0.35 * sin(uTime * (1.0 + aPhase * 2.0) + aPhase * 40.0);
            gl_PointSize = max(1.5, aSize * uPx * uDist / (-mv.z)); vC = aColor * tw; }`,
        fragmentShader: `varying vec3 vC; uniform float uAlpha;
          void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = exp(-d*d*5.0) * (1.0 - smoothstep(0.8, 1.0, d));
            gl_FragColor = vec4(vC * a * uAlpha, 1.0); }`,
      })
      const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 2 + li
      S.add(pts)
    })

    // The Line: a thin glowing path. Brighter behind you (travelled), dimmer ahead.
    this.line = new THREE.Mesh(new THREE.PlaneGeometry(900, 1.8), new THREE.ShaderMaterial({
      ...additive, uniforms: { uLight: U.uLight, uSparkX: U.uSparkX, uTime: U.uTime }, vertexShader: QUAD_VERT,
      fragmentShader: `varying vec2 vUv; varying vec3 vW; uniform float uLight, uSparkX, uTime;
        void main(){ float y = (vUv.y - 0.5) * 1.8;
          float core = exp(-pow(abs(y) / 0.07, 2.0)); float halo = exp(-abs(y) * 4.5) * 0.28;
          float travelled = smoothstep(uSparkX + 0.5, uSparkX - 3.0, vW.x);
          float near = exp(-abs(vW.x - uSparkX) * 0.06);
          float pulse = 0.9 + 0.1 * sin(vW.x * 0.6 - uTime * 2.0);
          float i = (0.28 + 0.9 * travelled + 0.5 * near) * (0.5 + uLight) * pulse;
          vec3 c = mix(vec3(1.0, 0.72, 0.33), vec3(1.0, 0.95, 0.84), travelled);
          gl_FragColor = vec4(c * (core + halo) * i, 1.0); }`,
    }))
    this.line.position.set(430, 0, 0); this.line.renderOrder = 4.5
    S.add(this.line)

    // Glints (the elements)
    this.glints = GLINTS.map((g, i) => {
      const mat = glowMaterial(g.color)
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat)
      m.position.set(g.x, 0, 0); m.scale.setScalar(1.5); m.renderOrder = 7
      S.add(m); return { ...g, mesh: m, mat, got: false, i }
    })

    // Name labels: drawn inside the scene with the same camera, so they stay glued to their element.
    // They live in their own scene, drawn after the pixel/dither pass so the text stays sharp.
    this.labelScene = new THREE.Scene()
    this.glints.forEach((g) => {
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256
      const x = cv.getContext('2d'); x.textAlign = 'center'; x.shadowColor = 'rgba(5,6,15,0.95)'; x.shadowBlur = 14
      x.fillStyle = '#ffb454'; x.font = '600 112px "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif'
      x.fillText(g.sym, 256, 118)
      x.fillStyle = '#fff1d6'; x.font = '400 46px "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif'
      if ('letterSpacing' in x) x.letterSpacing = '9px'
      x.fillText(g.name.toUpperCase(), 256 + 4, 196)
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4
      const geo = new THREE.PlaneGeometry(4.4, 2.2); geo.translate(0, 1.1, 0) // anchored at its bottom edge
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, opacity: 0 })
      const m = new THREE.Mesh(geo, mat); m.position.set(g.x, 0.7, 0); m.renderOrder = 20
      this.labelScene.add(m); g.label = m; g.la = 0; g.rise = 0
    })

    // Spark + trail
    this.sparkMat = glowMaterial(0xffc46b)
    this.spark = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.sparkMat)
    this.spark.scale.setScalar(2.4); this.spark.renderOrder = 10
    S.add(this.spark)

    const T = 70
    this.trail = new Float32Array(T * 3); this.trailN = T
    const tg = new THREE.BufferGeometry()
    tg.setAttribute('position', new THREE.BufferAttribute(this.trail, 3))
    tg.setAttribute('aAge', new THREE.BufferAttribute(Float32Array.from({ length: T }, (_, i) => i / (T - 1)), 1))
    this.trailPts = new THREE.Points(tg, new THREE.ShaderMaterial({
      ...additive, uniforms: { uDist: U.uDist, uPx: U.uPx },
      vertexShader: `attribute float aAge; uniform float uDist, uPx; varying float vA;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
          vA = pow(1.0 - aAge, 2.0); gl_PointSize = max(1.0, (0.55 * (1.0 - aAge) + 0.05) * uPx * uDist / (-mv.z)); }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(vec3(1.0, 0.72, 0.36) * exp(-d*d*4.0) * vA * 0.8, 1.0); }`,
    }))
    this.trailPts.frustumCulled = false; this.trailPts.renderOrder = 9
    S.add(this.trailPts)

    // Burst pool: a puff of light when you collect something
    this.bursts = Array.from({ length: 3 }, () => {
      const N = 40, dir = new Float32Array(N * 3)
      for (let i = 0; i < N; i++) { const a = Math.random() * Math.PI * 2, s = 0.6 + Math.random() * 1.6; dir.set([Math.cos(a) * s, Math.sin(a) * s, (Math.random() - 0.5) * 1.5], i * 3) }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('aDir', new THREE.BufferAttribute(dir, 3))
      const mat = new THREE.ShaderMaterial({
        ...additive, uniforms: { uT: { value: 9 }, uO: { value: new THREE.Vector3() }, uC: { value: new THREE.Color(0xffffff) }, uDist: U.uDist, uPx: U.uPx },
        vertexShader: `attribute vec3 aDir; uniform float uT, uDist, uPx; uniform vec3 uO; varying float vA;
          void main(){ vec3 p = uO + aDir * (1.0 - exp(-uT * 2.2)) * 2.5; vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
            vA = clamp(1.0 - uT / 1.6, 0.0, 1.0); gl_PointSize = max(1.0, 0.22 * vA * uPx * uDist / (-mv.z)); }`,
        fragmentShader: `varying float vA; uniform vec3 uC; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(uC * exp(-d*d*4.0) * vA, 1.0); }`,
      })
      const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 11; pts.visible = false
      S.add(pts); return { pts, mat, t: 9 }
    })
    this.burstI = 0
  }

  /** Jump the spark (and the camera) somewhere new, with no streak across the screen. */
  teleport(x, y) {
    this.p.set(x, y); this.v.set(0, 0); this.camX = x + 3; this.camY = -1.0
    for (let i = 0; i < this.trailN; i++) { this.trail[i * 3] = x; this.trail[i * 3 + 1] = y }
  }

  burst(x, y, color) {
    const b = this.bursts[this.burstI++ % this.bursts.length]
    b.t = 0; b.pts.visible = true; b.mat.uniforms.uO.value.set(x, y, 0); b.mat.uniforms.uC.value.set(color)
  }

  resize(aspect) { this.aspect = aspect }

  // ---------------- story ----------------
  async start() {
    this.mode = 'line'
    audio.setLevel(0)
    await sleep(2200)
    say('Something ended.', 2600)
    say('A star, older than any name, has gone out.', 3200)
    say('Its ashes are still traveling.', 3000)
    await sleep(3500)
    hint('Hold to travel')
    this.hinting = true
  }

  async onCollect(g) {
    g.got = true
    this.collected++
    audio.note(g.i)
    audio.setLevel(this.collected / GLINTS.length)
    this.burst(g.mesh.position.x, 0, g.color)
    g.mesh.visible = false
    codex(g.name, g.fact)
    if (g.i < GLINTS.length - 1) say(g.line, 3200)
    tween('light', 0.12 + this.collected * 0.1, 1.2, 'out')
    if (this.hinting) { hint(null); this.hinting = false }
    if (this.collected === GLINTS.length) this.unfold()
  }

  async unfold() {
    this.mode = 'unfolding'
    this.hollowX = -999
    audio.setTension(0)
    await sleep(1200)
    // The star's last breath: one white flash, then dark
    tween('light', 1.7, 0.5, 'out').then(() => tween('light', 0.0, 3.5, 'inOut'))
    await say(GLINTS[GLINTS.length - 1].line, 2600)
    await say('Iron cannot feed a star.', 3000)
    await say('So the star fell in on itself.', 3400)
    await sleep(1800)
    await say('And then, nothing.', 3200)
    await sleep(2200)

    // The slow return: light first, then shape, then depth
    tween('light', 0.5, 7, 'inOut')
    await say('But light does not know how to stop.', 3800)
    audio.setOpen(0.4)
    await Promise.all([tween('pixel', 3, 10, 'inOut'), say('Slowly, the dark began to remember shapes.', 4200)])
    await Promise.all([
      tween('pixel', 2, 9, 'inOut'), tween('dither', 0.5, 9, 'inOut'), tween('dimension', 0.18, 10, 'inOut'),
      say('Dust drifted. Gravity noticed.', 4000),
    ])
    audio.bloom()
    await Promise.all([
      tween('dimension', 1, 16, 'inOut'), tween('pixel', 1, 13, 'inOut'),
      tween('dither', 0, 12, 'inOut'), tween('light', 1.0, 13, 'inOut'),
      say('And the line unfolded.', 3600).then(() => say('There was more than a line.', 4200)),
    ])
    this.mode = 'free'
    say('Chapter 1 \u2014 The Gathering', 3000)
    this.ch1.begin()
  }

  bite() {
    if (this.biteCool > 0) return
    this.biteCool = 2.5; this.shake = 0.6
    audio.thud()
    tween('hollow', 0.7, 0.12, 'out').then(() => tween('hollow', 0, 1.4, 'out'))
    tween('light', Math.max(0.04, world.light * 0.45), 0.2, 'out').then(() => tween('light', 0.12 + this.collected * 0.1, 2.2, 'out'))
    this.hollowX = this.p.x - 11
  }

  // ---------------- per-tick update (fixed 1/60 s) ----------------
  update(dt) {
    this.time += dt
    this.biteCool = Math.max(0, this.biteCool - dt)
    const k = input.keys
    const right = input.down || k.has('ArrowRight') || k.has('KeyD') || k.has('Space')
    const left = k.has('ArrowLeft') || k.has('KeyA')
    const up = k.has('ArrowUp') || k.has('KeyW'), down = k.has('ArrowDown') || k.has('KeyS')

    let dx = 0, dy = 0, speed = 2.7
    if (this.mode === 'line') {
      dx = (right ? 1 : 0) - (left ? 0.6 : 0)
    } else if (this.mode === 'free') {
      speed = 3.6
      if (input.down) {
        const t = this.pointerWorld()
        const vx = t.x - this.p.x, vy = t.y - this.p.y, len = Math.hypot(vx, vy)
        if (len > 0.3) { dx = vx / len; dy = vy / len }
      }
      dx += (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (left ? 1 : 0)
      dy += (up ? 1 : 0) - (down ? 1 : 0)
    }
    if (this.mode === 'free') this.ch1.apply(this.v, this.p, dt)
    const ax = 1 - Math.exp(-dt * 3.2)
    this.v.x += (dx * speed - this.v.x) * ax
    this.v.y += (dy * speed - this.v.y) * ax
    this.p.x += this.v.x * dt
    if (this.mode === 'line') this.p.y += (0 - this.p.y) * (1 - Math.exp(-dt * 6))
    else this.p.y += this.v.y * dt
    if (this.ch2.active && !this.ch2.seeded) this.ch2.constrain(this.p, this.v)

    if (this.hinting && right) { hint(null); this.hinting = false }
    // Idle hint
    if (this.mode === 'line' && !right) this.idle += dt; else this.idle = 0
    if (this.mode === 'line' && this.hinting === false && this.idle > 7 && this.collected < GLINTS.length) { hint('Hold to travel'); this.hinting = true }

    // Glints
    for (const g of this.glints) {
      if (g.got) continue
      g.mesh.scale.setScalar(1.5 + 0.22 * Math.sin(this.time * 2.2 + g.i))
      g.mat.uniforms.uI.value = 0.7 + 0.3 * Math.sin(this.time * 3 + g.i * 1.7) + world.light * 0.4
      if (Math.hypot(g.x - this.p.x, this.p.y) < 1.15 && this.mode === 'line') this.onCollect(g)
    }

    // The Hollow creeps in from behind
    if (this.mode === 'line' && this.time > 6) {
      this.hollowX += 0.62 * dt
      if (this.p.x - this.hollowX < 1.3) this.bite()
    }

    // Danger music: how close is the Hollow?
    if (this.mode === 'line' && this.hollowX > -900) audio.setTension(Math.max(0, Math.min(1, 1 - (this.p.x - this.hollowX - 1.3) / 8)))
    else if (this.mode !== 'free') audio.setTension(0)
    this.ch1.update(dt)
    this.ch2.update(dt)

    // Bursts + trail
    for (const b of this.bursts) { if (b.pts.visible) { b.t += dt; b.mat.uniforms.uT.value = b.t; if (b.t > 1.7) b.pts.visible = false } }
    for (let i = this.trailN - 1; i > 0; i--) { this.trail[i * 3] += (this.trail[(i - 1) * 3] - this.trail[i * 3]) * 0.55; this.trail[i * 3 + 1] += (this.trail[(i - 1) * 3 + 1] - this.trail[i * 3 + 1]) * 0.55 }
    this.trail[0] = this.p.x; this.trail[1] = this.p.y
    this.trailPts.geometry.attributes.position.needsUpdate = true

    // Camera follows with a little lead
    const f = 1 - Math.exp(-dt * 2.6)
    const c1 = this.ch1.active, c2 = this.ch2.active
    const tx = c2 ? this.p.x + 3.5 : c1 ? (this.p.x + this.ch1.center.x) * 0.5 : this.p.x + this.v.x * 0.55 + (this.mode === 'line' ? 2.5 : 0)
    const ty = c2 ? -1.0 + (this.p.y - this.ch2.gy(this.p.x) - 3) * 0.3 : c1 ? (this.p.y + this.ch1.center.y) * 0.5 : (this.mode === 'line' ? 0 : this.p.y * 0.55)
    this.camX += (tx - this.camX) * f
    this.camY += (ty - this.camY) * f
    this.shake = Math.max(0, this.shake - dt * 1.4)
  }

  pointerWorld() {
    const c = this.camera
    const v = new THREE.Vector3(input.x, input.y, 0.5).unproject(c)
    const d = v.sub(c.position)
    const t = -c.position.z / d.z
    return { x: c.position.x + d.x * t, y: c.position.y + d.y * t }
  }

  // ---------------- per-frame (before drawing) ----------------
  prepare(sceneHeightPx) {
    const H = Math.max(10, 15 / this.aspect)
    const d = world.dimension
    // The "dolly zoom": the field of view widens while the camera moves in,
    // so a flat orthographic-like view melts into true perspective with no jump.
    const t0 = Math.tan(THREE.MathUtils.degToRad(0.75)), t1 = Math.tan(THREE.MathUtils.degToRad(24))
    const t = t0 + (t1 - t0) * d
    const dist = H / 2 / t
    const c = this.camera
    c.aspect = this.aspect; c.fov = THREE.MathUtils.radToDeg(2 * Math.atan(t))
    const sh = this.reduceMotion ? 0 : this.shake
    c.position.set(this.camX + (Math.random() - 0.5) * sh * 0.6, this.camY + (Math.random() - 0.5) * sh * 0.6, dist)
    c.updateProjectionMatrix(); c.updateMatrixWorld()

    U.uDist.value = dist; U.uPx.value = sceneHeightPx / H
    U.uTime.value = this.time; U.uCamX.value = this.camX; U.uLight.value = world.light; U.uSparkX.value = this.p.x
    U.uAlpha.value = THREE.MathUtils.smoothstep(d, 0.05, 0.55) * (0.3 + 0.7 * Math.min(1, world.light))

    this.spark.position.set(this.p.x, this.p.y, 0)
    this.sparkMat.uniforms.uI.value = 0.9 + world.light * 0.7
    this.ch1.prepare()
    this.ch2.prepare()
    {
      const showLabels = this.mode === 'line'
      const scale = Math.max(1, H / 10)
      for (const g of this.glints) {
        const dist = Math.abs(g.x - this.p.x)
        let target = showLabels ? Math.min(1, Math.max(0, 1 - (dist - 7) / 11)) : 0
        if (g.got) { target = 0; g.rise = Math.min(1.6, g.rise + 0.012) }
        g.la += (target - g.la) * (g.got ? 0.05 : 0.12)
        g.label.visible = g.la > 0.01
        g.label.material.opacity = g.la
        g.label.scale.setScalar(scale)
        g.label.position.set(g.x, 0.7 + g.rise, 0)
      }
    }
    this.nebulae.forEach((n) => { n.visible = d > 0.03; n.position.x = this.camX; n.position.y = this.camY * 0.8 })

    // where is the Hollow's edge on screen?
    if (this.mode === 'line' && this.hollowX > -900) {
      const ndc = new THREE.Vector3(this.hollowX, 0, 0).project(c)
      this.hollowEdge = ndc.x * 0.5 + 0.5
    } else this.hollowEdge = -1
  }
}
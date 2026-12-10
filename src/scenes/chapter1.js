import * as THREE from 'three'
import { sleep } from '../core/state.js'
import { audio } from '../core/audio.js'
import { say, codex, hint } from '../ui/voice.js'

// Chapter 1: The Gathering.
// A swirl of dust circles a point of gravity. Gather the glowing clumps and the dust falls
// together into a young planet. Stay away from the core, because gravity pulls you in.

const CLUMPS = 8
const FACTS = {
  1: ['Dust', 'Grains in a young star\u2019s disk stick together when they touch, building bigger clumps.'],
  3: ['Pebbles', 'Clumps grow to pebbles and boulders. Gravity begins to favour the biggest ones.'],
  5: ['Planetesimals', 'Bodies kilometres wide form, then crash and merge into worlds.'],
}
const NOISE = `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1.,0.)), f.x), mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.,1.)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
`
const additive = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending }

export class Chapter1 {
  constructor(host, U) {
    this.h = host; this.U = U
    this.active = false; this.done = false
    this.center = new THREE.Vector2()
    this.acc = 0; this.accTarget = 0; this.got = 0; this.time = 0
    this.tension = 0; this.burnCool = 0; this.fade = 0
    this.group = new THREE.Group(); this.group.visible = false
    host.scene.add(this.group)
    this._build()
  }

  get coreR() { return 0.45 + 1.9 * this.acc + 0.5 }

  _build() {
    const N = 900, U = this.U
    const aR = new Float32Array(N), aA = new Float32Array(N), aS = new Float32Array(N), aSize = new Float32Array(N), aC = new Float32Array(N * 3), aPos = new Float32Array(N * 3)
    const warm = new THREE.Color(0xffc48a), cool = new THREE.Color(0x9fc4ff)
    for (let i = 0; i < N; i++) {
      aR[i] = 2.2 + Math.pow(Math.random(), 0.8) * 7.5
      aA[i] = Math.random() * Math.PI * 2
      aS[i] = 0.7 + Math.random() * 0.6
      aSize[i] = 0.05 + Math.random() * 0.1
      const c = warm.clone().lerp(cool, Math.random() * 0.7).multiplyScalar(0.5 + Math.random() * 0.5)
      aC.set([c.r, c.g, c.b], i * 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(aPos, 3))
    g.setAttribute('aR', new THREE.BufferAttribute(aR, 1)); g.setAttribute('aA', new THREE.BufferAttribute(aA, 1))
    g.setAttribute('aS', new THREE.BufferAttribute(aS, 1)); g.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1)); g.setAttribute('aC', new THREE.BufferAttribute(aC, 3))
    this.dustMat = new THREE.ShaderMaterial({
      ...additive,
      uniforms: { uTime: U.uTime, uDist: U.uDist, uPx: U.uPx, uCenter: { value: new THREE.Vector2() }, uAcc: { value: 0 }, uFade: { value: 0 } },
      vertexShader: `attribute float aR, aA, aS, aSize; attribute vec3 aC; uniform float uTime, uDist, uPx, uAcc; uniform vec2 uCenter; varying vec3 vC;
        void main(){
          float r = aR * (1.0 - 0.86 * uAcc);
          float a = aA + uTime * aS * 2.2 / pow(r, 1.5);         // closer = faster (Kepler)
          vec3 p = vec3(uCenter + vec2(cos(a), sin(a) * (0.62 + 0.3 * uAcc)) * r, sin(a) * r * 0.22 * (1.0 - uAcc));
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = max(1.5, aSize * uPx * uDist / (-mv.z)); vC = aC; }`,
      fragmentShader: `varying vec3 vC; uniform float uFade;
        void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = exp(-d*d*4.5) * (1.0 - smoothstep(0.8, 1.0, d)); gl_FragColor = vec4(vC * a * uFade, 1.0); }`,
    })
    this.dust = new THREE.Points(g, this.dustMat); this.dust.frustumCulled = false; this.dust.renderOrder = 8
    this.group.add(this.dust)

    // The young planet: a lit sphere whose surface cools from molten to rock as it grows
    this.planetMat = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false,
      uniforms: { uTime: U.uTime, uAcc: { value: 0 }, uFade: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `${NOISE} varying vec2 vUv; uniform float uTime, uAcc, uFade;
        void main(){
          vec2 p = (vUv - 0.5) * 2.0; float r = length(p); if (r > 1.0) discard;
          vec3 n = vec3(p, sqrt(1.0 - r * r));
          float diff = clamp(dot(n, normalize(vec3(-0.55, 0.6, 0.6))), 0.0, 1.0);
          float s = fbm(p * 3.2 + uTime * 0.03);
          vec3 molten = mix(vec3(0.9, 0.25, 0.05), vec3(1.0, 0.75, 0.3), s);
          vec3 rock = mix(vec3(0.12, 0.14, 0.2), vec3(0.35, 0.3, 0.28), s);
          vec3 col = mix(molten, rock, smoothstep(0.35, 1.0, uAcc)) * (0.25 + 0.95 * diff);
          col += vec3(1.0, 0.55, 0.2) * pow(1.0 - n.z, 3.0) * (1.0 - uAcc * 0.6) * 0.7;   // glowing rim
          gl_FragColor = vec4(col * uFade, smoothstep(1.0, 0.94, r) * uFade); }`,
    })
    this.planet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.planetMat); this.planet.renderOrder = 5
    this.group.add(this.planet)

    // Glowing clumps to gather
    this.clumps = Array.from({ length: CLUMPS }, (_, i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
        ...additive, uniforms: { uI: { value: 1 }, uFade: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying vec2 vUv; uniform float uI, uFade; void main(){ float d = length(vUv - 0.5) * 2.0;
          float a = (exp(-d*d*16.0) + exp(-d*d*3.0) * 0.5) * uI * uFade * (1.0 - smoothstep(0.88, 1.0, d)); gl_FragColor = vec4(vec3(1.0, 0.86, 0.55) * a, 1.0); }`,
      }))
      m.renderOrder = 9; m.scale.setScalar(1.3); this.group.add(m)
      return { mesh: m, a: (i / CLUMPS) * Math.PI * 2 + Math.random() * 0.5, R: 4.2 + Math.random() * 3.6, w: 0.35 + Math.random() * 0.25, got: false }
    })
  }

  async begin() {
    const h = this.h
    this.center.set(h.p.x + 9.5, 0)
    this.group.visible = true; this.active = true
    audio.setLevel(0.45)
    await sleep(2500)
    say('Everything is falling together.', 2600)
    say('Gather what is left.', 2600)
    hint('Hold to steer. Gather the glowing clumps. Stay clear of the core.')
    await sleep(9000); hint(null)
  }

  /** Gravity: pulls the spark toward the centre. Called every tick. */
  apply(v, p, dt) {
    if (!this.active || this.done) return
    const dx = this.center.x - p.x, dy = this.center.y - p.y
    const r = Math.max(0.5, Math.hypot(dx, dy))
    const k = 15 / (r + 1.2)
    v.x += (dx / r) * k * dt; v.y += (dy / r) * k * dt
    this.tension = Math.max(0, Math.min(1, 1 - (r - this.coreR) / 3.5))
    if (r < this.coreR && this.burnCool <= 0) {          // too close: the core burns and throws you out
      this.burnCool = 2.2; audio.thud(); this.h.shake = 0.7
      v.x = -(dx / r) * 9; v.y = -(dy / r) * 9
    }
  }

  update(dt) {
    if (!this.active) return
    this.time += dt; this.burnCool = Math.max(0, this.burnCool - dt)
    this.fade = Math.min(1, this.fade + dt * 0.5)
    this.acc += (this.accTarget - this.acc) * (1 - Math.exp(-dt * 1.4))
    const p = this.h.p
    this.clumps.forEach((c, i) => {
      if (c.got) return
      c.a += c.w * dt / Math.pow(c.R / 5, 1.5)
      const x = this.center.x + Math.cos(c.a) * c.R, y = this.center.y + Math.sin(c.a) * c.R * 0.7
      c.mesh.position.set(x, y, 0)
      c.mesh.scale.setScalar(1.25 + 0.25 * Math.sin(this.time * 2.4 + i))
      c.mesh.material.uniforms.uFade.value = this.fade
      if (!this.done && Math.hypot(x - p.x, y - p.y) < 1.05) this.collect(c)
    })
    if (this.done) this.tension = 0
    audio.setTension(this.tension)
  }

  collect(c) {
    c.got = true; c.mesh.visible = false
    this.got++
    this.accTarget = this.got / CLUMPS
    audio.note(this.got + 1); audio.setLevel(0.45 + 0.5 * this.got / CLUMPS)
    this.h.burst(c.mesh.position.x, c.mesh.position.y, 0xffd9a0)
    if (FACTS[this.got]) codex(...FACTS[this.got])
    if (this.got === CLUMPS) this.finish()
  }

  async finish() {
    this.done = true; this.tension = 0
    await sleep(2200)
    audio.bloom()
    codex('A planet', 'Our own solar system\u2019s planets formed this way, about 4.6 billion years ago, from a spinning disk of gas and dust.')
    say('A world.', 2600)
    say('Cold, and waiting.', 2600)
    await sleep(5200)
    say('Chapter 2 \u2014 The Cold', 3000)
    say('To be continued.', 3000)
  }

  prepare() {
    if (!this.active) return
    const r = 0.35 + 1.9 * this.acc
    this.planet.position.set(this.center.x, this.center.y, 0)
    this.planet.scale.setScalar(r * 2)
    this.planetMat.uniforms.uAcc.value = this.acc; this.planetMat.uniforms.uFade.value = this.fade
    this.dustMat.uniforms.uCenter.value.copy(this.center); this.dustMat.uniforms.uAcc.value = this.acc
    this.dustMat.uniforms.uFade.value = this.fade * (1 - 0.92 * THREE.MathUtils.smoothstep(this.acc, 0.7, 1.0))
  }
}
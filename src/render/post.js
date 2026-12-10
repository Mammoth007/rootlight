import * as THREE from 'three'

// The look pipeline. The scene is drawn to an offscreen image, then ONE final pass adds:
//   big pixels  ->  Bayer dither  ->  bloom  ->  the Hollow (static)  ->  vignette + grain
// Everything is driven by the shared "world" numbers, so one number changes the whole picture.

const VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`

const BRIGHT = /* glsl */ `
precision highp float;
uniform sampler2D tScene; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tScene, vUv).rgb;
  float l = max(max(c.r, c.g), c.b);
  gl_FragColor = vec4(c * smoothstep(0.5, 1.0, l), 1.0);
}`

const BLUR = /* glsl */ `
precision highp float;
uniform sampler2D tMap; uniform vec2 uDir; varying vec2 vUv;
void main(){
  vec3 s = texture2D(tMap, vUv).rgb * 0.227027;
  s += texture2D(tMap, vUv + uDir * 1.3846).rgb * 0.3162162; s += texture2D(tMap, vUv - uDir * 1.3846).rgb * 0.3162162;
  s += texture2D(tMap, vUv + uDir * 3.2308).rgb * 0.0702703; s += texture2D(tMap, vUv - uDir * 3.2308).rgb * 0.0702703;
  gl_FragColor = vec4(s, 1.0);
}`

const COMPOSITE = /* glsl */ `
precision highp float;
uniform sampler2D tScene; uniform sampler2D tBloom;
uniform vec2 uRes; uniform float uCell; uniform float uDither; uniform float uHollow; uniform float uEdge;
uniform float uTime; uniform float uBloom; uniform vec3 uInk; uniform vec3 uPaper;
varying vec2 vUv;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// 8x8 ordered (Bayer) dither threshold, 0..1
float bayer8(vec2 p){
  ivec2 q = ivec2(mod(p, 8.0));
  int a = q.x ^ q.y; int b = q.y;
  int v = ((a & 1) << 5) | ((b & 1) << 4) | ((a & 2) << 2) | ((b & 2) << 1) | ((a & 4) >> 1) | ((b & 4) >> 2);
  return (float(v) + 0.5) / 64.0;
}

void main(){
  vec2 frag = vUv * uRes;

  // The Hollow: whole blocks of the picture forget their detail. The mask is measured once per
  // big block, so its edge is clean and blocky instead of smeared.
  float big = uCell * 7.0;
  vec2 bid = floor(frag / big);
  vec2 buv = (bid + 0.5) * big / uRes;
  float n = noise(buv * vec2(4.0, 2.5) + vec2(uTime * 0.05, 0.0));
  float thr = 1.0 - uHollow * 1.15;
  float cover = uHollow > 0.001 ? step(thr, n) : 0.0;
  float front = uEdge + (n - 0.5) * 0.18;
  float creep = 1.0 - step(front, buv.x);
  float m = max(cover, creep);

  // Big pixels (and bigger still inside the Hollow)
  float cell = uCell * (1.0 + m * 6.0);
  vec2 id = floor(frag / cell);
  vec2 uvS = (id + 0.5) * cell / uRes;

  vec3 col = texture2D(tScene, uvS).rgb + texture2D(tBloom, uvS).rgb * uBloom;

  // Two-colour dither
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float bit = step(bayer8(id), clamp(lum * 1.35, 0.0, 1.0));
  col = mix(col, mix(uInk, uPaper, bit), uDither);

  // Static inside the Hollow
  float s = hash(id + floor(uTime * 20.0));
  col = mix(col, vec3(step(0.5, s)) * 0.5 + 0.04, m * 0.9);

  // Vignette + a little film grain once the picture is smooth
  vec2 q = vUv - 0.5;
  col *= 1.0 - dot(q, q) * 1.15;
  col += (hash(frag + uTime) - 0.5) * 0.04 * (1.0 - uDither) * (1.0 - m);
  gl_FragColor = vec4(col, 1.0);
}`

export class Post {
  constructor(renderer) {
    this.r = renderer
    this.size = new THREE.Vector2(1, 1)
    this.scale = 1
    const opts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }
    this.rt = new THREE.WebGLRenderTarget(4, 4, opts)
    this.b0 = new THREE.WebGLRenderTarget(4, 4, opts)
    this.b1 = new THREE.WebGLRenderTarget(4, 4, opts)

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2))
    this.quad = new THREE.Mesh(geo, null)
    this.quad.frustumCulled = false
    this.quadScene = new THREE.Scene()
    this.quadScene.add(this.quad)
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)

    const mk = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false })
    this.mBright = mk(BRIGHT, { tScene: { value: null } })
    this.mBlur = mk(BLUR, { tMap: { value: null }, uDir: { value: new THREE.Vector2() } })
    this.u = {
      tScene: { value: null }, tBloom: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uCell: { value: 1 },
      uDither: { value: 1 }, uHollow: { value: 0 }, uEdge: { value: -1 }, uTime: { value: 0 }, uBloom: { value: 0.9 },
      uInk: { value: new THREE.Color(0x07060d) }, uPaper: { value: new THREE.Color(0xfff1d6) },
    }
    this.mComp = mk(COMPOSITE, this.u)
  }

  /** w, h = drawing-buffer size in real pixels. scale = render scale (1 = full). */
  resize(w, h, scale = this.scale) {
    this.size.set(w, h)
    this.scale = scale
    const sw = Math.max(2, Math.round(w * scale)), sh = Math.max(2, Math.round(h * scale))
    this.rt.setSize(sw, sh)
    const bw = Math.max(2, Math.round(sw / 4)), bh = Math.max(2, Math.round(sh / 4))
    this.b0.setSize(bw, bh); this.b1.setSize(bw, bh)
    this.mBlurTexel = new THREE.Vector2(1 / bw, 1 / bh)
    this.u.uRes.value.set(w, h)
  }
  get sceneHeight() { return this.rt.height }

  _pass(mat, target) {
    this.quad.material = mat
    this.r.setRenderTarget(target)
    this.r.render(this.quadScene, this.quadCam)
  }

  render(scene, camera, world, time, edge, dpr) {
    const r = this.r
    r.setRenderTarget(this.rt); r.setClearColor(0x05060f, 1); r.clear()
    r.render(scene, camera)

    this.mBright.uniforms.tScene.value = this.rt.texture
    this._pass(this.mBright, this.b0)
    this.mBlur.uniforms.tMap.value = this.b0.texture
    this.mBlur.uniforms.uDir.value.set(this.mBlurTexel.x * 1.5, 0)
    this._pass(this.mBlur, this.b1)
    this.mBlur.uniforms.tMap.value = this.b1.texture
    this.mBlur.uniforms.uDir.value.set(0, this.mBlurTexel.y * 1.5)
    this._pass(this.mBlur, this.b0)

    const u = this.u
    u.tScene.value = this.rt.texture
    u.tBloom.value = this.b0.texture
    u.uCell.value = Math.max(1, (world.pixel - 1) * dpr + 1)
    u.uDither.value = world.dither
    u.uHollow.value = world.hollow
    u.uEdge.value = edge
    u.uTime.value = time
    u.uBloom.value = 0.55 + world.light * 0.5
    this._pass(this.mComp, null)
  }
}

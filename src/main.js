import './style.css'
import * as THREE from 'three'
import { world, updateTweens, setNow } from './core/state.js'
import { initInput } from './core/input.js'
import { audio } from './core/audio.js'
import { Post } from './render/post.js'
import { Prologue } from './scenes/prologue.js'

const canvas = document.getElementById('c')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false, depth: false })
renderer.autoClear = false
const post = new Post(renderer)
const scene = new Prologue()

// ---- sizing + adaptive quality: protects frame rate on weaker phones ----
const phone = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 700
const perf = { scale: phone ? 0.7 : 1, ema: 16.7, slow: 0, fast: 0, dpr: 1, maxDpr: phone ? 1.5 : 2 }
function resize() {
  perf.dpr = Math.min(window.devicePixelRatio || 1, perf.maxDpr)
  const w = window.innerWidth, h = window.innerHeight
  renderer.setPixelRatio(perf.dpr)
  renderer.setSize(w, h, false)
  post.resize(Math.round(w * perf.dpr), Math.round(h * perf.dpr), perf.scale)
  scene.resize(w / h)
}
window.addEventListener('resize', resize)
resize()

function adapt(frameMs) {
  perf.ema += (frameMs - perf.ema) * 0.05
  if (perf.ema > 21) { perf.slow += frameMs / 1000; perf.fast = 0 } else if (perf.ema < 14.5) { perf.fast += frameMs / 1000; perf.slow = 0 } else { perf.slow = perf.fast = 0 }
  if (perf.slow > 0.8 && perf.scale > 0.4) { perf.scale = Math.max(0.4, perf.scale - 0.1); perf.slow = 0; resize() }
  if (perf.fast > 8 && perf.scale < (phone ? 0.85 : 1)) { perf.scale = Math.min(phone ? 0.85 : 1, perf.scale + 0.05); perf.fast = 0; resize() }
}

// ---- start (needs one tap so the browser allows sound) ----
const intro = document.getElementById('intro')
let started = false
initInput(canvas, () => {
  if (started) return
  started = true
  audio.init()
  intro.classList.add('gone')
  scene.start()
})

// ---- debug / learning panel ----
const dbg = document.getElementById('debug')
if (new URLSearchParams(location.search).has('debug')) dbg.hidden = false
window.addEventListener('keydown', (e) => { if (e.code === 'KeyP' || (e.code === 'KeyG' && e.shiftKey)) dbg.hidden = !dbg.hidden })
dbg.querySelectorAll('input').forEach((el) => el.addEventListener('input', () => setNow(el.dataset.k, parseFloat(el.value))))
const stat = document.getElementById('stat')
setInterval(() => {
  if (dbg.hidden) return
  dbg.querySelectorAll('input').forEach((el) => {
    if (document.activeElement !== el) el.value = world[el.dataset.k]
    el.nextElementSibling.textContent = (+world[el.dataset.k]).toFixed(2)
  })
  stat.textContent = `${(1000 / perf.ema).toFixed(0)} fps  |  render scale ${perf.scale.toFixed(2)}`
}, 250)

// ---- the loop: fixed 60 Hz logic, draw every frame ----
const STEP = 1 / 60
let last = performance.now(), acc = 0, time = 0
function frame(now) {
  requestAnimationFrame(frame)
  const ms = now - last; last = now
  const dt = Math.min(0.1, ms / 1000)
  adapt(Math.min(ms, 100))
  acc += dt; time += dt
  while (acc >= STEP) { updateTweens(STEP); scene.update(STEP); acc -= STEP }
  scene.prepare(post.sceneHeight)
  post.render(scene.scene, scene.camera, world, time, scene.hollowEdge, perf.dpr)
    renderer.render(scene.labelScene, scene.camera) // names: same camera, drawn on top, always aligned
}
requestAnimationFrame(frame)
document.addEventListener('visibilitychange', () => { last = performance.now() })

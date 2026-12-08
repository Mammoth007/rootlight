// The "world state": a handful of numbers that control how the whole game looks.
// Every scene reads these; the story changes them with tween().
export const world = {
  pixel: 6,        // size of one big pixel (1 = full sharpness)
  dither: 1,       // 0 = smooth colour, 1 = two-colour Bayer dither
  dimension: 0,    // 0 = a flat line (1D), 1 = full perspective depth (3D)
  light: 0.12,     // how much light the world holds
  hollow: 0,       // 0..1, how much of the picture is eaten by static
}

const ease = {
  linear: (t) => t,
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  out: (t) => 1 - Math.pow(1 - t, 3),
}
const tweens = new Map()

/** Smoothly move world[key] to a value. Returns a promise that resolves when done. */
export function tween(key, to, seconds = 1, easing = 'inOut') {
  return new Promise((resolve) => {
    const prev = tweens.get(key)
    if (prev) prev.resolve()
    tweens.set(key, { from: world[key], to, dur: Math.max(0.0001, seconds), t: 0, ease: ease[easing] || ease.inOut, resolve })
  })
}

/** Set a value instantly and cancel any running tween on it. */
export function setNow(key, value) {
  const prev = tweens.get(key)
  if (prev) { tweens.delete(key); prev.resolve() }
  world[key] = value
}

export function updateTweens(dt) {
  for (const [key, tw] of tweens) {
    tw.t += dt
    const p = Math.min(1, tw.t / tw.dur)
    world[key] = tw.from + (tw.to - tw.from) * tw.ease(p)
    if (p >= 1) { tweens.delete(key); tw.resolve() }
  }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

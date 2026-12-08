// One input for mouse, touch and keyboard: "hold" and "where".
export const input = { down: false, x: 0, y: 0, keys: new Set(), anyGesture: false }

export function initInput(el, onFirstGesture) {
  const setPos = (e) => {
    const r = el.getBoundingClientRect()
    input.x = ((e.clientX - r.left) / r.width) * 2 - 1
    input.y = -(((e.clientY - r.top) / r.height) * 2 - 1)
  }
  const gesture = () => {
    if (!input.anyGesture) { input.anyGesture = true; onFirstGesture && onFirstGesture() }
  }
  window.addEventListener('pointerdown', (e) => { input.down = true; setPos(e); gesture() })
  window.addEventListener('pointermove', setPos)
  window.addEventListener('pointerup', () => { input.down = false })
  window.addEventListener('pointercancel', () => { input.down = false })
  window.addEventListener('blur', () => { input.down = false; input.keys.clear() })
  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT') return
    input.keys.add(e.code)
    if (e.code === 'Space' || e.code === 'Enter') gesture()
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault()
  })
  window.addEventListener('keyup', (e) => input.keys.delete(e.code))
  window.addEventListener('contextmenu', (e) => e.preventDefault())
}

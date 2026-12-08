import { sleep } from '../core/state.js'
const $ = (id) => document.getElementById(id)
let chain = Promise.resolve()
let codexTimer = 0

/** The narrator. Lines appear one after another, never on top of each other. */
export function say(text, hold = 2600) {
  chain = chain.then(async () => {
    const el = $('voice')
    el.textContent = text
    el.classList.add('on')
    await sleep(900 + hold)
    el.classList.remove('on')
    await sleep(900)
  })
  return chain
}

/** A small field-journal note about a real fact. */
export function codex(title, fact) {
  const el = $('codex')
  el.querySelector('b').textContent = title
  el.querySelector('span').textContent = fact
  el.classList.add('on')
  clearTimeout(codexTimer)
  codexTimer = setTimeout(() => el.classList.remove('on'), 7000)
}

export function hint(text) {
  const el = $('hint')
  if (text) { el.textContent = text; el.classList.add('on') } else el.classList.remove('on')
}

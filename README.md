# Rootlight

A story game that starts as a single line and unfolds into depth, light and, later, a forest.
Built with JavaScript, Three.js and Vite. Runs in any modern browser (Android, iOS, Windows).

## Run it
```
npm install
npm run dev        # opens a local server; use the "Network" address on your phone
npm run build      # makes the /dist folder
```
Open it with `?debug=1` on the end of the address (or press P) to get sliders for the world.

## How it is organised
| File | What it does |
|---|---|
| `src/core/state.js` | The "world": pixel, dither, dimension, light, hollow. `tween()` moves them smoothly. |
| `src/core/input.js` | Mouse, touch and keyboard as one "hold and point" input. |
| `src/core/audio.js` | Generated sound (no audio files). |
| `src/render/post.js` | The look: big pixels, dither, bloom, the Hollow, vignette, grain. |
| `src/scenes/prologue.js` | The Prologue: the line, the glints, the unfolding. |
| `src/ui/voice.js` | Narrator text, the field-journal notes, hints. |
| `src/main.js` | The game loop and adaptive quality. |

## Learn by changing things
- In `prologue.js`, change a glint's `x` and see it move along the line.
- In `state.js`, change the starting `pixel` or `dither`.
- In `unfold()`, change the tween durations (9, 8, 7) to make the transformation faster or slower.

## Publish
Push to GitHub, then Settings > Pages > Source: GitHub Actions. The `base: './'` setting means it works under any repo name.

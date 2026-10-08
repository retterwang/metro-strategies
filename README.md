# Metro Strategies

English | [简体中文](README.zh-CN.md)

Three core strategy modules extracted from the [metro.abetterplace2.live](https://metro.abetterplace2.live)
photo-mosaic project, published as decoupled, dependency-free JavaScript modules.

The project they come from fills a viewport with a self-rearranging grid of photo tiles that
flip in 3D and swap in new photos indefinitely. The interesting parts are not the DOM plumbing
but three reusable policies: *how tiles flip*, *which photo goes where*, and *how the grid is
laid out*. Each is isolated here so it can be read, tested and reused on its own.

## Modules

| Module | File | Description |
|--------|------|-------------|
| **Flip strategies** | `src/flip-strategies.js` | 3D tile flip animation — four flip directions, continuous loops via the Web Animations API, staggered startup, photo refresh cycle |
| **Selection strategies** | `src/selection-strategies.js` | Photo picking and de-duplication — neighbourhood exclusion, shape matching, global usage scoring, layout-history scoring, graceful degradation |
| **Layout strategies** | `src/layout-strategies.js` | Grid layout and tile placement — adaptive grid maths, weighted random shape pool, greedy fill, chunked DOM construction, responsive re-layout |

## Usage

```js
import { createGrid, placeTiles } from './src/layout-strategies.js';
import { pickPhoto } from './src/selection-strategies.js';
import { startFlipCycle } from './src/flip-strategies.js';

// 1. Compute the grid
const grid = createGrid(window.innerWidth, window.innerHeight);

// 2. Place the tiles
const tiles = placeTiles(grid, photoList, photosMeta);

// 3. Build the DOM and start flipping
startFlipCycle(container, tiles, photosMeta);
```

Open `demo/index.html` for a complete, runnable example.

## Strategy details

### Flip strategies (`flip-strategies.js`)

- **Four flip directions** — `autoFlipYRight`, `autoFlipYLeft`, `autoFlipXDown`, `autoFlipXUp`,
  chosen at random per tile
- **Web Animations API** — smooth compositor-driven animation via `element.animate()`;
  no CSS `@keyframes` required
- **Staggered startup** — three-phase distribution (Phase 1: ~20% start immediately,
  Phase 2: ~40% within 1–3 s, Phase 3: ~40% after 3–12 s), shuffled with Fisher–Yates
- **Continuous looping** — each round chains into the next through `anim.finished` plus
  `requestAnimationFrame`
- **Photo refresh** — the next photo is preloaded and swapped in once the tile lands back on
  its front face, avoiding blank frames

### Selection strategies (`selection-strategies.js`)

- **Neighbourhood exclusion** — collects the front and back photos of the surrounding tiles
  (diagonals included) into a block list
- **Shape matching** — 2×1 horizontal tiles accept only landscape photos with an aspect ratio
  of at least 4:3; 1×1 and 2×2 accept any orientation
- **Global usage scoring** — prefers photos used least often across the whole page
- **Layout-history scoring** — among equally-used photos, prefers the one that has gone
  longest without appearing
- **Random pick** — chooses randomly from the least-used third, balancing variety and randomness
- **Graceful degradation** — falls back to ignoring orientation matching, then to a purely
  random pick, when no candidate qualifies

### Layout strategies (`layout-strategies.js`)

- **Adaptive grid** — derives `tileSize`, column count and row count from the viewport
  dimensions (plus 3 extra rows so the bottom edge has no gap)
- **Weighted random shape pool** — 1×1 (weight 5), 2×1 (weight 3), 2×2 (weight 1); no vertical
  tiles
- **Greedy fill** — fills left to right, top to bottom, leaving no holes
- **Chunked DOM** — builds tiles in batches of 30 via `requestIdleCallback`, prioritising the
  first screen
- **Responsive re-layout** — rebuilds the layout on a debounced resize, keeping the existing
  photo-orientation cache

## Running the demo

Open `demo/index.html` directly in a browser, or serve it over any static server:

```bash
npx serve .
```

## License

MIT © Retter Wang

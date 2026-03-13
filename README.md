# NeuroRacer 🚗🧠

A self-driving car simulation built with vanilla JavaScript and a hand-rolled neural network — no libraries, no frameworks, no build tools. Open `index.html` and it runs.

---

## Demo

> Cars learn to navigate traffic through a genetic algorithm. Each generation breeds from the best performers, mutates, and tries again.

---

## Features

### AI & Neural Network
- **Fully custom neural network** — feedforward, no external ML libs
- **Genetic algorithm** — elite selection, mutation, tournament breeding
  - 3 % elite (exact copies) · 30 % mutated elite · 57 % tournament · 10 % random
- **200-car population** per generation with 2× simulation speed (2 physics steps per frame)
- **Per-mode brain persistence** — infinite road and custom track each save their own best brain to `localStorage`
- **Sensor system** — 15 raycasts, 135° spread, 200-unit range; stable closest-hit with deadband smoothing

### Roads
| Mode | Description |
|---|---|
| **Infinite Straight** | Endless 3-lane road; traffic spawns dynamically ahead and is pruned behind |
| **Custom Track** | Draw any path with the doodle editor; the AI adapts its brain to it |

### Traffic
- **Green cars (DUMMY_SLOW)** — constant speed, path-following
- **Blue cars (LANE_CHANGER)** — change lane once during their lifetime, with safe-gap check before committing
- Custom-track traffic is recycled back to the start when it reaches the finish

### Scoring
- **+100 pts** per overtake (each traffic car tracked by stable UID — no index-shift bugs)
- **+0.001 pts** per unit of distance (tiebreaker only)

### Player Mode
- Human-playable on the infinite road or any custom track
- Arrow keys / WASD steering
- Crash-and-continue with stun timer (no permanent death)
- Finish time + crash-count leaderboard (top 10 saved to `localStorage`)

### UI
- 3-column layout: HUD · Road Canvas · Neural Network Visualiser
- Collapsible sidebars, minimap, progress bar, toast notifications
- Pause (Space / button), generation controls, save/discard/reset per mode

---

## How to Run

No install, no build step.

```bash
git clone https://github.com/<your-username>/NeuroRacer.git
cd NeuroRacer
# Open index.html in any modern browser
```

Or just double-click `index.html`.

---

## File Structure

```
index.html              Entry point & layout
README.md
.gitignore

css/
└── style.css           All styling (3-column flex layout, dark theme)

src/
├── car.js              Car class — physics, sensors, scoring, AI/traffic/player control
├── sensor.js           Raycast sensor with closest-hit & deadband smoothing
├── network.js          Neural network — feedforward, mutation, clone
├── controls.js         Input handling (keyboard / AI / dummy)
├── road.js             Straight road geometry
├── trackEditor.js      Custom track doodle editor & CustomRoad class
├── visualizer.js       Neural network canvas visualiser
├── utils.js            lerp, getIntersection, polysIntersect, path helpers
├── main2.js            Simulation loop (clean refactor — active)
└── main.js             Original simulation loop (kept for reference)

docs/
└── FEATURES_REFERENCE.md   Developer notes — all features, status, known issues
```

---

## Controls

| Key / Button | Action |
|---|---|
| `Space` | Pause / Resume |
| `↑ W` | Accelerate (player mode) |
| `↓ S` | Reverse |
| `← A` / `→ D` | Steer |
| **Next Gen** | Skip to next generation immediately |
| **Restart Gen 1** | Reset population, keep saved brain |
| **Save** | Manually save current-gen best brain |
| **Discard** | Wipe saved brain for current mode |
| **Edit Track** | Open the doodle track editor |
| **Drive Manually** | Switch to player mode (infinite road) |
| **Go to Infinite Mode** | Return to infinite road from custom track |

---

## Architecture Notes

- **No external dependencies** — pure ES6 classes, Canvas 2D API
- **Separate brains per road type** — `infiniteBrain` and `customBrain` are stored independently in `localStorage` so one doesn't pollute the other
- **Stable overtake tracking** — each car has a unique `uid` assigned at construction; `#passedCarIds` stores UIDs not array indices, so `splice()`-based pruning never corrupts the count
- **Sensor ordering** — `sensor.update()` is called after `#move()` and `#createPolygon()` inside `car.update()`, so ray origins are always at the final frame position

---

## License

MIT — do whatever you want with it.

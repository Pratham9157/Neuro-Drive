# NeuroRacer — Features Reference Document
> Last Updated: March 6, 2026
> 
> **PURPOSE:** This file documents all implemented features, their status, and notes to prevent accidental breakage during code edits.

---

## 📋 TABLE OF CONTENTS
1. [Core Systems](#core-systems)
2. [Car Types & Physics](#car-types--physics)
3. [Neural Network & AI](#neural-network--ai)
4. [Roads & Track System](#roads--track-system)
5. [Traffic System](#traffic-system)
6. [Game Modes](#game-modes)
7. [UI & HUD](#ui--hud)
8. [Save/Load & Persistence](#saveload--persistence)
9. [Known Issues & Warnings](#known-issues--warnings)

---

## ✅ FEATURE STATUS LEGEND
- ✅ **WORKING** — Fully implemented and stable. DO NOT MODIFY without careful testing.
- ⚠️ **PARTIAL** — Works but has known limitations or edge cases.
- 🔧 **NEEDS WORK** — Functional but could be improved.
- ❌ **BROKEN** — Not working as intended.

---

## CORE SYSTEMS

### Canvas Setup — ✅ WORKING
**Files:** `main.js` (lines 1-15), `index.html`
- Two canvases: `carCanvas` (road view) and `networkCanvas` (neural network visualization)
- `carCanvas` width dynamically resizes to fill the center pane each frame
- `networkCanvas` fixed at 300px width
- **DO NOT CHANGE:** Canvas sizing logic is tightly coupled with the 3-column layout

### Animation Loop — ✅ WORKING
**File:** `main.js` → `animate()` function
- Single `requestAnimationFrame` loop handles both AI and Player modes
- `SIM_STEPS = 2` — runs 2 physics steps per frame for faster AI training
- Pause functionality integrated (`paused` flag, Space bar toggle)
- **DO NOT CHANGE:** The multi-step simulation is critical for AI training speed

### Camera System — ✅ WORKING
**File:** `main.js` (lines 86-90, 310-320)
- Smooth camera lerping: `camX`, `camY` track focus car with 0.08-0.12 interpolation
- Focus car hysteresis: only switches camera target when new leader is 60+ units ahead
- Prevents jittery camera swaps between near-tied AI cars
- **DO NOT CHANGE:** Hysteresis value (60) is carefully tuned

---

## CAR TYPES & PHYSICS

### Car Class — ✅ WORKING
**File:** `car.js`
- Constructor accepts: `x, y, width, height, controlType, maxSpeed`
- Control types: `"AI"`, `"PLAYER"`, `"DUMMY_SLOW"`, `"DUMMY_FAST"`, `"LANE_CHANGER"`

### Car Physics — ✅ WORKING
**File:** `car.js` → `#move()` method
- Acceleration: 0.2 units/frame
- Friction: 0.05 units/frame
- Max reverse speed: 50% of max forward speed
- Turning rate: 0.03 radians when moving
- **DO NOT CHANGE:** These values are balanced for smooth gameplay

### Collision System — ✅ WORKING
**File:** `car.js` → `#assessDamage()`, `utils.js` → `polysIntersect()`
- Polygon-based collision detection
- AI/Player cars collide with walls AND traffic
- Traffic cars only collide with walls (prevents pile-ups)
- **DO NOT CHANGE:** The `wallsOnly` parameter is essential for traffic flow

### Sensor System — ✅ WORKING
**File:** `sensor.js`
- 15 rays, 200-unit range, 135° spread
- Checks intersections with road borders and traffic polygons
- **CRITICAL:** Has null-check for `traffic[i].polygon` (newly spawned cars may not have polygon yet)
- **DO NOT CHANGE:** Removing the null check causes crash when traffic spawns dynamically

### Score System (AI Cars) — ✅ WORKING
**File:** `car.js` → `get score()`, `#highScore`, `#stagnantSteps`
- Score = MAXIMUM progress ever reached (not current position)
- Prevents oscillation exploits — reversing never helps score
- Anti-stagnation: cars die after 80 frames without 15+ units of progress
- Reverse time limit: 60 total frames of reversing = death
- **DO NOT CHANGE:** These anti-cheat measures are critical for proper AI evolution

### Player Stun System — ✅ WORKING
**File:** `car.js` → `stunTimer`, `crashes`
- On collision: 55-frame stun (≈0.5-0.9 seconds)
- Bounces back slightly to prevent overlap
- Visual flash effect during stun
- Crash counter increments
- **DO NOT CHANGE:** Stun timing affects gameplay difficulty balance

---

## NEURAL NETWORK & AI

### Network Architecture — ✅ WORKING
**File:** `network.js`
- Structure: [16 inputs, 10 hidden, 4 outputs]
- 16 inputs = 15 sensor rays + 1 speed input
- 4 outputs = forward, left, right, reverse
- Binary activation (step function at bias threshold)
- **DO NOT CHANGE:** Architecture must match saved brains (16 inputs)

### Mutation System — ✅ WORKING
**File:** `network.js` → `NeuralNetwork.mutate()`
- Uses linear interpolation toward random values
- `MUTATION_AMOUNT = 0.1` (10% drift per generation)
- Clone + mutate pattern for population diversity
- **DO NOT CHANGE:** Mutation rate affects learning speed/stability tradeoff

### Population & Evolution — ✅ WORKING
**File:** `main.js` → `generateCars()`, `nextGeneration()`
- Population size: N = 200 cars
- Best brain from each generation seeds next population
- Car 0 gets exact clone, cars 1-199 get mutated versions
- **DO NOT CHANGE:** Population size balances diversity vs performance

### Generation Management — ✅ WORKING
**File:** `main.js` → `nextGeneration()`
- Auto-advances when: all cars damaged, finish line reached, timeout (3000 frames custom / infinite straight), or no progress for 600 frames
- Resets traffic, frame counters, camera position
- Only saves brain when it BEATS the all-time best score
- **Important:** Brain protection prevents regression

---

## ROADS & TRACK SYSTEM

### Infinite Straight Road — ✅ WORKING
**File:** `road.js` → `Road` class
- 3 lanes, fixed width (STRAIGHT_ROAD_WIDTH = 300)
- Infinite vertical walls (±1,000,000 units)
- Red/white rumble strips on edges
- Dashed lane dividers
- Distance markers every 500 units
- **DO NOT CHANGE:** Width constant ensures consistency after track editor resets

### Custom Road (Track Editor) — ✅ WORKING
**File:** `road.js` → `CustomRoad` class, `trackEditor.js`
- Freehand drawing on 420×420 canvas
- Maps to 2000×2000 game world (-1000 to +1000)
- Path smoothing (6 iterations) and downsampling
- Start = first drawn point, Finish = last drawn point
- Arc-length scoring for progress measurement
- Lane dividers for multi-lane tracks
- **CRITICAL:** `pathSelfIntersects()` rejects centerline crossings
- **CRITICAL:** `trackBordersOverlap()` rejects tight curves where road edges overlap
- **CRITICAL:** Camera MUST be reset when applying custom track (camX, camY, focusCar, bestCar)
- **CRITICAL:** Spawn position pushed 40 units FORWARD from start to avoid gap wall collisions
- **DO NOT CHANGE:** Coordinate mapping is precise; changes break spawn positions

### Track Editor Modal — ✅ WORKING
**File:** `trackEditor.js`
- Mouse/touch drawing support
- Preview rendering while drawing
- Buttons: Clear, Apply AI, Apply Player, Straight Road, Cancel
- ESC key closes modal
- **DO NOT CHANGE:** Touch event handling uses `{ passive: false }`

---

## TRAFFIC SYSTEM

### Traffic Configuration — ✅ WORKING
**File:** `main.js` → `computeTrafficConfig()`, `makeTraffic()`

#### Straight Road Traffic:
- Pre-placed 5600 units ahead of start
- Section spacing: 280 units
- Random "free lane" walkthrough prevents impossible layouts
- 75% green (DUMMY_SLOW), 25% blue (LANE_CHANGER)

#### Custom Road Traffic:
- Placed from 20% to 95% of path length
- 16 placement slots along the path
- Outer lanes only (center lane = AI spawn)
- All green (DUMMY_SLOW) — lane changers cause pile-ups on curves

### Infinite Traffic Spawning — ✅ WORKING
**File:** `main.js` → `spawnInfiniteTraffic()`, `pruneTrailingTraffic()`
- Spawns new traffic 3000 units ahead of leader
- Prunes traffic 2000 units behind camera
- Prevents unbounded array growth on long runs
- **DO NOT CHANGE:** Buffer distances affect rendering and performance

### Lane-Change AI — ⚠️ PARTIAL
**File:** `car.js` → `#handleLaneChange()`
- 35% of blue cars will attempt ONE lane change
- Random timer (120-720 frames) before attempting
- Checks for 130-unit gap before changing
- Slows to 60% speed during lane change
- **Note:** May occasionally cause minor collisions; acceptable tradeoff

### Traffic Look-Ahead Braking — ✅ WORKING
**File:** `car.js` → `#trafficLookAhead()`
- Scans 120 units ahead
- Slows down if another car is in same lane
- Prevents traffic pile-ups
- **DO NOT CHANGE:** Essential for traffic flow

### Custom Road Path Following — ✅ WORKING
**File:** `car.js` → `#followCustomPath()`
- Pure-pursuit steering algorithm
- 90-unit lookahead distance
- Lane offset applied perpendicular to path
- Advances path index using nearest-point search
- `resetPathIndex()` method for respawning traffic
- **DO NOT CHANGE:** Lookahead distance is tuned for smooth cornering

### Custom Road Traffic Recycling — ✅ WORKING
**File:** `main.js` → `respawnTrafficAtStart()`
- Traffic reaching 94% of track is recycled, NOT deleted
- Respawns at random positions between 15-25% of track
- Resets position, angle, speed, laneOffset, and pathIdx
- Keeps traffic density consistent throughout gameplay
- **DO NOT CHANGE:** Deletion instead of recycling leaves empty roads

---

## GAME MODES

### AI Training Mode — ✅ WORKING
**File:** `main.js` (main animation loop, AI section)
- 200 AI cars evolve simultaneously
- Ghost rendering for non-best cars (18% opacity)
- Best car shown with sensors
- Network visualization in right panel
- **DO NOT CHANGE:** Ghost opacity is carefully chosen for visibility

### Player Mode (Custom Track) — ✅ WORKING
**File:** `main.js` → track editor `onApply()` with mode="player"
- Spawns single orange player car
- Arrow keys / WASD controls
- Timer starts on first input
- Crash counter and stun system
- Finish overlay with time display
- Leaderboard stored in localStorage
- **DO NOT CHANGE:** Timer logic depends on `playerStartTime` initialization

### Player Mode (Infinite Drive) — ✅ WORKING
**File:** `main.js` → `startInfinitePlayerMode()`
- Play on straight infinite road
- Distance counter instead of finish time
- Traffic spawns dynamically ahead
- No finish line — drive forever
- **CRITICAL:** `bestCar` must be set to `playerCar` for traffic spawning to work
- **CRITICAL:** `trafficFrontierY` must be set AFTER pre-spawn loop completes
- **DO NOT CHANGE:** Shares traffic spawning logic with AI mode

### Pause System — ✅ WORKING
**File:** `main.js` → `togglePause()`, `drawPauseOverlay()`
- Space bar or button toggle
- Pauses physics, drawing continues
- Semi-transparent overlay with "PAUSED" text
- Auto-pauses on finish (player mode)

---

## UI & HUD

### Left Sidebar (AI HUD) — ✅ WORKING
**File:** `index.html` → `#aiHUD`
- Live stats: Generation, Cars Alive, Best Score, Record
- Track progress bar
- Top-5 leaderboard for current generation
- Action buttons: Save, Load, Discard, Next Gen, etc.

### Left Sidebar (Player HUD) — ✅ WORKING
**File:** `index.html` → `#playerHUD`
- Crashes counter
- Timer display
- Leaderboard (custom tracks) or Distance (infinite road)

### Right Sidebar (Neural Network) — ✅ WORKING
**File:** `index.html`, `visualizer.js`
- Collapsible sidebar
- Real-time network visualization
- Input nodes, hidden layer, output arrows
- Color-coded weights (green = positive, red = negative)

### Minimap — ✅ WORKING
**File:** `main.js` → `drawMinimap()`
- 120×120 pixel overlay in top-right
- Custom road: shows full track outline with car/traffic dots
- Straight road: shows progress bar with dots
- **DO NOT CHANGE:** Scale calculations are precise

### Progress Indicator — ✅ WORKING
**File:** `main.js` → `drawProgressIndicator()`
- Vertical bar on right edge of car canvas
- Gradient fill (green → gold)
- Percentage text below
- Uses all-time best or track length as reference

### Toast Notifications — ✅ WORKING
**File:** `main.js` → `showToast()`
- Creates/reuses `#toast` element
- 2.8 second display duration
- CSS transition for smooth fade
- **DO NOT CHANGE:** Timer is cleared before each new toast

### Finish Overlay — ✅ WORKING
**File:** `main.js` → `showFinishOverlay()`, `hideFinishOverlay()`
- Modal with time display
- "Race Again" and "Try Different Track" buttons
- Auto-pauses game on show

---

## SAVE/LOAD & PERSISTENCE

### Brain Storage — ✅ WORKING
**File:** `main.js`
- `localStorage.bestBrain` — JSON serialized neural network
- `localStorage.savedBrainScore` — score that brain achieved (protection threshold)
- Brain only overwritten when new score EXCEEDS saved score
- Architecture validation on load (must have 16 inputs)
- **DO NOT CHANGE:** Score protection prevents regression

### Player Scores — ✅ WORKING
**File:** `main.js` → `savePlayerScore()`, `loadPlayerScores()`
- `localStorage.playerScores` — top 10 times
- Sorted by time (DNF at end)
- Includes crash count and date

### Discard Function — ✅ WORKING
**File:** `main.js` → `discard()`
- Confirmation dialog before clearing
- Removes: bestBrain, savedBrainScore, all mode scores
- Resets to generation 1 with fresh random brains

---

## KNOWN ISSUES & WARNINGS

### ⚠️ DO NOT MODIFY WITHOUT TESTING:

1. **Sensor ray count (15)** — Changing this breaks saved brain compatibility
2. **Neural network inputs (16)** — Must match saved architecture
3. **STRAIGHT_ROAD_WIDTH (300)** — Ensures consistent road after editor reset
4. **SIM_STEPS (2)** — Affects AI training speed and timeout calculations
5. **Anti-stagnation thresholds** — Prevent oscillation exploits
6. **Traffic wallsOnly collision** — Prevents infinite pile-ups
7. **Camera hysteresis (60)** — Prevents jitter between close AI cars
8. **Mode switching resets** — `switchToAIMode()` MUST reset: `bestCar`, `focusCar`, `camX`, `camY`
9. **Player mode init** — `startInfinitePlayerMode()` MUST set `bestCar = playerCar` and `trafficFrontierY` AFTER pre-spawn loop
10. **Traffic spawn order** — In player mode, `spawnInfiniteTraffic()` MUST run BEFORE `traffic.update()` loop so newly spawned cars get polygons before sensor checks them
11. **Custom track camera** — `trackEditor.onApply()` MUST reset `camX`, `camY`, `focusCar`, `bestCar` to spawn position, otherwise black screen
12. **Custom track spawn offset** — `getStartPosition()` pushes cars 40 units FORWARD to avoid gap-closing wall collisions
13. **Custom track start angle** — `startAngle` calculated using 5+ points baseline (not just 2), so direction matches where cars actually spawn
14. **Custom track traffic recycling** — Traffic at 94% finish is respawned at 15-25% start via `respawnTrafficAtStart()`, NOT deleted

### 🔧 AREAS FOR POTENTIAL IMPROVEMENT:

1. **Lane-changer timing** — Could use smarter gap detection
2. **Custom track traffic density** — Could be configurable
3. **AI generations with no progress** — Could use adaptive timeout
4. **Network architecture** — Could experiment with deeper networks

### ❌ KNOWN LIMITATIONS:

1. **Custom track width** — Fixed at 300 units, not user-adjustable
2. **Lane count** — Default 3 lanes, no runtime configuration
3. **Traffic speed** — All traffic moves at 1.2 speed (uniform)
4. **Saved brain** — Only one brain can be saved at a time

---

## FILE DEPENDENCIES

```
main.js ─────┬── car.js (Car class)
             ├── controls.js (Controls class)
             ├── sensor.js (Sensor class)
             ├── network.js (NeuralNetwork, Level classes)
             ├── road.js (Road, CustomRoad classes)
             ├── trackEditor.js (TrackEditor class)
             ├── visualizer.js (Visualizer class)
             └── utils.js (lerp, getIntersection, polysIntersect,
                          downsamplePath, smoothPath, computeRoadBorders,
                          borderPointsToSegments, getRGBA)
```

---

## QUICK REFERENCE: KEY CONSTANTS

| Constant | Value | Location | Purpose |
|----------|-------|----------|---------|
| N | 200 | main.js | AI population size |
| MUTATION_AMOUNT | 0.1 | main.js | Weight drift per generation |
| SIM_STEPS | 2 | main.js | Physics steps per frame |
| STRAIGHT_ROAD_WIDTH | 300 | main.js | Fixed road width |
| rayCount | 15 | sensor.js | Number of sensor rays |
| rayLength | 200 | sensor.js | Sensor detection range |
| raySpread | 3π/4 | sensor.js | Sensor field of view |
| FOCUS_HYSTERESIS | 60 | main.js | Camera switch threshold |
| STAGNANT_THRESHOLD | 80 | car.js | Frames before stagnation death |
| REVERSE_LIMIT | 60 | car.js | Total reverse frames allowed |
| stunTimer | 55 | car.js | Player stun duration |
| TRAFFIC_DEPTH | 5600 | main.js | Initial traffic range |
| SECTION_H | 280 | main.js | Traffic row spacing |

---

**END OF DOCUMENT**

> When editing code, always check this reference first to understand what might break.
> After making changes, verify affected features still work correctly.

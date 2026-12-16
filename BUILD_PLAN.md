# NeuroRacer — Build Plan from Scratch

## Project Overview

**NeuroRacer** is a self-driving car simulator that uses:
- A custom **feedforward neural network** (no ML libraries)
- A **genetic algorithm** for evolution-based training
- **Raycast sensor system** (15 rays, 135° spread, 200-unit range)
- **Traffic simulation** with overtaking & lane-changing
- **Custom track editor** for drawing roads
- **Player mode** for manual driving
- **localStorage persistence** for learned brains per road type

**Tech Stack**: Vanilla JavaScript, HTML5 Canvas, No external dependencies, ~2000 LOC

---

## File Dependency Map

```
index.html (Entry point)
    ├── css/style.css (All UI styling)
    └── src/ (JavaScript modules, loaded in order)
        ├── utils.js (Math & geometry utilities - LOAD FIRST)
        │   └── Exports: lerp(), getIntersection(), polysIntersect()
        │               downsamplePath(), smoothPath(), resamplePath()
        │               getPathWidth(), getPathNormal(), etc.
        │
        ├── network.js (Neural network & genetic algorithm)
        │   ├── Depends on: utils.js (lerp)
        │   ├── Level class (single network layer)
        │   │   └── Static methods: randomize(), feedForward()
        │   └── NeuralNetwork class
        │       └── Static methods: feedForward(), mutate(), clone()
        │
        ├── sensor.js (Raycast sensor)
        │   ├── Depends on: utils.js (getIntersection())
        │   └── Sensor class
        │       ├── Properties: rayCount=15, rayLength=200, raySpread=135°
        │       ├── Methods: update(), #castRays(), #getReading()
        │       └── Outputs: readings[] (normalized distances to obstacles)
        │
        ├── controls.js (Input handling)
        │   └── Controls class
        │       ├── Supports: "PLAYER" (keyboard), "DUMMY" (AI-controlled), "NONE" (AI)
        │       └── Properties: forward, left, right, reverse (boolean flags)
        │
        ├── road.js (Infinite straight road)
        │   ├── Depends on: utils.js (lerp())
        │   └── Road class
        │       ├── Properties: lanes, borders (infinite walls)
        │       ├── Methods: getLaneCenter(), draw()
        │       └── Used for: infinite road mode
        │
        ├── trackEditor.js (Custom track drawing & CustomRoad class)
        │   ├── Depends on: utils.js (downsamplePath, smoothPath, resamplePath, 
        │   │                         getPathWidth, getPathNormal)
        │   ├── TrackEditor class (modal doodle canvas)
        │   │   ├── Properties: rawPoints[], canvas, modal
        │   │   ├── Methods: show(), hide(), _buildDOM(), _onDraw()
        │   │   └── Callbacks: onApply(customRoad, laneCount, mode)
        │   │
        │   └── CustomRoad class (curved track geometry)
        │       ├── Properties: centerline, borders[], laneCount
        │       ├── Methods: draw(), getLaneCenter()
        │       └── Handles: path-following traffic, border collision
        │
        ├── car.js (Car physics, AI, traffic, player)
        │   ├── Depends on: 
        │   │   - network.js (NeuralNetwork - AI brains)
        │   │   - sensor.js (Sensor - AI/player sensing)
        │   │   - controls.js (Controls - keyboard/dummy input)
        │   │   - utils.js (polysIntersect - collision detection)
        │   │
        │   └── Car class
        │       ├── Constructor: Car(x, y, width, height, controlType, maxSpeed)
        │       │   └── controlType: "AI" | "PLAYER" | "DUMMY_SLOW" | "DUMMY_FAST" | "LANE_CHANGER"
        │       │
        │       ├── Physics: x, y, angle, speed, acceleration, friction, maxSpeed
        │       │
        │       ├── AI-only properties:
        │       │   - sensor (Sensor instance)
        │       │   - brain (NeuralNetwork instance)
        │       │   - #passedCars (overtake counter)
        │       │   - #passedCarIds (Set for UID tracking)
        │       │   - #stagnantSteps (anti-reward-hacking)
        │       │
        │       ├── Traffic-only properties (LANE_CHANGER):
        │       │   - #laneChangeTimer, #willChangeLane, #targetLaneX
        │       │   - #hasChangedLane (true after one lane change)
        │       │
        │       ├── Methods:
        │       │   - update() - physics step, sensor update, NN inference
        │       │   - draw() - render car polygon
        │       │   - #move() - position & velocity update
        │       │   - score getter - returns overtakes * 100 + distance * 0.001
        │       │   - polygon getter - returns rotated car bounds (for collision)
        │       │   - polygon intersection & collision detection
        │       │
        │       └── Scoring: overtakes are king (100 pts each), distance is tiebreaker
        │
        ├── visualizer.js (Neural network visualization)
        │   ├── Depends on: utils.js (lerp(), getRGBA())
        │   └── Visualizer class
        │       ├── Static methods: drawNetwork(), drawLevel(), #nodeX()
        │       ├── Color coding:
        │       │   - White = positive weights (excitation)
        │       │   - Black = negative weights (inhibition)
        │       │   - Gray = near-zero weights (weak)
        │       └── Renders: input nodes → hidden layer → output nodes
        │
        └── main.js / main2.js (Simulation loop - core engine)
            ├── Depends on: 
            │   - car.js (Car class)
            │   - road.js (Road class)
            │   - trackEditor.js (TrackEditor, CustomRoad)
            │   - controls.js (Controls)
            │   - visualizer.js (Visualizer)
            │   - network.js (NeuralNetwork - for mutation & cloning)
            │   - utils.js (all utilities)
            │
            ├── Game State:
            │   - paused, generation, gameMode ("ai" | "player")
            │   - cars[], traffic[], road object
            │   - generationBestBrain, sessionBestScore
            │   - infiniteBrain/customBrain (localStorage persistence)
            │
            ├── Core Functions:
            │   - animate() - main loop (requestAnimationFrame)
            │   - update() - physics step for all cars & traffic
            │   - draw() - render all visuals (road, cars, traffic, NN)
            │   - breed() - genetic algorithm (elite + mutation + tournament)
            │   - loadBrains() / saveCurrentBrain() - localStorage I/O
            │   - spawnTraffic() / pruneTraffic() - traffic lifecycle
            │   - handleKeyPress() / buttons - pause, reset, mode switch
            │
            └── Key Constants:
                - N = 200 (AI population per generation)
                - SIM_STEPS = 2 (physics steps per frame for speed)
                - MUTATION_AMOUNT = 0.1
                - STRAIGHT_ROAD_WIDTH = 300
                - CAM_SWITCH_FRAMES = 60 (follow best car after 60f)

```

---

## Building Strategy (Step-by-Step)

### **Phase 1: Foundation (Utils & Math)**
**Goal**: Build the math engine everything else depends on.

1. **utils.js**
   - `lerp(A, B, t)` - linear interpolation
   - `getIntersection(A, B, C, D)` - line segment intersection (for raycasting & collision)
   - `polysIntersect(poly1, poly2)` - polygon collision detection
   - Path utilities:
     - `downsamplePath(points, minDist)` - reduce point density
     - `smoothPath(points, iterations)` - smooth with averaging
     - `resamplePath(pts, spacing)` - uniform point spacing
     - `getPathWidth(points)` - width at each point
     - `getPathNormal(p1, p2)` - perpendicular direction

**Why first**: All collision detection, sensor rays, and geometry depend on these primitives.

---

### **Phase 2: Neural Network & Genetics**
**Goal**: Build the AI "brain" and evolution system.

2. **network.js**
   - `Level` class (single fully-connected layer)
     - Constructor: `new Level(inputCount, outputCount)`
     - Properties: `inputs[]`, `outputs[]`, `weights[][]`, `biases[]`
     - Static method: `Level.feedForward(inputs, level)` → outputs
     - Static method: `Level.#randomize(level)` - random weights/biases ∈ [-1, 1]
   
   - `NeuralNetwork` class (multi-layer network)
     - Constructor: `new NeuralNetwork([16, 10, 4])` (e.g., 16 sensor inputs → 10 hidden → 4 outputs)
     - Property: `level[]` - array of Level instances
     - Static: `NeuralNetwork.feedForward(inputs, network)` - forward pass through all layers
     - Static: `NeuralNetwork.mutate(network, amount)` - blend weights/biases toward random values
     - Static: `NeuralNetwork.clone(network)` - deep copy via JSON stringify/parse

**Key insight**: Networks are serializable (JSON → `localStorage`) and mutation is "blending toward random."

---

### **Phase 3: Input & Controls**
**Goal**: Handle keyboard input and AI/dummy car steering.

3. **controls.js**
   - `Controls` class
     - Constructor: `new Controls(type)` where type ∈ {"PLAYER", "DUMMY", "NONE"}
     - Properties: `forward`, `left`, `right`, `reverse` (all boolean)
     - If `type === "PLAYER"`: attach keyboard listeners (WASD / arrow keys)
     - If `type === "DUMMY"`: set `forward = true` (always moving)
     - If `type === "NONE"`: AI car (controls set by network output)

**Note**: AI cars receive controls from their neural network output, not from Controls object.

---

### **Phase 4: Sensor System**
**Goal**: Give AI cars "eyes" to see obstacles via raycasting.

4. **sensor.js**
   - `Sensor` class
     - Constructor: `new Sensor(car)` (stores reference to driver)
     - Properties:
       - `rayCount = 15` (15 rays)
       - `rayLength = 200` (max distance before hitting wall)
       - `raySpread = Math.PI * 3 / 4` (135° total spread)
     - Methods:
       - `update(roadBorders, traffic)` - fire all rays each frame
       - `#castRays()` - compute ray endpoints based on car angle
       - `#getReading(ray, roadBorders, traffic)` - find closest hit for one ray
         - Returns normalized distance (0 = touching, 1 = nothing nearby)
         - Checks intersection with road borders & all traffic cars
     - Output: `readings[]` (16 values: 15 rays + 1 bias/speed indicator)

**Algorithm**: For each ray, find all line-segment intersections with:
- Road left/right borders
- Each traffic car's polygon (4-sided rect)
Then pick the closest intersection, normalize by `rayLength`, apply deadband smoothing.

---

### **Phase 5: Road Geometry**
**Goal**: Define track boundaries and lane centers.

5. **road.js** (Infinite Straight Road)
   - `Road` class
     - Constructor: `new Road(x, width, laneCount=3)`
     - Properties:
       - `left`, `right` - road bounds (x-coordinates)
       - `laneCount` - number of lanes
       - `borders[]` - two long line segments (left & right walls, ~1M units tall)
     - Methods:
       - `getLaneCenter(laneIndex)` - x-coordinate of lane center
       - `draw(ctx, cameraY)` - render road surface, rumble strips, lane dividers
         - Road surface: dark gray rectangle
         - Red/white rumble strips: tiled vertically
         - White dashed lane dividers

**Why separate from Car**: Road is a shared environment; many cars reference it.

---

### **Phase 6: Track Editor**
**Goal**: Allow user to draw custom tracks.

6. **trackEditor.js**
   - `TrackEditor` class (modal UI for drawing)
     - Creates a doodle canvas (~420×420 px)
     - User draws freely; first click = start, last point = finish
     - Callbacks: `onApply(customRoad, laneCount, mode)` and `onReset()`
     - Buttons: Clear, Resample, Generate AI/Player, Discard
   
   - `CustomRoad` class (curved track geometry)
     - Constructor: `new CustomRoad(centerline, lanes)`
       - `centerline[]` - array of {x, y} points (user's drawn path)
       - `lanes` - how many parallel lanes to create
     - Properties:
       - `borders[]` - left & right lane boundaries (parallel to centerline at offset)
       - Computed via `getPathNormal()` and `getPathWidth()`
     - Methods:
       - `draw(ctx, cameraY)` - render track with rumble & dividers
       - `getLaneCenter(laneIndex)` - perpendicular position in lane

**Key pipeline**:
1. User draws → `TrackEditor.rawPoints[]`
2. `downsamplePath()` - reduce noise
3. `resamplePath()` - uniform spacing (prevents sharp folds)
4. `smoothPath()` - smooth corners
5. `getPathNormal()` + `getPathWidth()` - compute lane boundaries
6. `new CustomRoad()` created & saved to `localStorage`

---

### **Phase 7: Car (Physics & AI)**
**Goal**: The centerpiece—car movement, sensing, control, and scoring.

7. **car.js**
   - `Car` class (mega-class handling all car types)
     - Constructor: `new Car(x, y, width, height, controlType, maxSpeed)`
       - `controlType` ∈ {"AI", "PLAYER", "DUMMY_SLOW", "DUMMY_FAST", "LANE_CHANGER"}
     
     - **Physics** (all cars):
       - Position: `x`, `y`
       - Velocity: `speed`, `angle` (heading)
       - Control: `acceleration`, `friction`, `maxSpeed`
       - Collision: `damaged` (boolean), `polygon` (rotated rectangle)
       - Method: `#move()` - update position based on controls & physics
     
     - **AI Cars** (`controlType === "AI"`):
       - `sensor = new Sensor(this)` - raycast vision
       - `brain = new NeuralNetwork([16, 10, 4])` - neural network
         - Inputs: 15 sensor rays + 1 bias (always 1)
         - Hidden: 10 neurons
         - Outputs: 4 neurons (↑ forward, ← left, → right, ↓ reverse)
       - Scoring: `score` getter → `#passedCars * 100 + distance * 0.001`
       - Methods:
         - `update(roadBorders, traffic, road)` - sensor update → NN inference → control
         - Track `#passedCarIds` (Set) to avoid counting same car twice
         - Anti-cheat checks: `#stagnantSteps`, `#totalReverseTime`, `#lowSpeedFrames`
     
     - **Traffic Cars** (`controlType` ∈ {"DUMMY_SLOW", "LANE_CHANGER"}):
       - `maxSpeed` - constant velocity
       - Path-following (custom tracks): use `#pathIdx` to follow centerline
       - Lane-changing (LANE_CHANGER only):
         - `#laneChangeTimer` - countdown to decide
         - `#willChangeLane` - 70% chance of attempting one change
         - `#targetLaneX` - target x-position for smoothly moving sideways
         - Safe gap check before committing lane change
     
     - **Player Car** (`controlType === "PLAYER"`):
       - Uses `controls` from keyboard input
       - Tracks `stunTimer` (stun after crash for 2 sec)
       - Tracks `crashes`, `finishTime` for leaderboard
       - Can crash and continue (unlike AI, which is disabled on crash)
     
     - **Drawing**:
       - `draw(ctx, cameraY)` - render car as filled rotated rectangle
       - Color varies: blue (AI), green (dummy traffic), orange (player), etc.
       - Draw before traffic so traffic appears "in front"
     
     - **Collision**:
       - `polygon` getter - returns 4 corners of rotated car rectangle
       - `#isOnRoad()` - check if polygon intersects road borders (crash detection)
       - `#updateDamaged()` - set `damaged = true` if off-road

   - **Critical Methods**:
     - `update()` - called every frame per car
       - Update `polygon` (recalculate corners based on rotation)
       - If AI: sensor.update() + feedForward() + output smoothing
       - Check collisions with road & traffic
       - Track overtakes (compare Y positions of passed cars)
       - Update anti-cheat counters
     
     - `#move()` - physics step
       - Read `controls` (forward, reverse, left, right)
       - Adjust `speed` based on acceleration/friction
       - Rotate `angle` based on left/right input
       - Update `x, y` based on angle & speed
     
     - Static `Car._uidCounter` - ensures each car gets unique stable ID (immune to array splicing)

---

### **Phase 8: Visualization**
**Goal**: Render the neural network in real-time.

8. **visualizer.js**
   - `Visualizer` class (static drawing helper)
     - Static methods:
       - `drawNetwork(ctx, network)` - draw entire network
         - Loop through layers, space them vertically
         - Draw all connections first (weighted lines)
         - Draw all nodes on top
       
       - `drawLevel(ctx, level, left, top, width, height, outputLabels)` - draw one layer
         - Input nodes on bottom, output nodes on top
         - Connections: line = weight color (white = +, black = -)
         - Node: circle, filled with input value color (white = 1, black = 0)
       
       - Helper: `#nodeX(nodes, i, left, right)` - x-position of i-th node
     
     - Color scheme via `getRGBA(weight)`:
       - `weight > 0` → white (excitatory)
       - `weight < 0` → black (inhibitory)
       - `weight ≈ 0` → dark gray (weak)

**Why separate**: Network visualization is independent rendering logic; can be toggled on/off.

---

### **Phase 9: Main Simulation Loop**
**Goal**: Wire everything together—the game engine.

9. **main.js** (or main2.js—refactored version)
   
   - **Setup**:
     - Get canvas elements: `carCanvas`, `networkCanvas`
     - Initialize `carCtx`, `networkCtx`
     - Define constants: `N=200`, `MUTATION_AMOUNT=0.1`, `SIM_STEPS=2`
   
   - **State Variables**:
     - Game mode: `paused`, `generation`, `gameMode` ("ai" or "player")
     - Evolution: `generationBestBrain`, `generationBestScore`, `sessionBestScore`
     - Persistence: `infiniteBrain`, `customBrain` (from localStorage)
     - Camera: `camX`, `camY`, `focusCar`, `camCandidate`, `camCandidateFrames`
     - Simulation: `cars[]`, `traffic[]`, `road`, `playerCar`
   
   - **Brain Storage**:
     - `loadBrains()` - read localStorage at startup
     - `saveCurrentBrain(brain, score)` - write best brain at end of generation
     - Separate storage per road type (infinite vs custom)
   
   - **Genetic Algorithm** (`breed()` function):
     - Elite (3%): copy best brain exactly
     - Mutated Elite (30%): clone best, mutate with 0.1 strength
     - Tournament (57%): randomly pick ~2 parents, mutate child
     - Random (10%): random new network
     - Result: new population `cars[]` for next generation
   
   - **Main Update Loop** (`animate()`):
     - Check pause state
     - For `SIM_STEPS` iterations:
       - Call `update()` - physics step for all cars & traffic
     - Call `draw()` - render everything
     - Update camera (smooth lerp to best car)
     - Check for stale progress; breed new generation if needed
     - Loop via `requestAnimationFrame(animate)`
   
   - **Update** (`update()` function):
     - For each car in `cars[]`:
       - `car.update(roadBorders, traffic, road)` - physics, AI sensing, collision
       - Remove car if damaged (eliminated from population)
     - For each traffic car:
       - `traffic[i].update(roadBorders, cars)` - physics, overtake detection
     - Spawn new traffic ahead if frontier is clear
     - Prune old traffic behind camera
     - Track best car of generation
   
   - **Draw** (`draw()` function):
     - Clear canvas
     - Draw road relative to camera
     - Draw all traffic cars
     - Draw all AI cars
     - Draw player car (if in player mode)
     - Draw neural network of focused car (top-right)
     - Update HUD (generation, alive count, best score, etc.)
   
   - **Traffic Management**:
     - `spawnTraffic()` - create dummy cars ahead of camera frontier
       - Mix: mostly DUMMY_SLOW, some LANE_CHANGER
       - Lane distribution: spread evenly across lanes
       - Y position: ahead of frontier
     - `pruneTraffic()` - remove cars far behind camera (memory management)
   
   - **UI & Controls**:
     - Space bar: pause/resume
     - Buttons: Play AI, Player Mode, Reset, Track Editor, Save Brain, Reset Brain
     - Radio select: Straight Road vs Custom Track
     - Listeners for game-mode switches, generation resets, etc.
   
   - **Mode Switches**:
     - "AI Mode" → instantiate `N` cars with random brains, enable evolution
     - "Player Mode" → single player car, no population, leaderboard tracking
     - "Track Editor" → open modal, draw, apply → switch to custom road mode
     - "Straight Road" → use `Road` class, load/save `infiniteBrain`
     - "Custom Track" → use `CustomRoad` class, load/save `customBrain`

---

## Key Algorithms & Concepts

### **1. Raycast Sensor**
```javascript
// For each ray:
1. Cast ray from car center at angle offset within raySpread
2. Check intersection with road borders (left & right walls)
3. Check intersection with each traffic car's polygon
4. Find closest intersection by `offset` (0–1 distance along ray)
5. Normalize: distance/rayLength → [0, 1] (0 = obstacle near, 1 = clear)
6. Apply deadband smoothing to prevent jitter
7. Concatenate all 15 rays + 1 bias value → 16-element input vector
```

### **2. Neural Network Forward Pass**
```javascript
// Feedforward:
inputs → Layer 1 (16→10) → Layer 2 (10→4) → outputs
// Each layer:
1. For each output neuron j:
   output[j] = tanh(bias[j] + Σ(input[i] * weight[i][j]))
2. tanh activation squashes output to [–1, 1]
// Result: 4 outputs for [forward, left, right, reverse]
```

### **3. Genetic Algorithm (Tournament Breeding)**
```javascript
new_cars = []
// 3% Elite: copy best exactly
for (let i = 0; i < 0.03 * N; i++) {
  new_cars.push(clone(best_brain))
}
// 30% Mutated Elite: mutate best
for (let i = 0; i < 0.3 * N; i++) {
  const child = clone(best_brain)
  mutate(child, 0.1)
  new_cars.push(child)
}
// 57% Tournament: random parents + mutation
for (let i = 0; i < 0.57 * N; i++) {
  const parent1 = pick_random_car()
  const parent2 = pick_random_car()
  const child = clone(parent1_brain)  // could be from either
  mutate(child, 0.1)
  new_cars.push(child)
}
// 10% Random: new networks
for (let i = 0; i < 0.1 * N; i++) {
  new_cars.push(new NeuralNetwork([16, 10, 4]))
}
```

### **4. Collision Detection**
```javascript
// Car collision with road:
1. Compute car polygon (4 corners, rotated by angle)
2. Check if polygon intersects road borders
   → Use polysIntersect(carPoly, roadBorder)
3. If true: car.damaged = true (eliminated from AI pop)

// Car overtaking another car:
1. Each car maintains #passedCarIds (Set of car UIDs)
2. Each frame, check if car Y < other car Y
3. If first time: car.#passedCars++, add to #passedCarIds
4. Score += overtakes * 100
```

### **5. Scoring & Anti-Cheat**
```javascript
// Score = overtakes × 100 + distance × 0.001
// Distance is arc-length (tiebreaker only)
// Anti-reward-hacking:
- Detect reversing abuse → limit #totalReverseTime to ~300 frames
- Detect camping → count #lowSpeedFrames, eliminate if > threshold
- Detect stagnation → if #highScore doesn't improve in 1000 frames, eliminate
- Detect trailing → track #trailingBudget (300 frames allowed behind/alongside traffic)
  If budget expires without overtaking, eliminate
```

### **6. Smooth Neural Network Outputs**
```javascript
// Prevent control thrashing (zigzag steering):
// Use exponential moving average (EMA):
smoothedOutputs[i] = 0.8 * smoothedOutputs[i] + 0.2 * newOutput[i]
// This smooths abrupt network changes into gradual steering
```

---

## File Creation Order

### **Critical Path** (required features):
1. **utils.js** - must be loaded first (all others depend)
2. **network.js** - neural network & mutation
3. **controls.js** - keyboard input
4. **sensor.js** - raycast on utils + getIntersection
5. **road.js** - straight road geometry
6. **car.js** - depends on all above; the core class
7. **trackEditor.js** - custom track drawing (utilities-heavy)
8. **visualizer.js** - NN visualization (optional but recommended)
9. **main.js** - orchestrates everything; load last

### **HTML Script Tags** (in index.html):
```html
<!-- Must load in this order! -->
<script src="src/utils.js"></script>
<script src="src/network.js"></script>
<script src="src/controls.js"></script>
<script src="src/sensor.js"></script>
<script src="src/road.js"></script>
<script src="src/trackEditor.js"></script>
<script src="src/car.js"></script>
<script src="src/visualizer.js"></script>
<script src="src/main.js"></script>
```

---

## Data Structures Summary

### **NeuralNetwork**
```javascript
{
  level: [
    { inputs: [...], outputs: [...], weights: [[...]], biases: [...] },
    { inputs: [...], outputs: [...], weights: [[...]], biases: [...] }
  ]
}
```
Serializable to JSON for localStorage.

### **Car**
```javascript
{
  x, y, angle, speed, width, height, damaged,
  controlType, controls, sensor, brain,
  score, polygon,
  // AI-specific:
  #passedCars, #passedCarIds, #stagnantSteps,
  // Traffic-specific:
  #laneChangeTimer, #willChangeLane,
  // Player-specific:
  stunTimer, crashes, finishTime
}
```

### **Sensor**
```javascript
{
  rayCount: 15,
  rayLength: 200,
  raySpread: π*3/4,
  rays: [ [start, end], ... ],
  readings: [0–1, 0–1, ..., 0–1] // 15 values
}
```

### **Road / CustomRoad**
```javascript
{
  left, right, width, laneCount,
  borders: [ [p1, p2], [p3, p4] ]
}
// CustomRoad also has:
{
  centerline: [{x, y}, ...],
  borders: [...],
  laneCount
}
```

---

## Constants & Tuning

| Constant | Value | Purpose |
|----------|-------|---------|
| `N` | 200 | AI population per generation |
| `MUTATION_AMOUNT` | 0.1 | Mutation strength (0–1) |
| `SIM_STEPS` | 2 | Physics steps per frame |
| Ray count | 15 | Sensor granularity |
| Ray spread | 135° | Sensor field of view |
| Ray length | 200 | Sensor max range |
| NN architecture | [16, 10, 4] | 16 inputs → 10 hidden → 4 outputs |
| Car max speed | 3 (AI), 5 (traffic) | Velocity limit |
| Acceleration | 0.2 | Pedal sensitivity |
| Friction | 0.05 | Deceleration when not accelerating |
| Stun timer | 120 frames | Crash recovery duration (player) |
| Stagnation threshold | 1000 frames | Eliminate if no progress |
| Reverse time limit | 300 frames | Anti-abuse limit |

---

## Building Checklist

- [ ] **Phase 1**: `utils.js` complete + tested
- [ ] **Phase 2**: `network.js` + mutation + cloning working
- [ ] **Phase 3**: `controls.js` keyboard input responsive
- [ ] **Phase 4**: `sensor.js` raycasts rendering correctly
- [ ] **Phase 5**: `road.js` rendering, lanes visible
- [ ] **Phase 6**: `trackEditor.js` modal opens, drawing works
- [ ] **Phase 7**: `car.js` physics smooth, collisions accurate
- [ ] **Phase 8**: `visualizer.js` network shows in real-time
- [ ] **Phase 9**: `main.js` loop runs, 200 cars simulate, generation increments
- [ ] **Genetics**: Population evolves, best score improves over generations
- [ ] **Traffic**: Dummy cars spawn & move; overtakes tracked correctly
- [ ] **Storage**: Brain persists to localStorage; reload loads saved brain
- [ ] **UI**: Pause works, buttons responsive, HUD updates
- [ ] **Player Mode**: Manual steering works on infinite road & custom tracks
- [ ] **Custom Tracks**: Editor draws, road geometry creates, cars follow path

---

## Summary

This is a **layered architecture** where each module is self-contained but depends on lower layers:

```
┌─────────────────────────────────┐
│  main.js (Simulation Engine)    │
├─────────────────────────────────┤
│  visualizer.js (Rendering)      │
├─────────────────────────────────┤
│  car.js (Physics & AI)          │
├─────────────────────────────────┤
│  trackEditor.js (Track UI)      │
├─────────────────────────────────┤
│  sensor.js | road.js            │
├─────────────────────────────────┤
│  controls.js | network.js       │
├─────────────────────────────────┤
│  utils.js (Math Foundation)     │
└─────────────────────────────────┘
```

Build from bottom to top, testing each layer before moving up.

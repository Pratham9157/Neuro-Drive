# NeuroRacer — Module Reference Guide

A detailed breakdown of each module, its responsibilities, public methods, and key implementation notes.

---

## Module: `utils.js`

**Responsibility**: Mathematical and geometric utilities used across all modules.  
**Dependencies**: None  
**Size**: ~200 lines

### Core Functions

#### `lerp(A, B, t)` — Linear Interpolation
```javascript
function lerp(A, B, t) {
    return A + (B - A) * t;
}
```
- **Purpose**: Smoothly blend between two values
- **Input**: `A, B` (start, end), `t` (0–1, interpolation factor)
- **Output**: Interpolated value
- **Usage**: 
  - Camera smoothing: `lerp(camX, targetX, 0.1)`
  - Mutation: `lerp(weight, randomValue, mutationAmount)`
  - Size interpolation in UI

#### `getIntersection(A, B, C, D)` — Line Segment Intersection
```javascript
function getIntersection(A, B, C, D) {
    // Parametric line equations:
    // Point on AB: A + t(B - A), t ∈ [0, 1]
    // Point on CD: C + u(D - C), u ∈ [0, 1]
    // Solve for intersection point
    // Return: { x, y, offset: t } or null
}
```
- **Purpose**: Find where two line segments intersect (or are parallel)
- **Input**: Points A, B, C, D (each has `.x`, `.y`)
- **Output**: `{ x, y, offset }` (offset is position along AB) or `null` if no intersection
- **Used by**:
  - Sensor raycasting (intersect rays with road borders, car polygons)
  - Collision detection (car polygon vs road boundaries)
  - Traffic obstacle detection

#### `polysIntersect(poly1, poly2)` — Polygon Intersection
```javascript
function polysIntersect(poly1, poly2) {
    // Check if any edge of poly1 intersects any edge of poly2
    // polygon is array of {x, y} points forming closed loop
}
```
- **Purpose**: Detect if two polygon shapes overlap
- **Input**: Arrays of points (closed loops; wrap around with `(i+1) % length`)
- **Output**: `true` / `false`
- **Used by**:
  - Car crash detection (car polygon vs road border polygons)
  - Sensor reading: overlap check before distance calculation

#### Path Processing Functions

##### `downsamplePath(points, minDist = 8)`
- **Purpose**: Reduce point density by removing points closer than `minDist`
- **Input**: Array of {x, y} points, min spacing threshold
- **Output**: Sparser array (removes jitter from drawing)
- **Used by**: TrackEditor pipeline (user draws with inconsistent spacing)

##### `smoothPath(points, iterations = 6)`
- **Purpose**: Smooth out sharp corners via iterative averaging
- **Input**: Points array, number of smoothing passes
- **Output**: Smoother path (Catmull-Rom-like, but box-filter averaging)
- **Algorithm**: 
  ```
  For each iteration:
    For each point (except ends):
      new_point = (prev + 2×current + next) / 4
  ```
- **Used by**: Track editor to create drivable roads from rough doodles

##### `resamplePath(pts, spacing = 10)`
- **Purpose**: Ensure uniform point spacing along arc-length
- **Input**: Points array, target distance between consecutive points
- **Output**: Resampled path with consistent spacing
- **Why**: Prevents dense clusters at corners that would fold back on themselves
- **Used by**: Track editor before smoothing

##### `getPathNormal(p1, p2)` — Perpendicular Direction
- **Purpose**: Compute vector perpendicular to segment p1→p2
- **Input**: Two points
- **Output**: { x, y } unit vector at 90° to the direction
- **Used by**: CustomRoad to create lane boundaries parallel to centerline

##### `getPathWidth(points, idx)` — Road Width
- **Purpose**: Determine how wide to make the track at a given point
- **Input**: Path points, index in path
- **Output**: Scalar width value
- **Used by**: CustomRoad creation (wider sections for straight, narrower for turns)

### Helper Functions

#### `getRGBA(value)` — Weight Color Mapping
- **Purpose**: Color-code neural network weights for visualization
- **Input**: Weight value (typically -1 to +1)
- **Output**: RGB color string e.g. `"rgb(255, 255, 255)"` (white for positive)
- **Color scheme**:
  - Positive (excitatory) → white
  - Negative (inhibitory) → black
  - Near zero → dark gray

### Key Notes

- **No dependencies**: Can be loaded first
- **Numerical stability**: `getIntersection` handles parallel lines (bottom = 0)
- **Geometry primitives**: These are the building blocks for physics & collision
- **Performance**: Called hundreds of times per frame (raycasting), so must be efficient

---

## Module: `network.js`

**Responsibility**: Neural network architecture and genetic algorithm primitives.  
**Dependencies**: `utils.js` (lerp)  
**Size**: ~150 lines

### Class: `Level` (Single Network Layer)

**Properties**:
- `inputs[]` — input values (read-only during feedforward)
- `outputs[]` — output values (written during feedforward)
- `weights[][]` — connection strengths (inputs × outputs matrix)
- `biases[]` — bias for each output neuron

**Static Methods**:

#### `Level.feedForward(inputs, level)` → outputs[]
- **Purpose**: Forward pass for one layer
- **Algorithm**:
  ```
  For each output neuron j:
    sum = biases[j]
    For each input i:
      sum += inputs[i] × weights[i][j]
    outputs[j] = tanh(sum)  // Activation: squash to [-1, 1]
  Return outputs[]
  ```
- **Why tanh**: Outputs are always in [-1, 1]; useful for control signals
- **Time**: O(inputs × outputs) = O(16 × 10) per layer

#### `Level.#randomize(level)` (private)
- **Purpose**: Initialize weights/biases to random values
- **Algorithm**:
  ```
  For each weight: random value in [-1, 1]
  For each bias: random value in [-1, 1]
  ```
- **Called by**: `Level` constructor

### Class: `NeuralNetwork` (Multi-Layer Network)

**Properties**:
- `level[]` — array of Level instances

**Constructor**: `new NeuralNetwork(neuronCounts)`
- **Input**: Array like `[16, 10, 4]` (dimensions per layer)
- **Effect**: Creates `neuronCounts.length - 1` Level objects
  - Example: `[16, 10, 4]` → 2 levels: Level(16→10) and Level(10→4)

**Static Methods**:

#### `NeuralNetwork.feedForward(inputs, network)` → outputs[]
- **Purpose**: Forward pass through all layers
- **Algorithm**:
  ```
  outputs = feedForward(inputs, network.level[0])   // 16→10
  For i = 1 to network.level.length - 1:
    outputs = feedForward(outputs, network.level[i]) // 10→4
  Return outputs[]
  ```
- **Input**: [15 sensor rays + 1 bias] = 16 values
- **Output**: [forward, left, right, reverse] = 4 control signals

#### `NeuralNetwork.mutate(network, amount = 1)` — Evolution
- **Purpose**: Introduce variation for genetic algorithm
- **Input**: Network to mutate, mutation strength (0–1)
  - `amount = 1`: fully random (reset)
  - `amount = 0.1`: small variation (typical mutation)
  - `amount = 0`: no change
- **Algorithm**:
  ```
  For each layer in network.level:
    For each bias:
      bias = lerp(bias, random() × 2 - 1, amount)
    For each weight:
      weight = lerp(weight, random() × 2 - 1, amount)
  ```
- **Note**: Uses `lerp` to blend current value with random target
  - More conservative than pure random (preserves good genes)

#### `NeuralNetwork.clone(network)` → new Network
- **Purpose**: Deep copy (safe mutation without side effects)
- **Algorithm**: `JSON.parse(JSON.stringify(network))`
- **Why JSON**: Networks are fully serializable (numbers only, no methods)

### Key Notes

- **Deterministic (except randomization)**: Same inputs → same outputs
- **Serializable**: `JSON.stringify(network)` works perfectly → localStorage-safe
- **Mutation is "blending"**: Not random reset, preserves structure
- **Tanh activation**: Bounds outputs, stable training
- **No optimization**: Vanilla implementation (not optimized for large nets)

---

## Module: `controls.js`

**Responsibility**: Input handling for keyboard control and dummy AI steering.  
**Dependencies**: None  
**Size**: ~60 lines

### Class: `Controls`

**Properties** (all boolean):
- `forward` — W / ↑ key pressed
- `left` — A / ← key pressed
- `right` — D / → key pressed
- `reverse` — S / ↓ key pressed

**Constructor**: `new Controls(type)`
- **`type = "PLAYER"`**: Attach keyboard listeners (manual steering)
- **`type = "DUMMY"`**: Set `forward = true` always (constant motion)
- **`type = "NONE"`**: Do nothing (AI car, controls set by network output)

### Keyboard Mapping

| Key | Action | Property |
|-----|--------|----------|
| W, ArrowUp | Accelerate | `forward = true` |
| S, ArrowDown | Reverse | `reverse = true` |
| A, ArrowLeft | Steer left | `left = true` |
| D, ArrowRight | Steer right | `right = true` |

**Note**: Event listeners check `event.target.tagName === "INPUT"` to avoid conflicts when UI inputs are focused.

### Key Notes

- **Simple state machine**: Just 4 boolean flags
- **AI cars don't use this** (their controls come from network output directly)
- **DUMMY cars always forward** (constant speed, straight until road curves)
- **No callbacks or bindings**: Pure state holder

---

## Module: `sensor.js`

**Responsibility**: Raycast detection for AI car vision.  
**Dependencies**: `utils.js` (getIntersection)  
**Size**: ~120 lines

### Class: `Sensor`

**Properties**:
- `car` — reference to parent Car (for position/angle)
- `rayCount = 15` — number of rays to cast
- `rayLength = 200` — max distance before hitting wall
- `raySpread = π × 3/4` — 135° total field of view (±67.5°)
- `rays[]` — computed ray endpoints each frame
- `readings[]` — normalized hit distances [0–1]

**Constructor**: `new Sensor(car)`
- Stores reference to car
- Initializes properties

**Methods**:

#### `update(roadBorders, traffic)` — Main Sensing Pipeline
- **Purpose**: Fire all rays, check collisions, generate readings
- **Input**: Road boundaries (array of segments), traffic cars (array of Car instances)
- **Algorithm**:
  ```
  1. #castRays()          → compute ray directions
  2. For each ray:
       #getReading(ray, roadBorders, traffic) → normalized distance
  3. Return readings[]
  ```

#### `#castRays()` (private) — Ray Direction Computation
- **Purpose**: Generate 15 ray directions based on car angle
- **Algorithm**:
  ```
  For i = 0 to rayCount - 1:
    angle_offset = lerp(-raySpread/2, +raySpread/2, i / rayCount)
    ray_angle = car.angle + angle_offset
    ray_start = { x: car.x, y: car.y }
    ray_end = {
      x: car.x + cos(ray_angle) × rayLength,
      y: car.y + sin(ray_angle) × rayLength
    }
    rays[i] = [ray_start, ray_end]
  ```

#### `#getReading(ray, roadBorders, traffic)` → normalized distance
- **Purpose**: Find closest obstacle for one ray
- **Algorithm**:
  ```
  touches = []
  
  // Check road borders (left and right walls)
  For each border segment:
    intersection = getIntersection(ray[0], ray[1], border[0], border[1])
    If intersection: touches.push(intersection)
  
  // Check traffic cars
  For each traffic car:
    polygon = car.polygon  // 4-point rectangle
    For each edge of polygon:
      intersection = getIntersection(ray[0], ray[1], edge[0], edge[1])
      If intersection: touches.push(intersection)
  
  If touches.length == 0:
    Return null  // nothing in range
  Else:
    closest = touch with minimum offset (distance along ray)
    Return {
      distance: closest.offset × rayLength,
      normalized: closest.offset  // [0, 1]
    }
  
  // Deadband smoothing (multi-frame):
  If not smoothed yet: smoothedReading = reading
  Else: smoothedReading = 0.8 × old + 0.2 × reading
  Return smoothedReading
  ```
  
### Output Format

- **16-element vector**: [ray0, ray1, ..., ray14, bias]
- **Range**: [0, 1] per element (0 = obstacle touching, 1 = clear)
- **Next step**: Passed to `NeuralNetwork.feedForward()` as input

### Key Notes

- **15 rays in 135° spread**: Wider coverage than human vision but less than 360°
- **Deadband smoothing**: EMA (exponential moving average) prevents control jitter
- **Ray length 200**: Sensor horizon (beyond this, reads as "clear")
- **Collision-aware**: Checks both static (road) and dynamic (traffic) obstacles
- **Performance**: Called once per car per frame (200 cars = 200 × 15 = 3000 rays)

---

## Module: `road.js`

**Responsibility**: Infinite straight road geometry and rendering.  
**Dependencies**: `utils.js` (lerp)  
**Size**: ~100 lines

### Class: `Road`

**Properties**:
- `x` — center x-coordinate
- `width` — total road width (lane-to-lane)
- `laneCount` — number of driving lanes (default 3)
- `left`, `right` — calculated road bounds
- `startY` — y-position where cars spawn
- `borders[]` — two infinite vertical walls

**Constructor**: `new Road(x, width, laneCount = 3)`
- Calculates `left = x - width/2`, `right = x + width/2`
- Creates two border segments:
  - Left wall: from `-INF` to `+INF` at x = `left`
  - Right wall: from `-INF` to `+INF` at x = `right`

**Methods**:

#### `getLaneCenter(laneIndex)` → x-coordinate
- **Purpose**: Get x-coordinate of lane center
- **Algorithm**:
  ```
  laneWidth = width / laneCount
  return left + laneWidth/2 + min(laneIndex, laneCount-1) × laneWidth
  ```
- **Used by**: 
  - Spawning traffic (position in lane)
  - Lane-changing calculations

#### `draw(ctx, cameraY = 0)` — Rendering
- **Purpose**: Draw road surface, stripes, lane dividers
- **Input**: Canvas context, camera y-position (view center)
- **Algorithm**:
  ```
  viewH = 1100  // draw region half-height
  drawTop    = cameraY - viewH
  drawBottom = cameraY + viewH
  
  // Road surface
  fillRect(red, left, drawTop, width, drawBottom - drawTop)
  
  // Rumble strips (tiled)
  period = 120
  firstStripe = floor(drawTop / period) × period
  For y = firstStripe to drawBottom:
    drawRect(red, left, y, 8, 60)
    drawRect(white, left, y+60, 8, 60)
    drawRect(red, right-8, y, 8, 60)
    drawRect(white, right-8, y+60, 8, 60)
  
  // Lane dividers (dashed white)
  For laneIndex = 1 to laneCount-1:
    x = lerp(left, right, laneIndex / laneCount)
    drawDashedLine(x, drawTop to drawBottom)
  ```

### Key Notes

- **Infinite geometry**: Walls extend ±1M units (far beyond visual range)
- **Camera-relative rendering**: Only draws visible region (optimization)
- **Border collision**: Sensor raycasts and car collision checks reference `borders[]`
- **Lane-aware**: Traffic spawns in lanes, cars stay within bounds

---

## Module: `trackEditor.js`

**Responsibility**: Custom track drawing UI and curved road geometry.  
**Dependencies**: `utils.js` (path functions, getPathNormal, getPathWidth)  
**Size**: ~400 lines

### Class: `TrackEditor` (Modal UI)

**Properties**:
- `modal` — DOM element (hidden by default)
- `canvas` — drawing surface (~420×420px)
- `ctx` — canvas context
- `rawPoints[]` — points drawn by user
- `isDrawing` — boolean state
- `_applyCallback` — function called on apply
- `_resetCallback` — function called on reset

**Constructor**: `new TrackEditor()`
- Builds DOM (modal, canvas, controls panel)
- Attaches mouse/touch listeners
- Adds buttons: Clear, Resample, Generate AI/Player, Discard

**Methods**:

#### `show()` → opens modal

#### `hide()` → closes modal

#### `_onDown(event)` — Mouse/touch down
- Start drawing
- Record first point (= track start)

#### `_onMove(event)` — Mouse/touch move
- Add point to `rawPoints[]`
- Redraw canvas

#### `_onUp()` — Mouse/touch up
- Mark last point as finish
- Final point = track end (AI must reach this)

#### `_buildDOM()` — DOM creation
- Creates modal structure
- Attaches event listeners
- Creates buttons with callbacks

#### `onApply(callback)` — Register handler
- Called when user clicks "Generate AI" or "Generate Player"
- Callback receives: `(customRoad, laneCount, mode)`

#### `onReset(callback)` — Register handler
- Called when user clicks "Discard"

**User Workflow**:
1. Click "Track Editor" button in main UI
2. Modal appears
3. User draws path in canvas (free doodle)
4. Click "Generate AI" / "Generate Player"
5. TrackEditor processes path → creates CustomRoad → calls onApply
6. Main.js creates cars on custom road, switches mode

### Class: `CustomRoad` (Curved Track)

**Properties**:
- `centerline[]` — center path points {x, y}
- `borders[]` — array of left/right boundary segments
- `laneCount` — parallel lane count
- `startIdx, endIdx` — path indices for traffic lifecycle

**Constructor**: `new CustomRoad(centerline, lanes)`
- Input: array of points from processed user drawing
- Processes path:
  1. `downsamplePath()` — reduce noise
  2. `resamplePath()` — uniform spacing
  3. `smoothPath()` — smooth corners
- Compute lane boundaries:
  - For each centerline point:
    - Get perpendicular direction via `getPathNormal()`
    - Space lanes left/right via `getPathWidth()`
  - Create two boundary segments (left & right edges)

**Methods**:

#### `draw(ctx, cameraY)` — Rendering
- Similar to Road.draw()
- Renders centerline + lane dividers
- Colors: dark surface, red/white rumble, white dashes

#### `getLaneCenter(laneIndex)` → position perpendicular to path
- Returns interpolated point in lane at camera y-position

### Key Notes

- **Drawing → Processing Pipeline**: 
  - Downsample (reduce points) 
  - Resample (uniform spacing)
  - Smooth (Catmull-Rom-like)
  - Compute normals & widths
  - Create road geometry

- **Curved collision**: Uses perpendicular lane offsets (cars stay in lanes)
- **Path following**: Traffic on custom tracks follows centerline path
- **2000×2000 world**: Canvas coordinates map to game world

---

## Module: `car.js`

**Responsibility**: Physics, AI inference, collision, scoring, and rendering.  
**Dependencies**: `network.js`, `sensor.js`, `controls.js`, `utils.js`  
**Size**: ~600 lines (mega module)

### Class: `Car`

**Constructor**: `new Car(x, y, width, height, controlType, maxSpeed = 3)`

**Parameters**:
- `x, y` — starting position
- `width, height` — car dimensions (26×40 typical)
- `controlType` — "AI" | "PLAYER" | "DUMMY_SLOW" | "DUMMY_FAST" | "LANE_CHANGER"
- `maxSpeed` — velocity limit

**Physics Properties** (all car types):
- `x, y` — position
- `angle` — heading (radians)
- `speed` — current velocity
- `acceleration` — pedal sensitivity (0.2 typical)
- `friction` — deceleration when coasting (0.05)
- `maxSpeed` — velocity cap
- `width, height` — bounding box

**AI-Specific Properties**:
- `sensor` — Sensor instance (15 rays)
- `brain` — NeuralNetwork([16, 10, 4])
- `#passedCars` — count of traffic overtook (score)
- `#passedCarIds` — Set of car UIDs already counted
- `#smoothOutputs` — EMA-smoothed NN outputs
- `#highScore` — max y-distance reached (anti-cheat)
- `#stagnantSteps` — frames since high score improved (anti-cheat)
- `#totalReverseTime` — lifetime reverse time (anti-reverse-abuse)
- `#lowSpeedFrames` — consecutive slow frames (anti-camping)
- `#trailingBudget` — frames allowed behind traffic (anti-following)
- `#carsAhead` — Set of cars currently ahead (rear sensor)

**Traffic-Specific Properties** (LANE_CHANGER only):
- `#laneChangeTimer` — countdown to attempt lane change
- `#laneChangeInterval` — frames between decisions
- `#targetLaneX` — target x for lane-change movement
- `#hasChangedLane` — true after one successful change (one change per car)
- `#willChangeLane` — 70% chance of ever attempting change
- `#pathIdx` — position along custom track path

**Player-Specific Properties**:
- `stunTimer` — frames remaining after crash (2 sec stun)
- `crashes` — lifetime crash count
- `finishTime` — time to finish (for leaderboard)
- `startY` — y-position at track start

**Shared Properties**:
- `uid` — unique stable ID (immune to array splicing)
- `damaged` — true if car crashed
- `controls` — Controls instance (if PLAYER/DUMMY)
- `polygon` — 4-point rotated rectangle (for collision)
- `road` — reference to current road (for lane-following)
- `useBrain` — true if AI (= controlType === "AI")
- `controlType` — type identifier

### Key Methods

#### `update(roadBorders, traffic, road)` — Per-Frame Update
- **Purpose**: Sense, think, act, detect collision
- **Algorithm**:
  ```
  1. Recalculate polygon (4 rotated corners)
  
  2. If AI:
       sensor.update(roadBorders, traffic)     // Cast rays
       outputs = NN.feedForward(sensor.readings, brain)
       Apply smoothing to outputs (EMA)
       Set controls from outputs: forward=(outputs[0]>0), left=(outputs[1]>0), etc.
  
  3. If Player:
       Check stunTimer (if > 0: no input, decrement)
  
  4. #move()  // Physics step: adjust speed, angle, x, y
  
  5. #updateDamaged()  // Check collision with road borders
  
  6. If AI or Player:
       For each traffic car:
         If car.y < traffic.y and not in #passedCarIds:
           #passedCars++
           #passedCarIds.add(traffic.uid)
           score += 100
  
  7. Update anti-cheat counters (if AI)
  ```

#### `#move()` (private) — Physics
- **Purpose**: Update position based on controls & physics
- **Algorithm**:
  ```
  // Speed control
  If forward: speed += acceleration
  Else: speed -= friction
  If reverse: speed -= acceleration
  speed = clamp(speed, -maxSpeed, +maxSpeed)
  
  // Steering
  If left: angle -= 0.04  (rotate counterclockwise)
  If right: angle += 0.04 (rotate clockwise)
  
  // Position update
  x += cos(angle) × speed
  y += sin(angle) × speed
  ```

#### `draw(ctx, cameraY)` — Rendering
- **Purpose**: Draw car as filled rotated rectangle
- **Algorithm**:
  ```
  Save context
  Translate to car position
  Rotate by car angle
  Draw filled rectangle centered at (0, 0)
  Color:
    - Blue: AI car
    - Green: Dummy traffic
    - Red: Lane-changer traffic
    - Orange: Player car
  Restore context
  ```

#### `get polygon()` — Collision Mesh
- **Purpose**: Return 4 corners of rotated car rectangle
- **Output**: Array of 4 {x, y} points
- **Used by**: Sensor intersection checks, road collision detection

#### `#updateDamaged()` (private) — Crash Detection
- **Purpose**: Check if car left road
- **Algorithm**:
  ```
  If polysIntersect(this.polygon, roadBorder):
    this.damaged = true  // Eliminated from population
  ```

#### `#isOnRoad(roadBorders)` (private) → boolean
- **Purpose**: Check if car is within road bounds
- **Details**: Used in anti-cheat (stagnation detection)

#### `get score()` — Scoring Metric
- **Purpose**: Return fitness value for genetic algorithm
- **Calculation**: `#passedCars × 100 + arcLength × 0.001`
- **Logic**: Overtakes are king; distance is tiebreaker only
- **Used by**: `breed()` to select parents

#### `resetPathIndex(idx)` — Custom Track Support
- **Purpose**: Move traffic car to path index (for respawning)
- **Used by**: main.js when traffic wraps around on custom tracks

### Lane-Changing Logic (LANE_CHANGER)

```javascript
If #laneChangeTimer-- <= 0:
  #laneChangeTimer = #laneChangeInterval (reset)
  
  If #willChangeLane and not #hasChangedLane:
    // Check safe gap ahead in adjacent lane
    If gap_available:
      #targetLaneX = adjacent_lane_center
      #hasChangedLane = true  // Only once per car
    
    // Smoothly steer toward target lane
    If x != #targetLaneX:
      angle += (sign(#targetLaneX - x)) × 0.02
```

### AI Outputs → Control Mapping

| NN Output | Neuron | Control | Mapping |
|-----------|--------|---------|---------|
| outputs[0] | Forward signal | `controls.forward` | outputs[0] > 0 |
| outputs[1] | Left signal | `controls.left` | outputs[1] > 0 |
| outputs[2] | Right signal | `controls.right` | outputs[2] > 0 |
| outputs[3] | Reverse signal | `controls.reverse` | outputs[3] > 0 |

### Key Notes

- **Stable IDs**: `Car._uidCounter` ensures each car has unique ID (immune to array splice in traffic removal)
- **Overtake deduplication**: Set-based tracking prevents double-counting same car
- **Anti-cheat robustness**: Stagnation, reverse time, camping, and trailing checks
- **Collision accuracy**: Polygon-based (more accurate than bounding box)
- **Traffic flexibility**: Same class for AI, player, and dummy cars

---

## Module: `visualizer.js`

**Responsibility**: Real-time neural network visualization.  
**Dependencies**: `utils.js` (lerp, getRGBA)  
**Size**: ~150 lines

### Class: `Visualizer`

**Static Methods** (never instantiated):

#### `drawNetwork(ctx, network)` — Full Network Rendering
- **Purpose**: Draw entire network (all layers, connections, nodes)
- **Algorithm**:
  ```
  Clear canvas (dark background)
  
  For each layer (from output to input):
    Calculate vertical position (layers spaced evenly)
    drawLevel(ctx, layer, left, top, width, height, labels)
  ```
- **Parameter**: `outputLabels = ['↑', '←', '→', '↓']` (control symbols for output layer)

#### `drawLevel(ctx, level, left, top, width, height, outputLabels)` — Single Layer Rendering
- **Purpose**: Draw nodes (neurons) and connections (weights)
- **Algorithm**:
  ```
  // Connections (lines)
  For each input i, output j:
    line from input node i to output node j
    color = getRGBA(weight[i][j])  // White if +, black if -, gray if ~0
    width = 2
  
  // Input nodes (bottom layer)
  For each input i:
    circle at position (left, bottom)
    fill color based on input[i] value (white if 1, black if 0)
    radius = 18
  
  // Output nodes (top layer)
  For each output j:
    circle at position (right, top)
    fill color based on output[j] value
    radius = 18
    If outputLabels provided: draw label text
  ```

#### `#nodeX(nodes, i, left, right)` (private) → x-position
- **Purpose**: Calculate horizontal position of i-th node
- **Algorithm**: `left + (right - left) × (i + 0.5) / nodes.length`
- **Effect**: Spreads nodes evenly across horizontal range

### Visual Encoding

**Weight Colors** (via `getRGBA`):
- **White** = positive weight (excitation, promote signal)
- **Black** = negative weight (inhibition, suppress signal)
- **Dark gray** = near-zero weight (weak or unused)

**Node Colors**:
- **White** = high value (+1) → active
- **Black** = low value (-1) → inhibited
- **Gray** = medium value (0) → neutral

**Network Architecture Visualization**:
```
Inputs (bottom)        Hidden Layer           Outputs (top)
●  ●  ●  ●  ●      ●  ●  ●  ●  ●  ●  ●  ●  ●  ●    ↑
(ray0-ray14, bias)         (10 neurons)            (±forward/left/right/reverse)
```

### Key Notes

- **Read-only**: No parameter changes, just visual inspection
- **Real-time**: Called every frame for focused car
- **Color-coded weights**: Immediate visual feedback on network strength
- **Architecture clarity**: Shows connectivity and signal flow

---

## Module: `main.js` (Simulation Engine)

**Responsibility**: Core game loop, state management, evolution, UI integration.  
**Dependencies**: All modules above  
**Size**: ~800 lines

### Global Constants

```javascript
const N = 200;                  // Population size
const MUTATION_AMOUNT = 0.1;    // Evolution mutation strength
const SIM_STEPS = 2;            // Physics iterations per frame
const STRAIGHT_ROAD_WIDTH = 300;
const CAM_SWITCH_FRAMES = 60;   // Frames before camera follows new leader
```

### Global State

**Game Control**:
- `paused` — boolean (pause on space)
- `generation` — integer (incremented after breeding)
- `gameMode` — "ai" or "player"
- `frameCount` — frame counter

**Evolution**:
- `generationBestBrain` — best network this generation
- `generationBestScore` — best score this generation
- `sessionBestScore` — all-time best
- `infiniteBrain, customBrain` — per-mode brains from localStorage
- `infiniteBrainScore, customBrainScore` — scores paired with brains

**Camera**:
- `camX, camY` — camera position (smooth lerp)
- `focusCar` — car currently followed
- `camCandidate` — potential new leader
- `camCandidateFrames` — frames leader held #1 position

**Simulation**:
- `cars[]` — 200 AI cars (current generation)
- `traffic[]` — dummy cars on road
- `road` or `customRoad` — current track
- `playerCar` — single player car (player mode only)
- `trafficFrontierY` — Y position of traffic spawn frontier
- `trafficFreeLane` — lane to spawn next traffic

### Functions

#### `loadBrains()` — Startup
- **Purpose**: Restore saved brains from localStorage
- **Algorithm**:
  ```
  For each mode (infinite, custom):
    Try:
      brain = JSON.parse(localStorage.get("infiniteBrain"))
      If brain has correct structure (16 inputs):
        infiniteBrain = brain
        infiniteBrainScore = JSON.parse(localStorage.get("infiniteBrainScore"))
    Catch:
      brain = null (corrupt or missing)
  ```

#### `saveCurrentBrain(brain, score)` — End of Generation
- **Purpose**: Persist best brain for mode
- **Algorithm**:
  ```
  If isCustomRoad():
    customBrain = brain
    customBrainScore = score
    localStorage.set("customBrain", JSON.stringify(brain))
    localStorage.set("customBrainScore", score)
  Else:
    infiniteBrain = brain
    infiniteBrainScore = score
    ... (same, different keys)
  ```

#### `breed()` — Genetic Algorithm
- **Purpose**: Create new generation from survivors
- **Algorithm**:
  ```
  newCars = []
  
  // 3% Elite: exact copies
  bestBrain = generationBestBrain
  For i = 0 to 5:
    newCars.push(new Car(..., "AI", ...))
    newCars[i].brain = JSON.parse(JSON.stringify(bestBrain))
  
  // 30% Mutated Elite
  For i = 0 to 60:
    newCars.push(new Car(..., "AI", ...))
    newCars[i].brain = JSON.parse(JSON.stringify(bestBrain))
    NeuralNetwork.mutate(newCars[i].brain, MUTATION_AMOUNT)
  
  // 57% Tournament
  For i = 0 to 114:
    parent1 = cars[random(0, cars.length)]
    parent2 = cars[random(0, cars.length)]
    parentBrain = parent1.brain
    newCars.push(new Car(..., "AI", ...))
    newCars[i].brain = JSON.parse(JSON.stringify(parentBrain))
    NeuralNetwork.mutate(newCars[i].brain, MUTATION_AMOUNT)
  
  // 10% Random (reset)
  For i = 0 to 20:
    newCars.push(new Car(..., "AI", ...))
    newCars[i].brain = new NeuralNetwork([16, 10, 4])
  
  cars = newCars
  generation++
  ```

#### `animate()` — Main Game Loop
- **Purpose**: Called via `requestAnimationFrame`, runs every frame
- **Algorithm**:
  ```
  1. If not paused:
       For step = 0 to SIM_STEPS - 1:
         update()  // Physics step
  
  2. draw()  // Render everything
  
  3. Update camera position (lerp toward focusCar)
  
  4. Check stagnation (no improvement):
       If noProgressFrames > STAGNATION_THRESHOLD:
         breed()  // Early generation end
  
  5. Check generation end (all cars eliminated):
       If cars.length == 0:
         breed()  // Start new generation
  
  6. requestAnimationFrame(animate)  // Loop
  ```

#### `update()` — Physics & Simulation Step
- **Purpose**: One iteration of game logic
- **Algorithm**:
  ```
  // Update all AI cars
  For each car in cars[]:
    car.update(roadBorders, traffic, road)
    If car.damaged:
      Remove car from cars[] (eliminated)
  
  // Update traffic
  For each trafficCar in traffic[]:
    trafficCar.update(roadBorders, cars)
  
  // Spawn new traffic ahead
  If trafficFrontierY - camY < 1000:
    spawnTraffic()
  
  // Prune old traffic behind
  If traffic[0].y - camY > 800:
    traffic.shift()  // Remove oldest
  
  // Track best car this generation
  For each car:
    If car.score > generationBestScore:
      generationBestScore = car.score
      generationBestBrain = car.brain
      saveCurrentBrain(generationBestBrain, generationBestScore)
  ```

#### `draw()` — Rendering
- **Purpose**: Render all visuals each frame
- **Algorithm**:
  ```
  // Clear
  carCtx.fillStyle = "#0d1117"
  carCtx.fillRect(0, 0, carCanvas.width, carCanvas.height)
  
  // Road (camera-relative)
  road.draw(carCtx, camY)
  
  // Traffic and cars
  For each trafficCar:
    trafficCar.draw(carCtx, camY)
  For each car:
    car.draw(carCtx, camY)
  If playerCar and playerMode:
    playerCar.draw(carCtx, camY)
  
  // Neural network visualization (top-right)
  If networkVisible and focusCar.brain:
    Visualizer.drawNetwork(networkCtx, focusCar.brain)
  
  // UI HUD updates
  updateHUD(generation, generationBestScore, cars.length)
  ```

#### `spawnTraffic()` — Traffic Management
- **Purpose**: Create dummy cars ahead of camera
- **Algorithm**:
  ```
  For each lane:
    laneX = road.getLaneCenter(laneIndex)
    type = random(0.7) ? "DUMMY_SLOW" : "LANE_CHANGER"
    newCar = new Car(laneX, trafficFrontierY, ..., type, 2)
    traffic.push(newCar)
  trafficFrontierY -= spacing  // Move spawn point forward
  ```

#### `pruneTraffic()` — Memory Management
- **Purpose**: Remove old traffic far behind camera
- **Algorithm**:
  ```
  While traffic[0] and traffic[0].y > camY + 800:
    traffic.shift()  // Remove oldest
  ```

#### `isCustomRoad()` → boolean
- **Purpose**: Check if current mode is custom track
- **Returns**: true if `road instanceof CustomRoad`

#### `getCurrentBrain()` → network
- **Purpose**: Get active brain (infinite or custom)
- **Returns**: `isCustomRoad() ? customBrain : infiniteBrain`

### UI Event Listeners

**Buttons**:
- `Play AI` → `gameMode = "ai"`, `breed()`, spawn 200 cars
- `Player Mode` → `gameMode = "player"`, create single playerCar
- `Reset` → `cars = []`, `generation = 1`
- `Track Editor` → `TrackEditor.show()`
- `Save Brain` → `saveCurrentBrain(...)` (explicit)
- `Clear Brain` → `infiniteBrain = null`, `localStorage.removeItem(...)`

**Keyboard**:
- `Space` → toggle `paused`
- `Escape` → close modals

**Road Selection** (radio):
- `Straight Road` → `road = new Road(...)`, load `infiniteBrain`
- `Custom Track` → `road = new CustomRoad(...)`, load `customBrain`

### Key Notes

- **State machine**: Modes (AI/Player), roads (Infinite/Custom), UI states
- **Frame timing**: 60fps base, 2 physics steps per frame = 120 physics Hz
- **Camera smoothing**: Lerp prevents jarring view jumps
- **Generation loop**: Breed → simulate → evaluate → repeat
- **Storage**: localStorage used for mode-specific brains (persistent learning)

---

## Summary Table

| Module | Lines | Deps | Purpose |
|--------|-------|------|---------|
| utils.js | 200 | None | Math primitives (lerp, ray-polygon collision, path functions) |
| network.js | 150 | utils | Neural network & genetic algorithm (mutation, cloning) |
| controls.js | 60 | None | Input handling (keyboard, dummy, AI) |
| sensor.js | 120 | utils | Raycast vision (15 rays, 135° FOV, 200 range) |
| road.js | 100 | utils | Infinite straight road geometry & rendering |
| trackEditor.js | 400 | utils | Custom track drawing UI & CustomRoad class |
| car.js | 600 | network, sensor, controls, utils | Physics, AI, traffic, player, collision, scoring |
| visualizer.js | 150 | utils | Neural network visualization (real-time) |
| main.js | 800 | all | Simulation loop, evolution, UI, game state |

**Total**: ~2500 lines of well-organized, vanilla JavaScript.

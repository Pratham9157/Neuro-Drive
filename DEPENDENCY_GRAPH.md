# NeuroRacer — Visual Dependency Graph & Execution Flow

## Dependency Chain (Bottom → Top)

```
ENTRY POINT: index.html
    ↓
    ├── css/style.css ✓ (independent)
    │
    └── JavaScript Load Order:
        
        Layer 1: MATH FOUNDATION
        ┌─────────────────────────────┐
        │ utils.js                    │
        │ - lerp()                    │
        │ - getIntersection()         │
        │ - polysIntersect()          │
        │ - Path utilities            │
        │ - getRGBA() for colors      │
        └──────────┬──────────────────┘
                   │
        ┌──────────┴──────────────────────────────────────────┐
        │                                                      │
        
        Layer 2: AI & CONTROL SYSTEMS
        ┌─────────────────────────────┐  ┌──────────────────┐
        │ network.js                  │  │ controls.js      │
        │ - NeuralNetwork             │  │ - keyboard input │
        │ - Level                     │  │ - PLAYER/DUMMY   │
        │ - feedForward()             │  │   control flags  │
        │ - mutate() (uses lerp)      │  └──────────────────┘
        │ - clone()                   │
        └──────────┬────────────────┬─┘
                   │                │
                   ↓                ↓
        
        Layer 3: SENSING & GEOMETRY
        ┌─────────────────────────────┐  ┌──────────────────┐
        │ sensor.js                   │  │ road.js          │
        │ - Sensor class              │  │ - Road class     │
        │ - rayCount = 15             │  │ - borders        │
        │ - update()                  │  │ - getLaneCenter()│
        │ - getReading() (uses        │  │ - draw()         │
        │   getIntersection)          │  └──────────────────┘
        │ - readings[]                │
        └────────────┬────────────────┘
                     │
                     ↓
        
        Layer 4: CARS (The Hub)
        ┌──────────────────────────────────────────────────┐
        │ car.js                                           │
        │ ─────────────────────────────────────────────── │
        │ Class: Car                                       │
        │                                                  │
        │ Constructor deps:                                │
        │  - controlType → creates Controls()             │
        │  - AI type → creates Sensor() + NeuralNetwork() │
        │  - PLAYER type → creates Sensor() + Controls()  │
        │  - DUMMY/LANE_CHANGER → minimal setup           │
        │                                                  │
        │ Methods depend on:                               │
        │  - update() needs: Sensor, NeuralNetwork,       │
        │                    polysIntersect(), road data  │
        │  - draw() needs: NN visualization (later)       │
        │  - score getter uses overtake tracking          │
        │                                                  │
        │ Properties:                                      │
        │  - sensor (if AI/PLAYER)                        │
        │  - brain (if AI)                                │
        │  - controls (if PLAYER)                         │
        │  - polygon (collision mesh)                     │
        └────────┬──────────────────────────────────────┬─┘
                 │                                      │
                 ↓                                      ↓
        
        Layer 5: VISUALIZATION & TRACK EDITOR
        ┌─────────────────────────────┐  ┌──────────────────────────┐
        │ visualizer.js               │  │ trackEditor.js           │
        │ - Visualizer class          │  │ - TrackEditor (UI modal) │
        │ - drawNetwork()             │  │ - CustomRoad class       │
        │ - drawLevel()               │  │ - Uses path utilities    │
        │ - Renders NN in real-time   │  │ - Uses getPathNormal()   │
        │ - Color-codes weights       │  │ - Uses getPathWidth()    │
        │ - Uses lerp(), getRGBA()    │  │ - Creates road geometry  │
        └────────────┬────────────────┘  └──────────┬───────────────┘
                     │                              │
                     └──────────────┬────────────────┘
                                    ↓
        
        Layer 6: MAIN SIMULATION ENGINE (Orchestrator)
        ┌────────────────────────────────────────────────────┐
        │ main.js (or main2.js)                              │
        │ ────────────────────────────────────────────────── │
        │ Global State:                                      │
        │  - cars[] — AI population                          │
        │  - traffic[] — dummy cars                          │
        │  - road — Road or CustomRoad instance              │
        │  - playerCar — single player car (if player mode)  │
        │  - generationBestBrain — evolved network           │
        │                                                    │
        │ Key Functions:                                     │
        │  - animate() — requestAnimationFrame loop          │
        │  - update() — physics step for all cars            │
        │  - draw() — render road, cars, NN visual           │
        │  - breed() — genetic algorithm (mutation)          │
        │  - spawnTraffic() / pruneTraffic()                 │
        │  - loadBrains() / saveCurrentBrain() — localStorage│
        │                                                    │
        │ Depends on:                                        │
        │  - All Car, Sensor, Network, Visualizer objects    │
        │  - Road or CustomRoad geometry                     │
        │  - Controls for pause/reset buttons                │
        │  - TrackEditor for custom track creation           │
        │  - utils for math helpers                          │
        └────────────────────────────────────────────────────┘
```

---

## Component Interaction Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                        MAIN.JS                              │
│                  (Simulation Loop)                          │
└──────────────────────────┬──────────────────────────────────┘
                           │
        ┌──────────────────┼──────────────────┐
        ↓                  ↓                  ↓
   ┌─────────┐      ┌────────────┐    ┌──────────────┐
   │ UPDATE  │      │   DRAW     │    │   BREED      │
   │         │      │            │    │  (genetics)  │
   └────┬────┘      └────┬───────┘    └──────┬───────┘
        │                │                   │
        │                │                   │
        ↓                ↓                   ↓
   ┌─────────────────────────────┐    ┌──────────────┐
   │  FOR EACH CAR IN cars[]     │    │ Clone best   │
   │  ─────────────────────────  │    │ brain        │
   │                             │    │ Mutate       │
   │ 1. car.update()             │    │ Population   │
   │    - sensor.update()        │    │ shuffling    │
   │    - NN.feedForward()       │    │              │
   │    - controls.forward=true  │    └──────────────┘
   │    - collision check        │
   │    - scoring                │
   │                             │
   │ 2. traffic.update()         │
   │                             │
   │ 3. Remove damaged cars      │
   │                             │
   │ 4. Track best car Y         │
   └────────┬────────────────────┘
            │
            ↓
   ┌─────────────────────────────┐
   │   SENSOR PIPELINE           │
   │ ─────────────────────────── │
   │ 1. Cast 15 rays             │
   │ 2. Check intersections:     │
   │    - Road borders           │
   │    - Traffic car polygons   │
   │ 3. Find closest hit         │
   │ 4. Normalize by rayLength   │
   │ 5. Apply deadband smoothing │
   │ → readings[] (16 values)    │
   └────────┬────────────────────┘
            │
            ↓
   ┌─────────────────────────────┐
   │   NN INFERENCE              │
   │ ─────────────────────────── │
   │ Input: [ray1...ray15 | bias]│
   │ Hidden: 10 neurons          │
   │ Output: [→ ← ↑ ↓]           │
   │ tanh activation squashes    │
   │ → controls update           │
   └────────┬────────────────────┘
            │
            ↓
   ┌─────────────────────────────┐
   │   PHYSICS STEP              │
   │ ─────────────────────────── │
   │ speed += acceleration       │
   │ speed *= (1 - friction)     │
   │ angle += steering * delta   │
   │ x += cos(angle) * speed     │
   │ y += sin(angle) * speed     │
   └─────────────────────────────┘
```

---

## Data Flow in AI Loop

### **Per-Frame Sequence (60 fps)**

```
Frame N:
├─ INPUT: User presses 'Space' or button
│  └─ Toggles paused = true/false
│
├─ PHYSICS STEP (x2, due to SIM_STEPS = 2):
│  │
│  ├─ For each AI car:
│  │  ├─ sensor.update(roadBorders, traffic)
│  │  │  ├─ Cast 15 rays from car position
│  │  │  ├─ Check line-segment intersections
│  │  │  └─ → readings[] (normalized distances)
│  │  │
│  │  ├─ NeuralNetwork.feedForward(readings, car.brain)
│  │  │  ├─ Input: reading[0..14] + bias (16 total)
│  │  │  ├─ Layer 1: 16→10 with tanh
│  │  │  ├─ Layer 2: 10→4 with tanh
│  │  │  └─ Output: [forward, left, right, reverse]
│  │  │
│  │  ├─ Smooth outputs via EMA (prevent jitter)
│  │  │
│  │  ├─ Update controls:
│  │  │  └─ car.controls.forward = (output[0] > 0)
│  │  │     car.controls.left = (output[1] > 0) etc.
│  │  │
│  │  ├─ car.#move() (physics):
│  │  │  ├─ Adjust speed based on controls
│  │  │  ├─ Rotate angle
│  │  │  ├─ Update x, y position
│  │  │  └─ Update polygon (4 car corners)
│  │  │
│  │  └─ Collision detection:
│  │     ├─ Check polygon ∩ road borders
│  │     ├─ Check polygon ∩ traffic cars
│  │     └─ If hit: car.damaged = true
│  │
│  ├─ For each traffic car:
│  │  ├─ #move() - constant velocity
│  │  └─ Lane-change logic (if LANE_CHANGER)
│  │
│  └─ Overtake tracking:
│     ├─ For each AI car, check Y < traffic car Y
│     ├─ If first time: increment car.#passedCars
│     └─ Add car UID to #passedCarIds
│
├─ ELIMINATION:
│  ├─ Remove cars where car.damaged == true
│  └─ Remaining cars continue
│
├─ RENDERING:
│  ├─ Clear carCanvas
│  ├─ road.draw(carCtx, camY)
│  ├─ For each traffic car: draw polygon in green
│  ├─ For each AI car: draw polygon in blue
│  ├─ Draw playerCar in orange (if player mode)
│  │
│  └─ Visualizer.drawNetwork(networkCtx, focusCar.brain)
│     ├─ Render network layers
│     ├─ Color-code weights (+white, -black)
│     └─ Highlight active nodes
│
├─ CAMERA TRACKING:
│  ├─ Find best car (highest score)
│  ├─ If it leads for 60 frames, switch focus
│  └─ Lerp camX, camY toward focusCar position
│
├─ STALL DETECTION:
│  ├─ If best score hasn't improved for N frames
│  └─ → breed() immediately (truncate generation)
│
└─ End Frame N
```

---

## Genetic Algorithm Flow (Per Generation)

```
Generation N:
├─ Initialize 200 random AI cars
├─ Run 200-400 frames (until elimination/stall)
│  ├─ Cars crash: eliminated
│  ├─ Cars stuck: eliminated
│  └─ Best cars: survive
│
├─ SCORING:
│  ├─ Each car: score = #passedCars * 100 + distance * 0.001
│  └─ Best score = max(all cars)
│
├─ BREEDING (create 200 new cars):
│  │
│  ├─ Elite (3%): 6 cars
│  │  └─ Copy best brain exactly
│  │
│  ├─ Mutated Elite (30%): 60 cars
│  │  ├─ Clone best brain
│  │  └─ Mutate each weight/bias toward random value
│  │     └─ mutation = lerp(weight, random(), 0.1)
│  │
│  ├─ Tournament (57%): 114 cars
│  │  ├─ Randomly pick 2 cars from previous gen
│  │  ├─ Clone one brain (randomly selected)
│  │  └─ Mutate it
│  │
│  └─ Random (10%): 20 cars
│     └─ Create completely new random networks
│
├─ SAVE BRAIN:
│  └─ If best score > all-time best:
│     ├─ generationBestBrain = best brain
│     └─ localStorage.setItem("infiniteBrain", JSON.stringify(best brain))
│
└─ Generation N+1 → repeat with new population
```

---

## State Machine: Game Modes

```
                      ┌────────────────────┐
                      │   STARTUP         │
                      │  loadBrains()     │
                      └─────┬──────────────┘
                            │
                            ↓
                 ┌──────────────────────┐
                 │  MODE SELECT        │
                 │ - Straight Road     │
                 │ - Custom Track      │
                 │ - Player Mode       │
                 └────┬──────────┬─────┘
                      │          │
          ┌───────────┘          └──────────┐
          ↓                                 ↓
    ┌────────────────┐            ┌──────────────────┐
    │  AI MODE       │            │  PLAYER MODE     │
    │ (population)   │            │  (single car)    │
    ├────────────────┤            ├──────────────────┤
    │ 200 cars       │            │ 1 car            │
    │ Evolving       │            │ Keyboard control │
    │ Each gen: breed│            │ Finish time      │
    │               │            │ Crash count      │
    │ Button:       │            │ Leaderboard (top │
    │ - Reset       │            │  10 saved)       │
    │ - Save Brain  │            │                  │
    │ - Clear Brain │            │ Button: Finish   │
    └────┬───────────┘            └──────┬───────────┘
         │                               │
         │  ┌─────────────────────────┐  │
         └─→│  TRACK EDITOR MODAL    │←─┘
            ├─────────────────────────┤
            │ Draw path              │
            │ Click: Generate AI     │
            │ Click: Generate Player │
            └──────────┬──────────────┘
                       │
                       ↓
            ┌──────────────────────┐
            │ Switch to Custom     │
            │ Road mode            │
            │ Load customBrain     │
            └──────────────────────┘
```

---

## Traffic Lifecycle (Infinite Road)

```
TRAFFIC FRONTIER (ahead of camera)
┌──────────────────────────────────┐
│  spawn new cars here             │
│  3 lanes × random spacing        │
│  types: DUMMY_SLOW + LANE_CHANGER│
└──────────────────────────────────┘
                ↓
         [ACTIVE ZONE]
           Camera view
         AI cars racing
         Overtaking traffic
                ↓
┌──────────────────────────────────┐
│  pruneTraffic(): remove old      │
│  cars far behind camera          │
│  (memory management)             │
└──────────────────────────────────┘
```

---

## Class Constructor Dependencies

```
NeuralNetwork([16, 10, 4])
  ├─ Level(16, 10)
  │  └─ #randomize() → random weights/biases
  └─ Level(10, 4)
     └─ #randomize() → random weights/biases

Sensor(car)
  └─ car (reference to Car instance)
     → used in #castRays() to get car angle/position

Controls(type)
  └─ If type="PLAYER": add keyboard listeners
     └─ Listen to window keydown/keyup

Car(x, y, width, height, controlType, maxSpeed)
  ├─ If controlType="AI":
  │  ├─ this.sensor = new Sensor(this)
  │  └─ this.brain = new NeuralNetwork([16, 10, 4])
  ├─ If controlType="PLAYER":
  │  ├─ this.sensor = new Sensor(this)
  │  └─ this.controls = new Controls("PLAYER")
  ├─ If controlType="DUMMY_*":
  │  └─ this.controls = new Controls("DUMMY")
  └─ If controlType="LANE_CHANGER":
     └─ this.controls = new Controls("NONE")

Road(x, width, laneCount=3)
  └─ Compute borders (infinite walls)

CustomRoad(centerline, lanes)
  ├─ Depends on: downsamplePath(), resamplePath(), smoothPath()
  ├─ Depends on: getPathNormal(), getPathWidth()
  └─ Compute perpendicular lane boundaries

TrackEditor()
  └─ Build DOM: canvas + controls panel

main.js initialization:
  ├─ createNewPopulation(): spawn N cars
  │  └─ new Car(..., "AI", ...) → each gets new Network
  ├─ new Road(x, width) OR new CustomRoad(...)
  └─ Start animate() loop
```

---

## Summary: Critical Paths

**Dependency**: Can't build X without Y
- **car.js** ← can't build without: network, sensor, controls, utils
- **main.js** ← can't build without: car, road, visualizer, network
- **sensor.js** ← can't build without: utils (getIntersection)
- **trackEditor.js** ← can't build without: utils (path functions)

**Execution**: Order of operations each frame
1. Read inputs (keyboard, AI brain)
2. Sensor update (15 rays)
3. NN inference (network.feedForward)
4. Physics step (move position, angle)
5. Collision detection (polysIntersect)
6. Scoring (count overtakes)
7. Rendering (draw everything)
8. Camera tracking (lerp to best car)

**Memory**: Data persistence
- `localStorage.setItem("infiniteBrain", JSON.stringify(network))`
- `localStorage.getItem("customBrainScore")`
- Separate storage for infinite vs custom mode brains

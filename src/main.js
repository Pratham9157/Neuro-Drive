// NeuroRacer — main2.js
// Clean refactor of main.js. Same logic, same behavior, better organization.

// ═══════════════════════════════════════════════
//  CANVAS & CONSTANTS
// ═══════════════════════════════════════════════
const carCanvas     = document.getElementById("carCanvas");
const networkCanvas = document.getElementById("networkCanvas");
networkCanvas.width = 300;
const carCtx     = carCanvas.getContext("2d");
const networkCtx = networkCanvas.getContext("2d");

const N                   = 200;    // AI population size
const MUTATION_AMOUNT     = 0.1;
const SIM_STEPS           = 2;      // physics steps per animation frame
const STRAIGHT_ROAD_WIDTH = 300;
const CAM_SWITCH_FRAMES   = 60;     // frames a candidate must hold #1 before camera switches

// ═══════════════════════════════════════════════
//  STATE
// ═══════════════════════════════════════════════
let paused      = false;
let generation  = 1;
let gameMode    = "ai";    // "ai" | "player"
let networkVisible = true;
let frameCount  = 0;

// Per-generation stale-progress detection
let noProgressFrames   = 0;
let noProgressBestScr  = 0;

// Evolution tracking
let generationBestBrain = null;
let generationBestScore = 0;
let sessionBestScore    = 0;

// Camera (smoothly lerped each frame)
let camX = 0, camY = 100;
let focusCar           = null;
let camCandidate       = null;
let camCandidateFrames = 0;

// Infinite-road traffic frontier
let trafficFrontierY = 0;
let trafficFreeLane  = 1;

// Player
let playerCar       = null;
let playerStartTime = null;

// Per-mode brain storage (infinite road vs custom track learn separately)
let infiniteBrain = null, infiniteBrainScore = 0;
let customBrain   = null, customBrainScore   = 0;

// ═══════════════════════════════════════════════
//  BRAIN STORAGE HELPERS
// ═══════════════════════════════════════════════
function loadBrains() {
    const tryLoad = (key, scoreKey) => {
        try {
            const data = localStorage.getItem(key);
            if (!data) return [null, 0];
            const parsed = JSON.parse(data);
            if (parsed?.level?.[0]?.inputs?.length === 16)
                return [parsed, parseFloat(localStorage.getItem(scoreKey) || "0")];
        } catch (e) { console.warn(`Could not load ${key}:`, e); }
        return [null, 0];
    };
    [infiniteBrain, infiniteBrainScore] = tryLoad("infiniteBrain", "infiniteBrainScore");
    [customBrain,   customBrainScore]   = tryLoad("customBrain",   "customBrainScore");
}

function getCurrentBrain()      { return isCustomRoad() ? customBrain      : infiniteBrain; }
function getCurrentBrainScore() { return isCustomRoad() ? customBrainScore : infiniteBrainScore; }

function saveCurrentBrain(brain, score) {
    if (isCustomRoad()) {
        customBrain = brain; customBrainScore = score;
        localStorage.setItem("customBrain",      JSON.stringify(brain));
        localStorage.setItem("customBrainScore", String(score));
    } else {
        infiniteBrain = brain; infiniteBrainScore = score;
        localStorage.setItem("infiniteBrain",      JSON.stringify(brain));
        localStorage.setItem("infiniteBrainScore", String(score));
    }
}

loadBrains();

// ═══════════════════════════════════════════════
//  ROAD / TRAFFIC / CARS — initial state
// ═══════════════════════════════════════════════
let road          = makeDefaultRoad();
let trafficConfig = computeTrafficConfig(road);
let traffic       = makeTraffic(trafficConfig, road);
let cars          = generateCars(N, getCurrentBrain());
let bestCar       = cars[0];

// ═══════════════════════════════════════════════
//  SMALL UTILITY HELPERS
// ═══════════════════════════════════════════════

// Shortcut for the very common instanceof check against the global `road`.
// Do NOT use inside functions that receive `road` as a parameter — use
// `road instanceof CustomRoad` there so the parameter is respected.
function isCustomRoad() { return road instanceof CustomRoad; }

function makeDefaultRoad() { return new Road(0, STRAIGHT_ROAD_WIDTH, 3); }

function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
}

// Returns spawn position + angle for AI cars on the current global road.
function getAISpawnPoint() {
    const lane = Math.floor(road.laneCount / 2);
    if (isCustomRoad()) {
        const pos = road.getStartPosition(lane);
        return { x: pos.x, y: pos.y, angle: road.startAngle };
    }
    return { x: road.getLaneCenter(lane), y: road.startY, angle: 0 };
}

// Creates a single traffic car with correct dimensions / speed for the given type.
function makeTrafficCar(x, y, type, roadRef, angle, laneOffset, pathIdx) {
    const [speed, w, h] = type === "DUMMY_SLOW" ? [1.2, 34, 55] : [1.2, 30, 50];
    const car = new Car(x, y, w, h, type, speed);
    car.startY = roadRef.startY;
    car.road   = roadRef;
    if (angle      !== undefined) car.angle      = angle;
    if (laneOffset !== undefined) car.laneOffset = laneOffset;
    if (pathIdx    !== undefined && car.resetPathIndex) car.resetPathIndex(pathIdx);
    return car;
}

function pickTrafficType() {
    return Math.random() < 0.75 ? "DUMMY_SLOW" : "LANE_CHANGER";
}

// ═══════════════════════════════════════════════
//  TRAFFIC
// ═══════════════════════════════════════════════

function computeTrafficConfig(roadRef) {
    if (roadRef instanceof CustomRoad) {
        const config    = [];
        const pts       = roadRef.centerPoints;
        const n         = pts.length;
        const laneW     = roadRef.width / roadRef.laneCount;
        const hw        = roadRef.halfWidth;
        const startIdx  = Math.max(1, Math.floor(n * 0.20));
        const endIdx    = Math.floor(n * 0.95);
        const step      = Math.max(1, Math.floor((endIdx - startIdx) / 16));

        for (let i = startIdx; i < endIdx; i += step) {
            const pt   = pts[i];
            const prev = pts[Math.max(0, i - 1)];
            const next = pts[Math.min(n - 1, i + 1)];
            const dx = next.x - prev.x, dy = next.y - prev.y;
            const len = Math.hypot(dx, dy) || 1;
            const px = -dy / len, py = dx / len;
            const fwdAngle    = Math.atan2(-dx, -dy);
            const outerOffset = hw - laneW / 2;
            const slotNum     = Math.floor((i - startIdx) / step);
            const addLeft     = slotNum % 3 !== 1;
            const addRight    = slotNum % 3 !== 0;

            if (addLeft)  config.push({ x: pt.x + px * outerOffset, y: pt.y + py * outerOffset, angle: fwdAngle, type: "DUMMY_SLOW", laneOffset:  outerOffset, pathIdx: i });
            if (addRight) config.push({ x: pt.x - px * outerOffset, y: pt.y - py * outerOffset, angle: fwdAngle, type: "DUMMY_SLOW", laneOffset: -outerOffset, pathIdx: i });
        }
        return config;
    }

    // Straight road
    const config   = [];
    const sectionH = 280, TRAFFIC_DEPTH = 5600;
    const bottomY  = roadRef.startY - sectionH;
    const topY     = roadRef.startY - TRAFFIC_DEPTH;
    trafficFreeLane = 1;

    for (let y = bottomY; y > topY; y -= sectionH) {
        const shift = Math.floor(Math.random() * 3) - 1;
        trafficFreeLane = Math.max(0, Math.min(roadRef.laneCount - 1, trafficFreeLane + shift));
        const others = [0, 1, 2].filter(l => l !== trafficFreeLane);
        const used   = others.slice(0, 1 + (Math.random() < 0.5 ? 1 : 0));
        for (const lane of used) config.push({ lane, yPos: y, type: pickTrafficType() });
    }
    trafficFrontierY = topY;
    return config;
}

function makeTraffic(config, roadRef) {
    return config.map(cfg => {
        const cx = cfg.x !== undefined ? cfg.x : roadRef.getLaneCenter(cfg.lane);
        const cy = cfg.y !== undefined ? cfg.y : cfg.yPos;
        return makeTrafficCar(cx, cy, cfg.type, roadRef, cfg.angle, cfg.laneOffset, cfg.pathIdx);
    });
}

// Extend the traffic frontier ahead of the leader (infinite road only).
function spawnInfiniteTraffic() {
    const SECTION_H = 280, BUFFER = 3000;
    const targetY   = (bestCar ? bestCar.y : road.startY) - BUFFER;

    while (trafficFrontierY > targetY) {
        trafficFrontierY -= SECTION_H;
        const shift = Math.floor(Math.random() * 3) - 1;
        trafficFreeLane = Math.max(0, Math.min(road.laneCount - 1, trafficFreeLane + shift));
        const others = [0, 1, 2].filter(l => l !== trafficFreeLane);
        const used   = others.slice(0, 1 + (Math.random() < 0.5 ? 1 : 0));
        for (const lane of used)
            traffic.push(makeTrafficCar(road.getLaneCenter(lane), trafficFrontierY, pickTrafficType(), road));
    }
}

// Remove traffic that has fallen far behind (keeps array bounded).
function pruneTrailingTraffic() {
    const cutoff = (bestCar ? bestCar.y : camY) + 2000;
    for (let i = traffic.length - 1; i >= 0; i--)
        if (traffic[i].y > cutoff) traffic.splice(i, 1);
}

// Recycle custom-track traffic that reached the finish back to the start.
function recycleFinishedTraffic() {
    for (let i = traffic.length - 1; i >= 0; i--)
        if (road.getPathScore(traffic[i].x, traffic[i].y) >= road.totalLength * 0.92)
            respawnTrafficAtStart(traffic[i], road);
}

function respawnTrafficAtStart(car, roadRef) {
    if (!(roadRef instanceof CustomRoad)) return;
    const pts   = roadRef.centerPoints, n = pts.length;
    const laneW = roadRef.width / roadRef.laneCount;
    const hw    = roadRef.halfWidth;
    const minIdx   = Math.floor(n * 0.05), maxIdx = Math.floor(n * 0.10);
    const spawnIdx = minIdx + Math.floor(Math.random() * (maxIdx - minIdx));
    const pt   = pts[spawnIdx];
    const prev = pts[Math.max(0, spawnIdx - 1)];
    const next = pts[Math.min(n - 1, spawnIdx + 1)];
    const dx   = next.x - prev.x, dy = next.y - prev.y;
    const len  = Math.hypot(dx, dy) || 1;
    const px   = -dy / len, py = dx / len;
    const outerOffset = (hw - laneW / 2) * (Math.random() < 0.5 ? 1 : -1);

    car.x = pt.x + px * outerOffset;
    car.y = pt.y + py * outerOffset;
    car.angle     = Math.atan2(-dx, -dy);
    car.speed     = 0;
    car.damaged   = false;
    car.laneOffset = outerOffset;
    if (car.resetPathIndex) car.resetPathIndex(spawnIdx);
    car.polygon = null;
}

// ═══════════════════════════════════════════════
//  CAR GENERATION
// ═══════════════════════════════════════════════

function generateCars(n, baseBrain = null) {
    const { x, y, angle } = getAISpawnPoint();
    return Array.from({ length: n }, (_, i) => {
        const car = new Car(x, y, 30, 50, "AI");
        car.startY = y;
        car.road   = road;
        if (isCustomRoad()) car.angle = angle;
        if (baseBrain) {
            car.brain = NeuralNetwork.clone(baseBrain);
            if (i > 0) NeuralNetwork.mutate(car.brain, MUTATION_AMOUNT);
        }
        return car;
    });
}

function makePlayerCar(roadRef) {
    const lane = Math.floor(roadRef.laneCount / 2);
    let spawnX, spawnY;
    if (roadRef instanceof CustomRoad) {
        const pos = roadRef.getStartPosition(lane);
        spawnX = pos.x; spawnY = pos.y;
    } else {
        spawnX = roadRef.getLaneCenter(1); spawnY = roadRef.startY;
    }
    const car = new Car(spawnX, spawnY, 30, 50, "PLAYER");
    car.startY = spawnY;
    car.road   = roadRef;
    if (roadRef instanceof CustomRoad) car.angle = roadRef.startAngle;
    return car;
}

// ═══════════════════════════════════════════════
//  EVOLUTION
// ═══════════════════════════════════════════════

function nextGeneration() {
    const sorted      = [...cars].sort((a, b) => b.score - a.score);
    const thisGenBest = sorted[0];

    if (thisGenBest.score > sessionBestScore) sessionBestScore = thisGenBest.score;

    // Track best brain within the run (used as breeding parent even if all-time isn't beaten)
    if (thisGenBest.score > generationBestScore || !generationBestBrain) {
        generationBestBrain = NeuralNetwork.clone(thisGenBest.brain);
        generationBestScore = thisGenBest.score;
    }

    // Persist to localStorage only when beating the all-time best for this mode
    if (thisGenBest.score > getCurrentBrainScore()) {
        saveCurrentBrain(NeuralNetwork.clone(thisGenBest.brain), thisGenBest.score);
        showToast(`🏆 New best: ${Math.round(thisGenBest.score)} — saved!`);
    }

    generation++;

    // Genetic strategy:
    //  3% elite (exact copy)  |  30% mutated elite  |  57% tournament  |  10% random
    const eliteCount        = Math.floor(N * 0.03);
    const mutatedEliteCount = Math.floor(N * 0.30);
    const randomCount       = Math.floor(N * 0.10);

    const eliteBrains = sorted.slice(0, eliteCount)
        .filter(c => c.brain)
        .map(c => NeuralNetwork.clone(c.brain));
    if (!eliteBrains.length && generationBestBrain)
        eliteBrains.push(NeuralNetwork.clone(generationBestBrain));

    const { x, y, angle } = getAISpawnPoint();

    const newCars = Array.from({ length: N }, (_, i) => {
        const car = new Car(x, y, 30, 50, "AI");
        car.startY = y; car.road = road; car.angle = angle;

        if (i >= N - randomCount) return car;   // keep random brain from constructor

        if (eliteBrains.length > 0) {
            const src = eliteBrains[i % eliteBrains.length];
            car.brain = NeuralNetwork.clone(src);
            if      (i >= eliteCount + mutatedEliteCount) NeuralNetwork.mutate(car.brain, MUTATION_AMOUNT * 2);
            else if (i >= eliteCount)                     NeuralNetwork.mutate(car.brain, MUTATION_AMOUNT);
        }
        return car;
    });

    cars  = newCars;
    bestCar = cars[0];
    trafficConfig = computeTrafficConfig(road);
    traffic = makeTraffic(trafficConfig, road);
    trafficFreeLane = 1;
    frameCount = noProgressFrames = 0;
    noProgressBestScr = 0;
    focusCar = cars[0];
    camCandidate = null; camCandidateFrames = 0;
    updateHUD();
}

// ═══════════════════════════════════════════════
//  ANIMATION LOOP
// ═══════════════════════════════════════════════

requestAnimationFrame(animate);

function animate(time) {
    frameCount++;
    const carPane = document.getElementById("carPane");
    carCanvas.width  = carPane ? carPane.clientWidth : 400;
    carCanvas.height = window.innerHeight;
    // Sync networkCanvas resolution to its CSS-rendered size.
    // Reading offsetHeight (not window.innerHeight) avoids the feedback loop where
    // setting the canvas height attribute nudges the flex layout, which changes
    // window.innerHeight, which changes the canvas again next frame → bounce.
    if (networkCanvas.offsetHeight > 0)
        networkCanvas.height = networkCanvas.offsetHeight;

    if (gameMode === "player") animatePlayer();
    else                       animateAI(time);

    requestAnimationFrame(animate);
}

function animatePlayer() {
    if (!paused && playerCar) {
        // Start timer on first input
        if (!playerStartTime &&
            (playerCar.controls.forward || playerCar.controls.left ||
             playerCar.controls.right   || playerCar.controls.reverse))
            playerStartTime = performance.now();

        // Infinite road: spawn + prune traffic using player as the "leader"
        if (!isCustomRoad()) {
            const prevBest = bestCar; bestCar = playerCar;
            spawnInfiniteTraffic();
            pruneTrailingTraffic();
            bestCar = prevBest;
        }

        for (const t of traffic) t.update(road.borders, traffic);
        if (isCustomRoad()) recycleFinishedTraffic();
        playerCar.update(road.borders, traffic);

        // Finish detection (custom track only; infinite road has no finish)
        const atFinish = isCustomRoad()
            ? road.getPathScore(playerCar.x, playerCar.y) >= road.totalLength * 0.97
            : false;

        if (atFinish && !playerCar.finishTime) {
            playerCar.finishTime = playerStartTime
                ? (performance.now() - playerStartTime) / 1000 : null;
            const isTop5 = checkPlayerTop5(playerCar);
            savePlayerScore(playerCar);
            updatePlayerHUD();
            if (isTop5) showToast("🏆 New top-5 time!");
            showFinishOverlay(playerCar.finishTime);
        }
    }

    // Camera
    focusCar = playerCar || { x: carCanvas.width / 2, y: 0 };
    camX += (focusCar.x - camX) * 0.12;
    camY += (focusCar.y - camY) * 0.12;

    // Draw
    carCtx.save();
    carCtx.translate(carCanvas.width / 2 - camX, carCanvas.height * 0.6 - camY);
    road.draw(carCtx, camY);
    for (const t of traffic) t.draw(carCtx);
    if (playerCar) playerCar.draw(carCtx, true);
    carCtx.restore();

    if (isCustomRoad()) drawMinimap();
    if (frameCount % 10 === 0) updatePlayerHUD();
    networkCtx.clearRect(0, 0, networkCanvas.width, networkCanvas.height);
    if (paused) drawPauseOverlay();
}

function animateAI(time) {
    const MAX_FRAMES = isCustomRoad() ? 3000 : Infinity;

    if (!paused) {
        // Physics
        for (let step = 0; step < SIM_STEPS; step++) {
            for (const t of traffic) t.update(road.borders, traffic);
            if (isCustomRoad()) recycleFinishedTraffic();
            for (const c of cars) {
                if (c.damaged) continue;
                c.update(road.borders, traffic);
                if (!c.finished && isCustomRoad() &&
                    road.getPathScore(c.x, c.y) >= road.totalLength * 0.95) {
                    c.finished = true;
                    c.damaged  = true;  // freeze physics at finish
                }
            }
        }
        if (!isCustomRoad()) { spawnInfiniteTraffic(); pruneTrailingTraffic(); }
    }

    // Best car selection (runs every frame, even when paused)
    bestCar = cars.reduce((b, c) => c.score > b.score ? c : b, cars[0]);

    // Cull stragglers far behind the leader
    if (bestCar.score > 1000)
        for (const c of cars)
            if (!c.damaged && bestCar.score - c.score > 1000) c.damaged = true;

    // Smooth camera target with hysteresis
    updateCameraTarget();

    // Generation end conditions (only trigger when running)
    if (!paused) {
        const allDamaged  = cars.every(c => c.damaged);
        const anyFinished = cars.some(c => c.finished);

        if (allDamaged && frameCount > 80) {
            nextGeneration();
        } else if (anyFinished) {
            showToast(`🏁 Finished! Gen ${generation} — score ${Math.round(bestCar.score)}`);
            nextGeneration();
        } else if (frameCount >= MAX_FRAMES) {
            nextGeneration();
        } else {
            if (bestCar.score > noProgressBestScr) {
                noProgressBestScr = bestCar.score;
                noProgressFrames  = 0;
            } else if (++noProgressFrames > 600) {
                nextGeneration();
            }
        }
    }

    // Draw
    carCtx.save();
    camX += (focusCar.x - camX) * 0.08;
    camY += (focusCar.y - camY) * 0.08;
    carCtx.translate(carCanvas.width / 2 - camX, carCanvas.height * 0.7 - camY);
    road.draw(carCtx, camY);
    for (const t of traffic) t.draw(carCtx);
    carCtx.globalAlpha = 0.18;
    for (const c of cars) if (c !== bestCar) c.draw(carCtx);
    carCtx.globalAlpha = 1;
    bestCar.draw(carCtx, true);
    carCtx.restore();

    drawProgressIndicator();
    if (isCustomRoad()) drawMinimap();

    if (networkVisible && bestCar.brain) {
        networkCtx.clearRect(0, 0, networkCanvas.width, networkCanvas.height);
        networkCtx.lineDashOffset = -time / 100;
        Visualizer.drawNetwork(networkCtx, bestCar.brain);
    }

    if (paused) drawPauseOverlay();
    if (frameCount % 10 === 0) updateHUD();
}

// Update which car the camera follows (with hysteresis to avoid jitter).
function updateCameraTarget() {
    if (!focusCar || focusCar.damaged) {
        const alive = cars.filter(c => !c.damaged);
        focusCar = alive.length
            ? alive.reduce((b, c) => c.score > b.score ? c : b, alive[0])
            : bestCar;
        camCandidate = null; camCandidateFrames = 0;
    } else if (bestCar === focusCar) {
        camCandidate = null; camCandidateFrames = 0;
    } else {
        if (bestCar === camCandidate) {
            if (++camCandidateFrames >= CAM_SWITCH_FRAMES) {
                focusCar = bestCar; camCandidate = null; camCandidateFrames = 0;
            }
        } else {
            camCandidate = bestCar; camCandidateFrames = 1;
        }
    }
}

// ═══════════════════════════════════════════════
//  RENDER OVERLAYS
// ═══════════════════════════════════════════════

function drawProgressIndicator() {
    if (gameMode === "player") return;
    const totalDist = isCustomRoad() ? road.totalLength : Math.max(5000, sessionBestScore * 1.05);
    const pct  = Math.min(1, bestCar.score / (totalDist || 1));
    const barH = carCanvas.height * 0.6, barW = 6;
    const bx   = carCanvas.width - 14, by = carCanvas.height * 0.2;

    carCtx.fillStyle = "#333";
    carCtx.fillRect(bx, by, barW, barH);

    const grad = carCtx.createLinearGradient(0, by + barH, 0, by);
    grad.addColorStop(0, "#00e676");
    grad.addColorStop(1, "#FFD700");
    carCtx.fillStyle = grad;
    carCtx.fillRect(bx, by + barH * (1 - pct), barW, barH * pct);

    carCtx.fillStyle = "#fff";
    carCtx.font = "bold 9px 'Segoe UI', Arial";
    carCtx.textAlign = "center";
    carCtx.fillText(Math.round(pct * 100) + "%", bx + barW / 2, by + barH + 14);
}

function drawPauseOverlay() {
    const cx = carCanvas.width / 2, cy = carCanvas.height / 2;
    const pw = 220, ph = 52, pr = 14;
    carCtx.save();
    carCtx.fillStyle = "rgba(0,0,0,0.55)";
    carCtx.beginPath();
    carCtx.roundRect(cx - pw / 2, cy - ph / 2, pw, ph, pr);
    carCtx.fill();
    carCtx.fillStyle = "#f0883e";
    carCtx.font = "bold 22px 'Segoe UI', Arial";
    carCtx.textAlign = "center"; carCtx.textBaseline = "middle";
    carCtx.fillText("⏸  PAUSED", cx, cy - 4);
    carCtx.fillStyle = "rgba(255,255,255,0.40)";
    carCtx.font = "11px 'Segoe UI', Arial";
    carCtx.fillText("Press Space or click Pause to resume", cx, cy + 16);
    carCtx.restore();
}

function drawMinimap() {
    const MSIZE = 120, PAD = 10;
    const mx = carCanvas.width - MSIZE - PAD, my = PAD;

    carCtx.fillStyle   = "rgba(0,0,0,0.65)";
    carCtx.strokeStyle = "#555"; carCtx.lineWidth = 1;
    carCtx.strokeRect(mx - 2, my - 2, MSIZE + 4, MSIZE + 4);
    carCtx.fillRect(mx - 2, my - 2, MSIZE + 4, MSIZE + 4);

    if (isCustomRoad()) {
        const pts  = road.centerPoints;
        const xs   = pts.map(p => p.x), ys = pts.map(p => p.y);
        const minX = Math.min(...xs), maxX = Math.max(...xs);
        const minY = Math.min(...ys), maxY = Math.max(...ys);
        const span  = Math.max(maxX - minX, maxY - minY, 1);
        const scale = (MSIZE - 16) / span;
        const offX  = mx + 8 + (MSIZE - 16 - (maxX - minX) * scale) / 2 - minX * scale;
        const offY  = my + 8 + (MSIZE - 16 - (maxY - minY) * scale) / 2 - minY * scale;

        carCtx.beginPath();
        carCtx.moveTo(pts[0].x * scale + offX, pts[0].y * scale + offY);
        for (let i = 1; i < pts.length; i++)
            carCtx.lineTo(pts[i].x * scale + offX, pts[i].y * scale + offY);
        carCtx.strokeStyle = "#555"; carCtx.lineWidth = 6; carCtx.stroke();
        carCtx.strokeStyle = "#aaa"; carCtx.lineWidth = 2; carCtx.stroke();

        const dot = (gameMode === "player" && playerCar) ? playerCar : bestCar;
        if (dot) {
            carCtx.fillStyle = gameMode === "player" ? "#FF6D00" : "#FFD700";
            carCtx.beginPath();
            carCtx.arc(dot.x * scale + offX, dot.y * scale + offY, 4, 0, Math.PI * 2);
            carCtx.fill();
        }
        carCtx.fillStyle = "#f44";
        for (const t of traffic) {
            carCtx.beginPath();
            carCtx.arc(t.x * scale + offX, t.y * scale + offY, 2.5, 0, Math.PI * 2);
            carCtx.fill();
        }
    } else {
        // Straight road: vertical progress bar
        const lx = mx + MSIZE * 0.3, rw = MSIZE * 0.4;
        carCtx.fillStyle = "#2a2a2a";
        carCtx.fillRect(lx, my + 6, rw, MSIZE - 12);
        carCtx.fillStyle = "#00e676";
        carCtx.fillRect(lx, my + MSIZE - 18, rw, 6);   // start marker

        const totalDist = Math.max(5000, sessionBestScore * 1.05);
        const pct  = Math.min(1, bestCar.score / (totalDist || 1));
        const dotY = my + 6 + (MSIZE - 12) * (1 - pct);
        const dotX = lx + Math.min(1, Math.max(0, (bestCar.x - road.left) / road.width)) * rw;
        carCtx.fillStyle = "#FFD700";
        carCtx.beginPath();
        carCtx.arc(dotX, dotY, 5, 0, Math.PI * 2);
        carCtx.fill();

        carCtx.fillStyle = "#f44";
        for (const t of traffic) {
            const tPct = Math.min(1, Math.max(0, (road.startY - t.y) / totalDist));
            const ty   = my + 6 + (MSIZE - 12) * (1 - tPct);
            const tx   = lx + Math.min(1, Math.max(0, (t.x - road.left) / road.width)) * rw;
            carCtx.beginPath();
            carCtx.arc(tx, ty, 2.5, 0, Math.PI * 2);
            carCtx.fill();
        }
    }

    carCtx.fillStyle = "#888"; carCtx.font = "bold 8px Arial";
    carCtx.textAlign = "center";
    carCtx.fillText("MINIMAP", mx + MSIZE / 2, my + MSIZE + 11);
}

// ═══════════════════════════════════════════════
//  HUD
// ═══════════════════════════════════════════════

function updateHUD() {
    const alive    = cars.filter(c => !c.damaged).length;
    const scores   = cars.map(c => c.score).sort((a, b) => b - a);
    const topScore = scores[0] || 0;

    setText("genNum",             generation);
    setText("carsAlive",          `${alive} / ${N}`);
    setText("currentBestScore",   Math.round(topScore));
    setText("allTimeBestScoreEl", Math.round(getCurrentBrainScore()));

    const rl = document.getElementById("recordLabel");
    if (rl) rl.textContent = isCustomRoad() ? "Best (Custom)" : "Best (Infinite)";

    const totalDist = isCustomRoad() ? road.totalLength : Math.max(5000, sessionBestScore * 1.05);
    const pct = Math.min(100, Math.round(topScore / (totalDist || 1) * 100));
    const pbEl = document.getElementById("progressBar");
    const ppEl = document.getElementById("progressPct");
    if (pbEl) pbEl.style.width = pct + "%";
    if (ppEl) ppEl.textContent  = pct + "%";

    for (let i = 0; i < 5; i++) {
        const cell = document.getElementById(`score${i}`);
        if (cell) cell.textContent = i < scores.length ? Math.round(scores[i]) : "—";
    }

    const roadTypeEl = document.getElementById("roadType");
    if (roadTypeEl) roadTypeEl.textContent = isCustomRoad() ? "Custom Track" : "Straight Road";
}

function showPlayerHUD(visible) {
    const el    = document.getElementById("playerHUD");
    const aiHUD = document.getElementById("aiHUD");
    if (el)    el.style.display    = visible ? "" : "none";
    if (aiHUD) aiHUD.style.display = visible ? "none" : "";
    const roadTypeEl = document.getElementById("roadType");
    if (roadTypeEl) roadTypeEl.textContent = visible ? "Player Mode"
        : (isCustomRoad() ? "Custom Track" : "Straight Road");
}

function updatePlayerHUD() {
    if (!playerCar) return;
    setText("playerCrashes", `Crashes: ${playerCar.crashes}`);
    const elapsed = playerStartTime
        ? ((performance.now() - playerStartTime) / 1000).toFixed(1) + "s" : "0.0s";
    setText("playerTimer", `Time: ${elapsed}`);

    if (!isCustomRoad()) {
        const dist = Math.round(Math.max(0, playerCar.startY - playerCar.y));
        const lb = document.getElementById("playerLeaderboard");
        if (lb) lb.innerHTML = `<li style="color:#aaa;font-size:13px">Distance: <span style="color:#00e676;font-weight:bold">${dist}m</span></li>`;
        return;
    }

    const scores = loadPlayerScores();
    const lb     = document.getElementById("playerLeaderboard");
    if (lb) {
        lb.innerHTML = scores.slice(0, 10).map((s, i) =>
            `<li><span class="rank ${i===0?'gold':i===1?'silver':i===2?'bronze':''}">` +
            `#${i+1}</span> ${s.time}s — ${s.crashes} crash${s.crashes!==1?'es':''}</li>`
        ).join("") || "<li style='color:#555'>No scores yet</li>";
    }
}

// ═══════════════════════════════════════════════
//  PLAYER SCORES
// ═══════════════════════════════════════════════

function checkPlayerTop5(car) {
    const sorted = loadPlayerScores()
        .filter(s => s.time !== "DNF")
        .map(s => parseFloat(s.time))
        .sort((a, b) => a - b);
    return car.finishTime != null && (sorted.length < 5 || car.finishTime < sorted[4]);
}

function savePlayerScore(car) {
    const scores = loadPlayerScores();
    scores.push({
        time:    car.finishTime ? car.finishTime.toFixed(1) : "DNF",
        crashes: car.crashes,
        date:    new Date().toLocaleDateString()
    });
    scores.sort((a, b) => {
        if (a.time === "DNF") return 1;
        if (b.time === "DNF") return -1;
        return parseFloat(a.time) - parseFloat(b.time);
    });
    localStorage.setItem("playerScores", JSON.stringify(scores.slice(0, 10)));
}

function loadPlayerScores() {
    try { return JSON.parse(localStorage.getItem("playerScores") || "[]"); }
    catch { return []; }
}

// ═══════════════════════════════════════════════
//  SAVE / DISCARD / RESET
// ═══════════════════════════════════════════════

function save() {
    if (gameMode === "player" || cars.length === 0) { showToast("Switch to AI mode to save a brain."); return; }
    const best = cars.reduce((b, c) => c.score > b.score ? c : b, cars[0]);
    if (!best.brain) { showToast("No brain to save yet."); return; }
    const currentBest = getCurrentBrainScore();
    if (best.score > currentBest) {
        saveCurrentBrain(NeuralNetwork.clone(best.brain), best.score);
        showToast(`New record: ${Math.round(best.score)} — brain saved! ✓`);
    } else {
        showToast(`Score ${Math.round(best.score)} doesn't beat record ${Math.round(currentBest)}. Not saved.`);
    }
}

function discard() {
    const mode = isCustomRoad() ? "custom track" : "infinite road";
    if (!confirm(`Discard the saved brain for ${mode} and start fresh?`)) return;
    if (isCustomRoad()) {
        localStorage.removeItem("customBrain"); localStorage.removeItem("customBrainScore");
        customBrain = null; customBrainScore = 0;
    } else {
        localStorage.removeItem("infiniteBrain"); localStorage.removeItem("infiniteBrainScore");
        infiniteBrain = null; infiniteBrainScore = 0;
    }
    generation = 1; sessionBestScore = 0;
    cars = generateCars(N, null);
    frameCount = noProgressFrames = 0; noProgressBestScr = 0;
    updateHUD();
    showToast(`Brain for ${mode} discarded — starting fresh.`);
}

function resetScores() {
    if (!confirm("Reset all saved scores? (Brains will be kept)")) return;
    localStorage.removeItem("customBrainScore");
    localStorage.removeItem("infiniteBrainScore");
    customBrainScore = infiniteBrainScore = 0;
    sessionBestScore = 0; generation = 1; generationBestScore = 0;
    updateHUD();
    showToast("All scores reset! Brains retained.");
}

function startGen1() {
    generation = 1; sessionBestScore = 0;
    cars    = generateCars(N, null);
    traffic = makeTraffic(trafficConfig, road);
    frameCount = noProgressFrames = 0; noProgressBestScr = 0;
    focusCar = cars[0];
    camX = cars[0].x; camY = cars[0].y;
    updateHUD();
    showToast("Gen 1 — fresh start (best brain still saved)");
}

// ═══════════════════════════════════════════════
//  PAUSE / NETWORK TOGGLE
// ═══════════════════════════════════════════════

function togglePause() {
    paused = !paused;
    const label = paused ? "⏸ Resume" : "⏸ Pause";
    document.querySelectorAll(".pauseBtn").forEach(b => b.textContent = label);
    if (!paused) showToast("Simulation resumed");
}

function toggleNetwork() {
    networkVisible = !networkVisible;
    const sidebar = document.getElementById("rightSidebar");
    const tab     = document.getElementById("rightTab");
    const btn     = document.getElementById("toggleNetBtn");
    if (sidebar) sidebar.classList.toggle("collapsed", !networkVisible);
    if (tab) { const a = tab.querySelector(".tab-arrow"); if (a) a.innerHTML = networkVisible ? "&#8250;" : "&#8249;"; }
    if (btn)  btn.textContent = networkVisible ? "👁 Hide Network" : "👁 Show Network";
    if (!networkVisible) networkCtx.clearRect(0, 0, networkCanvas.width, networkCanvas.height);
}

// ═══════════════════════════════════════════════
//  PLAYER MODE
// ═══════════════════════════════════════════════

function startInfinitePlayerMode() {
    if (isCustomRoad()) { showToast("Use the track editor to play on custom tracks."); return; }
    gameMode = "player";
    cars     = [];
    playerCar       = makePlayerCar(road);
    playerStartTime = null;
    traffic = []; trafficFreeLane = 1;

    const SECTION_H = 280, TRAFFIC_DEPTH = 5600;
    let lastY = road.startY;
    for (let y = road.startY - SECTION_H; y > road.startY - TRAFFIC_DEPTH; y -= SECTION_H) {
        const shift = Math.floor(Math.random() * 3) - 1;
        trafficFreeLane = Math.max(0, Math.min(road.laneCount - 1, trafficFreeLane + shift));
        const others = [0, 1, 2].filter(l => l !== trafficFreeLane);
        const used   = others.slice(0, 1 + (Math.random() < 0.5 ? 1 : 0));
        for (const lane of used)
            traffic.push(makeTrafficCar(road.getLaneCenter(lane), y, pickTrafficType(), road));
        lastY = y;
    }
    trafficFrontierY = lastY;

    camX = playerCar.x; camY = playerCar.y;
    focusCar = playerCar; bestCar = playerCar;
    frameCount = 0;
    showPlayerHUD(true);
    updatePlayerHUD();
    showToast("🎮 Infinite drive — Arrow keys / WASD to steer!");
}

function switchToAIMode() {
    hideFinishOverlay();
    if (paused) togglePause();
    initRoad(makeDefaultRoad(), "ai");
    showToast("🤖 Back to AI training.");
}

// ═══════════════════════════════════════════════
//  FINISH OVERLAY
// ═══════════════════════════════════════════════

function showFinishOverlay(timeSeconds) {
    const el = document.getElementById("finishOverlay");
    const td = document.getElementById("finishTimeDisplay");
    td.textContent = timeSeconds != null ? `⏱ ${timeSeconds.toFixed(2)}s` : "";
    el.style.display = "flex";
    if (!paused) togglePause();
}

function hideFinishOverlay() {
    document.getElementById("finishOverlay").style.display = "none";
}

function finishRestartSameMap() {
    hideFinishOverlay();
    if (paused) togglePause();
    traffic = makeTraffic(trafficConfig, road);
    playerCar = makePlayerCar(road);
    playerStartTime = null; frameCount = 0;
    updatePlayerHUD();
}

function finishOpenEditor() {
    hideFinishOverlay();
    if (paused) togglePause();
    trackEditor.show();
}

// ═══════════════════════════════════════════════
//  TOAST
// ═══════════════════════════════════════════════

function showToast(msg) {
    let t = document.getElementById("toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add("toast-show");
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove("toast-show"), 2800);
}

// ═══════════════════════════════════════════════
//  ROAD INIT (shared by track editor & mode switches)
// ═══════════════════════════════════════════════

function initRoad(newRoad, mode) {
    hideFinishOverlay();
    road = newRoad;
    generation = 1; sessionBestScore = 0;
    frameCount = noProgressFrames = 0; noProgressBestScr = 0;
    generationBestBrain = null; generationBestScore = 0;

    trafficConfig = computeTrafficConfig(road);
    traffic = makeTraffic(trafficConfig, road);
    trafficFreeLane = 1;

    if (mode === "player") {
        gameMode = "player";
        cars = []; playerCar = makePlayerCar(road); playerStartTime = null;
        bestCar = focusCar = playerCar;
        camX = playerCar.x; camY = playerCar.y;
        showPlayerHUD(true); updatePlayerHUD();
    } else {
        gameMode = "ai"; playerCar = null;
        showPlayerHUD(false);
        cars = generateCars(N, getCurrentBrain());
        bestCar = focusCar = cars[0];
        camCandidate = null; camCandidateFrames = 0;
        camX = cars[0].x; camY = cars[0].y;
        updateHUD();
    }
}

// ═══════════════════════════════════════════════
//  TRACK EDITOR
// ═══════════════════════════════════════════════

const trackEditor = new TrackEditor();

trackEditor.onApply((customRoad, laneCount, mode) => {
    initRoad(customRoad, mode);
    const msg = mode === "player"
        ? "🎮 Player mode — Arrow keys / WASD!"
        : (customBrain ? "Custom track — using saved brain!" : "Custom track — starting fresh!");
    showToast(msg);
});

trackEditor.onReset(() => {
    initRoad(makeDefaultRoad(), "ai");
    showToast("Back to straight road.");
});

// ═══════════════════════════════════════════════
//  EVENT LISTENERS
// ═══════════════════════════════════════════════

document.getElementById("editTrackBtn").addEventListener("click", () => trackEditor.show());
document.getElementById("driveBtn").addEventListener("click", startInfinitePlayerMode);
document.getElementById("saveBtn").addEventListener("click", save);
document.getElementById("discardBtn").addEventListener("click", discard);
document.getElementById("resetScoreBtn").addEventListener("click", resetScores);
document.getElementById("nextGenBtn").addEventListener("click", () => nextGeneration());
document.getElementById("startGen1Btn").addEventListener("click", startGen1);
document.getElementById("toggleNetBtn").addEventListener("click", toggleNetwork);
document.querySelectorAll(".pauseBtn").forEach(b => b.addEventListener("click", togglePause));
document.getElementById("aiModeBtn")?.addEventListener("click", switchToAIMode);

document.getElementById("loadBrainBtn")?.addEventListener("click", () => {
    const brain = getCurrentBrain();
    if (!brain) { showToast("No saved brain for this mode."); return; }
    gameMode = "ai"; playerCar = null;
    showPlayerHUD(false);
    cars = generateCars(N, brain);
    frameCount = noProgressFrames = 0; noProgressBestScr = 0;
    updateHUD();
    showToast("Saved brain loaded!");
});

document.addEventListener("keydown", e => {
    if (e.code === "Space" && e.target === document.body) { e.preventDefault(); togglePause(); }
});

// Initial HUD paint once DOM is ready
setTimeout(updateHUD, 0);

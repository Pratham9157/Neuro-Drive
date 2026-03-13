class Car {
    // Private fields for lane-changing traffic
    #laneChangeTimer    = 0;
    #laneChangeInterval = 0;
    #targetLaneX        = 0;
    #hasChangedLane     = false;  // true once the one allowed lane-change is committed
    #willChangeLane     = false;  // decided at spawn: 45% of blue cars ever change lanes
    // Anti-reward-hacking tracking (AI cars only)
    #highScore        = 0;   // max arc-length ever reached (for stagnation check)
    #stagnantSteps    = 0;   // steps since highScore last improved
    #totalReverseTime = 0;   // total steps spent reversing (lifetime limit)
    #lowSpeedFrames   = 0;   // consecutive frames at low speed (anti-camping)
    #totalFrames      = 0;   // total lifetime frames
    #trailingBudget   = 300; // frames allowed BEHIND/ALONGSIDE traffic (5 sec at 60fps)
    #passedCars       = 0;   // count of traffic cars passed (THE ONLY SCORE)
    #passedCarIds     = new Set(); // track which cars we've passed
    #carsAhead        = new Set(); // track cars currently ahead (for rear sensor detection)
    #smoothOutputs    = null; // EMA-smoothed NN outputs to prevent control thrashing
    // Path-following cursor (custom-road traffic)
    #pathIdx       = 0;
    // Perpendicular lane offset (custom-road traffic stays in its own lane)
    laneOffset     = 0;

    constructor(x, y, width, height, controlType, maxSpeed = 3) {
        this.x = x;
        this.y = y;
        this.width  = width;
        this.height = height;

        this.uid          = ++Car._uidCounter;  // stable unique id (immune to array splice)
        this.speed        = 0;
        this.acceleration = 0.2;
        this.maxSpeed     = maxSpeed;
        this.friction     = 0.05;
        this.angle        = 0;
        this.damaged      = false;

        // Expose the type so draw() and update() can branch on it
        this.controlType = controlType;

        this.useBrain = (controlType === "AI");

        // Sensor for AI and PLAYER; no sensor for traffic dummies
        if (controlType !== "DUMMY_SLOW" && controlType !== "DUMMY_FAST" && controlType !== "LANE_CHANGER") {
            this.sensor = new Sensor(this);
            if (controlType === "AI") {
                this.brain = new NeuralNetwork([this.sensor.rayCount + 1, 10, 4]);
            }
        }

        const ctrlMode = (controlType === "AI")     ? "NONE"
                       : (controlType === "PLAYER") ? "PLAYER"
                       : "DUMMY";
        this.controls = new Controls(ctrlMode);

        // Lane-changing setup
        if (controlType === "LANE_CHANGER") {
            this.#targetLaneX        = x;
            // Shorter interval (60-180 frames = 0.5-1.5 sec at 60fps×SIM_STEPS)
            this.#laneChangeInterval = 60 + Math.random() * 120;
            this.#willChangeLane     = Math.random() < 0.7;  // 70% will attempt one change
            this.road = null;
        }

        this.startY = y;
        // Player-mode extras
        this.stunTimer  = 0;
        this.crashes    = 0;
        this.finishTime = null;
    }

    // Reset path-following index (used when respawning traffic on custom tracks)
    resetPathIndex(idx = 0) {
        this.#pathIdx = idx;
    }

    // Score = OVERTAKES are king! Each overtake = 100 points
    // Distance adds tiny tiebreaker (0.1 pts per unit) for early generations
    get score() {
        // Overtakes dominate: 100 pts each. Distance is pure tiebreaker (tiny weight).
        return this.#passedCars * 100 + this.#highScore * 0.001;
    }

    update(roadBorders, traffic) {
        // ── Player stun: count down, skip physics when stunned ───────────────
        if (this.controlType === "PLAYER") {
            if (this.stunTimer > 0) {
                this.stunTimer--;
                // still update polygon so collisions are checked after stun ends
                if (!this.polygon) this.polygon = this.#createPolygon();
                return;
            }
            // Player is never permanently "damaged" — stun-and-continue model
            this.#move();
            this.polygon = this.#createPolygon();
            const hit = this.#assessDamage(roadBorders, traffic);
            if (hit) {
                this.crashes++;
                this.stunTimer = 55;   // ~0.5 sec at 60 fps (or ~0.9 at 60fps×multi-step)
                // Bounce back a little so we're no longer overlapping
                this.speed = -this.maxSpeed * 0.4;
            }
            if (this.sensor) {
                this.sensor.update(roadBorders, traffic);
            }
            return;
        }

        // ── AI / traffic ─────────────────────────────────────────────────────
        if (!this.damaged) {
            // Custom-road traffic follows the path; straight-road traffic uses lane-change AI
            if (this.road instanceof CustomRoad &&
                this.controlType !== "AI" && this.controlType !== "PLAYER") {
                this.#followCustomPath();
            } else {
                this.#handleLaneChange(traffic);
            }
            this.#trafficLookAhead(traffic);   // brake behind slower/stopped cars
            this.#move();
            this.polygon = this.#createPolygon();
            // Traffic on custom roads: NO wall collision (they follow path, minor clipping OK)
            // Traffic on straight roads: walls-only collision (no car-car)
            // AI/Player: full collision
            if (this.controlType !== "AI" && this.controlType !== "PLAYER") {
                if (this.road instanceof CustomRoad) {
                    this.damaged = false;  // Traffic on custom roads never dies from walls
                } else {
                    this.damaged = this.#assessDamage(roadBorders, traffic, true);  // wallsOnly=true
                }
            } else {
                this.damaged = this.#assessDamage(roadBorders, traffic, false);
            }
        }

        // ══════════════════════════════════════════════════════════════════════
        // ANTI-REWARD-HACKING SYSTEM (AI only)
        // Kills cars that:  1) stagnate too long  2) go too slow  3) reverse
        //                   4) live too long without exceptional progress
        // ══════════════════════════════════════════════════════════════════════
        if (this.controlType === "AI" && !this.damaged) {
            this.#totalFrames++;
            
            const liveScore = (this.road instanceof CustomRoad)
                ? this.road.getPathScore(this.x, this.y)
                : Math.max(0, this.startY - this.y);

            // Initialize highScore from spawn position on first frame
            if (this.#highScore === 0 && liveScore > 0) {
                this.#highScore = liveScore;
            }

            // ── KILL CONDITION 1: Reversing too much ──────────────────────────
            // Threshold accounts for SIM_STEPS=2 (physics ticks twice per animation frame)
            if (this.speed < -0.1) {
                this.#totalReverseTime++;
                if (this.#totalReverseTime > 120) {  // ~1s real time
                    this.damaged = true;
                    return;
                }
            }

            // ── KILL CONDITION 2: Going too slow (camping behind traffic) ─────
            const MIN_SPEED = this.maxSpeed * 0.3;
            if (this.speed < MIN_SPEED) {
                this.#lowSpeedFrames++;
                if (this.#lowSpeedFrames > 240) {  // ~2s real time
                    this.damaged = true;
                    return;
                }
            } else {
                this.#lowSpeedFrames = 0;
            }

            // ── KILL CONDITION 3: Stagnation (not making progress) ────────────
            if (liveScore > this.#highScore + 20) {
                this.#highScore     = liveScore;
                this.#stagnantSteps = 0;
            } else {
                this.#stagnantSteps++;
                if (this.#stagnantSteps > 360) {  // ~3s real time
                    this.damaged = true;
                    return;
                }
            }

            // ══════════════════════════════════════════════════════════════════
            // TRAILING BUDGET - Only drains when BEHIND or ALONGSIDE traffic
            // Being AHEAD of traffic doesn't drain budget (safe overtake zone)
            // Budget regenerates slowly when clear of all traffic
            // ══════════════════════════════════════════════════════════════════
            
            // Check if BEHIND or ALONGSIDE any traffic (within 80 units, traffic ahead of us)
            // Ignore damaged (dead/stopped) traffic — camping behind a corpse yields no benefit
            let behindTraffic = false;
            for (const t of traffic) {
                if (t.damaged) continue;  // dead traffic cannot be camped behind
                const dist = Math.hypot(this.x - t.x, this.y - t.y);
                if (dist > 100) continue;  // too far to matter
                
                // Check if traffic is ahead of us (we're behind it)
                let trafficAhead;
                if (this.road instanceof CustomRoad) {
                    // Avoid calling getPathScore for every traffic - use simple Y check as approximation
                    // More positive Y difference = traffic is generally behind on most tracks
                    trafficAhead = t.y < this.y + 40;  // rough approximation for custom roads
                } else {
                    trafficAhead = t.y < this.y;  // lower Y = ahead on straight roads
                }
                
                if (trafficAhead && dist < 80) {
                    behindTraffic = true;
                    break;
                }
            }
            
            if (behindTraffic) {
                this.#trailingBudget--;
                if (this.#trailingBudget <= 0) {
                    this.damaged = true;  // Out of trailing budget - DIE
                    return;
                }
            } else {
                // Slowly regenerate budget when NOT behind traffic (1 frame per 3 updates)
                if (this.#totalFrames % 3 === 0 && this.#trailingBudget < 300) {
                    this.#trailingBudget++;
                }
            }

            // ══════════════════════════════════════════════════════════════════
            // REAR SENSOR OVERTAKE DETECTION (optimized - uses Y for speed)
            // ══════════════════════════════════════════════════════════════════
            const REAR_SENSOR_LENGTH = 150;
            const REAR_SENSOR_WIDTH = 300;
            
            for (const t of traffic) {
                if (t.damaged) continue;  // dead traffic can't be overtaken
                const lateralDist = Math.abs(this.x - t.x);
                if (lateralDist > REAR_SENSOR_WIDTH) continue;  // skip - too far laterally
                
                // Use simple Y-based checks (works for both road types, faster)
                const yDiff = t.y - this.y;  // positive = traffic behind us
                
                // Is traffic ahead of us? (for tracking)
                if (yDiff < -20) {  // traffic is ahead (lower Y)
                    this.#carsAhead.add(t.uid);
                }
                
                // Is traffic in rear zone? (behind us, within sensor range)
                const inRearZone = yDiff > 30 && yDiff < REAR_SENSOR_LENGTH;
                
                // OVERTAKE DETECTED: Car was ahead, now in rear zone!
                if (inRearZone && this.#carsAhead.has(t.uid) && !this.#passedCarIds.has(t.uid)) {
                    this.#passedCarIds.add(t.uid);
                    this.#passedCars++;
                    this.#carsAhead.delete(t.uid);
                    // REWARD: Restore 120 frames of trailing budget (capped at 300)
                    this.#trailingBudget = Math.min(300, this.#trailingBudget + 120);
                }
            }
        }
        // Skip sensor + brain for damaged AI cars — saves 200×15 ray-casts/step
        if (this.sensor && !this.damaged) {
            this.sensor.update(roadBorders, traffic);
            const offsets = this.sensor.readings.map(s => s == null ? 0 : 1 - s.offset);
            offsets.push(this.speed / this.maxSpeed);  // speed input for the brain
            const outputs = NeuralNetwork.feedForward(offsets, this.brain);
            if (this.useBrain) {
                // Smooth outputs with EMA so rapid sensor flickers don't cause
                // the car to thrash all 4 controls every frame
                if (!this.#smoothOutputs) this.#smoothOutputs = [0, 0, 0, 0];
                const α = 0.3;  // smoothing factor (lower = smoother but slower to react)
                for (let i = 0; i < 4; i++) {
                    this.#smoothOutputs[i] += α * (outputs[i] - this.#smoothOutputs[i]);
                }
                this.controls.forward  = this.#smoothOutputs[0] > 0.5;
                this.controls.left     = this.#smoothOutputs[1] > 0.5;
                this.controls.right    = this.#smoothOutputs[2] > 0.5;
                this.controls.reverse  = this.#smoothOutputs[3] > 0.5;
            }
        }
    }

    // ── Look-ahead braking for traffic cars ────────────────────────────────
    // Scans ahead along the travel direction; if another car is close and in
    // roughly the same lane, caps this car's speed so they don't overlap.
    #trafficLookAhead(traffic) {
        if (this.controlType === "AI" || this.controlType === "PLAYER") return;

        const LOOK_DIST   = 120;   // world-units to scan ahead
        const LANE_MARGIN = this.width * 1.1;  // lateral overlap threshold

        // Forward unit vector from the car's current angle (same as #move)
        const fwdX = -Math.sin(this.angle);
        const fwdY = -Math.cos(this.angle);

        let minFwdDist = Infinity;
        let leaderSpeed = this.maxSpeed;

        for (const other of traffic) {
            if (other === this || other.damaged) continue;
            const dx = other.x - this.x;
            const dy = other.y - this.y;

            // Project onto forward / lateral axes
            const fwdDist  = dx * fwdX + dy * fwdY;   // positive = ahead
            const latDist  = Math.abs(dx * (-fwdY) + dy * fwdX);  // sideways dist

            if (fwdDist > 0 && fwdDist < LOOK_DIST && latDist < LANE_MARGIN) {
                if (fwdDist < minFwdDist) {
                    minFwdDist  = fwdDist;
                    leaderSpeed = Math.max(0, other.speed);
                }
            }
        }

        if (minFwdDist < Infinity) {
            // Scale the speed cap: tighter gap → lower cap
            const gapFraction = minFwdDist / LOOK_DIST;   // 0..1
            const safeCap = leaderSpeed + (this.maxSpeed - leaderSpeed) * gapFraction;
            if (this.speed > safeCap) {
                this.speed = safeCap;
                // Also suppress the "forward" control so #move() doesn't re-accelerate
                this.controls.forward = false;
            }
        } else {
            // Road is clear — always drive forward
            if (this.controlType !== "LANE_CHANGER") this.controls.forward = true;
        }
    }

    // ── Pure-pursuit path-following for traffic on CustomRoad ────────────────
    // Scans a small forward window of centerPoints to keep a tracked index
    // advancing, then steers toward a lookahead goal further along the path.
    #followCustomPath() {
        const road = this.road;
        if (!road || !road.centerPoints || road.centerPoints.length < 2) {
            this.controls.forward = true;
            return;
        }
        const pts = road.centerPoints;
        const n   = pts.length;

        // Advance the path index by finding the nearest point in a wider window
        // (+30 forward, -10 backward to handle curves and slight backtracking)
        const windowStart = Math.max(0, this.#pathIdx - 10);
        const windowEnd   = Math.min(n - 1, this.#pathIdx + 30);
        let minDist = Infinity;
        for (let i = windowStart; i <= windowEnd; i++) {
            const d = Math.hypot(pts[i].x - this.x, pts[i].y - this.y);
            if (d < minDist) { minDist = d; this.#pathIdx = i; }
        }

        // Walk 90 world-units further along the path as the steering goal
        const LOOKAHEAD = 90;
        let accumulated = 0;
        let targetIdx   = this.#pathIdx;
        for (let i = this.#pathIdx + 1; i < n; i++) {
            accumulated += Math.hypot(pts[i].x - pts[i-1].x, pts[i].y - pts[i-1].y);
            targetIdx = i;
            if (accumulated >= LOOKAHEAD) break;
        }

        // Offset the target point to the car's lane using the local perpendicular
        let goalX = pts[targetIdx].x;
        let goalY = pts[targetIdx].y;
        if (this.laneOffset) {
            const prev = pts[Math.max(0, targetIdx - 1)];
            const next = pts[Math.min(n - 1, targetIdx + 1)];
            const dx   = next.x - prev.x;
            const dy   = next.y - prev.y;
            const len  = Math.hypot(dx, dy) || 1;
            goalX += (-dy / len) * this.laneOffset;
            goalY += ( dx / len) * this.laneOffset;
        }

        // Car physics: angle=0 → travels in -y direction, so atan2(-dx, -dy)
        const desiredAngle = Math.atan2(-(goalX - this.x),
                                        -(goalY - this.y));
        let diff = desiredAngle - this.angle;
        while (diff >  Math.PI) diff -= 2 * Math.PI;
        while (diff < -Math.PI) diff += 2 * Math.PI;

        this.controls.forward = true;
        this.controls.left    = diff >  0.06;
        this.controls.right   = diff < -0.06;
    }

    // ── Lane-change AI for LANE_CHANGER traffic ─────────────────────────────
    #handleLaneChange(traffic = []) {
        if (this.controlType !== "LANE_CHANGER") return;
        this.controls.forward = true;

        // Cars that won't change lanes (55 %) or already did: just drive straight
        if (!this.#willChangeLane || this.#hasChangedLane) {
            this.controls.left  = false;
            this.controls.right = false;
            return;
        }

        this.#laneChangeTimer++;
        if (this.#laneChangeTimer < this.#laneChangeInterval) {
            // Not yet time to attempt — steer toward current target (spawn X)
            const diff = this.#targetLaneX - this.x;
            this.controls.right = Math.abs(diff) > 10 && diff > 0;
            this.controls.left  = Math.abs(diff) > 10 && diff < 0;
            if (Math.abs(diff) <= 10) { this.angle *= 0.82; if (Math.abs(this.angle) < 0.005) this.angle = 0; }
            return;
        }

        // Time to evaluate the one-shot lane change
        if (this.road) {
            const laneW   = this.road.width / this.road.laneCount;
            const curLane = Math.round((this.x - this.road.left - laneW / 2) / laneW);
            const clamped = Math.max(0, Math.min(this.road.laneCount - 1, curLane));

            // Adjacent lanes: one step left or right, clamped to valid range
            const adjacentLanes = [];
            if (clamped > 0)                       adjacentLanes.push(clamped - 1);
            if (clamped < this.road.laneCount - 1) adjacentLanes.push(clamped + 1);

            if (adjacentLanes.length === 0) {
                this.#hasChangedLane = true;
            } else {
                const newLane = adjacentLanes[Math.floor(Math.random() * adjacentLanes.length)];
                const targetX   = this.road.getLaneCenter(newLane);
                const SAFE_GAP  = 130;
                let   laneClear = true;
                for (const other of traffic) {
                    if (other === this) continue;
                    if (Math.abs(other.x - targetX) > laneW * 0.7) continue;
                    if (Math.abs(this.y - other.y) < SAFE_GAP) { laneClear = false; break; }
                }

                if (laneClear) {
                    this.#targetLaneX = targetX;
                }
                this.#hasChangedLane = true;
            }
        }

        // Steer toward committed target (doubled steering rate for faster lane changes)
        const diff = this.#targetLaneX - this.x;
        if (Math.abs(diff) > 10) {
            this.controls.right = diff > 0;
            this.controls.left  = diff < 0;
            // Double the turn rate during lane change
            this.angle += (diff > 0 ? -0.03 : 0.03);  // extra steering boost
            // Keep normal speed during lane change (removed slowdown)
        } else {
            this.controls.right = false;
            this.controls.left  = false;
            this.angle *= 0.82;
            if (Math.abs(this.angle) < 0.005) this.angle = 0;
        }
    }

    // ── Physics ──────────────────────────────────────────────────────────────
    #move() {
        if (this.controls.forward) this.speed += this.acceleration;
        if (this.controls.reverse) this.speed -= this.acceleration;
        this.speed = Math.min(this.speed, this.maxSpeed);
        this.speed = Math.max(this.speed, -this.maxSpeed / 2);
        if (this.speed > 0) this.speed -= this.friction;
        if (this.speed < 0) this.speed += this.friction;
        if (Math.abs(this.speed) < this.friction) this.speed = 0;

        if (this.speed !== 0) {
            const flip = this.speed > 0 ? 1 : -1;
            if (this.controls.left)  this.angle += 0.03 * flip;
            if (this.controls.right) this.angle -= 0.03 * flip;
        }
        this.x -= Math.sin(this.angle) * this.speed;
        this.y -= Math.cos(this.angle) * this.speed;
    }

    #createPolygon() {
        const pts  = [];
        const rad  = Math.hypot(this.width, this.height) / 2;
        const alpha = Math.atan2(this.width, this.height);
        pts.push({ x: this.x - Math.sin(this.angle - alpha) * rad, y: this.y - Math.cos(this.angle - alpha) * rad });
        pts.push({ x: this.x - Math.sin(this.angle + alpha) * rad, y: this.y - Math.cos(this.angle + alpha) * rad });
        pts.push({ x: this.x - Math.sin(Math.PI + this.angle - alpha) * rad, y: this.y - Math.cos(Math.PI + this.angle - alpha) * rad });
        pts.push({ x: this.x - Math.sin(Math.PI + this.angle + alpha) * rad, y: this.y - Math.cos(Math.PI + this.angle + alpha) * rad });
        return pts;
    }

    #assessDamage(roadBorders, traffic, wallsOnly = false) {
        for (const border of roadBorders) {
            if (polysIntersect(this.polygon, border)) return true;
        }
        // wallsOnly mode: traffic cars on infinite road ignore car-to-car collisions
        // This prevents pile-ups and stuck traffic that blocks the AI/player.
        if (wallsOnly) return false;
        for (const other of traffic) {
            if (other === this || !other.polygon) continue;  // skip self + uninitialised
            if (polysIntersect(this.polygon, other.polygon)) return true;
        }
        return false;
    }

    // Wall-only collision (for custom-road traffic — ignores other cars)
    #assessWallDamage(roadBorders) {
        for (const border of roadBorders) {
            if (polysIntersect(this.polygon, border)) return true;
        }
        return false;
    }

    // ── Drawing ──────────────────────────────────────────────────────────────
    draw(ctx, drawSensor = false) {
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(-this.angle);

        // Stun flash (player car): alternate opacity
        if (this.stunTimer > 0) {
            ctx.globalAlpha = (Math.floor(this.stunTimer / 4) % 2 === 0) ? 0.3 : 1.0;
        }

        this.#drawDesign(ctx);
        ctx.restore();

        if (this.sensor && drawSensor) this.sensor.draw(ctx);
    }

    #drawDesign(ctx) {
        const w = this.width, h = this.height;
        // Only AI and PLAYER cars show the grey crash appearance.
        // Traffic cars keep their normal design — they just stop moving.
        if (this.damaged &&
            (this.controlType === "AI" || this.controlType === "PLAYER")) {
            this.#drawDamaged(ctx, w, h); return;
        }
        switch (this.controlType) {
            case "AI":           this.#drawAICar(ctx, w, h);          break;
            case "PLAYER":       this.#drawPlayerCar(ctx, w, h);      break;
            case "DUMMY_SLOW":   this.#drawSlowCar(ctx, w, h);        break;
            case "DUMMY_FAST":   this.#drawFastCar(ctx, w, h);        break;
            case "LANE_CHANGER": this.#drawLaneChangerCar(ctx, w, h); break;
            default:
                ctx.fillStyle = "#888";
                this.#roundRect(ctx, -w/2, -h/2, w, h, 4);
                ctx.fill();
        }
    }

    // AI Car — black body with gold accents
    #drawAICar(ctx, w, h) {
        this.#drawWheels(ctx, w, h, "#1a1a1a");

        // Body
        ctx.fillStyle = "#111";
        this.#roundRect(ctx, -w/2, -h/2, w, h, 5);
        ctx.fill();

        // Gold body outline / trim
        ctx.strokeStyle = "#FFD700";
        ctx.lineWidth = 1.5;
        this.#roundRect(ctx, -w/2, -h/2, w, h, 5);
        ctx.stroke();

        // Gold center stripe
        ctx.fillStyle = "#FFD700";
        ctx.fillRect(-1.5, -h/2 + 4, 3, h - 8);

        // Front windshield (tinted dark-blue)
        ctx.fillStyle = "#1a3a5a";
        this.#roundRect(ctx, -w/2 + 5, -h/2 + 6, w - 10, h * 0.28, 3);
        ctx.fill();

        // Rear window
        ctx.fillStyle = "#1a3a5a";
        this.#roundRect(ctx, -w/2 + 6, h/2 - h * 0.28 - 4, w - 12, h * 0.24, 3);
        ctx.fill();

        // Headlights (gold)
        ctx.fillStyle = "#FFD700";
        ctx.beginPath(); ctx.arc(-w/2 + 4, -h/2 + 4, 3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc( w/2 - 4, -h/2 + 4, 3, 0, Math.PI * 2); ctx.fill();

        // Tail lights (red)
        ctx.fillStyle = "#FF2222";
        ctx.fillRect(-w/2 + 3, h/2 - 6, 6, 3);
        ctx.fillRect( w/2 - 9, h/2 - 6, 6, 3);
    }

    // Player car — vibrant orange/white sporty look
    #drawPlayerCar(ctx, w, h) {
        this.#drawWheels(ctx, w, h, "#222");

        // Main body — bright orange
        ctx.fillStyle = "#FF6D00";
        this.#roundRect(ctx, -w/2, -h/2, w, h, 5);
        ctx.fill();

        // White body outline
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.5;
        this.#roundRect(ctx, -w/2, -h/2, w, h, 5);
        ctx.stroke();

        // White roof stripe
        ctx.fillStyle = "#fff";
        ctx.fillRect(-w/2 + 5, -h/2 + 8, w - 10, h * 0.28);

        // Front windshield tint
        ctx.fillStyle = "rgba(0,30,80,0.6)";
        this.#roundRect(ctx, -w/2 + 6, -h/2 + 6, w - 12, h * 0.26, 3);
        ctx.fill();

        // Headlights
        ctx.fillStyle = "#ffffaa";
        ctx.beginPath(); ctx.arc(-w/2 + 4, -h/2 + 4, 3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc( w/2 - 4, -h/2 + 4, 3, 0, Math.PI * 2); ctx.fill();

        // Tail lights
        ctx.fillStyle = "#FF1111";
        ctx.fillRect(-w/2 + 3, h/2 - 6, 6, 3);
        ctx.fillRect( w/2 - 9, h/2 - 6, 6, 3);

        // "P" label so it's obvious which car is you
        ctx.fillStyle = "#fff";
        ctx.font = `bold ${Math.round(h*0.22)}px Arial`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("P", 0, h * 0.18);
    }

    // Traffic: slow — boxy green car
    #drawSlowCar(ctx, w, h) {
        this.#drawWheels(ctx, w, h, "#1a4a1a");

        // Body (wider, boxy)
        ctx.fillStyle = "#2E7D32";
        this.#roundRect(ctx, -w/2, -h/2, w, h, 3);
        ctx.fill();
        ctx.strokeStyle = "#1B5E20";
        ctx.lineWidth = 1;
        this.#roundRect(ctx, -w/2, -h/2, w, h, 3);
        ctx.stroke();

        // Large windshields
        ctx.fillStyle = "#A5D6A7";
        this.#roundRect(ctx, -w/2 + 4, -h/2 + 5, w - 8, h * 0.3, 2);
        ctx.fill();
        ctx.fillStyle = "#A5D6A7";
        this.#roundRect(ctx, -w/2 + 4, h/2 - h * 0.3 - 4, w - 8, h * 0.26, 2);
        ctx.fill();

        // Headlights
        ctx.fillStyle = "#CCFFCC";
        ctx.fillRect(-w/2 + 2, -h/2 + 2, 7, 4);
        ctx.fillRect( w/2 - 9, -h/2 + 2, 7, 4);

        // Taillights
        ctx.fillStyle = "#FF6600";
        ctx.fillRect(-w/2 + 2, h/2 - 5, 7, 3);
        ctx.fillRect( w/2 - 9, h/2 - 5, 7, 3);
    }

    // Traffic: fast — sleek red sports car
    #drawFastCar(ctx, w, h) {
        this.#drawWheels(ctx, w, h, "#1a1a1a");

        // Sporty body – slightly wider at the nose
        ctx.fillStyle = "#C62828";
        this.#roundRect(ctx, -w/2, -h/2, w, h, 6);
        ctx.fill();
        ctx.strokeStyle = "#B71C1C";
        ctx.lineWidth = 1;
        this.#roundRect(ctx, -w/2, -h/2, w, h, 6);
        ctx.stroke();

        // Dark cabin
        ctx.fillStyle = "#1a1a2e";
        this.#roundRect(ctx, -w/2 + 6, -h/2 + 8, w - 12, h * 0.4, 4);
        ctx.fill();

        // Racing stripe
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(-2, -h/2 + 2, 4, h * 0.4);

        // Headlights
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath(); ctx.arc(-w/2 + 5, -h/2 + 6, 4, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc( w/2 - 5, -h/2 + 6, 4, 0, Math.PI * 2); ctx.fill();

        // Taillights
        ctx.fillStyle = "#FF0000";
        ctx.beginPath(); ctx.arc(-w/2 + 5, h/2 - 5, 3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc( w/2 - 5, h/2 - 5, 3, 0, Math.PI * 2); ctx.fill();
    }

    // Traffic: lane-changer — blue mid-size SUV
    #drawLaneChangerCar(ctx, w, h) {
        this.#drawWheels(ctx, w, h, "#1a1a4a");

        // Body
        ctx.fillStyle = "#1565C0";
        this.#roundRect(ctx, -w/2, -h/2, w, h, 4);
        ctx.fill();
        ctx.strokeStyle = "#0D47A1";
        ctx.lineWidth = 1;
        this.#roundRect(ctx, -w/2, -h/2, w, h, 4);
        ctx.stroke();

        // SUV-style tall windows
        ctx.fillStyle = "#5C9EE8";
        this.#roundRect(ctx, -w/2 + 5, -h/2 + 7, w - 10, h * 0.35, 3);
        ctx.fill();
        ctx.fillStyle = "#5C9EE8";
        this.#roundRect(ctx, -w/2 + 5, h/2 - h * 0.35 - 5, w - 10, h * 0.3, 3);
        ctx.fill();

        // Headlights
        ctx.fillStyle = "#E3F2FD";
        ctx.fillRect(-w/2 + 3, -h/2 + 3, 7, 4);
        ctx.fillRect( w/2 - 10, -h/2 + 3, 7, 4);

        // Blinker lights (orange — because it's a lane changer!)
        ctx.fillStyle = "#FFA000";
        ctx.fillRect(-w/2 + 2, h/2 - 6, 8, 3);
        ctx.fillRect( w/2 - 10, h/2 - 6, 8, 3);
    }

    // Damaged state (any type)
    #drawDamaged(ctx, w, h) {
        ctx.fillStyle = "#555";
        this.#roundRect(ctx, -w/2, -h/2, w, h, 4);
        ctx.fill();
        ctx.strokeStyle = "#888";
        ctx.lineWidth = 1;
        ctx.stroke();
        // Cracks
        ctx.strokeStyle = "#222";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-w/3, -h/3); ctx.lineTo(w/4, h/4);
        ctx.moveTo( w/3, -h/4); ctx.lineTo(-w/5, h/3);
        ctx.stroke();
    }

    // Shared wheel helper
    #drawWheels(ctx, w, h, color = "#1a1a1a") {
        const ww = 5, wh = 12;
        ctx.fillStyle = color;
        // Front-left
        ctx.fillRect(-w/2 - ww/2, -h*0.3 - wh/2, ww, wh);
        // Front-right
        ctx.fillRect( w/2 - ww/2,  -h*0.3 - wh/2, ww, wh);
        // Rear-left
        ctx.fillRect(-w/2 - ww/2,   h*0.1 - wh/2, ww, wh);
        // Rear-right
        ctx.fillRect( w/2 - ww/2,   h*0.1 - wh/2, ww, wh);
    }

    // Cross-browser rounded rectangle (no ctx.roundRect needed)
    #roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.arcTo(x + w, y,     x + w, y + r,     r);
        ctx.lineTo(x + w, y + h - r);
        ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
        ctx.lineTo(x + r, y + h);
        ctx.arcTo(x,     y + h, x,     y + h - r, r);
        ctx.lineTo(x, y + r);
        ctx.arcTo(x,     y,     x + r, y,         r);
        ctx.closePath();
    }
}
Car._uidCounter = 0;  // static unique-id counter — every Car gets a stable uid at construction
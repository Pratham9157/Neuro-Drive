// ─────────────────────────────────────────────────────────────────────────────
// Road — infinite straight road (no top/bottom caps)
// ─────────────────────────────────────────────────────────────────────────────
class Road {
    constructor(x, width, laneCount = 3) {
        this.x         = x;
        this.width     = width;
        this.laneCount = laneCount;

        this.left  = x - width / 2;
        this.right = x + width / 2;

        // Cars spawn here (y decreases upward = forward travel)
        this.startY = 100;

        // Very long wall segments — effectively infinite for sensor/collision
        const INF = 1_000_000;
        this.borders = [
            [{ x: this.left,  y: -INF }, { x: this.left,  y: INF }],   // left wall
            [{ x: this.right, y: -INF }, { x: this.right, y: INF }]    // right wall
        ];
    }

    getLaneCenter(laneIndex) {
        const laneWidth = this.width / this.laneCount;
        return this.left + laneWidth / 2 + Math.min(laneIndex, this.laneCount - 1) * laneWidth;
    }

    // cameraY — world-space Y of the viewport centre (bestCar.y)
    draw(ctx, cameraY = 0) {
        const viewH     = 1100;   // half-height of area to draw (beyond screen edges)
        const drawTop   = cameraY - viewH;
        const drawBot   = cameraY + viewH;

        // ── Road surface ──────────────────────────────────────────────────────
        ctx.fillStyle = "#2a2a2a";
        ctx.fillRect(this.left, drawTop, this.width, drawBot - drawTop);

        // ── Edge rumble strips — tiled via modulo ────────────────────────────
        const stripeH = 60;
        const period  = stripeH * 2;
        // align to the infinite grid
        const firstStripe = Math.floor(drawTop / period) * period;
        for (let y = firstStripe; y < drawBot; y += period) {
            ctx.fillStyle = "#cc0000";
            ctx.fillRect(this.left,      y,           8, stripeH);
            ctx.fillRect(this.right - 8, y,           8, stripeH);
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(this.left,      y + stripeH, 8, stripeH);
            ctx.fillRect(this.right - 8, y + stripeH, 8, stripeH);
        }

        // ── Lane dividers (dashed white) ──────────────────────────────────────
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#ffffff";
        ctx.setLineDash([30, 20]);
        for (let i = 1; i < this.laneCount; i++) {
            const x = lerp(this.left, this.right, i / this.laneCount);
            ctx.beginPath();
            ctx.moveTo(x, drawTop);
            ctx.lineTo(x, drawBot);
            ctx.stroke();
        }
        ctx.setLineDash([]);

        // ── Hard walls ────────────────────────────────────────────────────────
        ctx.lineWidth = 5;
        ctx.strokeStyle = "#ffffff";
        ctx.beginPath(); ctx.moveTo(this.left,  drawTop); ctx.lineTo(this.left,  drawBot); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(this.right, drawTop); ctx.lineTo(this.right, drawBot); ctx.stroke();

        // ── Start line ────────────────────────────────────────────────────────
        this.#drawCheckerLine(ctx, this.startY, "#00e676");
        ctx.font = "bold 18px 'Segoe UI', Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillStyle = "#00e676";
        ctx.fillText("START", this.x, this.startY + 6);

        // ── Distance markers every 500 units ──────────────────────────────────
        const interval    = 500;
        const firstMarker = Math.ceil(drawTop / interval) * interval;
        ctx.font = "bold 13px monospace";
        for (let my = firstMarker; my <= drawBot; my += interval) {
            if (my >= this.startY - 20 && my <= this.startY + 20) continue; // near start
            const dist = Math.round(Math.abs(this.startY - my));
            // faint horizontal rule
            ctx.strokeStyle = "rgba(255,255,255,0.08)";
            ctx.lineWidth   = 1;
            ctx.setLineDash([6, 8]);
            ctx.beginPath(); ctx.moveTo(this.left, my); ctx.lineTo(this.right, my); ctx.stroke();
            ctx.setLineDash([]);
            // label
            ctx.fillStyle   = "rgba(255,255,255,0.30)";
            ctx.textAlign   = "right";
            ctx.textBaseline = "middle";
            ctx.fillText(`${dist}m`, this.right - 14, my);
        }
    }

    #drawCheckerLine(ctx, y, accent) {
        const tileW = (this.right - this.left) / 10;
        for (let i = 0; i < 10; i++) {
            ctx.fillStyle = (i % 2 === 0) ? "#ffffff" : "#000000";
            ctx.fillRect(this.left + i * tileW, y - 6, tileW, 12);
        }
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(this.left,  y);
        ctx.lineTo(this.right, y);
        ctx.stroke();
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// CustomRoad — road defined by a freehand-drawn center path
// ─────────────────────────────────────────────────────────────────────────────
class CustomRoad {
    constructor(centerPoints, roadWidth, laneCount = 2) {
        this.centerPoints = centerPoints;
        this.width        = roadWidth;
        this.laneCount    = laneCount;
        this.halfWidth    = roadWidth / 2;

        const { left, right } = computeRoadBorders(centerPoints, this.halfWidth);
        this.leftPts  = left;
        this.rightPts = right;

        // Build sensor-compatible segment arrays from both borders
        this.borders = [
            ...borderPointsToSegments(left),
            ...borderPointsToSegments(right)
        ];

        // Track extents
        const ys = centerPoints.map(p => p.y);
        this.top    = Math.min(...ys);
        this.bottom = Math.max(...ys);

        // First drawn point = START, last drawn point = FINISH.
        this._startPt  = centerPoints[0];
        this._finishPt = centerPoints[centerPoints.length - 1];
        this.startY    = this._startPt.y;
        this.finishY   = this._finishPt.y;
        this.x         = this._startPt.x;

        // ── Find the path index closest to 40 units ahead (our actual spawn point) ──
        const SPAWN_FORWARD = 40;
        let accumulated = 0;
        let spawnIdx = 0;
        for (let i = 1; i < centerPoints.length; i++) {
            accumulated += Math.hypot(
                centerPoints[i].x - centerPoints[i-1].x,
                centerPoints[i].y - centerPoints[i-1].y
            );
            spawnIdx = i;
            if (accumulated >= SPAWN_FORWARD) break;
        }

        // ── Calculate direction at the spawn point (NOT at point 0) ──────────
        const prevIdx = Math.max(0, spawnIdx - 2);
        const nextIdx = Math.min(centerPoints.length - 1, spawnIdx + 2);
        const tdx = centerPoints[nextIdx].x - centerPoints[prevIdx].x;
        const tdy = centerPoints[nextIdx].y - centerPoints[prevIdx].y;
        const tlen = Math.hypot(tdx, tdy) || 1;
        this._fwdX  =  tdx / tlen;
        this._fwdY  =  tdy / tlen;
        this._perpX = -tdy / tlen;
        this._perpY =  tdx / tlen;
        this.startAngle = Math.atan2(-this._fwdX, -this._fwdY);
        this._spawnPt = centerPoints[spawnIdx];

        // ── End-cap walls ────────────────────────────────────────────────────
        // Back wall uses first segment direction so it connects properly to left[0]/right[0]
        const p0 = centerPoints[0];
        const p1 = centerPoints[Math.min(1, centerPoints.length - 1)];
        const startDx = p1.x - p0.x, startDy = p1.y - p0.y;
        const startLen = Math.hypot(startDx, startDy) || 1;
        const startFwdX = startDx / startLen, startFwdY = startDy / startLen;
        const startPerpX = -startDy / startLen, startPerpY = startDx / startLen;

        const SETBACK = 30;
        const wc = { x: p0.x - startFwdX * SETBACK, y: p0.y - startFwdY * SETBACK };
        const startWallL = { x: wc.x + startPerpX * this.halfWidth, y: wc.y + startPerpY * this.halfWidth };
        const startWallR = { x: wc.x - startPerpX * this.halfWidth, y: wc.y - startPerpY * this.halfWidth };
        this.borders.push([ startWallL, startWallR ]);

        // Connect left[0] and right[0] to the back wall corners
        this.borders.push([ left[0],  startWallL ]);
        this.borders.push([ right[0], startWallR ]);

        this._buildArcs();
    }

    /** Pre-compute cumulative arc-lengths for each center point. */
    _buildArcs() {
        this._arcs = [0];
        for (let i = 1; i < this.centerPoints.length; i++) {
            const dx = this.centerPoints[i].x - this.centerPoints[i-1].x;
            const dy = this.centerPoints[i].y - this.centerPoints[i-1].y;
            this._arcs.push(this._arcs[i-1] + Math.hypot(dx, dy));
        }
        this.totalLength = this._arcs[this._arcs.length - 1] || 1;
        
        // ══════════════════════════════════════════════════════════════════════
        // SPATIAL GRID for O(1) point lookups (fixes lag in custom track mode)
        // ══════════════════════════════════════════════════════════════════════
        this._gridCellSize = 50;  // 50 unit cells
        this._grid = new Map();
        
        for (let i = 0; i < this.centerPoints.length; i++) {
            const p = this.centerPoints[i];
            const cellX = Math.floor(p.x / this._gridCellSize);
            const cellY = Math.floor(p.y / this._gridCellSize);
            const key = `${cellX},${cellY}`;
            if (!this._grid.has(key)) this._grid.set(key, []);
            this._grid.get(key).push(i);
        }
    }

    /**
     * Return how far along the path (in arc-length units) the nearest
     * center-point to (x, y) sits — used as the car's "score".
     * The returned value is measured FROM the start point so it grows
     * as the car advances toward the finish.
     * OPTIMIZED: Uses spatial grid for O(1) average lookups instead of O(n).
     */
    getPathScore(x, y) {
        const cellX = Math.floor(x / this._gridCellSize);
        const cellY = Math.floor(y / this._gridCellSize);
        
        // Search in 3x3 neighborhood of cells
        let minDist = Infinity, minIdx = 0;
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                const key = `${cellX + dx},${cellY + dy}`;
                const indices = this._grid.get(key);
                if (!indices) continue;
                for (const i of indices) {
                    const p = this.centerPoints[i];
                    const d = Math.hypot(p.x - x, p.y - y);
                    if (d < minDist) { minDist = d; minIdx = i; }
                }
            }
        }
        
        // Fallback to linear search if nothing found (shouldn't happen on-road)
        if (minDist === Infinity) {
            for (let i = 0; i < this.centerPoints.length; i++) {
                const d = Math.hypot(this.centerPoints[i].x - x, this.centerPoints[i].y - y);
                if (d < minDist) { minDist = d; minIdx = i; }
            }
        }
        
        return this._arcs[minIdx];
    }

    getLaneCenter(laneIndex) {
        // Kept for compatibility; for custom roads prefer getStartPosition().
        return this.getStartPosition(laneIndex).x;
    }

    /**
     * Returns the {x, y} world spawn position for a car in the given lane,
     * offset perpendicular to the travel direction at the spawn point.
     * Lane 0 = leftmost (from the driver's perspective), lane N-1 = rightmost.
     */
    getStartPosition(laneIndex) {
        const laneWidth = this.width / this.laneCount;
        // offset from centre:  half_road - half_lane - lane_index * lane_width
        const offset = this.halfWidth - laneWidth / 2 - laneIndex * laneWidth;
        // Use _spawnPt (the point ~40 units along the path) with direction at that point
        return {
            x: this._spawnPt.x + this._perpX * offset,
            y: this._spawnPt.y + this._perpY * offset
        };
    }

    draw(ctx) {
        const lp = this.leftPts, rp = this.rightPts;
        if (lp.length < 2) return;

        // ── Road surface ──────────────────────────────────────────────────────
        ctx.beginPath();
        ctx.moveTo(lp[0].x, lp[0].y);
        for (let i = 1; i < lp.length; i++) ctx.lineTo(lp[i].x, lp[i].y);
        for (let i = rp.length - 1; i >= 0; i--) ctx.lineTo(rp[i].x, rp[i].y);
        ctx.closePath();
        ctx.fillStyle = "#2a2a2a";
        ctx.fill();

        // ── Lane dividers (one line per internal boundary) ─────────────────
        // For N lanes there are (N-1) dividers at fractions 1/N, 2/N … (N-1)/N
        // across the road width.  The perpendicular offset from the center is
        //   halfWidth * (1 − 2 × i/N)
        // which is exactly what computeRoadBorders returns as its "left" array.
        if (this.laneCount > 1) {
            ctx.lineWidth = 3;
            ctx.strokeStyle = "#ffffff";
            ctx.setLineDash([25, 18]);
            for (let i = 1; i < this.laneCount; i++) {
                const divOffset = this.halfWidth * (1 - 2 * i / this.laneCount);
                const { left: div } = computeRoadBorders(this.centerPoints, divOffset);
                ctx.beginPath();
                ctx.moveTo(div[0].x, div[0].y);
                for (let k = 1; k < div.length; k++) ctx.lineTo(div[k].x, div[k].y);
                ctx.stroke();
            }
            ctx.setLineDash([]);
        }

        // ── Road borders ──────────────────────────────────────────────────────
        const drawBorder = pts => {
            ctx.lineWidth = 4;
            ctx.strokeStyle = "#ffffff";
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
            ctx.stroke();
        };
        drawBorder(lp);
        drawBorder(rp);

        // ── Finish & Start markings ────────────────────────────────────────────
        this.#drawLineAtPoint(ctx, this._finishPt, this.centerPoints, "#FFD700", "FINISH");
        this.#drawLineAtPoint(ctx, this._startPt,  this.centerPoints, "#00e676", "START");
    }

    #drawLineAtPoint(ctx, pt, path, color, label) {
        // Find direction at this point in the path
        const idx = path.indexOf(pt);
        let dx, dy;
        if (idx > 0 && idx < path.length - 1) {
            dx = path[idx + 1].x - path[idx - 1].x;
            dy = path[idx + 1].y - path[idx - 1].y;
        } else if (idx === 0) {
            dx = path[1].x - path[0].x;
            dy = path[1].y - path[0].y;
        } else {
            dx = path[idx].x - path[idx - 1].x;
            dy = path[idx].y - path[idx - 1].y;
        }
        const len = Math.hypot(dx, dy) || 1;
        const px = -dy / len, py = dx / len;  // perpendicular

        const half = this.halfWidth;
        ctx.strokeStyle = color;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(pt.x + px * half, pt.y + py * half);
        ctx.lineTo(pt.x - px * half, pt.y - py * half);
        ctx.stroke();

        ctx.fillStyle = color;
        ctx.font = "bold 16px 'Segoe UI', Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, pt.x, pt.y - 16);
    }
}
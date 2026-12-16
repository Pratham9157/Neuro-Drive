function lerp(A, B, t) {
    return A + (B - A) * t;
}

function getIntersection(A, B, C, D) {
    const tTop = (D.x - C.x) * (A.y - C.y) - (D.y - C.y) * (A.x - C.x);
    const uTop = (B.x - A.x) * (A.y - C.y) - (B.y - A.y) * (A.x - C.x);
    const bottom = (D.y - C.y) * (B.x - A.x) - (D.x - C.x) * (B.y - A.y);
    if (bottom !== 0) {
        const t = tTop / bottom;
        const u = uTop / bottom;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
            return { x: lerp(A.x, B.x, t), y: lerp(A.y, B.y, t), offset: t };
        }
    }
    return null;
}

function polysIntersect(poly1, poly2) {
    for (let i = 0; i < poly1.length; i++) {
        for (let j = 0; j < poly2.length; j++) {
            const touch = getIntersection(
                poly1[i], poly1[(i + 1) % poly1.length],
                poly2[j], poly2[(j + 1) % poly2.length]
            );
            if (touch) return true;
        }
    }
    return false;
}

// ── Path utilities for custom track editor ──────────────────────────────────

function downsamplePath(points, minDist = 8) {
    if (points.length < 2) return points;
    const result = [points[0]];
    for (let i = 1; i < points.length; i++) {
        const prev = result[result.length - 1];
        if (Math.hypot(points[i].x - prev.x, points[i].y - prev.y) >= minDist) {
            result.push(points[i]);
        }
    }
    const last = points[points.length - 1];
    if (result[result.length - 1] !== last) result.push(last);
    return result;
}

function smoothPath(points, iterations = 6) {
    let pts = [...points];
    for (let iter = 0; iter < iterations; iter++) {
        const s = [pts[0]];
        for (let i = 1; i < pts.length - 1; i++) {
            s.push({
                x: (pts[i - 1].x + pts[i].x * 2 + pts[i + 1].x) / 4,
                y: (pts[i - 1].y + pts[i].y * 2 + pts[i + 1].y) / 4
            });
        }
        s.push(pts[pts.length - 1]);
        pts = s;
    }
    return pts;
}

/**
 * Resamples a polyline so every point is separated by exactly `spacing` units
 * of arc-length.  Called before smoothPath so that dense clusters at sharp
 * corners don't survive into the border-normal calculation and fold back on
 * themselves, causing road-surface overlap.
 */
function resamplePath(pts, spacing = 10) {
    if (pts.length < 2) return pts;
    const result = [{ x: pts[0].x, y: pts[0].y }];
    let carry = 0;          // leftover distance from the previous segment
    for (let i = 1; i < pts.length; i++) {
        const dx  = pts[i].x - pts[i - 1].x;
        const dy  = pts[i].y - pts[i - 1].y;
        const seg = Math.hypot(dx, dy);
        if (seg === 0) continue;
        let t = (spacing - carry) / seg;
        while (t <= 1.0) {
            result.push({ x: pts[i - 1].x + dx * t, y: pts[i - 1].y + dy * t });
            t += spacing / seg;
        }
        carry = (1.0 - (t - spacing / seg)) * seg;
    }
    // Always end exactly on the last input point
    const last = pts[pts.length - 1];
    const tail = result[result.length - 1];
    if (Math.hypot(last.x - tail.x, last.y - tail.y) > spacing * 0.5) {
        result.push({ x: last.x, y: last.y });
    } else {
        result[result.length - 1] = { x: last.x, y: last.y };
    }
    return result;
}

// Computes {left:[{x,y}], right:[{x,y}]} border point arrays from a center path.
function computeRoadBorders(centerPoints, halfWidth) {
    const left = [], right = [];
    const n = centerPoints.length;
    for (let i = 0; i < n; i++) {
        let dx, dy;
        if (i === 0) {
            dx = centerPoints[1].x - centerPoints[0].x;
            dy = centerPoints[1].y - centerPoints[0].y;
        } else if (i === n - 1) {
            dx = centerPoints[n - 1].x - centerPoints[n - 2].x;
            dy = centerPoints[n - 1].y - centerPoints[n - 2].y;
        } else {
            dx = centerPoints[i + 1].x - centerPoints[i - 1].x;
            dy = centerPoints[i + 1].y - centerPoints[i - 1].y;
        }
        const len = Math.hypot(dx, dy) || 1;
        const px = -dy / len;  // perpendicular left
        const py = dx / len;
        left.push({ x: centerPoints[i].x + px * halfWidth, y: centerPoints[i].y + py * halfWidth });
        right.push({ x: centerPoints[i].x - px * halfWidth, y: centerPoints[i].y - py * halfWidth });
    }
    return { left, right };
}

// Converts an ordered border point array into an array of line segments [[A,B], ...]
function borderPointsToSegments(pts) {
    const segs = [];
    for (let i = 0; i < pts.length - 1; i++) {
        segs.push([pts[i], pts[i + 1]]);
    }
    return segs;
}

/**
 * Returns true if any two non-adjacent segments of the path cross each other.
 * Used by TrackEditor to reject self-intersecting tracks.
 */
function pathSelfIntersects(pts) {
    const n = pts.length;
    for (let i = 0; i < n - 1; i++) {
        for (let j = i + 2; j < n - 1; j++) {
            // Skip the wrap-around pair that shares no vertex but are neighbours
            if (i === 0 && j === n - 2) continue;
            if (getIntersection(pts[i], pts[i+1], pts[j], pts[j+1])) return true;
        }
    }
    return false;
}

/**
 * Check if a track's road surface overlaps itself (borders crossing).
 * This catches tight curves where the road edges fold back on themselves
 * even if the centerline doesn't self-intersect.
 * @param {Array} centerPts - The smoothed center path
 * @param {number} halfWidth - Half the road width
 * @returns {boolean} true if borders overlap
 */
function trackBordersOverlap(centerPts, halfWidth) {
    const { left, right } = computeRoadBorders(centerPts, halfWidth);
    
    // Check if left border crosses itself
    if (pathSelfIntersects(left)) return true;
    // Check if right border crosses itself
    if (pathSelfIntersects(right)) return true;
    
    // Check if left and right borders cross each other (excluding nearby segments)
    const MIN_SEGMENT_GAP = 8;  // Don't check segments that are close along the path
    for (let i = 0; i < left.length - 1; i++) {
        for (let j = 0; j < right.length - 1; j++) {
            // Skip segments that are near each other along the path
            if (Math.abs(i - j) < MIN_SEGMENT_GAP) continue;
            if (getIntersection(left[i], left[i+1], right[j], right[j+1])) return true;
        }
    }
    return false;
}

function getRGBA(value) {
    const alpha = Math.abs(value);
    const R = value < 0 ? 0 : 255;
    const G = R;
    const B = value > 0 ? 0 : 255;
    return `rgba(${R},${G},${B},${alpha})`;
}
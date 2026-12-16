/**
 * Tracks. Every track is a closed loop sampled at even spacing, so laps, the
 * endless highway and hand-drawn circuits all share the same code.
 *
 * Coordinates are metres. A position can be described either as (x, y) or in
 * road space as (s, d): s = distance along the centre line, d = sideways offset,
 * positive to the driver's right. Progress and overtakes are always measured
 * in s, never in screen direction.
 */
NR.define(function (NR) {
    const SPACING = 5;
    NR.ROAD = { half: 7.5, lanes: 3, laneWidth: 4.2 };

    function catmull(points) {
        const n = points.length, out = [];
        for (let i = 0; i < n; i++) {
            const p0 = points[(i - 1 + n) % n], p1 = points[i], p2 = points[(i + 1) % n], p3 = points[(i + 2) % n];
            const steps = Math.max(4, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 2));
            for (let k = 0; k < steps; k++) {
                const t = k / steps, t2 = t * t, t3 = t2 * t, v = [0, 0];
                for (let c = 0; c < 2; c++)
                    v[c] = 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 +
                        (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3);
                out.push(v);
            }
        }
        return out;
    }

    function resampleClosed(pts, spacing) {
        const n = pts.length, acc = [0];
        for (let i = 0; i < n; i++) {
            const a = pts[i], b = pts[(i + 1) % n];
            acc.push(acc[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
        }
        const total = acc[n], m = Math.max(8, Math.round(total / spacing)), out = [];
        for (let k = 0, j = 0; k < m; k++) {
            const t = k / m * total;
            while (acc[j + 1] < t) j++;
            const f = (t - acc[j]) / (acc[j + 1] - acc[j] || 1), a = pts[j], b = pts[(j + 1) % n];
            out.push([NR.lerp(a[0], b[0], f), NR.lerp(a[1], b[1], f)]);
        }
        return out;
    }

    function smoothClosed(pts, rounds) {
        for (let r = 0; r < rounds; r++) {
            const n = pts.length;
            pts = pts.map((p, i) => {
                const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
                return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
            });
        }
        return pts;
    }

    class Track {
        constructor(def) {
            Object.assign(this, { id: def.id, name: def.name, kind: def.kind || "circuit", blurb: def.blurb || "", def });
            this.half = NR.ROAD.half;
            let pts = def.smooth === false ? def.points : catmull(def.points);
            pts = resampleClosed(resampleClosed(pts, SPACING), SPACING);
            const n = this.n = pts.length;
            const F = () => new Float64Array(n);
            Object.assign(this, { x: F(), y: F(), tx: F(), ty: F(), curv: F(), lx: F(), ly: F(), rx: F(), ry: F(), seg: F(), s: new Float64Array(n + 1) });
            for (let i = 0; i < n; i++) { this.x[i] = pts[i][0]; this.y[i] = pts[i][1]; }
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (let i = 0; i < n; i++) {
                const a = (i - 1 + n) % n, b = (i + 1) % n;
                const dx = this.x[b] - this.x[a], dy = this.y[b] - this.y[a], l = Math.hypot(dx, dy) || 1;
                this.tx[i] = dx / l; this.ty[i] = dy / l;
                this.seg[i] = Math.hypot(this.x[b] - this.x[i], this.y[b] - this.y[i]);
                this.s[i + 1] = this.s[i] + this.seg[i];
                this.rx[i] = this.x[i] - this.ty[i] * this.half; this.ry[i] = this.y[i] + this.tx[i] * this.half;
                this.lx[i] = this.x[i] + this.ty[i] * this.half; this.ly[i] = this.y[i] - this.tx[i] * this.half;
                minX = Math.min(minX, this.x[i]); maxX = Math.max(maxX, this.x[i]);
                minY = Math.min(minY, this.y[i]); maxY = Math.max(maxY, this.y[i]);
            }
            this.length = this.s[n];
            this.bounds = { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, size: Math.max(maxX - minX, maxY - minY) };
            for (let i = 0; i < n; i++) {
                const b = (i + 1) % n;
                this.curv[i] = NR.wrapAngle(Math.atan2(this.ty[b], this.tx[b]) - Math.atan2(this.ty[i], this.tx[i])) / this.seg[i];
            }
        }

        wrap(s) { s %= this.length; return s < 0 ? s + this.length : s; }

        /** Signed shortest distance from a to b around the loop. */
        delta(a, b) {
            const L = this.length;
            let d = (b - a) % L;
            if (d > L / 2) d -= L; else if (d < -L / 2) d += L;
            return d;
        }

        indexAt(s) {
            s = this.wrap(s);
            let i = Math.min(this.n - 1, Math.floor(s / this.length * this.n));
            while (this.s[i] > s) i--;
            while (this.s[i + 1] <= s && i < this.n - 1) i++;
            return i;
        }

        /** Road space to world space. */
        at(s, d, out = {}) {
            s = this.wrap(s);
            const i = this.indexAt(s), j = (i + 1) % this.n, f = (s - this.s[i]) / this.seg[i];
            let tx = NR.lerp(this.tx[i], this.tx[j], f), ty = NR.lerp(this.ty[i], this.ty[j], f);
            const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
            out.x = NR.lerp(this.x[i], this.x[j], f) - ty * d;
            out.y = NR.lerp(this.y[i], this.y[j], f) + tx * d;
            out.a = Math.atan2(ty, tx); out.i = i;
            return out;
        }

        /**
         * World space to road space. Walks from the last known index (o.idx), so
         * it costs a few operations and cannot jump to a neighbouring stretch.
         */
        project(x, y, o) {
            const n = this.n;
            let i = o.idx, best = (this.x[i] - x) ** 2 + (this.y[i] - y) ** 2;
            for (let guard = 0; guard < n; guard++) {
                const f = (i + 1) % n, b = (i - 1 + n) % n;
                const df = (this.x[f] - x) ** 2 + (this.y[f] - y) ** 2, db = (this.x[b] - x) ** 2 + (this.y[b] - y) ** 2;
                if (df < best && df <= db) { best = df; i = f; }
                else if (db < best) { best = db; i = b; }
                else break;
            }
            const dx = x - this.x[i], dy = y - this.y[i];
            o.idx = i;
            o.s = this.wrap(this.s[i] + dx * this.tx[i] + dy * this.ty[i]);
            o.d = -dx * this.ty[i] + dy * this.tx[i];
            return o;
        }

        nearestIndex(x, y) {
            let b = 0, bd = Infinity;
            for (let i = 0; i < this.n; i++) {
                const d = (this.x[i] - x) ** 2 + (this.y[i] - y) ** 2;
                if (d < bd) { bd = d; b = i; }
            }
            return b;
        }

        laneOffset(lane) { return (lane - (NR.ROAD.lanes - 1) / 2) * NR.ROAD.laneWidth; }

        /**
         * Distance from (x, y) along unit direction (ux, uy) to the first wall.
         * The road is a corridor, so walking outwards segment by segment and
         * stopping at the first hit is enough; no full scan of the borders.
         */
        castWalls(x, y, ux, uy, idx, range) {
            const n = this.n, fwd = ux * this.tx[idx] + uy * this.ty[idx] >= 0 ? 1 : -1;
            const steps = Math.ceil((range + 15) / SPACING) + 2;
            let best = range, foundAt = -1;
            let i = (idx - 2 * fwd + n * 2) % n;
            for (let k = 0; k < steps; k++) {
                const j = (i + fwd + n) % n;
                let t = raySeg(x, y, ux, uy, this.lx[i], this.ly[i], this.lx[j], this.ly[j]);
                if (t < best) { best = t; if (foundAt < 0) foundAt = k; }
                t = raySeg(x, y, ux, uy, this.rx[i], this.ry[i], this.rx[j], this.ry[j]);
                if (t < best) { best = t; if (foundAt < 0) foundAt = k; }
                if (foundAt >= 0 && k > foundAt + 1) break;
                i = j;
            }
            return best;
        }
    }

    function raySeg(x, y, ux, uy, ax, ay, bx, by) {
        const ex = bx - ax, ey = by - ay, den = ux * ey - uy * ex;
        if (den === 0) return Infinity;
        const px = ax - x, py = ay - y;
        const t = (px * ey - py * ex) / den;
        if (t < 0) return Infinity;
        const u = (px * uy - py * ux) / den;
        return u >= -1e-9 && u <= 1 + 1e-9 ? t : Infinity;
    }

    /**
     * Returns null when a loop is drivable, or { message, x, y } for the first
     * problem. Checks bend radius, then that no two stretches of road touch.
     */
    NR.checkTrack = function (t) {
        if (t.length < 500) return { message: "Too short. Draw a bigger loop.", x: t.x[0], y: t.y[0] };
        for (let i = 0; i < t.n; i++)
            if (Math.abs(t.curv[i]) > 1 / (t.half + 4)) return { message: "This bend is too tight. Make it wider.", x: t.x[i], y: t.y[i] };
        const clear = t.half * 2 + 5, skip = Math.ceil(clear * 2.2 / SPACING);
        for (let i = 0; i < t.n; i++)
            for (let j = i + skip; j < t.n; j++) {
                if (t.n - (j - i) < skip) continue;
                if ((t.x[i] - t.x[j]) ** 2 + (t.y[i] - t.y[j]) ** 2 < clear * clear)
                    return { message: "The road runs into itself here.", x: t.x[i], y: t.y[i] };
            }
        return null;
    };

    /** Turns freehand points (metres) into a track definition. */
    NR.trackFromDrawing = function (points, meta = {}) {
        let pts = smoothClosed(resampleClosed(points, SPACING), 30);
        for (let r = 0; r < 40; r++) {            // ease out bends that are slightly too tight
            const t = new Track({ points: pts, smooth: false });
            let tight = false;
            for (let i = 0; i < t.n; i++) if (Math.abs(t.curv[i]) > 1 / (t.half + 7)) { tight = true; break; }
            if (!tight) break;
            pts = smoothClosed(resampleClosed(pts, SPACING), 10);
        }
        pts = pts.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
        return Object.assign({ id: "custom", name: "My Track", kind: "circuit", smooth: false, points: pts }, meta);
    };

    /** Random circuit: a wobbly circle, re-rolled until it is drivable. */
    NR.randomTrack = function (seed) {
        for (let attempt = 0; ; attempt++) {
            const r = NR.rng(seed + attempt * 7919), pts = [], k = 10 + r.int(5), base = r.range(230, 320);
            const sx = r.range(1, 1.45);
            for (let i = 0; i < k; i++) {
                const a = (i + r.range(-0.25, 0.25)) / k * Math.PI * 2, rad = base * r.range(0.45, 1.3);
                pts.push([Math.cos(a) * rad * sx, Math.sin(a) * rad]);
            }
            const def = NR.trackFromDrawing(catmull(pts), { id: "random-" + seed, name: "Random #" + seed });
            if (!NR.checkTrack(new Track(def))) return def;
        }
    };

    function highwayPoints() {
        const pts = [];
        for (let i = 0; i < 48; i++) {
            const a = i / 48 * Math.PI * 2;
            const rad = 1250 + 130 * Math.sin(3 * a + 1) + 60 * Math.sin(7 * a) + 22 * Math.sin(13 * a + 2);
            pts.push([Math.cos(a) * rad * 1.15, Math.sin(a) * rad]);
        }
        return pts;
    }

    NR.TRACKS = [
        { id: "highway", name: "Skyline Expressway", kind: "highway", blurb: "Three lanes of traffic, no finish line", points: highwayPoints() },
        {
            id: "harbour", name: "Harbour Ring", blurb: "Fast, flowing, good for a first brain",
            points: [[-330, 60], [-300, -110], [-170, -190], [0, -170], [130, -205], [290, -180], [350, -50], [300, 80], [180, 110], [90, 60], [-10, 70], [-80, 150], [-210, 180]]
        },
        {
            id: "serpent", name: "Serpent Pass", blurb: "Tight, technical, punishes late braking",
            points: [[-330, 150], [-340, 0], [-300, -140], [-220, -180], [-150, -120], [-140, 0], [-80, 60], [-20, 0], [-20, -130], [50, -190], [120, -130], [120, -10], [180, 50], [250, 0], [280, -100], [350, -110], [385, -20], [360, 110], [270, 175], [60, 180], [-160, 195]]
        },
        {
            id: "velocity", name: "Velocity Park", blurb: "Long straights into heavy braking zones",
            points: [[-480, 60], [-400, 130], [-150, 130], [150, 130], [380, 135], [470, 80], [440, 0], [340, -15], [270, -60], [300, -150], [240, -215], [130, -190], [60, -110], [-60, -80], [-200, -110], [-340, -100], [-450, -40]]
        }
    ];
    NR.Track = Track;
});

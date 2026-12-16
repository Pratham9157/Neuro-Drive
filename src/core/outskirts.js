/**
 * East of the old town: a river, four bridges, a street along the far bank,
 * and a mountain. One road goes up it: through a tunnel, round the hairpins,
 * to a hill station that is a single loop. Added to a City while it is being
 * built, after the old town's own lanes, so those keep their numbers.
 *
 * Driving stays flat, (x, y) as everywhere else. Height only matters for
 * drawing: ground(x, y) is the road's, terrain(x, y) is the mountain's.
 */
NR.define(function (NR) {
    const G = NR.CITY, DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]], STEP = 2, CELL = 16;
    const smooth = (a, b, v) => { const t = NR.clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

    /** A lane that bends: a chain of points one step apart, with a safe speed for each. Answers to the same questions as a straight Piece. */
    class Bend {
        constructor(pts, side, k, k2) {
            const raw = pts.map(p => ({ x: p.x - Math.sin(p.a) * side, y: p.y + Math.cos(p.a) * side, a: p.a }));
            let len = 0; const at = [0];
            for (let i = 1; i < raw.length; i++) at.push(len += Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y));
            const n = this.n = Math.round(len), P = this.P = new Float64Array((n + 1) * 3);
            this.step = len / n;
            for (let i = 0, j = 0; i <= n; i++) {
                const s = Math.min(len, i * this.step); while (j < raw.length - 2 && at[j + 1] < s) j++;
                const t = (s - at[j]) / (at[j + 1] - at[j]), a = raw[j], b = raw[j + 1];
                P.set([NR.lerp(a.x, b.x, t), NR.lerp(a.y, b.y, t), NR.lerp(a.a, b.a, t)], i * 3);
            }
            // As fast as each bend allows, slowing down in good time for the next one.
            const v = this.v = new Float64Array(n + 1);
            for (let i = n; i >= 0; i--) {
                const a = Math.max(0, i - 3), b = Math.min(n, i + 3), turn = Math.abs(P[b * 3 + 2] - P[a * 3 + 2]) / ((b - a) * this.step);
                v[i] = Math.min(20, Math.sqrt(3 / Math.max(1e-3, turn)), i < n ? Math.sqrt(v[i + 1] ** 2 + 3 * this.step) : 20);
            }
            Object.assign(this, { x: P[0], y: P[1], k, k2, len, turn: 0, r: 0, a: k * Math.PI / 2, ux: DIR[k][0], uy: DIR[k][1], bent: true });
            this.box = [Infinity, Infinity, -Infinity, -Infinity];
            for (let i = 0; i <= n; i++) { const b = this.box, x = P[i * 3], y = P[i * 3 + 1]; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
        }
        at(s, out = {}) {
            const f = NR.clamp(s / this.step, 0, this.n), i = Math.min(this.n - 1, Math.floor(f)), t = f - i, P = this.P, o = i * 3;
            out.x = NR.lerp(P[o], P[o + 3], t); out.y = NR.lerp(P[o + 1], P[o + 4], t); out.a = NR.lerp(P[o + 2], P[o + 5], t);
            return out;
        }
        pace(s) { return this.v[NR.clamp(Math.round(s / this.step), 0, this.n)]; }
        project(x, y) {
            const b = this.box;
            if (x < b[0] - 30 || y < b[1] - 30 || x > b[2] + 30 || y > b[3] + 30) return { s: 0, dist: 1e6, a: this.a };
            let best = 0, d = Infinity; const P = this.P, look = (i, q = Math.hypot(P[i * 3] - x, P[i * 3 + 1] - y)) => { if (q < d) { d = q; best = i; } };
            for (let i = 0; i <= this.n; i += 8) look(i);
            for (let i = Math.max(0, best - 8), e = Math.min(this.n, best + 8); i <= e; i++) look(i);
            return { s: best * this.step, dist: d, a: P[best * 3 + 2] };
        }
    }

    /** Points every STEP metres along straights [metres] and turns [radius, quarter turns], right positive. */
    function trace(x, y, a, parts) {
        const out = [{ x, y, a, s: 0 }];
        let s = 0;
        for (const [m, turns] of parts) {
            const len = turns ? Math.abs(turns) * Math.PI / 2 * m : m, n = Math.ceil(len / STEP), side = Math.sign(turns || 0), x0 = x, y0 = y, a0 = a;
            for (let i = 1; i <= n; i++) {
                const d = len * i / n, t = turns ? d / m : 0, f = turns ? m * Math.sin(t) : d, o = turns ? m * (1 - Math.cos(t)) * side : 0;
                a = a0 + t * side; x = x0 + Math.cos(a0) * f - Math.sin(a0) * o; y = y0 + Math.sin(a0) * f + Math.cos(a0) * o;
                out.push({ x, y, a, s: s + d });
            }
            s += len;
        }
        return out;
    }

    NR.outskirts = function (city) {
        const { nodes, lanes, rows, cols, bounds: B, nx } = city, X = cols[nx - 1].v, E = X + 150, at = (i, j) => nodes[j * nx + i], Y = j => rows[j].v;
        cols.push({ v: E, name: "Riverside Ave" });
        city.river = { x0: B.x1 + 2, x1: E - 14, mid: (B.x1 + E - 12) / 2 };
        const add = (i, j, x, y, wild) => { const n = { id: nodes.length, x, y, i, j, arms: [-1, -1, -1, -1], ways: 0, signal: false, lit: false, wild, off: ((i + j) * 8.5) % G.cycle, out: [null, null, null, null] }; nodes.push(n); return n; };
        const lane = (l, a, b, k, k2, more) => {
            Object.assign(l, { id: lanes.length, from: a, to: b, stopS: l.len - (G.stop - G.box), axis: k2 % 2, ...more });
            lanes.push(l); a.out[k] = l;
            if (a.arms[k] < 0) { a.arms[k] = b.id; a.ways++; }
        };
        /** Both lanes of a straight street, from a towards direction k. */
        const street = (a, b, k, more) => { for (const [p, q, d] of [[a, b, k], [b, a, (k + 2) % 4]]) { const [ux, uy] = DIR[d]; lane(new NR.Piece(p.x + ux * G.box - uy * G.lane, p.y + uy * G.box + ux * G.lane, d, Math.hypot(b.x - a.x, b.y - a.y) - G.box * 2), p, q, d, d, more); } };

        // ── Bridges and the far bank ──────────────────────────────────────────
        const J = [1, 3, 4, 5], last = J.length - 1, bank = J.map(j => add(nx, j, E, Y(j)));
        city.bridges = J.map((j, n) => ({ kind: ["stone", "arch", "suspension", "draw"][n], name: ["Old Stone Bridge", "Iron Bridge", "Red Bridge", "Harbour Bridge"][n], y: Y(j), x0: B.x1, x1: E - 12, high: [5.2, 5, 5.4, 5.2][n] }));
        city.bridges.forEach((b, n) => street(at(nx - 1, J[n]), bank[n], 0, { name: b.name, bridge: b, through: true }));
        for (let n = 0; n < last; n++) street(bank[n], bank[n + 1], 1, { name: "Riverside Ave" });

        // ── The bridge that opens ─────────────────────────────────────────────
        {
            const b = city.bridges[last], mid = (b.x0 + b.x1) / 2, gates = [b.x0 + 22, b.x1 - 22], LANE = 8;   // hinge: from the middle of the river to where each half turns
            for (const l of lanes) if (l.bridge === b) l.gate = Math.abs((l.k === 0 ? gates[0] : gates[1]) - l.x) - 1.6;
            // The ship comes up on the right, turns round in the basin above the bridge, and leaves on the other side.
            const round = r => { const t = Math.acos((2 * r + LANE * 2) / (4 * r)) / (Math.PI / 2); return [[r, t], [r, -2 - 2 * t], [r, t]]; };
            const y0 = b.y + 200, y1 = b.y - 32, run = y0 - y1, path = trace(mid + LANE, y0, -Math.PI / 2, [[run], ...round(14), [run], ...round(60)]), lap = path[path.length - 1].s, turn = path.findIndex(p => p.s > run + 1 && Math.abs(p.x - mid + LANE) < 0.05 && Math.sin(p.a) > 0.999), s2 = path[turn].s;
            const even = Array.from({ length: Math.round(lap) + 1 }, (_, i) => { const s = i / Math.round(lap) * lap; let k = 0; while (k < path.length - 2 && path[k + 1].s < s) k++; const p = path[k], q = path[k + 1], t = (s - p.s) / (q.s - p.s); return { x: NR.lerp(p.x, q.x, t), y: NR.lerp(p.y, q.y, t), a: NR.lerp(p.a, q.a, t) }; });
            city.draw = { bridge: b, y: b.y, mid, hinge: 20, gates, path: even, lap, basin: [run - 2, s2 - 1], holds: [y0 - b.y - 29, s2 - 1], clears: [y0 - b.y + 27, s2 + 62] };
        }

        // ── The mountain road ─────────────────────────────────────────────────
        const y5 = Y(5), IN = 84, OUT = 284;
        const climb = trace(E, y5, 0, [[OUT + 20], [48, -2], [150], [24, 2], [160], [24, -2], [134], [30, 1], [44]]), end = climb[climb.length - 1], LAP = end.s;
        let h = 0;
        climb.forEach((p, i) => {                                  // gentle in the tunnel, steep after it, level again at the top
            if (i) { const s = p.s; h += (0.03 * smooth(IN - 20, IN + 20, s) + 0.082 * smooth(OUT, OUT + 50, s)) * (1 - smooth(LAP - 60, LAP - 12, s)) * (s - climb[i - 1].s); }
            p.h = h;
        });
        const top = add(nx + 1, 5, end.x, end.y, true), loop = trace(end.x, end.y, -Math.PI / 2, [[88], [22, 1], [76], [22, 1], [66], [22, 1], [98]]);
        for (const p of loop) p.h = h;
        city.summit = { x: top.x, y: top.y, h, node: top };
        city.roads = [{ id: 0, pts: climb, half: 4.9, wall: 6.1, tunnel: [IN, OUT] }, { id: 1, pts: loop, half: 7, wall: 10.4 }];
        const cut = pts => pts.filter(p => p.s >= G.box - 0.01 && p.s <= pts[pts.length - 1].s - G.box + 0.01), back = pts => pts.map(p => ({ ...p, a: p.a + Math.PI })).reverse();
        // Lanes start exactly at the edge of their junction.
        const edge = pts => { const c = cut(pts), a = pts[0], b = pts[pts.length - 1]; const put = (p, s) => ({ x: p.x + Math.cos(p.a) * s, y: p.y + Math.sin(p.a) * s, a: p.a }); return [put(a, G.box), ...c.filter(p => p.s > G.box + 0.5 && p.s < b.s - G.box - 0.5), put(b, -G.box)]; };
        const up = edge(climb), round = edge(loop), hill = { hill: true, wild: true };
        lane(new Bend(up, G.lane, 0, 3), bank[last], top, 0, 3, { name: "Summit Road", through: true, ...hill });
        lane(new Bend(back(up), G.lane, 1, 2), top, bank[last], 1, 2, { name: "Summit Road", through: true, ...hill });
        lane(new Bend(round, G.lane, 3, 2), top, top, 3, 2, { name: "Hilltop Lane", ...hill });
        lane(new Bend(back(round), G.lane, 0, 1), top, top, 0, 1, { name: "Hilltop Lane", ...hill });
        // What stands around the loop. view/mountain.js builds them; taxi stops are named after the nearest.
        const spot = (id, name, x, y, turn, size) => ({ id, name, x: top.x + x, y: top.y + y, turn, size });
        city.station = [spot("hotel", "the Grand Hotel", 58, -138, 0, 26), spot("cable", "the cable car", -23, -22, 1, 10), spot("view", "the viewpoint", -20, -66, 1, 8), spot("cafe", "the Cloud Café", 144, -78, -1, 13), spot("chapel", "the chapel", 58, -56, 0, 24), spot("chalets", "the chalets", 76, 24, 2, 14)];

        // ── Finding the road under a car ──────────────────────────────────────
        const cells = city.roadCells = new Map(), key = (x, y) => Math.floor(x / CELL) * 8192 + Math.floor(y / CELL);
        for (const r of city.roads) r.pts.forEach((p, i) => { const k = key(p.x, p.y); if (!cells.has(k)) cells.set(k, []); cells.get(k).push([r, i]); });
        /** The nearest point of one mountain road, or of either: { road, s, h, d }, with d to the right of its centre line. Null if none is near. */
        city.roadAt = function (x, y, only) {
            let best = null, v = Infinity;
            for (let a = -CELL; a <= CELL; a += CELL) for (let b = -CELL; b <= CELL; b += CELL) for (const e of cells.get(key(x + a, y + b)) || []) {
                if (only && e[0] !== only) continue;
                const p = e[0].pts[e[1]], q = (p.x - x) ** 2 + (p.y - y) ** 2; if (q < v) { v = q; best = e; }
            }
            if (!best) return null;
            const [road, i] = best, pts = road.pts, p = pts[i], f = (x - p.x) * Math.cos(p.a) + (y - p.y) * Math.sin(p.a), d = (y - p.y) * Math.cos(p.a) - (x - p.x) * Math.sin(p.a), o = pts[NR.clamp(i + Math.sign(f), 0, pts.length - 1)];
            // On the inside of a bend the points sit closer together. Allowing for that keeps height and slope from jumping as a car passes each one.
            const gap = Math.abs(o.s - p.s), t = o === p ? 0 : NR.clamp(Math.abs(f) / (gap * Math.max(0.2, 1 - d * (o.a - p.a) / (o.s - p.s))), 0, 1);
            return { road, s: NR.lerp(p.s, o.s, t), h: NR.lerp(p.h, o.h, t), a: NR.lerp(p.a, o.a, t), d, past: o === p ? Math.abs(f) : 0 };
        };
        city.deck = (b, x) => b.high * Math.sin(NR.clamp((x - b.x0) / (b.x1 - b.x0), 0, 1) * Math.PI) ** 1.3;
        city.ground = function (x, y) {
            if (x <= B.x1) return 0;
            if (x < E - 12) { for (const b of city.bridges) if (Math.abs(y - b.y) < 14) return city.deck(b, x); return 0; }
            if (x < E + 12) return 0;
            const r = city.roadAt(x, y); return r ? r.h : city.terrain(x, y);
        };
        city.inTunnel = (x, y) => Math.abs(y - y5) < 9 && x > E + IN && x < E + OUT;
        city.tunnel = { x0: E + IN, x1: E + OUT, y: y5 };
        /** Is a car over the edge of the mountain road? Returns a hit like NR.boxHit, pointing at the barrier. */
        city.offRoad = function (c) {
            if (c.x < E + 12.5) return null;
            let best = null;
            for (const road of city.roads) {
                const q = city.roadAt(c.x, c.y, road); if (!q || q.past > 10.6) continue;   // a road does not go on beyond its end
                const rel = c.a - q.a, over = Math.abs(q.d) + Math.abs(Math.sin(rel)) * c.length / 2 + Math.abs(Math.cos(rel)) * c.width / 2 - road.wall, side = Math.sign(q.d) || 1;
                if (over <= 0) return null;
                if (!best || over < best.depth) best = { depth: over, nx: -Math.sin(q.a) * side, ny: Math.cos(q.a) * side };
            }
            return best;
        };

        // ── The shape of the mountain ─────────────────────────────────────────
        const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
        const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j); return NR.lerp(NR.lerp(hash(i, j), hash(i + 1, j), u), NR.lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v); };
        const hump = (x, y, cx, cy, rx, ry) => Math.exp(-((x - cx) ** 2 / (2 * rx * rx) + (y - cy) ** 2 / (2 * ry * ry)));
        const TX = top.x, TY = top.y, guide = [];
        for (const r of city.roads) r.pts.forEach((p, i) => {
            if (i % 3) return;
            const deep = r.tunnel ? Math.min(p.s - IN, OUT - p.s) : -1;   // above the tunnel the ground must clear its roof
            if (deep > -1 && deep < 7) return;
            guide.push([p.x, p.y, deep > 0 ? p.h + 12 + Math.min(24, deep * 0.5) : p.h, r.half + 3.4]);
        });
        for (const q of city.station) guide.push([q.x, q.y, h, q.size]);   // level ground to build on
        city.peak = { x: TX + 262, y: TY - 70, h: 205 };
        city.hillBox = { x0: E + 34, y0: TY - 420, x1: E + 900, y1: y5 + 130 };
        city.terrain = function (x, y) {
            const b = city.hillBox;
            if (x < b.x0 || y < b.y0 || x > b.x1 || y > b.y1) return -4;
            const rough = noise(x / 62, y / 62) * 0.6 + noise(x / 27 + 9, y / 27) * 0.28 + noise(x / 11, y / 11 + 5) * 0.12 - 0.45;
            let base = 205 * hump(x, y, city.peak.x, city.peak.y, 105, 95) + 70 * hump(x, y, TX + 90, TY + 90, 130, 150) + 62 * hump(x, y, TX + 150, TY - 230, 150, 90) + 80 * hump(x, y, TX + 400, TY + 70, 130, 130);
            base = base * (0.9 + rough * 0.5) + rough * 22;
            const rim = Math.min(smooth(b.x0 + 6, b.x0 + 70, x), smooth(b.x1, b.x1 - 170, x), smooth(b.y0, b.y0 + 140, y), smooth(b.y1, b.y1 - 60, y));
            base = NR.lerp(-5, base, rim);
            let near = Infinity, sum = 0, w = 0;
            for (const [gx, gy, gh, half] of guide) {
                const d = Math.sqrt((gx - x) ** 2 + (gy - y) ** 2) - half;
                if (d > 130) continue;
                if (d < near) near = d;
                const q = 1 / Math.max(0.4, d) ** 3; sum += gh * q; w += q;
            }
            if (near === Infinity) return base;
            const own = 1 / 34 ** 3 * rim + 1e-7; // the mountain's own shape takes over away from the road
            const v = (sum + (base + rough * 8 * smooth(4, 30, near)) * own * 3) / (w + own * 3) - 0.35 * (1 - smooth(0, 6, near));
            let out = NR.lerp(-5, v, Math.max(rim, 1 - smooth(0, 9, near)));
            // At each end of the tunnel the ground drops straight down behind the stone front: hill on one side of it, open road on the other.
            const q = Math.abs(y - y5);
            if (q < 26) for (const [x0, dir] of [[E + IN, -1], [E + OUT, 1]]) {
                const o = (x - x0) * dir; if (o < -16 || o > 30) continue;
                const w = 1 - smooth(14, 26, q), g = mouth(x, o, dir);
                if (o > 0) out = NR.lerp(out, Math.min(out, g - 0.35 + Math.max(0, q - 8.5) * 0.45 + smooth(6, 30, o) * 30), w);
                else out = NR.lerp(out, NR.clamp(out, g + 10.6 - Math.max(0, q - 9) * 0.75, g + 11 - Math.max(0, q - 9) * 0.6 - o * 1.4), w);
            }
            return out;
        };
        const mouth = (x, o, dir) => { const p = city.roadAt(o > 0 ? x : dir > 0 ? E + OUT : E + IN, y5, city.roads[0]); return p ? p.h : 0; };

        // ── Walls ─────────────────────────────────────────────────────────────
        const S = city.solids, wide = (x0, y0, x1, y1) => S.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, a: 0, w: x1 - x0, h: y1 - y0 });
        S.splice(S.findIndex(b => b.x - b.w / 2 === B.x1), 1);     // the old town's eastern edge gives way to the river
        const W = 12, far = E - W - 1.5;
        const shore = B.x1 + 1.5; wide(shore, B.y0 - 40, E + 60, Y(1) - W); for (let n = 0; n < last; n++) wide(shore, Y(J[n]) + W, far, Y(J[n + 1]) - W); wide(B.x1 + 40, y5 + W, E + 12, y5 + 60);
        wide(E + W, Y(1) - 40, E + 60, y5 - W); for (const s of [-1, 1]) { const a = y5 + s * 6.1, b = y5 + s * 14; wide(E + W, Math.min(a, b), E + W + 1.4, Math.max(a, b)); }   // either side of the mountain road
        for (const s of [-1, 1]) wide(Math.min(TX + s * 6.2, TX + s * 14), TY + 10.8, Math.max(TX + s * 6.2, TX + s * 14), TY + 12.2);   // and of its top end
        city.kerb = { x0: E - W, x1: E + W, y0: Y(1) - W, y1: y5 + W };
    };
});

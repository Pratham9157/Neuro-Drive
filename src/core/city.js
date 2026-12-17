/**
 * The city map: a street grid with some blocks merged, lanes, turns, traffic
 * signals, pavements, and route planning. Right-hand traffic, one lane each
 * way with parking at the kerb. Directions are 0 east, 1 south, 2 west,
 * 3 north; turning right adds one. Nothing here moves: see citysim.js.
 */
NR.define(function (NR) {
    // half: centre line to kerb. The rest are distances from a junction's centre: where turns begin, the stop line, where people wait.
    const G = NR.CITY = { half: 7, lane: 2.3, walk: 5, box: 9, stop: 12.4, corner: 9.5, limit: 13.9, cycle: 30, green: 11, amber: 2.5 };
    const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]], QX = [1, -1, -1, 1], QY = [1, 1, -1, -1];
    const STREETS = ["Turing", "Lovelace", "Hopper", "Shannon", "Hinton", "Franklin"], AVENUES = ["Ada", "Babbage", "Curie", "Darwin", "Euler", "Faraday", "Gauss", "Hypatia"];

    // The sights. `cell` is the grid cell whose whole block the sight replaces; the others say where they stand. `high` is how tall they are.
    const SIGHTS = [
        { id: "fountain", name: "Neural Fountain", about: "A brain made of light, turning over the water.", high: 24 },
        { id: "wheel", name: "The Big Wheel", about: "Sixteen cabins, one sea view.", high: 58, sea: 96 },
        { id: "lighthouse", name: "South Pier Lighthouse", about: "It has guided ships home since before the robots.", high: 34, sea: -300 },
        { id: "ship", name: "The Tall Ship", about: "Three masts, and no autopilot at all.", high: 30, sea: -118 },
        { id: "palms", name: "Palm House", about: "A glass jungle in the middle of the park.", high: 17 },
        { id: "clock", name: "Lovelace Clock Tower", about: "It always shows the right time. Check it against the top of your screen.", high: 46, cell: [3, 0] },
        { id: "stadium", name: "Gradient Stadium", about: "Home of the Descenders. They always go down in the end.", high: 26, cell: [5, 3] },
        { id: "rocket", name: "Rocket Museum", about: "The real thing, never launched. Yet.", high: 52, cell: [5, 0] },
        { id: "observatory", name: "Star Observatory", about: "The dome follows the stars all night.", high: 25, cell: [1, 0] },
        { id: "robot", name: "The First Robot", about: "Forty metres of bronze, and it waves at everyone.", high: 40, cell: [6, 2] },
        { id: "museum", name: "City Museum", about: "The first neural network is in here, on paper.", high: 24, cell: [1, 2] },
        { id: "windmill", name: "Old Windmill", about: "Older than every street around it.", high: 34, cell: [0, 3] },
        { id: "temple", name: "Lantern Temple", about: "Five roofs, and a lantern on every corner.", high: 35, cell: [1, 4] },
        { id: "balloons", name: "Balloon Field", about: "They go up, they come down, nobody is in a hurry.", high: 34, cell: [5, 4] },
        { id: "monster", name: "Monster Lookout", about: "Something lives in this river. Keep watching the water.", high: 12, east: true },
        { id: "summit", name: "Summit Viewpoint", about: "The whole city, from a hundred metres up.", high: 20, east: true }
    ];

    /** A stretch of lane: straight, or a quarter circle (turn = 1 right, -1 left). */
    class Piece {
        constructor(x, y, k, len, turn = 0, r = 0) { Object.assign(this, { x, y, k, k2: k, len, turn, r, a: k * Math.PI / 2, ux: DIR[k][0], uy: DIR[k][1] }); }
        at(s, out = {}) {
            const { ux, uy, turn, r } = this;
            if (!turn) { out.x = this.x + ux * s; out.y = this.y + uy * s; out.a = this.a; return out; }
            const t = s / r, f = r * Math.sin(t), side = r * (1 - Math.cos(t)) * turn;
            out.x = this.x + ux * f - uy * side; out.y = this.y + uy * f + ux * side; out.a = this.a + t * turn;
            return out;
        }
        pace() { return 20; }
        /** The nearest point on a straight piece. */
        project(x, y) { const dx = x - this.x, dy = y - this.y, s = NR.clamp(dx * this.ux + dy * this.uy, 0, this.len); return { s, dist: Math.hypot(dx - this.ux * s, dy - this.uy * s), a: this.a }; }
    }
    NR.Piece = Piece;

    class City {
        /** east: with the river and the mountain (outskirts.js). The driving school teaches and tests in the old town alone. */
        constructor(seed = 7, { east = true } = {}) {
            const r = NR.rng(seed), nx = this.nx = 8, ny = this.ny = 6, cw = nx - 1;
            const line = (n, names, kind) => {
                const p = [0];
                for (let i = 1; i < n; i++) p.push(p[i - 1] + Math.round(r.range(86, 126)));
                return p.map((v, i) => ({ v: v - p[n - 1] / 2, name: `${names[i]} ${kind}` }));
            };
            this.cols = line(nx, AVENUES, "Ave"); this.rows = line(ny, STREETS, "St");
            const xs = this.cols.map(c => c.v), ys = this.rows.map(c => c.v);

            // Merge some cells into bigger blocks; the roads between merged cells disappear.
            const owner = new Int32Array(cw * (ny - 1)).fill(-1), rects = [];
            const claim = (i, j, w, h, kind) => {
                const cells = [];
                for (let b = j; b < j + h; b++) for (let a = i; a < i + w; a++) cells.push(b * cw + a);
                if (cells.some(c => owner[c] >= 0)) return;
                for (const c of cells) owner[c] = rects.length;
                rects.push({ i, j, w, h, kind });
            };
            claim(3, 1, 2, 2, "park");
            for (const b of [[0, 1, 1, 2], [5, 3, 2, 1], [1, 3, 2, 1], [6, 0, 1, 2]]) claim(...b, "block");
            for (let j = 0; j < ny - 1; j++) for (let i = 0; i < cw; i++) claim(i, j, 1, 1, i === 2 && j === 1 ? "plaza" : "block");
            const H = G.half, W = G.walk;
            this.blocks = rects.map(b => ({ kind: b.kind, x0: xs[b.i] + H, y0: ys[b.j] + H, x1: xs[b.i + b.w] - H, y1: ys[b.j + b.h] - H }));
            const B = this.bounds = { x0: xs[0] - H - W, y0: ys[0] - H - W, x1: xs[nx - 1] + H + W, y1: ys[ny - 1] + H + W };
            // What a car cannot drive through: everything behind the pavements, and the land outside the ring road.
            const box = (x0, y0, x1, y1) => ({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, a: 0, w: x1 - x0, h: y1 - y0 });
            this.solids = this.blocks.map(b => box(b.x0 + W, b.y0 + W, b.x1 - W, b.y1 - W)).concat(
                box(B.x0 - 40, B.y0 - 40, B.x0, B.y1 + 40), box(B.x1, B.y0 - 40, B.x1 + 40, B.y1 + 40), box(B.x0 - 40, B.y0 - 40, B.x1 + 40, B.y0), box(B.x0 - 40, B.y1, B.x1 + 40, B.y1 + 40));

            const cell = (i, j) => i < 0 || j < 0 || i >= cw || j >= ny - 1 ? -1 : owner[j * cw + i];
            const road = (i, j, k) => {                            // is there a road leaving (i, j) in direction k?
                const a = i + DIR[k][0], b = j + DIR[k][1];
                if (a < 0 || b < 0 || a >= nx || b >= ny) return false;
                const ci = Math.min(i, a), cj = Math.min(j, b);
                return k % 2 ? cell(i - 1, cj) !== cell(i, cj) : cell(ci, j - 1) !== cell(ci, j);
            };
            this.nodes = []; this.lanes = [];
            for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
                const arms = [0, 1, 2, 3].map(k => road(i, j, k) ? (j + DIR[k][1]) * nx + i + DIR[k][0] : -1), ways = arms.filter(a => a >= 0).length;
                // Neighbouring signals are staggered, so a steady pace tends to meet greens.
                this.nodes.push({ id: j * nx + i, x: xs[i], y: ys[j], i, j, arms, ways, signal: ways > 2, lit: ways === 4 && (i + j * 2) % 3 === 0, off: ((i + j) * 8.5) % G.cycle, out: [null, null, null, null] });
            }
            for (const n of this.nodes) n.arms.forEach((m, k) => {
                if (m < 0) return;
                const b = this.nodes[m], [ux, uy] = DIR[k], len = Math.hypot(b.x - n.x, b.y - n.y) - G.box * 2;
                const l = new Piece(n.x + ux * G.box - uy * G.lane, n.y + uy * G.box + ux * G.lane, k, len);
                Object.assign(l, { id: this.lanes.length, from: n, to: b, stopS: len - (G.stop - G.box), axis: k % 2, name: k % 2 ? this.cols[n.i].name : this.rows[n.j].name });
                this.lanes.push(l); n.out[k] = l;
            });
            if (east) NR.outskirts(this);
            this.kerbs = this.lanes.filter(l => !l.through);       // where a taxi may stop: not on a bridge or the mountain road
            for (const l of this.lanes) { const e = l.at(l.len); l.end = { x: e.x, y: e.y, ux: DIR[l.k2][0], uy: DIR[l.k2][1] }; }
            for (const l of this.lanes) l.twin = l.to.out[(l.k2 + 2) % 4];   // the other side of the street
            for (const l of this.lanes) {
                l.next = [];
                for (const t of [0, 1, 3]) {                       // straight on, right, left; never a U-turn
                    const lane = l.to.out[(l.k2 + t) % 4];
                    if (!lane) continue;
                    const e = l.at(l.len), r = t === 1 ? G.box - G.lane : G.box + G.lane;
                    const p = t ? new Piece(e.x, e.y, l.k2, r * Math.PI / 2, t === 1 ? 1 : -1, r) : new Piece(e.x, e.y, l.k2, G.box * 2);
                    l.next.push(Object.assign(p, { rank: t === 3 ? 2 : t, src: l, lane }));
                }
            }
            this.depot = this.summit && NR.depot ? NR.depot(this) : null;
            this.setLights("all");
            this.placeSights(rects);
            this.parkCars(r);
        }

        /** Where each sight stands, and the kerbside spot nearest to it, with the sight on the passenger's side if possible. */
        placeSights(rects) {
            const B = this.bounds;
            this.sights = SIGHTS.filter(q => !q.east || this.summit).map(q => {
                const b = this.blocks[rects.findIndex(o => q.cell ? o.i === q.cell[0] && o.j === q.cell[1] : o.kind === (q.id === "palms" ? "park" : "plaza"))];
                const o = { ...q, x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, w: b.x1 - b.x0, d: b.y1 - b.y0 };
                if (q.cell) b.kind = "sight";
                if (q.sea) { o.x = q.sea; o.y = B.y1 + 30; }
                if (q.id === "palms") { o.x -= 58; o.y -= 66; }
                if (q.id === "monster") { o.x = this.river.mid; o.y = (this.bridges[0].y + this.bridges[1].y) / 2; }
                if (q.id === "summit") { const v = this.station.find(p => p.id === "view"); o.x = v.x; o.y = v.y; }
                let best = Infinity;
                for (const l of this.kerbs) for (let s = 22; s < l.len - 26; s += 4) {
                    const p = l.at(s), dx = o.x - p.x, dy = o.y - p.y, right = dy * Math.cos(p.a) - dx * Math.sin(p.a), v = Math.hypot(dx, dy) + (right < 0 ? 60 : 0);
                    if (v < best) { best = v; o.at = this.stopAt(l, s, q.name); }
                }
                // The same place on the other side of the street, for when that is the shorter way there.
                const l = o.at.lane.twin;
                o.alt = this.stopAt(l, NR.clamp(l.len - o.at.s, 22, l.len - 26), q.name);
                return o;
            });
        }

        /** A taxi stop: where the car halts (x, y) and where the passenger stands (px, py). */
        stopAt(lane, s, name = this.address(lane, s)) { const p = lane.at(s); return { lane, s, x: p.x, y: p.y, px: p.x - Math.sin(p.a) * 6.4, py: p.y + Math.cos(p.a) * 6.4, name }; }

        /** Which junctions have traffic lights: "all", "few" or "off". Cars take turns at the others. */
        setLights(mode) { this.lights = mode; for (const n of this.nodes) n.signal = n.ways > 2 && !n.wild && (mode === "all" || mode === "few" && n.lit); }

        /** Would two cars taking these turns through the same junction touch? Cars from the same lane follow each other, so never. */
        clash(a, b) {
            if (a === b || a.src === b.src) return false;
            const seen = a.clash || (a.clash = new Map());
            if (!seen.has(b)) {
                const p = {}, q = {};
                let hit = false;
                for (let s = 0; s <= a.len && !hit; s += 1) { a.at(s, p); for (let t = 0; t <= b.len && !hit; t += 1) { b.at(t, q); hit = Math.hypot(p.x - q.x, p.y - q.y) < 3; } }
                seen.set(b, hit);
            }
            return seen.get(b);
        }

        parkCars(r) {
            this.parked = []; this.hash = new Map();
            for (const l of this.lanes.filter(q => !q.through)) for (let s = 14; s < l.len - 16; s += 6.6) {
                if (r() > 0.34) continue;
                const p = l.at(s), o = 5.75 - G.lane, type = r() < 0.7 ? 0 : 1;
                const c = { x: p.x - Math.sin(p.a) * o, y: p.y + Math.cos(p.a) * o, a: p.a + r.range(-0.02, 0.02), type, length: type ? 5.2 : 4.5, width: type ? 2.1 : 1.95, vf: 0 }, k = this.key(c.x, c.y);
                if (l.depot) continue;                             // the fire engines have to get out
                if (this.summit && this.sights.some(q => [q.at, q.alt].some(t => Math.hypot(t.px - c.x, t.py - c.y) < 6))) continue;   // keep the kerb clear where passengers get in
                this.parked.push(c);
                if (!this.hash.has(k)) this.hash.set(k, []);
                this.hash.get(k).push(c);
            }
        }
        key(x, y) { return Math.floor(x / 12) * 4096 + Math.floor(y / 12); }
        parkedNear(x, y, out = []) {
            out.length = 0;
            for (let a = -12; a <= 12; a += 12) for (let b = -12; b <= 12; b += 12) { const l = this.hash.get(this.key(x + a, y + b)); if (l) out.push(...l); }
            return out;
        }

        /** Is a point on this car, or within m metres of it? */
        over(o, x, y, m) { const dx = x - o.x, dy = y - o.y, c = Math.cos(o.a), s = Math.sin(o.a); return Math.abs(dx * c + dy * s) < o.length / 2 + m && Math.abs(dy * c - dx * s) < o.width / 2 + m; }
        /** Take a parked car out of its place, and put it back wherever it is now. */
        unpark(c) { const l = this.hash.get(this.key(c.x, c.y)); l.splice(l.indexOf(c), 1); c.moved = true; }
        repark(c) { const k = this.key(c.x, c.y); if (!this.hash.has(k)) this.hash.set(k, []); this.hash.get(k).push(c); c.moved = false; }

        /** Signal for traffic moving along an axis (0 east-west, 1 north-south): 0 green, 1 amber, 2 red. */
        light(node, axis, time) {
            if (!node.signal) return 0;
            const t = (time + node.off + axis * G.cycle / 2) % G.cycle;
            return t < G.green ? 0 : t < G.green + G.amber ? 1 : 2;
        }
        /** Seconds until this axis turns green. Only meaningful while it is red. */
        redLeft(node, axis, time) { return G.cycle - (time + node.off + axis * G.cycle / 2) % G.cycle; }

        /** Corner q of a junction sits between arm q and arm q + 1. */
        cornerAt(n, q) { return [n.x + QX[q] * G.corner, n.y + QY[q] * G.corner]; }
        /** Where someone on foot can go from a corner. `arm` is set when that means crossing a road. */
        walks(n, q) {
            const out = [], p = (q + 1) % 4, back = (q + 3) % 4, A = n.arms[q], B = n.arms[p];
            const foot = k => !(n.out[k] && n.out[k].gate);        // nor over the bridge that opens
            if (A >= 0 && !this.nodes[A].wild && foot(q)) out.push({ n: this.nodes[A], q: p, arm: -1 });   // nobody walks up the mountain road
            if (B >= 0 && !this.nodes[B].wild && foot(p)) out.push({ n: this.nodes[B], q: back, arm: -1 });
            if (A < 0 || n.signal) out.push({ n, q: back, arm: A < 0 ? -1 : q });
            if (B < 0 || n.signal) out.push({ n, q: p, arm: B < 0 ? -1 : p });
            return out;
        }

        /** Closest lane to a car, preferring lanes that point the way it faces. `shut` holds the ids of lanes to leave out. */
        locate(x, y, a, shut) {
            let best = null, score = Infinity;
            for (const l of this.lanes) {
                if (shut && shut.has(l.id)) continue;
                const p = l.project(x, y), v = p.dist + Math.abs(NR.wrapAngle(a - p.a)) * 5;
                if (v < score) { score = v; best = { lane: l, s: p.s }; }
            }
            return best;
        }

        /** Shortest legal drive between two lane positions, as a list of pieces, staying out of `shut` lanes. Equal routes: fewest left turns wins. Null if there is no way. */
        plan(from, s, to, toS, shut) {
            if (from === to && toS > s + 2) return [from];
            const cost = new Float64Array(this.lanes.length).fill(Infinity), via = [], open = new Set();
            const spread = (l, c) => { for (const t of l.next) { if (shut && shut.has(t.lane.id) && t.lane !== to) continue; const v = c + l.len + t.len + t.rank * 2; if (v < cost[t.lane.id]) { cost[t.lane.id] = v; via[t.lane.id] = t; open.add(t.lane.id); } } };
            spread(from, -s);
            while (open.size) {
                let u = -1;
                for (const i of open) if (u < 0 || cost[i] < cost[u]) u = i;
                open.delete(u);
                if (u === to.id) break;
                spread(this.lanes[u], cost[u]);
            }
            if (!via[to.id]) return null;
            const out = [to];
            let l = to;
            do { const t = via[l.id]; out.unshift(t.src, t); l = t.src; } while (l !== from);
            return out;
        }
        /** Metres of a planned drive, from s on the first piece to toS on the last. */
        metres(pieces, s, toS) { let d = toS - s; for (let i = 0; i < pieces.length - 1; i++) d += pieces[i].len; return d; }
        address(l, s = 0) {
            if (l.hill) { const p = l.at(s), near = this.station.reduce((a, b) => Math.hypot(b.x - p.x, b.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? b : a); return `Hill station, by ${near.name}`; }
            const n = l.to; return `${l.name} near ${l.axis ? this.rows[n.j].name : this.cols[n.i].name}`;
        }
    }

    /** A position moving along a chain of pieces: lane, turn, lane, turn, lane. */
    class Route {
        constructor(pieces, s = 0, endS = Infinity) { this.pieces = pieces; this.i = 0; this.s = s; this.endS = endS; this.angle = pieces[0].at(s).a; }
        get piece() { return this.pieces[this.i]; }
        /** The point d metres further on. */
        at(d, out = {}) {
            let i = this.i, q = this.s + d;
            while (q > this.pieces[i].len && i < this.pieces.length - 1) q -= this.pieces[i++].len;
            return this.pieces[i].at(q, out);
        }
        move(d) { this.s += d; while (this.s > this.piece.len && this.i < this.pieces.length - 1) { this.s -= this.piece.len; this.i++; } }
        /** Follow a freely moving car. Returns its sideways offset from the route, positive to the right. */
        follow(c) {
            const p = {};
            for (let k = 0; k < 2; k++) {
                this.at(0, p);
                const f = (c.x - p.x) * Math.cos(p.a) + (c.y - p.y) * Math.sin(p.a);
                if (f > 0) this.move(Math.min(f, 12)); else this.s = Math.max(0, this.s + f);
            }
            this.at(0, p); this.angle = p.a;
            return (c.y - p.y) * Math.cos(p.a) - (c.x - p.x) * Math.sin(p.a);
        }
        left() {
            let d = -this.s;
            for (let i = this.i; i < this.pieces.length - 1; i++) d += this.pieces[i].len;
            return d + Math.min(this.endS, this.pieces[this.pieces.length - 1].len);
        }
    }
    Object.assign(NR, { City, Route });
});

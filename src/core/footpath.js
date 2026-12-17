/**
 * Walking round cars. Pedestrians follow fixed lines along the pavement and
 * over the crossings; when a car stands on their line, or they leave it to help
 * or to look, this finds the way round. A search on a half-metre grid, then the
 * corners that are not needed are taken out. Adds its methods to CitySim.
 */
NR.define(function (NR) {
    const CELL = 0.5, MOST = 5000, ROOT = Math.SQRT2;
    const inside = (o, x, y, m) => { const dx = x - o.x, dy = y - o.y; if (dx > 8 || dx < -8 || dy > 8 || dy < -8) return false; const c = Math.cos(o.a), s = Math.sin(o.a); return Math.abs(dx * c + dy * s) < o.length / 2 + m && Math.abs(dy * c - dx * s) < o.width / 2 + m; };

    Object.assign(NR.CitySim.prototype, {
        /** Is there a car on this spot, or within m metres of it? */
        standing(x, y, m = 0.25) { return this.movers.some(o => inside(o, x, y, m)) || this.city.parkedNear(x, y, this.near).some(o => inside(o, x, y, m)); },
        /** A line of points as something to walk along. Before its start and after its end it goes straight on. */
        trail(pts) {
            const leg = pts.slice(1).map((b, i) => Math.hypot(b[0] - pts[i][0], b[1] - pts[i][1]));
            return { len: leg.reduce((a, b) => a + b, 0), at(u) { let i = 0; while (i < leg.length - 1 && u > leg[i]) u -= leg[i++]; const t = leg[i] ? u / leg[i] : 0, a = pts[i], b = pts[i + 1]; return { x: NR.lerp(a[0], b[0], t), y: NR.lerp(a[1], b[1], t), a: Math.atan2(b[1] - a[1], b[0] - a[0]) }; } };
        },
        /**
         * The way on foot from a to b, as points [x, y], at least `m` metres from
         * any car. If b cannot be reached it ends at the nearest place that can.
         */
        footpath(a, b, m = 0.35) {
            const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, far = Math.hypot(b[0] - a[0], b[1] - a[1]), reach = far / 2 + 12, cars = [];
            for (const o of this.movers) if (Math.abs(o.x - mx) < reach + 6 && Math.abs(o.y - my) < reach + 6) cars.push(o);
            for (const l of this.city.hash.values()) for (const o of l) if (Math.abs(o.x - mx) < reach + 4 && Math.abs(o.y - my) < reach + 4) cars.push(o); else if (Math.abs(o.x - mx) > reach + 40) break;
            const taken = (x, y) => cars.some(o => inside(o, x, y, m)), clear = (p, q) => { const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.3); for (let i = 1; i <= n; i++) if (taken(NR.lerp(p[0], q[0], i / n), NR.lerp(p[1], q[1], i / n))) return false; return true; };
            if (!cars.length || clear(a, b)) return [a, b];
            // ── Search ──
            const N = Math.ceil(reach * 2 / CELL) + 2, X0 = mx - N * CELL / 2, Y0 = my - N * CELL / 2, cell = p => Math.floor((p[1] - Y0) / CELL) * N + Math.floor((p[0] - X0) / CELL), at = i => [X0 + (i % N + 0.5) * CELL, Y0 + (Math.floor(i / N) + 0.5) * CELL];
            const cost = new Map(), from = new Map(), shut = new Map(), heap = [], goal = cell(b), start = cell(a), gx = goal % N, gy = Math.floor(goal / N), left = i => { const u = Math.abs(i % N - gx), v = Math.abs(Math.floor(i / N) - gy); return Math.max(u, v) + (ROOT - 1) * Math.min(u, v); };
            const push = (f, i) => { let k = heap.push([f, i]) - 1; while (k) { const u = k - 1 >> 1; if (heap[u][0] <= heap[k][0]) break; [heap[u], heap[k]] = [heap[k], heap[u]]; k = u; } };
            const pop = () => { const top = heap[0], end = heap.pop(); if (heap.length) { heap[0] = end; let k = 0; for (;;) { let u = 2 * k + 1; if (u >= heap.length) break; if (u + 1 < heap.length && heap[u + 1][0] < heap[u][0]) u++; if (heap[k][0] <= heap[u][0]) break; [heap[u], heap[k]] = [heap[k], heap[u]]; k = u; } } return top[1]; };
            const blocked = i => { if (!shut.has(i)) { const [x, y] = at(i); shut.set(i, taken(x, y) || !this.solidGround(x, y)); } return shut.get(i); };
            // Whoever starts right beside a car may first take a step away from it, but not through it.
            const deep = (x, y) => cars.some(o => inside(o, x, y, 0.05)), caught = deep(a[0], a[1]);
            const near = (i, j) => Math.abs(i % N - j % N) < 4 && Math.abs(Math.floor(i / N) - Math.floor(j / N)) < 4;
            cost.set(start, 0); push(left(start), start); let best = start, done = 0;
            while (heap.length && done++ < MOST) {
                const i = pop(), c = cost.get(i), x = i % N, y = Math.floor(i / N); if (left(i) < left(best)) best = i; if (i === goal) break;
                for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
                    if (!u && !v || x + u < 0 || x + u >= N || y + v < 0 || y + v >= N) continue;
                    const j = i + v * N + u, w = c + (u && v ? ROOT : 1); if (cost.has(j) && cost.get(j) <= w) continue;
                    if (blocked(j) && !(blocked(i) && near(j, start) && (caught || !deep(...at(j))))) continue;
                    if (u && v && (blocked(i + u) || blocked(i + v * N)) && !blocked(i)) continue;
                    cost.set(j, w); from.set(j, i); push(w + left(j), j);
                }
            }
            const cells = []; for (let i = best; i !== undefined; i = from.get(i)) cells.push(at(i)); cells.reverse(); cells[0] = a; if (best === goal && !taken(b[0], b[1])) cells[cells.length - 1] = b;
            if (cells.length < 2) return [a, a];
            // ── Pull it straight ──
            const out = [a]; for (let i = 0; i < cells.length - 1;) { let j = cells.length - 1; while (j > i + 1 && !clear(cells[i], cells[j])) j--; out.push(cells[j]); i = j; }
            return out;
        },

        // ── Round a car and on ────────────────────────────────────────────────
        /** Something stands on this person's line: plan a way round it, back to the line behind it. False if there is none. */
        walkRound(p) {
            const ux = Math.cos(p.a), uy = Math.sin(p.a), x0 = p.ax - uy * p.side, y0 = p.ay + ux * p.side; let free = 0, d = p.t * p.len + 0.5;
            for (; d < p.len; d += 0.5) { free = this.standing(x0 + ux * d, y0 + uy * d, 0.5) ? 0 : free + 1; if (free > 2) break; if (d > p.t * p.len + 22) return false; }
            d = Math.min(d, p.len); const b = [x0 + ux * d, y0 + uy * d], pts = this.footpath([p.x, p.y], b), e = pts[pts.length - 1];
            if (Math.hypot(e[0] - b[0], e[1] - b[1]) > 1) return false;
            p.detour = { way: this.trail(pts), u: 0, t: d / p.len, stall: 0 }; p.ox = p.oy = 0; return true;
        },
        stepDetour(p) {
            const q = p.detour, dt = NR.DT, u = Math.min(q.way.len, q.u + p.pace * dt), b = q.way.at(u); p.px = p.x; p.py = p.y;
            if ((this.tick + p.id) % 3 === 0) q.halt = this.standing(b.x, b.y, 0.15) && !this.standing(p.x, p.y, 0.15);
            if (q.halt) { p.vf = 0; if ((q.stall += dt) > 1.5) p.detour = null; } else { q.u = u; p.vf = p.pace; p.walk += p.pace * dt; p.a += NR.wrapAngle(b.a - p.a) * 0.2; }
            p.road = !this.city.onPath(p.x, p.y); const was = q.way.at(q.u); p.x = was.x + p.ox; p.y = was.y + p.oy; this.dodge(p, dt); if (p.hurt) { p.detour = null; return; }
            p.x = was.x + p.ox; p.y = was.y + p.oy;
            if (p.detour && q.u < q.way.len) return;
            // Back on the line, or stuck beside it: the rest of the gap closes by itself.
            p.a = Math.atan2(p.by - p.ay, p.bx - p.ax); if (p.detour) p.t = Math.min(1, q.t); p.detour = null;
            const x = p.x, y = p.y; p.ox = p.oy = 0; this.movePerson(p); p.ox = x - p.x; p.oy = y - p.y; p.x = x; p.y = y;
        }
    });
});

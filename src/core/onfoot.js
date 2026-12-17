/**
 * What the player does besides fares: driving around with no job, and walking
 * about outside the taxi.
 * Adds its methods to CitySim.
 */
NR.define(function (NR) {
    const G = NR.CITY, STROLL = 2.6, RUN = 6, REACH = 4.6;

    Object.assign(NR.CitySim.prototype, {
        // ── No job at all ─────────────────────────────────────────────────────
        /** Explore: the taxi goes off duty and nobody asks for a ride, until this is turned off again. */
        roam(d, on) {
            d.roam = on; d.job = d.target = null; d.board = []; if (d.out) d.hold = 0.2; else d.hold = 0;
            this.riders = this.riders.filter(r => r.d !== d);
            if (on) this.wander(d, true); else this.offer(d);
        },
        /** Keeps a route under a taxi that has nowhere to be. The autopilot follows it; a person need not. */
        wander(d, fresh) {
            const c = d.car, lost = Math.abs(d.offset) > 6 || Math.abs(NR.wrapAngle(c.a - d.route.angle)) > 1.6;
            d.off = lost ? d.off + NR.DT : 0;
            const t = d.target;                                    // somewhere the player asked to go, without a passenger
            if (t) {
                if (Math.hypot(c.x - t.x, c.y - t.y) < 9 && Math.abs(c.vf) < 0.8) { d.target = null; if (d.auto) d.hold = 14; }
                else { if (fresh || d.route.pieces[d.route.pieces.length - 1] !== t.lane || !d.auto && d.off > 0.5) { d.off = 0; d.go(t.lane, t.s); } return; }
            }
            if (fresh || !d.auto && d.off > 0.5) { d.off = 0; const h = this.city.locate(c.x, c.y, c.a, this.shut); if (fresh && !d.route.piece.from) d.route.pieces.length = d.route.i + 2; else d.route = new NR.Route([h.lane], h.s); }
            d.route.endS = Infinity; this.extend(d);
        },

        // ── On foot ───────────────────────────────────────────────────────────
        /** The driver gets out. False while the car is still rolling. */
        stepOut(d) {
            const c = d.car; if (Math.abs(c.vf) > 1.2 || this.walker || c.wreck) return false;
            const cs = Math.cos(c.a), sn = Math.sin(c.a);
            for (const [f, s] of [[0.2, -1.7], [0.2, 1.7], [-3.2, 0], [3.2, 0]]) {
                const w = { x: c.x + cs * f - sn * s, y: c.y + sn * f + cs * s };
                if (!this.walkable(w.x, w.y)) continue;
                this.walker = Object.assign(w, { d, px: w.x, py: w.y, a: c.a, yaw: c.a, vf: 0, walk: 0, road: true, foot: true, go: 0, turn: 0, run: false });
                d.out = true; d.hold = Math.max(d.hold, 0.2); return true;
            }
            return false;
        },
        /** Back behind the wheel. From too far away it only works with `jump`. */
        stepIn(jump) {
            const w = this.walker; if (!w) return false;
            if (!jump && Math.hypot(w.x - w.d.car.x, w.y - w.d.car.y) > REACH) return false;
            this.leaveCable(); this.walker = null; w.d.out = false; return true;
        },
        stepWalker() {
            const w = this.walker; if (!w) return;
            if (this.stepPassenger()) return;
            const dt = NR.DT; w.px = w.x; w.py = w.y; if (w.held > this.time) w.go = 0;   // under arrest
            w.yaw = NR.wrapAngle(w.yaw + w.turn * 2.3 * dt);
            const back = w.go < -0.1, v = Math.abs(w.go) < 0.1 ? 0 : (w.run ? RUN : STROLL) * Math.min(1, Math.abs(w.go));
            w.vf += NR.clamp(v - w.vf, -18 * dt, 12 * dt); if (w.vf < 0.05) w.vf = 0;
            if (v) w.a += NR.wrapAngle(w.yaw + (back ? Math.PI : 0) - w.a) * Math.min(1, 11 * dt);
            const m = w.vf * dt, dx = Math.cos(w.a) * m, dy = Math.sin(w.a) * m;
            if (m) {
                if (this.walkable(w.x + dx, w.y + dy, w)) { w.x += dx; w.y += dy; }
                else if (this.walkable(w.x + dx, w.y, w)) w.x += dx;       // slide along whatever is in the way
                else if (this.walkable(w.x, w.y + dy, w)) w.y += dy;
                else w.vf = 0;
                w.walk += w.vf * dt;
            }
            // A car that still reaches you gives you a shove, no more. Nobody in this city gets hurt.
            for (const o of this.movers) { if (Math.abs(o.x - w.x) > 8 || Math.abs(o.y - w.y) > 8) continue; const h = NR.boxHit(w, o, 0.5, 0.5, o.length, o.width); if (h) { w.x -= h.nx * h.depth; w.y -= h.ny * h.depth; } }
        },
        /** Can somebody stand here? `was`: where they stand now, to judge steps and slopes. The page adds `footprint`, which knows the shapes of the sights. */
        walkable(x, y, was) {
            const c = this.city;
            for (const list of [this.movers, c.parkedNear(x, y, this.near)]) for (const o of list) if (Math.abs(o.x - x) < 8 && Math.abs(o.y - y) < 8 && NR.boxHit({ x, y, a: 0 }, o, 0.4, 0.4, o.length, o.width) && !(was && NR.boxHit({ x: was.x, y: was.y, a: 0 }, o, 0.4, 0.4, o.length, o.width))) return false;
            return this.solidGround(x, y, was);
        },
        /** The same, cars aside. */
        solidGround(x, y, was) {
            const c = this.city, B = c.bounds, V = c.river; if (this.onCableWay(x, y) && !(was && this.onCableWay(was.x, was.y))) return false;
            for (const b of this.walls.concat(this.draw ? this.draw.walls : [])) if (Math.abs(x - b.x) < b.w / 2 + 0.3 && Math.abs(y - b.y) < b.h / 2 + 0.3) return false;
            for (const p of this.postsNear(x, y)) { const r = p.size / 2 + 0.25; if (Math.hypot(p.x - x, p.y - y) < r && !(was && Math.hypot(p.x - was.x, p.y - was.y) < r)) return false; }
            const print = this.footprint && this.footprint(x, y);
            if (print && print.hit) return false;
            for (const b of c.blocks) if (b.kind === "block" && x > b.x0 + 4.7 && x < b.x1 - 4.7 && y > b.y0 + 4.7 && y < b.y1 - 4.7) return false;
            if (x < B.x0 - 13 || y < B.y0 - 13) return false;
            if (!V) return y < B.y1 + 13 && x < B.x1 + 13;
            const K = c.kerb, t = c.tunnel;
            if (x < K.x1) {
                if (y > B.y1 + 13.2) return !!(print && print.floor !== null);      // the sea, except on a pier
                if (x > V.x0 - 0.4 && x < V.x1 + 0.4) return c.bridges.some(b => Math.abs(y - b.y) < 11.1);
                return x < V.x0 || y > K.y0 + 0.5;
            }
            if (x < K.x1 + 18.3 && y < K.y1 - 23.7) return false;          // the houses on the far bank
            const side = Math.abs(y - t.y);
            if (x > t.x0 - 1.5 && x < t.x1 + 1.5 && side < 10) return side < 5.2;
            if (x > c.hillBox.x1 - 180 || y > c.hillBox.y1 - 70 || y < c.hillBox.y0 + 120) return false;
            const h = this.footing(x, y);
            if (h < -1) return false;
            return !was || Math.abs(h - this.footing(was.x, was.y)) < Math.max(0.2, Math.hypot(x - was.x, y - was.y) * 1.1);
        },
        /** Height of the ground under somebody's feet: road, pavement, bridge, grass, or the steps of a sight. */
        footing(x, y) {
            const c = this.city, B = c.bounds, K = c.kerb; let h = 0;
            if (!c.river) return c.onPath(x, y) ? 0.14 : 0;
            if (x > B.x1 && x < K.x0) h = c.ground(x, y) + (c.bridges.some(b => Math.abs(y - b.y) > 7) ? 0 : 0);
            else if (x >= K.x1) {
                const q = c.roadAt(x, y);
                if (q && Math.abs(q.d) < q.road.wall + 0.6) return q.h + (q.road.id === 1 && Math.abs(q.d) > 7 ? 0.14 : 0);
                h = c.terrain(x, y); if (c.station.some(s => Math.hypot(s.x - x, s.y - y) < s.size + 3)) h = Math.max(h, c.summit.h);
                const p = this.footprint && this.footprint(x, y); return p && p.floor !== null ? Math.max(h, p.floor) : h;
            }
            if (c.onPath(x, y)) h += 0.14;
            const p = this.footprint && this.footprint(x, y);
            return p && p.floor !== null ? Math.max(h, p.floor) : h;
        }
    });

    /** Is (x, y) on a pavement, at least `in` metres from its kerb? */
    NR.City.prototype.onPath = function (x, y, inset = 0) {
        const B = this.bounds, W = G.walk - inset, H = G.half + inset, K = this.kerb, mouth = () => !!this.bridges && this.bridges.some(b => Math.abs(y - b.y) < H);
        if (K && x > B.x1) {
            if (x < K.x0) return !mouth();
            if (x < K.x1) return y < K.y0 + W || y > K.y1 - W || x < K.x0 + W && !mouth() || x > K.x1 - W && Math.abs(y - this.tunnel.y) > H;
            const q = this.roadAt(x, y); return !!q && q.road.id === 1 && Math.abs(q.d) > H;
        }
        if (x < B.x0 + W || y < B.y0 + W || y > B.y1 - W || x > B.x1 - W && !mouth()) return true;
        return this.blocks.some(b => x > b.x0 + inset && x < b.x1 - inset && y > b.y0 + inset && y < b.y1 - inset);
    };
});

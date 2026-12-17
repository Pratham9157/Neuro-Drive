/**
 * The cable car: a ring of cabins that never stops, from the hill station over
 * the cliff and the river to a pier by the old town, and back up. People stand
 * in line for it, ride the whole round and get out where they got in, and so
 * can the player on foot. Adds its methods to CitySim; `sim.cable` is its state,
 * or null where there is none (the driving school, the old town on its own).
 */
NR.define(function (NR) {
    const SIDE = 2.6, CREEP = 0.8, CRUISE = 7.5, TURN = 2.6, HEADWAY = 8.5, SAMPLES = 4096, SEATS = 4, MOST = 5, PACE = 1.5, BRISK = 2.6, GAP = 1.05, PEOPLE = 26, FOLD = 1.1;
    const FINE = NR.LINE_FINE = 100;
    const CHAIRS = [[-0.95, -0.5], [0.95, 0.5], [-0.95, 0.5], [0.95, -0.5]];   // where passengers stand in a cabin

    /** The whole ring, worked out once for a city. place(t) gives { x, y, h, a } of a cabin t seconds after the middle of the top wheel; h is its floor. */
    NR.City.prototype.cableway = function () {
        if (this.cableLine !== undefined) return this.cableLine;
        const q = this.station && this.station.find(s => s.id === "cable"); if (!q) return this.cableLine = null;
        const top = { x: q.x + 0.5, h: this.summit.h + 0.3 }, low = { x: this.river.x0 + 11, h: 5.6 }, lip = q.x - 19.5, foot = low.x + 12;
        const height = x => { if (x >= lip) return top.h; if (x <= foot) return low.h; const u = (lip - x) / (lip - foot); return NR.lerp(top.h, low.h, u) - Math.sin(u * Math.PI) * 4; };
        const raw = [], half = Math.PI * SIDE / 2, run = top.x - low.x, all = run * 2 + half * 4, STEP = 0.25;
        for (let s = 0; s < all; s += STEP) {                      // from the middle of the top wheel, out on the north side, home on the south side
            let x, y, a, d = s;
            if (d < half) { const t = d / SIDE; x = top.x + Math.cos(t) * SIDE; y = -Math.sin(t) * SIDE; a = -Math.PI / 2 - t; }
            else if ((d -= half) < run) { x = top.x - d; y = -SIDE; a = -Math.PI; }
            else if ((d -= run) < half * 2) { const t = d / SIDE; x = low.x - Math.sin(t) * SIDE; y = -Math.cos(t) * SIDE; a = -Math.PI - t; }
            else if ((d -= half * 2) < run) { x = low.x + d; y = SIDE; a = -Math.PI * 2; }
            else { const t = (d - run) / SIDE; x = top.x + Math.sin(t) * SIDE; y = Math.cos(t) * SIDE; a = -Math.PI * 2 - t; }
            raw.push({ x, y: q.y + y, a, h: 0 });
        }
        const W = 14, H = raw.map(p => height(p.x)); raw.forEach((p, i) => { let m = 0; for (let k = -W; k <= W; k++) m += H[(i + k + raw.length) % raw.length]; p.h = m / (W * 2 + 1); });   // rounds off the two kinks
        // Slow through the top station, a little quicker round the pier, and fast in between.
        const pace = x => { const up = NR.clamp((q.x - 6.5 - x) / 14, 0, 1), down = NR.clamp((x - foot + 4) / 16, 0, 1); return Math.min(NR.lerp(CREEP, CRUISE, up * up * (3 - 2 * up)), NR.lerp(TURN, CRUISE, down)); };
        const clock = [0]; for (const p of raw) clock.push(clock[clock.length - 1] + STEP / pace(p.x));
        const lap = clock[clock.length - 1], T = new Float32Array(SAMPLES * 4); let i = 0;
        for (let k = 0; k < SAMPLES; k++) { const t = k / SAMPLES * lap; while (clock[i + 1] <= t) i++; const f = (t - clock[i]) / (clock[i + 1] - clock[i]), p = raw[i], n = raw[(i + 1) % raw.length], end = i + 1 === raw.length ? -Math.PI * 2 : 0; T.set([NR.lerp(p.x, n.x, f), NR.lerp(p.y, n.y, f), NR.lerp(p.h, n.h, f), NR.lerp(p.a, n.a + end, f)], k * 4); }
        const place = (t, out = {}) => {
            const u = ((t / lap % 1) + 1) % 1 * SAMPLES, k = Math.floor(u) % SAMPLES, n = (k + 1) % SAMPLES, f = u - Math.floor(u), A = k * 4, B = n * 4;
            out.x = NR.lerp(T[A], T[B], f); out.y = NR.lerp(T[A + 1], T[B + 1], f); out.h = NR.lerp(T[A + 2], T[B + 2], f); out.a = NR.lerpAngle(T[A + 3], T[B + 3], f); return out;
        };
        const when = (x, south) => { for (let k = 0; k < SAMPLES; k++) if (T[k * 4 + 1] > q.y === south && Math.abs(T[k * 4 + 1] - q.y) > SIDE - 0.01 && (south ? T[k * 4] >= x : T[k * 4] <= x)) return k / SAMPLES * lap; };
        return this.cableLine = { q, top, low, lip, foot, height, side: SIDE, lap, place, floor: this.summit.h + 0.15, load: when(q.x - 0.6, false), drop: when(q.x - 5, true),
            front: { x: q.x - 1.2, y: q.y - 4.75 }, exit: { x: q.x - 2.6, y: q.y + 4.75 } };
    };

    Object.assign(NR.CitySim.prototype, {
        startCable() {
            const L = this.city.cableway(); if (!L || this.school) return null;
            const n = Math.round(L.lap / HEADWAY), r = NR.rng(41), Q = this.cable = { ...L, t: 0, cabins: Array.from({ length: n }, (_, i) => ({ i, t: i / n * L.lap, in: [] })), folk: [], line: [], want: 3 };
            for (let i = 0; i < PEOPLE; i++) { const at = this.strollTo(r), p = { id: i, x: at.x, y: at.y, px: at.x, py: at.y, a: r() * 6.28, vf: 0, walk: r() * 9, state: "stroll", at, wait: r() * 20, angry: 0 }; Q.folk.push(p); }
            let k = 0; for (const c of Q.cabins) { this.pose(c); if (c.t > L.load && c.t < L.drop) for (let j = 0; j <= k % 2; j++) this.seat(c, Q.folk[k++ % PEOPLE]); }
            for (const p of Q.folk) if (p.state === "stroll" && Q.line.length < 3) { p.state = "line"; Q.line.push(p); const s = this.spotInLine(Q.line.length - 1); p.x = p.px = s.x; p.y = p.py = s.y; p.a = Math.PI; }
            Q.rand = r; return Q;
        },
        pose(c) { const o = this.cable.place(c.t, c); return o; },
        /** Somewhere in front of the station to stand about. */
        strollTo(r) { const q = this.city.cableway().q; return { x: q.x + r.range(6.2, 10.8), y: q.y + r.range(0.5, 12) }; },
        spotInLine(i) { const f = this.cable.front; return { x: f.x + i * GAP, y: f.y + (i > 0 ? Math.sin(i * 2.4) * 0.12 : 0) }; },
        seat(c, p) { p.seat = CHAIRS.findIndex((_, i) => !c.in.some(o => o.seat === i)); p.state = "ride"; p.cabin = c; c.in.push(p); },
        /** Where a passenger of cabin c stands. */
        chair(c, p) { const [f, s] = CHAIRS[p.seat] || [0, 0], cs = Math.cos(c.a), sn = Math.sin(c.a); return { x: c.x + cs * f - sn * s, y: c.y + sn * f + cs * s }; },

        stepCable() {
            const Q = this.cable; if (!Q) return;
            const dt = NR.DT, r = Q.rand, w = this.walker, eyes = w || this.watched || this.player && this.player.car;
            Q.t += dt; for (const c of Q.cabins) { const was = c.t; c.t = (c.t + dt) % Q.lap; this.pose(c); if (was < Q.drop && c.t >= Q.drop) this.unload(c); if (was < Q.load && c.t >= Q.load) this.board(c); }
            if (!eyes || Math.hypot(eyes.x - Q.q.x, eyes.y - Q.q.y) > 900) return;
            if (Q.t > (Q.next || 0)) { Q.next = Q.t + r.range(12, 30); Q.want = 1 + r.int(MOST); }
            const own = Q.line.filter(p => p !== w).length;
            if (own < Math.max(1, Q.want) && Q.t > (Q.came || 0)) { const p = Q.folk.find(p => p.state === "stroll" && p.wait <= 0); if (p) { p.state = "line"; Q.line.push(p); Q.came = Q.t + r.range(1.2, 3.5); } }
            Q.line.forEach((p, i) => {
                if (p === w) return;
                const s = this.spotInLine(i), back = p.x < Q.q.x + 5 && Math.abs(p.y - Q.front.y) > 1.2;        // round the front of the building, not through its rails
                this.amble(p, p.y > Q.front.y + 1.2 ? { x: Math.max(Q.q.x + 6.4, s.x), y: back ? p.y : s.y } : s, dt, p.angry > 0 && w ? Math.atan2(w.y - p.y, w.x - p.x) : Math.PI);
            });
            for (const p of Q.folk) {
                if (p.angry > 0) p.angry -= dt;
                if (p.state === "stroll") { p.wait -= dt; if (!this.amble(p, p.at, dt) && r() < dt / 14) p.at = this.strollTo(r); }
                else if (p.state === "leave") { if (p.via) { if (!this.amble(p, p.via, dt)) p.via = null; } else if (!this.amble(p, p.at, dt)) { p.state = "stroll"; p.at = this.strollTo(r); p.wait = r.range(6, 30); } }
                else if (p.state === "in" || p.state === "ride") this.carry(p, dt);
            }
            if (w && w.cabin) this.carry(w, dt);
        },
        /** One step on foot towards a place. False once there. */
        amble(p, to, dt, face, pace = PACE) {
            const dx = to.x - p.x, dy = to.y - p.y, d = Math.hypot(dx, dy), v = d > 0.06 ? Math.min(pace, d * 4 + 0.2) : 0; p.px = p.x; p.py = p.y; p.pa = p.a;
            p.vf = v; if (v) { const m = Math.min(d, v * dt); p.x += dx / d * m; p.y += dy / d * m; p.walk += m; p.a += NR.wrapAngle(Math.atan2(dy, dx) - p.a) * Math.min(1, 9 * dt); } else if (face !== undefined) p.a += NR.wrapAngle(face - p.a) * Math.min(1, 6 * dt);
            return v > 0;
        },
        /** In a cabin, or on the way through its door. */
        carry(p, dt) {
            const c = p.cabin, s = this.chair(c, p); p.px = p.x; p.py = p.y; p.pa = p.a;
            if (p.state === "in" || p.entering > 0) {
                p.entering -= dt; if (p.entering > FOLD) return;   // one after the other
                const t = 1 - NR.clamp(p.entering / FOLD, 0, 1), k = t * t * (3 - 2 * t), gate = { x: c.x, y: c.y - 1.9 }, a = t < 0.5 ? p.from : gate, b = t < 0.5 ? gate : s, f = t < 0.5 ? t * 2 : t * 2 - 1;
                const x = NR.lerp(a.x, b.x, f), y = NR.lerp(a.y, b.y, f), m = Math.hypot(x - p.x, y - p.y); p.vf = m / dt; p.walk += m; if (p.foot !== true && m > 0.003) p.a = Math.atan2(y - p.y, x - p.x); p.x = x; p.y = y; p.rise = k;
                if (p.entering <= 0) { p.entering = 0; p.vf = 0; p.rise = 1; if (p.state === "in") p.state = "ride"; }
                return;
            }
            const turn = p.was === undefined ? 0 : NR.wrapAngle(c.a - p.was); p.was = c.a;
            p.x = s.x; p.y = s.y; p.vf = 0; p.rise = 1;
            if (p.foot) { p.yaw += turn; p.a = p.yaw; } else p.a = c.a + [1.2, -1.4, 2.4, -0.6][p.seat];
        },
        /** A cabin comes past the front of the line. With the player waiting it fills up, so that the line moves; otherwise some always stay behind. */
        board(c) {
            const Q = this.cable, w = this.walker, mine = w && Q.line.includes(w), ready = p => !(p.path && p.path.length) && Math.hypot(p.x - Q.front.x, p.y - Q.front.y) < GAP * SEATS + 0.8, max = mine ? SEATS : Math.min(Q.line.length - 1, 1 + Q.rand.int(2));
            let n = 0; while (n < max && c.in.length < SEATS && Q.line.length && ready(Q.line[0])) {
                const p = Q.line.shift(); p.seat = CHAIRS.findIndex((_, i) => !c.in.some(o => o.seat === i)); p.cabin = c; c.in.push(p); p.from = { x: p.x, y: p.y }; p.entering = FOLD + n * 0.45; p.rise = 0; p.was = undefined;
                if (p === w) { w.queue = false; this.emit("aboard", w.d); } else p.state = "in"; n++;
            }
        },
        unload(c) {
            const Q = this.cable, out = Q.exit, r = Q.rand || NR.rng(5);
            c.in.forEach((p, i) => {
                p.cabin = null; p.entering = 0; p.rise = 0;
                if (p === this.walker) { p.leaving = true; this.emit("landed", p.d); } else { p.state = "leave"; p.via = { x: out.x + i * 0.4, y: out.y + (i % 2) * 0.7 }; p.at = { x: Q.q.x + 6.5 + i * 0.4, y: out.y + i * 0.5 }; }
            });
            c.in = [];
        },

        // ── The player ────────────────────────────────────────────────────────
        /** Is the player on foot in front of the station, free to join the line? Right beside their taxi they are not: there E means getting in. */
        cableSpot() {
            const Q = this.cable, w = this.walker; if (!Q || !w || w.queue || w.cabin || w.leaving || Math.hypot(w.x - Q.q.x, w.y - Q.q.y) > 15) return false;
            const end = this.spotInLine(Q.line.length), taxi = Math.hypot(w.x - w.d.car.x, w.y - w.d.car.y);
            return taxi > 4.6 || taxi > Math.hypot(w.x - end.x, w.y - end.y);
        },
        /** Join the line at its back, or `skip` it. The player walks there by themselves. Those who skip pay for it once they are at the front ("pushin"). */
        joinCable(skip) {
            if (!this.cableSpot()) return false;
            const Q = this.cable, w = this.walker, q = Q.q, side = Q.front.y - 0.95, n = Q.line.length;   // side: the free strip along the line, away from the cabins
            w.queue = true; w.vf = 0; w.calm = true; w.skip = !!skip && n > 0; w.path = [];        // calm: a key still held down does not count as walking off
            const goal = w.skip ? [Q.front.x, side] : null, end = this.spotInLine(n);
            if (w.x > q.x + 5.6 || w.y > Q.front.y + 1.2) {         // from the road, or round the front of the building from its other side
                const a = [w.x, w.y], b = [Math.max(q.x + 6.4, w.x), w.y], c = [q.x + 6.4, w.skip ? side : end.y];
                if (b[0] > w.x) w.path.push(b); w.path.push(...this.footpath(b[0] > w.x ? b : a, c).slice(1)); if (goal) w.path.push(goal);
            } else if (goal) w.path.push([w.x, side], goal);
            else if (w.x < end.x - 0.7) w.path.push([w.x, side], [end.x, side]);
            if (!w.skip) Q.line.push(w);
            return true;
        },
        /** Out of the line, or out of a cabin by magic (R). */
        leaveCable() { const Q = this.cable, w = this.walker; if (!Q || !w) return; Q.line = Q.line.filter(p => p !== w); if (w.cabin) w.cabin.in = w.cabin.in.filter(p => p !== w); w.cabin = null; w.queue = w.leaving = w.skip = false; w.path = null; w.entering = 0; },
        /** The player while waiting or riding. True when there is nothing else to do for them. */
        stepPassenger() {
            const w = this.walker, Q = this.cable; if (!Q || !w.queue && !w.cabin && !w.leaving) return false;
            w.yaw = NR.wrapAngle(w.yaw + w.turn * 1.8 * NR.DT);
            if (w.cabin) return true;                              // stepCable moves them
            if (w.leaving) { w.leaving = this.amble(w, Q.exit, NR.DT); return true; }
            if (Math.abs(w.go) > 0.3 && !w.calm) { this.leaveCable(); this.emit("unqueue", w.d); return false; }
            if (Math.abs(w.go) < 0.1) w.calm = false;
            if (w.path.length) { const [x, y] = w.path[0]; this.amble(w, { x, y }, NR.DT, undefined, BRISK); if (Math.hypot(x - w.x, y - w.y) < 0.4) w.path.shift(); return true; }
            if (w.skip) { w.skip = false; const cross = Q.line.slice(); Q.line.unshift(w); for (const p of cross) p.angry = 4; if (cross.length) this.emit("pushin", w.d, { people: cross }); }
            const s = this.spotInLine(Q.line.indexOf(w)); this.amble(w, s, NR.DT, Math.PI); return true;
        },
        /** The way under the cabins is no place to walk. */
        onCableWay(x, y) { const Q = this.cable; return !!Q && x > Q.q.x - 9.2 && x < Q.q.x + 5 && Math.abs(y - Q.q.y) < 3.7; }
    });
});

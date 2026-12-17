/**
 * The emergency services. Outside the west ring road stand a fire department, a
 * hospital, a police station and the city's maintenance yard, side by side.
 * Every truck has its own bay there. It drives out at the front when it is
 * needed, and comes home along the lane behind the buildings, in at the back.
 * Nothing ever appears or disappears on the road; only where nobody is near
 * enough to see it does a truck go much faster and straight through traffic, so
 * that help for the far side of the mountain still comes in time.
 * Adds its methods to CitySim; `sim.fleet` is the trucks, or null where there is
 * no such place (the driving school, the old town on its own).
 *
 * A unit is { kind: "engine" | "ambulance" | "police" | "crane" | "lamp", bay,
 * car, q: the job it is out on, or null }.
 */
NR.define(function (NR) {
    const G = NR.CITY, PI = Math.PI, OUT = 7, IN = 6, SIGHT = 190, RUSH = 34, P = {};
    const LENGTH = { engine: 8.6, ambulance: 6.4, police: 4.6, crane: 8.4, lamp: 8.4 };
    // Metres along the avenue. halls: the garages, from and to. bays: where the trucks stand.
    const HOUSES = [
        { id: "fire", name: "Fire Department", mark: "F", hall: [31, 49], rest: [49, 56.5], bays: [34.5, 40, 45.5], kind: "engine" },
        { id: "hospital", name: "City Hospital", mark: "H", hall: [99, 117], rest: [60.5, 99], bays: [102.5, 108, 113.5], kind: "ambulance" },
        { id: "police", name: "Police Station", mark: "P", hall: [123, 135.5], rest: [135.5, 155], bays: [126.5, 132], kind: "police" },
        { id: "maintenance", name: "City Maintenance", mark: "M", hall: [165, 194.5], rest: [159, 165], bays: [168.5, 174, 179.5, 185, 190.5], kind: "crane" }
    ];

    /** Part of a lane, or of the way across a junction, from s0 on. It knows the whole one as `base`. */
    const cut = (p, s0) => Object.assign(Object.create(p), p.at(s0), { a: p.a, len: p.len - s0, stopS: (p.stopS || 0) - s0, base: p.base || p, off: (p.off || 0) + s0 });

    /** Works out where everything stands. Null if the town has no stretch of road for it. */
    NR.depot = function (city) {
        const first = city.lanes.filter(l => l.k === 1 && !l.hill && l.x < city.bounds.x0 + 15).sort((a, b) => a.y - b.y)[1], over = first && first.next.length === 1 && first.next[0], second = over && over.lane;
        if (!second || over.turn || second.y + second.len - first.y < 200) return null;
        const E = city.bounds.x0, y0 = first.y, park = E - 20.5, back = E - 34.5, enter = y0 + 16, yard = (...a) => Object.assign(new NR.Piece(...a), { yard: true }), bend = (x, y, k, r, way) => yard(x, y, k, r * PI / 2, way, r);
        first.depot = second.depot = true; city.kerbs = city.kerbs.filter(l => !l.depot);
        const houses = HOUSES.map(h => ({ ...h, hall: h.hall.map(v => y0 + v), rest: h.rest.map(v => y0 + v), bays: h.bays.map(v => y0 + v), x: E - 20, y: y0 + (Math.min(h.hall[0], h.rest[0]) + Math.max(h.hall[1], h.rest[1])) / 2 }));
        const bays = houses.flatMap(h => h.bays.map((y, i) => ({ kind: h.id === "maintenance" && i > 2 ? "lamp" : h.kind, house: h.id, x: park, y })));
        /** The way out of a bay: over the apron and right, onto the avenue. */
        const out = b => { const y = b.y + OUT, onto = [first, over, second].find(p => y < p.y + p.len); return [yard(b.x, b.y, 0, first.x - OUT - b.x), bend(first.x - OUT, b.y, 0, OUT, 1), cut(onto, Math.max(0, y - onto.y)), ...(onto === over ? [second] : [])]; };
        /** The way in: off the avenue, round behind the buildings, and through the back door. */
        const home = b => [bend(first.x, enter - OUT, 1, OUT, 1), yard(first.x - OUT, enter, 2, first.x - OUT - back - IN), bend(back + IN, enter, 2, IN, -1), yard(back, enter + IN, 1, b.y - enter - IN * 2), bend(back, b.y - IN, 1, IN, -1), yard(back + IN, b.y, 0, b.x - back - IN)];
        // Where the pavement is crossed: no lamps, trees or signs may stand there.
        const gaps = houses.map(h => [h.bays[0] - 4, h.bays[h.bays.length - 1] + 5]).concat([[enter - 6, enter + 4]]);
        return { houses, bays, out, home, gaps, enter, back, front: E - 14.5, rear: E - 26.5, lanes: [first, second], turnIn: { lane: first, s: enter - OUT - y0 }, jail: { lane: second, s: houses[2].y - second.y },
            yard: { x0: back - 6, x1: E, y0: enter - 7, y1: y0 + 198 }, clear(x, y) { return x < E + 8 && x > back - 6 && gaps.some(([a, b]) => y > a && y < b); } };
    };

    Object.assign(NR.CitySim.prototype, {
        startFleet() {
            const D = this.city.depot; if (!D || this.school) return null;
            return D.bays.map((bay, i) => { const u = { id: i, kind: bay.kind, bay, q: null, car: { length: LENGTH[bay.kind], width: bay.kind === "police" ? 2 : 2.4, type: 2, rank: 0 } }; this.parkUnit(u); return u; });
        },
        /** Back in its bay. */
        parkUnit(u) { const b = u.bay; u.q = null; Object.assign(u.car, { x: b.x, y: b.y, a: 0, px: b.x, py: b.y, pa: 0, vf: 0, acc: 0, siren: false, crew: true, calm: true, see: { gap: 40, gapV: 0, who: null, stop: 40, why: "" } }); },

        // ── Who goes, and how ─────────────────────────────────────────────────
        /** A truck of this kind for a job at `at`: the nearest of those in their bays and those on their way back with nothing on board. */
        pick(kind, at) {
            const near = u => Math.hypot(u.car.x - at.x, u.car.y - at.y), free = this.fleet.filter(u => u.kind === kind && (!u.q || u.q.phase === "leave" && !u.q.cargo && !u.q.full && !u.q.route.piece.yard && u.q.t > 3));
            return free.sort((a, b) => near(a) - near(b))[0] || null;
        },
        /** The drive for a unit from wherever it is to s on a lane: { route, metres }, or null. `gates`: it may use the bridge that opens. */
        wayFor(u, lane, s, gates) {
            const r = u.q ? u.q.route : new NR.Route(this.city.depot.out(u.bay)), head = []; let i = r.i, p = r.piece, s0 = r.s;
            while (p && p.yard) { head.push(p); p = r.pieces[++i]; s0 = 0; }
            if (!p) return null;
            if (!p.from) { head.push(p); p = r.pieces[i + 1] || p.lane; s0 = 0; }
            const base = p.base || p, off = p.off || 0, lift = gates ? [] : this.city.lanes.filter(l => l.gate).map(l => l.id), way = this.city.plan(base, s0 + off, lane, s, new Set([...this.shut, ...lift])) || this.city.plan(base, s0 + off, lane, s, new Set(lift));
            if (!way) return null;
            const past = r.pieces.slice(Math.max(0, r.i - 6), r.i).filter(q => !q.yard), pieces = head.concat(p, way.slice(1)), end = way.length === 1 ? s - off : s, route = new NR.Route(past.concat(pieces), r.s, end); route.i = past.length;
            return { route, metres: route.left() };
        },
        /** Turns a truck round for home. False if there is no way there at all. */
        sendHome(q) {
            const D = this.city.depot, way = this.wayFor(q.unit, D.turnIn.lane, D.turnIn.s); if (!way) return false;
            const r = way.route, n = r.pieces.length - 1, last = Object.create(r.pieces[n]); Object.assign(last, { len: r.endS, stopS: 1e4, base: last.base || r.pieces[n] });   // the avenue ends for it at the turning
            r.pieces[n] = last; r.pieces.push(...D.home(q.unit.bay)); r.endS = Infinity; q.route = r; q.past = r.i; return true;
        },

        // ── On the road ───────────────────────────────────────────────────────
        /** Is nobody near enough to see this car? */
        unseen(c) { return [this.player && this.player.car, this.walker, this.watched].every(e => !e || Math.hypot(e.x - c.x, e.y - c.y) > SIGHT); },
        /** Out of sight a truck drives through everything. Before anybody can see it, it has to be clear of other cars again. */
        ghosting(q) {
            if (!this.fleet || this.tick % 5 && q.ghost !== undefined) return; const c = q.car;
            q.far = this.unseen(c);
            if (q.far) q.ghost = true; else if (q.ghost) q.ghost = this.movers.some(o => o !== c && o !== q.cargo && Math.abs(o.x - c.x) < 12 && Math.abs(o.y - c.y) < 12 && NR.boxHit(c, o, c.length + 1, c.width, o.length, o.width));
        },
        ghostPace(q) { const p = q.route.piece; return q.far ? Math.min(RUSH, p.turn || p.yard ? 15 : RUSH, p.pace(q.route.s) * 2) : 7; },
        /** Is this truck at the yard, or about to turn in? */
        atYard(q) { const r = q.route, n = r.pieces[r.i + 1]; return !!r.piece.yard || !!(n && n.yard && r.piece.len - r.s < 16); },
        /** One step for a truck that drives like everybody else. `obey`: also at traffic lights. Returns metres of route left. */
        cruise(q, obey) {
            const c = q.car, r = q.route, e = c.see, dt = NR.DT, left = r.left(), yard = this.atYard(q); c.px = c.x; c.py = c.y; c.pa = c.a; this.ghosting(q);
            if (q.ghost) e.gap = e.stop = 40;
            else if (this.tick % 5 === 0) { if (yard) { q.want = 0; e.gap = this.wayClear(q, 0); e.gapV = 0; e.stop = 40; } else this.look(c, r, e); }
            const v = q.ghost ? Math.min(this.ghostPace(q), Math.sqrt(Math.max(0, left) * 4)) : Math.min(r.piece.yard ? 5 : r.piece.turn ? 5.5 : 12, r.piece.pace(r.s), Math.sqrt(Math.max(0, left) * 4), e.gap < 38 ? Math.sqrt(Math.max(0, e.gap - 3) * 5) + e.gapV * 0.6 : 99, obey && e.stop < 38 ? Math.sqrt(Math.max(0, e.stop - 0.5) * 5) : 99);
            c.vf += NR.clamp(v - c.vf, -8 * dt, (q.far ? 9 : 3) * dt); if (c.vf < 0.05) c.vf = 0;
            q.stuck = c.vf < 0.3 && !(obey && /light|drawbridge/.test(e.why)) ? q.stuck + dt : 0;
            const m = c.vf * dt, t = NR.clamp(-(q.lat || 0), -m * 0.35, m * 0.35); q.lat = (q.lat || 0) + t; q.yaw = m > 0 ? (q.yaw || 0) + (Math.atan(t / m) - (q.yaw || 0)) * Math.min(1, 5 * dt) : q.yaw || 0;
            r.move(m); r.at(0, P); c.x = P.x + Math.sin(P.a) * q.lat; c.y = P.y - Math.cos(P.a) * q.lat; c.a = P.a - q.yaw; return left;
        },

        // ── The police ────────────────────────────────────────────────────────
        /** Is there still something wrong at the place a police car was sent to? */
        trouble(at) { return this.wrecks.concat(this.fallen).some(o => Math.hypot(o.x - at.x, o.y - at.y) < 40 && ["engine", "ambulance", "crane"].some(k => this.due(k, o))); },
        officers(q, spots) { const t = q.car, cs = Math.cos(t.a), sn = Math.sin(t.a); q.staff = spots.map(([f, s], i) => { const e = i ? 1.4 : -1.4, x = t.x - sn * e, y = t.y + cs * e, o = { x, y, px: x, py: y, a: t.a, vf: 0, walk: 0, pose: "", calm: true }; this.send(o, t.x + cs * f - sn * s, t.y + sn * f + cs * s, 2.6); return o; }); },
        stepPolice(q) {
            const c = q.car;
            if (q.arrest) return this.stepArrest(q);
            if (this.tick % 30 === 0) q.quiet = this.trouble(q.goal) ? 0 : (q.quiet || 0) + 0.5;
            if (q.quiet > (q.phase === "coming" ? 0.5 : 4)) return this.depart(q);
            if (q.phase === "coming") { if (Math.hypot(q.goal.x - c.x, q.goal.y - c.y) < 36) q.side = -0.5; return void this.arrive(q); }   // pulls over, out of the way of the others
            for (const o of q.staff) if (this.march(o)) o.a += NR.wrapAngle(c.a + PI - o.a) * 0.1;   // facing the traffic that comes up behind
        },
        /** Somebody is holding up a ship. Sends a car for them, if there is one. */
        callPolice() {
            const d = this.player; if (this.rescues.some(q => q.arrest)) return;
            if (!this.help || !this.fleet) return this.arrested();   // nobody to be seen, but the law is the law
            const q = this.dispatch("police", this.walker || d.car, true); if (q) q.arrest = true;
        },
        blocking() { const d = this.player, on = this.draw && this.draw.phase === "clear" ? this.onBridge() : []; return !!d && (this.walker ? on.includes(this.walker) || on.includes(d.car) : on.includes(d.car)); },
        stepArrest(q) {
            const d = this.player, who = this.walker || d.car;
            if (q.phase === "coming") {
                if (!this.blocking()) return this.depart(q);       // gone just in time
                const near = Math.hypot(who.x - q.car.x, who.y - q.car.y), left = this.driveRescue(q, Math.max(0, near - 9));
                if (near < 10.5 || left < 1 || q.stuck > 4 && near < 45 || q.t > q.limit) { q.phase = "work"; q.t = 0; q.car.vf = 0; this.officers(q, [[3.4, -1.6], [3.4, 1.6]]); for (const o of q.staff) this.send(o, who.x + (o.x - who.x) * 0.15, who.y + (o.y - who.y) * 0.15, 3.4); this.emit("caught", d); }
                return;
            }
            d.hold = Math.max(d.hold, 0.3); if (this.walker) this.walker.held = this.time + 0.2;
            if (q.staff.map(o => this.march(o)).every(Boolean) && q.t > 2.5 || q.t > 14) { this.arrested(); this.depart(q); }
        },
        /** Off to the station. The taxi waits outside, and whoever sat in it has found another one. */
        arrested() {
            const d = this.player, J = this.city.depot && this.city.depot.jail; this.stepIn(true);
            this.riders = this.riders.filter(r => r.d !== d); Object.assign(d, { job: null, hold: 0, jam: 0, off: 0, helped: 0, stuck: 0, gazing: false });
            if (J) { let s = J.s; for (let k = 0; k < 8; k++) { const p = J.lane.at(s); if (!this.movers.some(o => o !== d.car && Math.hypot(o.x - p.x, o.y - p.y) < 9)) break; s += 6; } d.place(J.lane, Math.min(s, J.lane.len - 14)); } else this.recover(d);
            Object.assign(d.car, { whirl: 0 }); this.list(); this.emit("arrest", d);
        }
    });
    NR.BRIDGE_FINE = 500;
});

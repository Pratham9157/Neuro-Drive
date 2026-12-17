/**
 * The living city: everyday traffic, people on foot, and drivers, who are
 * either the player or an evolved brain. Everyone sees the road through the
 * same look() function; only what they do with it differs.
 */
NR.define(function (NR) {
    const G = NR.CITY, C = NR.CAR, SIZES = [[4.5, 1.95], [5.2, 2.1], [9.5, 2.5]], FREE = { project() { }, delta: () => 0 }, FLAT = { a: 0 }, SEE = 40;
    NR.CITY_SEE = SEE;
    NR.CITY_INPUTS = ["route 7 m", "route 15 m", "route 30 m", "lane offset", "gap ahead", "closing in", "stop line", "speed", "bias", "brake: road", "brake: line"];
    const PEDAL = 5;                                               // how fast a foot moves, in full pedals per second
    const WET = 0.85;                                              // brains cannot see rain, so in the wet their speed sense reads higher and they slow down
    const FEET = { coast: 2.4, hand: 13 };                         // a person's car rolls to a stop by itself, and Space is a real brake
    const REACT = 2;                                               // seconds of warning for crossing cars
    const P = {}, X = new Float64Array(32), Y = new Float64Array(32), A = new Float64Array(32);

    function segDist(x, y, ax, ay, bx, by) {
        const dx = bx - ax, dy = by - ay, t = NR.clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
        return Math.hypot(x - ax - dx * t, y - ay - dy * t);
    }

    /** A usable city genome, or null. Brains saved before the two "must brake" senses existed get them wired in with no effect yet. */
    NR.cityGenome = function (g) {
        const n = NR.CITY_INPUTS.length, old = n - 2;
        if (NR.validGenome(g, n)) return g;
        if (!NR.validGenome(g, old)) return null;
        const up = id => id < old ? id : id + 2, nodes = g.nodes.map(q => ({ ...q, id: up(q.id) })), conns = g.conns.map(c => ({ ...c, from: up(c.from), to: up(c.to) }));
        nodes.splice(old, 0, { id: old, type: 0, depth: 0 }, { id: old + 1, type: 0, depth: 0 });
        for (const a of [old, old + 1]) for (const b of [n, n + 1]) conns.push({ from: a, to: b, w: 0, on: true });
        return { nodes, conns };
    };

    /** Fill a brain's inputs from what look() found. Taxis and everyday traffic share this. */
    function feel(I, c, route, v, offset, top) {
        I[0] = aim(c, route, 7); I[1] = aim(c, route, 15); I[2] = aim(c, route, 30);
        const closing = v.gap < SEE ? c.vf - v.gapV : 0;
        I[3] = NR.clamp(offset / 3, -1, 1);
        I[4] = 1 - v.gap / SEE; I[5] = NR.clamp(closing / G.limit, -1, 1);
        I[6] = 1 - v.stop / SEE; I[7] = c.vf / top; I[8] = 1;
        // How hard it has to brake to stop in time, where 1 is an emergency stop (10 m/s²).
        I[9] = closing > 0 ? Math.min(1, closing * closing / (20 * Math.max(0.4, v.gap - 1.5))) : 0;
        I[10] = v.stop < SEE && c.vf > 0 ? Math.min(1, c.vf * c.vf / (20 * Math.max(0.4, v.stop))) : 0;
    }
    function aim(c, route, d) { route.at(d, P); return NR.clamp(NR.wrapAngle(Math.atan2(P.y - c.y, P.x - c.x) - c.a) * 1.6, -1, 1); }

    /** The yardstick and the stand-in: textbook steering and braking, no learning. */
    NR.carefulDriver = function (d) {
        const c = d.car, e = d.seen, p = d.route.at(4 + c.vf * 0.5), far = d.route.at(8 + c.vf * 1.3);
        const bend = Math.abs(NR.wrapAngle(far.a - d.route.angle));
        const want = Math.min(bend > 0.25 ? 5.5 : 13, Math.sqrt(Math.max(0, e.stop - 1) * 7), Math.sqrt(Math.max(0, e.gap - 3) * 7) + e.gapV * 0.6);
        d.control.steer = NR.clamp(NR.wrapAngle(Math.atan2(p.y - c.y, p.x - c.x) - c.a) * 3, -1, 1);
        d.control.throttle = NR.clamp((want - c.vf) * 0.5, -0.8, 0.45);
    };

    /** A car with real physics that follows a route. With `auto` on its brain drives; otherwise `input` does. */
    class Driver {
        constructor(sim, lane, s, genome) {
            this.sim = sim; this.auto = true; this.setBrain(genome);
            this.inputs = new Float64Array(NR.CITY_INPUTS.length);
            this.seen = { gap: SEE, gapV: 0, who: null, stop: SEE, why: "" };
            this.control = { steer: 0, throttle: 0 }; this.input = { steer: 0, throttle: 0 };
            this.stats = { rides: 0, reds: 0, bumps: 0, scares: 0, metres: 0, resets: 0 };
            this.want = 0; this.helped = 0; this.hold = 0; this.offset = 0; this.off = 0; this.jam = 0; this.ticks = sim.rand.int(6); this.job = null;
            this.place(lane, s);
        }
        setBrain(g) { this.genome = g; this.net = g ? new NR.Net(g) : null; }
        place(lane, s) {
            const p = lane.at(s);
            this.car = Object.assign(NR.makeCar({ at: () => ({ ...p, i: 0 }), project() { } }, 0, 0), { rank: 0, driver: this, length: C.length, width: C.width });
            this.route = new NR.Route([lane], s); this.lane = lane; this.stuck = 0; this.offset = 0;
        }
        /** Plan a drive from wherever the car is. */
        go(lane, s) {
            const { city, shut } = this.sim, c = this.car, r = this.route, p = r.piece;
            let head = [], from = p, at = r.s;
            if (Math.abs(this.offset) > 3 || Math.abs(NR.wrapAngle(c.a - r.angle)) > 1.2) { const h = city.locate(c.x, c.y, c.a); from = h.lane; at = h.s; }
            else if (!p.from) { head = [p]; from = p.lane; }       // already turning: finish that first
            else { const t = r.pieces[r.i + 1]; if (t && p.len - r.s < 16 && !shut.has(t.lane.id)) { head = [p, t]; from = t.lane; } }   // too late to change its mind about this junction
            const way = city.plan(from, head.length ? 0 : at, lane, s, shut) || city.plan(from, head.length ? 0 : at, lane, s);
            this.route = new NR.Route(head.concat(way), at, s);
        }

        sense() {
            this.sim.look(this.car, this.route, this.seen);
            feel(this.inputs, this.car, this.route, this.seen, this.offset, G.limit * (this.sim.grip < 1 ? WET : 1));
        }
        think() {
            const foot = this.control.throttle;
            this.sense();
            if (!this.net || this.helped > 0) NR.carefulDriver(this);
            else { const o = this.net.run(this.inputs); this.control.steer = o[0]; this.control.throttle = o[1] * (o[1] > 0 ? 0.45 : 0.8); }
            this.want = this.control.throttle; this.control.throttle = foot;
        }

        step() {
            const c = this.car, sim = this.sim, city = sim.city;
            this.offset = this.route.follow(c);
            c.rank = sim.school ? 3 : this.route.piece.rank || 0;   // traffic cannot see learners, so learners give way to all of it
            if (this.ticks++ % 3 === 0) { if (this.auto) this.think(); else if (this.ticks % 2) this.sense(); }
            // A foot takes a moment to move, like the steering wheel does.
            this.control.throttle += NR.clamp(this.want - this.control.throttle, -PEDAL * NR.DT, PEDAL * NR.DT);
            let u = this.auto ? this.control : Object.assign(this.input, FEET);
            // A brain has no reverse gear: braking at a standstill just holds the car.
            if (this.hold <= 0) this.gazing = false;
            if (this.hold > 0) { this.hold -= NR.DT; u = { steer: this.gazing && this.auto ? u.steer : 0, throttle: c.vf > 0.4 ? this.gazing ? -0.45 : -0.7 : 0, handbrake: !this.gazing || c.vf < 0.5 }; }
            else if (this.auto && u.throttle < 0 && c.vf < 0.5) u = { steer: u.steer, throttle: 0, handbrake: true };
            NR.stepCar(c, u, FREE, sim.grip);
            this.stats.metres += Math.abs(c.vf) * NR.DT;
            // Which lane is this, and did the car just cross its stop line on red?
            if (this.ticks % 10 === 0) this.lane = city.locate(c.x, c.y, c.a).lane;
            const l = this.lane, e = l.end, now = l.len + (c.x - e.x) * e.ux + (c.y - e.y) * e.uy, was = l.len + (c.px - e.x) * e.ux + (c.py - e.y) * e.uy, nose = C.length / 2;
            if (was + nose <= l.stopS + 1.5 && now + nose > l.stopS + 1.5 && Math.abs((c.y - e.y) * e.ux - (c.x - e.x) * e.uy) < 3.5 && Math.cos(c.a) * e.ux + Math.sin(c.a) * e.uy > 0.5 && city.light(l.to, l.axis, sim.time) === 2) { this.stats.reds++; sim.emit("red", this); }
        }

        /** What made the brain do that? Mute each input in turn and see how far the outputs move. */
        explain() {
            const base = Array.from(this.net.run(this.inputs)), steer = [], throttle = [], q = Float64Array.from(this.inputs);
            for (let i = 0; i < q.length; i++) { q[i] = 0; const o = this.net.run(q); steer.push(base[0] - o[0]); throttle.push(base[1] - o[1]); q[i] = this.inputs[i]; }
            this.net.run(this.inputs);
            return { steer, throttle, out: base };
        }
    }

    class CitySim {
        constructor({ city, seed = 1, cars = 85, people = 150, grip = 1, school = false, jumpy = false }) {
            Object.assign(this, { city, grip, school, jumpy, net: null, feel: new Float64Array(NR.CITY_INPUTS.length), time: 0, tick: 0, rand: NR.rng(seed), events: [], drivers: [], cars: [], people: [], movers: [], player: null, near: [], honked: 0, claims: new Map(), closures: [], riders: [], shut: new Set(), walls: [], hazards: false, hazardAt: 25, walker: null, footprint: null, draw: null, posts: null, lamps: null, crews: [], real: false, help: true, watched: null, loose: [], wrecks: [], rescues: [], fallen: [], stains: [], fleet: null });
            this.draw = this.startBridge(); this.cable = this.startCable(); this.fleet = this.startFleet();
            for (let i = 0; i < cars; i++) {
                const roll = this.rand(), type = roll < 0.62 ? 0 : roll < 0.94 ? 1 : 2;
                const c = { id: i, type, length: SIZES[type][0], width: SIZES[type][1], v0: this.rand.range(10.5, 14), vf: 8, acc: 0, stun: 0, wait: 0, signal: 0, rank: 0, see: { gap: SEE, gapV: 0, who: null, stop: SEE, why: "" }, x: 0, y: 0, a: 0 };
                if (this.spawn(c)) this.cars.push(c);
            }
            for (let i = 0; i < people; i++) {
                let n; do n = this.rand.pick(city.nodes); while (!n.ways || n.wild);
                const p = { id: i, n, q: this.rand.int(4), pace: this.rand.range(1.15, 1.75), side: this.rand.range(-1.3, 1.3), x: 0, y: 0, a: 0, ox: 0, oy: 0, road: false, vf: 0, stall: 0, scared: 0, walk: this.rand() * 6 };
                this.nextWalk(p); if (!p.wait) p.t = this.rand();
                this.people.push(p); this.movePerson(p);
            }
            this.list();
        }
        /** Give every everyday car this brain for its pedals. Without one they use a textbook car-following formula. */
        teachTraffic(g) { this.net = g ? new NR.Net(g) : null; }
        list() { this.movers = this.cars.concat(this.drivers.map(d => d.car), this.crews.map(q => q.truck), this.loose, this.rescues.map(q => q.car)); }
        emit(type, who, more) { if (this.events.length < 60) this.events.push({ type, who, ...more }); }

        /** Put a car at a random empty spot, well away from `far` if given. */
        spawn(c, far) {
            for (let k = 0; k < 60; k++) {
                const l = this.rand.pick(this.city.lanes), s = this.rand.range(6, l.stopS - 6), p = l.at(s);
                if (this.shut.has(l.id) || l.gate && this.bridgeShut()) continue;
                if (far && Math.hypot(p.x - far.x, p.y - far.y) < 130) continue;
                if (this.cars.some(o => o !== c && Math.hypot(o.x - p.x, o.y - p.y) < 13) || this.drivers.some(d => Math.hypot(d.car.x - p.x, d.car.y - p.y) < 16)) continue;
                c.route = new NR.Route([l], s); this.extend(c);
                Object.assign(c, p, { px: p.x, py: p.y, pa: p.a, wait: 0 });
                return true;
            }
            return false;
        }
        /** Traffic has no destination: it just keeps picking turns. */
        extend(c) {
            const r = c.route;
            while (r.pieces.length - r.i < 5) { const all = r.pieces[r.pieces.length - 1].next, open = this.shut.size ? all.filter(t => !this.shut.has(t.lane.id)) : all, pool = open.length ? open : all; let t = this.rand.pick(pool); if (t.lane.hill && !t.src.hill && this.rand() < 0.6) t = this.rand.pick(pool); r.pieces.push(t, t.lane); }
            if (r.i > 4) { r.pieces.splice(0, r.i); r.i = 0; }
        }

        /**
         * What lies ahead on a route: the nearest thing in the way, and the next
         * place to stop. Crossing cars and people count where they will be in a
         * moment, which is what makes left turns wait for a gap.
         */
        look(c, route, out) {
            const range = Math.min(SEE, 12 + Math.abs(c.vf) * 2.6), half = (c.length || C.length) / 2, n = Math.ceil((range - half) / 2);
            out.gap = SEE; out.gapV = 0; out.who = null;
            for (let i = 0; i <= n; i++) { route.at(half + i * 2, P); X[i] = P.x; Y[i] = P.y; A[i] = P.a; }
            const fx = Math.cos(c.a), fy = Math.sin(c.a), reach = (range + 16) ** 2;
            const far = o => { const dx = o.x - c.x, dy = o.y - c.y; return dx * dx + dy * dy > reach || dx * fx + dy * fy < -14; };
            const check = (o, len, wid, sweep, room) => {
                const ca = Math.cos(o.a), sa = Math.sin(o.a), h = (len - wid) / 2, f = h + sweep, clear = wid / 2 + room;
                for (let i = 0; i <= n && i * 2 < out.gap; i++) {
                    if (segDist(X[i], Y[i], o.x - ca * h, o.y - sa * h, o.x + ca * f, o.y + sa * f) > clear) continue;
                    out.gap = i * 2; out.gapV = Math.max(0, o.vf * Math.cos(o.a - A[i])); out.who = o;
                }
            };
            for (const o of this.movers) {
                if (o === c || far(o)) continue;
                const crossing = Math.cos(o.a - c.a) < 0.6 && o.vf > 1.5 && !o.giving && (o.rank || 0) <= (c.rank || 0);
                check(o, o.length, o.width, crossing ? o.vf * REACT : 0, o.siren ? 0.85 : 1.25);   // a truck with a siren keeps to the middle, so there is room beside it
            }
            for (const p of this.people) if (p.road && !far(p)) check(p, p.hurt ? 1.7 : 0.6, 0.6, p.vf * 1.6, 1.45);
            for (const q of this.rescues) for (const m of q.staff) if (!far(m)) check(m, 0.6, 0.6, 0, 1.3);
            if (this.walker && !this.walker.cabin && !far(this.walker)) check(this.walker, 0.6, 0.6, this.walker.vf * 1.2, 1.35);
            this.stopAhead(c, route, half, out);
        }

        stopAhead(c, route, half, out) {
            out.stop = SEE; out.why = ""; c.giving = false;
            const end = route.left() - half;
            if (end < SEE) { out.stop = Math.max(0, end); out.why = "arriving"; }
            const gate = this.gateAhead(route, half, SEE);
            if (gate < out.stop && (gate > c.vf * c.vf / 16 || this.draw.booms.some(b => b.down))) { out.stop = Math.max(0, gate); out.why = "drawbridge"; }
            const works = this.worksAhead(route, half, SEE);
            if (works < out.stop && works > c.vf * c.vf / 16) { out.stop = Math.max(0, works); out.why = "roadworks"; }
            let i = route.i, d = -route.s;
            if (!route.pieces[i].from) d += route.pieces[i++].len;
            const l = route.pieces[i], turn = route.pieces[i + 1];
            if (!l || !turn) return;
            d += l.stopS - half;
            if (d < -1.5 || d >= out.stop) return;
            const light = this.city.light(l.to, l.axis, this.time);
            if (light === 2 || (light === 1 && d > c.vf * c.vf / 9)) { out.stop = Math.max(0, d); out.why = light === 2 ? "red light" : "amber light"; }
            else if (d < 14 && this.full(turn.lane, c)) { out.stop = Math.max(0, d); out.why = "junction is full"; const e = this.claim(l.to, c); if (e) e.ok = false; }
            else if (!l.to.signal && l.to.ways > 2 && d < 28 && !this.mayEnter(c, l.to, turn, d, out)) { out.stop = Math.max(0, d); out.why = "giving way"; c.giving = true; }
        }
        /** Is the far side of the junction blocked by standing traffic? */
        full(lane, me) {
            return this.movers.some(o => {
                if (o === me || o.vf > 1.5) return false;
                const dx = o.x - lane.x, dy = o.y - lane.y, s = dx * lane.ux + dy * lane.uy;
                return s > -3 && s < 8 && Math.abs(dy * lane.ux - dx * lane.uy) < 2;
            });
        }

        stepTraffic(c) {
            if (c.wreck) return this.stepWreck(c);
            const dt = NR.DT, r = c.route;
            c.px = c.x; c.py = c.y; c.pa = c.a;
            if ((this.tick + c.id) % 5 === 0) {
                const lane = r.piece.from, turn = lane ? r.pieces[r.i + 1] : r.piece, to = lane ? r.piece.len - r.s : 0, e = c.see, v = c.vf;
                c.rank = turn.rank; c.signal = turn.turn && to < 32 ? turn.turn : 0;
                let v0 = Math.min(c.v0, r.piece.pace(r.s)) * (this.grip < 1 ? 0.85 : 1);
                if (turn.turn) v0 = Math.min(v0, Math.sqrt((turn.turn > 0 ? 25 : 38) + 4 * to));
                this.look(c, r, e);
                // Intelligent Driver Model: ease off as the gap shrinks towards a speed-dependent safe distance.
                const want = 2.2 + Math.max(0, v * 0.9 + v * (v - e.gapV) / 4.9), line = 0.8 + Math.max(0, v * 0.5 + v * v / 4.9);
                const brake = Math.max(e.gap < SEE ? (want / Math.max(0.3, e.gap)) ** 2 : 0, e.stop < SEE ? (line / Math.max(0.2, e.stop)) ** 2 : 0);
                c.acc = NR.clamp(2.2 * (1 - (v / v0) ** 4 - brake), -8, 2.2);
                if (this.net) {
                    // Same brain and pedals as a taxi. They run on rails, so a reflex they cannot unlearn still brakes in a real emergency and never creeps the last metre.
                    feel(this.feel, c, r, e, 0, Math.min(c.v0, r.piece.pace(r.s)) * (this.grip < 1 ? WET : 1));
                    const u = this.net.run(this.feel)[1], need = Math.max(this.feel[9], this.feel[10]) * 10;
                    c.acc = Math.min(u > 0 ? Math.min(2.6, u * 6.2) : u * 15 * Math.sqrt(this.grip), need > 5 ? -need * 1.15 : e.gap < 1.5 || e.stop < 0.5 ? -4 : 9);
                }
                if (this.jumpy) { if (this.rand() < 0.004) c.panic = 1.8; if ((c.panic -= dt * 5) > 0) c.acc = -7; }
                c.calm = v < 0.4 && (/light|drawbridge|roadworks/.test(e.why) || !!e.who && !!e.who.calm); c.wait = v < 0.4 && !c.calm ? c.wait + dt * 5 : 0;   // patient behind a red light or an open bridge
                const p = this.player;
                if (p && c.wait > 3.5 && e.who === p.car && this.time - this.honked > 2.5) { this.honked = this.time; this.emit("honk", null, { x: c.x, y: c.y }); }
                if (c.wait > 24) { if (this.spawn(c, p && p.car)) { c.vf = 5; return; } c.wait = 0; }
            }
            if (c.stun > 0) { c.stun -= dt; c.vf = 0; return; }
            c.vf = NR.clamp(c.vf + c.acc * dt, 0, 18);
            if (c.vf > 0 && this.blocked(c)) c.vf = 0;
            const off = c.ease || c.aside || this.rescues.length;
            if (!c.vf && !off) return;
            if (c.vf) { r.move(c.vf * dt); this.extend(c); }
            r.at(0, c); if (off) this.offRail(c);
        }

        /** Is a taxi about to be touched by this car's next move? */
        blocked(c) {
            for (const d of this.drivers) {
                const o = d.car, dx = o.x - c.x, dy = o.y - c.y;
                if (dx * dx + dy * dy > 81 || dx * Math.cos(c.a) + dy * Math.sin(c.a) < 0) continue;
                c.route.at(0.5 + c.vf * 0.12, P);
                if (NR.boxHit(P, o, c.length, c.width, o.length, o.width) && !NR.boxHit(c, o, c.length, c.width, o.length, o.width)) return true;
            }
            return false;
        }

        // ── Snapshots ─────────────────────────────────────────────────────────
        /** The scene around one driver as plain data, so a crash can be replayed as a lesson. Null if the car is not settled in a lane. */
        snapshot(d) {
            const code = p => p.from ? p.id : [p.src.id, p.src.next.indexOf(p)], car = (c, r) => ({ type: c.type || 0, vf: Math.max(0, c.vf), v0: c.v0 || 12.5, s: r.s, pieces: r.pieces.slice(r.i, r.i + 7).map(code) });
            const r = d.route, end = r.pieces[r.pieces.length - 1];
            if (!r.piece.from || Math.abs(d.offset) > 1.2 || r.s < 2 || d.car.wreck) return null;
            return {
                time: this.time, grip: this.grip, lights: this.city.lights, me: { lane: r.piece.id, s: r.s, vf: Math.max(0, d.car.vf), to: end.id, f: NR.clamp(r.endS / end.len, 0.1, 0.8) },
                cars: this.cars.filter(c => !c.wreck).map(c => car(c, c.route)).concat(this.drivers.filter(o => o !== d && !o.car.wreck).map(o => car(o.car, o.route))),
                people: this.people.filter(p => !p.hurt && !p.watch && Math.hypot(p.x - d.car.x, p.y - d.car.y) < 160).map(p => ({ ...p, at: null, n: p.n.id, go: { n: p.go.n.id, q: p.go.q, arm: p.go.arm }, from: p.from && { n: p.from.n.id, q: p.from.q } }))
            };
        }
        static restore(city, snap) {
            const sim = new CitySim({ city, seed: 1, cars: 0, people: 0, grip: snap.grip, school: true }), node = o => ({ ...o, n: city.nodes[o.n] });
            sim.time = snap.time;
            snap.cars.forEach((o, id) => {
                const c = { id, type: o.type, length: SIZES[o.type][0], width: SIZES[o.type][1], v0: o.v0, vf: o.vf, acc: 0, stun: 0, wait: 0, signal: 0, rank: 0, see: { gap: SEE, gapV: 0, who: null, stop: SEE, why: "" } };
                c.route = new NR.Route(o.pieces.map(p => p.length ? city.lanes[p[0]].next[p[1]] : city.lanes[p]), o.s);
                sim.extend(c); c.route.at(0, c); Object.assign(c, { px: c.x, py: c.y, pa: c.a }); sim.cars.push(c);
            });
            sim.people = snap.people.map(p => ({ ...node(p), go: node(p.go), from: p.from && node(p.from) }));
            sim.list();
            return sim;
        }

        // ── People ────────────────────────────────────────────────────────────
        nextWalk(p) {
            const all = this.city.walks(p.n, p.q), opts = all.filter(w => !(p.from && w.n === p.from.n && w.q === p.from.q)), go = p.go = this.rand.pick(opts.length ? opts : all);
            p.blocked = false;
            const a = this.city.cornerAt(p.n, p.q), b = this.city.cornerAt(go.n, go.q);
            Object.assign(p, { t: 0, wait: go.arm >= 0, ax: a[0], ay: a[1], bx: b[0], by: b[1], len: Math.hypot(b[0] - a[0], b[1] - a[1]), a: Math.atan2(b[1] - a[1], b[0] - a[0]) });
        }
        movePerson(p) {
            const ux = (p.bx - p.ax) / p.len, uy = (p.by - p.ay) / p.len, d = p.t * p.len;
            p.x = p.ax + ux * d - uy * p.side + p.ox; p.y = p.ay + uy * d + ux * p.side + p.oy;
        }
        stepPerson(p) {
            if (p.hurt) return this.stepHurt(p);
            if (p.watch) return this.stepWatch(p);
            if (p.detour) return this.stepDetour(p);
            const dt = NR.DT, go = p.go;
            p.px = p.x; p.py = p.y; p.vf = (p.angry > 0 || p.gaze > this.time) && !p.road ? 0 : p.pace;   // stands there shaking a fist
            if (p.angry > 0) p.angry -= dt;
            if (p.wait && !p.n.signal) this.nextWalk(p);           // this crossing lost its lights
            if (p.wait) {
                p.vf = 0;
                if ((this.tick + p.id) % 12 === 0) { const ax = go.arm % 2; if (this.city.light(p.n, ax, this.time) === 2 && this.city.redLeft(p.n, ax, this.time) > p.len / p.pace + 0.6) p.wait = false; }
            } else {
                if (go.arm >= 0) {                                 // do not walk into a car that is standing on the crossing
                    const cs = Math.cos(p.a), sn = Math.sin(p.a);
                    if ((this.tick + p.id) % 4 === 0) p.blocked = this.movers.some(o => { const dx = o.x - p.x, dy = o.y - p.y, f = dx * cs + dy * sn; return dx * dx + dy * dy < 16 && f > 0 && f < 3.2 && Math.abs(dy * cs - dx * sn) < 2.6; });
                    p.stall = p.blocked ? p.stall + dt : Math.max(0, p.stall - dt);
                    if (p.blocked && p.stall < 2.5) p.vf = 0;
                }
                // In the live city nobody walks through a car: they go round it, or wait.
                if (this.real && p.vf && (this.tick + p.id) % 4 === 0) {
                    const x = p.x + Math.cos(p.a) * 0.7, y = p.y + Math.sin(p.a) * 0.7, list = p.road || go.arm >= 0 ? this.movers : this.wrecks.concat(this.drivers.map(d => d.car));
                    p.held = list.some(o => Math.abs(o.x - x) < 7 && Math.abs(o.y - y) < 7 && Math.abs(o.vf) < 1.5 && this.city.over(o, x, y, 0.3));
                    if (p.held && this.time - (p.tried || -9) > 1) { p.tried = this.time; if (this.walkRound(p)) return this.stepDetour(p); }
                }
                if (this.real && p.held) p.vf = 0;
                p.t += p.vf * dt / p.len;
                if (p.t >= 1) { p.from = { n: p.n, q: p.q }; p.n = go.n; p.q = go.q; this.nextWalk(p); }
            }
            p.walk += p.vf * dt;
            const along = p.t * p.len;
            p.road = p.go.arm >= 0 && !p.wait && along > 2 && along < p.len - 2;
            this.dodge(p, dt); if (!p.hurt) this.movePerson(p);
        }
        /** People jump clear of any car about to reach them, and shout at ones that only just miss. In the live city a person driving fast gives them no time to (casualty.js). */
        dodge(p, dt) {
            let moved = false;
            for (const c of this.wrecks) {                         // a car sliding their way
                const dx = p.x - c.x, dy = p.y - c.y, v = Math.hypot(c.vx, c.vy); if (v < 2 || dx * dx + dy * dy > 200) continue;
                const f = (dx * c.vx + dy * c.vy) / v, l = (dy * c.vx - dx * c.vy) / v; if (f < -2.5 || f > 3 + v * 0.5 || Math.abs(l) > 2.9) continue;
                const k = (l >= 0 ? 1 : -1) * 7.5 * dt; p.ox -= c.vy / v * k; p.oy += c.vx / v * k; moved = true; p.scared = 3;
            }
            for (const d of this.drivers) {
                if (this.runsOver && this.runsOver(p, d)) return this.knockDown(p, d);
                const c = d.car, dx = p.x - c.x, dy = p.y - c.y;
                if (Math.abs(c.vf) < 1.5 || dx * dx + dy * dy > 900) continue;
                const cs = Math.cos(c.a), sn = Math.sin(c.a), f = (dx * cs + dy * sn) * Math.sign(c.vf), l = dy * cs - dx * sn;
                if (f < -2.6 || f > 2.6 + Math.abs(c.vf) * 0.32 || Math.abs(l) > 2.7) continue;
                const upset = !(p.angry > 0);
                if (Math.abs(l) > 1.5) { if (upset && Math.abs(c.vf) > 5 && f < 2.6) { p.angry = 3; p.at = c; this.emit("shout", d, { x: p.x, y: p.y, person: p }); } continue; }
                const late = this.real && !d.auto && Math.abs(c.vf) >= NR.HURT, k = (l >= 0 ? 1 : -1) * (late ? 1.5 : 7.5) * dt;
                p.ox -= sn * k; p.oy += cs * k; moved = true;
                if (p.scared <= 0 && !late) { d.stats.scares++; p.angry = 3.5; p.at = c; this.emit("scare", d, { x: p.x, y: p.y, person: p }); }
                p.scared = 3;
            }
            p.scared -= dt;
            if (!moved) { p.ox *= 1 - dt * 1.2; p.oy *= 1 - dt * 1.2; }
        }

        // ── Collisions for cars with real physics ─────────────────────────────
        /** Returns the hardest thing this car ran into, or null. With push off it only looks. */
        collide(c, push = true) {
            let worst = null;
            const hit = (o, l, w, kind, h = NR.boxHit(c, o, c.length, c.width, l, w), gone = false) => {
                if (!h) return;
                const v = o.vf || 0, into = o.wreck ? (c.vx - o.vx) * h.nx + (c.vy - o.vy) * h.ny : (c.vx - Math.cos(o.a) * v) * h.nx + (c.vy - Math.sin(o.a) * v) * h.ny;
                if (push && !gone && !(this.real && (kind === "car" || kind === "parked") && this.strike(c, o, h, kind === "parked"))) {
                    c.x -= h.nx * h.depth; c.y -= h.ny * h.depth;
                    if (into > 0) { c.vx = (c.vx - h.nx * into * 1.25) * 0.94; c.vy = (c.vy - h.ny * into * 1.25) * 0.94; }
                    if (o.stun !== undefined && into > 2) o.stun = 2.5;
                    if (o.driver && into > 0) { o.vx += h.nx * into * 0.5; o.vy += h.ny * into * 0.5; }
                }
                if (!worst || into > worst.force) worst = { force: into, kind, front: h.nx * Math.cos(c.a) + h.ny * Math.sin(c.a) };
            };
            for (const b of this.city.solids) if (Math.abs(b.x - c.x) < b.w / 2 + 4 && Math.abs(b.y - c.y) < b.h / 2 + 4) hit(b, b.w, b.h, "wall");
            for (const list of this.draw ? [this.walls, this.draw.walls] : [this.walls]) for (const b of list) if (Math.abs(b.x - c.x) < b.w / 2 + 4 && Math.abs(b.y - c.y) < b.h / 2 + 4) hit(b, b.w, b.h, "wall");
            for (const q of this.crews) if (q.walls.length && !q.inside.has(c)) for (const b of q.walls) if (Math.abs(b.x - c.x) < 7 && Math.abs(b.y - c.y) < 7) hit(b, b.w, b.h, "wall");
            this.hitPosts(c, hit, push);
            if (this.city.roads) hit(FLAT, 0, 0, "wall", this.city.offRoad(c));
            for (const o of this.city.parkedNear(c.x, c.y, this.near)) hit(o, o.length, o.width, "parked");
            for (const o of this.movers) if (o !== c) hit(o, o.length, o.width, "car");
            return worst;
        }

        /** Put a wedged or lost car back in its lane, in a free gap. */
        recover(d) {
            const c = d.car, l = this.city.locate(c.x, c.y, c.a, this.bridgeShut() ? new Set([...this.shut, ...this.city.lanes.filter(q => q.gate).map(q => q.id)]) : this.shut);
            let s = NR.clamp(l.s, 4, l.lane.stopS - 8);
            for (let k = 0; k < 12; k++) { const p = l.lane.at(s); if (!this.movers.some(o => o !== c && Math.hypot(o.x - p.x, o.y - p.y) < 8) && !this.crews.some(q => this.inZone(q, p, 4))) break; s = 6 + (s + 9) % Math.max(10, l.lane.stopS - 14); }
            d.place(l.lane, s); d.stats.resets++; this.list();
            if (d.job) d.go(d.job.at.lane, d.job.at.s);
        }

        stepDriver(d) {
            const c = d.car;
            if (c.wreck) return this.stepWreck(c);
            if (d.out) d.hold = Math.max(d.hold, 0.2);             // the driver has gone for a walk
            if (d.job && d.job.par && d.job.state === "ride" && Math.abs(c.vf) < 1 && (/drawbridge|roadworks/.test(d.seen.why) || d.gazing)) d.job.par += NR.DT;   // not the driver's fault
            d.step();
            if (!d.auto && d.job) {                                // sat-nav: find a new way when the driver ignores it
                d.off = Math.abs(d.offset) > 11 || Math.abs(NR.wrapAngle(c.a - d.route.angle)) > 2 ? d.off + NR.DT : 0;
                if (d.off > 0.8) { d.off = 0; d.go(d.job.at.lane, d.job.at.s); }
            }
            if (c.whirl) { c.a += c.whirl * NR.DT; c.whirl *= 1 - 2.6 * NR.DT; if (Math.abs(c.whirl) < 0.02) c.whirl = 0; }   // still spinning from a blow
            const h = this.collide(c);
            if (h && h.force > 1.2 && this.time - (d.bumpAt || -9) > 0.35) {
                d.bumpAt = this.time; d.stats.bumps++;
                const e = 2 * Math.sign(h.front || 1);
                this.emit("bump", d, { force: h.force, kind: h.kind, x: c.x + Math.cos(c.a) * e, y: c.y + Math.sin(c.a) * e });
                if (this.smash) this.smash(d, h);
            }
            this.work(d);
            if (!d.auto) return;
            d.helped = Math.max(0, d.helped - NR.DT);
            const still = Math.abs(c.vf) < 0.4 && d.hold <= 0;
            d.stuck = (still && d.seen.why !== "red light" && d.seen.stop > 9 && d.seen.gap > 5) || Math.abs(d.offset) > 6 ? d.stuck + NR.DT : 0;
            c.calm = still && (/drawbridge|roadworks/.test(d.seen.why) || !!d.seen.who && !!d.seen.who.calm); d.jam = still && !c.calm ? d.jam + NR.DT : 0; if (c.calm) d.stuck = 0;
            if (d.stuck > 5 || d.jam > 45) {
                // Stalled twice in a row: the careful driver takes over for a few seconds to get it clear.
                if (still && this.time - (d.towed ?? -99) < 90) { d.helped = 8; this.emit("helped", d); }
                d.towed = this.time; d.jam = 0; this.recover(d); this.emit("reset", d);
            }
        }

        addDriver(genome, auto = true) {
            const spot = { x: 0, y: 0 };
            if (!this.spawn(spot)) return null;
            const d = new Driver(this, spot.route.piece, spot.route.s, genome);
            d.auto = auto; this.drivers.push(d); this.list();
            return d;
        }

        step() {
            this.time += NR.DT; this.tick++;
            if (this.tick % 30 === 0) { this.roadworks(); if (this.player) this.refreshBoard(this.player); }
            for (const c of this.cars) this.stepTraffic(c);
            for (const p of this.people) this.stepPerson(p);
            for (const d of this.drivers) this.stepDriver(d);
            for (const c of this.loose.slice()) this.stepWreck(c);
            if (this.real) { this.stepRescues(); this.stepCasualties(); }
            this.stepRiders(); this.stepCrews(); this.stepBridge(); this.stepWalker(); this.stepCable();
        }
    }
    Object.assign(NR, { CitySim, Driver });
});

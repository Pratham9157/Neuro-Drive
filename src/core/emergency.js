/**
 * Help after a crash. Everything that happened in one place is one scene, and
 * the size of the scene decides how much help comes: one to three fire engines,
 * ambulances and crane trucks. They stay and go from car to car until the scene
 * is clear. The order is always the same: put the fire out and get people away
 * from it, take the hurt to hospital, then deal with the cars. A car that only
 * lies wrong is put back on its wheels; a burnt one is carried off, and turns
 * up again as good as new in another part of town. The trucks belong to the
 * stations in depot.js and go back there. Adds its methods to CitySim.
 *
 * `sim.rescues` holds the trucks that are out: { kind: "engine" | "ambulance" | "crane" | "police",
 * phase: "coming" | "work" | "shift" (to the next car) | "carry" (a car to where
 * it was parked) | "wait" | "leave", unit: which one of sim.fleet it is,
 * at: the car or person it came for, car, route, staff, lat: metres left of its
 * lane }. A wreck has `who` (the person inside), `fire`, `heat`, `char` and
 * `burnt`.
 */
NR.define(function (NR) {
    const G = NR.CITY, PI = Math.PI, AWAY = 105, SCENE = 32, MOST = 3, SWERVE = 0.45, DECK = 1.27, RUN = 3.6, BURN_OUT = 150, FAR = 95, ARM = NR.ARM = 9.5;
    const MID = G.lane, SIDES = [MID, -0.5, 2 * MID + 0.5];       // where a truck can pass: the middle of the road, its right, its left
    const KIT = { crane: { length: 8.4, near: 7.6, reach: ARM, far: 22 }, ambulance: { length: 6.4, near: 7.2, reach: 18, far: 42 }, engine: { length: 8.6, near: 10.5, reach: 14, far: 44 }, police: { length: 4.6, near: 15, reach: 99, far: 60 } };
    /** The crane's work, in seconds after it stops: hook on, lift, turn, put down, let go. */
    const HOOK = NR.CRANE = { on: 4.2, up: 6.2, turned: 9, down: 11, off: 12, done: 13.6 };
    const P = {}, gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), ease = (a, b, v) => { const t = NR.clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const trapped = p => !!p.hurt && p.hurt.state === "inside";

    Object.assign(NR.CitySim.prototype, {
        // ── How bad is it? ────────────────────────────────────────────────────
        /** Once a car has come to rest: is somebody hurt inside, and will it burn? Parked cars are empty. */
        judge(c) {
            const w = c.wreck, over = !!(Math.round(w.roll / (PI / 2)) % 4); w.judged = true;
            if (w.own || c.home || w.who || w.taken || w.burnt || !over && w.harm < NR.SERIOUS) return;
            w.who = this.seat(c);
            if (c.type !== 2 && this.rand() < NR.clamp((w.harm - 7) / 18, 0, 0.5) + (over ? 0.15 : 0)) { w.fire = true; w.burn = 0; this.emit("blaze", null, { x: c.x, y: c.y, car: c }); }
        },
        /** Somebody has to be in the car: a person from a part of town that nobody is looking at. */
        seat(c) {
            const me = this.player && this.player.car, free = this.people.filter(p => !p.hurt && !p.watch && gap(p, c) > 90 && (!me || gap(p, me) > 120)); if (!free.length) return null;
            const p = this.rand.pick(free);
            p.hurt = { state: "inside", car: c, z: 0.17, pz: 0.17, vx: 0, vy: 0, vz: 0, tilt: PI / 2, ptilt: PI / 2, spin: 0, flail: 0, tries: 0, lain: this.time };
            Object.assign(p, { road: true, angry: 0, scared: 0, gaze: 0, vf: 0, calm: true, ox: 0, oy: 0 }); this.fallen.push(p); this.doorway(p); return p;
        },
        /** Puts somebody who is still in a car at the side they will be taken out of, the one nearest to `from`. */
        doorway(p, from) {
            const c = p.hurt.car; let best = null;
            for (const [turn, off, cost] of [[PI / 2, c.width / 2 + 1.15, 0], [-PI / 2, c.width / 2 + 1.15, 0], [0, c.length / 2 + 1.15, 4], [PI, c.length / 2 + 1.15, 4]]) {
                const a = c.a + turn, x = c.x + Math.cos(a) * off, y = c.y + Math.sin(a) * off, m = cost + (this.standing(x, y) ? 12 : 0) + (this.walkable(x, y) ? 0 : 12) + (from ? Math.hypot(x - from.x, y - from.y) * 0.4 : 0);
                if (!best || m < best.m) best = { m, x, y, a: NR.wrapAngle(a + PI) };
            }
            Object.assign(p, { x: best.x, y: best.y, a: best.a, px: best.x, py: best.y, pa: best.a });
        },
        stepBurn(c) {
            const w = c.wreck, dt = NR.DT; if (!w.fire) return;
            w.burn += dt; const wet = this.rescues.some(q => q.at === c && q.spray), inside = w.who && trapped(w.who);
            w.heat = wet || w.burn > BURN_OUT ? Math.max(inside && wet ? 0.4 : 0, w.heat - dt / 8) : Math.min(1, w.heat + dt / 6);
            w.char = Math.min(1, w.char + w.heat * dt / 20); if (w.heat > 0.5) c.alarm = 0;
            if (w.heat <= 0 && w.burn > 3) { w.fire = false; w.burnt = true; w.char = 1; w.age = 0; this.emit("doused", null, { x: c.x, y: c.y }); }
        },
        /** Is this too close to a burning car? */
        hot(x, y, m = 5.5) { return this.wrecks.some(c => c.wreck.fire && Math.hypot(c.x - x, c.y - y) < m); },
        /** Does this car need anybody's help? */
        needy(c) { const w = c.wreck; return !w.own && !!(w.fire || w.who || w.taken || w.burnt) || this.bent(c) && !this.mild(c); },
        /** Are people working on this car? Then nothing can push it. */
        handled(c) { return this.rescues.some(q => q.phase === "work" && (q.at === c || q.at.hurt && q.at.hurt.car === c)); },

        // ── Who is sent ───────────────────────────────────────────────────────
        /** What a kind of truck can start on now, and what it will be needed for in a while. */
        ready(kind, o) {
            const w = o.wreck, h = o.hurt; if (kind === "ambulance") return !!h && (h.state === "down" && this.time - h.lain > 2.5 || h.state === "inside" && !h.car.wreck.fire);
            return !!w && w.judged && w.rest > 0.5 && (kind === "engine" ? w.fire : !w.held && !w.who && !w.fire && w.rest > 2 && this.needy(o));
        },
        due(kind, o) { return kind === "ambulance" ? !!o.hurt && (o.hurt.state === "down" || trapped(o)) : !!o.wreck && (kind === "engine" ? o.wreck.fire : !o.wreck.held && (!o.wreck.judged || this.needy(o))); },
        claimed(kind, o, but) { return this.rescues.some(q => q !== but && q.kind === kind && q.at === o && q.phase !== "leave" && q.phase !== "wait"); },
        /** Twice a second: sort what is wrong into scenes, and see that each has the help its size calls for. */
        respond() {
            if (!this.help) return this.clearFar();
            const left = this.wrecks.filter(c => !c.wreck.own).concat(this.fallen.filter(p => p.hurt.state !== "fly"));
            while (left.length) {
                const scene = [left.pop()];
                for (const o of scene) for (let i = left.length - 1; i >= 0; i--) if (gap(o, left[i]) < SCENE) scene.push(...left.splice(i, 1));
                for (const kind of ["engine", "ambulance", "crane"]) {
                    const all = scene.filter(o => this.due(kind, o)); if (!all.length) continue;
                    // The cranes would only be in the way while people are still lying there.
                    if (kind === "crane" && scene.some(o => o.hurt && (this.due("ambulance", o) || o.hurt.state === "pulled"))) continue;
                    const want = Math.min(MOST, kind === "engine" ? all.length : Math.max(Math.ceil(all.length / 2), kind === "crane" ? all.filter(o => o.wreck.burnt || o.wreck.fire).length : 0));
                    const here = this.rescues.filter(q => q.kind === kind && q.phase !== "leave" && scene.some(o => gap(q.phase === "coming" ? q.goal : q.car, o) < SCENE + 10)).length; if (here >= want) continue;
                    const o = all.find(u => this.ready(kind, u) && !this.claimed(kind, u)) || this.fleet && kind === "ambulance" && all.find(u => trapped(u) && !this.claimed(kind, u)); if (!o) continue;   // it is a long way: the ambulance sets off while the fire still burns
                    if (this.fleet && !this.pick(kind, o)) continue;       // all of them are out: the next one to be free comes here
                    if (this.dispatch(kind, o)) this.emit("help", null, { x: o.x, y: o.y, kind, scale: want }); else if (kind === "ambulance") o.hurt.tries++; else if (kind === "crane") o.wreck.tries += 0.1;
                }
                // The police keep the road clear, at anything worse than a bent car.
                if (this.fleet && scene.some(o => this.due("engine", o) || this.due("ambulance", o)) && !this.rescues.some(q => q.kind === "police" && !q.arrest && q.phase !== "leave" && scene.some(o => gap(q.goal, o) < SCENE + 10)) && this.pick("police", scene[0])) this.dispatch("police", { x: scene[0].x, y: scene[0].y, a: scene[0].a });
            }
        },
        /**
         * Without help (a setting, for people who would rather not hear sirens)
         * everything stays as it is until nobody is near enough to see it, and
         * is then put right at once.
         */
        clearFar() {
            const eyes = [this.player && this.player.car, this.walker, this.watched].filter(Boolean), far = o => eyes.every(e => gap(e, o) > FAR);
            for (const c of this.wrecks.slice()) if (c.wreck && c.wreck.rest > 0.5 && far(c)) this.tidy(c);
            for (const p of this.fallen.slice()) if (p.hurt && !/fly|inside/.test(p.hurt.state) && far(p)) this.takeAway(p);
        },
        /** Turns the help on or off. Whoever is out there now goes home. */
        setHelp(on) {
            if (on === this.help) return; this.help = on; if (on) return;
            for (const q of this.rescues) { if (q.kind === "crane" && q.phase === "work" && q.at.wreck && q.at.wreck.held) this.tidy(q.at); if (q.phase !== "leave") this.depart(q); }
            for (const { hurt: h } of this.fallen) if (/carried|pulled/.test(h.state)) Object.assign(h, { state: "down", z: 0.17, pz: 0.17, lain: this.time });
        },
        /** Done here: on to the next one in this scene, wait for it, or go home. */
        nextJob(q) {
            const all = (q.kind === "ambulance" ? this.fallen : this.wrecks).filter(o => this.due(q.kind, o) && gap(o, q.car) < 45 && !this.claimed(q.kind, o, q)), ready = all.filter(o => this.ready(q.kind, o));
            const last = o => gap(o, q.car) + (o.wreck && o.wreck.burnt ? 100 : 0), o = ready.sort((a, b) => last(a) - last(b))[0];   // a truck with a wreck on its back can lift no more, so that comes last
            q.staff = []; q.spray = false;
            if (q.phase === "coming") {                           // sorted out before it got here: perhaps the car next to it needs it
                const from = q.kind === "ambulance" ? this.fallen : this.wrecks, u = from.find(v => gap(v, q.goal) < SCENE && this.ready(q.kind, v) && !this.claimed(q.kind, v, q));
                if (u) q.at = u; else if (!from.some(v => gap(v, q.goal) < SCENE && (this.due(q.kind, v) || v.hurt && v.hurt.state === "pulled"))) this.depart(q); else this.driveRescue(q, Math.max(0, gap(q.car, q.goal) - 14));
                return;
            }
            if (o) { q.at = o; q.idle = 0; if (gap(o, q.car) < KIT[q.kind].reach) this.begin(q); else Object.assign(q, { phase: "shift", t: 0, stuck: 0, gap: undefined }); return; }
            const queue = this.rescues.filter(r => r !== q && r.kind === q.kind && r.phase === "wait" && gap(r.car, q.car) < 45).length;
            if (all.length > queue && (q.idle = (q.idle || 0) + (q.phase === "wait" ? 0.5 : 0)) < 80) Object.assign(q, { phase: "wait" }); else this.depart(q);
        },
        begin(q) {
            Object.assign(q, { phase: "work", t: 0 }); Object.assign(q.car, { vf: 0, px: q.car.x, py: q.car.y, pa: q.car.a });
            if (q.kind === "crane") { q.from = null; q.put = false; q.drag = 0; } else if (q.kind === "ambulance") this.beginAmbulance(q); else this.beginEngine(q);
        },
        stepRescues() {
            if (this.tick % 30 === 0 && (!this.help || this.wrecks.length || this.fallen.length)) this.respond();
            for (const q of this.rescues.slice()) {
                const c = q.car; q.t += NR.DT;
                if (q.phase === "leave" && q.unit) this.goingHome(q);
                else if (q.kind === "police") this.stepPolice(q);
                else if (q.phase === "leave") {
                    const left = this.driveRescue(q, 99), p = this.player;
                    // No way past: back the way it came, then forwards again. After a few tries the other trucks squeeze past it.
                    if (q.stuck > 2.5) { q.back = !q.back; q.stuck = 0; q.gap = undefined; q.squeeze = (q.squeeze || 0) + 1; }
                    if (q.cargo) this.aboard(q);
                    if (left < 6 || q.t > 70 || p && q.t > 4 && gap(c, p.car) > 130) this.endRescue(q);
                } else if (q.phase === "wait") { c.px = c.x; c.py = c.y; c.pa = c.a; if (this.tick % 30 === 0) this.nextJob(q); }
                else if (q.phase === "shift") {
                    const dx = q.at.x - c.x, dy = q.at.y - c.y, f = dx * Math.cos(c.a) + dy * Math.sin(c.a), d = Math.hypot(dx, dy), K = KIT[q.kind];
                    if (!this.ready(q.kind, q.at)) { this.nextJob(q); continue; }
                    q.back = f < 0; this.driveRescue(q, Math.abs(f));
                    if (d < K.reach - 2 || Math.abs(f) < 1.5 || q.stuck > 2 || q.t > 15) { q.back = false; if (d < K.far) this.begin(q); else this.depart(q); }
                } else if (q.phase === "carry") {
                    const o = q.to, f = (o.x - c.x) * Math.cos(c.a) + (o.y - c.y) * Math.sin(c.a), d = gap(o, c); q.back = f < 0; this.driveRescue(q, Math.abs(f)); this.aboard(q);
                    if (d < ARM - 1.5 || Math.abs(f) < 1.2 && d < ARM + 0.8) { q.back = false; q.from = null; Object.assign(q, { phase: "work", t: 0.5 }); c.vf = 0; } else if (Math.abs(f) < 1.2 || q.stuck > 6 || q.t > 30) this.depart(q);
                } else if (q.kind === "crane") this.stepCrane(q); else if (q.kind === "ambulance") this.stepAmbulance(q); else this.stepEngine(q);
            }
        },

        // ── Getting there ─────────────────────────────────────────────────────
        /** A route up a lane to s, from about a hundred metres back: { route, at }, or null. `side`: metres left of the lane it will drive. */
        approach(lane, s, clear = 14, side = 0) {
            const pieces = [lane]; let room = s;
            while (room < AWAY) {
                const first = pieces[0], from = this.city.lanes.filter(l => !l.gate && !this.shut.has(l.id) && !pieces.includes(l) && l.next.some(t => t.lane === first)).sort((a, b) => this.turnTo(a, first) - this.turnTo(b, first))[0];
                if (!from) break;
                const t = from.next.find(n => n.lane === first); pieces.unshift(from, t); room += from.len + t.len;
            }
            for (let d = Math.min(AWAY, room - 5); d > 30; d -= 9) {
                let i = 0, u = room - d; while (u > pieces[i].len) u -= pieces[i++].len;
                const a = pieces[i].at(u), x = a.x + Math.sin(a.a) * side, y = a.y - Math.cos(a.a) * side;
                if (!pieces[i].from || this.movers.some(o => Math.hypot(o.x - x, o.y - y) < clear)) continue;
                return { route: new NR.Route(pieces.slice(i), u, s), at: { x, y, a: a.a } };
            }
            return null;
        },
        /** Sends a truck with a siren to `at`, from the side where fewer are standing. It keeps to the middle of the road, where the others leave it room. `gates`: even over the bridge that opens. */
        dispatch(kind, at, gates = false) {
            const l = this.city.locate(at.x, at.y, at.hurt ? 0 : at.a).lane; if (l.gate && this.bridgeShut() && !gates) return null;
            const there = lane => this.rescues.filter(q => q.lane === lane && q.phase !== "leave").length;
            const ways = [l, l.twin].filter(q => q && !this.shut.has(q.id)).map(lane => ({ lane, s: lane.project(at.x, at.y).s })).sort((a, b) => there(a.lane) - there(b.lane) || (b.s > 12) - (a.s > 12));
            if (this.fleet) {
                const u = this.pick(kind, at); if (!u) return null;
                const all = ways.map(w => ({ ...w, way: this.wayFor(u, w.lane, NR.clamp(w.s, 2, w.lane.len - 1), gates || w.lane.gate) })).filter(w => w.way); if (!all.length) return null;
                const w = all.sort((a, b) => there(a.lane) - there(b.lane) || a.way.metres - b.way.metres)[0], old = u.q; if (old) this.rescues.splice(this.rescues.indexOf(old), 1);
                const lat = old ? old.lat : 0, q = u.q = { kind, unit: u, car: u.car, lane: w.lane, route: w.way.route, phase: "coming", t: 0, stuck: 0, at, goal: { x: at.x, y: at.y }, staff: [], lat, want: MID, side: MID, yaw: old ? old.yaw : 0, back: false, spray: false, cargo: null, limit: 75 + w.way.metres / 6 };
                Object.assign(u.car, { siren: true, crew: false, calm: true }); this.rescues.push(q); this.list(); return q;
            }
            for (const w of ways) {
                const way = this.approach(w.lane, NR.clamp(w.s, 2, w.lane.len - 1), 8, MID); if (!way) continue;
                const p = way.at, car = { ...p, px: p.x, py: p.y, pa: p.a, vf: 9, length: KIT[kind].length, width: 2.4, type: 2, rank: 0, siren: true, calm: true };
                const q = { kind, car, lane: w.lane, route: way.route, phase: "coming", t: 0, stuck: 0, at, goal: { x: at.x, y: at.y }, staff: [], lat: MID, want: MID, back: false, spray: false, cargo: null };
                this.rescues.push(q); this.list(); return q;
            }
            return null;
        },
        /** Metres of open road ahead of a truck with a siren if it keeps to `lat`. Cars that have pulled over do not count. */
        wayClear(q, lat) {
            const c = q.car, cs = Math.cos(c.a), sn = Math.sin(c.a), half = c.length / 2, near = (o, m) => Math.abs(o.x - c.x) < m && Math.abs(o.y - c.y) < m, mine = q.kind === "crane" ? q.at : null, yard = !!q.unit && this.atYard(q), pass = q.squeeze > 2 || yard && q.stuck > 2.5;
            const list = this.movers.filter(o => o !== c && o !== mine && o !== q.cargo && !(pass && (o.siren || o.crew)) && near(o, 38) && (o.x - c.x) * cs + (o.y - c.y) * sn > 0), folk = this.people.concat(this.walker && !this.walker.cabin ? this.walker : [], this.rescues.flatMap(r => r.staff)).filter(p => (p.road || p.pose !== undefined || yard && q.stuck < 9) && !trapped(p) && near(p, 34));
            if (lat === q.want) q.blocker = null;
            for (let d = half + 0.5; d < 30; d += 1.5) {
                q.route.at(d, P); const e = q.lat + NR.clamp(lat - q.lat, -d * SWERVE, d * SWERVE), x = P.x + Math.sin(P.a) * e, y = P.y - Math.cos(P.a) * e, me = { x, y, a: P.a }, o = list.find(u => NR.boxHit(me, u, 1.5, c.width - 0.3, u.length, u.width));
                if (o) { if (lat === q.want) q.blocker = o; return d - half; }
                if (folk.some(p => Math.hypot(p.x - x, p.y - y) < 1.6)) return d - half;
            }
            return 40;
        },
        /** One step along the way, or back along it with `q.back`. `room`: metres to where it means to stop. Returns metres of route left. */
        driveRescue(q, room) {
            const c = q.car, r = q.route, dt = NR.DT; c.px = c.x; c.py = c.y; c.pa = c.a;
            const set = () => { r.at(0, P); c.x = P.x + Math.sin(P.a) * q.lat; c.y = P.y - Math.cos(P.a) * q.lat; c.a = P.a - (q.yaw || 0); };
            if (q.back) {
                const me = { x: c.x - Math.cos(c.a) * 2.5, y: c.y - Math.sin(c.a) * 2.5, a: c.a };
                if (this.tick % 5 === 0 || q.gap === undefined) q.gap = this.movers.some(o => o !== c && o !== q.cargo && !(q.squeeze > 2 && o.siren) && NR.boxHit(me, o, c.length, c.width, o.length, o.width)) ? 0 : 40;
                c.vf += NR.clamp((q.gap ? -Math.min(6, Math.sqrt(Math.max(0, room) * 4)) : 0) - c.vf, -3 * dt, 8 * dt); if (c.vf > -0.05) c.vf = 0;
                q.stuck = c.vf > -0.3 ? q.stuck + dt : 0; q.yaw = (q.yaw || 0) * (1 - 2 * dt);
                r.s += c.vf * dt; while (r.s < 0 && r.i > 0) r.s += r.pieces[--r.i].len; if (r.s < 0) { r.s = 0; c.vf = 0; }
                set(); let left = r.s; for (let i = 0; i < r.i; i++) left += r.pieces[i].len; return left;
            }
            const left = r.left(), yard = !!q.unit && this.atYard(q), mid = yard ? 0 : q.side !== undefined ? q.side : MID;
            if (q.unit) this.ghosting(q);
            if (q.ghost) { q.gap = 40; q.want = mid; q.blocker = null; }
            else if (yard && q.want !== 0) { q.want = 0; q.gap = this.wayClear(q, 0); }
            else if (!yard && r.piece.from && q.want === 0) q.want = mid;
            else if (this.tick % 5 === 0 || q.gap === undefined) {
                q.gap = this.wayClear(q, q.want);
                // Something stands in the way: try the rest of the road. Back to the middle when that is open.
                if (q.gap < Math.min(18, room) && r.piece.from && !yard) for (const e of SIDES) if (e !== q.want) { const g = this.wayClear(q, e); if (g > q.gap + 6) { q.want = e; q.gap = g; } }
                if (q.want !== mid && q.gap >= 18 && this.wayClear(q, mid) >= 30) q.want = mid;
                // A car that will not move, and no room beside it: in the end there has to be.
                if (q.unit && q.stuck > 14 && q.blocker && q.blocker !== (this.player && this.player.car) && !q.blocker.wreck) q.ghost = true;
            }
            const v = q.ghost ? Math.min(this.ghostPace(q), Math.sqrt(Math.max(0, Math.min(left, room)) * 5)) : Math.min(r.piece.yard ? 6 : r.piece.turn ? 6.5 : 16, r.piece.pace(r.s) * 1.1, Math.sqrt(Math.max(0, q.gap - 1.2) * 6), Math.sqrt(Math.max(0, Math.min(left, room)) * 5), Math.abs(q.want - q.lat) > 0.3 ? 5 : 99);
            c.vf += NR.clamp(v - c.vf, -8 * dt, (q.far ? 9 : 3.5) * dt); if (c.vf < 0.05) c.vf = 0;
            q.stuck = c.vf < 0.3 ? q.stuck + dt : 0;
            const m = c.vf * dt, e = NR.clamp(q.want - q.lat, -m * SWERVE, m * SWERVE); q.lat += e; if (m > 0) q.yaw = (q.yaw || 0) + (Math.atan(e / m) - (q.yaw || 0)) * Math.min(1, 5 * dt);
            r.move(m); set(); return left;
        },
        /** Drives up to whoever needs help. True once it has stopped there, false if it had to give up. */
        arrive(q) {
            if (q.kind === "crane" && q.stuck > 2 && this.tick % 30 === 0) {       // another wreck is in the way: then that one goes first
                const near = this.wrecks.filter(o => this.ready("crane", o) && !this.rescues.some(r => r !== q && r.at === o && /work|carry/.test(r.phase))).sort((a, b) => gap(a, q.car) - gap(b, q.car))[0];
                if (near && near !== q.at && gap(near, q.car) < gap(q.at, q.car) - 1) { const other = this.rescues.find(r => r !== q && r.kind === "crane" && r.phase === "coming" && r.at === near); if (other) other.at = q.at; q.at = near; }
            }
            const K = KIT[q.kind], dist = gap(q.car, q.at), off = Math.abs((q.at.y - q.car.y) * Math.cos(q.car.a) - (q.at.x - q.car.x) * Math.sin(q.car.a));
            // A crane drives right up beside a car that is not in its way.
            const beside = q.kind === "crane" && off > 4.4, left = this.driveRescue(q, beside ? 99 : Math.max(0, dist - K.near));
            if (q.stuck > 3 && this.player && q.blocker === this.player.car) this.beg();
            if (q.car.vf < 0.1 && (dist < K.near + 0.6 && !beside || left < 0.6 && dist < K.far || q.stuck > 4 && dist < K.far)) { this.begin(q); return true; }
            if (q.t > (q.limit || 75) + (dist < 60 ? 45 : 0)) { if (q.unit) this.depart(q); else this.endRescue(q); return false; }
        },
        /** The player is in the way. */
        beg() { if (this.time - (this.begged || -99) > 8) { this.begged = this.time; this.emit("siren", this.player); } },
        /** Home again: straight on from here, or back if that is blocked. */
        depart(q) {
            if (q.unit && this.sendHome(q)) { Object.assign(q, { phase: "leave", t: 0, stuck: 0, gap: undefined, staff: [], spray: false, back: false, squeeze: 0, side: undefined, hurry: 0 }); return; }
            const r = q.route, past = r.pieces.slice(0, r.i), pieces = [r.piece]; let room = r.piece.len - r.s;
            while (room < AWAY * 1.5) {
                const l = pieces[pieces.length - 1]; if (!l.from) { pieces.push(l.lane); room += l.lane.len; continue; }
                const open = l.next.filter(t => !this.shut.has(t.lane.id) && !t.lane.gate), t = open.find(n => !n.turn) || open[0]; if (!t) break; pieces.push(t, t.lane); room += t.len + t.lane.len;
            }
            const route = new NR.Route(past.concat(pieces), r.s); route.i = past.length;
            Object.assign(q, { phase: "leave", t: 0, stuck: 0, gap: undefined, staff: [], spray: false, back: false, squeeze: 0, route });
        },
        /** On the way back to the station. Clear of the accident the siren goes off, and it drives like everybody else. */
        goingHome(q) {
            const c = q.car; let left;
            if (this.tick % 30 === 0 || q.easy === undefined) q.easy = q.t > 2 && q.t > q.hurry && !this.wrecks.some(o => o !== q.cargo && gap(o, c) < 45) && !this.fallen.some(p => gap(p, c) < 45) && !this.rescues.some(o => o !== q && o.phase !== "leave" && gap(o.car, c) < 30);
            if (q.easy && !q.back) {
                Object.assign(c, { siren: false, crew: true }); left = this.cruise(q, true);
                if (q.stuck > 14) { q.stuck = 0; q.easy = false; q.hurry = q.t + 15; }      // boxed in: out of this with the siren on
            } else {
                Object.assign(c, { siren: true, crew: false }); left = this.driveRescue(q, 99);
                if (q.stuck > 2.5 && !this.atYard(q)) { q.back = !q.back; q.stuck = 0; q.gap = undefined; q.squeeze = (q.squeeze || 0) + 1; if (q.squeeze > 5) { q.ghost = true; q.back = false; } }
            }
            if (q.cargo) this.aboard(q);
            if (!q.back && left < 0.5 && q.route.piece.yard) this.endRescue(q);
        },
        endRescue(q) { const i = this.rescues.indexOf(q); if (i >= 0) this.rescues.splice(i, 1); if (q.cargo) this.deliver(q.cargo); if (q.unit) this.parkUnit(q.unit); this.list(); },
        /** What a truck has carried off: a burnt car is replaced, any other is back where it belongs. */
        deliver(c) { if (c.wreck.burnt) return this.renew(c); const b = this.berth(c); Object.assign(c, { x: b.x, y: b.y, a: b.a, px: b.x, py: b.y, pa: b.a }); c.wreck.roll = c.wreck.z = 0; this.settle(c); },

        // ── On foot ───────────────────────────────────────────────────────────
        send(o, x, y, v = RUN) { o.way = this.trail(this.footpath([o.x, o.y], [x, y])); o.u = 0; o.v = v; },
        /** One step along somebody's way. True when there. */
        march(o) {
            o.px = o.x; o.py = o.y; if (!o.way) { o.vf = 0; return true; }
            o.u = Math.min(o.way.len, o.u + o.v * NR.DT); const p = o.way.at(o.u); o.x = p.x; o.y = p.y; o.a += NR.wrapAngle(p.a - o.a) * 0.2; o.vf = o.v; o.walk += o.v * NR.DT; o.pose = "";
            if (o.u >= o.way.len) { o.way = null; o.vf = 0; } return !o.way;
        },

        // ── The fire engine ───────────────────────────────────────────────────
        /** A place on the ground away from the fire, for somebody who has been pulled out. */
        refuge(c, truck) {
            let best = null;
            for (const r of [6.6, 8]) for (let i = 0; i < 12; i++) {
                const a = c.a + i * PI / 6, x = c.x + Math.cos(a) * r, y = c.y + Math.sin(a) * r, side = a => ({ x: c.x + Math.cos(a) * 2.2, y: c.y + Math.sin(a) * 2.2 });
                let m = Math.abs(Math.cos(a - c.a)) * 2 + Math.hypot(x - truck.x, y - truck.y) * 0.15 + (this.walkable(x, y) ? 0 : 30) + (this.hot(x, y) ? 12 : 0);
                for (const [u, v] of [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]) if (this.standing(x + u, y + v)) m += 6;
                const q = side(a); for (let t = 0.3; t < 1; t += 0.15) if (this.standing(NR.lerp(q.x, x, t), NR.lerp(q.y, y, t))) m += 3;
                if (!best || m < best.m) best = { m, x, y };
            }
            return best;
        },
        beginEngine(q) {
            const c = q.at, t = q.car, cs = Math.cos(t.a), sn = Math.sin(t.a), p = c.wreck && c.wreck.who, away = Math.atan2(t.y - c.y, t.x - c.x);
            q.staff = [[1.2, 1.6], [0.4, -1.6], [-0.6, 1.6]].map(([f, s]) => { const x = t.x + cs * f - sn * s, y = t.y + sn * f + cs * s; return { x, y, px: x, py: y, a: t.a, vf: 0, walk: 0, pose: "", calm: true, door: [x, y] }; });
            this.send(q.staff[0], c.x + Math.cos(away + 0.25) * 5.6, c.y + Math.sin(away + 0.25) * 5.6); q.spray = false; q.done = 0; q.st = 0; q.step = "home";
            if (p && trapped(p)) {
                q.safe = this.refuge(c, t); this.doorway(p, q.safe); q.out = Math.atan2(p.y - c.y, p.x - c.x); q.step = "go";
                q.staff.slice(1).forEach((o, i) => this.send(o, p.x - Math.sin(q.out) * (i ? 0.45 : -0.45), p.y + Math.cos(q.out) * (i ? 0.45 : -0.45)));
            }
        },
        stepEngine(q) {
            const c = q.at, w = c.wreck, dt = NR.DT;
            if (q.phase === "coming") { if (!w || !w.fire) this.nextJob(q); else this.arrive(q); return; }
            const [hose, ...two] = q.staff, p = w && w.who, h = p && p.hurt, face = (o, x, y) => { o.a += NR.wrapAngle(Math.atan2(y - o.y, x - o.x) - o.a) * 0.15; };
            q.st += dt; const next = s => { q.step = s; q.st = 0; if (s === "home") two.forEach(o => this.send(o, ...o.door)); };
            // One of them puts the fire out …
            if (this.march(hose) && !q.done) { face(hose, c.x, c.y); hose.pose = "hose"; q.spray = true; }
            if (!q.done && !(w && w.fire)) { q.done = 1; q.spray = false; this.send(hose, ...hose.door); }
            // … while the other two get whoever is inside out and away from it.
            const there = two.map(o => this.march(o)).every(Boolean);
            if (q.step !== "home" && !h) next("home");
            else if (q.step === "go") { if (there) next("reach"); }
            else if (q.step === "reach") { two.forEach(o => { face(o, c.x, c.y); o.pose = "carry"; }); if (q.st > 2 && trapped(p)) { h.state = "pulled"; q.from = { x: c.x, y: c.y }; q.way = this.trail([[c.x, c.y], ...this.footpath([p.x, p.y], [q.safe.x, q.safe.y], 0.5)]); q.u = 0; next("drag"); } }
            else if (q.step === "drag") {
                q.u = Math.min(q.way.len, q.u + 1.5 * dt); const b = q.way.at(q.u); p.px = p.x; p.py = p.y; p.pa = p.a; h.pz = h.z;
                p.x = b.x; p.y = b.y; p.a += NR.wrapAngle(b.a + PI - p.a) * 0.08; h.z = 0.3;
                two.forEach((o, i) => { const s = i ? 0.36 : -0.36, x = p.x - Math.cos(p.a) * 1.25 - Math.sin(p.a) * s, y = p.y - Math.sin(p.a) * 1.25 + Math.cos(p.a) * s; o.x = NR.lerp(o.x, x, 0.12); o.y = NR.lerp(o.y, y, 0.12); o.a += NR.wrapAngle(p.a - o.a) * 0.15; o.vf = 1.5; o.walk += 1.5 * dt; o.pose = "carry"; });
                if (q.u >= q.way.len) { h.z = h.pz = 0.17; p.px = p.x; p.py = p.y; p.pa = p.a; h.state = "down"; h.lain = this.time; this.stain(p); next("tend"); }
            } else if (q.step === "tend") {
                two.forEach((o, i) => { const a = p.a + (i ? PI / 2 : -PI / 2); o.x = NR.lerp(o.x, p.x + Math.cos(a) * 0.75, 0.08); o.y = NR.lerp(o.y, p.y + Math.sin(a) * 0.75, 0.08); o.a += NR.wrapAngle(a + PI - o.a) * 0.12; o.vf = 0; o.pose = "kneel"; });
                if (h.state !== "down" || q.st > 45 || this.rescues.some(r => r.kind === "ambulance" && r.phase === "work" && r.at === p && r.step === "tend")) next("home");
            }
            if (q.done && q.step === "home" && q.staff.every(o => !o.way) && q.st > 0.5) this.nextJob(q);
        },

        // ── The crane ─────────────────────────────────────────────────────────
        stepCrane(q) {
            const c = q.at, w = c.wreck, t = q.t;
            if (!w || !w.held && !this.ready("crane", c)) return this.nextJob(q);       // it sorted itself out, or somebody else did
            if (q.phase === "coming") { if (this.arrive(q) === false) w.tries++; return; }
            if (t < HOOK.on) return;
            if (!q.from) {
                const on = q.cargo === c, b = w.burnt ? null : this.berth(c);
                if (b && !b.free && w.age < 120) { q.t = HOOK.on - 0.5; if (this.player && gap(this.player.car, b) < 7) this.beg(); return; }
                // Out of reach: the winch drags it nearer first.
                const d = gap(c, q.car); if (!on && d > ARM && (q.drag = (q.drag || 0) + NR.DT) < 12) { const m = 1.8 * NR.DT / d; c.x += (q.car.x - c.x) * m; c.y += (q.car.y - c.y) * m; q.t = HOOK.on; return; }
                // Where it belongs may be further down the road than the arm can reach. Then it goes there on the truck.
                q.load = !b || !on && c.type !== 2 && gap(b, q.car) > ARM; q.from = { x: c.x, y: c.y, a: c.a, roll: NR.wrapAngle(w.roll), z: on ? DECK : 0 }; q.to = b; q.put = false; q.cargo = null; q.drag = 0;
                w.held = true; c.alarm = 0; c.vx = c.vy = c.vf = 0; this.emit("hoist", null, { x: c.x, y: c.y });
            }
            const f = q.from, b = q.load ? this.deck(q) : q.to, k = ease(HOOK.up - 0.6, HOOK.turned, t), high = ease(HOOK.on, HOOK.up, t) * (1 - ease(HOOK.turned - 0.2, HOOK.down, t)), low = ease(HOOK.turned - 0.6, HOOK.down, t);
            c.x = NR.lerp(f.x, b.x, k); c.y = NR.lerp(f.y, b.y, k); c.a = NR.lerpAngle(f.a, b.a, k); w.roll = f.roll * (1 - k); w.z = Math.max(high * (q.load || f.z ? 2.6 : 1.5), NR.lerp(f.z, q.load ? DECK : 0, low));
            if (t > HOOK.down && !q.put) { q.put = true; this.emit("thud", null, { x: c.x, y: c.y, force: 2 }); }
            if (t < HOOK.done) return;
            if (q.load) {
                q.cargo = c; this.aboard(q); this.emit("loaded", null, { x: c.x, y: c.y });
                if (w.burnt) this.depart(q); else Object.assign(q, { phase: "carry", t: 0, stuck: 0, gap: undefined }); return;
            }
            c.a = b.a; w.roll = w.z = 0; this.settle(c); this.emit("righted", null, { x: c.x, y: c.y }); this.nextJob(q);
        },
        /** Where a wreck stands on the back of a truck. */
        deck(q) { const t = q.car; return { x: t.x - Math.cos(t.a) * 1.75, y: t.y - Math.sin(t.a) * 1.75, a: t.a }; },
        aboard(q) { const c = q.cargo; Object.assign(c, this.deck(q)); c.wreck.roll = c.wreck.proll = 0; c.wreck.z = c.wreck.pz = DECK; },
        /** A burnt car is gone for good. Another just like it sets off somewhere else in town. */
        renew(c) {
            const i = this.wrecks.indexOf(c), d = c.driver, old = { x: c.x, y: c.y }; if (i >= 0) this.wrecks.splice(i, 1);
            const me = this.player && this.player.car, spot = {}; let ok = false;
            for (let k = 0; k < 25 && !ok; k++) ok = this.spawn(d ? spot : c, me || old) && gap(d ? spot : c, old) > 180;
            Object.assign(c, { wreck: null, alarm: 0, calm: false, whirl: 0, vf: 5, vx: undefined, vy: undefined });
            if (!d) return;
            this.riders = this.riders.filter(r => r.d !== d); Object.assign(d, { job: null, hold: 0, jam: 0, off: 0, helped: 0 });
            if (spot.route) d.place(spot.route.piece, spot.route.s); else { Object.assign(c, { vx: 0, vy: 0 }); this.recover(d); }
            this.list(); this.emit("respawn", d);
        }
    });
});

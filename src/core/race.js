/**
 * Race: the human against trained brains. Everyone uses the same physics and
 * the same car. Unlike training, cars collide and walls bounce.
 */
NR.define(function (NR) {
    const C = NR.CAR, near = [], COUNTDOWN = 3.6, GHOST_HZ = 15;
    const NITRO = { trickle: 0.002, drift: 0.09, pickup: 0.4, every: 260, respawn: 9 };

    class Race {
        /** rivals: [{ name, genome }], opts: { distance?, laps, grip, traffic, solo } */
        constructor(track, rivals, opts = {}) {
            this.track = track; this.opts = Object.assign({ laps: 3, grip: 1, traffic: track.kind === "highway", seed: (Math.random() * 1e9) | 0 }, opts);
            this.distance = opts.distance || (track.kind === "highway" ? 4000 : track.length * this.opts.laps);
            this.rand = NR.rng(this.opts.seed);
            this.traffic = new NR.Traffic(track, this.rand, this.opts.traffic ? 0.8 : 0);
            this.traffic.cars = this.traffic.cars.filter(t => Math.abs(track.delta(0, t.s)) > 100);
            if (this.traffic.cars.length) this.traffic.index();
            this.cars = [];
            this.placePickups();
            rivals.forEach((r, i) => this.add(r.name, i, r.genome));
            this.player = this.add("You", rivals.length, null);
            this.state = "countdown"; this.countdown = COUNTDOWN; this.time = 0; this.tick = 0;
            this.events = []; this.trace = []; this.bestLap = null;
            this.rank();
        }

        add(name, slot, genome) {
            const start = -(8 + slot * 7), c = NR.makeCar(this.track, start, slot % 2 ? 2.7 : -2.7);
            Object.assign(c, {
                name, pilot: genome ? new NR.Pilot(genome) : null, offset: start, dist: start, place: 1, laps: 0, lapStart: 0, lapTimes: [], finish: null,
                stuck: 0, drift: 0, nitro: 0.35, overtakes: 0, ahead: new Set(), slip: false, lastPlace: 0
            });
            this.cars.push(c);
            return c;
        }

        /** Nitro canisters: one per stretch of road, in a random lane, never right at the start. */
        placePickups() {
            const n = Math.max(3, Math.round(this.track.length / NITRO.every)), gap = this.track.length / n;
            this.pickups = Array.from({ length: n }, (_, i) => {
                const s = (i + 0.5) * gap, d = this.track.laneOffset(this.rand.int(3)), p = this.track.at(s, d);
                return { s, d, x: p.x, y: p.y, wait: 0 };
            });
        }

        collect(c) {
            for (const p of this.pickups) {
                if (p.wait > 0 || Math.abs(this.track.delta(c.s, p.s)) > 2.8 || Math.abs(c.d - p.d) > 1.9) continue;
                p.wait = NITRO.respawn; c.nitro = Math.min(1, c.nitro + NITRO.pickup);
                if (c === this.player) this.emit("pickup", { x: p.x, y: p.y });
            }
        }

        /** Report a hit: always for the player, and for others when near enough to hear. */
        crash(c, force, other) {
            if (force < 1 || c.hit > 0) return;
            c.hit = 14;
            const far = Math.hypot(c.x - this.player.x, c.y - this.player.y), mine = c === this.player || other === this.player;
            if (mine || far < 70) this.emit("crash", { force, mine, near: mine ? 1 : 1 - far / 70, x: c.x, y: c.y });
        }

        emit(type, data) { this.events.push(Object.assign({ type }, data)); }

        /** Put a car back on the centre line, stopped, facing the right way. */
        recover(c) {
            const p = this.track.at(c.s, 0), keep = c.prog;
            Object.assign(c, { x: p.x, y: p.y, a: p.a, px: p.x, py: p.y, pa: p.a, vx: 0, vy: 0, vf: 0, vl: 0, yaw: 0, steer: 0, stuck: 0, idx: p.i });
            this.track.project(c.x, c.y, c);
            c.prog = keep;
        }

        step(input) {
            const tr = this.track, dt = NR.DT, go = this.state !== "countdown";
            if (!go) {
                const before = Math.ceil(this.countdown);
                this.countdown -= dt;
                if (Math.ceil(this.countdown) !== before && this.countdown < 3) this.emit("light", { left: Math.ceil(this.countdown) });
                if (this.countdown <= 0) { this.state = "racing"; this.emit("go"); }
                for (const c of this.cars) { c.px = c.x; c.py = c.y; c.pa = c.a; }
                for (const t of this.traffic.cars) { t.px = t.x; t.py = t.y; t.pa = t.a; }
                return;
            }
            this.tick++; this.time += dt;
            this.traffic.step();
            const busy = this.traffic.cars.length > 0;

            this.cars.forEach((c, i) => {
                let ctl;
                if (c.pilot && (this.tick + i) % 3 === 0) {
                    const others = busy ? this.traffic.near(c.s, 125, near) : (near.length = 0, near);
                    // Brains learned alone, so they only notice rivals that are close in front.
                    for (const o of this.cars) if (o !== c) { const g = tr.delta(c.s, o.s); if (g > 3 && g < 26) others.push(o); }
                    c.pilot.sense(c, tr, others);
                    c.pilot.think();
                }
                if (c.pilot) {
                    ctl = c.pilot.control;
                    // Brains never trained with nitro, so use it only to pull out of slow corners onto a clear road.
                    ctl.nitro = (c.nitro > 0.4 || (c.boosting && c.nitro > 0.05)) && c.vf < 43 && c.pilot.dist[5] > 100 && Math.abs(ctl.steer) < 0.3;
                } else ctl = c.finish === null ? input : { steer: NR.clamp(-c.d * 0.05 - NR.wrapAngle(c.a - Math.atan2(tr.ty[c.idx], tr.tx[c.idx])) * 2, -1, 1), throttle: c.vf > 14 ? -0.5 : 0.2 };
                NR.stepCar(c, ctl, tr, this.opts.grip);
                this.slipstream(c);
                const into = NR.bounceWall(c, tr);
                c.scraping = into > 0 && Math.abs(c.vf) > 8;
                this.crash(c, into);
                this.collect(c);
                if (c.drifting) { c.drift += Math.abs(c.vl) * dt; c.nitro = Math.min(1, c.nitro + dt * NITRO.drift); }
                if (!c.boosting) c.nitro = Math.min(1, c.nitro + dt * NITRO.trickle);
                if (busy) this.hitTraffic(c);
                this.unstick(c);
            });
            for (const p of this.pickups) if (p.wait > 0) p.wait -= dt;
            this.bump();
            for (const c of this.cars) this.progress(c);
            this.rank();
            if (this.tick % Math.round(60 / GHOST_HZ) === 0 && this.player.finish === null) {
                const p = this.player;
                this.trace.push(Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, Math.round(p.a * 100) / 100);
            }
        }

        /** Sitting close behind another car cuts drag. */
        slipstream(c) {
            c.slip = false;
            if (c.vf < 25) return;
            const ux = Math.cos(c.a), uy = Math.sin(c.a);
            for (const o of this.cars) {
                if (o === c) continue;
                const dx = o.x - c.x, dy = o.y - c.y, along = dx * ux + dy * uy;
                if (along > 4 && along < 24 && Math.abs(dx * uy - dy * ux) < 1.9) { c.slip = true; break; }
            }
            if (c.slip && c.throttle > 0.5) { c.vx += ux * 2.6 * NR.DT; c.vy += uy * 2.6 * NR.DT; c.nitro = Math.min(1, c.nitro + NR.DT * 0.02); }
        }

        hitTraffic(c) {
            for (const t of this.traffic.near(c.s, 40, near)) {
                const gap = this.track.delta(c.s, t.s);
                if (gap > 8) c.ahead.add(t.id);
                else if (gap < -(t.length / 2 + 3) && c.ahead.delete(t.id)) {
                    c.overtakes++;
                    if (c === this.player && Math.abs(c.d - t.d) < 3.4 && c.vf > 30) { c.nitro = Math.min(1, c.nitro + 0.1); this.emit("nearmiss"); }
                }
                if (Math.abs(gap) > 10) continue;
                const h = NR.boxHit(c, t, undefined, undefined, t.length, t.width);
                if (!h) continue;
                c.x -= h.nx * h.depth; c.y -= h.ny * h.depth;
                const rvx = c.vx - Math.cos(t.a) * t.speed, rvy = c.vy - Math.sin(t.a) * t.speed, into = rvx * h.nx + rvy * h.ny;
                if (into > 0) {
                    c.vx -= h.nx * into * 1.3; c.vy -= h.ny * into * 1.3;
                    this.crash(c, into);
                }
                this.track.project(c.x, c.y, c);
            }
        }

        bump() {
            const cs = this.cars;
            for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
                const a = cs[i], b = cs[j], h = NR.boxHit(a, b);
                if (!h) continue;
                const p = h.depth / 2;
                a.x -= h.nx * p; a.y -= h.ny * p; b.x += h.nx * p; b.y += h.ny * p;
                const into = (a.vx - b.vx) * h.nx + (a.vy - b.vy) * h.ny;
                if (into > 0) {
                    const k = into * 0.62;
                    a.vx -= h.nx * k; a.vy -= h.ny * k; b.vx += h.nx * k; b.vy += h.ny * k;
                    this.crash(a === this.player || b !== this.player ? a : b, into, a === this.player ? b : a);
                }
                this.track.project(a.x, a.y, a); this.track.project(b.x, b.y, b);
            }
        }

        unstick(c) {
            const road = Math.atan2(this.track.ty[c.idx], this.track.tx[c.idx]);
            const lost = Math.abs(c.vf) < 2 || Math.cos(c.a - road) < -0.2;
            c.wrongWay = Math.cos(c.a - road) < -0.2 && c.vf > 3;
            c.stuck = lost ? c.stuck + NR.DT : 0;
            if (c.pilot && c.stuck > 1.6) this.recover(c);
        }

        progress(c) {
            c.dist = c.prog + c.offset;
            if (c.finish !== null) return;
            const laps = Math.floor(c.dist / this.track.length);
            if (laps > c.laps && this.track.kind !== "highway") {
                const t = this.time - c.lapStart;
                c.lapTimes.push(t); c.laps = laps; c.lapStart = this.time;
                if (c === this.player) { const best = this.bestLap === null || t < this.bestLap; if (best) this.bestLap = t; this.emit("lap", { time: t, best, lap: laps }); }
            }
            if (c.dist >= this.distance) {
                c.finish = this.time;
                if (c === this.player) { this.state = "finished"; this.emit("finish"); }
            }
        }

        rank() {
            const order = this.order = this.cars.slice().sort((a, b) =>
                a.finish !== null || b.finish !== null ? (a.finish ?? Infinity) - (b.finish ?? Infinity) : b.dist - a.dist);
            order.forEach((c, i) => { c.place = i + 1; });
        }

        /** Finishing order, estimating times for cars still on the road. */
        results() {
            return this.order.map(c => ({
                name: c.name, you: c === this.player, finished: c.finish !== null, bestLap: c.lapTimes.length ? Math.min(...c.lapTimes) : null,
                time: c.finish !== null ? c.finish : this.time + Math.max(0, this.distance - c.dist) / Math.max(15, c.dist / Math.max(1, this.time))
            }));
        }
    }
    Race.GHOST_HZ = GHOST_HZ;
    NR.Race = Race;
});

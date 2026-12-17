/**
 * Somebody on foot is hit by a car going fast. They are thrown, lie where they
 * end up, people gather round, and an ambulance comes with two medics and a
 * stretcher to take them to hospital. At low speed nothing of the sort happens:
 * people jump clear and shout (see dodge() in citysim.js). Like crash.js this
 * is only for the live city (`sim.real`). Adds its methods to CitySim.
 *
 * `p.hurt` is { state: "fly" | "down" | "carried" | "gone", or for somebody in a
 * crashed car `car` and "inside", then "pulled"; z: height of their
 * middle, tilt: 0 upright, odd quarter turns lying }. `p.watch` is somebody
 * standing by, and `p.watch.of` whom they came to see.
 */
NR.define(function (NR) {
    const PI = Math.PI, FAST = 7.5, LYING = 0.17, CROWD = 8, RUN = 3.4, CARRY = 1.7, TEND = 6, STAIN = 26, SEAT = 0.72;
    const lying = t => PI / 2 + Math.round((t - PI / 2) / PI) * PI;   // the nearest way to lie, face up or face down

    Object.assign(NR.CitySim.prototype, {
        /** Is this car hitting this person too fast for them to get away? Only a person at the wheel can do that. */
        runsOver(p, d) {
            const c = d.car; if (!this.real || d.auto || p.hurt || Math.abs(c.vf) < FAST) return false;
            return !!NR.boxHit(c, { x: p.x, y: p.y, a: c.a }, c.length, c.width, 0.5, 0.5);
        },
        knockDown(p, d) {
            const c = d.car, v = Math.abs(c.vf), way = Math.atan2(c.vy, c.vx), side = (this.rand() - 0.5) * 3, off = Math.min(11, 2 + v * 0.6);
            p.hurt = { state: "fly", z: 0.95, pz: 0.95, vx: Math.cos(way) * off - Math.sin(way) * side, vy: Math.sin(way) * off + Math.cos(way) * side, vz: 1.2 + Math.min(2.6, v * 0.13), tilt: 0, ptilt: 0, spin: 2.6 + v * 0.26, flail: 0, tries: 0 };
            Object.assign(p, { a: way, pa: way, road: true, angry: 0, scared: 0, gaze: 0, watch: null, vf: 0, calm: true }); this.fallen.push(p);
            c.vx *= 0.86; c.vy *= 0.86; d.stats.hurt = (d.stats.hurt || 0) + 1;
            this.emit("struck", d, { x: p.x, y: p.y, force: v, person: p });
        },
        stepHurt(p) {
            const h = p.hurt, dt = NR.DT; if (/carried|pulled|inside/.test(h.state)) return;   // others move them
            p.px = p.x; p.py = p.y; p.pa = p.a; h.pz = h.z; h.ptilt = h.tilt;
            if (h.state !== "fly") return;
            h.vz -= 9.8 * dt; h.z += h.vz * dt;
            const floor = LYING + 0.7 * Math.abs(Math.cos(h.tilt)), down = h.z <= floor;
            if (down) {
                if (h.vz < -2.5) this.emit("flop", null, { x: p.x, y: p.y });
                h.z = floor; h.vz = h.vz < -2 ? -h.vz * 0.22 : 0;
                const v = Math.hypot(h.vx, h.vy), k = v > 0 ? Math.max(0, 1 - 7.4 * this.grip * dt / v) : 0; h.vx *= k; h.vy *= k;
                h.spin += ((lying(h.tilt) - h.tilt) * 26 - h.spin * 7) * dt;
            }
            h.tilt += h.spin * dt; h.flail += (Math.hypot(h.vx, h.vy) + Math.abs(h.spin)) * dt * 0.8;
            const nx = p.x + h.vx * dt, ny = p.y + h.vy * dt;
            if (this.walkable(nx, ny, { x: p.x, y: p.y })) { p.x = nx; p.y = ny; } else { h.vx *= -0.2; h.vy *= -0.2; }
            if (!down || Math.hypot(h.vx, h.vy) > 0.15 || Math.abs(h.spin) > 0.25 || Math.abs(Math.cos(h.tilt)) > 0.12) return;
            h.tilt = lying(h.tilt); Object.assign(h, { state: "down", lain: this.time, vx: 0, vy: 0, z: LYING, pz: LYING, ptilt: h.tilt }); this.stain(p);
        },
        /** Blood under the head of somebody who lies there. */
        stain(p) {
            const h = p.hurt, head = -Math.sign(Math.sin(h.tilt)) * 0.6; h.stain = { x: p.x + Math.cos(p.a) * head, y: p.y + Math.sin(p.a) * head, since: this.time, until: Infinity, turn: this.rand() * 6 };
            this.stains.push(h.stain); if (this.stains.length > 10) this.stains.shift();
        },

        // ── Passers-by ────────────────────────────────────────────────────────
        gather(p) {
            const c = p.hurt.car, near = p.hurt.state === "inside" ? c.wreck.fire ? 9 : 4 : 2.3, bad = (x, y) => this.standing(x, y) || this.hot(x, y, 7.5);
            const round = this.people.filter(o => o.watch && o.watch.of === p && !o.watch.back), far = o => Math.hypot(o.x - p.x, o.y - p.y);
            if (round.length < CROWD) this.people.filter(o => !o.hurt && !o.watch && (o.go.arm < 0 || o.wait) && !(o.scared > 0) && far(o) < 60).sort((a, b) => far(a) - far(b)).slice(0, CROWD - round.length)
                .forEach((o, i) => { o.watch = { of: p, turn: Math.atan2(o.y - p.y, o.x - p.x), r: near + this.rand() * 1.1, a0: o.a, here: false, says: !i && !round.length }; round.push(o); });
            for (const { watch: w } of round) if (w.r < near || w.r > near + 1.2) { w.r = near + this.rand() * 1.1; w.here = false; }
            // Spread them out, so that nobody stands inside anybody else, and leave the medics a way through.
            round.sort((a, b) => a.watch.turn - b.watch.turn);
            for (let k = 0; k < 4 && round.length > 1; k++) round.forEach((o, i) => { const a = o.watch, b = round[(i + 1) % round.length].watch, d = NR.wrapAngle(b.turn - a.turn); if (Math.abs(d) < 0.42) { const s = (d < 0 ? -1 : 1) * (0.42 - Math.abs(d)) / 2; a.turn -= s; b.turn += s; } });
            for (const o of round) for (let k = 0; k < 8 && !o.watch.here && bad(p.x + Math.cos(o.watch.turn) * o.watch.r, p.y + Math.sin(o.watch.turn) * o.watch.r); k++) o.watch.turn += 0.5;
            const van = this.rescues.find(q => q.kind === "ambulance" && q.at === p && q.phase === "work"); if (!van) return;
            const m = Math.atan2(van.car.y - p.y, van.car.x - p.x); for (const { watch: w } of round) { const d = NR.wrapAngle(w.turn - m); if (Math.abs(d) < 0.9) w.turn = m + (d < 0 ? -1 : 1) * (0.9 + Math.abs(d) * 0.4); }
        },
        /** Walks over, stands and looks, and goes back to where they were going. */
        stepWatch(p) {
            const w = p.watch, dt = NR.DT, h = w.of.hurt; p.px = p.x; p.py = p.y;
            if (!h || h.loaded) w.back = true;
            const tx = w.back ? p.x - p.ox : w.of.x + Math.cos(w.turn) * w.r, ty = w.back ? p.y - p.oy : w.of.y + Math.sin(w.turn) * w.r;
            // A new place to stand, or something in the way: look for a path. Only one person does that in each step.
            if (!w.goal || Math.hypot(tx - w.goal[0], ty - w.goal[1]) > 0.6 || w.stall > 0.8) {
                if (this.thought !== this.tick) { this.thought = this.tick; w.goal = [tx, ty]; w.way = this.trail(this.footpath([p.x, p.y], w.goal)); w.u = w.stall = 0; w.here = false; w.tries = (w.tries || 0) + 1; }
                else if (!w.way) { p.vf = 0; p.calm = true; return; }
            }
            if (w.u < w.way.len) {
                const v = w.back ? p.pace : 2.5, u = Math.min(w.way.len, w.u + v * dt), b = w.way.at(u); w.here = false;
                if ((this.tick + p.id) % 2 === 0) w.halt = this.standing(b.x, b.y, 0.12) && !this.standing(p.x, p.y, 0.12);
                if (w.halt) { p.vf = 0; w.stall += dt; } else { w.u = u; w.stall = 0; p.ox += b.x - p.x; p.oy += b.y - p.y; p.x = b.x; p.y = b.y; p.a += NR.wrapAngle(b.a - p.a) * 0.15; p.vf = v; p.walk += v * dt; }
            } else {
                p.vf = 0;
                if (w.back) { if (Math.hypot(tx - p.x, ty - p.y) > 1 && w.tries < 12) { w.stall += dt * 0.5; p.calm = true; return; } p.a = w.a0; p.watch = null; p.calm = p.road = false; return; }
                if ((this.tick + p.id) % 20 === 0 && this.standing(p.x, p.y, 0.1)) { w.turn += 0.6; w.goal = null; }   // a truck has stopped right here
                if (!w.here) { w.here = true; if (w.says) { w.says = false; this.emit("gasp", null, { x: p.x, y: p.y, person: p }); } }
                p.a += NR.wrapAngle(Math.atan2(w.of.y - p.y, w.of.x - p.x) - p.a) * 0.12;
            }
            p.calm = true; p.road = !this.city.onPath(p.x, p.y);
            for (const d of this.drivers) if (this.runsOver(p, d)) return this.knockDown(p, d);
        },

        // ── Help ──────────────────────────────────────────────────────────────
        stepCasualties() {
            if (this.tick % 30) return;
            if (this.stains.length) this.stains = this.stains.filter(s => this.time < s.until);
            for (const p of this.fallen.slice()) {
                const h = p.hurt, inside = h.state === "inside"; if (h.state !== "down" && !inside) continue;
                if (inside && !h.car.wreck) { this.takeAway(p); continue; }
                if (inside && !this.handled(h.car)) this.doorway(p);
                this.gather(p);                                     // emergency.js sends the ambulance
                if ((h.tries > 60 || this.time - h.lain > 240) && (!this.fleet || this.unseen(p)) || this.time - h.lain > 900) this.takeAway(p);
            }
        },
        /** Off to hospital. Somebody else takes their place in the crowd, far from here. */
        takeAway(p) {
            const c = this.player && this.player.car, town = this.city.nodes.filter(n => n.ways && !n.wild), far = town.filter(n => !c || Math.hypot(n.x - c.x, n.y - c.y) > 160), h = p.hurt;
            if (h.stain) h.stain.until = Math.min(h.stain.until, this.time + STAIN); h.state = "gone"; this.fallen.splice(this.fallen.indexOf(p), 1);
            if (h.car && h.car.wreck && h.car.wreck.who === p) Object.assign(h.car.wreck, { who: null, taken: true, age: 0 });
            Object.assign(p, { hurt: null, calm: false, road: false, from: null, ox: 0, oy: 0, stall: 0, n: this.rand.pick(far.length ? far : town), q: this.rand.int(4) });
            this.nextWalk(p); this.movePerson(p); p.px = p.x; p.py = p.y; p.pa = p.a;
        },
        /** The way the medics walk: from the back doors, round the side, to the casualty. */
        medicsWay(q) {
            const c = q.car, cs = Math.cos(c.a), sn = Math.sin(c.a), p = q.at, side = (p.y - c.y) * cs - (p.x - c.x) * sn < -0.2 ? -1 : 1, at = (f, s) => [c.x + cs * f - sn * s * side, c.y + sn * f + cs * s * side], behind = (p.x - c.x) * cs + (p.y - c.y) * sn < 1;
            const pts = [at(-4, 0), at(-4.3, 1.9)]; if (!behind) pts.push(at(2.8, 1.9));
            pts.push(...this.footpath(pts[pts.length - 1], [p.x, p.y], 0.6).slice(1));
            const end = pts[pts.length - 1], [x, y] = pts[pts.length - 2], far = Math.hypot(end[0] - x, end[1] - y) || 1, stop = Math.min(1, far / 2); pts[pts.length - 1] = [end[0] - (end[0] - x) / far * stop, end[1] - (end[1] - y) / far * stop];
            return this.trail(pts);
        },
        beginAmbulance(q) {
            const p = q.at; if (p.hurt.state === "inside") this.doorway(p, q.car);
            const b = (q.way = this.medicsWay(q)).at(0); q.step = "go"; q.u = q.st = 0; q.bed = { ...b, h: SEAT, px: b.x, py: b.y, pa: b.a, ph: SEAT };
            q.staff = [1.3, -1.3].map(e => { const x = b.x + Math.cos(b.a) * e, y = b.y + Math.sin(b.a) * e; return { x, y, px: x, py: y, a: b.a, vf: 0, walk: 0, pose: 0, calm: true }; }); this.gather(p); this.emit("medics", null, { x: p.x, y: p.y });
        },
        stepAmbulance(q) {
            const p = q.at, h = p.hurt, c = q.car, dt = NR.DT;
            if (!h) return this.nextJob(q);
            if (q.phase === "coming") { if (!this.ready("ambulance", p)) this.nextJob(q); else if (this.arrive(q) === false) h.tries += 12; return; }
            const B = q.bed; Object.assign(B, { px: B.x, py: B.y, pa: B.a, ph: B.h }); q.st += dt;
            if (h.state === "carried" || h.state === "pulled") { p.px = p.x; p.py = p.y; p.pa = p.a; h.pz = h.z; h.ptilt = h.tilt; }
            const next = step => { q.step = step; q.st = 0; }, place = (o, x, y, a, k, vf, pose) => { o.px = o.x; o.py = o.y; o.x = NR.lerp(o.x, x, k); o.y = NR.lerp(o.y, y, k); o.a += NR.wrapAngle(a - o.a) * 0.2; o.vf = vf; o.walk += vf * dt; o.pose = pose; };
            const along = (v, way) => { q.u = NR.clamp(q.u + v * way * dt, 0, q.way.len); const b = q.way.at(q.u); B.x = b.x; B.y = b.y; const f = q.way.at(q.u + 1.3), r = q.way.at(q.u - 1.3); B.a += NR.wrapAngle(Math.atan2(f.y - r.y, f.x - r.x) - B.a) * 0.25; q.staff.forEach((o, i) => place(o, i ? r.x : f.x, i ? r.y : f.y, B.a + (way < 0 ? PI : 0), 0.3, v, "carry")); };
            const beside = pose => q.staff.forEach((o, i) => { const spot = (s, e) => { const a = p.a + s * PI / 2; return { x: p.x + Math.cos(a) * 0.68 + Math.cos(p.a) * e, y: p.y + Math.sin(a) * 0.68 + Math.sin(p.a) * e, a: a + PI }; }; let b = spot(i ? 1 : -1, i ? -0.35 : 0.25); if (this.standing(b.x, b.y, 0.1)) b = spot(i ? -1 : 1, i ? -0.6 : 0.6); place(o, b.x, b.y, b.a, 0.1, 0, pose); });
            const carry = () => { p.x = B.x; p.y = B.y; p.a = B.a + PI; h.z = B.h + 0.2; };   // somebody lying on their back points away from their head
            if (q.step === "go") { along(RUN, 1); if (q.u >= q.way.len) next("tend"); }
            else if (q.step === "tend") { beside(q.st > 0.5 ? "kneel" : ""); B.h = Math.max(0.14, B.h - dt); if (q.st > TEND) { if (h.state === "inside") { h.state = "pulled"; q.from = { x: h.car.x, y: h.car.y }; q.to = { x: p.x, y: p.y }; next("pull"); } else { q.from = { x: p.x, y: p.y, a: p.a, z: h.z, tilt: h.tilt }; h.state = "carried"; next("lift"); } } }
            else if (q.step === "pull") {                          // out through the door, head first
                const k = Math.min(1, q.st / 2.4), f = q.from, e = q.to; p.px = p.x; p.py = p.y; h.pz = h.z; beside("carry"); p.x = NR.lerp(f.x, e.x, k); p.y = NR.lerp(f.y, e.y, k); h.z = 0.17 + Math.sin(k * PI) * 0.25;
                q.staff.forEach((o, i) => { const a = p.a + (i ? PI / 2 : -PI / 2); o.x = NR.lerp(o.px, e.x + Math.cos(a) * 0.68, 0.1); o.y = NR.lerp(o.py, e.y + Math.sin(a) * 0.68, 0.1); o.pose = "kneel"; });
                if (k === 1) { q.from = { x: p.x, y: p.y, a: p.a, z: h.z, tilt: h.tilt }; h.state = "carried"; next("lift"); }
            }
            else if (q.step === "lift") {                          // onto the stretcher, on their back, and then up
                const f = q.from, t = NR.clamp(q.st / 1.1, 0, 1), k = t * t * (3 - 2 * t), back = PI / 2 + Math.round((f.tilt - PI / 2) / (2 * PI)) * 2 * PI;
                q.staff.forEach((o, i) => { const e = i ? -1.3 : 1.3; place(o, B.x + Math.cos(B.a) * e, B.y + Math.sin(B.a) * e, B.a + (i ? 0 : PI), q.st > 1.1 ? 0.1 : 0, 0, q.st > 1.1 ? "carry" : "kneel"); });
                if (q.st > 1.6) B.h = Math.min(SEAT, B.h + dt * 1.1);
                p.x = NR.lerp(f.x, B.x, k); p.y = NR.lerp(f.y, B.y, k); p.a = NR.lerpAngle(f.a, B.a + PI, k); h.tilt = NR.lerp(f.tilt, back, k); h.z = NR.lerp(f.z, B.h + 0.2, k) + Math.sin(k * PI) * 0.15;
                if (h.stain && h.stain.until === Infinity) h.stain.until = this.time + STAIN;
                if (q.st > 2.3) next("carry");
            } else if (q.step === "carry") { along(CARRY, -1); carry(); if (q.u <= 0) { h.loaded = true; next("load"); } }
            else {
                const f = NR.lerp(-4, -1.4, Math.min(1, q.st / 1.2)); B.x = c.x + Math.cos(c.a) * f; B.y = c.y + Math.sin(c.a) * f; B.a += NR.wrapAngle(c.a + PI - B.a) * 0.12; B.h = Math.min(0.95, B.h + dt * 0.4); carry();
                q.staff.forEach((o, i) => { const s = i ? 0.8 : -0.8; place(o, c.x - Math.cos(c.a) * 4 - Math.sin(c.a) * s, c.y - Math.sin(c.a) * 4 + Math.cos(c.a) * s, c.a, 0.08, 0, ""); });
                if (q.st < 1.6) return;
                this.takeAway(p); q.full = true; this.emit("saved", null, { x: c.x, y: c.y });
                this.nextJob(q);
            }
        }
    });
    NR.HURT = FAST;
});

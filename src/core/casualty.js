/**
 * Somebody on foot is hit by a car going fast. They are thrown, lie where they
 * end up, people gather round, and an ambulance comes with two medics and a
 * stretcher to take them to hospital. At low speed nothing of the sort happens:
 * people jump clear and shout (see dodge() in citysim.js). Like crash.js this
 * is only for the live city (`sim.real`). Adds its methods to CitySim.
 *
 * `p.hurt` is { state: "fly" | "down" | "carried" | "gone", z: height of their
 * middle, tilt: 0 upright, odd quarter turns lying }. `p.watch` is somebody
 * standing by, and `p.watch.of` whom they came to see.
 */
NR.define(function (NR) {
    const PI = Math.PI, FAST = 7.5, LYING = 0.17, CROWD = 8, STOP = 7.2, RUN = 3.4, CARRY = 1.7, TEND = 6, STAIN = 26, SEAT = 0.72;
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
            const h = p.hurt, dt = NR.DT; if (h.state === "carried") return;   // the medics move them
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
            const head = -Math.sign(Math.sin(h.tilt = lying(h.tilt))) * 0.6;
            Object.assign(h, { state: "down", lain: this.time, vx: 0, vy: 0, z: LYING, pz: LYING, ptilt: h.tilt, stain: { x: p.x + Math.cos(p.a) * head, y: p.y + Math.sin(p.a) * head, since: this.time, until: Infinity, turn: this.rand() * 6 } });
            this.stains.push(h.stain); if (this.stains.length > 10) this.stains.shift();
        },

        // ── Passers-by ────────────────────────────────────────────────────────
        /** Is a car on this spot? */
        standing(x, y) { return [this.movers, this.city.parkedNear(x, y, this.near)].some(list => list.some(o => Math.abs(o.x - x) < 6 && Math.abs(o.y - y) < 6 && NR.boxHit({ x, y, a: 0 }, o, 0.5, 0.5, o.length, o.width))); },
        gather(p) {
            const round = this.people.filter(o => o.watch && o.watch.of === p && !o.watch.back), far = o => Math.hypot(o.x - p.x, o.y - p.y);
            if (round.length < CROWD) this.people.filter(o => !o.hurt && !o.watch && (o.go.arm < 0 || o.wait) && !(o.scared > 0) && far(o) < 60).sort((a, b) => far(a) - far(b)).slice(0, CROWD - round.length)
                .forEach((o, i) => { o.watch = { of: p, turn: Math.atan2(o.y - p.y, o.x - p.x), r: 2.3 + this.rand() * 1.1, a0: o.a, here: false, says: !i && !round.length }; round.push(o); });
            // Spread them out, so that nobody stands inside anybody else, and leave the medics a way through.
            round.sort((a, b) => a.watch.turn - b.watch.turn);
            for (let k = 0; k < 4 && round.length > 1; k++) round.forEach((o, i) => { const a = o.watch, b = round[(i + 1) % round.length].watch, d = NR.wrapAngle(b.turn - a.turn); if (Math.abs(d) < 0.42) { const s = (d < 0 ? -1 : 1) * (0.42 - Math.abs(d)) / 2; a.turn -= s; b.turn += s; } });
            for (const o of round) for (let k = 0; k < 8 && !o.watch.here && this.standing(p.x + Math.cos(o.watch.turn) * o.watch.r, p.y + Math.sin(o.watch.turn) * o.watch.r); k++) o.watch.turn += 0.5;
            const van = this.rescues.find(q => q.kind === "ambulance" && q.at === p && q.phase === "work"); if (!van) return;
            const m = Math.atan2(van.car.y - p.y, van.car.x - p.x); for (const { watch: w } of round) { const d = NR.wrapAngle(w.turn - m); if (Math.abs(d) < 0.9) w.turn = m + (d < 0 ? -1 : 1) * (0.9 + Math.abs(d) * 0.4); }
        },
        /** Walks over, stands and looks, and goes back to where they were going. */
        stepWatch(p) {
            const w = p.watch, dt = NR.DT, h = w.of.hurt; p.px = p.x; p.py = p.y;
            if (!h || h.loaded) w.back = true;
            const tx = w.back ? p.x - p.ox : w.of.x + Math.cos(w.turn) * w.r, ty = w.back ? p.y - p.oy : w.of.y + Math.sin(w.turn) * w.r, dx = tx - p.x, dy = ty - p.y, m = Math.hypot(dx, dy), v = w.back ? p.pace : 2.5;
            if (m > 0.25 && (!w.here || w.back || m > 0.6)) {
                const step = Math.min(m, v * dt);
                let a = Math.atan2(dy, dx); w.here = false;
                if ((this.tick + p.id) % 3 === 0) w.round = !(w.lost > 5) && this.standing(p.x + Math.cos(a) * 0.6, p.y + Math.sin(a) * 0.6) ? w.round || (this.rand() < 0.5 ? 1 : -1) : 0;
                if (w.round) { a += w.round * 1.4; w.lost = (w.lost || 0) + dt; }       // round a car that is in the way
                const ux = Math.cos(a) * step, uy = Math.sin(a) * step; p.ox += ux; p.oy += uy; p.x += ux; p.y += uy; p.a += NR.wrapAngle(a - p.a) * 0.15; p.vf = v; p.walk += v * dt;
            } else {
                p.vf = 0;
                if (w.back) { p.ox = p.oy = 0; p.a = w.a0; p.watch = null; p.calm = p.road = false; this.movePerson(p); return; }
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
                const h = p.hurt; if (h.state !== "down") continue;
                this.gather(p);
                if (this.time - h.lain > 2.5 && this.rescues.length < 4 && !this.rescues.some(q => q.kind === "ambulance" && q.phase !== "leave" && Math.hypot(q.at.x - p.x, q.at.y - p.y) < 60) && !this.dispatch("ambulance", p, 6.4)) h.tries++;
                if (h.tries > 60 || this.time - h.lain > 200) this.takeAway(p);
            }
        },
        /** Off to hospital. Somebody else takes their place in the crowd, far from here. */
        takeAway(p) {
            const c = this.player && this.player.car, town = this.city.nodes.filter(n => n.ways && !n.wild), far = town.filter(n => !c || Math.hypot(n.x - c.x, n.y - c.y) > 160), h = p.hurt;
            if (h.stain) h.stain.until = Math.min(h.stain.until, this.time + STAIN); h.state = "gone"; this.fallen.splice(this.fallen.indexOf(p), 1);
            Object.assign(p, { hurt: null, calm: false, road: false, from: null, ox: 0, oy: 0, stall: 0, n: this.rand.pick(far.length ? far : town), q: this.rand.int(4) });
            this.nextWalk(p); this.movePerson(p); p.px = p.x; p.py = p.y; p.pa = p.a;
        },
        /** The way the medics walk: from the back doors, round the side, to the casualty. */
        medicsWay(q) {
            const c = q.car, cs = Math.cos(c.a), sn = Math.sin(c.a), p = q.at, side = (p.y - c.y) * cs - (p.x - c.x) * sn < -0.2 ? -1 : 1, at = (f, s) => [c.x + cs * f - sn * s * side, c.y + sn * f + cs * s * side];
            const pts = [at(-4, 0), at(-4.3, 1.9), at(2.8, 1.9)], [x, y] = pts[2], far = Math.hypot(p.x - x, p.y - y) || 1; pts.push([p.x - (p.x - x) / far, p.y - (p.y - y) / far]);
            const leg = pts.slice(1).map((b, i) => Math.hypot(b[0] - pts[i][0], b[1] - pts[i][1]));
            return { len: leg.reduce((a, b) => a + b, 0), at(u) { let i = 0; while (i < leg.length - 1 && u > leg[i]) u -= leg[i++]; const t = leg[i] ? u / leg[i] : 0, a = pts[i], b = pts[i + 1]; return { x: NR.lerp(a[0], b[0], t), y: NR.lerp(a[1], b[1], t), a: Math.atan2(b[1] - a[1], b[0] - a[0]) }; } };
        },
        stepAmbulance(q) {
            const p = q.at, h = p.hurt, c = q.car, dt = NR.DT;
            if (!h) return this.depart(q);
            const begin = () => { const b = (q.way = this.medicsWay(q)).at(0); q.step = "go"; q.u = q.st = 0; q.bed = { ...b, h: SEAT, px: b.x, py: b.y, pa: b.a, ph: SEAT }; };
            if (q.phase === "coming") {
                const here = this.arrive(q, STOP); if (here === false) h.tries += 12; if (!here) return;
                begin(); q.staff = [1.3, -1.3].map(e => { const x = q.bed.x + Math.cos(q.bed.a) * e, y = q.bed.y + Math.sin(q.bed.a) * e; return { x, y, px: x, py: y, a: q.bed.a, vf: 0, walk: 0, pose: 0, calm: true }; }); this.gather(p); this.emit("medics", null, { x: p.x, y: p.y }); return;
            }
            const B = q.bed; Object.assign(B, { px: B.x, py: B.y, pa: B.a, ph: B.h }); q.st += dt;
            if (h.state === "carried") { p.px = p.x; p.py = p.y; p.pa = p.a; h.pz = h.z; h.ptilt = h.tilt; }
            const next = step => { q.step = step; q.st = 0; }, place = (o, x, y, a, k, vf, pose) => { o.px = o.x; o.py = o.y; o.x = NR.lerp(o.x, x, k); o.y = NR.lerp(o.y, y, k); o.a += NR.wrapAngle(a - o.a) * 0.2; o.vf = vf; o.walk += vf * dt; o.pose = pose; };
            const along = (v, way) => { q.u = NR.clamp(q.u + v * way * dt, 0, q.way.len); const b = q.way.at(q.u); B.x = b.x; B.y = b.y; B.a += NR.wrapAngle(b.a - B.a) * 0.07; q.staff.forEach((o, i) => { const e = i ? -1.3 : 1.3; place(o, B.x + Math.cos(B.a) * e, B.y + Math.sin(B.a) * e, B.a + (way < 0 ? PI : 0), 1, v, "carry"); }); };
            const beside = pose => q.staff.forEach((o, i) => { const a = p.a + (i ? PI / 2 : -PI / 2), e = i ? -0.35 : 0.25; place(o, p.x + Math.cos(a) * 0.68 + Math.cos(p.a) * e, p.y + Math.sin(a) * 0.68 + Math.sin(p.a) * e, a + PI, 0.1, 0, pose); });
            const carry = () => { p.x = B.x; p.y = B.y; p.a = B.a; h.z = B.h + 0.2; };
            if (q.step === "go") { along(RUN, 1); if (q.u >= q.way.len) next("tend"); }
            else if (q.step === "tend") { beside(q.st > 0.5 ? "kneel" : ""); B.h = Math.max(0.14, B.h - dt); if (q.st > TEND) { q.from = { x: p.x, y: p.y, a: p.a, z: h.z, tilt: h.tilt }; h.state = "carried"; next("lift"); } }
            else if (q.step === "lift") {                          // onto the stretcher, on their back, and then up
                const f = q.from, t = NR.clamp(q.st / 1.1, 0, 1), k = t * t * (3 - 2 * t), back = PI / 2 + Math.round((f.tilt - PI / 2) / (2 * PI)) * 2 * PI;
                q.staff.forEach((o, i) => { const e = i ? -1.3 : 1.3; place(o, B.x + Math.cos(B.a) * e, B.y + Math.sin(B.a) * e, B.a + (i ? 0 : PI), q.st > 1.1 ? 0.1 : 0, 0, q.st > 1.1 ? "carry" : "kneel"); });
                if (q.st > 1.6) B.h = Math.min(SEAT, B.h + dt * 1.1);
                p.x = NR.lerp(f.x, B.x, k); p.y = NR.lerp(f.y, B.y, k); p.a = NR.lerpAngle(f.a, B.a, k); h.tilt = NR.lerp(f.tilt, back, k); h.z = NR.lerp(f.z, B.h + 0.2, k) + Math.sin(k * PI) * 0.15;
                if (h.stain && h.stain.until === Infinity) h.stain.until = this.time + STAIN;
                if (q.st > 2.3) next("carry");
            } else if (q.step === "carry") { along(CARRY, -1); carry(); if (q.u <= 0) { h.loaded = true; next("load"); } }
            else {
                const f = NR.lerp(-4, -1.4, Math.min(1, q.st / 1.2)); B.x = c.x + Math.cos(c.a) * f; B.y = c.y + Math.sin(c.a) * f; B.a += NR.wrapAngle(c.a + PI - B.a) * 0.12; B.h = Math.min(0.95, B.h + dt * 0.4); carry();
                q.staff.forEach((o, i) => { const s = i ? 0.8 : -0.8; place(o, c.x - Math.cos(c.a) * 4 - Math.sin(c.a) * s, c.y - Math.sin(c.a) * 4 + Math.cos(c.a) * s, c.a, 0.08, 0, ""); });
                if (q.st < 1.6) return;
                this.takeAway(p); this.emit("saved", null, { x: c.x, y: c.y });
                const more = this.fallen.find(o => o.hurt.state === "down" && Math.hypot(o.x - c.x, o.y - c.y) < 18); if (more) { q.at = more; begin(); } else this.depart(q);
            }
        }
    });
    NR.HURT = FAST;
});

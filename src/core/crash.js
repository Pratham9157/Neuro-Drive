/**
 * Crashes. A car that is hit hard enough leaves its rails and becomes a loose
 * body: it is shoved, spun, and from a hard enough knock rolled over. Then its
 * hazard lights and alarm go. If it is still more or less in its lane it drives
 * on after a while. If not, the crane truck comes, picks it up and puts it back
 * on its wheels. Adds its methods to CitySim.
 *
 * Only when `sim.real` is set, which the live city does. Lessons and exams keep
 * the simple bumps that the shipped brains were trained and marked with.
 *
 * A loose car has `wreck`: { w: spin, roll, rv: roll rate, z: how far off the
 * ground, vz, rest, held: the crane has it } and `alarm`, seconds of it left.
 */
NR.define(function (NR) {
    const G = NR.CITY, PI = Math.PI, GRAV = 9.8, KNOCK = 1.6, AWAY = 105, NEAR = 7.6, SHAKEN = 6, GIVE_UP = 150;
    /** By car type: mass in tonnes, half its height and half its width. The last is a taxi. */
    const BODY = [{ m: 1.2, b: 0.72, a: 0.95 }, { m: 1.7, b: 0.88, a: 1.03 }, { m: 6, b: 1.65, a: 1.23 }, { m: 1.3, b: 0.64, a: 0.95 }];
    const body = c => BODY[c.driver ? 3 : c.type || 0], towards0 = (v, d) => Math.abs(v) < d ? 0 : v - Math.sign(v) * d;
    const ease = (a, b, v) => { const t = NR.clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    /** The crane's work, in seconds after it stops: hook on, lift, turn, put down, let go. */
    const HOOK = NR.CRANE = { on: 4.2, up: 6.2, turned: 9, down: 11, off: 12, done: 13.6 };
    const P = {};

    Object.assign(NR.CitySim.prototype, {
        // ── The blow ──────────────────────────────────────────────────────────
        /** Where two cars touch: the middle of the corners that are inside the other one. */
        touching(a, b) {
            let n = 0, x = 0, y = 0;
            for (const [p, q] of [[a, b], [b, a]]) {
                const cp = Math.cos(p.a), sp = Math.sin(p.a), cq = Math.cos(q.a), sq = Math.sin(q.a);
                for (const i of [-1, 1]) for (const j of [-1, 1]) {
                    const u = p.x + cp * i * p.length / 2 - sp * j * p.width / 2, v = p.y + sp * i * p.length / 2 + cp * j * p.width / 2, dx = u - q.x, dy = v - q.y;
                    if (Math.abs(dx * cq + dy * sq) < q.length / 2 + 0.1 && Math.abs(dy * cq - dx * sq) < q.width / 2 + 0.1) { n++; x += u; y += v; }
                }
            }
            return n ? { x: x / n, y: y / n } : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        },
        /**
         * Two cars meet, both free to move: an impulse at the point where they
         * touch, so an off-centre hit spins them. h is boxHit's, from c to o.
         * False when this is not a crash after all, only a nudge.
         */
        strike(c, o, h, parked) {
            if (o.crew || o.siren || o.wreck && o.wreck.held || c.wreck && c.wreck.held) return false;
            const free = o.wreck || o.driver, v = o.vf || 0, ox = free ? o.vx : Math.cos(o.a) * v, oy = free ? o.vy : Math.sin(o.a) * v;
            const A = body(c), B = body(o), p = this.touching(c, o), rx = p.x - c.x, ry = p.y - c.y, qx = p.x - o.x, qy = p.y - o.y, wc = c.wreck ? c.wreck.w : c.whirl || 0, wo = o.wreck ? o.wreck.w : o.whirl || 0;
            const ux = c.vx - wc * ry - ox + wo * qy, uy = c.vy + wc * rx - oy - wo * qx, vn = ux * h.nx + uy * h.ny;
            if (!o.wreck && vn < KNOCK) return false;
            if (!o.wreck && !(this.player && o === this.player.car)) this.loosen(o, parked);
            const share = B.m / (A.m + B.m); c.x -= h.nx * h.depth * share; c.y -= h.ny * h.depth * share; o.x += h.nx * h.depth * (1 - share); o.y += h.ny * h.depth * (1 - share);
            if (vn <= 0) return true;
            const Ia = A.m * (c.length ** 2 + c.width ** 2) / 12, Ib = B.m * (o.length ** 2 + o.width ** 2) / 12, hit = (nx, ny, u, e) => { const ka = rx * ny - ry * nx, kb = qx * ny - qy * nx; return (1 + e) * u / (1 / A.m + 1 / B.m + ka * ka / Ia + kb * kb / Ib); };
            const j = hit(h.nx, h.ny, vn, 0.18), tx = -h.ny, ty = h.nx, f = NR.clamp(hit(tx, ty, ux * tx + uy * ty, 0), -0.35 * j, 0.35 * j), jx = h.nx * j + tx * f, jy = h.ny * j + ty * f;
            this.shove(c, -jx / A.m, -jy / A.m, -(rx * jy - ry * jx) / Ia); this.shove(o, jx / B.m, jy / B.m, (qx * jy - qy * jx) / Ib);
            if (o.wreck && j > 2) { o.wreck.age = 0; o.alarm = Math.max(o.alarm || 0, 16); }
            return true;
        },
        /** Change how a car moves: by (x, y) metres a second, and w radians a second. A sideways blow may roll it. */
        shove(c, x, y, w) {
            c.vx += x; c.vy += y;
            if (!c.wreck) { c.whirl = NR.clamp((c.whirl || 0) + w * 0.8, -5, 5); return; }
            const q = c.wreck, cs = Math.cos(c.a), sn = Math.sin(c.a), side = y * cs - x * sn, along = Math.abs(x * cs + y * sn), B = body(c);
            q.w = NR.clamp(q.w + w, -9, 9); q.rest = 0;
            // Tyres grip the road while the body is thrown sideways, so it trips over its own wheels.
            if (Math.abs(side) > 5) { q.rv = NR.clamp(q.rv + Math.sign(side) * (Math.abs(side) - 2.2) * 0.62 * Math.sqrt(0.72 / B.b), -9, 9); q.vz = Math.min(4, Math.abs(side) * 0.2); }
            else if (along > 12) { q.rv += (q.w < 0 ? -1 : 1) * Math.min(7, (along - 7) * 0.45); q.vz = Math.min(5, along * 0.2); }
        },
        /** Takes a car off its rails, or a parked one out of its place. */
        loosen(c, parked) {
            if (!c.driver) { const v = c.vf || 0; c.vx = Math.cos(c.a) * v; c.vy = Math.sin(c.a) * v; }
            if (parked) { c.home = { x: c.x, y: c.y, a: c.a }; c.px = c.x; c.py = c.y; c.pa = c.a; this.city.unpark(c); this.loose.push(c); this.list(); }
            Object.assign(c, { whirl: 0, ease: null, aside: 0, alarm: 16, calm: true, giving: false, rank: 0, wreck: { w: 0, roll: 0, rv: 0, z: 0, vz: 0, proll: 0, pz: 0, rest: 0, age: 0, held: false, tries: 0 } });
            this.wrecks.push(c); this.emit("wreck", c.driver || null, { x: c.x, y: c.y, car: c });
        },

        // ── A loose car ───────────────────────────────────────────────────────
        stepWreck(c) {
            const q = c.wreck, B = body(c), dt = NR.DT, g = this.grip;
            c.px = c.x; c.py = c.y; c.pa = c.a; q.proll = q.roll; q.pz = q.z; q.age += dt; if (c.alarm > 0) c.alarm -= dt;
            if (q.held) return;
            // ── Rolling ── a box falling from edge to edge, losing some of its swing each time it lands.
            if (q.z > 0 || q.vz > 0) { q.vz -= GRAV * dt; q.z = Math.max(0, q.z + q.vz * dt); if (!q.z) q.vz = 0; }
            const was = NR.wrapAngle(q.roll * 4) / 4;              // from the nearest flat side
            if (q.rv || Math.abs(was) > 1e-3) {
                const s = Math.sin(q.roll), k = Math.cos(q.roll), slope = B.a * k * Math.sign(s) - B.b * s * Math.sign(k);
                if (!q.z) { q.rv -= GRAV * slope / ((B.a ** 2 + B.b ** 2) * 1.33) * dt; q.rv *= 1 - 0.5 * dt; }
                q.roll += q.rv * dt;
                const now = NR.wrapAngle(q.roll * 4) / 4;
                if (!q.z && was * now < 0 && Math.abs(now) < 0.4) { if (Math.abs(q.rv) > 2) this.emit("thud", null, { x: c.x, y: c.y, force: Math.abs(q.rv) * 1.6 }); q.rv *= 0.68; }
                if (!q.z && Math.abs(now) < 0.06 && Math.abs(q.rv) < 0.4) { q.roll -= now; q.rv = 0; }
            }
            // ── Sliding ──
            const turn = Math.round(q.roll / (PI / 2)), upright = !(turn % 4) && Math.abs(q.rv) < 0.5, cs = Math.cos(c.a), sn = Math.sin(c.a);
            let vf = c.vx * cs + c.vy * sn, vl = c.vy * cs - c.vx * sn; const speed = Math.hypot(vf, vl);
            if (!q.z) {
                if (upright) { vf = towards0(vf, 4.2 * g * dt); vl = towards0(vl, 7.8 * g * dt); } else if (speed > 0) { const k = Math.max(0, 1 - 5.2 * g * dt / speed); vf *= k; vl *= k; }
                q.w = towards0(q.w, (upright ? 3.4 : 2.2) * g * dt) * (1 - 0.35 * dt);
            }
            c.vx = vf * cs - vl * sn; c.vy = vf * sn + vl * cs; c.vf = vf; c.vl = vl; c.a = NR.wrapAngle(c.a + q.w * dt); c.x += c.vx * dt; c.y += c.vy * dt;
            if (speed > 0.1 || q.rest < 0.5) { const h = this.collide(c); if (h && h.force > 3 && h.kind !== "car" && h.kind !== "parked") { q.w *= 0.6; this.emit("thud", null, { x: c.x, y: c.y, force: h.force }); } }
            if (Math.hypot(c.vx, c.vy) < 0.3 && Math.abs(q.w) < 0.1 && !q.rv && !q.z) { c.vx = c.vy = c.vf = q.w = 0; q.rest += dt; } else q.rest = 0;
            if (q.rest < 1 || (this.tick + (c.id || 0)) % 30) return;
            if (!this.bent(c)) { if (q.rest > SHAKEN) this.settle(c); }
            else if (q.age > GIVE_UP || q.tries > 3) this.tidy(c);
            else if (q.rest > 2) this.sendCrane(c);
        },
        /** Where a car belongs: its parking place, or the lane under it. `free` unless somebody is standing there. */
        berth(c) {
            const open = p => !this.movers.some(o => o !== c && !o.siren && NR.boxHit(p, o, c.length + 0.6, c.width, o.length, o.width));
            if (c.home) return { ...c.home, free: open(c.home) };
            const { lane, s } = this.city.locate(c.x, c.y, c.a), far = lane.len - 3, s0 = NR.clamp(s, 3, far);
            for (let k = 0; k < 11; k++) { const t = s0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 2; if (t < 3 || t > far) continue; const p = lane.at(t); if (open(p)) return { x: p.x, y: p.y, a: p.a, free: true }; }
            const p = lane.at(s0); return { x: p.x, y: p.y, a: p.a, free: false };
        },
        /** Does it take a crane to get this car going again? */
        bent(c) {
            if (Math.round(c.wreck.roll / (PI / 2)) % 4) return true;
            const at = c.home ? null : this.city.locate(c.x, c.y, c.a), p = c.home || at.lane.at(at.s);
            return Math.abs(NR.wrapAngle(c.a - p.a)) > (c.home ? 0.3 : 0.5) || Math.hypot(c.x - p.x, c.y - p.y) > (c.home ? 1 : 1.9);
        },
        /** Back to normal: traffic eases into its lane and drives on, a taxi remembers its job, a parked car stays parked. */
        settle(c) {
            const i = this.wrecks.indexOf(c); if (i >= 0) this.wrecks.splice(i, 1);
            Object.assign(c, { wreck: null, alarm: 0, calm: false, whirl: 0, wait: 0, vf: 0 });
            if (c.home) { this.city.repark(c); c.home = null; c.vx = c.vy = undefined; this.loose.splice(this.loose.indexOf(c), 1); this.list(); return; }
            const { lane, s } = this.city.locate(c.x, c.y, c.a);
            if (c.driver) {
                const d = c.driver; Object.assign(c, { vx: 0, vy: 0, steer: 0, yaw: 0 }); Object.assign(d, { route: new NR.Route([lane], s), lane, offset: 0, stuck: 0, jam: 0, off: 0 });
                if (d.job) d.go(d.job.at.lane, d.job.at.s); else if (d.roam) this.wander(d, true);
            } else {
                const p = lane.at(s); c.route = new NR.Route([lane], s); this.extend(c); c.vx = c.vy = undefined; c.stun = 0.6; c.ease = { x: c.x - p.x, y: c.y - p.y, a: NR.wrapAngle(c.a - p.a) };
            }
        },
        /** No crane can get here: the car is simply put right, out of sight if it can be. */
        tidy(c) {
            const p = this.player && this.player.car; c.wreck.roll = c.wreck.z = 0;
            if (!c.driver && !c.home && this.spawn(c, p)) { this.wrecks.splice(this.wrecks.indexOf(c), 1); Object.assign(c, { wreck: null, alarm: 0, calm: false, vf: 5, vx: undefined, vy: undefined }); return; }
            const b = this.berth(c); Object.assign(c, { x: b.x, y: b.y, a: b.a, px: b.x, py: b.y, pa: b.a }); this.settle(c);
        },
        /** Traffic is not always exactly on its rails: it eases back after a bump, and pulls over for a siren. */
        offRail(c) {
            const e = c.ease; let want = 0;
            if (e) { const k = Math.exp(-Math.abs(c.vf) * NR.DT / 4.5); e.x *= k; e.y *= k; e.a *= k; c.x += e.x; c.y += e.y; c.a += e.a; if (Math.abs(e.x) + Math.abs(e.y) + Math.abs(e.a) < 0.02) c.ease = null; }
            for (const { car: o } of this.rescues) if (Math.abs(o.x - c.x) < 36 && Math.abs(o.y - c.y) < 36 && Math.abs(Math.sin(o.a - c.a)) < 0.5) want = 0.95;
            c.aside = (c.aside || 0) + NR.clamp(want - (c.aside || 0), -0.9 * NR.DT, 0.9 * NR.DT);
            if (c.aside) { c.x -= Math.sin(c.a) * c.aside; c.y += Math.cos(c.a) * c.aside; }
        },

        // ── Help on the way ───────────────────────────────────────────────────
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
        /** Sends a truck with a siren to `at`. It keeps to the middle of the road, where the others leave it room. */
        dispatch(kind, at, length) {
            const l = this.city.locate(at.x, at.y, at.a).lane; if (l.gate && this.bridgeShut()) return null;
            const ways = [l, l.twin].filter(q => q && !this.shut.has(q.id)).map(lane => ({ lane, s: lane.project(at.x, at.y).s })).sort((a, b) => (b.s > 12) - (a.s > 12));
            for (const w of ways) {
                const way = this.approach(w.lane, NR.clamp(w.s, 2, w.lane.len - 1), 5, G.lane); if (!way) continue;
                const p = way.at, car = { ...p, px: p.x, py: p.y, pa: p.a, vf: 9, length, width: 2.4, type: 2, rank: 0, siren: true, calm: true };
                const q = { kind, car, route: way.route, phase: "coming", t: 0, stuck: 0, at, staff: [] };
                this.rescues.push(q); this.list(); return q;
            }
            return null;
        },
        /** Metres of open road ahead of a truck with a siren. Cars that have pulled over do not count. */
        wayClear(q) {
            const c = q.car, cs = Math.cos(c.a), sn = Math.sin(c.a), half = c.length / 2, near = (o, m) => Math.abs(o.x - c.x) < m && Math.abs(o.y - c.y) < m;
            const list = this.movers.filter(o => o !== c && o !== q.at && near(o, 38) && (o.x - c.x) * cs + (o.y - c.y) * sn > 0), folk = this.people.concat(this.walker || []).filter(p => p.road && !p.hurt && near(p, 34));
            q.blocker = null;
            for (let d = half + 0.5; d < 30; d += 1.5) {
                q.route.at(d, P); const x = P.x + Math.sin(P.a) * G.lane, y = P.y - Math.cos(P.a) * G.lane, me = { x, y, a: P.a }, o = list.find(u => NR.boxHit(me, u, 1.5, c.width - 0.3, u.length, u.width));
                if (o) { q.blocker = o; return d - half; }
                if (folk.some(p => Math.hypot(p.x - x, p.y - y) < 1.6)) return d - half;
            }
            return 40;
        },
        /** One step along the way. `room`: metres to where it means to stop. Returns metres of route left. */
        driveRescue(q, room) {
            const c = q.car, r = q.route, left = r.left(); c.px = c.x; c.py = c.y; c.pa = c.a;
            if (this.tick % 5 === 0 || q.gap === undefined) q.gap = this.wayClear(q);
            const v = Math.min(r.piece.turn ? 6.5 : 14, r.piece.pace(r.s) * 1.1, Math.sqrt(Math.max(0, q.gap - 1.2) * 6), Math.sqrt(Math.max(0, Math.min(left, room)) * 5));
            c.vf += NR.clamp(v - c.vf, -8 * NR.DT, 3.5 * NR.DT); if (c.vf < 0.05) c.vf = 0;
            q.stuck = c.vf < 0.3 ? q.stuck + NR.DT : 0;
            r.move(c.vf * NR.DT); r.at(0, P); c.x = P.x + Math.sin(P.a) * G.lane; c.y = P.y - Math.cos(P.a) * G.lane; c.a = P.a;
            return left;
        },
        /** Drives up to whoever needs help. True once it has stopped there, false if it had to give up. */
        arrive(q, near) {
            const dist = Math.hypot(q.car.x - q.at.x, q.car.y - q.at.y), left = this.driveRescue(q, Math.max(0, dist - near));
            if (q.stuck > 3 && this.player && q.blocker === this.player.car) this.beg();
            if (q.car.vf < 0.1 && (dist < near + 0.6 || left < 0.6 || q.stuck > 4 && dist < near + 9)) { q.phase = "work"; q.t = 0; Object.assign(q.car, { vf: 0, px: q.car.x, py: q.car.y, pa: q.car.a }); return true; }
            if (q.t > 75) { this.endRescue(q); return false; }
        },
        /** The player is in the way. */
        beg() { if (this.time - (this.begged || -99) > 8) { this.begged = this.time; this.emit("siren", this.player); } },
        /** Home again, straight on from here. */
        depart(q) {
            const r = q.route, pieces = [r.piece]; let room = r.piece.len - r.s;
            while (room < AWAY * 1.5) {
                const l = pieces[pieces.length - 1]; if (!l.from) { pieces.push(l.lane); room += l.lane.len; continue; }
                const open = l.next.filter(t => !this.shut.has(t.lane.id) && !t.lane.gate), t = open.find(n => !n.turn) || open[0]; if (!t) break; pieces.push(t, t.lane); room += t.len + t.lane.len;
            }
            Object.assign(q, { phase: "leave", t: 0, gap: undefined, staff: [], route: new NR.Route(pieces, r.s) });
        },
        endRescue(q) { const i = this.rescues.indexOf(q); if (i >= 0) this.rescues.splice(i, 1); this.list(); },
        stepRescues() {
            for (const q of this.rescues.slice()) {
                q.t += NR.DT;
                if (q.phase === "leave") { const left = this.driveRescue(q, 99), p = this.player; if (left < 6 || q.t > 60 || p && q.t > 4 && Math.hypot(q.car.x - p.car.x, q.car.y - p.car.y) > 130) this.endRescue(q); }
                else if (q.kind === "crane") this.stepCrane(q); else this.stepAmbulance(q);
            }
        },

        // ── The crane ─────────────────────────────────────────────────────────
        sendCrane(c) {
            if (this.rescues.length > 3 || this.rescues.some(q => q.kind === "crane" && (q.at === c || q.phase !== "leave" && Math.hypot(q.at.x - c.x, q.at.y - c.y) < 45))) return;
            if (!this.dispatch("crane", c, 8.4)) c.wreck.tries += 0.1; else this.emit("crane", null, { x: c.x, y: c.y, over: !!(Math.round(c.wreck.roll / (PI / 2)) % 4) });
        },
        stepCrane(q) {
            const c = q.at, w = c.wreck, t = q.t;
            if (!w) return this.depart(q);                         // it sorted itself out
            if (q.phase === "coming") { if (this.arrive(q, NEAR) === false) w.tries++; return; }
            if (t < HOOK.on) return;
            if (!w.held) {
                const b = this.berth(c);
                if (!b.free && w.age < GIVE_UP) { q.t = HOOK.on - 0.5; if (this.player && Math.hypot(this.player.car.x - b.x, this.player.car.y - b.y) < 7) this.beg(); return; }
                w.held = true; c.alarm = 0; q.from = { x: c.x, y: c.y, a: c.a, roll: NR.wrapAngle(w.roll) }; q.to = b; c.vx = c.vy = c.vf = 0; this.emit("hoist", null, { x: c.x, y: c.y });
            }
            const f = q.from, b = q.to, k = ease(HOOK.up - 0.6, HOOK.turned, t), high = ease(HOOK.on, HOOK.up, t) * (1 - ease(HOOK.turned - 0.2, HOOK.down, t));
            c.x = NR.lerp(f.x, b.x, k); c.y = NR.lerp(f.y, b.y, k); c.a = NR.lerpAngle(f.a, b.a, k); w.roll = f.roll * (1 - k); w.z = high * 1.5;
            if (t > HOOK.down && !q.put) { q.put = true; this.emit("thud", null, { x: c.x, y: c.y, force: 2 }); }
            if (t < HOOK.done) return;
            c.a = b.a; w.roll = w.z = 0; this.settle(c); this.emit("righted", null, { x: c.x, y: c.y });
            // In a pile-up it does the next one as well, if the crane can reach it from here.
            const more = this.wrecks.find(o => o.wreck.rest > 1 && Math.hypot(o.x - q.car.x, o.y - q.car.y) < 15 && this.bent(o) && !this.rescues.some(r => r !== q && r.at === o));
            if (more) Object.assign(q, { at: more, t: 1, from: null, put: false }); else this.depart(q);
        }
    });
    /** For drawing: half a car's height, and how far its middle comes up when it is rolled. */
    NR.carMiddle = c => body(c).b;
    NR.carRise = (c, r) => { const B = body(c); return B.a * Math.abs(Math.sin(r)) + B.b * Math.abs(Math.cos(r)) - B.b; };
});

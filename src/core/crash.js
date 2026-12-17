/**
 * Crashes. A car that is hit hard enough leaves its rails and becomes a loose
 * body: it is shoved, spun, and from a hard enough knock rolled over. Then its
 * hazard lights and alarm go. If nobody is hurt and it is still more or less in
 * its lane, it drives on after a while. If not, help comes: see emergency.js.
 * Adds its methods to CitySim.
 *
 * Only when `sim.real` is set, which the live city does. Lessons and exams keep
 * the simple bumps that the shipped brains were trained and marked with.
 *
 * A loose car has `wreck`: { w: spin, roll, rv: roll rate, z: how far off the
 * ground, vz, rest, held: the crane has it, harm: the hardest blow so far, luck: how
 * easily it rolls over, bad:
 * a serious crash } and, after one of those, `alarm`, seconds of it left.
 *
 * The player's own taxi only leaves its wheels in a very fast crash (`wreck.own`).
 * It always rolls on until it stands on them again, and nobody needs to come.
 */
NR.define(function (NR) {
    const G = NR.CITY, PI = Math.PI, GRAV = 9.8, KNOCK = 1.6, SHAKEN = 6, GIVE_UP = 260, WILD = 11.8, OWN = 15, SCRAPE = 4.2, OVER = 2.7;
    /** By car type: mass in tonnes, half its height and half its width. The last is a taxi. */
    const BODY = [{ m: 1.9, b: 0.72, a: 0.95 }, { m: 2.5, b: 0.88, a: 1.03 }, { m: 9, b: 1.65, a: 1.23 }, { m: 1.5, b: 0.64, a: 0.95 }];
    const body = c => BODY[c.driver ? 3 : c.type || 0], towards0 = (v, d) => Math.abs(v) < d ? 0 : v - Math.sign(v) * d;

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
            if (o.crew || o.siren || o.wreck && (o.wreck.held || this.handled(o)) || c.wreck && (c.wreck.held || this.handled(c))) return false;
            const free = o.wreck || o.driver, v = o.vf || 0, ox = free ? o.vx : Math.cos(o.a) * v, oy = free ? o.vy : Math.sin(o.a) * v;
            const A = body(c), B = body(o), p = this.touching(c, o), rx = p.x - c.x, ry = p.y - c.y, qx = p.x - o.x, qy = p.y - o.y, wc = c.wreck ? c.wreck.w : c.whirl || 0, wo = o.wreck ? o.wreck.w : o.whirl || 0;
            const ux = c.vx - wc * ry - ox + wo * qy, uy = c.vy + wc * rx - oy - wo * qx, vn = ux * h.nx + uy * h.ny;
            if (!o.wreck && vn < KNOCK) return false;
            if (!o.wreck && !(this.player && o === this.player.car)) this.loosen(o, parked);
            const share = B.m / (A.m + B.m); c.x -= h.nx * h.depth * share; c.y -= h.ny * h.depth * share; o.x += h.nx * h.depth * (1 - share); o.y += h.ny * h.depth * (1 - share);
            if (vn <= 0) return true;
            const Ia = A.m * (c.length ** 2 + c.width ** 2) / 12, Ib = B.m * (o.length ** 2 + o.width ** 2) / 12, hit = (nx, ny, u, e) => { const ka = rx * ny - ry * nx, kb = qx * ny - qy * nx; return (1 + e) * u / (1 / A.m + 1 / B.m + ka * ka / Ia + kb * kb / Ib); };
            const j = hit(h.nx, h.ny, vn, 0.08), tx = -h.ny, ty = h.nx, f = NR.clamp(hit(tx, ty, ux * tx + uy * ty, 0), -0.35 * j, 0.35 * j), jx = h.nx * j + tx * f, jy = h.ny * j + ty * f;
            this.shove(c, -jx / A.m, -jy / A.m, -(rx * jy - ry * jx) / Ia); this.shove(o, jx / B.m, jy / B.m, (qx * jy - qy * jx) / Ib);
            if (o.wreck && j > 2) { o.wreck.age = 0; o.wreck.judged = false; }
            return true;
        },
        /** Change how a car moves: by (x, y) metres a second, and w radians a second. A sideways blow may roll it. */
        shove(c, x, y, w) {
            c.vx += x; c.vy += y;
            const blow = Math.hypot(x, y);
            if (!c.wreck && this.real && this.player && c === this.player.car && blow > OWN) this.overturn(c, blow, w);
            if (!c.wreck) { c.whirl = NR.clamp((c.whirl || 0) + w * 0.8, -5, 5); return; }
            const q = c.wreck, cs = Math.cos(c.a), sn = Math.sin(c.a), side = y * cs - x * sn, along = Math.abs(x * cs + y * sn), B = body(c);
            q.w = NR.clamp(q.w + w, -9, 9); q.rest = 0; q.harm = Math.max(q.harm, blow);
            if (q.harm > NR.SERIOUS) { c.alarm = 16; q.bad = true; }   // a small bump sets nothing off
            // Tyres grip the road while the body is thrown sideways, so it trips over its own wheels.
            // It takes a hard one, and some luck decides: most crashes end on four wheels.
            const hard = Math.abs(side) * q.luck;
            if (hard > 7) { q.rv = NR.clamp(q.rv + Math.sign(side) * (hard - 5.5) * 0.5 * Math.sqrt(0.72 / B.b), -9, 9); q.vz = Math.min(4, hard * 0.16); }
            if (blow > WILD) this.launch(c, blow, hard > 2 ? Math.sign(side) : q.w < 0 ? -1 : 1);
        },
        /** From a blow like this no car stays on its wheels, wherever it was hit: it takes off and tumbles on the way it was going. */
        launch(c, blow, dir) { const q = c.wreck, f = Math.min(12, blow - WILD); q.rv = dir * NR.clamp(Math.max(Math.abs(q.rv), 5.5 + f * 0.45), 0, 11) * Math.sqrt(0.72 / body(c).b); q.vz = Math.max(q.vz, (2.4 + f * 0.25) * Math.min(1, 2 / body(c).m)); q.rest = 0; },
        /** The player's taxi is off its wheels for a few seconds. */
        overturn(c, blow, w) { if (this.walker) return; this.loosen(c); Object.assign(c.wreck, { own: true, judged: true, bad: true, harm: blow, w: NR.clamp(w, -4, 4) }); this.launch(c, blow, w < 0 ? -1 : 1); c.wreck.rv *= 0.7; this.emit("flip", c.driver, { x: c.x, y: c.y }); },
        /** Straight into something that does not give way. */
        smash(d, h) { if (this.real && d === this.player && !d.car.wreck && h.force > 20 && !/car|parked|lamp/.test(h.kind)) this.overturn(d.car, h.force * 0.8, (this.rand() - 0.5) * 6); },
        /** Takes a car off its rails, or a parked one out of its place. */
        loosen(c, parked) {
            if (!c.driver) { const v = c.vf || 0; c.vx = Math.cos(c.a) * v; c.vy = Math.sin(c.a) * v; }
            if (parked) { c.home = { x: c.x, y: c.y, a: c.a }; c.px = c.x; c.py = c.y; c.pa = c.a; this.city.unpark(c); this.loose.push(c); this.list(); }
            Object.assign(c, { whirl: 0, ease: null, aside: 0, alarm: 0, calm: true, giving: false, rank: 0, wreck: { w: 0, roll: 0, rv: 0, z: 0, vz: 0, proll: 0, pz: 0, rest: 0, age: 0, held: false, tries: 0, harm: 0, luck: 0.8 + this.rand() * 0.4, bad: false, judged: false, who: null, taken: false, fire: false, burnt: false, burn: 0, heat: 0, char: 0 } });
            this.wrecks.push(c); this.emit("wreck", c.driver || null, { x: c.x, y: c.y, car: c });
        },

        // ── A loose car ───────────────────────────────────────────────────────
        stepWreck(c) {
            const q = c.wreck, B = body(c), dt = NR.DT, g = this.grip;
            c.px = c.x; c.py = c.y; c.pa = c.a; q.proll = q.roll; q.pz = q.z; q.age += dt; if (c.alarm > 0) c.alarm -= dt;
            if (q.held) return;
            this.stepBurn(c);
            // ── Rolling ── a box falling from edge to edge, losing some of its swing each time it lands.
            if (q.z > 0 || q.vz > 0) { q.vz -= GRAV * dt; q.z = Math.max(0, q.z + q.vz * dt); if (!q.z) q.vz = 0; }
            const was = NR.wrapAngle(q.roll * 4) / 4;              // from the nearest flat side
            if (q.rv || Math.abs(was) > 1e-3) {
                const s = Math.sin(q.roll), k = Math.cos(q.roll), slope = B.a * k * Math.sign(s) - B.b * s * Math.sign(k);
                if (!q.z) { q.rv -= GRAV * slope / ((B.a ** 2 + B.b ** 2) * 1.33) * dt; q.rv *= 1 - 0.5 * dt; }
                q.roll += q.rv * dt;
                const now = NR.wrapAngle(q.roll * 4) / 4;
                if (!q.z && was * now < 0 && Math.abs(now) < 0.4) { if (Math.abs(q.rv) > 2) this.emit("thud", null, { x: c.x, y: c.y, force: Math.abs(q.rv) * 1.6 }); q.rv *= 0.68; if (q.own && Math.round(q.roll / (PI / 2)) % 4) q.rv = Math.sign(q.rv) * Math.max(OVER, Math.abs(q.rv)); }
                if (!q.z && Math.abs(now) < 0.06 && Math.abs(q.rv) < 0.4) { q.roll -= now; q.rv = 0; }
            }
            // ── Sliding ── tyres hold the road, a roof only scrapes along it.
            if (!q.bad && Math.abs(q.roll) > 1.2) { q.bad = true; c.alarm = 16; }
            const turn = Math.round(q.roll / (PI / 2)), upright = !(turn % 4) && Math.abs(q.rv) < 0.5, cs = Math.cos(c.a), sn = Math.sin(c.a);
            let vf = c.vx * cs + c.vy * sn, vl = c.vy * cs - c.vx * sn; const speed = Math.hypot(vf, vl);
            if (!q.z) {
                if (upright) { vf = towards0(vf, 7 * g * dt); vl = towards0(vl, 8.8 * g * dt); } else if (speed > 0) { const k = Math.max(0, 1 - SCRAPE * g * dt / speed); vf *= k; vl *= k; }
                q.w = towards0(q.w, (upright ? 5.5 : 3) * g * dt) * (1 - 0.35 * dt);
            }
            c.vx = vf * cs - vl * sn; c.vy = vf * sn + vl * cs; c.vf = vf; c.vl = vl; c.a = NR.wrapAngle(c.a + q.w * dt); c.x += c.vx * dt; c.y += c.vy * dt;
            if (speed > 0.1 || q.rest < 0.5) { const h = this.collide(c); if (h && h.force > 3 && h.kind !== "car" && h.kind !== "parked") { q.w *= 0.6; this.emit("thud", null, { x: c.x, y: c.y, force: h.force }); } }
            if (Math.hypot(c.vx, c.vy) < 0.3 && Math.abs(q.w) < 0.1 && !q.rv && !q.z) { c.vx = c.vy = c.vf = q.w = 0; q.rest += dt; } else q.rest = 0;
            if (q.own) { if (q.rest > 1.2 || q.age > 15) { q.roll = q.z = 0; this.settle(c); } return; }
            if (q.rest > SHAKEN && q.judged && !this.needy(c) && this.putBack(c)) return;
            if (q.rest < 1 || (this.tick + (c.id || 0)) % 30) return;
            if (!q.judged) this.judge(c);
            if (!this.needy(c)) { if (q.rest > SHAKEN) this.settle(c); }
            else if (this.help && (q.age > GIVE_UP || q.tries > 3 && !q.who && !q.fire) && (!this.fleet || this.unseen(c) || q.age > 900)) this.tidy(c);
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
            // A parked car that was only pushed a little stays where it is, as long as it is not standing in the lane.
            const { lane, s } = this.city.locate(c.x, c.y, c.a), p = c.home || lane.at(s), turn = Math.abs(NR.wrapAngle(c.a - p.a)), off = Math.hypot(c.x - p.x, c.y - p.y);
            return c.home ? turn > 0.7 || off > 5 || off > 0.5 && lane.project(c.x, c.y).dist < 2.2 : turn > 1.1 || off > 3.2;
        },
        /** Only shunted, and still on its wheels: its driver, or its owner, sorts that out without help. */
        mild(c) {
            const w = c.wreck; if (w.harm >= NR.SERIOUS || Math.round(w.roll / (PI / 2)) % 4) return false;
            const at = this.city.locate(c.x, c.y, c.a), p = c.home || at.lane.at(at.s); return Math.hypot(c.x - p.x, c.y - p.y) < (c.home ? 9 : 5);
        },
        /** A parked car that was pushed into the road is driven back to its place. True while that goes on. */
        putBack(c) {
            const h = c.home, d = h ? Math.hypot(h.x - c.x, h.y - c.y) : 0, turn = h ? NR.wrapAngle(h.a - c.a) : 0; if (!h || !this.bent(c) && !c.wreck.back || d < 0.04 && Math.abs(turn) < 0.02) return false;
            c.wreck.back = true; if (!this.berth(c).free) return true;
            const m = Math.min(1, 1.3 * NR.DT / Math.max(d, Math.abs(turn) * 1.5, 1e-3)); c.x += (h.x - c.x) * m; c.y += (h.y - c.y) * m; c.a += turn * m; return true;
        },
        /** Back to normal: traffic eases into its lane and drives on, a taxi remembers its job, a parked car stays parked. */
        settle(c) {
            const i = this.wrecks.indexOf(c), taken = c.wreck.taken; if (i >= 0) this.wrecks.splice(i, 1);
            Object.assign(c, { wreck: null, alarm: 0, calm: false, whirl: 0, wait: 0, vf: 0 });
            if (c.home) { this.city.repark(c); c.home = null; c.vx = c.vy = undefined; this.loose.splice(this.loose.indexOf(c), 1); this.list(); return; }
            const { lane, s } = this.city.locate(c.x, c.y, c.a);
            if (c.driver) {
                const d = c.driver; Object.assign(c, { vx: 0, vy: 0, steer: 0, yaw: 0 }); Object.assign(d, { route: new NR.Route([lane], s), lane, offset: 0, stuck: 0, jam: 0, off: 0 });
                if (taken && d.job && d.job.state !== "pickup") { d.job = null; d.hold = 0; this.riders = this.riders.filter(r => r.d !== d); }   // its passenger is in hospital
                if (d.job) d.go(d.job.at.lane, d.job.at.s); else if (d.roam) this.wander(d, true);
            } else {
                const p = lane.at(s); c.route = new NR.Route([lane], s); this.extend(c); c.vx = c.vy = undefined; c.stun = 0.6; c.ease = { x: c.x - p.x, y: c.y - p.y, a: NR.wrapAngle(c.a - p.a) };
            }
        },
        /** No help can get here: the car is simply put right, out of sight if it can be. */
        tidy(c) {
            const w = c.wreck; if (w.who) this.takeAway(w.who); if (w.burnt || w.fire) return this.renew(c);
            const p = this.player && this.player.car; c.wreck.roll = c.wreck.z = 0;
            if (!c.driver && !c.home && this.spawn(c, p)) { this.wrecks.splice(this.wrecks.indexOf(c), 1); Object.assign(c, { wreck: null, alarm: 0, calm: false, vf: 5, vx: undefined, vy: undefined }); return; }
            const b = this.berth(c); Object.assign(c, { x: b.x, y: b.y, a: b.a, px: b.x, py: b.y, pa: b.a }); this.settle(c);
        },
        /** Traffic is not always exactly on its rails: it eases back after a bump, and pulls over for a siren. */
        offRail(c) {
            const e = c.ease; let want = 0;
            if (e) { const k = Math.exp(-Math.abs(c.vf) * NR.DT / 4.5); e.x *= k; e.y *= k; e.a *= k; c.x += e.x; c.y += e.y; c.a += e.a; if (Math.abs(e.x) + Math.abs(e.y) + Math.abs(e.a) < 0.02) c.ease = null; }
            for (const { car: o } of this.rescues) if (o.siren && Math.abs(o.x - c.x) < 36 && Math.abs(o.y - c.y) < 36 && Math.abs(Math.sin(o.a - c.a)) < 0.5) want = 0.95;
            c.aside = (c.aside || 0) + NR.clamp(want - (c.aside || 0), -0.9 * NR.DT, 0.9 * NR.DT);
            if (c.aside) { c.x -= Math.sin(c.a) * c.aside; c.y += Math.cos(c.a) * c.aside; }
        }
    });
    /** A blow that changes a car's speed by this many metres a second is a serious crash. */
    NR.SERIOUS = 8.5;
    /** For drawing: half a car's height, and how far its middle comes up when it is rolled. */
    NR.carMiddle = c => body(c).b;
    NR.carRise = (c, r) => { const B = body(c); return B.a * Math.abs(Math.sin(r)) + B.b * Math.abs(Math.cos(r)) - B.b; };
});

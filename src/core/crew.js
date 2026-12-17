/**
 * Trees and street lamps as things to hit. A tree stops a car. A lamp stops a
 * slow one and breaks under a fast one, and then a crew comes from the city's
 * maintenance yard (depot.js): their crane
 * truck drives up through the traffic, the road closes around it for about
 * twenty seconds, the lamp goes back up, and they leave. Adds its methods to
 * CitySim. The page says where trees and lamps stand (`setPosts`); without
 * that, as in the driving school, there are none.
 */
NR.define(function (NR) {
    const G = NR.CITY, CELL = 8, BREAK = 2.6, WAIT = 2.5, WORK = 20, HALF = 10, AWAY = 105, CREWS = 2, LAMP = 0.3;
    const key = (i, j) => i * 4096 + j;

    Object.assign(NR.CitySim.prototype, {
        /** trees: [x, y, size], lamps: [x, y, angle of the road], signs: [x, y]. A broken lamp has `down`, the time it fell, and `fall`, which way. */
        setPosts(trees, lamps, signs = []) {
            this.posts = new Map(); this.lamps = lamps.map((q, i) => ({ i, x: q[0], y: q[1], a: q[2], size: LAMP, lamp: true, down: 0, fall: 0 }));
            // Trees on the hill above the tunnel stand over the road, not on it.
            const under = this.city.inTunnel || (() => false);
            for (const p of trees.filter(q => !under(q[0], q[1])).map(q => ({ x: q[0], y: q[1], size: 0.4 * q[2] })).concat(this.lamps, signs.map(q => ({ x: q[0], y: q[1], size: 0.2, sign: true })))) { const k = key(Math.floor(p.x / CELL), Math.floor(p.y / CELL)); if (!this.posts.has(k)) this.posts.set(k, []); this.posts.get(k).push(p); }
        },
        /** Everything still standing within a few metres. */
        postsNear(x, y) {
            const out = [], i = Math.floor(x / CELL), j = Math.floor(y / CELL); if (!this.posts) return out;
            for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) for (const p of this.posts.get(key(u, v)) || []) if (!p.down) out.push(p);
            return out;
        },
        /** Trees and lamps in the way of a car with real physics. `hit` is collide()'s. */
        hitPosts(c, hit, push) {
            for (const p of this.postsNear(c.x, c.y)) {
                const o = { x: p.x, y: p.y, a: 0 }, h = NR.boxHit(c, o, c.length, c.width, p.size, p.size); if (!h) continue;
                const into = c.vx * h.nx + c.vy * h.ny;
                if (!p.lamp || into < BREAK || !push) { hit(o, p.size, p.size, p.lamp ? "lamp" : p.sign ? "sign" : "tree", h); continue; }
                hit(o, p.size, p.size, "lamp", h, true);
                c.vx *= 0.68; c.vy *= 0.68;
                // It falls along the pavement the way the car was going, leaning away from the road, so that it never lies across it.
                const on = Math.cos(Math.atan2(c.vy, c.vx) - p.a) >= 0; p.fall = on ? p.a + 0.35 : p.a + Math.PI - 0.35; p.down = this.time;
                this.emit("lamp", c.driver, { x: p.x, y: p.y, force: into, lamp: p });
            }
        },

        // ── The crew ──────────────────────────────────────────────────────────
        stepCrews() {
            if (!this.help && this.lamps && this.tick % 30 === 0) { const eyes = [this.player && this.player.car, this.walker, this.watched].filter(Boolean); for (const p of this.lamps) if (p.down && !this.crews.some(q => q.lamp === p) && eyes.every(e => Math.hypot(e.x - p.x, e.y - p.y) > 95)) p.down = 0; }
            if (this.help && this.lamps && this.tick % 30 === 0 && this.crews.filter(q => q.phase !== "leave").length < CREWS) for (const p of this.lamps) if (p.down && this.time - p.down > WAIT && this.sendCrew(p)) break;
            for (const q of this.crews.slice()) this.stepCrew(q);
        },
        /** Is anybody mending this street, or about to, or is there an accident in it? */
        mending(lane) { return this.crews.some(q => q.phase !== "leave" && (q.lane === lane || q.back === lane)) || [...this.wrecks, ...this.fallen].some(o => { const at = lane.project(o.x, o.y); return at.dist < 9; }); },
        sendCrew(p) {
            if (this.crews.some(q => q.lamp === p && q.phase !== "leave") || this.fleet && !this.pick("lamp", p)) return false;
            const at = this.city.locate(p.x, p.y, p.a), lane = at.lane, back = lane.twin || lane;
            if (this.mending(lane) || this.mending(back) || this.shut.has(lane.id) || this.shut.has(back.id) || lane.gate && this.bridgeShut()) return false;
            if (this.drivers.some(d => Math.hypot(d.car.x - p.x, d.car.y - p.y) < 3)) {      // somebody is standing on the spot
                if (this.player && Math.hypot(this.player.car.x - p.x, this.player.car.y - p.y) < 3 && this.time - (p.told || p.down) > 8) { p.told = this.time; this.emit("makeway", this.player); }
                return false;
            }
            // The truck comes up the other side of the street, as traffic would, and stops across from the lamp.
            const mid = back.len / 2, s = NR.clamp(back.project(p.x, p.y).s - 2, Math.min(24, mid), Math.max(back.len - 24, mid)), u = this.fleet && this.pick("lamp", p), way = u ? this.wayFor(u, back, s) : this.approach(back, s); if (!way) return false;
            if (u) {
                const old = u.q; if (old) this.crews.splice(this.crews.indexOf(old), 1); Object.assign(u.car, { siren: false, crew: true, calm: true });
                const q = u.q = { kind: "lamp", unit: u, car: u.car, truck: u.car, lamp: p, lane, back, phase: "coming", t: 0, stuck: 0, walls: [], staff: [], inside: null, ahead: false, behind: false, route: way.route, lat: old ? old.lat : 0, want: 0, side: 0, limit: 90 + way.metres / 5 };
                this.zone(q, back.at(s)); this.crews.push(q); this.list(); return true;
            }
            const a = way.at, truck = { ...a, px: a.x, py: a.y, pa: a.a, vf: 9, length: 8.4, width: 2.5, type: 2, rank: 0, calm: true, crew: true, see: { gap: 40, gapV: 0, who: null, stop: 40, why: "" } };
            const q = { lamp: p, lane, back, truck, phase: "coming", t: 0, stuck: 0, walls: [], inside: null, ahead: false, behind: false, route: way.route };
            this.zone(q, back.at(s)); this.crews.push(q); this.list();
            return true;
        },
        turnTo(from, to) { return from.next.find(t => t.lane === to).turn ? 1 : 0; },
        /** The stretch of road to close, around where the truck stands. */
        zone(q, at) { q.mid = q.back.project(at.x, at.y).s; q.from = { lane: Math.max(1, q.lane.project(at.x, at.y).s - HALF), back: Math.max(1, q.mid - HALF) }; },
        inZone(q, o, more = 0) { const p = q.back.at(q.mid), dx = o.x - p.x, dy = o.y - p.y; return Math.abs(dx * Math.cos(p.a) + dy * Math.sin(p.a)) < HALF + more && Math.abs(dy * Math.cos(p.a) - dx * Math.sin(p.a) + G.lane) < G.half + 1.5; },
        driveCrew(q) {
            if (q.unit) return this.cruise(q, q.phase === "leave" && q.stuck < 20);
            const c = q.truck, r = q.route, left = r.left(), e = c.see;
            c.px = c.x; c.py = c.y; c.pa = c.a;
            if (this.tick % 5 === 0) this.look(c, r, e);           // it watches for traffic and people, and everyone else makes way for its lights
            const v = Math.min(r.piece.turn ? 5.5 : 12, r.piece.pace(r.s), Math.sqrt(Math.max(0, left) * 4), e.gap < 38 ? Math.sqrt(Math.max(0, e.gap - 3) * 5) + e.gapV * 0.6 : 99);
            c.vf += NR.clamp(v - c.vf, -7 * NR.DT, 3 * NR.DT); if (c.vf < 0.05) c.vf = 0;
            q.stuck = c.vf < 0.3 ? q.stuck + NR.DT : 0;
            r.move(c.vf * NR.DT); r.at(0, c);
            return left;
        },
        stepCrew(q) {
            q.t += NR.DT;
            const others = o => !o.crew && !o.driver && this.inZone(q, o, 1);
            if (q.phase === "coming") {
                const left = this.driveCrew(q);
                q.ahead = left < 34 && q.stuck < 4; q.behind = left < HALF;
                if (left < 0.5 || q.stuck > 5 && left < 13) { this.zone(q, q.truck); q.truck.vf = 0; q.truck.px = q.truck.x; q.truck.py = q.truck.y; q.ahead = q.behind = true; q.phase = "clear"; q.t = 0; }
                else if (q.t > (q.limit || 90)) { if (q.unit && this.sendHome(q)) { q.phase = "leave"; q.t = 0; } else this.endCrew(q); }   // boxed in somewhere: go home and try again
            } else if (q.phase === "clear") {
                if (this.tick % 6 === 0 && (q.t > 12 || !this.movers.some(others))) {
                    q.inside = new Set(this.drivers.map(d => d.car).filter(o => this.inZone(q, o, 4)));
                    q.walls = [-1, 1].flatMap(e => { const p = q.back.at(q.mid + e * (HALF - 1.2)), a = p.a; return [-2, -1, 0, 1, 2].map(i => { const o = -G.lane + i * 2.8; return { x: p.x - Math.sin(a) * o, y: p.y + Math.cos(a) * o, a, w: 0.6, h: 2.8 }; }); });
                    q.phase = "work"; q.t = 0; this.emit("works", null, { x: q.lamp.x, y: q.lamp.y, crew: q });
                }
            } else if (q.phase === "work") {
                for (const c of q.inside) if (!this.inZone(q, c, 4)) q.inside.delete(c);
                if (q.t < WORK) return;
                q.lamp.down = 0; q.walls = []; q.ahead = q.behind = false; q.phase = "leave"; q.t = 0; this.emit("fixed", null, { x: q.lamp.x, y: q.lamp.y });
                if (q.unit && this.sendHome(q)) return;
                const pieces = [q.back]; let room = q.back.len - q.mid;
                while (room < AWAY) { const l = pieces[pieces.length - 1], open = l.next.filter(t => !this.shut.has(t.lane.id)), t = open.find(n => !n.turn) || open[0]; if (!t) break; pieces.push(t, t.lane); room += t.len + t.lane.len; }
                q.route = new NR.Route(pieces, q.mid);
            } else if (q.unit) { if (q.stuck > 25) q.ghost = true; if (this.driveCrew(q) < 0.5) this.endCrew(q); }
            else if (this.driveCrew(q) < 6 || q.t > 45 || this.player && q.t > 4 && Math.hypot(q.truck.x - this.player.car.x, q.truck.y - this.player.car.y) > 120) this.endCrew(q);
        },
        endCrew(q) { this.crews.splice(this.crews.indexOf(q), 1); if (q.unit) this.parkUnit(q.unit); this.list(); },
        /** Metres from a car's nose to a street closed by a crew, or Infinity. `half` is half the car's length. */
        worksAhead(route, half, within) {
            if (!this.crews.length) return Infinity;
            let d = -route.s;
            for (let i = route.i; i < route.pieces.length && d < within; i++) {
                const p = route.pieces[i];
                for (const q of this.crews) if (q.ahead && q.lane === p || q.behind && q.back === p) { const m = d + (q.lane === p && q.ahead ? q.from.lane : q.from.back) - half; if (m > -1.5) return m; }
                d += p.len;
            }
            return Infinity;
        }
    });
    NR.CREW_WORK = WORK;
});

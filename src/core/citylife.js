/**
 * What keeps the city changing: who goes first at a junction without lights,
 * streets that close for a while, and the passengers: their rides, and the walk
 * from the kerb to the car and back. Adds its methods to CitySim.
 */
NR.define(function (NR) {
    const G = NR.CITY, RIDES = 3, MAX_CLOSED = 2, STROLL = 2.1;   // metres a second on foot
    const NAMES = ["Maya", "Leo", "Priya", "Omar", "Ines", "Kenji", "Zoe", "Arjun", "Lena", "Mateo", "Aisha", "Noah", "Yuki", "Tara", "Sami", "Elif", "Ravi", "Nora", "Hugo", "Meera", "Ivan", "Chloe", "Dev", "Amara"];
    const CLOSED = NR.CLOSURES = { police: "Police roadblock", works: "Roadworks", burst: "Burst water pipe" };

    /** Kinds of ride. odds: how often; min, max: metres by road; rush: share of the usual time; pay: times the usual fare. */
    const KINDS = NR.RIDE_KINDS = {
        plain: { odds: 34, min: 220, max: 620, why: ["Heading home", "Off to dinner", "Going to band practice", "Meeting a friend", "Has a class to catch", "Picking up a cake", "Going to the dentist", "Visiting family"] },
        hop: { odds: 14, min: 120, max: 260, why: ["Too tired to walk", "Carrying a heavy box", "New shoes, sore feet"] },
        far: { odds: 14, min: 700, max: 1500, why: ["Crossing the whole town", "Moving to a new flat", "Seeing a show on the far side"] },
        hurry: { odds: 14, min: 260, max: 800, rush: 0.78, pay: 1.6, why: ["Late for an interview", "About to miss a train", "The film starts any minute"] },
        stop: { odds: 12, min: 200, max: 520, pay: 1.1, why: ["Has a parcel to drop off first", "Picking up flowers on the way", "Needs one quick stop"] },
        sight: { odds: 12, min: 120, max: 1500, why: ["Wants to see it up close", "Has heard a lot about it", "Taking photos there"] },
        hill: { odds: 12, min: 0, max: 9999, why: ["Staying at the hill station", "Wants to eat above the clouds", "Going up for the sunset", "Heard you can see every street from up there"] },
        down: { odds: 0, min: 0, max: 9999, why: ["Going back down to the city", "Has a train to catch in town", "Holiday is over"] }   // only asked for on the mountain
    };

    const ODDS = Object.values(KINDS).reduce((a, k) => a + k.odds, 0);

    /** Seconds allowed for a full tip: driving time for this distance, plus the turns and the traffic lights on the way. */
    NR.rideTime = function (pieces, metres) {
        let t = 10 + metres / 8.5;
        for (const p of pieces) t += p.from ? 0 : (p.rank ? 2 : 0) + (p.src.to.signal ? 6 : 1.5);
        return t;
    };
    NR.fare = (metres, kind = "plain") => (8 + metres * 0.05) * (KINDS[kind].pay || 1);

    Object.assign(NR.CitySim.prototype, {
        // ── Junctions without lights ──────────────────────────────────────────
        claim(node, c) { const list = this.claims.get(node.id); return list && list.find(e => e.c === c); },
        /**
         * Cars ask for a junction as they come up to it. Anyone whose path
         * crosses one already promised waits at the line, and those who have
         * waited longest go first. A person at the wheel always gets a yes,
         * because the others cannot know what they will do.
         */
        mayEnter(c, node, turn, d, seen) {
            let list = this.claims.get(node.id);
            if (!list) this.claims.set(node.id, list = []);
            for (let i = list.length - 1; i >= 0; i--) {           // forget cars that have left, gone another way, crashed or been replaced
                const e = list[i], inside = e.ok && !e.c.wreck && this.movers.includes(e.c) && Math.hypot(e.c.x - node.x, e.c.y - node.y) < 10 + e.c.length / 2;
                if (!inside && this.time - e.seen > 0.5) list.splice(i, 1);
            }
            let e = list.find(q => q.c === c);
            if (!e) list.push(e = { c, ok: false, still: 0 });
            if (e.turn !== turn) { e.turn = turn; e.ok = false; }
            e.still = d < 6 && Math.abs(c.vf) < 1 ? e.still || this.time : 0; e.seen = this.time;
            if (c.driver && !c.driver.auto) return e.ok = true;
            if (e.ok) return true;
            const lead = seen.who && seen.gap < d && this.claim(node, seen.who);
            if (seen.gap < d && !(lead && lead.ok)) return false;  // still queueing behind someone who is waiting
            return e.ok = !list.some(q => q !== e && this.city.clash(turn, q.turn) && (q.ok || q.still && this.time - q.still > 1 && (!e.still || q.still < e.still)));
        },

        /** The next traffic light on a driver's route, or null: metres to its stop line, colour, and seconds until green. */
        nextLight(d, within = 110) {
            const r = d.route, half = d.car.length / 2;
            let m = -r.s - half;
            for (let i = r.i; i < r.pieces.length - 1 && m < within; i++) {
                const l = r.pieces[i];
                if (l.from && l.to.signal) {
                    const left = m + l.stopS;
                    if (left > within) return null;
                    if (left > -1) { const state = this.city.light(l.to, l.axis, this.time); return { metres: Math.max(0, left), state, wait: state === 2 ? this.city.redLeft(l.to, l.axis, this.time) : 0 }; }
                }
                m += l.len;
            }
            return null;
        },

        // ── Closed streets ────────────────────────────────────────────────────
        /** Could every open lane still reach every other one with these lanes shut? */
        joined(shut) {
            const open = this.city.lanes.filter(l => !shut.has(l.id)), back = new Map(open.map(l => [l, []]));
            for (const l of open) for (const t of l.next) if (back.has(t.lane)) back.get(t.lane).push(l);
            const reach = step => { const seen = new Set([open[0]]), todo = [open[0]]; while (todo.length) for (const n of step(todo.pop())) if (!seen.has(n)) { seen.add(n); todo.push(n); } return seen.size === open.length; };
            return reach(l => l.next.map(t => t.lane).filter(n => back.has(n))) && reach(l => back.get(l));
        },
        /** Lanes somebody needs: where a taxi is, is about to be, or has to stop. */
        needed() {
            const out = new Set(), add = at => { if (at) out.add(at.lane.id); };
            for (const d of this.drivers) {
                for (const p of d.route.pieces.slice(Math.max(0, d.route.i - 1), d.route.i + 3)) out.add((p.from ? p : p.lane).id);
                const j = d.job, jobs = (d.board || []).concat(j || []);
                for (const q of jobs) { add(q.at); (q.legs || []).forEach(add); if (q.tour) for (const s of q.tour.stops) { add(s.at); add(s.alt); } }
            }
            return out;
        },
        /** Close a street, or any suitable one, preferably one the player is about to use. Returns the closure, or null if none can be spared. */
        close(kind = this.rand.pick(Object.keys(CLOSED)), lane = null) {
            const keep = this.needed(), fits = l => l && !l.wild && !l.gate && !l.depot && !(l.twin && l.twin.depot) && l.len > 60 && !this.shut.has(l.id) && !keep.has(l.id) && !keep.has(l.twin.id) && !this.mending(l) && this.joined(new Set([...this.shut, l.id, l.twin.id]));
            if (!lane && this.player && this.rand() < 0.8) lane = this.player.route.pieces.slice(this.player.route.i).find(p => p.from && fits(p));
            for (let k = 0; k < 20 && !lane; k++) { const l = this.rand.pick(this.city.lanes); if (fits(l)) lane = l; }
            if (!lane || !fits(lane)) return null;
            const q = { kind, name: CLOSED[kind], street: lane.name, lane, lanes: [lane, lane.twin], ready: false, since: this.time, until: this.time + this.rand.range(75, 140), x: (lane.from.x + lane.to.x) / 2, y: (lane.from.y + lane.to.y) / 2 };
            this.closures.push(q);
            for (const l of q.lanes) this.shut.add(l.id);
            for (const c of this.cars) this.divert(c);
            for (const d of this.drivers) {
                if (d.roam) { this.divert(d); continue; }
                if (!d.route.pieces.slice(d.route.i).some(p => q.lanes.includes(p)) || !d.job) continue;
                const was = d.route.left();
                d.go(d.job.at.lane, d.job.at.s);
                if (d.job.par) d.job.par += Math.max(0, d.route.left() - was) / 7.5;   // the detour is not the driver's fault
                if (d === this.player) q.detour = true;
            }
            this.emit("closing", null, { closure: q });
            return q;
        },
        /** Send a traffic car another way if its next turns lead into a closed street and it can still choose. */
        divert(c) {
            const r = c.route, v = c.car ? c.car.vf : c.vf, k = r.pieces.findIndex((p, i) => i > r.i && !p.from && this.shut.has(p.lane.id));
            if (k < 0 || (k === r.i + 1 && r.piece.len - r.s < 16 + v * v / 6)) return;
            r.pieces.length = k; this.extend(c);
        },
        open(q) {
            this.closures.splice(this.closures.indexOf(q), 1);
            for (const l of q.lanes) this.shut.delete(l.id);
            this.walls = this.closures.flatMap(o => o.walls || []);
            if (q.ready) this.emit("opened", null, { closure: q });
        },
        /** Twice a second: start, finish and end closures. The barriers only go up once the street is empty. */
        roadworks() {
            for (const q of this.closures.slice()) {
                if (this.time > q.until) { this.open(q); continue; }
                if (q.ready) continue;
                const l = q.lane, busy = this.movers.some(c => { const dx = c.x - l.x, dy = c.y - l.y, s = dx * l.ux + dy * l.uy; return s > -4 && s < l.len + 4 && Math.abs(dy * l.ux - dx * l.uy + G.lane) < G.half + 3; })
                    || this.cars.some(c => c.route.pieces.slice(c.route.i, c.route.i + 3).some(p => q.lanes.includes(p.from ? p : p.lane)));
                if (busy) { if (this.time - q.since > 40) this.open(q); continue; }
                q.ready = true;
                const wall = (s, thick, wide) => { const x = l.from.x + l.ux * (G.box + s), y = l.from.y + l.uy * (G.box + s); return { x, y, a: 0, w: l.axis ? wide : thick, h: l.axis ? thick : wide }; };
                q.walls = [wall(7, 1, G.half * 2), wall(l.len - 7, 1, G.half * 2), wall(l.len / 2, 7, 7)];
                this.walls = this.walls.concat(q.walls);
            }
            if (!this.hazards || this.time < this.hazardAt) return;
            // Wait a little for a moment when the player has a longer drive ahead, so that a closure matters.
            const r = this.player && this.player.route;
            if (r && r.pieces.length - r.i < 8 && this.time < this.hazardAt + 40) return;
            this.hazardAt = this.time + this.rand.range(30, 70);
            if (this.closures.length < MAX_CLOSED) this.close();
        },

        // ── Finding passengers ────────────────────────────────────────────────
        /**
         * A random kerbside place between min and max metres away by road. Stops
         * that look near but need a lap of the block are passed over, and so is
         * the far side of a street when the near side will do. `pool` is where
         * to look: by default this side of the mountain tunnel.
         */
        spot(from, s0, min, max, pool = this.city.kerbs.filter(l => !l.hill === !from.hill)) {
            const { city } = this, start = from.at(s0), climbs = !pool[0].hill !== !from.hill;
            let best = null;
            for (let k = 0; k < 50; k++) {
                const near = this.rand.pick(pool);
                if (this.shut.has(near.id)) continue;
                const s = this.rand.range(20, near.len - 24);
                let found = null;
                for (const [lane, at] of [[near, s], [near.twin, NR.clamp(near.len - s, 20, near.len - 24)]]) {
                    const way = city.plan(from, s0, lane, at, this.shut);
                    if (!way) continue;
                    const m = city.metres(way, s0, at);
                    if (!found || m < found.m) found = { m, lane, at, way };
                }
                if (!found) continue;
                const p = found.lane.at(found.at), direct = Math.abs(p.x - start.x) + Math.abs(p.y - start.y);
                // How far from the wanted distance, and how roundabout the drive is.
                const miss = Math.max(0, min - found.m, found.m - max) + (climbs ? 0 : Math.max(0, found.m - direct * 1.25 - 25) * 2) + (this.hemmed(found.lane, found.at) ? 30 : 0) + (found.lane.bent && Math.abs(found.lane.at(found.at - 14).a - found.lane.at(found.at + 8).a) > 0.05 ? 60 : 0);
                if (!best || miss < best.miss) best = { ...found, p, miss };
                if (!miss) break;
            }
            return { ...city.stopAt(best.lane, best.at), metres: best.m, way: best.way };
        },
        /** Is a parked car standing between this stop and the pavement? */
        hemmed(lane, s) { const p = this.city.stopAt(lane, s), x = (p.x + p.px) / 2, y = (p.y + p.py) / 2; return this.city.parkedNear(x, y, this.near).some(c => Math.hypot(c.x - x, c.y - y) < 4.2); },
        /** The side of the street a sight is quicker to reach from. */
        sightStop(q, from, s0) {
            const go = at => { const way = this.city.plan(from, s0, at.lane, at.s, this.shut); return way && !this.shut.has(at.lane.id) ? { ...at, way, metres: this.city.metres(way, s0, at.s) } : null; };
            const a = go(q.at), b = go(q.alt);
            return a && b ? (b.metres < a.metres - 90 ? b : a) : a || b || { ...q.at, way: [], metres: 0 };
        },
        /** Where a driver is or will be when this ride starts. */
        whereIs(d) { const r = d.route, p = r.piece; return p.from ? [p, r.s] : [p.lane, 0]; },

        /** Think up a passenger: where they are, where they want to go, and what is special about it. */
        newRide(d) {
            const r = this.rand, [lane, s] = this.whereIs(d), at = this.spot(lane, s, 45, 260);
            let roll = r() * ODDS, kind = "plain";
            for (const [k, v] of Object.entries(KINDS)) { if (roll < v.odds) { kind = k; break; } roll -= v.odds; }
            if (at.lane.hill) kind = r() < 0.75 ? "down" : "hop"; else if (kind === "hill" && !this.city.summit) kind = "plain";
            const K = KINDS[kind], legs = [];
            if (kind === "stop") legs.push(this.spot(at.lane, at.s, 130, 400));
            const last = legs[0] || at;
            if (kind === "sight") { const q = r.pick(this.city.sights); legs.push(this.sightStop(q, last.lane, last.s)); }
            else legs.push(this.spot(last.lane, last.s, K.min, K.max, /hill|down/.test(kind) ? this.city.kerbs.filter(l => !l.hill === (kind === "down")) : undefined));
            const metres = legs.reduce((m, l) => m + l.metres, 0);
            let used; const taken = (d.board || []).map(b => b.who).concat(d.job ? d.job.who : []);
            do used = r.pick(NAMES); while (taken.includes(used));
            return {
                state: "pickup", at, legs, leg: 0, kind, why: r.pick(K.why), who: used, look: r.int(1e6), stars: 5, notes: [], time: 0, metres, fare: NR.fare(metres, kind),
                par: legs.reduce((t, l) => t + NR.rideTime(l.way, l.metres), 0) * (K.rush || 1) + (legs.length - 1) * 6,
                twist: kind === "plain" && r() < 0.15, until: this.time + r.range(35, 80)
            };
        },
        /** The player's taxi sees a few requests at a time. They come and go. */
        refreshBoard(d) {
            if (!d.board) d.board = [];
            const open = b => this.time < b.until && !this.shut.has(b.at.lane.id) && !b.legs.some(l => this.shut.has(l.lane.id));
            if (d.roam || d.job && d.job.state !== "pickup") { d.board.length = 0; return; }   // busy
            for (let i = d.board.length - 1; i >= 0; i--) if (!open(d.board[i])) d.board.splice(i, 1);
            while (d.board.length < RIDES) d.board.push(this.newRide(d));
        },
        /** Start on a ride. Without one, take the nearest request. */
        offer(d, ride) {
            if (d.roam) return;
            if (d === this.player) this.refreshBoard(Object.assign(d, { job: null }));
            const list = d.board && d.board.length ? d.board : [this.newRide(d)];
            ride = ride || list.slice().sort((a, b) => a.at.metres - b.at.metres)[0];
            if (d.board) d.board = d.board.filter(b => b !== ride);
            d.job = ride;
            d.go(ride.at.lane, ride.at.s);
        },
        /** Swap the ride the taxi is on its way to for another request. False once somebody is getting in. */
        take(d, i) {
            const j = d.job, ride = d.board && d.board[i];
            if (!ride || !j || j.state !== "pickup" || j.boarding || j.tour) return false;
            d.board[i] = Object.assign(j, { until: this.time + 30 });
            d.job = ride; d.go(ride.at.lane, ride.at.s);
            return true;
        },

        /**
         * A sightseeing tour: pick someone up, then stop at every sight until they
         * have seen enough. `count` sights are chosen at random and visited in a
         * sensible order, always the nearest one next.
         */
        startTour(d, count) {
            const pool = this.city.sights.slice(), stops = [];
            while (pool.length > count) pool.splice(this.rand.int(pool.length), 1);
            this.offer(d);
            let from = d.job.at;
            while (pool.length) {
                const far = pool.map(q => this.sightStop(q, from.lane, from.s).metres), i = far.indexOf(Math.min(...far)), q = pool.splice(i, 1)[0];
                from = this.sightStop(q, from.lane, from.s); stops.push(q);
            }
            Object.assign(d.job, { tour: { stops, i: 0 }, metres: 0, legs: [], kind: "plain", why: "Wants to see the city", par: 0, twist: false }); d.hold = 0;
            if (d.board) d.board.length = 0;
        },
        nextSight(d) {
            const j = d.job; j.sight = j.tour.stops[j.tour.i]; j.at = this.sightStop(j.sight, ...this.whereIs(d)); j.state = "ride"; j.boarding = false;
            d.go(j.at.lane, j.at.s); j.metres += Math.max(0, d.route.left());
        },
        /** The passenger is out looking around. The taxi has to wait for them, close by. */
        visit(d) {
            const j = d.job, c = d.car, here = Math.hypot(c.x - j.at.x, c.y - j.at.y) < 13;
            if (!here) { if (!j.lost) { j.lost = true; this.emit("left", d, { job: j }); } return; }
            if (j.lost && Math.abs(c.vf) < 1.5) { j.lost = false; this.emit("back", d, { job: j }); }
            if (d.auto) d.hold = Math.max(d.hold, 0.1);
            if (j.lost || d.gazing || (j.wait -= NR.DT) > 0 || Math.abs(c.vf) > 1.5) return;
            j.tour.i++; j.state = "return"; this.walkOut(d, ["kerb", "door"]);
            this.emit("ready", d, { job: j });
        },

        // ── Getting in and out ────────────────────────────────────────────────
        /**
         * Sends the passenger on foot between the kerb and the car, and holds the
         * car until they are done. steps: "kerb", "door", "away", or seconds to wait.
         */
        walkOut(d, steps) {
            const j = d.job, c = d.car, door = this.door(c), inside = steps[0] !== "kerb", far = Math.hypot(door.x - j.at.px, door.y - j.at.py) / STROLL, r = { d, at: j.at, look: j.look, x: inside ? door.x : j.at.px, y: inside ? door.y : j.at.py, a: c.a + Math.PI / 2, vf: 0, walk: 0, steps: steps.slice(1), idle: inside ? 0.6 : 0.25 };
            r.px = r.x; r.py = r.y; this.riders.push(r);
            d.hold = 0.8 + steps.slice(1).reduce((t, q) => t + (q === "away" ? 0 : typeof q === "number" ? q : far), 0);
        },
        /** Where the kerbside back door of a car is. */
        door(c) { const cs = Math.cos(c.a), sn = Math.sin(c.a); return { x: c.x - cs * 0.55 - sn * 1.35, y: c.y - sn * 0.55 + cs * 1.35 }; },
        stepRiders() {
            for (let i = this.riders.length - 1; i >= 0; i--) {
                const r = this.riders[i], q = r.steps[0];
                r.px = r.x; r.py = r.y; r.vf = 0;
                if (r.idle > 0) { r.idle -= NR.DT; continue; }
                if (q === undefined) { if (r.gone || r.d.hold <= 0 || r.in) this.riders.splice(i, 1); continue; }
                if (typeof q === "number") { r.idle = q; r.steps.shift(); continue; }
                const p = q === "door" ? this.door(r.d.car) : q === "kerb" ? { x: r.at.px, y: r.at.py } : (r.off = r.off || this.stroll(r.at)), dx = p.x - r.x, dy = p.y - r.y, m = Math.hypot(dx, dy), go = STROLL * NR.DT;
                if (m <= go) { r.x = p.x; r.y = p.y; r.steps.shift(); r.in = q === "door"; r.gone = q === "away"; continue; }
                r.a += NR.wrapAngle(Math.atan2(dy, dx) - r.a) * 0.2; r.vf = STROLL; r.walk += go; r.x += dx / m * go; r.y += dy / m * go;
            }
        },
        /** A few steps down the pavement, for someone who has arrived. */
        stroll(at) { const s = NR.clamp(at.s + (this.rand() < 0.5 ? 14 : -14), 12, at.lane.len - 12), p = at.lane.at(s); return { x: p.x - Math.sin(p.a) * 6.6, y: p.y + Math.cos(p.a) * 6.6 }; },

        pay(d) { const job = d.job; job.tip = job.fare * Math.max(0, job.stars - 3) * 0.2; d.stats.rides++; this.emit("paid", d, { job }); this.offer(d); },

        /** Moves a driver's job along. Emits "board", "stop", "twist" and "paid". */
        work(d) {
            const c = d.car, j = d.job;
            if (d.roam) return this.wander(d);
            if (!j) return this.offer(d);
            if (j.state === "visit") return this.visit(d);
            if (j.state === "ride") j.time += NR.DT;
            if (d.hold > 0) return;
            if (j.state === "return") {
                if (j.tour.i < j.tour.stops.length) return this.nextSight(d);
                j.fare = NR.fare(j.metres) + j.tour.stops.length * 15;
                this.pay(d);
            } else if (j.boarding && j.tour) {
                if (j.state === "pickup") { this.nextSight(d); this.emit("board", d, { job: j }); }
                else { j.boarding = false; j.state = "visit"; j.wait = this.rand.range(8, 14); j.lost = false; this.emit("sight", d, { job: j }); }
            } else if (j.boarding && (j.state === "pickup" || j.leg < j.legs.length - 1)) {
                const first = j.state === "pickup";
                if (!first) j.leg++;
                j.boarding = false; j.state = "ride"; j.at = j.legs[j.leg]; d.go(j.at.lane, j.at.s); j.length = d.route.left();
                this.emit(first ? "board" : "stop", d, { job: j });
            } else if (j.boarding) {
                const late = Math.max(0, j.time / j.par - 1);
                if (late > 0.1) j.notes.push("taking too long");
                j.stars = NR.clamp(Math.round((j.stars - late * 2.5) * 2) / 2, 1, 5);
                this.pay(d);
            } else if (Math.hypot(c.x - j.at.x, c.y - j.at.y) < 9 && Math.abs(c.vf) < (d.auto ? 0.8 : 1.5)) {
                j.boarding = true;
                this.walkOut(d, j.state === "pickup" ? ["kerb", "door"] : j.tour ? ["door", "kerb"] : j.leg < j.legs.length - 1 ? ["door", "kerb", 1.2, "door"] : ["door", "kerb", "away"]);
            }
            else if (j.twist && j.state === "ride" && d.route.left() < j.length * 0.55 && d.route.piece.from && !(d.route.pieces.length - 1 === d.route.i)) {
                // Some people change their mind half way.
                const at = this.spot(...this.whereIs(d), 160, 520), was = d.route.left();
                j.twist = false; j.at = j.legs[j.leg] = at; d.go(at.lane, at.s);
                const more = d.route.left() - was;
                j.metres = Math.max(60, j.metres + more); j.fare = NR.fare(j.metres, j.kind) + 6; j.par += NR.rideTime(at.way, at.metres) - Math.max(0, was) / 7.5;
                this.emit("twist", d, { job: j });
            }
        },
        /** A mistake while carrying a passenger costs stars. */
        fault(d, stars, note) { const j = d.job; if (j && j.state !== "pickup") { j.stars = Math.max(1, j.stars - stars); if (!j.notes.includes(note)) j.notes.push(note); } }
    });
    /** Why a ride lost stars, as one sentence for the receipt. The notes are all things somebody did: "running a red light". */
    NR.rideNote = function (stars, notes) {
        if (!notes.length) return "Nothing to complain about. Perfect ride!";
        const lost = 5 - stars, why = notes.length > 1 ? `${notes.slice(0, -1).join(", ")} and ${notes[notes.length - 1]}` : notes[0];
        return lost < 1 ? `Almost perfect, apart from ${why}.` : `You lost ${lost} ${lost === 1 ? "star" : "stars"} for ${why}.`;
    };
});

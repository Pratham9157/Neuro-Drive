/**
 * Driving school: evolves brains for city streets. A whole generation shares
 * one city; learners cannot touch each other, but traffic, people, signals and
 * lane edges are real. Every generation drives in the dry, in the rain, among
 * drivers who brake for no reason, and through a replay of a situation that
 * caused a crash: either one from class or one sent in from the live city.
 * The best of each generation then sits a fixed driving test, scored against a
 * hand-written careful driver on the same streets.
 */
NR.define(function (NR) {
    const G = NR.CITY, LESSONS = 4, WARM = 300, LESSON = WARM * NR.DT + 30, TEST = WARM * NR.DT + 90, REPLAYS = 12;
    const SCENES = [{ seed: 11 }, { seed: 108, grip: 0.72 }, { seed: 205, cars: 95 }, { seed: 311 }, { seed: 402, grip: 0.72 }], CARS = 85, PEOPLE = 220, EACH = 7;

    class School {
        constructor({ seed = 1, size = 90, seeds = [], city = new NR.City(7, { east: false }) }) {
            Object.assign(this, { city, size, score: 0, champion: null, replays: [], lesson: 0, rand: NR.rng(seed) });
            this.par = null;                                       // how far the careful driver gets in each test drive
            seeds = seeds.map(NR.cityGenome).filter(Boolean);
            this.neat = new NR.Neat({ inputs: NR.CITY_INPUTS.length, outputs: 2, size, rand: this.rand, seeds });
            if (seeds.length) { this.champion = this.neat.genomes[0]; this.score = this.exam(this.champion).score; this.fleet = this.fitForTraffic(this.champion); }
            this.startLesson();
        }

        /** A fresh stretch of city, with every learner at the same starting point and the same list of trips. */
        world({ seed, grip = 1, jumpy = false }, genomes) {
            const sim = new NR.CitySim({ city: this.city, seed, cars: CARS, people: PEOPLE, school: true, grip, jumpy }), r = NR.rng(seed + 5);
            for (let i = 0; i < WARM; i++) sim.step();             // let queues and crossings build up
            let l, s, p;
            do { l = r.pick(this.city.lanes); s = r.range(8, l.len * 0.5); p = l.at(s); } while (sim.cars.some(c => Math.hypot(c.x - p.x, c.y - p.y) < 18));
            const trips = this.trips(r);
            return { sim, pupils: genomes.map(g => this.enrol(new NR.Driver(sim, l, s, g), trips)) };
        }
        /** Drop the class into the moments before a crash that really happened. */
        rerun(snap, genomes) {
            const city = this.twin || (this.twin = new NR.City());  // the live city may have fewer lights than the school's own
            city.setLights(snap.lights || "all");
            const sim = NR.CitySim.restore(city, snap), me = snap.me, lane = city.lanes[me.lane];
            const trips = [{ lane: city.lanes[me.to], f: me.f }].concat(this.trips(NR.rng(snap.cars.length + Math.round(me.s)), city));
            return { sim, pupils: genomes.map(g => { const d = new NR.Driver(sim, lane, me.s, g), c = d.car; c.vx = Math.cos(c.a) * me.vf; c.vy = Math.sin(c.a) * me.vf; c.vf = me.vf; return this.enrol(d, trips); }) };
        }
        /** A crash in the live city becomes a lesson, ahead of anything from class. */
        addCrash(snap) { this.replays.unshift({ snap, tries: 0 }); this.replays.length = Math.min(this.replays.length, REPLAYS); }
        trips(r, city = this.city) { return Array.from({ length: 12 }, () => ({ lane: r.pick(city.kerbs), f: r.range(0.35, 0.6) })); }
        enrol(d, trips) { Object.assign(d, { trips, trip: 0, prog: 0, score: 0, alive: true, idle: 0, why: "", steerWas: 0, wantWas: 0 }); this.nextTrip(d); return d; }
        nextTrip(d) { const t = d.trips[d.trip++ % d.trips.length]; d.go(t.lane, t.lane.len * t.f); d.last = d.route.left(); d.idle = 0; }

        stepPupil(d) {
            const c = d.car, sim = d.sim, reds = d.stats.reds;
            d.step();
            const left = d.route.left(), gain = d.last - left, steer = d.control.steer;
            d.last = left; d.prog += gain;
            d.score += gain - (Math.max(0, c.vf - G.limit - 1) * 2 + Math.abs(d.offset) * 0.6) * NR.DT - Math.abs(steer - d.steerWas) * 0.02 - Math.abs(d.want - d.wantWas) * 0.04;   // smooth hands and feet
            d.score -= Math.max(0, Math.max(d.inputs[9], d.inputs[10]) - 0.45) * 8 * NR.DT;   // leaving the braking late costs points, so near misses teach too
            d.steerWas = steer; d.wantWas = d.want;
            const fail = (why, cost) => { d.alive = false; d.why = why; d.score -= cost; };
            if (d.stats.reds > reds) return fail("Ran a red light", 35);
            if (Math.abs(d.offset) > 2.2) return fail("Left the lane", 5);
            if (d.ticks % 2) { const h = sim.collide(c, false); if (h && (h.kind !== "car" || (h.front > 0.3 && c.vf > 0.6))) return fail(h.kind === "car" ? "Hit another car" : "Hit something parked", 25); }
            if (c.vf > 1) for (const p of sim.people) {
                const dx = p.x - c.x, dy = p.y - c.y;
                if (!p.road || dx * dx + dy * dy > 12) continue;
                const f = dx * Math.cos(c.a) + dy * Math.sin(c.a);
                if (f > 0 && f < 2.6 && Math.abs(dy * Math.cos(c.a) - dx * Math.sin(c.a)) < 1.2) return fail("Did not stop for someone crossing", 35);
            }
            if (left < 9 && Math.abs(c.vf) < 0.8) { d.score += 35; d.prog += left; return this.nextTrip(d); }
            if (left < -4) return fail("Drove past the stop", 10);
            d.idle = Math.abs(c.vf) < 0.5 && d.seen.why !== "red light" && d.seen.stop > 10 && d.seen.gap > 9 ? d.idle + NR.DT : 0;
            if (d.idle > 5) fail("Stopped for no reason", 5);
        }

        startLesson() {
            if (!this.lesson) { this.why = {}; for (const g of this.neat.genomes) g.fitness = 0; }
            const seed = this.neat.generation * 31 + this.lesson * 7 + 1000, replay = this.replay = this.lesson === 3 ? this.replays[0] : null;
            this.plan = replay && replay.plan || { seed, grip: this.lesson % 2 ? 0.72 : 1, jumpy: this.lesson > 1 };
            Object.assign(this, replay && replay.snap ? this.rerun(replay.snap, this.neat.genomes) : this.world(this.plan, this.neat.genomes));
            this.ends = this.sim.time + LESSON - (replay && replay.snap ? WARM * NR.DT : this.sim.time);
            this.alive = this.pupils.length;
        }

        step() {
            this.sim.step(); this.alive = 0;
            for (const d of this.pupils) if (d.alive) { this.stepPupil(d); this.alive += d.alive; }
            if (this.sim.time > this.ends || !this.alive) this.endLesson();
        }

        endLesson() {
            for (const d of this.pupils) { d.genome.fitness += Math.max(0, d.score) / LESSONS; const w = d.why || "Still driving"; this.why[w] = (this.why[w] || 0) + 1; }
            // Keep a lesson that beat last generation's best until it no longer does, then move on.
            const ace = this.pupils[0], crashed = ace.why && /^(Hit|Did not)/.test(ace.why);
            if (this.replay) { this.replays.shift(); if (crashed && ++this.replay.tries < 6) this.replays.push(this.replay); }
            else if (crashed && this.replays.length < REPLAYS) this.replays.push({ plan: this.plan, tries: 0 });
            this.lesson = (this.lesson + 1) % LESSONS;
            if (this.lesson) return this.startLesson();
            // Lessons vary in difficulty, so the top two sit the test and the best result counts.
            const top = this.neat.genomes.slice().sort((a, b) => b.fitness - a.fitness).slice(0, 2).map(g => ({ g, test: this.exam(g) })).sort((a, b) => b.test.score - a.test.score);
            const best = top[0].g, test = top[0].test, improved = test.score > this.score || !this.champion;
            if (improved) { this.score = test.score; this.champion = best; this.fleet = test.score >= 80 ? this.fitForTraffic(best) : false; }
            const stat = { gen: this.neat.generation, best: best.fitness, test: test.score, score: this.score, improved, fleet: !!this.fleet, faults: test.faults, why: this.why, neurons: best.nodes.filter(n => n.type === 2).length };
            if (this.onGeneration) this.onGeneration(stat, this.champion);
            this.neat.evolve(this.champion); this.startLesson();
        }

        /**
         * Thirty-five fixed drives in five real city scenes (dry, rain, heavy
         * traffic), as busy as the live city, where traffic can see the candidate. 100 means as far as the
         * careful driver with no mistakes; a mistake ends that drive and costs half
         * of it. The test stops early for candidates who fail most
         * drives or can no longer beat the champion.
         */
        exam(genome) {
            if (!this.par) this.par = this.drives(null).map(d => Math.max(150, d.prog));
            const runs = this.drives(genome, true);
            return { score: Math.round(runs.reduce((a, d, k) => a + this.marks(d, k), 0) / runs.length * 100), faults: runs.map(d => d.why).filter(Boolean) };
        }
        /** Could every car in the city drive like this? Mistakes per 85 cars in ninety seconds: overlaps, red lights, people hit. */
        roadTest(genome) {
            const sim = new NR.CitySim({ city: this.city, seed: 42, cars: 85, people: 150 }), seen = new Set(), was = new Map();
            sim.teachTraffic(genome);
            let metres = 0;
            for (let i = 0; i < 90 * 60; i++) {
                sim.step();
                for (const c of sim.cars) {
                    metres += c.vf * NR.DT;
                    const l = c.route.piece, past = l.from && c.route.s + c.length / 2 > l.stopS + 1, old = was.get(c);
                    if (past && old && old.l === l && !old.past && this.city.light(l.to, l.axis, sim.time) === 2) seen.add("red" + c.id + i);
                    was.set(c, { l, past });
                    if ((i + c.id) % 20) continue;
                    for (const o of sim.cars) if (o.id > c.id && Math.abs(o.x - c.x) < 10 && Math.abs(o.y - c.y) < 10 && NR.boxHit(c, o, c.length, c.width, o.length, o.width)) seen.add(c.id + "/" + o.id);
                    if (c.vf > 1) for (const p of sim.people) if (p.road && Math.abs(p.x - c.x) < 6 && Math.abs(p.y - c.y) < 6 && NR.boxHit(c, { x: p.x, y: p.y, a: 0 }, c.length, c.width, 0.4, 0.4)) seen.add("person" + c.id + "/" + p.id);
                }
            }
            return { faults: seen.size, pace: metres / sim.cars.length / 90 };
        }
        fitForTraffic(genome) { const r = this.roadTest(genome); return r.faults <= 2 && r.pace > 3.5; }
        marks(d, k) { return NR.clamp(d.prog / this.par[k], 0, 1) * (d.alive ? 1 : 0.5); }
        /** The best score still possible if every remaining drive were perfect. */
        hope(runs) { const all = SCENES.length * EACH; return (runs.reduce((a, d, k) => a + this.marks(d, k), 0) + all - runs.length) / all * 100; }
        drives(genome, cut) {
            const out = [];
            for (const { seed, cars = CARS, grip = 1 } of SCENES) {
                if (cut && out.length && (out.filter(d => !d.alive).length > out.length * 0.7 || this.hope(out) < this.score)) break;
                const sim = new NR.CitySim({ city: this.city, seed, cars, people: PEOPLE, grip }), r = NR.rng(seed + 5);
                for (let i = 0; i < WARM; i++) sim.step();
                const pupils = Array.from({ length: EACH }, () => this.enrol(sim.addDriver(genome), this.trips(r)));
                sim.drivers = [];
                while (sim.time < TEST && pupils.some(d => d.alive)) {
                    sim.drivers = pupils.filter(d => d.alive); sim.list();
                    const going = sim.drivers; sim.drivers = [];   // traffic and people move first, then each candidate
                    sim.step(); sim.drivers = going;
                    for (const d of going) this.stepPupil(d);
                }
                out.push(...pupils);
            }
            return out;
        }
    }
    NR.School = School;
});

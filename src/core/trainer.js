/**
 * Trainer: runs a whole population on one track, scores it, breeds the next
 * generation and reports what happened. All cars share the same road and
 * traffic but pass through each other.
 */
NR.define(function (NR) {
    const THINK_EVERY = 3;                                        // brains decide 20 times a second
    const DRILLS = 3, DRILL_SECONDS = 9, BIN = 20, MEMORY = 400, KEEP = 0.8;
    const scratch = [];

    class Trainer {
        constructor(opts) {
            this.opts = Object.assign({ size: 150, mutation: 1, traffic: true, grip: 1, seed: (Math.random() * 1e9) | 0 }, opts);
            this.rand = NR.rng(this.opts.seed);
            this.track = new NR.Track(this.opts.track);
            this.neat = new NR.Neat({ inputs: NR.INPUTS.length, outputs: 2, size: this.opts.size, rand: this.rand, seeds: this.opts.seeds || [], mutation: this.opts.mutation });
            this.champion = null; this.bestLap = null; this.onGeneration = null;
            this.crashes = []; this.pace = new Float64Array(Math.ceil(this.track.length / BIN));   // where cars crashed lately, and how fast good ones go there
            const seeded = this.opts.seeds && this.opts.seeds.length;
            this.limit = NR.clamp(Number(this.opts.limit) || (seeded ? 50 : 18), 18, 900);   // experienced brains get longer runs straight away
            this.startGeneration();
        }

        timeLimit() { return this.limit; }

        /**
         * Time allowed per generation. It grows whenever cars are still going
         * when it runs out, until it fits a comfortable lap of this track. It
         * never shrinks, so scores from different generations stay comparable.
         */
        growLimit() {
            if (this.track.kind === "highway") { this.limit = Math.min(60, this.limit + 2); return; }
            const enough = this.bestLap !== null ? Math.max(85, this.bestLap * 1.35) : Math.max(85, this.track.length / 9);
            if (this.alive >= 1 || this.limit < 40) this.limit = Math.max(this.limit, Math.min(enough, this.limit * 1.1 + 1));
        }

        startGeneration() {
            const busy = this.track.kind === "highway" && this.opts.traffic;
            this.traffic = new NR.Traffic(this.track, this.rand, busy ? 1 : 0);
            this.time = 0; this.tick = 0; this.alive = this.neat.genomes.length;
            this.cars = this.neat.genomes.map((g, i) => Object.assign(NR.makeCar(this.track, 12, ((i * 7) % 11 - 5) * 0.5), {
                genome: g, pilot: new NR.Pilot(g), species: g.species, phase: i % THINK_EVERY,
                overtakes: 0, ahead: new Set(), passed: new Set(), lastPass: 0,
                markProg: 0, markTime: 0, laps: 0, lapStart: 0, deadFor: 0, why: ""
            }));
            this.leader = this.cars[0]; this.rivalTime = 0; this.leaderLost = 0;
        }

        kill(c, why) { c.alive = false; c.why = why; this.alive--; if (why === "Hit the wall") { this.crashes.push(c.s); if (this.crashes.length > MEMORY) this.crashes.shift(); } }

        step() {
            const tr = this.track, dt = NR.DT, busy = this.traffic.cars.length > 0;
            this.tick++; this.time += dt;
            this.traffic.step();
            for (const c of this.cars) {
                if (!c.alive) { c.px = c.x; c.py = c.y; c.pa = c.a; c.deadFor += dt; continue; }
                if ((this.tick + c.phase) % THINK_EVERY === 0) {
                    c.pilot.sense(c, tr, busy ? this.traffic.near(c.s, 125, scratch) : []);
                    c.pilot.think();
                }
                NR.stepCar(c, c.pilot.control, tr, this.opts.grip);
                if (NR.wallOverlap(c, tr) > 0) { this.kill(c, "Hit the wall"); continue; }
                if (busy) { this.checkTraffic(c); if (!c.alive) continue; }
                const laps = Math.floor(c.prog / tr.length);
                if (laps > c.laps) {
                    const lap = this.time - c.lapStart;
                    c.laps = laps; c.lapStart = this.time;
                    if (this.bestLap === null || lap < this.bestLap) this.bestLap = lap;
                }
                this.checkProgress(c, busy);
            }
            if (this.tick % 10 === 0 && this.leader.alive) { const i = Math.floor(this.leader.s / BIN); if (i < this.pace.length) this.pace[i] = this.pace[i] ? NR.lerp(this.pace[i], this.leader.vf, 0.2) : this.leader.vf; }
            this.pickLeader();
            if ((this.alive === 0 && this.leader.deadFor > 0.6) || this.time >= this.timeLimit()) this.endGeneration();
        }

        /** Cars must keep gaining ground. Idling, reversing and tailgating all fail here, so a generation always ends. */
        checkProgress(c, busy) {
            if (this.time - c.markTime < 3) return;
            const gained = c.prog - c.markProg;
            if (gained < (c.markTime === 0 ? 8 : 24)) return this.kill(c, "Too slow");
            if (busy && this.time > 12 && gained < 66 && this.time - c.lastPass > 9) return this.kill(c, "Stuck behind traffic");
            c.markProg = c.prog; c.markTime = this.time;
        }

        /** Crashes and overtakes, measured along the road so direction never matters. */
        checkTraffic(c) {
            for (const t of this.traffic.near(c.s, 40, scratch)) {
                const gap = this.track.delta(c.s, t.s);
                if (gap > 8) c.ahead.add(t.id);
                else if (gap < -(t.length / 2 + 3) && c.ahead.has(t.id)) {
                    c.ahead.delete(t.id);
                    if (!c.passed.has(t.id)) { c.passed.add(t.id); c.overtakes++; c.lastPass = this.time; }
                }
                if (gap > -10 && gap < 10 && NR.boxHit(c, t, undefined, undefined, t.length, t.width)) return this.kill(c, "Hit traffic");
            }
        }

        /** Distance in the time allowed, so faster is better. Once laps work, a crash costs something too, more the further the car got. Before that it would only punish trying. */
        fitness(c) {
            const cost = this.neat.care > 0 ? 0.22 * Math.min(1, Math.max(0, c.prog) / this.track.length) : 0;
            return Math.max(0, c.prog) * (c.alive ? 1.05 : 1 - cost) + c.overtakes * 8;
        }

        /**
         * Between generations every brain also drives a few short drills that
         * start at random places, the same ones for everybody. Without this,
         * cars only ever meet the corners they can already reach, and the whole
         * population gets stuck at the first one it cannot solve. Once cars can
         * lap, most drills start just before places where others crashed lately,
         * at the speed of a good car, so the same accident stops happening.
         */
        drills() {
            const tr = this.track, steps = DRILL_SECONDS / NR.DT, care = this.neat.care, r = this.rand;
            const spots = Array.from({ length: DRILLS + Math.round(care * 2) }, (_, i) => {
                if (!i || r() > care || !this.crashes.length) return { s: r() * tr.length, d: 0, a: 0, v: 18 };
                const s = (r.pick(this.crashes) - r.range(60, 130) + tr.length) % tr.length;
                return { s, d: r.range(-0.4, 0.4) * tr.half, a: r.range(-0.07, 0.07), v: Math.max(18, this.pace[Math.floor(s / BIN)]) };
            });
            for (const main of this.cars) {
                let sum = 0;
                for (const s of spots) {
                    const c = NR.makeCar(tr, s.s, s.d); let out = false;
                    c.a += s.a; c.vx = Math.cos(c.a) * s.v; c.vy = Math.sin(c.a) * s.v; c.vf = s.v;
                    for (let i = 0; i < steps; i++) {
                        if (i % THINK_EVERY === 0) { main.pilot.sense(c, tr, []); main.pilot.think(); }
                        NR.stepCar(c, main.pilot.control, tr, this.opts.grip);
                        if (NR.wallOverlap(c, tr) > 0 || (i === 180 && c.prog < 20)) { out = true; break; }
                    }
                    sum += Math.max(0, c.prog) * (out ? 1 - care * 0.2 : 1);
                }
                main.genome.fitness += sum;
            }
        }

        /** The followed car only changes when another is clearly ahead for a moment, so the camera stays calm. */
        pickLeader() {
            let best = null;
            for (const c of this.cars) if (c.alive && (!best || c.prog > best.prog)) best = c;
            if (!best) return;
            if (!this.leader.alive) {
                this.leaderLost += NR.DT;
                if (this.leaderLost > 0.5) { this.leader = best; this.leaderLost = 0; }
                return;
            }
            this.rivalTime = best !== this.leader && best.prog > this.leader.prog + 6 ? this.rivalTime + NR.DT : 0;
            if (this.rivalTime > 0.8) { this.leader = best; this.rivalTime = 0; }
        }

        endGeneration() {
            const why = {};
            for (const c of this.cars) {
                // Random traffic makes one drive partly luck, so a brain also carries some of its parent's record.
                const raw = this.fitness(c), g = c.genome;
                g.fitness = this.traffic.cars.length && g.prior !== undefined ? NR.lerp(g.prior, raw, 0.45) : raw;
                const k = c.alive ? "Still driving" : c.why;
                why[k] = (why[k] || 0) + 1;
            }
            const sorted = this.cars.slice().sort((a, b) => b.genome.fitness - a.genome.fitness), best = sorted[0], g = best.genome;
            const isNew = !this.champion || g.fitness > this.champion.score;
            if (isNew) { this.champion = g; g.score = g.fitness; }
            const stat = {
                gen: this.neat.generation, best: g.fitness, dist: best.prog, overtakes: best.overtakes, laps: best.prog / this.track.length,
                median: sorted[sorted.length >> 1].genome.fitness, survivors: this.alive, size: this.cars.length, limit: this.timeLimit(), bestLap: this.bestLap,
                why, newChampion: isNew, neurons: g.nodes.length - NR.INPUTS.length - 2, links: g.conns.filter(c => c.on).length,
                species: this.neat.species.map(s => ({ id: s.id, n: s.members.length }))
            };
            const lineage = isNew ? this.neat.lineage(g) : null;
            // Once a lap works, change children less and less, so that more of them can drive it too. When the lap record stands for long, a few bolder generations look for a better line.
            const record = this.bestLap !== null && this.bestLap < (this.record || Infinity) - 0.05; if (record) this.record = this.bestLap;
            this.stale = record ? 0 : (this.stale || 0) + 1;
            if (this.track.kind !== "highway" && this.champion && best.prog >= this.track.length) this.neat.care = this.stale > 7 && this.stale % 10 < 4 ? 0.45 : Math.min(1, Math.max(this.neat.care, 0.3) + 0.12);
            // Aim for four cars in five finishing: smaller steps while too many crash, bolder ones when nearly all make it.
            if (this.neat.care > 0.5) this.neat.stride = NR.clamp(this.neat.stride * (this.alive / this.cars.length < KEEP ? 0.9 : 1.15), 0.16, 1.5);
            this.growLimit();
            if (this.track.kind !== "highway") this.drills();
            this.neat.evolve(this.champion);
            this.startGeneration();
            if (this.onGeneration) this.onGeneration(stat, isNew ? g : null, lineage);
        }
    }
    NR.Trainer = Trainer;
});

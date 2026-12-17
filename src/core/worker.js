/**
 * Worker side. The page asks for a frame, the worker advances the simulation
 * and answers with positions. If workers are unavailable the page runs this
 * same function against a fake port.
 */
NR.define(function (NR) {
    NR.startWorker = function (port) {
        let school = null;
        let trainer = null, speed = 1, debt = 0, background = false, loop = 0, token = 0, rate = 0, ran = 0, lastGenome = -1;
        const now = () => performance.now();

        function create(opts) {
            trainer = new NR.Trainer(opts);
            debt = 0; ran = 0; token = opts.token; lastGenome = -1;
            trainer.onGeneration = (stat, champ, lineage) => port.postMessage({
                type: "generation", token, stat, lineage,
                champion: champ && { genome: NR.packGenome(champ), fitness: champ.score, gen: stat.gen, limit: stat.limit, dist: stat.dist, overtakes: stat.overtakes, bestLap: stat.bestLap }
            });
        }

        /** Run up to `dt` seconds of real time at the current speed, within a compute budget. Returns steps done. */
        function advance(dt, budget) {
            const t0 = now();
            let steps = 0;
            if (speed === Infinity) {
                do { for (let i = 0; i < 4; i++) trainer.step(); steps += 4; } while (now() - t0 < budget);
                debt = 0;
                return steps;
            }
            debt += dt * speed;
            while (debt >= NR.DT) {
                trainer.step(); steps++; debt -= NR.DT;
                if (now() - t0 > budget) { debt = 0; break; }
            }
            return steps;
        }

        /** `clock` is the simulated time this frame shows, to a fraction of a step, so that the page can play frames back evenly. */
        function sendFrame(steps, dt) {
            ran += steps;
            const t = trainer, k = speed === Infinity ? 1 : NR.clamp(debt / NR.DT, 0, 1), L = t.leader, p = L.pilot, g = L.genome;
            const put = (arr, o, c) => { arr[o] = NR.lerp(c.px, c.x, k); arr[o + 1] = NR.lerp(c.py, c.y, k); arr[o + 2] = NR.lerpAngle(c.pa, c.a, k); };
            const cars = new Float32Array(t.cars.length * 6), traffic = new Float32Array(t.traffic.cars.length * 5);
            t.cars.forEach((c, i) => { const o = i * 6; put(cars, o, c); cars[o + 3] = c.steer; cars[o + 4] = c.alive ? 1 : -c.deadFor; cars[o + 5] = c.species; });
            t.traffic.cars.forEach((c, i) => { const o = i * 5; put(traffic, o, c); traffic[o + 3] = c.type; traffic[o + 4] = c.signal; });
            if (dt > 0) rate = NR.lerp(rate, steps * NR.DT / dt, 0.08);
            port.postMessage({
                type: "frame", token, clock: (ran - 1 + k) * NR.DT, cars, traffic, leader: t.cars.indexOf(L), gen: t.neat.generation, time: t.time, limit: t.timeLimit(), alive: t.alive, size: t.cars.length, rate,
                lead: {
                    species: L.species, speed: L.vf, slide: L.vl, drifting: L.drifting, steer: L.steer, throttle: L.throttle, prog: L.prog, overtakes: L.overtakes, alive: L.alive, why: L.why,
                    dist: Float32Array.from(p.dist), onCar: Uint8Array.from(p.onCar), explain: p.explain(), values: Float32Array.from(p.net.value),
                    brain: lastGenome === g.id ? null : { nodes: p.net.order, conns: g.conns.filter(c => c.on).map(c => ({ from: c.from, to: c.to, w: c.w })), how: g.how, born: g.born }
                }
            }, [cars.buffer, traffic.buffer]);
            lastGenome = g.id;
        }

        /** Keeps training while the tab is hidden or a race is on. */
        function spin() {
            clearTimeout(loop);
            if (!background || !trainer) return;
            const t0 = now();
            advance(0.03, 8);                                      // never more than about a quarter of one processor core: somebody is playing meanwhile
            loop = setTimeout(spin, Math.max(4, 30 - (now() - t0)));
        }

        /** The city's driving school. It has a worker to itself and runs flat out. */
        function teach(told = 0) {
            const t0 = now();
            while (now() - t0 < 30) school.step();
            if (t0 - told > 250) { told = t0; port.postMessage({ type: "class", gen: school.neat.generation, lesson: school.lesson, alive: school.alive, size: school.size, replay: !!(school.replay && school.replay.snap) }); }
            setTimeout(teach, 0, told);
        }

        port.onmessage = e => {
            const m = e.data;
            switch (m.type) {
                case "school":
                    school = new NR.School(m.opts);
                    school.onGeneration = (stat, champ) => port.postMessage({ type: "graduation", stat, champion: NR.packGenome(champ) });
                    port.postMessage({ type: "enrolled", score: school.score, fleet: !!school.fleet });
                    teach(); break;
                case "crash": if (school) school.addCrash(m.snap); break;
                case "create": create(m.opts); spin(); break;
                case "tick": if (trainer && !background) sendFrame(m.paused ? 0 : advance(Math.min(m.dt, 0.1), 13), m.paused ? 0 : m.dt); break;
                case "speed": speed = m.value; debt = 0; break;
                case "background": background = m.on; spin(); break;
                case "skip": if (trainer) trainer.endGeneration(); break;
                case "mutation": if (trainer) trainer.neat.mutation = m.value; break;
                case "grip": if (trainer) trainer.opts.grip = m.value; break;
            }
        };
        port.postMessage({ type: "boot" });
    };
});

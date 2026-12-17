// Run with: node --test tests/
const test = require("node:test"), assert = require("node:assert/strict");
const NR = require("../tools/load-core.js");
const track = id => new NR.Track(NR.TRACKS.find(t => t.id === id));
const circle = r => ({ id: "circle", name: "circle", points: Array.from({ length: 24 }, (_, i) => [Math.cos(i / 12 * Math.PI) * r, Math.sin(i / 12 * Math.PI) * r]) });
const genome = seed => new NR.Neat({ inputs: NR.INPUTS.length, outputs: 2, size: 1, rand: NR.rng(seed) }).genomes[0];

// ── Regressions: bugs measured in the original version ──────────────────────
test("lane changes finish in the new lane, inside the road", () => {
    const t = track("highway"), tr = new NR.Traffic(t, NR.rng(1), 1);
    let started = 0, finished = 0;
    const moving = new Set();
    for (let i = 0; i < 60 * 60; i++) {
        tr.step();
        for (const c of tr.cars) {
            if (c.t < 1 && !moving.has(c)) { moving.add(c); started++; }
            if (c.t >= 1 && moving.delete(c)) { finished++; assert.ok(Math.abs(c.d - t.laneOffset(c.lane)) < 1e-6); }
            assert.ok(Math.abs(c.d) + c.width / 2 < t.half, "traffic must stay on the road");
        }
    }
    assert.ok(finished > 20, `only ${finished} lane changes`);
    assert.equal(started, finished + moving.size, "every change either finished or is still under way");
});

test("overtakes count whichever way the road is heading", () => {
    const t = new NR.Track(circle(300)), tr = new NR.Trainer({ track: circle(300), size: 1, seed: 3 });
    for (const where of [0, 0.25, 0.5, 0.75]) {
        const c = tr.cars[0], s = where * t.length;
        Object.assign(c, { s, d: 0, overtakes: 0, ahead: new Set(), passed: new Set() });
        const other = Object.assign({ id: 1, length: 4.5, width: 1.95 }, t.at(s + 12, 4.2), { s: t.wrap(s + 12) });
        tr.traffic = { near: () => [other] };
        Object.assign(c, t.at(s, 0)); tr.checkTraffic(c);
        c.s = t.wrap(s + 24); Object.assign(c, t.at(c.s, 0)); tr.checkTraffic(c); tr.checkTraffic(c);
        assert.equal(c.overtakes, 1, `at ${where} of the loop`);
    }
});

test("a generation always ends, even if nobody crashes", () => {
    const tr = new NR.Trainer({ track: circle(300), size: 5, seed: 1 });
    for (const c of tr.cars) c.pilot.think = () => c.pilot.control;   // parked cars
    let n = 0;
    while (tr.neat.generation === 1) { tr.step(); assert.ok(++n < 60 * 120); }
});

test("traffic blocks the three lanes equally and never all at once", () => {
    const t = track("highway"), count = [0, 0, 0];
    for (let seed = 0; seed < 40; seed++) for (const c of new NR.Traffic(t, NR.rng(seed), 1).cars) count[c.lane]++;
    const avg = (count[0] + count[1] + count[2]) / 3;
    for (const c of count) assert.ok(Math.abs(c / avg - 1) < 0.06, count.join());
    const tr = new NR.Traffic(t, NR.rng(5), 1);
    for (let i = 0; i < 3600; i++) {
        tr.step();
        if (i % 30) continue;
        for (const c of tr.cars) {
            const lanes = new Set();
            for (const o of tr.near(c.s, 40, [])) if (Math.abs(t.delta(c.s, o.s)) < 9) { lanes.add(o.lane); lanes.add(o.target); }
            assert.ok(lanes.size < 3, "road fully blocked");
        }
    }
});

test("the champion is never replaced by a worse brain", () => {
    const tr = new NR.Trainer({ track: circle(120), size: 40, seed: 2 });
    let best = 0;
    tr.onGeneration = () => { assert.ok(tr.champion.score >= best); best = tr.champion.score; };
    while (tr.neat.generation <= 6) tr.step();
});

test("time per generation grows until a full lap fits, and a hard drawn track gets finished", () => {
    const pts = [], corner = [[-500, 300], [-500, -100], [-420, -250], [-340, -60], [-260, -250], [-180, -60], [-100, -250], [-20, -60], [60, -250], [140, -60], [220, -250], [300, -60], [380, -250], [500, -100], [500, 300], [300, 200], [100, 320], [-100, 200], [-300, 320]];
    corner.forEach((a, i) => { const b = corner[(i + 1) % corner.length]; for (let k = 0; k < 20; k++) pts.push([NR.lerp(a[0], b[0], k / 20), NR.lerp(a[1], b[1], k / 20)]); });
    const tr = new NR.Trainer({ track: NR.trackFromDrawing(pts), size: 100, seed: 1 });
    while (tr.bestLap === null && tr.neat.generation < 60) tr.step();
    assert.notEqual(tr.bestLap, null, "no lap in 60 generations");
    assert.ok(tr.bestLap > 85, "this track needs more than the old 85 second limit");
});

test("an empty nitro tank gives no boost, however long the button is held", () => {
    const t = track("velocity"), c = NR.makeCar(t, 10, 0), on = { steer: 0, throttle: 1, nitro: true };
    c.nitro = 0.3;
    let boosted = 0;
    for (let i = 0; i < 600; i++) { NR.stepCar(c, on, t); c.nitro = Math.min(1, c.nitro + 0.0002 * !c.boosting); if (c.boosting) boosted++; c.x = t.x[0]; c.y = t.y[0]; }
    assert.ok(boosted > 30 && boosted < 60, `boosted for ${boosted} steps`);
    c.nitro = 0.5; NR.stepCar(c, on, t); assert.equal(c.boosting, false, "must let go first");
    NR.stepCar(c, { ...on, nitro: false }, t); NR.stepCar(c, on, t); assert.equal(c.boosting, true);
});

test("canisters refill nitro, vanish, and come back", () => {
    const t = track("harbour"), r = new NR.Race(t, [], { seed: 2 }), p = r.pickups[0], c = r.player;
    r.state = "racing"; c.nitro = 0; Object.assign(c, t.at(p.s, p.d)); c.idx = t.indexAt(p.s); t.project(c.x, c.y, c);
    r.step({ steer: 0, throttle: 0 });
    assert.ok(c.nitro > 0.35 && p.wait > 0 && r.events.some(e => e.type === "pickup"));
    const got = c.nitro; r.step({ steer: 0, throttle: 0 }); assert.ok(c.nitro < got + 0.01, "only once");
    c.x = t.x[200]; c.y = t.y[200]; c.idx = 200; for (let i = 0; i < 600; i++) r.step({ steer: 0, throttle: 0 });
    assert.ok(p.wait <= 0);
});

// ── Geometry and physics ────────────────────────────────────────────────────
test("every built-in track and many random ones are drivable", () => {
    for (const d of NR.TRACKS) assert.equal(NR.checkTrack(new NR.Track(d)), null, d.id);
    for (let s = 0; s < 25; s++) assert.equal(NR.checkTrack(new NR.Track(NR.randomTrack(s))), null, "seed " + s);
});

test("a figure of eight is rejected", () => {
    const pts = Array.from({ length: 80 }, (_, i) => { const a = i / 40 * Math.PI; return [400 * Math.sin(a), 200 * Math.sin(2 * a)]; });
    assert.ok(NR.checkTrack(new NR.Track(NR.trackFromDrawing(pts))));
});

test("road space and world space agree", () => {
    const t = track("serpent");
    for (let s = 1; s < t.length; s += 37) for (const d of [-5, 0, 5]) {
        const p = t.at(s, d), o = t.project(p.x, p.y, { idx: p.i });
        assert.ok(Math.abs(t.delta(s, o.s)) < 1.5 && Math.abs(o.d - d) < 0.6, `s=${s} d=${d} got ${o.s}, ${o.d}`);
    }
});

test("wall beams match a brute-force scan", () => {
    const t = track("harbour");
    const hit = (x, y, ux, uy, ax, ay, bx, by) => { const ex = bx - ax, ey = by - ay, den = ux * ey - uy * ex, px = ax - x, py = ay - y, d = (px * ey - py * ex) / den, u = (px * uy - py * ux) / den; return d >= 0 && u >= 0 && u <= 1 ? d : Infinity; };
    let wrong = 0, total = 0;
    for (let s = 0; s < t.length; s += 23) {
        const p = t.at(s, 2);
        for (const b of NR.BEAMS) {
            const ux = Math.cos(p.a + b.a), uy = Math.sin(p.a + b.a);
            let best = b.range;
            for (let i = 0; i < t.n; i++) { const j = (i + 1) % t.n; best = Math.min(best, hit(p.x, p.y, ux, uy, t.lx[i], t.ly[i], t.lx[j], t.ly[j]), hit(p.x, p.y, ux, uy, t.rx[i], t.ry[i], t.rx[j], t.ry[j])); }
            total++; if (Math.abs(best - t.castWalls(p.x, p.y, ux, uy, t.project(p.x, p.y, { idx: p.i }).idx, b.range)) > 0.01) wrong++;
        }
    }
    assert.ok(wrong / total < 0.005, `${wrong} of ${total} beams differ`);
});

// ── Evolution ───────────────────────────────────────────────────────────────
test("mutation and crossover always produce valid brains, and saving round-trips", () => {
    const rand = NR.rng(8), neat = new NR.Neat({ inputs: NR.INPUTS.length, outputs: 2, size: 60, rand, mutation: 2.5 });
    for (let g = 0; g < 40; g++) { for (const x of neat.genomes) x.fitness = rand() * 100; neat.evolve(); }
    assert.ok(neat.genomes.some(g => g.nodes.length > 16), "structure should grow");
    for (const g of neat.genomes) {
        const back = JSON.parse(JSON.stringify(NR.packGenome(g)));
        assert.ok(NR.validGenome(back));
        const input = NR.INPUTS.map(() => rand()), a = new NR.Net(g).run(input), b = new NR.Net(back).run(input);
        assert.ok(Math.abs(a[0] - b[0]) < 0.01 && Math.abs(a[1] - b[1]) < 0.01);
    }
});

test("malformed brain files are rejected", () => {
    const ok = NR.packGenome(genome(1)), edit = f => { const g = JSON.parse(JSON.stringify(ok)); f(g); return g; };
    assert.ok(NR.validGenome(ok));
    for (const bad of [null, {}, { nodes: [], conns: [] }, edit(g => { g.conns[0].w = "x"; }), edit(g => { g.conns[0].to = 999; }), edit(g => { g.conns[0] = { from: 14, to: 0, w: 1, on: true }; }), edit(g => g.nodes.pop())])
        assert.equal(NR.validGenome(bad), false);
});

test("cars learn: 15 generations at least double the first generation's distance", () => {
    const tr = new NR.Trainer({ track: NR.TRACKS.find(t => t.id === "harbour"), size: 100, seed: 1 }), d = [];
    tr.onGeneration = s => d.push(s.dist);
    while (tr.neat.generation <= 15) tr.step();
    assert.ok(d[14] > d[0] * 2, d.map(Math.round).join());
});

// ── Racing ──────────────────────────────────────────────────────────────────
test("a race counts down, ranks everyone and finishes", () => {
    require("node:vm").runInThisContext(require("node:fs").readFileSync(require("node:path").join(__dirname, "../src/data/brains.js"), "utf8"));
    for (const d of NR.TRACKS) for (const b of Object.values(NR.BRAINS[d.id])) assert.ok(NR.validGenome(b.genome), d.id);
    const t = track("harbour"), B = NR.BRAINS.harbour, r = new NR.Race(t, [{ name: "Ace", genome: B.ace.genome }, { name: "Rookie", genome: B.rookie.genome }], { laps: 1, seed: 1 });
    const start = r.player.x;
    for (let i = 0; i < 60; i++) r.step({ steer: 0, throttle: 1 });
    assert.equal(r.player.x, start, "no moving before the lights go out");
    const bot = new NR.Pilot(B.pro.genome);
    for (let i = 0; r.state !== "finished"; i++) { assert.ok(i < 60 * 120, "race never finished"); if (i % 3 === 0) { bot.sense(r.player, t, []); bot.think(); } r.step(bot.control); }
    assert.deepEqual(r.order.map(c => c.place), [1, 2, 3]);
    assert.equal(r.player.lapTimes.length, 1);
});

// ── City ────────────────────────────────────────────────────────────────────
const city = new NR.City(), town = new NR.City(7, { east: false });   // the school only knows the old town

test("every place in the city can be reached, along joined-up legal routes", () => {
    const a = {}, b = {};
    for (const from of city.lanes) for (const to of city.lanes) {
        const p = city.plan(from, 20, to, 30);
        assert.equal(p[0], from); assert.equal(p[p.length - 1], to);
        for (let i = 1; i < p.length; i++) {
            p[i - 1].at(p[i - 1].len, a); p[i].at(0, b);
            assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.01 && Math.abs(NR.wrapAngle(a.a - b.a)) < 0.01, "route has a gap or a kink");
        }
    }
});

test("signals never show green both ways", () => {
    for (const n of city.nodes) if (n.signal) for (let t = 0; t < 60; t += 0.25) assert.ok(city.light(n, 0, t) === 2 || city.light(n, 1, t) === 2);
});

test("city traffic obeys red lights, spares people and keeps moving", () => {
    const sim = new NR.CitySim({ city, seed: 3 }), was = new Map();
    let reds = 0, hits = 0, metres = 0;
    for (let i = 0; i < 60 * 180; i++) {
        sim.step();
        for (const c of sim.cars) {
            metres += c.vf * NR.DT;
            const l = c.route.piece, past = l.from && c.route.s + c.length / 2 > l.stopS + 1, old = was.get(c);
            if (past && old && old[0] === l && !old[1] && city.light(l.to, l.axis, sim.time) === 2) reds++;
            was.set(c, [l, past]);
            if (i % 10 === 0 && c.vf > 1) for (const p of sim.people) if (p.road && NR.boxHit(c, { x: p.x, y: p.y, a: 0 }, c.length, c.width, 0.4, 0.4)) hits++;
        }
    }
    assert.equal(reds, 0); assert.equal(hits, 0);
    assert.ok(metres / sim.cars.length / 180 > 3, "traffic is gridlocked");
});

test("the careful driver passes the driving test, and a random brain does not", () => {
    const school = Object.assign(Object.create(NR.School.prototype), { city: town });
    const careful = school.exam(null);
    assert.ok(careful.score >= 97 && careful.faults.length <= 1, JSON.stringify(careful));
    const g = new NR.Neat({ inputs: NR.CITY_INPUTS.length, outputs: 2, size: 1, rand: NR.rng(4) }).genomes[0];
    assert.ok(school.exam(g).score < 40);
});

test("a taxi job runs from pickup to payment, and mistakes cost stars", () => {
    const sim = new NR.CitySim({ city, seed: 5, cars: 20, people: 20 }), d = sim.player = sim.addDriver(null), got = [];
    for (let i = 0; i < 60 * 400 && !got.some(e => e.type === "paid"); i++) {
        sim.step();
        for (const e of sim.events.splice(0)) { got.push(e); if (e.type === "board") sim.fault(d, 1, "bumping into something"); }
    }
    const paid = got.find(e => e.type === "paid");
    assert.ok(got.some(e => e.type === "board") && paid, "never finished a ride");
    assert.ok(paid.job.stars <= 4 && paid.job.fare > 4 && d.stats.rides === 1);
    assert.equal(d.stats.reds, 0);
});

test("a live scene survives being saved and replayed as a lesson", () => {
    const sim = new NR.CitySim({ city, seed: 4, cars: 40, people: 80 }), d = sim.addDriver(null);
    let snap = null;
    for (let i = 0; i < 3600 && !(i > 600 && (snap = sim.snapshot(d))); i++) sim.step();
    const back = NR.CitySim.restore(city, JSON.parse(JSON.stringify(snap)));
    assert.equal(back.time, sim.time);
    sim.cars.forEach((c, i) => assert.ok(Math.hypot(c.x - back.cars[i].x, c.y - back.cars[i].y) < 1e-6 && c.vf === back.cars[i].vf));
    const school = new NR.School({ city, size: 8 });
    school.addCrash(snap);
    while (school.lesson < 3) school.step();
    assert.equal(school.replay.snap, snap);
    const p = school.pupils[0].car;
    assert.ok(Math.hypot(p.x - d.car.x, p.y - d.car.y) < 2 && Math.abs(p.vf - d.car.vf) < 0.5, "the class does not start where the crash did");
    while (school.lesson === 3) school.step();
});

test("city brains saved before the braking senses existed still drive the same", () => {
    const n = NR.CITY_INPUTS.length, old = NR.packGenome(new NR.Neat({ inputs: n - 2, outputs: 2, size: 1, rand: NR.rng(8) }).genomes[0]), now = NR.cityGenome(old);
    assert.ok(NR.validGenome(now, n));
    const x = [0.1, -0.3, 0.2, 0.4, 0.6, -0.2, 0.5, 0.7, 1];
    assert.deepEqual(Array.from(new NR.Net(now).run([...x, 0.9, 0.8])), Array.from(new NR.Net(old).run(x)));
    assert.equal(NR.cityGenome({ nodes: [], conns: [] }), null);
});

test("a tour stops at every sight once, waits for the passenger, and gets paid", () => {
    for (const q of city.sights) assert.ok(Math.hypot(q.at.x - q.x, q.at.y - q.y) < 95, q.name + " cannot be seen from its stop");
    const sim = new NR.CitySim({ city, seed: 6, cars: 20, people: 20 }), d = sim.player = sim.addDriver(null), seen = [];
    sim.startTour(d, 4);
    let paid = null, out = 0;
    for (let i = 0; i < 60 * 1500 && !paid; i++) {
        sim.step();
        if (d.job.state === "visit" && Math.abs(d.car.vf) > 1) out++;
        for (const e of sim.events.splice(0)) { if (e.type === "sight") seen.push(e.job.sight.id); if (e.type === "paid") paid = e.job; assert.notEqual(e.type, "left"); }
    }
    assert.ok(paid && paid.tour, "the tour never finished");
    assert.equal(new Set(seen).size, 4); assert.equal(seen.length, 4); assert.equal(out, 0);
    assert.ok(paid.fare > 18);
});

test("driving off during a visit leaves the passenger behind until the taxi returns", () => {
    const sim = new NR.CitySim({ city, seed: 6, cars: 0, people: 0 }), d = sim.player = sim.addDriver(null), got = [];
    sim.startTour(d, 1);
    for (let i = 0; i < 60 * 600 && !got.includes("sight"); i++) { sim.step(); got.push(...sim.events.splice(0).map(e => e.type)); }
    d.auto = false; d.input = { steer: 0, throttle: 0.5 };
    for (let i = 0; i < 60 * 8; i++) { sim.step(); got.push(...sim.events.splice(0).map(e => e.type)); }
    assert.ok(got.includes("left") && !got.includes("ready"));
    d.auto = true; d.go(d.job.at.lane, d.job.at.s);
    for (let i = 0; i < 60 * 600 && !got.includes("paid"); i++) { sim.step(); got.push(...sim.events.splice(0).map(e => e.type)); }
    assert.ok(got.indexOf("back") > 0 && got.indexOf("ready") > got.indexOf("back") && got.includes("paid"));
});

test("routes are the shortest there are, and stops never need a pointless lap of the block", () => {
    // Floyd-Warshall over lanes, as an independent check on plan().
    const n = city.lanes.length, D = city.lanes.map(() => new Float64Array(n).fill(Infinity));
    for (const l of city.lanes) for (const t of l.next) D[l.id][t.lane.id] = Math.min(D[l.id][t.lane.id], l.len + t.len);
    for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) if (D[i][k] < Infinity) for (let j = 0; j < n; j++) if (D[i][k] + D[k][j] < D[i][j]) D[i][j] = D[i][k] + D[k][j];
    let worst = 0;
    for (const a of city.lanes) for (const b of city.lanes) if (a !== b) worst = Math.max(worst, city.metres(city.plan(a, 0, b, 0), 0, 0) - D[a.id][b.id]);
    assert.ok(worst < 25, `${worst.toFixed(1)} m longer than needed`);

    const sim = new NR.CitySim({ city, seed: 12, cars: 0, people: 0 });
    let laps = 0;
    for (let i = 0; i < 300; i++) {
        const from = sim.rand.pick(city.kerbs.filter(l => !l.hill)), s = sim.rand.range(10, from.len - 20), at = sim.spot(from, s, 45, 260), p = from.at(s), q = at.lane.at(at.s);
        if (at.metres >= (Math.abs(p.x - q.x) + Math.abs(p.y - q.y)) * 1.25 + 60) laps++;
    }
    assert.ok(laps < 4, `${laps} of 300 stops need a lap`);   // from a few dead corners there is nothing better
});

test("without traffic lights cars take turns: no touching, no gridlock", () => {
    const town = new NR.City(7, { east: false }); town.setLights("off");
    assert.equal(town.nodes.filter(n => n.signal).length, 0);
    const sim = new NR.CitySim({ city: town, seed: 3 }), touched = new Set();
    let metres = 0;
    for (let i = 0; i < 60 * 180; i++) {
        sim.step();
        for (const c of sim.cars) metres += c.vf * NR.DT;
        if (i % 15 === 0) for (const a of sim.cars) for (const b of sim.cars) if (a.id < b.id && Math.abs(a.x - b.x) < 10 && Math.abs(a.y - b.y) < 10 && NR.boxHit(a, b, a.length, a.width, b.length, b.width)) touched.add(a.id + "/" + b.id);
    }
    assert.ok(touched.size <= 1, [...touched].join());
    assert.ok(metres / sim.cars.length / 180 > 5, "traffic is gridlocked");
    town.setLights("few"); const few = town.nodes.filter(n => n.signal).length; town.setLights("all");
    assert.ok(few > 2 && few < town.nodes.filter(n => n.signal).length / 3);
});

test("a closed street empties, is walled off, sends everyone round it and opens again", () => {
    const sim = new NR.CitySim({ city, seed: 9, cars: 60, people: 0 }), d = sim.player = sim.addDriver(null);
    for (let i = 0; i < 60; i++) sim.step();
    let q = null; for (let i = 0; i < 10 && !q; i++) q = sim.close("police");
    const lane = q.lane;
    assert.ok(q && sim.joined(sim.shut), "closing it cut the city in two");
    for (let i = 0; i < 60 * 39 && !q.ready; i++) sim.step();
    assert.ok(q.ready && sim.walls.length === 3);
    for (let i = 0; i < 60 * 30; i++) {
        sim.step();
        for (const c of sim.movers) { const dx = c.x - lane.x, dy = c.y - lane.y, s = dx * lane.ux + dy * lane.uy; assert.ok(!(s > 2 && s < lane.len - 2 && Math.abs(dy * lane.ux - dx * lane.uy + NR.CITY.lane) < 7), "a car is inside the closed street"); }
        for (const b of d.board) for (const at of [b.at, ...b.legs]) assert.ok(!sim.shut.has(at.lane.id), "a request leads into a closed street");
    }
    assert.ok(!d.route.pieces.slice(d.route.i).some(p => q.lanes.includes(p)));
    q.until = 0; for (let i = 0; i < 31; i++) sim.step();
    assert.ok(!sim.closures.length && !sim.shut.size && !sim.walls.length);
});

test("rides vary, pay by distance, and allow time by distance", () => {
    const sim = new NR.CitySim({ city, seed: 21, cars: 0, people: 0 }), d = sim.player = sim.addDriver(null), rides = Array.from({ length: 200 }, () => sim.newRide(d)), plain = rides.filter(r => r.kind === "plain").sort((a, b) => a.metres - b.metres);
    assert.deepEqual([...new Set(rides.map(r => r.kind))].sort(), Object.keys(NR.RIDE_KINDS).filter(k => NR.RIDE_KINDS[k].odds).sort());
    assert.ok(new Set(rides.map(r => r.legs[r.legs.length - 1].name)).size > 40, "always the same places");
    const a = plain[0], b = plain[plain.length - 1];
    assert.ok(b.metres > a.metres * 2 && b.par > a.par * 1.4 && b.fare > a.fare * 1.4);
    for (const r of rides) assert.ok(r.metres / r.par < 14, "nobody could get there in time legally");
    // The board offers three others, and one of them can be taken instead.
    for (let i = 0; i < 31; i++) sim.step();
    const was = d.job, next = d.board[1];
    assert.equal(d.board.length, 3); assert.ok(sim.take(d, 1));
    assert.equal(d.job, next); assert.equal(d.board[1], was); assert.equal(d.route.pieces[d.route.pieces.length - 1], next.at.lane);
    d.job.boarding = true; assert.equal(sim.take(d, 0), false);
});

test("the mountain road joins up, stays off the rocks, and the tunnel is covered", () => {
    const [climb] = city.roads, end = climb.pts[climb.pts.length - 1];
    assert.ok(city.summit.h > 80 && end.h === city.summit.h);
    for (let i = 1; i < climb.pts.length; i++) assert.ok((climb.pts[i].h - climb.pts[i - 1].h) / (climb.pts[i].s - climb.pts[i - 1].s) < 0.13, "too steep");
    for (const r of city.roads) for (const p of r.pts) {
        const inside = r.tunnel && p.s > r.tunnel[0] + 8 && p.s < r.tunnel[1] - 8, mouth = r.tunnel && !inside && p.s > r.tunnel[0] - 12 && p.s < r.tunnel[1] + 12;
        if (mouth || p.x < city.hillBox.x0 + 40) continue;
        const gap = city.terrain(p.x, p.y) - city.ground(p.x, p.y);
        assert.ok(inside ? gap > 8 : gap < 0 && gap > -1.5, `rock ${gap.toFixed(1)} m above the road ${Math.round(p.s)} m up`);
    }
    for (const n of city.lanes) for (const t of n.next) { const a = n.at(n.len), b = t.at(0), c = t.at(t.len), d = t.lane.at(0); assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.02 && Math.hypot(c.x - d.x, c.y - d.y) < 0.02); }
    for (const b of city.bridges) { assert.equal(city.ground(b.x0, b.y), 0); assert.ok(city.ground((b.x0 + b.x1) / 2, b.y) === b.high); }
});

test("a brain that never saw the mountain takes a passenger up it, and people ask for rides up there", () => {
    require("node:vm").runInThisContext(require("node:fs").readFileSync(require("node:path").join(__dirname, "../src/data/citybrains.js"), "utf8"));
    const sim = new NR.CitySim({ city, seed: 5, cars: 30, people: 20 }), d = sim.player = sim.addDriver(NR.cityGenome(NR.CITY_BRAINS.graduate.genome));
    let ride; do ride = sim.newRide(d); while (ride.kind !== "hill");
    assert.ok(ride.legs[0].lane.hill && !ride.at.lane.hill && /Hill station/.test(ride.legs[0].name) && ride.metres > 900);
    sim.offer(d, ride);
    let paid = null, walked = 0;
    for (let i = 0; i < 60 * 600 && !paid; i++) { sim.step(); walked = Math.max(walked, sim.riders.length); for (const e of sim.events.splice(0)) if (e.type === "paid") paid = e.job; }
    assert.ok(paid, "never got there"); assert.equal(d.stats.bumps, 0); assert.ok(walked, "nobody walked to the car");
    assert.ok(d.job.at.lane.hill, "the next passenger should be up here too");
    const kinds = new Set(Array.from({ length: 40 }, () => sim.newRide(d).kind)); assert.ok(kinds.has("down") && kinds.has("hop"));
});

test("people shout at a car that nearly hits them", () => {
    const sim = new NR.CitySim({ city, seed: 5, cars: 0, people: 1 }), d = sim.player = sim.addDriver(null), p = sim.people[0], c = d.car;
    d.auto = false;
    Object.assign(p, { x: c.x + Math.cos(c.a) * 1.5 - Math.sin(c.a) * 2, y: c.y + Math.sin(c.a) * 1.5 + Math.cos(c.a) * 2 }); c.vf = 9;
    sim.events.length = 0; sim.dodge(p, NR.DT); sim.dodge(p, NR.DT);
    assert.deepEqual(sim.events.map(e => e.type), ["shout"]); assert.equal(sim.events[0].person, p); assert.equal(d.stats.scares, 0);
});

test("height and slope of the mountain road never jump, so a car cannot rattle", () => {
    const l = city.lanes.find(q => q.hill && q.through && q.from === city.summit.node), tilt = (x, y, a) => Math.atan2(city.ground(x + Math.cos(a) * 1.6, y + Math.sin(a) * 1.6) - city.ground(x - Math.cos(a) * 1.6, y - Math.sin(a) * 1.6), 3.2);
    for (const off of [-1.5, 0, 1.5]) for (let s = 10, a, b; s < l.len - 10; s += 0.2) {
        const p = l.at(s), c = tilt(p.x - Math.sin(p.a) * off, p.y + Math.cos(p.a) * off, p.a);
        if (a !== undefined) assert.ok(Math.abs(c - 2 * b + a) < 0.002, `slope jumps ${s.toFixed(0)} m down`);
        a = b; b = c;
    }
});

test("the bridge only opens when it is empty, stops everyone at the gates, and closes again", () => {
    const sim = new NR.CitySim({ city, seed: 3, cars: 92, people: 40 }), q = sim.draw, d = sim.player = sim.addDriver(null), lane = city.lanes.find(l => l.gate && l.k === 0), seen = [];
    d.place(lane, lane.len / 2); sim.list(); d.auto = false; sim.roam(d, true); d.hold = 1e9;   // parked right on the opening part
    const run = (s, until) => { for (let i = 0; i < s * 60 && !(until && until()); i++) { sim.step(); if (q.angle > 0) assert.equal(sim.onBridge().length, 0, "somebody is on the open bridge"); for (const e of sim.events.splice(0)) if (/bridge|hurry/.test(e.type)) seen.push(e.phase || e.type); } };
    run(60); assert.equal(q.phase, "clear"); assert.ok(seen.includes("hurry")); assert.ok(sim.shipAt().y > q.y + 20, "the ship must wait");
    d.place(lane, 5); sim.list(); run(30, () => q.phase === "open"); assert.equal(q.phase, "open");
    assert.ok(sim.gateAhead(d.route, 2.25, 60) < 30); sim.look(d.car, d.route, d.seen); assert.equal(d.seen.why, "drawbridge");
    // Driving at the gate does not get you through.
    const c = d.car; c.x = q.gates[0] - 5; c.vx = 12; c.vf = 12; d.hold = 0; d.input = { steer: 0, throttle: 1 }; run(2); assert.ok(c.x < q.gates[0]);
    d.hold = 1e9; run(60, () => q.phase === "down"); assert.equal(q.phase, "down"); run(3); assert.equal(q.walls.length, 0); assert.equal(q.angle, 0);
    assert.equal(new NR.CitySim({ city, seed: 1, cars: 0, people: 0, school: true }).draw, null);
});

test("off duty nobody asks for a ride, and rides come back when wanted", () => {
    const sim = new NR.CitySim({ city, seed: 8, cars: 20, people: 10 }), d = sim.player = sim.addDriver(null); sim.hazards = true; sim.hazardAt = 0;
    sim.roam(d, true); for (let i = 0; i < 60 * 120; i++) sim.step();
    assert.equal(d.job, null); assert.deepEqual(d.board, []); assert.equal(d.stats.rides, 0); assert.ok(d.stats.metres > 300, "the autopilot should wander"); assert.ok(d.route.pieces.length - d.route.i >= 3);
    sim.roam(d, false); for (let i = 0; i < 31; i++) sim.step(); assert.ok(d.job); assert.equal(d.board.length, 3);
});

test("a person's taxi rolls to a stop, and the handbrake works alone, even against the throttle", () => {
    const go = input => { const sim = new NR.CitySim({ city, seed: 2, cars: 0, people: 0 }), d = sim.addDriver(null, false), l = city.lanes.find(q => q.hill && q.through); sim.roam(d, true); d.place(l, 200); const c = d.car; c.vf = 14; c.vx = Math.cos(c.a) * 14; c.vy = Math.sin(c.a) * 14; d.input = { steer: 0, ...input }; let t = 0; while (Math.abs(c.vf) > 0.1 && t < 20) { sim.step(); t += NR.DT; } return t; };
    const roll = go({ throttle: 0 }); assert.ok(roll > 4 && roll < 8, roll); assert.ok(go({ throttle: 0, handbrake: true }) < 1.5); assert.ok(go({ throttle: 0.6, handbrake: true }) < 1.5);
});

test("trees on the hill over the tunnel are not in the way inside it", () => {
    const t = city.tunnel, sim = new NR.CitySim({ city, seed: 1, cars: 0, people: 0 }), x = (t.x0 + t.x1) / 2; assert.ok(city.inTunnel(x, t.y + 2));
    sim.setPosts([[x, t.y + 2, 1], [t.x0 - 40, t.y + 2, 1]], []); assert.equal(sim.postsNear(x, t.y).length, 0); assert.equal(sim.postsNear(t.x0 - 40, t.y).length, 1);
});

test("trees stop a car; a lamp breaks, and a crew closes the road, mends it and leaves", () => {
    const l = city.kerbs.filter(q => !q.bent && !q.hill && q.twin && q.len > 80)[3], side = (s, o) => { const p = l.at(s); return [p.x - Math.sin(p.a) * o, p.y + Math.cos(p.a) * o]; };
    const make = cars => { const sim = new NR.CitySim({ city, seed: 5, cars, people: 0 }), d = sim.player = sim.addDriver(null, false); sim.roam(d, true); return [sim, d]; };
    const ram = (d, sim, s, o, v) => { d.place(l, s); sim.list(); const c = d.car, [x, y] = side(s, o); c.x = c.px = x; c.y = c.py = y; c.vf = v; c.vx = Math.cos(c.a) * v; c.vy = Math.sin(c.a) * v; d.input = { steer: 0, throttle: 0.5 }; };
    {
        const [sim, d] = make(0); sim.setPosts([[...side(45, 5.5), 0.8]], []); ram(d, sim, 35, 5.5, 12);
        for (let i = 0; i < 180; i++) sim.step();
        const c = d.car, s = (c.x - l.x) * l.ux + (c.y - l.y) * l.uy; assert.ok(s < 43.2, `went through the tree to ${s.toFixed(1)}`); assert.ok(d.stats.bumps >= 1);
    }
    {
        const [sim, d] = make(0), kinds = []; sim.setPosts([], [], [side(45, 5.65)]); ram(d, sim, 35, 5.65, 12);   // a road sign stops it too, and does not break
        for (let i = 0; i < 180; i++) { sim.step(); for (const e of sim.events.splice(0)) if (e.type === "bump") kinds.push(e.kind); }
        const c = d.car, s = (c.x - l.x) * l.ux + (c.y - l.y) * l.uy; assert.ok(s < 43.2, `went through the sign to ${s.toFixed(1)}`); assert.ok(kinds.includes("sign"), kinds.join());
    }
    const [sim, d] = make(60), seen = [], lamp = [...side(45, 5.5), l.a]; sim.setPosts([], [lamp]);
    ram(d, sim, 40, 5.5, 1.5); d.input.throttle = 0; for (let i = 0; i < 120; i++) sim.step(); assert.equal(sim.lamps[0].down, 0, "a nudge must not break it");
    ram(d, sim, 35, 5.5, 12); for (let i = 0; i < 60; i++) sim.step(); assert.ok(sim.lamps[0].down > 0); assert.ok(d.car.vf > 2, "the car breaks through"); d.input = { steer: 0, throttle: 0, handbrake: true };
    let shut = 0, t0 = sim.time;
    for (let i = 0; i < 60 * 200 && !(sim.lamps[0].down === 0 && !sim.crews.length); i++) {
        sim.step(); const q = sim.crews[0]; for (const e of sim.events.splice(0)) seen.push(e.type);
        if (q && q.walls.length) { shut += NR.DT; assert.ok(!sim.cars.some(c => sim.inZone(q, c, -2)), "a car is driving through the works"); }
    }
    assert.equal(sim.lamps[0].down, 0); assert.equal(sim.crews.length, 0); assert.ok(seen.includes("works") && seen.includes("fixed")); assert.ok(shut > 15 && shut < 30, shut); assert.ok(sim.time - t0 < 200, sim.time - t0);
});

test("every street lamp in town can be reached by a crew, even with traffic about", () => {
    const sim = new NR.CitySim({ city, seed: 6, cars: 60, people: 0 }), lamps = [];
    for (const l of city.lanes) for (const s of [12, l.len / 2, l.len - 7]) { const p = l.at(s); lamps.push([p.x - Math.sin(p.a) * 5.5, p.y + Math.cos(p.a) * 5.5, p.a]); }
    sim.setPosts([], lamps); for (const [i, p] of sim.lamps.entries()) if (i % 23 === 0) p.down = 0.01;
    const all = sim.lamps.filter(p => p.down).length; for (let i = 0; i < 60 * 60 * 25 && sim.lamps.some(p => p.down); i++) sim.step();
    assert.deepEqual(sim.lamps.filter(p => p.down).map(p => p.i), [], `of ${all}`);
});

/** A live city with a person at the wheel, and their taxi about to hit `o` at v metres a second, `turn` away from the way it faces. */
const aim = (sim, d, o, v, turn, back = 5.3) => { const a = o.a + turn; Object.assign(d.car, { x: o.x - Math.cos(a) * back, y: o.y - Math.sin(a) * back, a, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vf: v }); };
const live = (cars, people, seed = 3) => { const sim = new NR.CitySim({ city: new NR.City(), seed, cars, people }), d = sim.player = sim.addDriver(null, false); sim.real = true; sim.roam(d, true); for (let i = 0; i < 400; i++) sim.step(); sim.events.length = 0; return [sim, d]; };

/** A quiet stretch of road with a car on it, and the taxi about to hit it. */
const lone = sim => sim.cars.find(c => c.type === 0 && c.route.piece.from && !c.route.piece.hill && !c.route.piece.gate && c.route.s > 15 && c.route.s < c.route.piece.len - 15 && !sim.movers.some(q => q !== c && Math.hypot(q.x - c.x, q.y - c.y) < 14));
const until = (sim, seconds, over, each = () => {}) => { const seen = []; for (let i = 0; i < 60 * seconds && !over(); i++) { sim.step(); each(); for (const e of sim.events.splice(0)) seen.push(e.type + (e.kind ? ":" + e.kind : "")); } return seen; };

test("a hard crash: the person inside goes to hospital, then the crane rights the car; if it burns the fire engine comes first and the wreck is taken away", () => {
    let burnt = 0, righted = 0;
    for (let seed = 1; seed < 9 && !(burnt && righted); seed++) {
        const [sim, d] = live(40, 120, seed), o = lone(sim); if (!o) continue; let top = 0, roll = 0;
        aim(sim, d, o, 28, Math.PI / 2); const x = o.x, y = o.y; for (let i = 0; i < 12; i++) sim.step();
        assert.ok(o.wreck && o.alarm > 0, "no alarm"); assert.ok(Math.hypot(o.vx, o.vy) > 6, "the other car stopped dead"); assert.ok(Math.hypot(d.car.vx, d.car.vy) > 4, "the taxi stopped dead");
        const seen = until(sim, 500, () => !sim.wrecks.length && !sim.rescues.length, () => { if (o.wreck && !o.wreck.held) { top = Math.max(top, Math.hypot(o.x - x, o.y - y)); roll = Math.max(roll, Math.abs(o.wreck.roll)); } });
        const at = t => seen.indexOf(t); assert.ok(top > 4 && roll > 1.4, `only moved ${top.toFixed(1)} m and rolled ${roll.toFixed(1)}`);
        assert.ok(at("help:ambulance") >= 0 && at("saved") > at("help:ambulance") && at("hoist") > at("saved"), seen.join()); assert.ok(!o.wreck && sim.cars.includes(o) && !sim.fallen.length);
        if (at("blaze") < 0) { righted++; assert.ok(at("righted") > at("hoist")); } else if (o.x !== undefined) { assert.ok(at("help:engine") < at("help:ambulance") && at("doused") > 0, seen.join()); if (at("loaded") > 0) { burnt++; assert.ok(Math.hypot(o.x - x, o.y - y) > 100); } }
        const s = o.route.s; Object.assign(d.car, { x: -370, y: -255, vx: 0, vy: 0 }); until(sim, 60, () => o.route.s !== s); assert.ok(o.route.s !== s, "it never drove on");
    }
    assert.ok(burnt && righted, `${burnt} burnt, ${righted} righted`);
});

test("cars are heavy: at town speed a hit only shunts them, and it takes a very hard one to roll them", () => {
    const hit = (kmh, turn) => { let far = 0, rolled = 0, help = 0, n = 0; for (let seed = 1; seed < 7; seed++) {
        const [sim, d] = live(40, 120, seed), o = lone(sim); if (!o) continue; o.vf = 0; aim(sim, d, o, kmh / 3.6, turn); const x = o.x, y = o.y; let m = 0, r = 0;
        const seen = until(sim, 9, () => false, () => { if (o.wreck) { r = Math.max(r, Math.abs(o.wreck.roll)); m = Math.hypot(o.x - x, o.y - y); } }); n++; far = Math.max(far, m); rolled += r > 1.5; help += seen.some(t => /help/.test(t)); } return { far, rolled, help, n }; };
    for (const turn of [0, Math.PI / 2]) { const q = hit(50, turn); assert.ok(q.n > 2 && !q.rolled && !q.help && q.far < 5.5, JSON.stringify(q)); }
    assert.equal(hit(80, 0).rolled, 0); assert.ok(hit(105, Math.PI / 2).rolled > 0);
});

test("a big pile-up gets more help than a small one, all of it at once, and a small bump gets none", () => {
    const most = (n, harm) => {
        const [sim] = live(30, 200, 2), cars = sim.cars.filter(c => c.type !== 2).slice(0, n), l = sim.city.lanes.find(q => !q.gate && !q.hill && q.len > 90 && q.twin && q.x > -300 && q.x < 200), out = {};
        Object.assign(sim.player.car, { x: -370, y: -255, vx: 0, vy: 0, vf: 0 });
        cars.forEach((c, i) => { const p = l.at(34 + i * 6.2); Object.assign(c, { x: p.x, y: p.y, a: p.a + 1.2, px: p.x, py: p.y, pa: p.a }); sim.loosen(c); Object.assign(c.wreck, { roll: harm ? Math.PI : 0, harm, bad: harm > 0 }); c.vx = c.vy = 0; });
        const seen = until(sim, 900, () => !sim.wrecks.length && !sim.rescues.length, () => { for (const k of ["crane", "ambulance"]) out[k] = Math.max(out[k] || 0, sim.rescues.filter(q => q.kind === k && q.phase !== "leave").length); });
        assert.equal(sim.wrecks.length + sim.fallen.length, 0, "not cleared"); return { ...out, sent: seen.filter(t => t === "help:crane").length, alarm: seen.includes("alarm") };
    };
    const one = most(1, 12), six = most(6, 12); assert.equal(one.crane, 1); assert.equal(one.ambulance, 1); assert.ok(six.crane >= 2 && six.ambulance >= 2, JSON.stringify(six)); assert.ok(six.sent <= 5, `${six.sent} cranes were called`);
    const [sim, d] = live(40, 60, 3), o = lone(sim); aim(sim, d, o, o.vf + 4.5, 0, 4.9); const seen = until(sim, 12, () => false); assert.ok(seen.includes("wreck") && !(o.alarm > 0)); assert.ok(!seen.some(t => /help/.test(t)), seen.join());
});

test("at very high speed cars tumble and slide on; the player's taxi rolls too, and always ends on its wheels with nobody sent for it", () => {
    let rolled = 0, far = 0, n = 0;
    for (const [kmh, turn] of [[130, 0], [120, Math.PI], [150, 0.3]]) for (let seed = 1; seed < 5; seed++) {
        const [sim, d] = live(40, 60, seed), o = lone(sim); if (!o) continue; aim(sim, d, o, kmh / 3.6, turn); const x = o.x, y = o.y; let r = 0, m = 0, mine = 0;
        until(sim, 16, () => false, () => { if (o.wreck && !o.wreck.held) { r = Math.max(r, Math.abs(o.wreck.roll)); m = Math.max(m, Math.hypot(o.x - x, o.y - y)); } const w = d.car.wreck; if (w) { mine = Math.max(mine, Math.abs(w.roll)); assert.ok(w.own && !w.held && !w.who && !w.fire); } });
        n++; rolled += r > 3; far += m; if (mine) { assert.ok(mine > 6, "it did not go all the way round"); assert.ok(!d.car.wreck, "still on its side"); } assert.ok(!sim.rescues.some(q => q.at === d.car));
    }
    assert.ok(n > 5 && rolled > n / 2 && far / n > 18, `${rolled} of ${n} rolled, ${(far / n).toFixed(1)} m`);
});

test("help comes from its own station and goes back there, and nothing jumps or vanishes on the way", () => {
    const [sim, d] = live(70, 120, 4), D = sim.city.depot, o = lone(sim), out = new Set(); assert.equal(sim.fleet.length, 13); assert.deepEqual(D.houses.map(h => h.id), ["fire", "hospital", "police", "maintenance"]);
    for (const b of D.bays) for (const way of [D.out(b), D.home(b)]) for (let i = 1; i < way.length; i++) { const e = way[i - 1].at(way[i - 1].len), s = way[i].at(0); assert.ok(Math.hypot(e.x - s.x, e.y - s.y) < 0.01 && Math.abs(NR.wrapAngle(e.a - s.a)) < 0.01, "a gap in the yard's road"); }
    sim.loosen(o); Object.assign(o.wreck, { roll: Math.PI, harm: 14, bad: true }); o.vx = o.vy = 0; Object.assign(d.car, { x: o.x + 25, y: o.y, vx: 0, vy: 0, vf: 0 }); const last = sim.fleet.map(u => [u.car.x, u.car.y]);
    until(sim, 700, () => !sim.wrecks.length && !sim.rescues.length && out.size > 2, () => sim.fleet.forEach((u, i) => { const m = Math.hypot(u.car.x - last[i][0], u.car.y - last[i][1]); assert.ok(m < 1, `${u.kind} jumped ${m.toFixed(1)} m`); last[i] = [u.car.x, u.car.y]; if (u.q) out.add(u.kind); }));
    assert.ok(out.has("ambulance") && out.has("police") && out.has("crane"), [...out].join()); assert.ok(sim.fleet.every(u => !u.q && u.car.x === u.bay.x && u.car.y === u.bay.y), "not everybody is home");
    assert.equal(new NR.CitySim({ city: new NR.City(7, { east: false }), seed: 1, cars: 5, people: 5, school: true }).fleet, null);
});

test("who blocks the opening bridge is warned three times, ten to fifteen seconds apart, and then arrested; who leaves in time is not", () => {
    for (const leaves of [false, true]) {
        const [sim, d] = live(40, 40, 5), q = sim.draw, lane = sim.city.lanes.find(l => l.gate && l.k === 0), told = []; q.ship.s = q.holds[0] - 60; d.place(lane, lane.len / 2); sim.list(); d.input = { steer: 0, throttle: 0, handbrake: true }; let caught = false;
        for (let i = 0; i < 60 * 200 && !caught; i++) { sim.step(); for (const e of sim.events.splice(0)) { if (e.type === "hurry") told.push(sim.time); if (e.type === "arrest") caught = true; } if (leaves && sim.rescues.some(r => r.arrest) && d.lane.gate) { d.place(sim.city.lanes[40], 20); sim.list(); } }
        assert.equal(told.length, 3); assert.ok(told.slice(1).every((t, i) => t - told[i] >= 10 && t - told[i] <= 15)); assert.equal(caught, !leaves);
        if (caught) { const p = sim.city.depot.houses.find(h => h.id === "police"); assert.ok(Math.hypot(d.car.x - p.x, d.car.y - p.y) < 60 && !d.car.wreck); }
    }
});

test("a receipt says in a proper sentence what cost stars", () => {
    assert.equal(NR.rideNote(5, []), "Nothing to complain about. Perfect ride!"); assert.equal(NR.rideNote(4, ["running a red light"]), "You lost 1 star for running a red light.");
    assert.equal(NR.rideNote(2, ["bumping into something", "scaring someone", "taking too long"]), "You lost 3 stars for bumping into something, scaring someone and taking too long.");
});

test("with the help switched off nobody comes, and the scene is put right once the player is far away", () => {
    const [sim, d] = live(40, 120, 3), o = lone(sim); sim.setHelp(false); aim(sim, d, o, 20, Math.PI / 2); for (let i = 0; i < 200; i++) sim.step();
    d.car.vx = d.car.vy = 0; const seen = until(sim, 60, () => false); assert.ok(o.wreck, "put right while the player was looking"); assert.ok(!seen.some(t => /help|hoist|medics/.test(t)) && !sim.rescues.length);
    Object.assign(d.car, { x: o.x > 0 ? -370 : 300, y: -255, vx: 0, vy: 0 }); until(sim, 3, () => false); assert.ok(!o.wreck && !sim.wrecks.length && !sim.fallen.length);
});

test("a car that has crashed or been replaced does not keep its turn at a junction", () => {
    const [sim] = live(0, 0); sim.city.setLights("off"); const n = sim.city.nodes.find(q => !q.signal && q.ways > 2 && !q.wild), gone = { x: n.x, y: n.y, a: 0, length: 4.3, vf: 0 }, l = sim.city.lanes.find(q => q.to === n && q.next.length > 1), turn = l.next[0];
    sim.claims.set(n.id, [{ c: gone, ok: true, still: 0, turn: sim.city.lanes.filter(q => q.to === n && q !== l).flatMap(q => q.next).find(t => sim.city.clash(turn, t)), seen: -99 }]);
    assert.ok(sim.mayEnter({ x: l.x, y: l.y, a: 0, length: 4.3, vf: 0 }, n, turn, 2, { who: null, gap: 40 }));
});

test("people walk round cars, not through them", () => {
    const [sim, d] = live(60, 260, 5), o = lone(sim); let through = 0, all = 0; aim(sim, d, o, 18, Math.PI / 2);
    const over = (p, c) => sim.city.over(c, p.x, p.y, -0.15), still = c => Math.hypot(c.x - c.px, c.y - c.py) < 1e-3;
    until(sim, 90, () => false, () => { if (sim.tick % 10) return; const cars = sim.movers.filter(still); for (const p of sim.people) { if (p.hurt) continue; all++; if (p.scared <= 0 && (cars.some(c => Math.abs(c.x - p.x) < 6 && over(p, c)) || p.watch && sim.city.parkedNear(p.x, p.y).some(c => over(p, c)))) through++; } });
    assert.ok(through < all * 2e-4, `${through} of ${all}`);
    // A taxi left standing on the pavement: somebody comes along and goes round it.
    const p = sim.people.find(q => !q.hurt && !q.watch && !q.wait && q.go.arm < 0 && q.len > 50 && q.t < 0.5), x = p.x + Math.cos(p.a) * 8, y = p.y + Math.sin(p.a) * 8; Object.assign(d.car, { x, y, a: p.a + 0.4, vx: 0, vy: 0, vf: 0 });
    let inside = 0, round = false; const n = p.go; until(sim, 25, () => p.go !== n, () => { Object.assign(d.car, { x, y, vx: 0, vy: 0 }); if (over(p, d.car)) inside++; round = round || !!p.detour; }); assert.ok(round, "no way round"); assert.equal(inside, 0);
});

test("a parked car that is hit goes back to its place, and nothing is lost from the kerb", () => {
    const [sim, d] = live(0, 0), all = () => [...sim.city.hash.values()].flat(), n = all().length, o = all().find(c => !sim.city.locate(c.x, c.y, c.a).lane.hill && Math.abs(c.x) < 250), at = [o.x, o.y];
    aim(sim, d, o, 14, 0.5); for (let i = 0; i < 10; i++) sim.step(); assert.ok(o.wreck && sim.loose.includes(o)); assert.equal(all().length, n - sim.loose.length);
    aim(sim, d, { x: 0, y: 0, a: 0 }, 0, 0); d.car.x = -370; d.car.y = -255;
    for (let i = 0; i < 60 * 240 && sim.loose.length; i++) sim.step(); assert.equal(all().length, n); assert.ok(Math.hypot(o.x - at[0], o.y - at[1]) < 5.1);
});

test("somebody hit at speed is thrown, draws a crowd and is taken to hospital; at low speed they only jump and shout", () => {
    for (const v of [5, 15]) {
        const [sim, d] = live(10, 260), p = sim.people.find(q => q.go.arm < 0 && !q.wait && q.t > 0.35 && q.t < 0.6 && Math.abs(q.x) < 250 && q.len > 60), seen = new Set(), was = [p.x, p.y]; let crowd = 0;
        aim(sim, d, p, v, 0, 5); for (let i = 0; i < 60; i++) { sim.step(); for (const e of sim.events.splice(0)) if (e.who === d) seen.add(e.type); }
        if (v < NR.HURT) { assert.ok(!p.hurt && seen.has("scare") && !seen.has("struck")); continue; }
        assert.ok(p.hurt && seen.has("struck")); assert.ok(Math.hypot(p.x - was[0], p.y - was[1]) > 3);
        for (let i = 0; i < 60 * 160 && (sim.fallen.length || sim.rescues.length || sim.people.some(q => q.watch)); i++) { sim.step(); crowd = Math.max(crowd, sim.people.filter(q => q.watch && q.watch.here).length); for (const e of sim.events.splice(0)) seen.add(e.type); }
        assert.ok(crowd >= 3, `only ${crowd} came to look`); assert.ok(seen.has("medics") && seen.has("saved")); assert.ok(!p.hurt && sim.people.every(q => !q.watch && !q.hurt)); assert.equal(sim.fallen.length, 0);
    }
});

test("lessons and exams never see any of it", () => {
    const sim = new NR.CitySim({ city, seed: 3, cars: 40, people: 60 }), d = sim.addDriver(null, false); for (let i = 0; i < 100; i++) sim.step();
    const o = sim.cars.find(c => c.route.piece.from), p = sim.people.find(q => !q.wait); aim(sim, d, o, 20, 1.5); for (let i = 0; i < 20; i++) sim.step(); aim(sim, d, p, 20, 0); for (let i = 0; i < 20; i++) sim.step();
    assert.equal(sim.wrecks.length + sim.loose.length + sim.fallen.length + sim.rescues.length, 0); assert.ok(d.stats.bumps >= 1);
});

test("the driver can walk, but not through walls, into the water or out of a moving car", () => {
    const sim = new NR.CitySim({ city, seed: 2, cars: 0, people: 0 }), d = sim.player = sim.addDriver(null, false), l = city.kerbs.find(q => q.name === "Riverside Ave" && q.k === 3);
    sim.roam(d, true); d.place(l, 30); d.car.vf = 9; assert.equal(sim.stepOut(d), false); d.car.vf = 0; assert.ok(sim.stepOut(d));
    const w = sim.walker, x = d.car.x; for (const yaw of [Math.PI, 0]) { w.yaw = w.a = yaw; w.go = 1; w.run = true; for (let i = 0; i < 60 * 20; i++) sim.step(); assert.ok(w.x > city.river.x1 && w.x < city.kerb.x1 + 1, `walked off to ${w.x.toFixed(0)}`); }
    assert.ok(Math.abs(d.car.x - x) < 0.5, "the taxi waits"); assert.equal(sim.stepIn(), false); assert.ok(sim.stepIn(true)); assert.equal(sim.walker, null); assert.equal(d.out, false);
});

// ── Page code that needs no page ────────────────────────────────────────────
const { readFileSync } = require("node:fs"), { join } = require("node:path"), run = f => require("node:vm").runInThisContext(readFileSync(join(__dirname, "../src/ui", f), "utf8"), { filename: f });

test("the engine note follows speed: low at a crawl, never jumping between gears", () => {
    run("audio.js");
    let gear = 1, hz = 0, peak = 0;
    for (let v = 0; v <= 60; v += 0.1) { const n = NR.engineNote(v, 1, false, gear); gear = n.gear; assert.ok(n.hz > peak - 22, `drops too far at ${v.toFixed(1)} m/s`); peak = Math.max(peak, n.hz); hz = n.hz; }
    const crawl = NR.engineNote(2, 1), top = NR.engineNote(56, 1);
    assert.ok(crawl.hz < top.hz * 0.35 && crawl.cutoff < top.cutoff * 0.35 && crawl.gain < top.gain * 0.65);
    assert.equal(NR.engineNote(11.5, 0, false, 2).gear, 2); assert.equal(NR.engineNote(11.5, 0, false, 1).gear, 1);
});

/** A pretend localStorage. */
const shelf = (all = {}) => ({ all, get: (k, f = null) => all[k] === undefined ? f : JSON.parse(all[k]), set: (k, v) => { all[k] = JSON.stringify(v); } });

/** Loads the vault, with or without achievements, which bring in money of their own. */
const bank = awards => { run("honours.js"); if (!awards) NR.AWARDS = []; run("vault.js"); };

test("the signature is real SHA-256", () => {
    bank(false);
    const { createHash } = require("node:crypto");
    for (const t of ["", "abc", "x".repeat(55), "y".repeat(56), "z".repeat(64), "naïve €".repeat(40)]) assert.equal(NR.sha256(t), createHash("sha256").update(t).digest("hex"));
});

test("the vault pays, sells and remembers", () => {
    bank(false); const s = shelf(); let t = 0; const v = new NR.Vault(s, { now: () => t });
    assert.equal(v.cash, 0); t = 900; assert.equal(v.ride(1500, 4.5), 1500);
    assert.ok(v.buy("snow")); assert.equal(v.buy("snow"), false); assert.equal(v.buy("fire"), false); assert.equal(v.buy("nope"), false);
    assert.equal(v.cash, 500); assert.equal(v.book.on.weather, "snow");
    v.wear("snow", false); assert.equal(v.book.on.weather, undefined); v.wear("fire", true); assert.equal(v.book.on.exhaust, undefined);
    assert.equal(v.find("monster"), 100); assert.equal(v.find("monster"), 0); assert.equal(v.find("toString"), 0); assert.ok(v.see("clock")); assert.ok(!v.see("clock"));
    const again = new NR.Vault(s); assert.deepEqual(again.book, v.book); assert.equal(again.restored, false);
});

test("money cannot be edited in", () => {
    bank(false);
    const s = shelf(); let t = 0; const v = new NR.Vault(s, { now: () => t }); t = 100; v.ride(200, 5);
    const honest = s.all["city.career"];
    const rich = JSON.parse(honest); rich.d = rich.d.replace('"earned":200', '"earned":999999');
    const attacks = [JSON.stringify(rich), '{"earned":1e9,"rides":5}', '"x"', "null", JSON.stringify({ d: rich.d, s: "0".repeat(64) }), JSON.stringify({ ...JSON.parse(honest), d: undefined })];
    for (const bad of attacks) { s.all["city.career"] = bad; const w = new NR.Vault(s); assert.equal(w.cash, 200, bad); assert.equal(w.restored, bad !== "null", bad); }
    for (const bad of attacks) { s.all["city.career"] = s.all["city.career2"] = bad; const w = new NR.Vault(s); assert.equal(w.cash, 0, bad); s.all["city.career"] = s.all["city.career2"] = honest; }
    s.all["city.career"] = attacks[0]; v.sync(); assert.equal(v.cash, 200); assert.equal(s.all["city.career"], honest);
    // Someone else's save does not work here, and neither does changing what the vault hands out.
    const other = shelf({ "city.career": honest }); assert.equal(new NR.Vault(other).cash, 0);
    v.book.earned = 1e9; v.book.owned.push("gold"); assert.equal(v.cash, 200); assert.ok(!v.book.owned.length); assert.throws(() => { "use strict"; NR.SHOP[0].price = 0; });
    // Calling it directly pays no faster than driving would.
    let got = 0; for (let i = 0; i < 100; i++) got += v.ride(1e9, 5); assert.ok(got < 200, got);
    for (const bad of [NaN, -5, Infinity, "9", null]) assert.equal(v.ride(bad, NaN), 0);
});

test("achievements are counted, paid once, and cannot be noted at will", () => {
    bank(true); const ids = NR.AWARDS.map(q => q.id); assert.equal(new Set(ids).size, ids.length); assert.equal(new Set(NR.AWARDS.map(q => q.name)).size, ids.length);
    for (const q of NR.AWARDS) assert.ok(q.goal > 0 && q.pay > 0 && q.line && q.how, q.id);
    const s = shelf(); let t = 0; const v = new NR.Vault(s, { now: () => t }), won = () => v.news().map(q => q.id).sort();
    t = 100; const got = v.ride(20, 5, { hand: true, clean: true }); assert.equal(got, 20); assert.deepEqual(won(), ["firstride", "five1"]); assert.equal(v.cash, 20 + 25 + 25); assert.deepEqual(won(), []);
    for (let i = 0; i < 4; i++) { t += 100; v.ride(10, 5, { hand: true, clean: true }); } assert.deepEqual(won(), ["run5"]);
    v.ride(5, 4); v.ride(5, 5); assert.equal(v.book.runs.five, 1, "a worse ride ends the run"); assert.equal(v.book.tally.run5, 5);
    for (const b of ["b0", "b1", "b1", "b2"]) v.note("bridge", b); assert.deepEqual(won(), []); v.note("bridge", "b3"); assert.deepEqual(won(), ["bridges"]);
    const cash = v.cash; for (const [k, n] of [["rides", 1e6], ["earned", 1e9], ["nope", 5], ["__proto__", 5], ["lamps", -3], ["lamps", NaN], ["lamps", "9"], ["bridge", 4]]) v.note(k, n); assert.equal(v.cash, cash);
    assert.equal(v.snap("wheel"), 60); assert.deepEqual(won(), ["earn500", "photo1"]); assert.equal(v.snap("wheel"), 0); assert.equal(v.snap("toString"), 0); assert.equal(v.snap("summit"), 200);
    v.note("walked", 400); v.tidy(); const again = new NR.Vault(s); assert.deepEqual(again.book, v.book); assert.deepEqual(again.news(), []); assert.equal(again.progress().filter(a => a.got).length, v.book.got.length);
    // The dearest thing in the garage is the mountain.
    assert.equal(NR.SHOP.reduce((a, b) => a.price > b.price ? a : b).id, "lumen");
    bank(false);
});

test("a save from before signing is taken over once, and only where that is allowed", () => {
    bank(false);
    const old = JSON.stringify({ earned: 2500, spent: 1000, rides: 3, stars: 14, seen: ["clock"], owned: ["snow", "<img>"], on: { weather: "snow", exhaust: "gold" } });
    const s = shelf({ "city.career": old }), v = new NR.Vault(s, { old: true });
    assert.equal(v.cash, 1500); assert.deepEqual(v.book.owned, ["snow"]); assert.deepEqual(v.book.on, { weather: "snow" }); assert.equal(v.restored, false);
    s.all["city.career"] = JSON.stringify({ earned: 9e6 }); assert.equal(new NR.Vault(s, { old: true }).cash, 1500);
    assert.equal(new NR.Vault(shelf({ "city.career": old })).cash, 0);
});

test("only real Spotify and YouTube links become players", () => {
    run("radio.js");
    const id = "37i9dQZF1DXcBWIGoYBM5M";
    assert.equal(NR.spotifyEmbed(`https://open.spotify.com/playlist/${id}?si=abc`), `https://open.spotify.com/embed/playlist/${id}?theme=0`);
    assert.equal(NR.youtubeEmbed("https://music.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI"), "https://www.youtube-nocookie.com/embed/videoseries?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI&autoplay=1");
    assert.equal(NR.youtubeEmbed("https://youtu.be/dQw4w9WgXcQ?t=3"), "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1");
    for (const bad of ["javascript:alert(1)//youtube.com/?list=PLFgquLnL59al", "https://evil.com/?u=youtube.com/watch?v=dQw4w9WgXcQ", "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ", 'https://youtube.com/watch?v="><script>a', "lofi beats"]) assert.equal(NR.youtubeEmbed(bad), null, bad);
    assert.ok(NR.spotifySample({ type: "playback_update", payload: { duration: 14887 } })); assert.ok(!NR.spotifySample({ type: "playback_update", payload: { duration: 187000 } })); assert.ok(!NR.spotifySample("x"));
});

test("a fine takes at most $500 and never more than there is", () => {
    bank(false); const s = shelf(); let t = 0; const v = new NR.Vault(s, { now: () => t }); t = 900;
    assert.equal(v.fine(100), 0); v.ride(250, 4); for (let i = 0; i < 4; i++) { t += 900; v.ride(250, 4); } const had = v.cash; assert.ok(had > 600, had);
    assert.equal(v.fine(1e9), 500); assert.equal(v.cash, had - 500); assert.equal(v.fine(-50), 0); assert.equal(v.fine(NaN), 0); assert.equal(v.cash, had - 500);
    while (v.cash > 0) v.fine(100); assert.equal(v.cash, 0);
    assert.equal(new NR.Vault(s).cash, 0);
});

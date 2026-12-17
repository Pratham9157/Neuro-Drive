"use strict";
const test = require("node:test"), assert = require("node:assert"), NR = require("../tools/load-core.js");

const city = new NR.City(7), L = city.cableway(), q = L.q;
/** A sim with a taxi and its driver on foot at (x, y) from the station. Cars are left out: only the cable car matters here. */
function make(x, y) {
    const sim = new NR.CitySim({ city, seed: 5, cars: 0, people: 0 }), d = { car: { x: q.x + 14, y: q.y, a: 0, length: 4, width: 2 }, hold: 0 };
    sim.walker = { d, x: q.x + x, y: q.y + y, px: 0, py: 0, a: Math.PI, yaw: Math.PI, vf: 0, walk: 0, foot: true, go: 0, turn: 0, run: false };
    return sim;
}
const run = (sim, seconds, until) => { for (let t = 0; t < seconds; t += NR.DT) { sim.stepWalker(); sim.stepCable(); if (until && until()) return t; } return Infinity; };
/** Runs until exactly n people wait, all standing in their places. */
const fill = (sim, n) => { const w = sim.walker; sim.cable.want = n; run(sim, 200, () => { sim.cable.next = Infinity; sim.cable.want = n; return sim.cable.line.length === n && sim.cable.line.every((p, i) => Math.hypot(p.x - sim.spotInLine(i).x, p.y - sim.spotInLine(i).y) < 0.2); }); assert.equal(sim.cable.line.length, n); const s = sim.spotInLine(n); w.x = s.x + 0.5; w.y = s.y; };

test("no cabin touches the mountain, the houses or the river", () => {
    for (let t = 0; t < L.lap; t += 0.05) {
        const p = L.place(t), out = p.x < q.x - 9.5;
        for (const f of [-1.5, 0, 1.5]) for (const s of [-1.1, 1.1]) assert.ok(p.h > city.terrain(p.x + f, p.y + s) + (out ? 0.5 : 0.1), `at ${p.x}`);
        if (p.x > 500 && p.x < 546) assert.ok(p.h > 25);
        assert.ok(p.h > 4 && p.x > city.river.x0 + 5);
    }
});

test("cabins keep their distance and come round often", () => {
    const sim = make(60, 0), c = sim.cable.cabins;
    for (let i = 0; i < 600; i++) { sim.stepCable(); if (i % 50 === 0) c.forEach((a, j) => { const b = c[(j + 1) % c.length]; assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 3.4, `${a.i} ${Math.hypot(a.x - b.x, a.y - b.y)}`); }); }
    assert.ok(L.lap / c.length < 9);
});

test("between one and five people wait, and everyone rides the whole round", () => {
    const sim = make(60, 0), Q = sim.cable, seen = new Set(); let t = 0, few = 0, ticks = 0;
    run(sim, 900, () => { t += NR.DT; ticks++; assert.ok(Q.line.length <= 5); if (!Q.line.length) few++; seen.add(Q.line.length); for (const p of Q.folk) if (p.state === "ride") assert.ok(Math.hypot(p.x - p.cabin.x, p.y - p.cabin.y) < 1.4); for (const c of Q.cabins) { assert.ok(c.in.length <= 4); assert.equal(new Set(c.in.map(p => p.seat)).size, c.in.length); } });
    assert.ok(few / ticks < 0.03, `nobody there ${few / ticks}`); assert.ok(seen.size >= 4, [...seen].join());
});

test("a player behind five people is aboard within 20 seconds, and gets out where they got in", () => {
    for (let k = 0; k < 4; k++) {
        const sim = make(8, -4.75), Q = sim.cable, w = sim.walker; run(sim, k * 2.3); fill(sim, 5); assert.ok(sim.cableSpot()); sim.joinCable();
        assert.equal(Q.line.indexOf(w), 5); assert.ok(run(sim, 60, () => w.cabin) < 20);
        let far = 0; run(sim, 130, () => { far = Math.max(far, q.x - w.x); return !w.cabin; }); assert.ok(far > 240);
        run(sim, 5, () => !w.leaving); assert.ok(Math.hypot(w.x - L.exit.x, w.y - L.exit.y) < 0.3); assert.equal(sim.events.filter(e => /pushin|unqueue/.test(e.type)).length, 0);
    }
});

test("skipping the line makes the others angry, once, and gets the next cabin", () => {
    const sim = make(-1, -5.6), w = sim.walker, Q = sim.cable; fill(sim, 4); w.x = q.x - 0.5; w.y = q.y - 5.7; const said = () => sim.events.filter(e => e.type === "pushin");
    assert.ok(sim.joinCable(true)); run(sim, 3, () => !w.skip); assert.equal(Q.line[0], w); assert.equal(said().length, 1); assert.equal(said()[0].people.length, 4);
    assert.equal(sim.joinCable(true), false); assert.ok(run(sim, 30, () => w.cabin) < 10);
});

test("from anywhere in front of the station the player walks to their place, never over the track", () => {
    for (const skip of [false, true]) for (const [x, y] of [[12, 3], [9, -9], [-2.6, 4.75], [7, 9], [-3, -5.7], [1.5, -5.6]]) {
        const sim = make(60, 0), w = sim.walker, Q = sim.cable; w.d.car.x += 60; fill(sim, 4); w.x = q.x + x; w.y = q.y + y; assert.ok(sim.cableSpot(), `${x},${y}`);
        sim.joinCable(skip); let bad = 0;
        assert.ok(run(sim, 12, () => { if (!w.cabin && sim.onCableWay(w.x, w.y)) bad++; return w.cabin || !w.skip && !w.path.length; }) < 12, `${skip} ${x},${y}`);
        assert.equal(bad, 0); assert.equal(sim.events.some(e => e.type === "pushin"), skip); assert.ok(run(sim, 40, () => w.cabin) < 40);
    }
});

test("the keys for the line only work on foot, in front of the station, and not right beside the taxi", () => {
    const sim = make(30, 0), w = sim.walker; assert.equal(sim.cableSpot(), false); assert.equal(sim.joinCable(), false);
    w.x = w.d.car.x - 1.7; w.y = w.d.car.y; assert.equal(sim.cableSpot(), false);
    sim.walker = null; assert.equal(sim.cableSpot(), false); assert.equal(sim.joinCable(true), false);
});

test("nobody pays for a line they did not skip after all", () => {
    const sim = make(12, 3), w = sim.walker, Q = sim.cable; fill(sim, 4); w.x = q.x + 9; w.y = q.y - 3; sim.joinCable(true); run(sim, 1); assert.ok(w.skip && !Q.line.includes(w));
    sim.leaveCable(); run(sim, 8); assert.ok(!w.queue && !w.skip); assert.equal(sim.events.filter(e => e.type === "pushin").length, 0);
});

test("walking off leaves the line, and jumping to the taxi leaves the cabin", () => {
    const sim = make(8, -4.75), w = sim.walker, Q = sim.cable; fill(sim, 3); w.go = 1; sim.joinCable(); run(sim, 0.5); assert.ok(w.queue, "the key was still down"); w.go = 0; run(sim, 0.1); w.go = 1; run(sim, 0.1); assert.ok(!w.queue && !Q.line.includes(w));
    w.go = 0; fill(sim, 1); sim.joinCable(); run(sim, 40, () => w.cabin); const c = w.cabin; assert.ok(c); sim.stepIn(true); assert.ok(!c.in.includes(w)); assert.equal(sim.walker, null); run(sim, 5);
});

test("nobody walks onto the track, and the school has no cable car", () => {
    const sim = make(0, -4.75); assert.equal(sim.walkable(q.x - 2, q.y - 2.5, { x: q.x - 2, y: q.y - 4.2 }), false);
    assert.equal(new NR.CitySim({ city: new NR.City(7, { east: false }), cars: 0, people: 0 }).cable, null);
    assert.equal(new NR.CitySim({ city, school: true, cars: 0, people: 0 }).cable, null);
});

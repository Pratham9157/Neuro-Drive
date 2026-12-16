/**
 * Pilot: what a brain can see and do. Eleven range beams (short at the sides,
 * long ahead), its own speed, how much it is sliding, and a constant bias.
 * Two outputs: steering and throttle/brake, both continuous.
 */
NR.define(function (NR) {
    const deg = Math.PI / 180;
    NR.BEAMS = [[-90, 14], [-55, 26], [-30, 50], [-15, 80], [-6, 110], [0, 120], [6, 110], [15, 80], [30, 50], [55, 26], [90, 14]]
        .map(([a, range]) => ({ a: a * deg, range, name: a === 0 ? "ahead" : `${Math.abs(a)}° ${a < 0 ? "left" : "right"}` }));
    NR.INPUTS = NR.BEAMS.map(b => b.name).concat("speed", "slide", "bias");
    const N = NR.BEAMS.length, C = NR.CAR;

    function rayBox(x, y, ux, uy, b, l, w) {
        const c = Math.cos(b.a), s = Math.sin(b.a), dx = x - b.x, dy = y - b.y;
        const ox = dx * c + dy * s, oy = -dx * s + dy * c, vx = ux * c + uy * s, vy = -ux * s + uy * c;
        let t0 = 0, t1 = Infinity;
        for (let k = 0; k < 2; k++) {
            const o = k ? oy : ox, v = k ? vy : vx, h = (k ? w : l) / 2;
            if (Math.abs(v) < 1e-9) { if (Math.abs(o) > h) return Infinity; continue; }
            const a = (-h - o) / v, e = (h - o) / v;
            t0 = Math.max(t0, Math.min(a, e)); t1 = Math.min(t1, Math.max(a, e));
        }
        return t0 <= t1 ? t0 : Infinity;
    }

    class Pilot {
        constructor(genome) {
            this.genome = genome; this.net = new NR.Net(genome);
            this.inputs = new Float64Array(NR.INPUTS.length);
            this.dist = new Float64Array(N);
            this.onCar = new Uint8Array(N);                        // 1 when the beam stopped on a car, not a wall
            this.control = { steer: 0, throttle: 0, handbrake: false, nitro: false };
        }

        sense(car, track, others) {
            for (let i = 0; i < N; i++) {
                const b = NR.BEAMS[i], ux = Math.cos(car.a + b.a), uy = Math.sin(car.a + b.a);
                let d = track.castWalls(car.x, car.y, ux, uy, car.idx, b.range), hit = 0;
                for (const o of others) {
                    if (o === car) continue;
                    const dx = o.x - car.x, dy = o.y - car.y, along = dx * ux + dy * uy;
                    if (along < -6 || along > d + 6 || Math.abs(dx * uy - dy * ux) > 6) continue;
                    // Beams fan out with distance, like radar, so a far car cannot hide between two of them.
                    const spread = Math.max(0, along) * 0.05;
                    const t = rayBox(car.x, car.y, ux, uy, o, o.length || C.length, (o.width || C.width) + spread);
                    if (t < d) { d = t; hit = 1; }
                }
                this.dist[i] = d; this.onCar[i] = hit;
                this.inputs[i] = 1 - d / b.range;
            }
            this.inputs[N] = car.vf / C.vmax;
            this.inputs[N + 1] = NR.clamp(car.vl / 8, -1, 1);
            this.inputs[N + 2] = 1;
        }

        think() {
            const o = this.net.run(this.inputs);
            this.control.steer = o[0]; this.control.throttle = o[1];
            return this.control;
        }

        /**
         * "Why did it do that?" Mute each input in turn and measure how far the
         * steering and throttle move. A big shift means the input mattered.
         */
        explain() {
            const base = Array.from(this.net.run(this.inputs)), steer = [], throttle = [];
            const probe = Float64Array.from(this.inputs);
            for (let i = 0; i < probe.length; i++) {
                probe[i] = 0;
                const o = this.net.run(probe);
                steer.push(base[0] - o[0]); throttle.push(base[1] - o[1]);
                probe[i] = this.inputs[i];
            }
            this.net.run(this.inputs);
            return { steer, throttle, out: base };
        }
    }
    NR.Pilot = Pilot;
});

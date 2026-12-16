/**
 * Highway traffic. Cars live in road space (s, d), so they follow any bend
 * exactly, and a lane change is an eased slide to the target lane that always
 * finishes. Each row leaves at least one lane open, chosen evenly.
 */
NR.define(function (NR) {
    const ROW = 62, SPEED = 17;
    const SIZES = [[4.5, 1.95], [5.2, 2.1], [9.5, 2.5]];       // hatchback, SUV, truck

    class Traffic {
        constructor(track, rand, density = 1) {
            this.track = track; this.rand = rand; this.cars = [];
            this.time = 0;
            if (density <= 0) return;
            const rows = Math.floor(track.length / (ROW / density)), gap = track.length / rows;
            for (let r = 1; r < rows; r++) {
                const free = rand.int(3), lanes = [0, 1, 2].filter(l => l !== free);
                if (rand() < 0.5) lanes.splice(rand.int(2), 1);
                for (const lane of lanes) {
                    const roll = rand(), type = roll < 0.6 ? 0 : roll < 0.87 ? 1 : 2;
                    this.cars.push({
                        id: this.cars.length, s: r * gap + rand.range(-3, 3), lane, target: lane, d: track.laneOffset(lane), from: 0, t: 1, signal: 0,
                        type, length: SIZES[type][0], width: SIZES[type][1], changer: type < 2 && rand() < 0.3, timer: rand.range(2, 14),
                        x: 0, y: 0, a: 0, px: 0, py: 0, pa: 0, idx: 0, speed: SPEED
                    });
                }
            }
            this.cellSize = 40;
            this.cells = Array.from({ length: Math.ceil(track.length / this.cellSize) }, () => []);
            for (const c of this.cars) { this.place(c); c.px = c.x; c.py = c.y; c.pa = c.a; }
            this.index();
        }

        place(c) {
            this.track.at(c.s, c.d, c);
            c.idx = c.i;
            if (c.t < 1) c.a += (this.track.laneOffset(c.target) - c.from) * Math.sin(c.t * Math.PI) * 0.028;
        }

        index() {
            for (const l of this.cells) l.length = 0;
            for (const c of this.cars) this.cells[Math.min(this.cells.length - 1, Math.floor(c.s / this.cellSize))].push(c);
        }

        /** Fills `out` with the cars within roughly `reach` metres of road position s. */
        near(s, reach, out) {
            out.length = 0;
            if (!this.cars.length) return out;
            const n = this.cells.length, c = Math.floor(s / this.cellSize), k = Math.ceil(reach / this.cellSize);
            for (let i = -k; i <= k; i++) for (const car of this.cells[(c + i + n * 2) % n]) out.push(car);
            return out;
        }

        step() {
            if (!this.cars.length) return;
            const dt = NR.DT, tr = this.track;
            for (const c of this.cars) {
                c.px = c.x; c.py = c.y; c.pa = c.a;
                c.s = tr.wrap(c.s + c.speed * dt);
                if (c.changer && c.t >= 1) {
                    c.timer -= dt;
                    if (c.timer < 1.2 && !c.signal) {
                        const opts = [c.lane - 1, c.lane + 1].filter(l => l >= 0 && l < 3);
                        const lane = opts[this.rand.int(opts.length)];
                        if (this.clear(c, lane)) c.signal = lane < c.lane ? -1 : 1; else c.timer = this.rand.range(2, 6);
                    }
                    if (c.timer <= 0) {
                        const lane = c.lane + c.signal;
                        if (c.signal && this.clear(c, lane)) { c.from = c.d; c.target = lane; c.t = 0; }
                        else { c.signal = 0; c.timer = this.rand.range(2, 6); }
                    }
                }
                if (c.t < 1) {
                    c.t = Math.min(1, c.t + dt / 2.2);
                    const e = c.t * c.t * (3 - 2 * c.t);
                    c.d = NR.lerp(c.from, tr.laneOffset(c.target), e);
                    if (c.t >= 1) { c.lane = c.target; c.signal = 0; c.timer = this.rand.range(6, 20); }
                }
                this.place(c);
            }
            this.index();
        }

        /** A lane is usable if it is empty nearby and moving there would not wall off all three lanes. */
        clear(c, lane) {
            const other = 3 - lane - c.lane;
            for (const o of this.near(c.s, 40, [])) {
                if (o === c) continue;
                const gap = Math.abs(this.track.delta(c.s, o.s));
                if (gap < 24 && (o.lane === lane || o.target === lane)) return false;
                if (gap < 24 && o.t < 1) return false;
                if (gap < 24 && o.lane === other) return false;
            }
            return true;
        }
    }
    NR.Traffic = Traffic;
});

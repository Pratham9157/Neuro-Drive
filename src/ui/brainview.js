/** Draws the leader's network as it fires, and puts its decision into words. */
(function () {
    const PLUS = [57, 135, 229], MINUS = [217, 89, 38];
    const rgba = (v, a) => `rgba(${(v >= 0 ? PLUS : MINUS).join()},${a})`;

    NR.BrainView = class {
        constructor(canvas, inputs = NR.INPUTS) { this.cv = canvas; this.inputs = inputs; this.brain = null; }

        setBrain(b) {
            this.brain = b; this.pos = new Map(); this.slot = new Map(b.nodes.map((n, i) => [n.id, i]));
            const inputs = b.nodes.filter(n => n.type === 0).sort((x, y) => x.id - y.id), outs = b.nodes.filter(n => n.type === 1).sort((x, y) => x.id - y.id);
            inputs.forEach((n, i) => this.pos.set(n.id, [0, i / (inputs.length - 1)]));
            outs.forEach((n, i) => this.pos.set(n.id, [1, 0.28 + i * 0.44]));
            const hidden = b.nodes.filter(n => n.type === 2).sort((x, y) => x.depth - y.depth || x.id - y.id);
            // Place each hidden neuron at the average height of what it is wired to, then nudge apart.
            const placed = [];
            for (const n of hidden) {
                const ys = b.conns.filter(c => c.to === n.id || c.from === n.id).map(c => this.pos.get(c.to === n.id ? c.from : c.to)).filter(Boolean).map(p => p[1]);
                let y = ys.length ? ys.reduce((a, v) => a + v, 0) / ys.length : 0.5;
                const x = NR.clamp(0.1 + n.depth * 0.8, 0.14, 0.86);
                for (let k = 0; k < 24 && placed.some(p => Math.abs(p[0] - x) < 0.1 && Math.abs(p[1] - y) < 0.075); k++) y = (y + 0.083) % 1;
                placed.push([x, y]); this.pos.set(n.id, [x, y]);
            }
            this.hidden = hidden.length;
        }

        draw(values) {
            if (!this.brain || !this.cv.offsetParent) return;
            const { g, w, h } = NR.fit(this.cv), L = 72, R = 62, P = id => { const p = this.pos.get(id); return [L + p[0] * (w - L - R), 11 + p[1] * (h - 22)]; };
            const val = id => values[this.slot.get(id)] || 0;
            for (const c of this.brain.conns) {
                const a = P(c.from), b = P(c.to), flow = val(c.from) * c.w, mid = (a[0] + b[0]) / 2;
                g.strokeStyle = rgba(flow, NR.clamp(0.07 + Math.abs(flow) * 0.55, 0, 0.95)); g.lineWidth = NR.clamp(0.6 + Math.abs(c.w) * 0.7, 0.6, 4);
                g.beginPath(); g.moveTo(a[0], a[1]); g.bezierCurveTo(mid, a[1], mid, b[1], b[0], b[1]); g.stroke();
            }
            g.textBaseline = "middle"; g.font = "12px Bahnschrift, 'DIN Alternate', 'Segoe UI', sans-serif";
            for (const n of this.brain.nodes) {
                const [x, y] = P(n.id), v = val(n.id), r = n.type === 0 ? 5 : n.type === 1 ? 10 : 7;
                g.fillStyle = "#10161b"; g.beginPath(); g.arc(x, y, r + 1.5, 0, 7); g.fill();
                g.fillStyle = rgba(v, 0.15 + Math.min(1, Math.abs(v)) * 0.85); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
                g.strokeStyle = "rgba(233,237,232,.4)"; g.lineWidth = 1; g.stroke();
                g.fillStyle = "#a3adb0";
                if (n.type === 0) { g.textAlign = "right"; g.fillText(this.inputs[n.id], x - 11, y); }
                if (n.type === 1) { g.textAlign = "left"; g.fillStyle = "#e9ede8"; g.fillText(n.id === this.inputs.length ? "steer" : "pedals", x + 15, y); }
            }
        }
    };

    /** Turns the influence numbers into two short sentences: [steering, pedals]. */
    NR.explainInWords = function (L) {
        if (!L.alive) return [["Crashed", L.why], ["", ""]];
        const e = L.explain, N = NR.BEAMS.length, [s, t] = e.out;
        const cause = (arr, sign) => {
            let best = -1, v = 0.04;
            for (let i = 0; i < N + 2; i++) if (arr[i] * sign > v) { v = arr[i] * sign; best = i; }
            if (best < 0) return "out of habit, no single sensor decides it";
            if (best === N) return `because of its speed, ${Math.round(L.speed * 3.6)} km/h`;
            if (best === N + 1) return "because the car is sliding";
            const b = NR.BEAMS[best], side = b.a === 0 ? "ahead" : b.a < 0 ? "on the left" : "on the right";
            return `because of ${L.onCar[best] ? "a car" : "a wall"} ${Math.round(L.dist[best])} m away ${side}`;
        };
        return [
            Math.abs(s) < 0.1 ? ["Holding straight", ""] : [`Steering ${s < 0 ? "left" : "right"}${Math.abs(s) > 0.6 ? " hard" : ""}`, cause(e.steer, Math.sign(s))],
            Math.abs(t) < 0.1 ? ["Coasting", ""] : [t > 0 ? (t > 0.8 ? "Full throttle" : "Accelerating") : (t < -0.6 ? "Braking hard" : "Braking"), cause(e.throttle, Math.sign(t))]
        ];
    };
})();

/** Small canvas charts with hover read-outs, plus the species colour rule. */
(function () {
    const INK = "#e9ede8", DIM = "#a3adb0", GRID = "rgba(233,237,232,.1)", SURFACE = "#10161b", FONT = "12px Bahnschrift, 'DIN Alternate', 'Segoe UI', sans-serif";

    /** Sizes a canvas to its box at device resolution and returns a context in CSS pixels. */
    NR.fit = function (cv) {
        const r = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
        if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
        const g = cv.getContext("2d");
        g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); g.font = FONT;
        return { g, w, h };
    };

    /**
     * A species keeps its colour for as long as it lives. There are eight
     * colours (checked for colour-blind separation); a ninth species is grey.
     */
    NR.SpeciesColors = class {
        constructor() {
            this.hex = ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#008300", "#9085e9", "#e66767"];
            this.other = "#7d8b91";
            this.reset();
        }
        reset() { this.slot = new Map(); this.cache = new Map(); }
        live(ids) {
            const alive = new Set(ids);
            for (const id of [...this.slot.keys()]) if (!alive.has(id)) this.slot.delete(id);
            for (const id of ids) this.claim(id);
        }
        claim(id) {
            if (this.slot.has(id)) return;
            const used = new Set(this.slot.values()), free = this.hex.findIndex((_, i) => !used.has(i));
            if (free < 0) return;
            this.slot.set(id, free);
        }
        css(id) { return this.slot.has(id) ? this.hex[this.slot.get(id)] : this.other; }
        /** For 3D: bright enough to read against the road. */
        three(id) {
            const css = this.css(id);
            if (!this.cache.has(css)) this.cache.set(css, new THREE.Color(css).multiplyScalar(1.5));
            return this.cache.get(css);
        }
    };

    const nice = v => { const p = 10 ** Math.floor(Math.log10(v || 1)), m = v / p; return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].find(s => m <= s) * p; };
    const PAD = { l: 38, r: 6, t: 8, b: 20 };

    class Chart {
        constructor(canvas, tip) {
            this.cv = canvas; this.tip = tip; this.rows = []; this.hover = -1;
            canvas.addEventListener("pointermove", e => {
                const n = this.rows.length;
                if (!n) return;
                const r = canvas.getBoundingClientRect(), x = e.clientX - r.left - PAD.l, w = r.width - PAD.l - PAD.r;
                this.hover = NR.clamp(Math.round(x / w * (n - 1)), 0, n - 1);
                this.draw();
                tip.hidden = false; tip.textContent = this.describe(this.rows[this.hover]);
                tip.style.left = Math.min(innerWidth - tip.offsetWidth - 8, e.clientX + 14) + "px"; tip.style.top = e.clientY + 12 + "px";
            });
            canvas.addEventListener("pointerleave", () => { this.hover = -1; tip.hidden = true; this.draw(); });
        }
        set(rows) { this.rows = rows; if (this.cv.offsetParent) this.draw(); }
        frame(max) {
            const { g, w, h } = NR.fit(this.cv), n = this.rows.length;
            const X = i => PAD.l + (n < 2 ? 0 : i / (n - 1)) * (w - PAD.l - PAD.r), Y = v => h - PAD.b - v / max * (h - PAD.t - PAD.b);
            g.fillStyle = DIM; g.strokeStyle = GRID; g.lineWidth = 1; g.textBaseline = "middle"; g.textAlign = "right";
            for (const f of [0, 0.5, 1]) {
                const y = Math.round(Y(max * f)) + 0.5;
                g.beginPath(); g.moveTo(PAD.l, y); g.lineTo(w - PAD.r, y); g.stroke();
                const v = max * f; g.fillText(v >= 1000 ? +(v / 1000).toFixed(1) + "k" : v, PAD.l - 6, y);
            }
            if (n) {
                g.textBaseline = "bottom"; g.textAlign = "left"; g.fillText("gen " + this.rows[0].gen, PAD.l, h);
                if (n > 1) { g.textAlign = "right"; g.fillText(this.rows[n - 1].gen, w - PAD.r, h); }
            }
            return { g, w, h, X, Y };
        }
        cross(g, x, h) { g.strokeStyle = "rgba(233,237,232,.45)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x, PAD.t); g.lineTo(x, h - PAD.b); g.stroke(); }
        empty(g, w, h, text) { g.fillStyle = DIM; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, (w + PAD.l) / 2, h / 2 - 14); }
    }

    NR.FitnessChart = class extends Chart {
        describe(r) { return `Generation ${r.gen}${r.newChampion ? ", new champion" : ""}\nBest ${Math.round(r.best)}\nMedian ${Math.round(r.median)}`; }
        draw() {
            const R = this.rows, { g, w, h, X, Y } = this.frame(nice(Math.max(100, ...R.map(r => r.best))));
            if (!R.length) return this.empty(g, w, h, "First generation is still driving");
            for (const [k, c] of [["median", "#3987e5"], ["best", "#d95926"]]) {
                g.strokeStyle = c; g.lineWidth = 2; g.lineJoin = "round"; g.beginPath();
                R.forEach((r, i) => i ? g.lineTo(X(i), Y(r[k])) : g.moveTo(X(i), Y(r[k])));
                g.stroke();
                const i = this.hover >= 0 ? Math.min(this.hover, R.length - 1) : R.length - 1;
                g.fillStyle = c; g.strokeStyle = SURFACE; g.beginPath(); g.arc(X(i), Y(R[i][k]), 4, 0, 7); g.fill(); g.stroke();
            }
            if (this.hover >= 0) this.cross(g, X(Math.min(this.hover, R.length - 1)), h);
        }
    };

    NR.SpeciesChart = class extends Chart {
        constructor(cv, tip, colors) { super(cv, tip); this.colors = colors; }
        describe(r) { return `Generation ${r.gen}\n` + r.species.slice().sort((a, b) => b.n - a.n).map(s => `Species ${s.id + 1}: ${s.n} cars`).join("\n"); }
        draw() {
            const R = this.rows, max = R.length ? R[R.length - 1].size : 150, { g, w, h, X, Y } = this.frame(max);
            if (!R.length) return this.empty(g, w, h, "Appears after the first generation");
            const ids = [...new Set(R.flatMap(r => r.species.map(s => s.id)))].sort((a, b) => a - b);
            const base = new Array(R.length).fill(0), at = R.map(r => new Map(r.species.map(s => [s.id, s.n])));
            for (const id of ids) {
                const top = base.map((b, i) => b + (at[i].get(id) || 0));
                g.beginPath();
                top.forEach((v, i) => i ? g.lineTo(X(i), Y(Math.min(max, v))) : g.moveTo(X(i), Y(Math.min(max, v))));
                for (let i = R.length - 1; i >= 0; i--) g.lineTo(X(i), Y(Math.min(max, base[i])));
                g.closePath(); g.fillStyle = r(id, R, this.colors); g.fill(); g.strokeStyle = SURFACE; g.lineWidth = 1; g.stroke();
                top.forEach((v, i) => { base[i] = v; });
            }
            if (this.hover >= 0) this.cross(g, X(Math.min(this.hover, R.length - 1)), h);
        }
    };
    /** Colours are stored with the history, so an extinct species keeps the colour it had. */
    function r(id, rows, colors) {
        for (let i = rows.length - 1; i >= 0; i--) { const s = rows[i].species.find(s => s.id === id); if (s) return s.color || colors.css(id); }
        return colors.other;
    }
})();

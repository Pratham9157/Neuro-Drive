/**
 * NEAT: NeuroEvolution of Augmenting Topologies, written from scratch.
 *
 * A genome is a list of nodes and connections. Evolution tunes the weights and
 * also grows the wiring: it can add a connection, or split one with a new
 * neuron. Every structural change gets an innovation number, which is what
 * lets two differently shaped brains line up for crossover. Genomes that are
 * alike form a species and compete mostly with each other, which protects new
 * ideas long enough to be tuned.
 */
NR.define(function (NR) {
    const IN = 0, OUT = 1, HIDDEN = 2;

    /** Flat, fast version of a genome for running it. */
    class Net {
        constructor(g) {
            const order = g.nodes.slice().sort((a, b) => a.depth - b.depth || a.id - b.id);
            const pos = new Map(order.map((n, i) => [n.id, i]));
            this.order = order;
            this.value = new Float64Array(order.length);
            this.inputs = g.nodes.filter(n => n.type === IN).map(n => pos.get(n.id));
            this.outputs = g.nodes.filter(n => n.type === OUT).map(n => pos.get(n.id));
            const inc = order.map(() => []);
            for (const c of g.conns) if (c.on) inc[pos.get(c.to)].push(c);
            const start = [], src = [], w = [];
            this.first = order.findIndex(n => n.type !== IN);
            for (let i = this.first; i < order.length; i++) {
                start.push(src.length);
                for (const c of inc[i]) { src.push(pos.get(c.from)); w.push(c.w); }
            }
            start.push(src.length);
            this.start = Int32Array.from(start); this.src = Int32Array.from(src); this.w = Float64Array.from(w);
            this.result = new Float64Array(this.outputs.length);
        }
        run(inputs) {
            const { value, start, src, w, first } = this;
            for (let i = 0; i < this.inputs.length; i++) value[this.inputs[i]] = inputs[i];
            for (let i = first, k = 0; i < value.length; i++, k++) {
                let sum = 0;
                for (let j = start[k]; j < start[k + 1]; j++) sum += value[src[j]] * w[j];
                value[i] = Math.tanh(sum);
            }
            for (let i = 0; i < this.outputs.length; i++) this.result[i] = value[this.outputs[i]];
            return this.result;
        }
    }

    class Neat {
        constructor({ inputs, outputs, size, rand, seeds = [], mutation = 1 }) {
            Object.assign(this, { nIn: inputs, nOut: outputs, size, rand, mutation, care: 0, stride: 1 });
            this.links = new Map(); this.splits = new Map();
            this.nextInnov = 0; this.nextNode = inputs + outputs; this.nextId = 1; this.nextSpecies = 0;
            this.generation = 1; this.threshold = 1.2; this.species = []; this.history = new Map();
            for (let i = 0; i < inputs; i++) for (let o = 0; o < outputs; o++) this.innov(i, inputs + o);
            this.genomes = [];
            seeds = seeds.filter(g => NR.validGenome(g, inputs, outputs)).map(g => this.adopt(g));
            for (let i = 0; i < size; i++) {
                let g;
                if (seeds.length && i < size * 0.9) {
                    g = this.copy(seeds[i % seeds.length], "Seeded");
                    if (i >= seeds.length) this.mutate(g);
                } else g = this.fresh();
                this.genomes.push(g);
            }
            this.speciate();
            for (const g of this.genomes) this.remember(g);
        }

        innov(a, b) {
            const key = a + ">" + b;
            if (!this.links.has(key)) this.links.set(key, this.nextInnov++);
            return this.links.get(key);
        }

        fresh() {
            const nodes = [], conns = [];
            for (let i = 0; i < this.nIn; i++) nodes.push({ id: i, type: IN, depth: 0 });
            for (let o = 0; o < this.nOut; o++) nodes.push({ id: this.nIn + o, type: OUT, depth: 1 });
            for (let i = 0; i < this.nIn; i++) for (let o = 0; o < this.nOut; o++)
                conns.push({ from: i, to: this.nIn + o, w: this.rand.gauss() * 0.9, on: true, inv: this.innov(i, this.nIn + o) });
            return { id: this.nextId++, nodes, conns, parents: [], born: this.generation, how: "Random start", fitness: 0, species: -1 };
        }

        /** Bring a saved genome in, remapping ids so it cannot clash with this run's numbering. */
        adopt(g) {
            const map = new Map();
            for (const n of g.nodes) map.set(n.id, n.type === HIDDEN ? this.nextNode++ : n.id);
            return {
                nodes: g.nodes.map(n => ({ id: map.get(n.id), type: n.type, depth: n.depth })),
                conns: g.conns.map(c => ({ from: map.get(c.from), to: map.get(c.to), w: c.w, on: c.on, inv: this.innov(map.get(c.from), map.get(c.to)) })),
                fitness: 0
            };
        }

        copy(g, how) {
            return {
                id: this.nextId++, nodes: g.nodes.map(n => ({ ...n })), conns: g.conns.map(c => ({ ...c })),
                parents: g.id ? [g.id] : [], born: this.generation, how, fitness: 0, prior: g.id ? g.fitness : undefined, species: -1
            };
        }

        /** The more `care`, the more children get small adjustments only, of size `stride`, so that a good driver's children can drive too. */
        mutate(g) {
            const r = this.rand, m = this.mutation;
            if (this.care && r() < this.care * 0.84) {
                const power = 0.28 * m * this.stride * (0.05 + r() * 0.35), rate = 0.1 + r() * 0.5;
                for (const c of g.conns) if (r() < rate) c.w = NR.clamp(c.w + r.gauss() * power, -8, 8);
                g.how = g.parents.length > 1 ? "Crossover, fine-tuned" : "Fine-tuned";
                return;
            }
            if (r() < 0.85) {
                const power = 0.28 * m * (r() < 0.12 ? 3 : 1), rate = r() < 0.5 ? 0.25 : 0.9;
                for (const c of g.conns) {
                    if (r() > rate) continue;
                    c.w = NR.clamp(r() < 0.03 * m ? r.gauss() * 1.5 : c.w + r.gauss() * power, -8, 8);
                }
                g.how = g.parents.length > 1 ? "Crossover, tuned weights" : "Tuned weights";
            }
            if (r() < 0.09 * m) this.addConn(g);
            if (r() < 0.045 * m) this.addNode(g);
            if (r() < 0.02 * m) {
                const on = g.conns.filter(c => c.on);
                if (on.length > 8) { on[r.int(on.length)].on = false; g.how = "Pruned a connection"; }
            }
        }

        addConn(g) {
            const has = new Set(g.conns.map(c => c.from + ">" + c.to));
            for (let k = 0; k < 25; k++) {
                const a = this.rand.pick(g.nodes), b = this.rand.pick(g.nodes);
                if (a.depth >= b.depth || b.type === IN || has.has(a.id + ">" + b.id)) continue;
                g.conns.push({ from: a.id, to: b.id, w: this.rand.gauss() * 0.8, on: true, inv: this.innov(a.id, b.id) });
                g.how = "New connection";
                return;
            }
        }

        addNode(g) {
            const on = g.conns.filter(c => c.on);
            if (!on.length || g.nodes.length > 60) return;
            const c = this.rand.pick(on), from = g.nodes.find(n => n.id === c.from), to = g.nodes.find(n => n.id === c.to);
            if (to.depth - from.depth < 1e-3) return;
            let ids = this.splits.get(c.inv);
            if (!ids) this.splits.set(c.inv, ids = []);
            let id = ids.find(i => !g.nodes.some(n => n.id === i));
            if (id === undefined) { id = this.nextNode++; ids.push(id); }
            c.on = false;
            g.nodes.push({ id, type: HIDDEN, depth: (from.depth + to.depth) / 2 });
            g.conns.push({ from: c.from, to: id, w: 1, on: true, inv: this.innov(c.from, id) });
            g.conns.push({ from: id, to: c.to, w: c.w, on: true, inv: this.innov(id, c.to) });
            g.how = "Grew a neuron";
        }

        crossover(a, b) {
            if (b.fitness > a.fitness) [a, b] = [b, a];           // structure comes from the fitter parent
            const child = this.copy(a, "Crossover"), other = new Map(b.conns.map(c => [c.inv, c]));
            child.parents = [a.id, b.id]; child.prior = (a.fitness + b.fitness) / 2;
            for (const c of child.conns) {
                const o = other.get(c.inv);
                if (!o) continue;
                if (this.rand() < 0.4) c.w = o.w;
                if (!o.on && this.rand() < 0.3) c.on = false;
            }
            return child;
        }

        distance(a, b) {
            const other = new Map(b.conns.map(c => [c.inv, c]));
            let match = 0, diff = 0;
            for (const c of a.conns) { const o = other.get(c.inv); if (o) { match++; diff += Math.abs(c.w - o.w); } }
            return (a.conns.length + b.conns.length - 2 * match) * 0.12 + (match ? diff / match : 0) * 0.9;
        }

        speciate() {
            for (const s of this.species) s.members = [];
            for (const g of this.genomes) {
                let home = this.species.find(s => this.distance(g, s.rep) < this.threshold);
                if (!home) {
                    home = { id: this.nextSpecies++, rep: g, members: [], best: -Infinity, stale: 0, born: this.generation };
                    this.species.push(home);
                }
                home.members.push(g); g.species = home.id;
            }
            this.species = this.species.filter(s => s.members.length);
            for (const s of this.species) s.rep = this.rand.pick(s.members);
            const target = 7;                                     // steer towards a readable number of species
            this.threshold = NR.clamp(this.threshold * (this.species.length > target ? 1.08 : this.species.length < target - 2 ? 0.93 : 1), 0.25, 6);
        }

        tournament(pool, k = 3) {
            let best = this.rand.pick(pool);
            for (let i = 1; i < k; i++) { const g = this.rand.pick(pool); if (g.fitness > best.fitness) best = g; }
            return best;
        }

        /** Breed the next generation. Expects every genome's fitness to be set. */
        evolve(champion) {
            const byFit = (a, b) => b.fitness - a.fitness;
            for (const s of this.species) {
                s.members.sort(byFit);
                if (s.best === -Infinity || s.members[0].fitness > s.best * 1.01 + 0.01) { s.best = s.members[0].fitness; s.stale = 0; } else s.stale++;
            }
            const top = this.genomes.slice().sort(byFit)[0];
            const alive = this.species.filter(s => s.stale < 15 || s.members[0] === top);
            for (const s of alive) s.share = s.members.reduce((a, g) => a + Math.max(0.01, g.fitness), 0) / s.members.length;
            const total = alive.reduce((a, s) => a + s.share, 0);

            this.generation++;
            const next = [this.copy(top, "Elite, unchanged")];
            if (champion && champion !== top) {
                next.push(this.copy(champion, "Champion, unchanged"));
                for (let i = 0; i < this.size * 0.06; i++) { const g = this.copy(champion, "Copied"); this.mutate(g); next.push(g); }
            }
            for (const s of alive) {
                let n = Math.round(s.share / total * this.size);
                if (n < 1) continue;
                if (s.members.length > 4 && s.members[0] !== top) { next.push(this.copy(s.members[0], "Elite, unchanged")); n--; }
                const pool = s.members.slice(0, Math.max(1, Math.ceil(s.members.length * (0.35 - this.care * 0.15))));
                for (let i = 0; i < n; i++) {
                    const a = this.tournament(pool);
                    const g = pool.length > 1 && this.rand() < 0.5 ? this.crossover(a, this.tournament(pool)) : this.copy(a, "Copied");
                    this.mutate(g);
                    next.push(g);
                }
            }
            while (next.length < this.size) {
                if (this.rand() < 0.5 - this.care * 0.45) { next.push(this.fresh()); continue; }
                const g = this.copy(top, "Copied"); this.mutate(g); next.push(g);
            }
            this.genomes = next.slice(0, this.size);
            this.species = alive;
            this.speciate();
            for (const g of this.genomes) this.remember(g);
            if (this.history.size > this.size * 60) this.forget(champion);
        }

        remember(g) { this.history.set(g.id, { id: g.id, parents: g.parents, born: g.born, how: g.how, species: g.species, size: g.nodes.length }); }

        /** Keep recent genomes plus the main line of every ancestor still reachable from them. */
        forget(champion) {
            const keep = new Map(), stack = this.genomes.map(g => g.id);
            if (champion) stack.push(champion.id);
            while (stack.length) {
                const id = stack.pop(), h = this.history.get(id);
                if (!h || keep.has(id)) continue;
                keep.set(id, h);
                if (h.parents[0]) stack.push(h.parents[0]);
            }
            this.history = keep;
        }

        /** The champion's main line of descent, newest first, skipping unchanged copies. */
        lineage(g, max = 60) {
            const out = [];
            let h = this.history.get(g.id);
            while (h && out.length < max) {
                if (!/unchanged|^Copied/.test(h.how) || !h.parents.length) out.push({ id: h.id, gen: h.born, how: h.how, species: h.species, nodes: h.size });
                h = h.parents.length ? this.history.get(h.parents[0]) : null;
            }
            return out;
        }
    }

    NR.packGenome = g => ({
        nodes: g.nodes.map(n => ({ id: n.id, type: n.type, depth: n.depth })),
        conns: g.conns.map(c => ({ from: c.from, to: c.to, w: Math.round(c.w * 1e4) / 1e4, on: c.on }))
    });

    /** Rejects anything malformed, since brains can come from storage or an imported file. */
    NR.validGenome = function (g, nIn = NR.INPUTS.length, nOut = 2) {
        if (!g || !Array.isArray(g.nodes) || !Array.isArray(g.conns) || g.nodes.length > 500 || g.conns.length > 5000) return false;
        const depth = new Map();
        for (const n of g.nodes) {
            if (!n || !Number.isInteger(n.id) || !Number.isFinite(n.depth) || ![IN, OUT, HIDDEN].includes(n.type) || depth.has(n.id)) return false;
            depth.set(n.id, n.depth);
        }
        for (let i = 0; i < nIn + nOut; i++) { const n = g.nodes[i]; if (!n || n.id !== i || n.type !== (i < nIn ? IN : OUT)) return false; }
        if (g.nodes.slice(nIn + nOut).some(n => n.type !== HIDDEN || n.depth <= 0 || n.depth >= 1)) return false;
        return g.conns.every(c => c && Math.abs(c.w) <= 1000 && Number.isFinite(c.w) && typeof c.on === "boolean" && depth.has(c.from) && depth.has(c.to) && depth.get(c.from) < depth.get(c.to));
    };
    NR.Net = Net; NR.Neat = Neat;
});

/**
 * What comes after a crash: the crane truck lifting a car back onto its
 * wheels, and the ambulance with its medics and stretcher. crash.js and
 * casualty.js say where everything is and how far the work has got; this only
 * draws it.
 */
(function () {
    const T = THREE, PI = Math.PI, clamp = NR.clamp, ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const WHITE = 0xf3f4f1, RED = 0xd3202b, LIME = 0xc6e03a, DARK = 0x15191c, GLASS = 0x0f161b, STEEL = 0xaeb6ba, MEN = 10;
    const REST = new T.Vector3(4, 3.25, 0), tip = new T.Vector3(), over = new T.Vector3(), door = new T.Vector3();
    const solid = NR.lazy(() => new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1 })), shine = NR.lazy(() => new T.MeshBasicMaterial({ vertexColors: true }));
    const build = (k, into = new T.Group()) => { for (const [list, mat] of [[k.solid, solid], [k.shine, shine]]) if (list.length) { const m = new T.Mesh(T.mergeGeometries(list), mat()); m.castShadow = mat === solid; into.add(m); } return into; };

    function ambulance() {
        const k = new NR.Kit(), g = new T.Group();
        k.box(6.2, 0.3, 2.1, DARK, 0, 0.45, 0); k.box(4.3, 2.05, 2.3, WHITE, -1, 0.7, 0); k.box(1.2, 1.5, 2.16, WHITE, 1.7, 0.7, 0); k.box(1, 0.75, 2.1, WHITE, 2.65, 0.6, 0);
        k.put(new T.BoxGeometry(0.06, 0.95, 1.9), GLASS, 2.33, 1.72, 0, { rz: 0.5 }); for (const z of [-1.09, 1.09]) k.box(0.85, 0.55, 0.03, GLASS, 1.75, 1.5, z);
        // Squares of red and lime along the sides, and a cross.
        for (const z of [-1.16, 1.16]) { for (let i = 0; i < 8; i++) for (const r of [0, 1]) k.box(0.52, 0.28, 0.03, (i + r) % 2 ? RED : LIME, -2.9 + i * 0.53, 1.02 + r * 0.28, z); k.box(0.26, 0.8, 0.03, RED, -1, 1.82, z); k.box(0.8, 0.26, 0.03, RED, -1, 2.09, z); }
        for (const x of [2, -1.9]) for (const z of [-0.92, 0.92]) { k.put(new T.CylinderGeometry(0.42, 0.42, 0.3, 18).rotateX(PI / 2), 0x111315, x, 0.42, z); k.put(new T.CylinderGeometry(0.2, 0.2, 0.32, 12).rotateX(PI / 2), STEEL, x, 0.42, z); }
        k.box(0.12, 0.2, 2.1, DARK, 3.15, 0.5, 0); for (const z of [-0.78, 0.78]) { k.box(0.06, 0.2, 0.36, 0xfff2d0, 3.14, 0.95, z, { glow: 1 }); k.box(0.06, 0.4, 0.14, 0xff2a18, -3.17, 1.1, z * 1.35, { glow: 1 }); }
        k.box(0.1, 1.75, 2, 0xd9f0ff, -3.12, 0.85, 0, { glow: 1 }); k.box(0.3, 0.16, 1.5, DARK, 1.3, 2.2, 0);     // the lit inside, seen when the doors are open
        build(k, g);
        g.lights = [[1.3, 2.42, -0.5], [1.3, 2.42, 0.5], [-3, 2.8, -0.9], [-3, 2.8, 0.9]].map(([x, y, z], i) => { const m = new T.Mesh(new T.BoxGeometry(0.34, 0.2, i < 2 ? 0.62 : 0.3), new T.MeshBasicMaterial()); m.position.set(x, y, z); g.add(m); return m; });
        g.doors = [-1, 1].map(s => { const d = new NR.Kit(), h = new T.Group(); d.box(0.07, 1.9, 1.1, WHITE, -0.04, 0, -s * 0.55); d.box(0.03, 0.55, 0.7, GLASS, -0.09, 1.1, -s * 0.5); d.box(0.03, 0.28, 1.08, RED, -0.09, 0.4, -s * 0.55); build(d, h); h.position.set(-3.17, 0.78, s * 1.12); h.side = s; g.add(h); return h; });
        const b = new NR.Kit(); b.box(1.95, 0.1, 0.56, 0xe8641c, 0, 0, 0); b.box(0.4, 0.07, 0.46, WHITE, 0.72, 0.1, 0); for (const z of [-0.3, 0.3]) b.box(2.5, 0.05, 0.05, STEEL, 0, 0.02, z); g.bed = build(b);
        g.legs = build((() => { const q = new NR.Kit(); for (const x of [-0.75, 0.75]) for (const z of [-0.24, 0.24]) { q.box(0.05, 1, 0.05, STEEL, x, 0, z); } return q; })()); g.bed.add(g.legs);
        return g;
    }
    function cones() { const k = new NR.Kit(); for (const [x, z] of [[-6, -1.2], [-7.4, -0.5], [-8.8, 0.3], [-6, 1.2]]) { k.box(0.42, 0.05, 0.42, 0xd8541a, x, 0, z); k.cyl(0.04, 0.17, 0.62, 0xe0581c, x, 0.05, z, { n: 10 }); k.cyl(0.085, 0.115, 0.13, WHITE, x, 0.3, z, { n: 10 }); } return build(k); }

    NR.Rescues = class extends T.Group {
        constructor(view, scape) {
            super(); this.view = view; this.scape = scape; this.live = new Map(); this.spare = { crane: [], ambulance: [] }; this.pools = [];
            const men = this.men = new NR.People(MEN); men.brolly.visible = false; this.add(men);   // the first six belong to the cranes, the rest to the ambulances
            for (let i = 0; i < MEN; i++) for (const [part, c] of Object.entries(i < 6 ? { shirt: [1, 0.28, 0.02], pants: [0.03, 0.05, 0.1], hair: [0.95, 0.7, 0.05] } : { shirt: [0.05, 0.42, 0.22], pants: [0.04, 0.2, 0.12], hair: [0.05, 0.04, 0.03] })) men.paint(i, part, c);
            this.blot = NR.canvasTex(128, 128, (g, w) => { const r = NR.rng(5); g.fillStyle = "#fff"; for (let i = 0; i < 16; i++) { const a = r() * 6.3, d = r() * 26; g.beginPath(); g.arc(w / 2 + Math.cos(a) * d, w / 2 + Math.sin(a) * d, 10 + r() * 17, 0, 7); g.fill(); } for (let i = 0; i < 7; i++) { const a = r() * 6.3, d = 42 + r() * 15; g.beginPath(); g.arc(w / 2 + Math.cos(a) * d, w / 2 + Math.sin(a) * d, 2 + r() * 3, 0, 7); g.fill(); } });
        }
        height(x, y) { const c = this.scape.city; return (c.ground ? c.ground(x, y) : 0) + (c.onPath(x, y) ? 0.14 : 0); }

        update(sim, k, dt, time) {
            const used = [0, 6]; this.cars = sim.movers;
            for (const q of sim.rescues) {
                let g = this.live.get(q); if (!g) { g = this.spare[q.kind].pop() || (q.kind === "crane" ? NR.craneTruck() : ambulance()); g.swing = 0; this.live.set(q, g); this.add(g); if (!g.cones) { g.cones = cones(); g.cones.visible = false; } this.add(g.cones); if (g.bed) this.add(g.bed); }
                const t = q.car, x = NR.lerp(t.px, t.x, k), y = NR.lerp(t.py, t.y, k), a = NR.lerpAngle(t.pa, t.a, k), L = this.view.lift(x, y, a), work = q.phase === "work";
                g.position.set(x, L.h, y); g.rotation.order = "YZX"; g.rotation.set(0, -a, L.p); g.updateMatrixWorld();
                g.cones.visible = work; if (work) { g.cones.position.copy(g.position); g.cones.rotation.copy(g.rotation); }
                if (q.kind === "crane") this.crane(q, g, work ? q.t : 99, k, dt, time, used); else this.ambulance(q, g, work, k, dt, time, used);
            }
            for (const [q, g] of this.live) if (!sim.rescues.includes(q)) { this.remove(g, g.cones); if (g.bed) this.remove(g.bed); this.spare[q.kind].push(g); this.live.delete(q); }
            for (let i = used[0]; i < 6; i++) this.men.put(i, 0, 0, 0, 0, 0, -9); for (let i = used[1]; i < MEN; i++) this.men.put(i, 0, 0, 0, 0, 0, -9);
            this.men.visible = sim.rescues.length > 0; this.men.finish(MEN); this.stains(sim);
            for (const c of sim.wrecks) this.fumes(c, dt);
        }
        /** Smoke, sparks and rubber from a car that is sliding or lying on its roof. */
        fumes(c, dt) {
            const w = c.wreck, v = Math.hypot(c.vx, c.vy), wrong = Math.round(w.roll / (PI / 2)) % 4, me = this.view; if (!dt || w.held) return;
            if (v > 2 && !w.z) { if (wrong || Math.abs(w.rv) > 1) { if (Math.random() < dt * 40) me.sparks(c.x + (Math.random() - 0.5) * 2, c.y + (Math.random() - 0.5) * 2, 2, 0.15); } else me.carEffects(c.x, c.y, c.a, { ...c, vf: v }, dt); }
            if (v < 1 && wrong && Math.random() < dt * 3.5) me.puff(c.x + Math.cos(c.a) * 1.5, 0.9, c.y + Math.sin(c.a) * 1.5, 0.3, 1.1, 0.2, 0.7);
        }

        /** Is a car standing on this spot? */
        full(x, y, but) { return this.cars.some(o => o !== but && Math.abs(o.x - x) < 6 && Math.abs(o.y - y) < 6 && NR.boxHit({ x, y, a: 0 }, o, 0.6, 0.6, o.length, o.width)); }
        crane(q, g, t, k, dt, time, used) {
            const H = NR.CRANE, c = q.at, w = c.wreck, W = g.matrixWorld;
            g.beacons.forEach((m, i) => m.material.color.setRGB(...((time * 2.2 + i * 0.5) % 1 < 0.45 ? [2.2, 0.9, 0.05] : [0.2, 0.09, 0.02])));
            tip.copy(REST); let drop = 0.35;
            if (t < H.done && q.phase === "work") {
                const out = ease(0.6, H.on - 1, t) * (1 - ease(H.off, H.done, t)), x = NR.lerp(c.px, c.x, k), y = NR.lerp(c.py, c.y, k), z = w ? NR.lerp(w.pz, w.z, k) + NR.carRise(c, w.roll) : 0, top = NR.carMiddle(c) * 2 + 0.1;
                g.worldToLocal(over.set(x, this.height(x, y) + z + top + 2.6, y));
                tip.lerpVectors(REST, over, out); tip.y += Math.sin(out * PI) * 1.5; drop = NR.lerp(0.35, 2.6, ease(H.on - 1.2, H.on - 0.1, t) * (1 - ease(H.off - 0.8, H.off, t)));
                if (t > H.down && t < H.off && dt > 0 && Math.random() < 0.25) this.view.sparks(x, y, 1, 0.3);
            }
            g.reach(tip, drop);
            if (q.phase !== "work" || used[0] > 3) return;
            // Out of the cab, each to a corner of the car, and back in when it stands again.
            const T0 = q.car, f = q.from || c, at = Math.atan2(f.y - T0.y, f.x - T0.x), away = Math.hypot(f.x - T0.x, f.y - T0.y), spots = [[away - 2.6, 1.9], [away + 0.4, -3], [-5, 1.7]];
            spots.forEach(([u, s], i) => {
                door.set(1.6, 0, i % 2 ? -1.6 : 1.6).applyMatrix4(W); const base = i === 2 ? T0.a : at, tx = T0.x + Math.cos(base) * u - Math.sin(base) * s, ty = T0.y + Math.sin(base) * u + Math.cos(base) * s;
                if (this.full(tx, ty, c)) return;
                const m = Math.hypot(tx - door.x, ty - door.z), go = clamp((t - 0.4 - i * 0.4) * 2.6 / m, 0, 1), back = clamp((t - H.off + 0.9 - i * 0.2) * 4.6 / m, 0, 1), r = go * (1 - back), moving = go > 0 && go < 1 || back > 0 && back < 1; if (r <= 0) return;
                const x = NR.lerp(door.x, tx, r), y = NR.lerp(door.z, ty, r), way = Math.atan2(ty - door.z, tx - door.x) + (back > 0 ? PI : 0), face = i === 2 ? T0.a + PI : Math.atan2(c.y - y, c.x - x), hook = t > H.on - 1 && t < H.on + 0.4 && i < 2;
                this.men.put(used[0]++, x, y, moving ? way : face, moving ? r * m : time * 4 + i, moving ? 1 : hook ? -5 : i === 2 ? -1 : t < H.down ? -2 : 0, this.height(x, y));
            });
        }

        ambulance(q, g, work, k, dt, time, used) {
            const on = time * 2.6 % 1; g.lights.forEach((m, i) => { const a = (on + (i % 2) * 0.5) % 1 < 0.28 || (on + (i % 2) * 0.5) % 1 > 0.36 && (on + (i % 2) * 0.5) % 1 < 0.48; m.material.color.setRGB(...(i % 2 ? a ? [0.2, 0.5, 7] : [0.01, 0.03, 0.25] : a ? [7, 0.15, 0.15] : [0.25, 0.01, 0.01])); });
            g.swing = clamp(g.swing + (work ? dt : -dt) * 1.6, 0, 1); g.doors.forEach(d => { d.rotation.y = -d.side * ease(0, 1, g.swing) * 1.95; });
            const B = q.bed, show = work && !!B; g.bed.visible = show; if (!show) return;
            const x = NR.lerp(B.px, B.x, k), y = NR.lerp(B.py, B.y, k), h = NR.lerp(B.ph, B.h, k); g.bed.position.set(x, this.height(x, y) + h, y); g.bed.rotation.y = -NR.lerpAngle(B.pa, B.a, k); g.legs.scale.y = Math.max(0.02, h); g.legs.position.y = -h;
            for (const o of q.staff) {
                if (used[1] >= MEN) break;
                const u = NR.lerp(o.px, o.x, k), v = NR.lerp(o.py, o.y, k), kneel = o.pose === "kneel", hold = o.pose === "carry";
                this.men.put(used[1]++, u, v, o.a, kneel ? time * 7 + o.x : o.walk, o.vf ? hold ? 2 : 1 : kneel ? -4 : hold ? -5 : 0, this.height(u, v) - (kneel ? 0.66 : 0));
            }
        }

        /** Dark stains on the road. They spread slowly and are washed away a while after the ambulance has left. */
        stains(sim) {
            sim.stains.forEach((s, i) => {
                let m = this.pools[i]; if (!m) { m = this.pools[i] = new T.Mesh(new T.PlaneGeometry(2, 2).rotateX(-PI / 2), new T.MeshStandardMaterial({ map: this.blot, color: 0x4a0508, transparent: true, roughness: 0.25, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.renderOrder = 1; m.receiveShadow = true; this.add(m); }
                const age = sim.time - s.since, left = s.until - sim.time; m.visible = true; m.position.set(s.x, this.height(s.x, s.y) + 0.03, s.y); m.rotation.y = s.turn; m.scale.setScalar(0.12 + 0.68 * (1 - Math.exp(-age / 7))); m.material.opacity = 0.88 * clamp(left / 9, 0, 1);
            });
            for (let i = sim.stains.length; i < this.pools.length; i++) this.pools[i].visible = false;
        }
    };
})();

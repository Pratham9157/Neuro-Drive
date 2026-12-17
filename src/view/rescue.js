/**
 * The trucks of the emergency services, in their bays and out on a job: crane
 * trucks, ambulances with their medics and stretchers, fire engines with their
 * crews, police cars. emergency.js and casualty.js say where everything is and how far the work has got; this only
 * draws it.
 */
(function () {
    const T = THREE, PI = Math.PI, clamp = NR.clamp, ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const WHITE = 0xf3f4f1, RED = 0xd3202b, LIME = 0xc6e03a, DARK = 0x15191c, GLASS = 0x0f161b, STEEL = 0xaeb6ba, CREW = { crane: [0, 9], ambulance: [9, 15], engine: [15, 24], police: [24, 30] }, MEN = 30, FAR = 430;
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
    function engine() {
        const k = new NR.Kit(), g = new T.Group(), FIRE = 0xc81e1c, TRIM = 0xf2d21a;
        k.box(8.4, 0.35, 2.2, DARK, 0, 0.6, 0); k.box(2.2, 2, 2.4, FIRE, 3, 0.85, 0); k.box(5.6, 1.95, 2.4, FIRE, -1.2, 0.85, 0); k.box(2.22, 0.2, 2.42, WHITE, 3, 2.75, 0);
        k.box(0.06, 0.95, 2.1, GLASS, 4.11, 1.75, 0); for (const z of [-1.21, 1.21]) { k.box(1.5, 0.75, 0.03, GLASS, 3.1, 1.85, z); k.box(7.9, 0.2, 0.03, TRIM, -0.1, 1.25, z); for (let i = 0; i < 4; i++) k.box(1.2, 1, 0.03, 0x9aa2a6, -3.3 + i * 1.36, 1.6, z); }
        for (const z of [-0.36, 0.36]) k.box(6.2, 0.09, 0.07, STEEL, -0.9, 3.05, z); for (let i = 0; i < 12; i++) k.box(0.06, 0.06, 0.72, STEEL, -3.9 + i * 0.54, 3.05, 0); k.box(0.3, 0.2, 1, DARK, 1.6, 2.85, 0); k.box(0.3, 0.2, 1, DARK, -3.4, 2.85, 0);   // the ladder
        for (const x of [2.8, -2.4]) for (const z of [-0.98, 0.98]) { k.put(new T.CylinderGeometry(0.5, 0.5, 0.34, 18).rotateX(PI / 2), 0x111315, x, 0.5, z); k.put(new T.CylinderGeometry(0.24, 0.24, 0.36, 12).rotateX(PI / 2), STEEL, x, 0.5, z); }
        k.put(new T.TorusGeometry(0.34, 0.1, 8, 18), 0xd8c9a0, -4.1, 1.75, 0, { ry: PI / 2 }); k.box(0.14, 0.25, 2.3, WHITE, 4.15, 0.55, 0); for (const z of [-0.85, 0.85]) { k.box(0.06, 0.22, 0.4, 0xfff2d0, 4.14, 1.05, z, { glow: 1 }); k.box(0.06, 0.4, 0.16, 0xff2a18, -4.03, 1, z * 1.25, { glow: 1 }); }
        build(k, g); g.lights = [[3.2, 3.02, -0.7], [3.2, 3.02, 0.7], [-3.9, 2.9, -1], [-3.9, 2.9, 1]].map(([x, y, z], i) => { const m = new T.Mesh(new T.BoxGeometry(0.4, 0.22, i < 2 ? 0.7 : 0.3), new T.MeshBasicMaterial()); m.position.set(x, y, z); g.add(m); return m; });
        return g;
    }
    const paint = NR.lazy(() => { const std = (color, o) => new T.MeshStandardMaterial({ color, roughness: 0.4, ...o }); return { body: std(0xf0f3f5, { metalness: 0.3 }), glass: std(0x0a1016, { metalness: 0.9, roughness: 0.1 }), dark: std(0x141618, { roughness: 0.8 }) }; });
    function police() {
        const g = new T.Group(), H = NR.Models.MODELS.hatch(), k = new NR.Kit(), M = paint(); for (const part of ["body", "glass", "dark"]) { const m = new T.Mesh(H[part], M[part]); m.castShadow = true; g.add(m); }
        k.box(2.2, 0.32, 1.99, 0x173a78, 0, 0.6, 0); k.box(0.32, 0.08, 1.15, DARK, -0.2, 1.48, 0); for (const z of [-0.7, 0.7]) { k.box(0.05, 0.14, 0.34, 0xfff2d0, 2.24, 0.62, z, { glow: 1 }); k.box(0.05, 0.12, 0.34, 0xff2a18, -2.24, 0.72, z, { glow: 1 }); } build(k, g);
        g.lights = [-0.34, 0.34].map(z => { const m = new T.Mesh(new T.BoxGeometry(0.26, 0.15, 0.5), new T.MeshBasicMaterial()); m.position.set(-0.2, 1.6, z); g.add(m); return m; }); return g;
    }
    const BUILD = { crane: () => NR.craneTruck(true), lamp: () => NR.craneTruck(false), engine, ambulance, police };
    function cones() { const k = new NR.Kit(); for (const [x, z] of [[-6, -1.2], [-7.4, -0.5], [-8.8, 0.3], [-6, 1.2]]) { k.box(0.42, 0.05, 0.42, 0xd8541a, x, 0, z); k.cyl(0.04, 0.17, 0.62, 0xe0581c, x, 0.05, z, { n: 10 }); k.cyl(0.085, 0.115, 0.13, WHITE, x, 0.3, z, { n: 10 }); } return build(k); }

    NR.Rescues = class extends T.Group {
        constructor(view, scape) {
            super(); this.view = view; this.scape = scape; this.live = new Map(); this.spare = { crane: [], ambulance: [], engine: [], police: [] }; this.idle = new Map(); this.blaze = new NR.Blaze(view); this.add(this.blaze); this.pools = [];
            const men = this.men = new NR.People(MEN); men.brolly.visible = false; this.add(men);
            for (let i = 0; i < MEN; i++) for (const [part, c] of Object.entries(i >= CREW.police[0] ? { shirt: [0.02, 0.05, 0.16], pants: [0.015, 0.02, 0.05], hair: [0.02, 0.04, 0.12] } : i >= CREW.engine[0] ? { shirt: [0.42, 0.27, 0.06], pants: [0.2, 0.14, 0.05], hair: [0.75, 0.05, 0.03] } : i < CREW.crane[1] ? { shirt: [1, 0.28, 0.02], pants: [0.03, 0.05, 0.1], hair: [0.95, 0.7, 0.05] } : { shirt: [0.05, 0.42, 0.22], pants: [0.04, 0.2, 0.12], hair: [0.05, 0.04, 0.03] })) men.paint(i, part, c);
            this.blot = NR.canvasTex(128, 128, (g, w) => { const r = NR.rng(5); g.fillStyle = "#fff"; for (let i = 0; i < 16; i++) { const a = r() * 6.3, d = r() * 26; g.beginPath(); g.arc(w / 2 + Math.cos(a) * d, w / 2 + Math.sin(a) * d, 10 + r() * 17, 0, 7); g.fill(); } for (let i = 0; i < 7; i++) { const a = r() * 6.3, d = 42 + r() * 15; g.beginPath(); g.arc(w / 2 + Math.cos(a) * d, w / 2 + Math.sin(a) * d, 2 + r() * 3, 0, 7); g.fill(); } });
        }
        height(x, y) { const c = this.scape.city; return (c.ground ? c.ground(x, y) : 0) + (c.onPath(x, y) ? 0.14 : 0); }
        /** The model of one of the city's own trucks. It is the same one at home and on the road. */
        model(u) { let g = this.live.get(u); if (!g) { g = BUILD[u.kind](); g.swing = 0; g.updateMatrixWorld = function (f) { if (this.visible) T.Object3D.prototype.updateMatrixWorld.call(this, f); }; this.live.set(u, g); this.add(g); if (u.kind !== "lamp") { g.cones = cones(); g.cones.visible = false; this.add(g.cones); } if (g.bed) this.add(g.bed); if (g.reach) g.reach(REST, 0.35); } return g; }
        place(g, c, k) { const x = NR.lerp(c.px, c.x, k), y = NR.lerp(c.py, c.y, k), a = NR.lerpAngle(c.pa, c.a, k), L = this.view.lift(x, y, a); g.position.set(x, L.h + NR.Depot.rise(this.scape.city, x, y), y); g.rotation.order = "YZX"; g.rotation.set(0, -a, L.p); T.Object3D.prototype.updateMatrixWorld.call(g); }
        /**
         * Trucks at home only stand there, so all of one kind are drawn at once.
         * The pieces of the first one, in its resting pose, are joined up by
         * material; the lights become one piece with their colours painted on.
         */
        yard(kind, g) {
            const sets = new Map(), back = new T.Matrix4().copy(g.matrixWorld).invert(), n = this.sim.fleet.filter(u => u.kind === kind).length;
            g.traverse(m => {
                if (!m.isMesh) return; const s = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(), plain = m.material.isMeshBasicMaterial && !m.material.map; s.applyMatrix4(new T.Matrix4().multiplyMatrices(back, m.matrixWorld));
                if (plain) { const c = m.material.color, a = new Float32Array(s.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) c.toArray(a, i); s.setAttribute("color", new T.BufferAttribute(a, 3)); }
                const key = plain ? "light" : m.material.uuid + Object.keys(s.attributes).sort(); if (!sets.has(key)) sets.set(key, { mat: plain ? new T.MeshBasicMaterial({ vertexColors: true }) : m.material, shade: false, parts: [] }); const S = sets.get(key); S.parts.push(s); S.shade = S.shade || m.castShadow;
            });
            return [...sets.values()].map(({ mat, shade, parts }) => {
                const all = new T.BufferGeometry(); for (const [name, a] of Object.entries(parts[0].attributes)) { const out = new a.array.constructor(parts.reduce((t, p) => t + p.attributes[name].array.length, 0)); let o = 0; for (const p of parts) { out.set(p.attributes[name].array, o); o += p.attributes[name].array.length; } all.setAttribute(name, new T.BufferAttribute(out, a.itemSize, a.normalized)); }
                const m = new T.InstancedMesh(all, mat, n); m.castShadow = shade; m.receiveShadow = shade; m.frustumCulled = false; this.add(m); return m;
            });
        }
        /** Trucks that stand in their bays, lights out. */
        parked(sim, k) {
            const eye = this.view.camera.position, home = this.home = this.home || new Map(); for (const set of home.values()) set.n = 0;
            for (const u of sim.fleet) {
                const g = this.model(u), c = u.car, near = Math.hypot(c.x - eye.x, c.y - eye.z) < FAR; g.visible = near; if (u.q || !near) { if (g.cones) g.cones.visible = g.cones.visible && !!u.q; continue; }
                if (g.rest !== u.bay) { this.place(g, c, k); g.rest = u.bay; g.swing = 0; if (g.lights) this.flash(g, -1); if (g.beacons) for (const m of g.beacons) m.material.color.setRGB(0.2, 0.09, 0.02); if (g.doors) for (const d of g.doors) d.rotation.y = 0; if (g.cones) g.cones.visible = false; if (g.bed) g.bed.visible = false; if (g.reach) g.reach(REST, 0.35); T.Object3D.prototype.updateMatrixWorld.call(g); }
                g.visible = false; if (!home.has(u.kind)) home.set(u.kind, { n: 0, list: this.yard(u.kind, g) }); const set = home.get(u.kind); for (const m of set.list) m.setMatrixAt(set.n, g.matrixWorld); set.n++;
            }
            for (const { n, list } of home.values()) for (const m of list) { if (m.count !== n || n) m.instanceMatrix.needsUpdate = true; m.count = n; m.visible = n > 0; }
        }

        update(sim, k, dt, time) {
            const used = { crane: CREW.crane[0], ambulance: CREW.ambulance[0], engine: CREW.engine[0], police: CREW.police[0] }; this.sim = sim; if (sim.fleet) this.parked(sim, k);
            for (const q of sim.rescues) {
                let g = q.unit ? this.model(q.unit) : this.live.get(q); g && (g.rest = null); if (!g) { g = this.spare[q.kind].pop() || (q.kind === "crane" ? NR.craneTruck(true) : q.kind === "engine" ? engine() : ambulance()); g.swing = 0; this.live.set(q, g); this.add(g); if (!g.cones) { g.cones = cones(); g.cones.visible = false; } this.add(g.cones); if (g.bed) this.add(g.bed); }
                const work = q.phase === "work"; this.place(g, q.car, k);
                g.cones.visible = work; if (work) { g.cones.position.copy(g.position); g.cones.rotation.copy(g.rotation); }
                if (q.kind === "crane") this.crane(q, g, work ? q.t : 99, k, dt, time, used); else if (q.kind === "engine" || q.kind === "police") { this.flash(g, q.easy ? -1 : time); this.staff(q, k, time, used); } else this.ambulance(q, g, work, k, dt, time, used);
            }
            for (const [q, g] of this.live) if (!q.bay && !sim.rescues.includes(q)) { this.remove(g, g.cones); if (g.bed) this.remove(g.bed); this.spare[q.kind].push(g); this.live.delete(q); }
            for (const [kind, [, end]] of Object.entries(CREW)) for (let i = used[kind]; i < end; i++) this.men.put(i, 0, 0, 0, 0, 0, -9);
            this.men.visible = sim.rescues.length > 0; this.men.finish(MEN); this.stains(sim);
            for (const c of sim.wrecks) this.fumes(c, dt); this.blaze.update(sim, k, dt, time, (x, y) => this.height(x, y));
        }
        /** Smoke, sparks and rubber from a car that is sliding or lying on its roof. */
        fumes(c, dt) {
            const w = c.wreck, v = Math.hypot(c.vx, c.vy), wrong = Math.round(w.roll / (PI / 2)) % 4, me = this.view; if (!dt || w.held) return;
            if (v > 2 && !w.z) { if (wrong || Math.abs(w.rv) > 1) { if (Math.random() < dt * 40) me.sparks(c.x + (Math.random() - 0.5) * 2, c.y + (Math.random() - 0.5) * 2, 2, 0.15); } else me.carEffects(c.x, c.y, c.a, { ...c, vf: v }, dt); }
            if (v < 1 && wrong && Math.random() < dt * 3.5) me.puff(c.x + Math.cos(c.a) * 1.5, 0.9, c.y + Math.sin(c.a) * 1.5, 0.3, 1.1, 0.2, 0.7);
        }

        crane(q, g, t, k, dt, time, used) {
            const H = NR.CRANE, c = q.at, w = c.wreck, W = g.matrixWorld;
            g.beacons.forEach((m, i) => m.material.color.setRGB(...((time * 2.2 + i * 0.5) % 1 < 0.45 ? [2.2, 0.9, 0.05] : [0.2, 0.09, 0.02])));
            tip.copy(REST); let drop = 0.35, slack = false;
            if (t < H.done && q.phase === "work") {
                const out = ease(0.6, H.on - 1, t) * (1 - ease(H.off, H.done, t)), x = NR.lerp(c.px, c.x, k), y = NR.lerp(c.py, c.y, k), z = w ? NR.lerp(w.pz, w.z, k) + NR.carRise(c, w.roll) : 0, top = NR.carMiddle(c) * 2 + 0.1;
                g.worldToLocal(over.set(x, this.height(x, y) + z + top + 2.6, y));
                slack = g.within(over, NR.ARM); tip.lerpVectors(REST, over, out); tip.y += Math.sin(out * PI) * 1.5; drop = NR.lerp(0.35, 2.6, ease(H.on - 1.2, H.on - 0.1, t) * (1 - ease(H.off - 0.8, H.off, t)));
                if (t > H.down && t < H.off && dt > 0 && Math.random() < 0.25) this.view.sparks(x, y, 1, 0.3);
            }
            if (slack && t > H.on - 0.2 && t < H.on + 1) g.reach(tip, drop, g.worldToLocal(over.set(c.x, this.height(c.x, c.y) + 1, c.y))); else g.reach(tip, drop);
            if (q.phase !== "work" || used.crane + 3 > CREW.crane[1]) return; const sim = this.sim; if (g.job !== c) { g.job = c; g.walks = []; }
            // Out of the cab, each to a corner of the car, and back in when it stands again.
            const T0 = q.car, f = q.from || c, at = Math.atan2(f.y - T0.y, f.x - T0.x), away = Math.hypot(f.x - T0.x, f.y - T0.y), spots = [[away - 2.6, 1.9], [away + 0.4, -3], [-5, 1.7]];
            spots.forEach(([u, s], i) => {
                door.set(1.6, 0, i % 2 ? -1.6 : 1.6).applyMatrix4(W); const base = i === 2 ? T0.a : at, tx = T0.x + Math.cos(base) * u - Math.sin(base) * s, ty = T0.y + Math.sin(base) * u + Math.cos(base) * s;
                const path = g.walks[i] = g.walks[i] || sim.trail(sim.footpath([door.x, door.z], [tx, ty])), m = path.len || 0.01, go = clamp((t - 0.4 - i * 0.4) * 2.6 / m, 0, 1), back = clamp((t - H.off + 0.9 - i * 0.2) * 4.6 / m, 0, 1), r = go * (1 - back), moving = go > 0 && go < 1 || back > 0 && back < 1; if (r <= 0) return;
                const spot = path.at(r * m), x = spot.x, y = spot.y, way = spot.a + (back > 0 ? PI : 0), face = i === 2 ? T0.a + PI : Math.atan2(c.y - y, c.x - x), hook = t > H.on - 1 && t < H.on + 0.4 && i < 2;
                this.men.put(used.crane++, x, y, moving ? way : face, moving ? r * m : time * 4 + i, moving ? 1 : hook ? -5 : i === 2 ? -1 : t < H.down ? -2 : 0, this.height(x, y));
            });
        }

        /** Blue and red lights. */
        flash(g, time) {
            if (time < 0) { g.lights.forEach((m, i) => m.material.color.setRGB(...(i % 2 ? [0.01, 0.03, 0.2] : [0.2, 0.01, 0.01]))); return; }
            const on = time * 2.6 % 1; g.lights.forEach((m, i) => { const a = (on + (i % 2) * 0.5) % 1 < 0.28 || (on + (i % 2) * 0.5) % 1 > 0.36 && (on + (i % 2) * 0.5) % 1 < 0.48; m.material.color.setRGB(...(i % 2 ? a ? [0.2, 0.5, 7] : [0.01, 0.03, 0.25] : a ? [7, 0.15, 0.15] : [0.25, 0.01, 0.01])); });
        }
        ambulance(q, g, work, k, dt, time, used) {
            this.flash(g, q.easy ? -1 : time);
            g.swing = clamp(g.swing + (work ? dt : -dt) * 1.6, 0, 1); g.doors.forEach(d => { d.rotation.y = -d.side * ease(0, 1, g.swing) * 1.95; });
            const B = q.bed, show = work && !!B; g.bed.visible = show; if (!show) return;
            const x = NR.lerp(B.px, B.x, k), y = NR.lerp(B.py, B.y, k), h = NR.lerp(B.ph, B.h, k); g.bed.position.set(x, this.height(x, y) + h, y); g.bed.rotation.y = -NR.lerpAngle(B.pa, B.a, k); g.legs.scale.y = Math.max(0.02, h); g.legs.position.y = -h;
            this.staff(q, k, time, used);
        }
        staff(q, k, time, used) {
            for (const o of q.staff) {
                if (used[q.kind] >= CREW[q.kind][1] || o.in) break;
                const u = NR.lerp(o.px, o.x, k), v = NR.lerp(o.py, o.y, k), kneel = o.pose === "kneel", hold = o.pose === "carry", hose = o.pose === "hose";
                this.men.put(used[q.kind]++, u, v, o.a, kneel ? time * 7 + o.x : o.walk, o.vf ? hold ? 2 : 1 : kneel ? -4 : hose ? -6 : hold ? -5 : 0, this.height(u, v) - (kneel ? 0.4 : 0));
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

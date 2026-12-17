/**
 * Broken street lamps and the crew that mends them. The engine (crew.js) says
 * which lamp is down and how far the work has got; everything here is worked
 * out from that: the fall, the crane's reach, and where each worker stands.
 */
(function () {
    const T = THREE, UP = new T.Vector3(0, 1, 0), X = new T.Vector3(1, 0, 0), clamp = NR.clamp, ease = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const YELLOW = 0xe8a81c, DARK = 0x1b1f22, WHITE = 0xe9e7df, RED = 0xc8321f, GRAB = 6, REST = new T.Vector3(4, 3.25, 0);
    // When each part of the job happens, in seconds after the road closes.
    const OVER = 4, HOOKED = 5.4, UPRIGHT = 10.6, WELD = [11.4, 15.6], LIT = 16.2, BACK = 17, HOME = 19.2;
    const v = new T.Vector3(), w = new T.Vector3(), q = new T.Quaternion();

    const solid = NR.lazy(() => new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1 })), shine = NR.lazy(() => new T.MeshBasicMaterial({ vertexColors: true }));
    const build = (k, into = new T.Group()) => { for (const [list, mat] of [[k.solid, solid], [k.shine, shine]]) if (list.length) { const m = new T.Mesh(T.mergeGeometries(list), mat()); m.castShadow = mat === solid; into.add(m); } return into; };

    /** flat: the crane stands right behind the cab, which leaves the deck free to carry a wreck. */
    function truck(flat) {
        const k = new NR.Kit(), g = new T.Group(), TURRET = new T.Vector3(flat ? 1.5 : -1.7, 2.5, 0);
        k.box(8.2, 0.35, 2.3, DARK, 0, 0.7, 0); k.box(1.8, 1.9, 2.4, YELLOW, 3.2, 0.85, 0); k.box(1, 0.8, 2.2, 0x10161b, 3.75, 1.75, 0); k.box(1, 0.75, 2.44, 0x10161b, 3.1, 1.8, 0);
        k.box(5.6, 0.2, 2.4, 0x4a5054, -1.2, 1.05, 0); for (const z of [-1.15, 1.15]) k.box(flat ? 5.2 : 3, flat ? 0.16 : 0.45, 0.08, YELLOW, flat ? -1.4 : 0.6, 1.25, z);
        k.cyl(0.55, 0.7, 1.2, YELLOW, TURRET.x, 1.25, 0); k.box(flat ? 0.7 : 1, 0.7, 0.9, YELLOW, TURRET.x - (flat ? 0.1 : 0.4), 2, 0); if (!flat) k.box(0.7, 0.25, 1.9, 0x8a6a1a, -3.5, 1.25, 0);
        for (const x of [3, -1.4, -3]) for (const z of [-1, 1]) k.put(new T.CylinderGeometry(0.5, 0.5, 0.36, 16).rotateX(Math.PI / 2), 0x111315, x, 0.5, z);
        for (const z of [-0.85, 0.85]) { k.box(0.06, 0.2, 0.4, 0xfff2d0, 4.12, 1.05, z, { glow: 1 }); k.box(0.06, 0.2, 0.35, 0xff2a18, -4.12, 0.8, z, { glow: 1 }); }
        for (let i = 0; i < 6; i++) k.box(0.05, 0.28, 0.38, i % 2 ? RED : WHITE, -4.13, 1.05, -0.95 + i * 0.38);
        build(k, g);
        g.beacons = [-0.7, 0.7].map(z => { const m = new T.Mesh(new T.CylinderGeometry(0.13, 0.15, 0.22, 10), new T.MeshBasicMaterial()); m.position.set(2.7, 2.86, z); g.add(m); return m; });
        const arm = (t, color) => { const m = new T.Mesh(new T.BoxGeometry(1, t, t).translate(0.5, 0, 0), new T.MeshStandardMaterial({ color, roughness: 0.6 })); m.castShadow = true; g.add(m); return m; };
        g.outer = arm(0.42, YELLOW); g.inner = arm(0.26, WHITE); g.rope = arm(0.04, DARK); g.hook = new T.Mesh(new T.OctahedronGeometry(0.2), new T.MeshStandardMaterial({ color: RED, roughness: 0.6 })); g.add(g.hook);
        /** Points the crane at a place in the truck's own space, with the rope hanging `drop` metres. */
        g.reach = (tip, drop, hook) => {
            const d = w.copy(tip).sub(TURRET), len = d.length(); q.setFromUnitVectors(X, d.divideScalar(len));
            for (const [m, l] of [[g.outer, Math.min(len, 4.6)], [g.inner, len]]) { m.position.copy(TURRET); m.quaternion.copy(q); m.scale.x = l; }
            g.rope.position.copy(tip); g.rope.quaternion.setFromUnitVectors(X, v.set(0, -1, 0)); g.rope.scale.x = Math.max(0.01, drop); g.hook.position.set(tip.x, tip.y - drop, tip.z);
            if (hook) { v.copy(hook).sub(tip); g.rope.scale.x = Math.max(0.01, v.length()); g.rope.quaternion.setFromUnitVectors(X, v.normalize()); g.hook.position.copy(hook); }
        };
        /** Keeps the arm from reaching out further than it is long. */
        g.within = (tip, most) => { const d = w.copy(tip).sub(TURRET), flat = Math.hypot(d.x, d.z); if (flat > most) { tip.x = TURRET.x + d.x / flat * most; tip.z = TURRET.z + d.z / flat * most; return true; } return false; };
        return g;
    }

    NR.craneTruck = truck;

    function barrier() {
        const k = new NR.Kit();
        for (const i of [-2, -1, 0, 1, 2]) { const z = i * 2.8; for (const y of [0.45, 0.95]) for (let s = 0; s < 6; s++) k.box(0.07, 0.3, 0.4, s % 2 ? RED : WHITE, 0, y, z - 1 + s * 0.4); for (const e of [-1, 1]) k.box(0.5, 1.2, 0.07, DARK, 0, 0, z + e * 0.95); }
        for (const z of [-4.2, -1.4, 1.4, 4.2]) for (const x of [-1.3, 1.3]) { k.box(0.42, 0.05, 0.42, 0xd8541a, x, 0, z); k.cyl(0.04, 0.17, 0.62, 0xe0581c, x, 0.05, z, { n: 10 }); k.cyl(0.085, 0.115, 0.13, WHITE, x, 0.3, z, { n: 10 }); }
        const g = build(k); g.lamps = [-2.8, 2.8].map(z => { const m = new T.Mesh(new T.BoxGeometry(0.16, 0.2, 0.26), new T.MeshBasicMaterial()); m.position.set(0, 1.4, z); g.add(m); return m; });
        return g;
    }

    NR.Repairs = class extends T.Group {
        /** view: for height of the road, sparks and the evening. */
        constructor(view, scape) {
            super(); this.view = view; this.scape = scape; this.poles = new Map(); this.sites = new Map();
            this.men = new NR.People(6); this.men.brolly.visible = false;
            for (let i = 0; i < 6; i++) { this.men.paint(i, "shirt", [1, 0.28, 0.02]); this.men.paint(i, "pants", [0.03, 0.05, 0.1]); this.men.paint(i, "hair", [0.95, 0.7, 0.05]); }   // hi-vis vests and yellow helmets
            this.add(this.men);
        }
        height(x, y) { const c = this.scape.city; return c.ground ? c.ground(x, y) : 0; }
        /** Stands in for a lamp that has been knocked over. */
        pole(p) {
            const [set, i] = this.scape.lampAt(p.i), g = new T.Group(), s = set.spots[i]; set.show(i, false);
            const bulb = new T.Mesh(set.bulbShape, new T.MeshBasicMaterial({ color: 0x15171a })), m = new T.Mesh(set.poleShape, set.steel); m.castShadow = true; g.add(m, bulb);
            g.position.set(p.x, s[3] || 0, p.y); Object.assign(g, { bulb, done: () => { set.show(i, true); bulb.material.dispose(); } }); this.add(g);
            const along = this.height(p.x + Math.cos(p.fall) * 6, p.y + Math.sin(p.fall) * 6) - this.height(p.x, p.y); g.flat = Math.PI / 2 - Math.atan2(along, 6) - 0.02;
            g.tip = angle => { v.set(Math.sin(p.fall), 0, -Math.cos(p.fall)); g.quaternion.setFromAxisAngle(v, angle).multiply(q.setFromAxisAngle(UP, -p.a)); g.lean = angle; };
            g.grab = out => out.set(Math.cos(p.fall) * Math.sin(g.lean) * GRAB, Math.cos(g.lean) * GRAB, Math.sin(p.fall) * Math.sin(g.lean) * GRAB).add(g.position);
            return g;
        }
        update(sim, k, dt, time) {
            if (!sim.lamps) return; this.sim = sim;
            for (const p of sim.lamps) if (p.down && !this.poles.has(p)) this.poles.set(p, this.pole(p));
            for (const [p, g] of this.poles) {
                if (!p.down) { g.done(); this.remove(g); this.poles.delete(p); continue; }
                const t = sim.time - p.down, fall = Math.min(1, (t / 0.95) ** 2.2), bounce = t > 0.95 ? Math.abs(Math.sin((t - 0.95) * 9)) * Math.exp(-(t - 0.95) * 5) * 0.09 : 0;
                if (!sim.crews.some(c => c.lamp === p && c.phase === "work")) { g.tip(g.flat * (fall - bounce)); g.bulb.material.color.setScalar(t < 0.7 && Math.sin(t * 60) > 0 ? 2 : 0.05); }
            }
            let n = 0;
            for (const c of sim.crews) { if (!this.sites.has(c)) this.sites.set(c, this.open(c)); n = this.site(c, this.sites.get(c), k, dt, time, n); }
            for (const [c, s] of this.sites) if (!sim.crews.includes(c)) { if (!c.unit) this.remove(s.truck); this.remove(...s.ends); this.spare = s; this.sites.delete(c); }
            this.men.finish(n);
        }
        open(c) { const s = this.spare || { ends: [barrier(), barrier()] }; this.spare = null; s.up = 0; s.walks = null; if (c.unit) s.truck = this.view.rescue.model(c.unit); else this.add(s.truck = truck()); s.truck.rest = null; this.add(...s.ends); return s; }
        site(c, s, k, dt, time, n) {
            const t = c.truck, x = NR.lerp(t.px, t.x, k), y = NR.lerp(t.py, t.y, k), a = NR.lerpAngle(t.pa, t.a, k), L = this.view.lift(x, y, a), g = s.truck, work = c.phase === "work", u = work ? c.t : c.phase === "leave" ? 99 : 0, p = c.lamp, pole = this.poles.get(p);
            g.position.set(x, L.h + NR.Depot.rise(this.scape.city, x, y), y); g.rotation.order = "YZX"; g.rotation.set(0, -a, L.p); g.updateMatrixWorld();
            g.beacons.forEach((m, i) => m.material.color.setRGB(...((time * 2.2 + i * 0.5) % 1 < 0.45 ? [2.2, 0.9, 0.05] : [0.2, 0.09, 0.02])));
            // ── The crane ──
            const tip = this.at = this.at || new T.Vector3(), rest = REST; let drop = 0.35;
            if (pole && work && u < HOME) {
                pole.tip(pole.flat * (1 - ease(HOOKED, UPRIGHT, u)));
                const hold = pole.grab(new T.Vector3()), out = ease(0.6, OVER - 0.6, u) * (1 - ease(BACK, HOME, u)), over = g.worldToLocal(hold); over.y += 2.2;
                tip.lerpVectors(rest, over, out); tip.y += Math.sin(out * Math.PI) * 2.2; drop = NR.lerp(0.35, 2.2, u < LIT ? ease(OVER - 0.8, HOOKED - 0.2, u) : 1 - ease(LIT, BACK, u));
                const on = u > LIT && (u > LIT + 1.1 || Math.sin(u * 47) > 0.1), lamps = this.view.env.lamps; pole.bulb.material.color.setRGB(...(on ? [0.5 + 2.2 * lamps, 0.5 + 1.5 * lamps, 0.45 + 0.8 * lamps] : [0.05, 0.05, 0.06]));
                if (u > WELD[0] && u < WELD[1] && dt > 0 && Math.sin(u * 5) > -0.4 && Math.random() < 0.35) this.view.sparks(p.x, p.y, 1, 0.16);
            } else tip.copy(rest);
            g.reach(tip, drop);
            // ── Closed at both ends ──
            s.up = clamp(s.up + (work ? dt : -dt) * 2.5, 0, 1);
            s.ends.forEach((e, i) => {
                e.visible = s.up > 0.01; if (!e.visible) return;
                const P = c.back.at(c.mid + (i ? 1 : -1) * 8.8), ex = P.x + Math.sin(P.a) * NR.CITY.lane, ey = P.y - Math.cos(P.a) * NR.CITY.lane, E = this.view.lift(ex, ey, P.a);
                e.position.set(ex, E.h, ey); e.rotation.set(0, -P.a, E.p); e.scale.y = Math.max(0.01, ease(0, 1, s.up)); e.lamps.forEach((m, j) => m.material.color.setRGB(...((time * 1.8 + j * 0.5) % 1 < 0.4 ? [2, 0.75, 0.04] : [0.18, 0.08, 0.02])));
            });
            // ── The crew ──  out of the cab, each to a place, and back when the lamp is lit
            if (!work) { s.walks = null; return n; }
            const sim = this.sim, walk = (i, tx, ty) => { s.walks = s.walks || []; return s.walks[i] = s.walks[i] || sim.trail(sim.footpath([dx, dy], [tx, ty])); };
            const road = -1, ca = Math.cos(p.a), sa = Math.sin(p.a), P = c.back.at(c.mid + 7), door = v.set(1.6, 0, -1.6).applyMatrix4(g.matrixWorld), dx = door.x, dy = door.z, cf = Math.cos(p.fall), sf = Math.sin(p.fall);
            const posts = [[p.x + cf * 4 - sa * road * 1.5, p.y + sf * 4 + ca * road * 1.5, p.x + cf * 3, p.y + sf * 3, -2], [p.x - sa * road * 0.8, p.y + ca * road * 0.8, p.x, p.y, -2], [P.x + Math.sin(P.a) * 2.3, P.y - Math.cos(P.a) * 2.3, P.x + Math.cos(P.a) * 9 + Math.sin(P.a) * 2.3, P.y + Math.sin(P.a) * 9 - Math.cos(P.a) * 2.3, -1]];
            posts.forEach(([tx, ty, fx, fy, pose], i) => {
                const W = walk(i, tx, ty), m = W.len || 0.01, go = clamp((u - 0.5 - i * 0.5) * 2.3 / m, 0, 1), back = clamp((u - BACK + 0.4 - i * 0.3) * 4.4 / m, 0, 1), f = go * (1 - back), moving = go > 0 && go < 1 || back > 0 && back < 1;
                if (!f) return;
                const at = W.at(f * m), wx = at.x, wy = at.y, way = at.a + (back > 0 ? Math.PI : 0), path = this.scape.city.onPath(wx, wy) ? 0.14 : 0;
                this.men.put(n++, wx, wy, moving ? way : Math.atan2(fy - wy, fx - wx), moving ? f * m : time * 4 + i, moving ? 1 : pose, this.height(wx, wy) + path);
            });
            return n;
        }
    };
})();

/**
 * The cable car as it looks: cables, pylons, the pier in the river, the cabins
 * and the people who use it. Where everything goes comes from
 * city.cableway() (core/cableway.js). The station on the mountain is in mountain.js.
 */
(function () {
    const T = THREE, RED = 0xc23a2c, CREAM = 0xf1ece0, STEEL = 0x9aa3a6, DARK = 0x23292c, TEAL = 0x3f6f78, CONCRETE = 0x8b8a84, WARM = 0xffc070;
    const HANG = 4.4, PYLONS = [606, 582, 552, 478, 414];          // cable above the cabin floor; where the pylons stand: on rock, behind the houses, and in the river

    NR.Cableway = class extends T.Group {
        /** hill: the mountain, for its materials. sign(kit, words, width, x, y, z) comes from there too. */
        constructor(city, hill, sign) {
            super(); const L = this.line = city.cableway(), k = new NR.Kit(), q = L.q, at = {}, S = L.side; this.city = city;
            const N = 260; let was = null; for (let i = 0; i <= N; i++) { L.place(i / N * L.lap, at); const p = [at.x, at.h + HANG, at.y]; if (was) k.bar(was, p, 0.05, DARK, 4); was = p; }
            for (const x of PYLONS) {
                let t = L.load; while (L.place(t, at).x > x) t += 0.05; const top = at.h + HANG, foot = Math.max(city.terrain(x, q.y) - 3, -5), wet = city.terrain(x, q.y) < 0 && x < city.river.x1;
                k.cyl(0.34, 0.75, top + 1 - foot, STEEL, x, foot, q.y, { n: 10 }); k.box(0.7, 0.5, S * 2 + 2.4, STEEL, x, top + 0.55, q.y); if (wet) k.cyl(1.7, 1.9, 5.8, CONCRETE, x, -5, q.y, { n: 14 });
                for (const s of [-1, 1]) { k.box(0.4, 0.6, 0.24, STEEL, x, top, q.y + s * (S - 0.5)); k.box(2.6, 0.26, 0.2, DARK, x, top + 0.06, q.y + s * S); }
                k.ball(0.16, 0xff3020, x, top + 1.3, q.y, { glow: 1 });
            }
            // The pier where the cabins turn round: a deck on legs with a roof on one side, and the wheel.
            const { x, h } = L.low, f = h - 0.5;
            for (const a of [-3.4, 4.4]) for (const b of [-4.6, 4.6]) k.cyl(0.45, 0.55, f + 5, CONCRETE, x + a, -5, q.y + b, { n: 12 });
            k.box(11.6, 0.4, 11.4, CONCRETE, x + 0.4, f, q.y); k.box(11.8, 0.5, 11.6, TEAL, x + 0.4, f - 0.5, q.y);
            for (const b of [-5.5, 5.5]) { k.box(11.4, 0.08, 0.08, STEEL, x + 0.4, f + 1.4, q.y + b); for (let i = 0; i < 7; i++) k.box(0.08, 1, 0.08, STEEL, x - 5.2 + i * 1.87, f + 0.4, q.y + b); }
            for (const a of [-4.8, 5.4]) for (const b of [-5.1, 5.1]) k.box(0.36, 6.2, 0.36, TEAL, x + a, f + 0.4, q.y + b);
            k.box(12.6, 0.4, 12.6, CREAM, x + 0.3, f + 6.6, q.y); k.box(8, 0.12, 0.5, WARM, x + 0.3, f + 6.46, q.y - 4, { glow: 1 }); k.box(8, 0.12, 0.5, WARM, x + 0.3, f + 6.46, q.y + 4, { glow: 1 });
            const side = new NR.Kit(new T.Matrix4().makeRotationY(-Math.PI / 2).setPosition(x - 6.1, f + 8.3, q.y)); sign(side, "CABLE CAR", 8, 0, 0, 0); k.solid.push(...side.solid);
            k.cyl(0.5, 0.6, 7, STEEL, x, f, q.y, { n: 12 }); k.cyl(0.4, 0.5, 5.8, STEEL, L.top.x, L.floor, q.y, { n: 12 });
            hill.put(k, this);
            // The two big wheels, which turn as fast as the cable moves.
            this.wheels = [[x, h], [L.top.x, L.top.h]].map(([wx, wh]) => { const w = new NR.Kit(); w.put(new T.TorusGeometry(S - 0.1, 0.13, 6, 36).rotateX(Math.PI / 2), RED, 0, 0, 0); for (let i = 0; i < 6; i++) w.box(S * 2 - 0.3, 0.14, 0.16, CREAM, 0, -0.07, 0, { ry: i * Math.PI / 6 }); const g = hill.put(w, new T.Group()); g.position.set(wx, wh + HANG + 0.06, q.y); this.add(g); g.traverse(o => { o.userData.low = true; }); return g; });
            this.cabins(hill);
            this.folk = new NR.People(40); this.add(this.folk);
        }
        /** One cabin: +x is the way it goes, the door is on +z. */
        cabins(hill) {
            const k = new NR.Kit(), g = new NR.Kit(), L = 1.5, W = 1.04, SILL = 0.82, TOP = 2.28;
            k.box(L * 2, 0.14, W * 2, DARK, 0, -0.14, 0); k.box(L * 2 + 0.1, 0.12, W * 2 + 0.1, CREAM, 0, TOP, 0); k.box(L * 2 - 0.5, 0.14, W * 2 - 0.4, RED, 0, TOP + 0.12, 0);
            for (const s of [-1, 1]) {
                k.box(L * 2, SILL, 0.07, RED, 0, 0, s * W); k.box(0.07, SILL, W * 2, RED, s * L, 0, 0); k.box(L * 2 + 0.02, 0.1, 0.1, CREAM, 0, SILL, s * W); k.box(0.1, 0.1, W * 2 + 0.02, CREAM, s * L, SILL, 0);
                for (const e of [-1, 1]) k.box(0.09, TOP, 0.09, RED, s * L, 0, e * W);
                k.box(0.05, TOP, 0.09, DARK, s * 0.5, 0, W);
                g.box(L * 2 - 0.1, TOP - SILL - 0.1, 0.02, 0xbfe4f0, 0, SILL + 0.1, s * W); g.box(0.02, TOP - SILL - 0.1, W * 2 - 0.1, 0xbfe4f0, s * L, SILL + 0.1, 0);
            }
            k.bar([0, TOP + 0.2, 0], [0, HANG - 0.1, 0], 0.07, DARK); k.box(0.9, 0.2, 0.22, DARK, 0, HANG - 0.14, 0);
            k.box(1.2, 0.04, 0.3, WARM, 0, TOP - 0.05, 0, { glow: 1 });
            const { instanced } = NR.Models, n = 20, glass = new T.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.16, roughness: 0.1, metalness: 0.2, depthWrite: false });
            this.cars = [instanced(T.mergeGeometries(k.solid), hill.mat, n), instanced(T.mergeGeometries(k.shine), hill.glowMat, n), instanced(T.mergeGeometries(g.solid), glass, n)];
            this.cars[0].castShadow = true; this.add(...this.cars);
        }
        /** Height of somebody's feet. */
        feet(p, x, y, t) {
            const L = this.line, base = Math.abs(y - L.q.y) < 6.5 && x < L.q.x + 5.6 ? L.floor : this.city.terrain(x, y); if (!p.cabin) return base;
            return NR.lerp(base, L.place(p.cabin.t - t, AT).h, p.rise || 0);
        }
        /** k: how far between two steps of the simulation. eye: the camera. */
        draw(sim, k, time, eye) {
            const Q = sim.cable, L = this.line; if (!Q) return; const late = (1 - k) * NR.DT, { setInstance } = NR.Models;
            Q.cabins.forEach((c, i) => { L.place(c.t - late, AT); for (const m of this.cars) setInstance(m, i, AT.x, AT.y, AT.a, 1, AT.h); });
            for (const m of this.cars) { m.count = Q.cabins.length; m.instanceMatrix.needsUpdate = true; }
            this.wheels[0].rotation.y = (Q.t - late) * 2.6 / L.side; this.wheels[1].rotation.y = (Q.t - late) * 0.8 / L.side;   // the way the cabins go round
            let n = 0; for (const p of Q.folk) {
                const x = NR.lerp(p.px, p.x, k), y = NR.lerp(p.py, p.y, k); if (Math.abs(x - eye.x) + Math.abs(y - eye.z) > 420) continue;
                const cross = p.angry > 0 && p.state === "line"; this.folk.put(n, x, y, p.pa === undefined ? p.a : NR.lerpAngle(p.pa, p.a, k), cross ? time * 13 + p.id : p.walk, cross ? -1 : p.vf > 0.1 ? 1 : 0, this.feet(p, x, y, late)); n++;
            }
            this.folk.finish(n);
        }
    };
    const AT = {};
})();

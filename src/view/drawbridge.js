/**
 * The Harbour Bridge, with two stone towers and a road that opens in the
 * middle, its gates and warning lights, and the tall ship it opens for. What
 * they are doing is decided in core/drawbridge.js; this only draws it.
 */
(function () {
    const T = THREE, PI = Math.PI, WATER = -0.6, STONE = 0xb5a98f, DARKSTONE = 0x857a66, STEEL = 0x3f6f9a, PALE = 0xdfe9ee, SLATE = 0x3d4a52, WARM = 0xffc070, DARK = 0x23292c, WOOD = 0x4a3020, GOLD = 0xd9a23a;
    const ease = t => t * t * (3 - 2 * t);

    /** A three-masted ship, bow towards +x. Low enough to pass under the walkway between the towers. */
    function ship(k) {
        const hull = (y, sx, sy, sz, c) => k.put(new T.SphereGeometry(1, 28, 8, 0, PI * 2, PI / 2, PI / 2), c, 0, y, 0, { sx, sy, sz });
        hull(2.4, 11.5, 4, 2.9, 0x24476a); hull(1.1, 11, 3, 2.86, 0x8c2f24); k.put(new T.CircleGeometry(1, 30).rotateX(-PI / 2), 0xa88458, 0, 2.4, 0, { sx: 11.4, sz: 2.8 });
        k.put(new T.TorusGeometry(1, 0.035, 5, 40).rotateX(PI / 2), GOLD, 0, 2.75, 0, { sx: 11.5, sy: 9, sz: 2.9 });
        k.box(4, 1.7, 3.4, WOOD, -7.6, 2.4, 0); k.box(4.4, 0.2, 3.8, GOLD, -7.6, 4.1, 0); for (const z of [-1, 1]) for (let i = 0; i < 3; i++) k.box(0.6, 0.6, 0.08, WARM, -8.8 + i * 1.2, 3, z * 1.74, { glow: 1 });
        k.bar([9.5, 2.8, 0], [16, 6, 0], 0.15, WOOD);
        for (const [x, H] of [[-5.5, 14], [0.2, 17], [5.6, 15]]) {
            k.cyl(0.12, 0.26, H, WOOD, x, 2.4, 0, { n: 8 });
            for (let i = 0; i < 3; i++) {
                const w = (7 - i * 1.5) * H / 17, h = H * 0.23, y = 4.8 + i * H * 0.265;
                k.put(new T.CylinderGeometry(w, w, h, 10, 1, true, PI / 2 - 0.5, 1).translate(-w * 0.9, h / 2, 0), 0xf6efdd, x + 0.4, y, 0); k.bar([x, y + h, -w * 0.5], [x, y + h, w * 0.5], 0.08, WOOD);
            }
            k.box(1.4, 0.6, 0.05, 0xb8352a, x - 0.7, H + 1.8, 0); k.ball(0.2, 0xffd890, x, H + 2.6, 0, { glow: 1 });
        }
        for (let i = 0; i <= 20; i++) { const x = -11 + i * 1.3; k.ball(0.12, 0xffd890, x, x < 0.2 ? 3.6 + (x + 11) / 11.2 * 15 : 18.6 - (x - 0.2) / 15 * 13, 0, { glow: 1 }); }
        for (const [x, z, c] of [[-8, 0.8, 0x2f6f9f], [-2.5, -1.2, 0xb8352a], [3, 1.1, 0x4c8a55], [8, 0, 0x222222]]) { k.cyl(0.14, 0.18, 0.75, c, x, x < -6 ? 4.3 : 2.4, z, { n: 8 }); k.ball(0.15, 0xc99a74, x, x < -6 ? 5.2 : 3.3, z); }
    }

    NR.DrawBridge = class {
        /** river: the River it belongs to. lists, k: where its fixed parts go, together with the other bridges. */
        constructor(river, b, lists, k, scape, glow) {
            const D = river.city.draw, deck = x => river.city.deck(b, x); this.river = river; this.D = D;
            const a = D.mid - D.hinge, c = D.mid + D.hinge;
            river.span(b, b.x0, a, lists, k, 18); river.span(b, c, b.x1, lists, k, 18);
            // ── Towers ──
            for (const [x, s] of [[a - 2.8, -1], [c + 2.8, 1]]) {
                k.box(8.6, deck(x) + 2, 32, DARKSTONE, x - s * 0.1, -2.6, b.y); k.cyl(4.3, 4.3, deck(x) + 2, DARKSTONE, x, -2.6, b.y - 16, { n: 14 }); k.cyl(4.3, 4.3, deck(x) + 2, DARKSTONE, x, -2.6, b.y + 16, { n: 14 });
                for (const z of [-1, 1]) {
                    const y = b.y + z * 14.2; k.box(5, 31, 4.6, STONE, x, 0, y);
                    for (const h of [9, 17.5, 25.5]) k.box(5.6, 0.6, 5.2, PALE, x, h, y);
                    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { k.cyl(0.55, 0.55, 33, PALE, x + u * 2.5, 0, y + v * 2.3, { n: 8 }); k.cyl(0.02, 0.8, 4, SLATE, x + u * 2.5, 33, y + v * 2.3, { n: 8 }); }
                    k.roof(0.1, 2.5, 8, SLATE, x, 31, y); k.cyl(0.04, 0.04, 2.4, GOLD, x, 38.6, y); k.ball(0.24, GOLD, x, 41, y);
                    for (const h of [11.5, 20, 27.5]) { for (const o of [-1, 1]) k.box(0.12, 2.4, 1.1, WARM, x + o * 2.54, h, y, { glow: 1 }); k.box(1.1, 2.4, 0.12, WARM, x, h, y + z * 2.34, { glow: 1 }); glow(x, h, y, WARM); }
                }
                k.box(3.4, 4.6, 24, STONE, x, 14.5, b.y); k.box(4, 0.5, 24, PALE, x, 19.1, b.y); for (let z = -9; z <= 9; z += 3) k.box(0.12, 2.2, 1.1, WARM, x - s * 1.75, 15.6, b.y + z, { glow: 1 });
                // Side spans hang from the towers.
                for (const z of [-1, 1]) {
                    const y = b.y + z * 11.9, end = s < 0 ? b.x0 + 1 : b.x1 - 1, at = t => { const q = NR.lerp(x + s * 2.4, end, t); return [q, NR.lerp(24, deck(q) + 1.2, 1 - (1 - t) ** 2.1), y]; };
                    for (let i = 0; i < 14; i++) { const p = at(i / 14), q = at((i + 1) / 14); k.bar(p, q, 0.24, STEEL); if (p[1] > deck(p[0]) + 2) k.bar(p, [p[0], deck(p[0]), y], 0.06, STEEL); k.ball(0.16, 0xbfe6ff, p[0], p[1] + 0.4, y, { glow: 1 }); if (i % 3 === 0) glow(p[0], p[1], y, 0x9fd8ff); }
                }
            }
            for (const z of [-1, 1]) {                             // the high walkways
                const y = b.y + z * 14.2, L = c - a; k.box(L, 0.5, 3, STEEL, D.mid, 24, y); k.box(L, 0.4, 3.2, PALE, D.mid, 27, y);
                for (let x = a + 0.5; x < c - 2; x += 3) { k.bar([x, 24.4, y + 1.5], [x + 3, 27, y + 1.5], 0.1, PALE); k.bar([x, 27, y - 1.5], [x + 3, 24.4, y - 1.5], 0.1, PALE); k.ball(0.14, 0xbfe6ff, x, 23.8, y, { glow: 1 }); glow(x, 23.8, y, 0x9fd8ff); }
            }
            // ── The two halves of the road ──
            this.leaves = [[a, D.mid, 1], [c, D.mid, -1]].map(([x, m, s]) => {
                const kit = new NR.Kit(), own = [[], [], [], []], h = deck(x), g = new T.Group(), back = q => q.translate(-x, -h, 0);
                river.span(b, Math.min(x, m) + (s < 0 ? 0.06 : 0), Math.max(x, m) - (s > 0 ? 0.06 : 0), own, kit, 14);
                for (const z of [-10, -5, 0, 5, 10]) kit.box(19, 1.1, 0.5, STEEL, (x + m) / 2, h - 1.4, b.y + z);
                for (const z of [-10.8, 10.8]) kit.ball(0.22, 0xff3020, m - s * 0.5, deck(m) + 1.5, b.y + z, { glow: 1 });
                kit.solid.forEach(back); kit.shine.forEach(back);
                own.forEach((list, i) => { const o = new T.Mesh(back(T.mergeGeometries(list)), [scape.sweepMat, scape.paveMat, scape.lineMat, scape.yellowMat][i]); o.receiveShadow = true; g.add(o); });
                river.put(kit, g); g.position.set(x, h, 0); g.userData.way = s; river.add(g); return g;
            });
            // ── Gates and warning lights ──
            this.red = [new T.MeshBasicMaterial(), new T.MeshBasicMaterial()];
            this.booms = D.gates.flatMap((x, i) => [-1, 1].map(side => {
                const kit = new NR.Kit(), h = deck(x), near = (i === 0) === (side > 0), y = b.y + side * 11.9;
                k.box(0.7, 1.2, 0.7, DARK, x, h, y);
                for (let n = 0; n < 8; n++) kit.box(0.14, 0.2, 1.42, n % 2 ? 0xf4f4ee : 0xd02a1c, 0, -0.1, -side * (0.7 + n * 1.42)); for (const n of [3, 7, 11]) kit.ball(0.11, 0xff3020, 0, 0.18, -side * n, { glow: 1 });
                const g = river.put(kit, new T.Group()); g.position.set(x, h + 1.1, y); g.userData.side = side; river.add(g);
                if (near) {                                        // two red lamps that flash in turn, facing the traffic
                    const s = i ? 1 : -1, px = x + s * 0.9; k.cyl(0.08, 0.1, 4.4, DARK, px, h, y); k.box(0.16, 0.9, 2, DARK, px, h + 3.6, y);
                    for (const n of [0, 1]) { const o = new T.Mesh(new T.CircleGeometry(0.32, 18).rotateY(s * PI / 2), this.red[n]); o.position.set(px + s * 0.1, h + 4.05, y + (n ? 0.5 : -0.5)); river.add(o); }
                }
                return g;
            }));
            const kit = new NR.Kit(); ship(kit); this.ship = river.put(kit, new T.Group()); river.add(this.ship);
            const c2 = new T.Color(WARM).multiplyScalar(0.5); this.lights = [[-7, 4], [0, 14], [5, 11]].map(([x, h]) => [x, h, river.glints.add(0, -50, 0, c2, 1.2)]); this.at = { x: 0, y: 0, a: 0 };
        }
        /** Puts everything where the engine says it is. Returns the ship's place. */
        pose(q, time) {
            const p = this.at, P = q.path, f = ((q.ship.s % q.lap) + q.lap) % q.lap / q.lap * (P.length - 1), i = Math.min(P.length - 2, Math.floor(f)), t = f - i, u = P[i], v = P[i + 1];
            p.x = NR.lerp(u.x, v.x, t); p.y = NR.lerp(u.y, v.y, t); p.a = NR.lerp(u.a, v.a, t);
            this.ship.position.set(p.x, WATER + Math.sin(time * 0.8) * 0.08, p.y); this.ship.rotation.set(Math.sin(time * 0.6) * 0.02, -p.a, Math.sin(time * 0.5) * 0.008);
            for (const [x, h, slot] of this.lights) this.river.glints.set(slot, p.x + Math.cos(p.a) * x, h, p.y + Math.sin(p.a) * x);
            NR.Models.setInstance(this.river.wakes, this.river.fleet.length, p.x - Math.cos(p.a) * 2, p.y - Math.sin(p.a) * 2, p.a, 0.4 + q.ship.v * 0.35, WATER + 0.06);
            for (const g of this.leaves) g.rotation.z = g.userData.way * ease(q.angle) * 1.2;
            q.booms.forEach((b, n) => { const g = this.booms[n]; g.rotation.x = g.userData.side * (1 - ease(b.down)) * 1.4; });
            const on = q.phase !== "down", beat = time % 1 < 0.5; this.red.forEach((m, n) => { if (on && beat === !n) m.color.setRGB(7, 0.3, 0.15); else m.color.setRGB(0.14, 0.02, 0.02); });
            return p;
        }
    };
})();

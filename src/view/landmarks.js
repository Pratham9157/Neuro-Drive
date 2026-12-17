/**
 * The sights of the city, built from simple shapes. Everything that stands
 * still is merged into one mesh with painted vertices, everything that shines
 * into a second, so a dozen sights cost little more than one. Only the parts
 * that move are meshes of their own. The wheel and the fountain are older and
 * live in cityscape.js.
 */
(function () {
    const T = THREE, PI = Math.PI;
    const STONE = 0xb8b0a0, PALE = 0xe6e0d2, BRICK = 0x8a4a36, DARK = 0x2c3236, GOLD = 0xd9a23a, GRASS = 0x5c7a3e, PAVING = 0x9a9890, BRONZE = 0x9a6a3c, RED = 0xb8352a, WHITE = 0xf0eee8, WOOD = 0x6a4a30, SLATE = 0x46545c, WARM = 0xffc070;
    const BOTH = [-1, 1], CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const ring = (n, f) => { for (let i = 0; i < n; i++) { const t = i / n * PI * 2; f(Math.sin(t), Math.cos(t), t, i); } };

    /** Collects painted shapes. Positions are metres from the sight's centre; +z faces the place where the taxi stops. */
    class Kit {
        constructor(place = new T.Matrix4()) { this.place = place; this.solid = []; this.shine = []; }
        put(g, color, x = 0, y = 0, z = 0, o = {}) {
            if (o.sx || o.sy || o.sz) g.scale(o.sx || 1, o.sy || 1, o.sz || 1);
            if (o.rx) g.rotateX(o.rx);
            if (o.rz) g.rotateZ(o.rz);
            if (o.ry) g.rotateY(o.ry);
            g.translate(x, y, z).applyMatrix4(this.place);
            if (g.index) g = g.toNonIndexed();
            g.deleteAttribute("uv");
            const n = g.attributes.position.count, c = new T.Color(color), a = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
            g.setAttribute("color", new T.BufferAttribute(a, 3));
            (o.glow ? this.shine : this.solid).push(g);
            return g;
        }
        /** Boxes and cylinders stand on height y. */
        box(w, h, d, color, x, y, z, o) { return this.put(new T.BoxGeometry(w, h, d).translate(0, h / 2, 0), color, x, y, z, o); }
        cyl(top, bottom, h, color, x, y, z, o = {}) { return this.put(new T.CylinderGeometry(top, bottom, h, o.n || 20, 1).rotateY(o.turn || 0).translate(0, h / 2, 0), color, x, y, z, o); }
        /** A four-sided roof: half-width at the top and at the eaves. */
        roof(top, eaves, h, color, x, y, z) { return this.cyl(top * 1.4142, eaves * 1.4142, h, color, x, y, z, { n: 4, turn: PI / 4 }); }
        ball(r, color, x, y, z, o) { return this.put(new T.SphereGeometry(r, ...(r < 0.25 ? [6, 4] : r < 0.75 ? [10, 7] : [18, 12])), color, x, y, z, o); }
        dome(r, color, x, y, z, o) { return this.put(new T.SphereGeometry(r, 28, 10, 0, PI * 2, 0, PI / 2), color, x, y, z, o); }
        spin(points, color, x, y, z, o = {}) { return this.put(new T.LatheGeometry(points.map(p => new T.Vector2(p[0], p[1])), o.n || 40), color, x, y, z, o); }
        flat(w, d, color, x, y, z) { return this.put(new T.PlaneGeometry(w, d).rotateX(-PI / 2), color, x, y, z); }
        hoop(r, tube, color, x, y, z, o) { return this.put(new T.TorusGeometry(r, tube, 5, 40).rotateX(PI / 2), color, x, y, z, o); }
        /** A round bar between two points. */
        bar(a, b, r, color, n = 6) {
            const p = new T.Vector3(...a), d = new T.Vector3(...b).sub(p), g = new T.CylinderGeometry(r, r, d.length(), n);
            g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize()));
            p.addScaledVector(d, 0.5);
            return this.put(g, color, p.x, p.y, p.z);
        }
    }

    NR.Kit = Kit;

    /** Each builder fills its kit and may return one moving part: { kit or mesh, at, tick(time, hour, group, lamps) }. */
    const BUILD = {
        clock(k) {
            k.box(16, 1, 16, STONE, 0, 0.1, 0); k.box(12, 7, 12, STONE, 0, 1, 0); k.box(13, 0.8, 13, PALE, 0, 8, 0); k.box(3, 4.6, 0.2, WARM, 0, 1.1, 6.1, { glow: 1 });
            k.box(8.4, 24, 8.4, BRICK, 0, 8.5, 0);
            for (const [x, z] of CORNERS) { k.box(1.5, 24, 1.5, PALE, x * 4, 8.5, z * 4); k.roof(0.05, 0.7, 4, SLATE, x * 4.6, 42, z * 4.6); }
            ring(4, (s, c, t) => { for (const h of [13, 19, 25]) k.box(1.4, 3.4, 0.2, WARM, s * 4.25, h, c * 4.25, { ry: t, glow: 1 }); });
            k.box(10.6, 0.9, 10.6, PALE, 0, 32.4, 0); k.box(9.6, 8.6, 9.6, STONE, 0, 33.3, 0); k.box(11, 0.8, 11, PALE, 0, 41.6, 0);
            k.roof(0.15, 5, 9, SLATE, 0, 42.4, 0); k.cyl(0.05, 0.2, 4, GOLD, 0, 51, 0); k.ball(0.5, GOLD, 0, 51.6, 0);
            ring(4, (s, c, t) => {
                k.put(new T.CircleGeometry(3.6, 36), 0xfff0cc, s * 4.9, 37.5, c * 4.9, { ry: t, glow: 1 });
                ring(12, (u, v, q, i) => k.put(new T.BoxGeometry(0.24, i % 3 ? 0.5 : 0.95, 0.08).translate(0, 3, 0).rotateZ(-q), 0x14181a, s * 4.96, 37.5, c * 4.96, { ry: t }));
            });
            for (const [x, z] of CORNERS) { k.box(13, 0.7, 9, STONE, x * 19, 0.17, z * 17); k.box(12, 0.5, 8, 0x4c7a36, x * 19, 0.6, z * 17); for (let i = 0; i < 5; i++) k.box(1.3, 0.5, 7, [0xe8443a, 0xf4f0e6, 0xffc53d][i % 3], x * 19 - 4.8 + i * 2.4, 0.85, z * 17); }
            const hands = new T.InstancedMesh(new T.BoxGeometry(1, 1, 0.1).translate(0, 0.42, 0), new T.MeshBasicMaterial({ color: 0x101416 }), 8), M = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), p = new T.Vector3(), z = new T.Vector3();
            hands.frustumCulled = false;
            return { mesh: hands, tick(t, hour) {
                for (let i = 0; i < 8; i++) {
                    const r = (i >> 1) * PI / 2, long = i % 2;
                    q.setFromEuler(e.set(0, r, -(long ? hour % 1 : hour / 12 % 1) * PI * 2, "YXZ"));
                    hands.setMatrixAt(i, M.compose(p.set(Math.sin(r) * 5.06, 37.5, Math.cos(r) * 5.06), q, long ? z.set(0.22, 3, 1) : z.set(0.38, 2, 1)));
                }
                hands.instanceMatrix.needsUpdate = true;
            } };
        },

        stadium(k) {
            const S = 2.35, o = { sx: S, n: 64 };
            k.spin([[21, 0.3], [21, 1.6], [32, 12], [33, 12], [33, 0.1]], 0x8d979c, 0, 0, 0, o);
            for (const [a, b, c] of [[21.6, 24.6, RED], [25.4, 28.2, 0x2f6fb0], [29, 31.6, GOLD]]) k.spin([[a, 1.6 + (a - 21) * 0.945], [b, 1.6 + (b - 21) * 0.945]], c, 0, 0.15, 0, o);
            k.spin([[27, 20.5], [34.4, 18], [34.4, 17.4], [27, 19.9]], WHITE, 0, 0, 0, o);
            ring(28, (s, c) => k.bar([s * 33.4 * S, 0, c * 33.4], [s * 34 * S, 18, c * 34], 0.35, WHITE));
            k.put(new T.CircleGeometry(21, 64).rotateX(-PI / 2), 0xa8543c, 0, 0.32, 0, { sx: S });
            for (let i = 0; i < 12; i++) k.flat(5.5, 26, i % 2 ? 0x3f8a3a : 0x4c9a44, -30.25 + i * 5.5, 0.38, 0);
            for (const x of [-33, 0, 33]) k.flat(0.3, 26, WHITE, x, 0.42, 0);
            for (const z of BOTH) k.flat(66, 0.3, WHITE, 0, 0.42, z * 13);
            k.put(new T.RingGeometry(4.2, 4.5, 40).rotateX(-PI / 2), WHITE, 0, 0.42, 0);
            k.spin([[34.5, 15.4], [34.5, 16.2]], 0x7fd0ff, 0, 0, 0, { ...o, glow: 1 });
            for (const [x, z] of CORNERS) {
                const a = Math.atan2(-x * 64, -z * 25);
                k.bar([x * 66, 0, z * 28], [x * 64, 30, z * 26], 0.5, DARK, 8); k.box(9, 5, 0.6, DARK, x * 64, 29, z * 26, { ry: a });
                for (let i = 0; i < 8; i++) { const u = (i % 4 - 1.5) * 2; k.ball(0.7, 0xf4f8ff, x * 64 + Math.cos(a) * u + Math.sin(a) * 0.5, 30.4 + (i >> 2) * 2.2, z * 26 - Math.sin(a) * u + Math.cos(a) * 0.5, { glow: 1 }); }
            }
        },

        rocket(k) {
            k.cyl(15, 16, 1.2, 0x70767a, 0, 0.1, 0, { n: 40 }); k.cyl(5, 6.4, 2, DARK, 0, 1.3, 0);
            const r = { n: 28 };
            k.cyl(3.3, 3.3, 12, WHITE, 0, 5, 0, r); k.cyl(3.32, 3.32, 3, DARK, 0, 17, 0, r); k.cyl(3, 3.3, 12, WHITE, 0, 20, 0, r); k.cyl(2.4, 3, 1.5, RED, 0, 32, 0, r); k.cyl(2.4, 2.4, 7, WHITE, 0, 33.5, 0, r);
            k.spin([[2.4, 0], [2.25, 2.2], [1.7, 4.6], [0.8, 6.6], [0.15, 7.6], [0.1, 11]], RED, 0, 40.5, 0);
            for (let i = 0; i < 4; i++) { const t = i * PI / 2 + PI / 4, c = Math.cos(t), s = Math.sin(t); k.box(4.2, 7, 0.3, RED, c * 4.6, 4.2, s * 4.6, { ry: -t }); k.cyl(0.7, 1.4, 2.6, SLATE, c * 1.7, 2.8, s * 1.7); }
            for (const t of [-0.5, 0, 0.5]) k.ball(0.42, 0x9fe0ff, Math.sin(t) * 2.4, 36.8, Math.cos(t) * 2.4, { glow: 1 });
            const X = -10;                                         // the service tower
            for (const [x, z] of CORNERS) k.box(0.4, 42, 0.4, RED, X + x * 2, 1.3, z * 2);
            for (let h = 2; h < 42; h += 5) { k.box(4.6, 0.3, 4.6, RED, X, h, 0); for (const z of BOTH) k.bar([X - 2, h, z * 2], [X + 2, h + 5, z * 2], 0.12, RED); }
            for (const h of [17, 32]) k.box(6, 0.5, 1.2, 0x8a9094, X + 4.6, h, 0);
            k.ball(0.6, 0xff4030, X, 44, 0, { glow: 1 });
            k.box(52, 8, 13, 0x59646a, 0, 0.1, -25); k.box(54, 0.8, 15, WHITE, 0, 8.1, -25);
            for (let i = 0; i < 11; i++) k.box(3.6, 5, 0.2, WARM, -22.5 + i * 4.5, 1.6, -18.4, { glow: 1 });
        },

        observatory(k) {
            k.cyl(22, 24, 2.2, GRASS, 0, 0.1, 0, { n: 40 }); k.cyl(13.5, 14, 1, PALE, 0, 2.3, 0, { n: 40 }); k.cyl(11, 11, 8.5, WHITE, 0, 3.2, 0, { n: 40 }); k.cyl(13, 13, 0.8, GOLD, 0, 11.6, 0, { n: 40 });
            ring(16, (s, c, t, i) => { k.cyl(0.45, 0.5, 8.4, PALE, s * 12.4, 3.3, c * 12.4, { n: 10 }); if (i % 2) k.box(1.8, 4, 0.2, WARM, s * 11, 5, c * 11, { ry: t, glow: 1 }); });
            for (const x of BOTH) { k.cyl(4, 4, 5.5, WHITE, x * 18, 2, -4, { n: 24 }); k.dome(4.2, 0x7f9a98, x * 18, 7.5, -4); k.box(9, 4, 4, WHITE, x * 13, 2, -4); }
            k.box(5, 1, 9, PALE, 0, 1.5, 19); k.box(5, 0.8, 4, PALE, 0, 2.4, 15);
            const m = new Kit(), w = 0.24;                         // the dome, with a slot for the telescope
            m.put(new T.SphereGeometry(11, 40, 14, PI / 2 + w, PI * 2 - w * 2, 0, PI / 2), 0x8fa9a6, 0, 0, 0); m.put(new T.SphereGeometry(10.6, 8, 14, PI / 2 - w, w * 2, 0, PI / 2), 0x0c1014, 0, 0, 0);
            m.bar([0, 5, 2], [0, 12, 12.5], 1.15, WHITE, 18); m.bar([0, 11.4, 11.6], [0, 12.6, 13.4], 1.35, GOLD, 18);
            return { kit: m, at: [0, 12.4, 0], tick(t, hour, g) { g.rotation.y = Math.sin(t * 0.05) * 1.3; } };
        },

        robot(k) {
            k.box(20, 2, 16, STONE, 0, 0.1, 0); k.box(16, 3, 12, STONE, 0, 2.1, 0); k.box(6, 1.4, 0.2, GOLD, 0, 2.9, 6.1);
            for (const x of BOTH) { k.box(4, 2, 6, BRONZE, x * 3, 5.1, 0.6); k.cyl(1.5, 1.8, 10, BRONZE, x * 3, 7, 0, { n: 14 }); k.ball(1.9, GOLD, x * 3, 12, 0); k.ball(2, GOLD, x * 6.6, 27.4, 0); }
            k.box(9, 3, 5.4, BRONZE, 0, 16.4, 0); k.box(11, 10.4, 6.6, BRONZE, 0, 19.2, 0); k.box(6.4, 5, 0.3, DARK, 0, 22.6, 3.3);
            for (let i = 0; i < 9; i++) k.ball(0.42, [0x7fe3ff, 0xffb040, 0xff6a5c][i % 3], (i % 3 - 1) * 1.8, 23.7 + (i / 3 | 0) * 1.35, 3.5, { glow: 1 });
            k.cyl(1.2, 1.2, 1.6, DARK, 0, 29.6, 0); k.box(7.4, 6, 6, BRONZE, 0, 31, 0); k.box(4, 0.4, 0.3, DARK, 0, 32.3, 3.05);
            for (const x of BOTH) { k.ball(0.95, 0x8fe8ff, x * 1.7, 34.6, 2.9, { glow: 1 }); k.cyl(0.9, 0.9, 1, GOLD, x * 4.2, 34, 0, { rz: PI / 2, n: 12 }); }
            k.cyl(0.15, 0.15, 3, DARK, 0, 37, 0); k.ball(0.7, 0xff5a3c, 0, 40.4, 0, { glow: 1 });
            k.bar([-6.8, 27, 0], [-8.6, 19.5, 0.4], 1.15, BRONZE, 12); k.ball(1.4, GOLD, -8.6, 19.3, 0.4); k.bar([-8.6, 19.3, 0.4], [-7.6, 12.6, 2], 1, BRONZE, 12); k.ball(1.5, GOLD, -7.5, 12, 2.1);
            const m = new Kit();                                   // the arm that waves
            m.bar([0, 0, 0], [3.4, 6, 0], 1.15, BRONZE, 12); m.ball(1.4, GOLD, 3.4, 6, 0); m.bar([3.4, 6, 0], [2.6, 13, 0.6], 1, BRONZE, 12); m.box(3, 2.6, 1.2, GOLD, 2.5, 12.8, 0.6);
            for (let i = 0; i < 3; i++) m.box(0.75, 2.2, 0.9, GOLD, 1.5 + i, 15.2, 0.6);
            m.box(0.7, 1.8, 0.8, GOLD, 0.7, 13.4, 0.6, { rz: 0.7 });
            return { kit: m, at: [6.6, 27.4, 0], tick(t, hour, g) { g.rotation.z = Math.sin(t * 1.5) * 0.2 * (0.5 + 0.5 * Math.sin(t * 0.21)) - 0.05; } };
        },

        museum(k) {
            for (let i = 0; i < 4; i++) k.box(48 - i * 2, 0.7, 34 - i * 2, STONE, 0, 0.1 + i * 0.7, 0);
            k.box(36, 10, 22, PALE, 0, 2.9, -2); k.box(42, 1.6, 28, PALE, 0, 12.9, 0); k.box(2.8, 6, 0.2, WARM, 0, 2.9, 9.1, { glow: 1 });
            for (let i = 0; i < 8; i++) {
                const x = -18.2 + i * 5.2;
                k.cyl(0.85, 1, 9.2, WHITE, x, 3.4, 12, { n: 14 }); k.box(2.4, 0.5, 2.4, PALE, x, 2.9, 12); k.box(2.4, 0.5, 2.4, PALE, x, 12.4, 12);
                if (i < 7 && i !== 3) k.box(1.5, 4, 0.2, WARM, x + 2.6, 6, 9.1, { glow: 1 });
            }
            const tri = new T.BufferGeometry(); tri.setAttribute("position", new T.Float32BufferAttribute([-21, 0, 0, 21, 0, 0, 0, 5.4, 0], 3)); tri.computeVertexNormals();
            k.put(tri, WHITE, 0, 14.5, 13.8);
            const slope = Math.atan2(5.4, 21); for (const s of BOTH) k.box(22.2, 0.6, 28.6, SLATE, s * 10.5, 16.9, 0, { rz: -s * slope });
            k.cyl(7, 7.4, 5, PALE, 0, 17, -2, { n: 32 }); k.dome(7.2, 0x5f9488, 0, 22, -2); k.cyl(0.9, 1.1, 2, PALE, 0, 29, -2); k.dome(1.1, GOLD, 0, 31, -2);
            ring(10, (s, c, t) => k.box(1, 2.8, 0.2, WARM, s * 7.25, 18.4, -2 + c * 7.25, { ry: t, glow: 1 }));
            for (const x of BOTH) { k.box(3, 2, 3, STONE, x * 15, 0.1, 21); k.ball(1.5, BRONZE, x * 15, 3.6, 21); k.cyl(0.2, 0.2, 13, WHITE, x * 20, 0.1, 21); k.box(4, 2.4, 0.1, x < 0 ? RED : 0x2f6fb0, x * 20 + 2.1, 10.4, 21); }
        },

        windmill(k) {
            k.cyl(6.6, 7.4, 2, STONE, 0, 0.1, 0, { n: 24 }); k.cyl(4, 6.2, 17, WHITE, 0, 2.1, 0, { n: 24 }); k.cyl(7.4, 7.4, 0.4, WOOD, 0, 7.2, 0, { n: 24 });
            ring(16, (s, c) => k.box(0.16, 1.1, 0.16, WOOD, s * 7.1, 7.6, c * 7.1)); k.hoop(7.1, 0.1, WOOD, 0, 8.7, 0);
            k.cyl(0.4, 4.6, 4.4, 0x5c3a2c, 0, 19.1, 0, { n: 24 }); k.box(2, 3.4, 0.3, WOOD, 0, 2.1, 6.3); for (const h of [10.5, 15]) k.box(1.2, 1.7, 0.3, WARM, 0, h, 6.3 - h * 0.13, { glow: 1 });
            k.bar([0, 19.6, 0], [0, 19.6, 5.8], 0.5, WOOD, 10);
            const rows = [0xe8443a, 0xffc53d, 0xf27bb0, 0xf4f0e6, 0x9a5bd0, 0xff8a3c];
            for (let i = 0; i < 6; i++) for (const s of BOTH) { k.box(15, 0.25, 1.7, 0x3c5c2a, s * 18, 0.2, -10 + i * 5.6); k.box(15, 0.35, 1.1, rows[i], s * 18, 0.45, -10 + i * 5.6); }
            k.box(10, 4, 7, BRICK, 13, 0.2, -22); k.roof(0.1, 5.6, 3.6, 0x5c3a2c, 13, 4.2, -22);
            const m = new Kit(); m.cyl(0.8, 0.8, 1, WOOD, 0, 0, 0, { rx: PI / 2, n: 12 });
            for (let i = 0; i < 4; i++) {
                const t = i * PI / 2, c = Math.cos(t), s = Math.sin(t);
                m.bar([0, 0, 0.6], [-s * 13.4, c * 13.4, 0.6], 0.18, WOOD); m.put(new T.BoxGeometry(2.3, 10, 0.1).translate(1.25, 8.2, 0.6), WHITE, 0, 0, 0, { rz: t });
                for (let q = 0; q < 6; q++) m.put(new T.BoxGeometry(2.4, 0.14, 0.2).translate(1.25, 3.6 + q * 1.85, 0.6), WOOD, 0, 0, 0, { rz: t });
            }
            return { kit: m, at: [0, 19.6, 5.9], tick(t, hour, g) { g.rotation.z = -t * 0.45; } };
        },

        temple(k) {
            k.box(30, 1, 30, STONE, 0, 0.1, 0); k.box(24, 1, 24, STONE, 0, 1.1, 0); k.box(6, 0.6, 5, STONE, 0, 0.4, 16.4);
            let y = 2.1;
            for (let i = 0; i < 5; i++) {
                const w = 15 - i * 1.9, h = 4 - i * 0.2, e = w / 2 + 3.2;
                k.box(w, h, w, 0x9c2f22, 0, y, 0);
                ring(4, (s, c, t) => k.box(w * 0.4, h * 0.55, 0.15, WARM, s * (w / 2 + 0.06), y + h * 0.2, c * (w / 2 + 0.06), { ry: t, glow: 1 }));
                k.roof(e * 0.86, e, 0.7, 0x27363a, 0, y + h, 0); k.roof(e * 0.45, e * 0.86, 1.6, 0x2f4348, 0, y + h + 0.7, 0);
                for (const [x, z] of CORNERS) {
                    k.cyl(0.35, 0.35, h, 0x6a1c14, x * (w / 2 + 0.5), y, z * (w / 2 + 0.5), { n: 8 });
                    k.ball(0.55, 0xff7a3c, x * (e - 0.4), y + h - 0.8, z * (e - 0.4), { sy: 1.25, glow: 1 }); k.cyl(0, 0.3, 1.1, GOLD, x * (e - 0.2), y + h + 0.4, z * (e - 0.2), { n: 6 });
                }
                y += h + 2;
            }
            k.cyl(0.25, 0.5, 5.4, GOLD, 0, y - 0.2, 0); for (let i = 0; i < 4; i++) k.cyl(1 - i * 0.18, 1 - i * 0.18, 0.25, GOLD, 0, y + 0.9 + i * 0.9, 0);
            for (const x of BOTH) {
                k.cyl(0.45, 0.55, 8, RED, x * 4.6, 0.1, 26, { n: 12 });
                for (const z of [19, 22.5, 29]) { k.box(0.8, 1.6, 0.8, STONE, x * 7, 0.1, z); k.box(0.9, 0.8, 0.9, 0xffa050, x * 7, 1.7, z, { glow: 1 }); k.roof(0.1, 0.8, 0.6, SLATE, x * 7, 2.5, z); }
            }
            k.box(13, 0.8, 1, RED, 0, 8.1, 26); k.box(14.4, 0.6, 1.3, DARK, 0, 8.9, 26); k.box(10, 0.6, 0.7, RED, 0, 6.3, 26);
        },

        balloons(k) {
            const spots = [[0, 4], [-17, -10], [16, -12], [-19, 13], [18, 10], [0, -20]];
            for (const [x, z] of spots) { k.cyl(3.4, 3.4, 0.2, PAVING, x, 0.2, z, { n: 24 }); k.hoop(3.4, 0.14, WHITE, x, 0.4, z); }
            for (let i = 0; i < 18; i++) k.box(0.14, 1, 0.14, WOOD, -25.5 + i * 3, 0.2, 29);
            k.box(51, 0.12, 0.12, WOOD, 0, 1, 29); k.box(6, 3, 4, 0x2f6fb0, 24, 0.2, 23); k.roof(0.1, 3.6, 2, WHITE, 24, 3.2, 23);
            const m = new Kit(), g = m.spin([[0.9, 0], [2.2, 1.6], [4.2, 4.6], [5.2, 8], [4.9, 10.8], [3.4, 13], [1.2, 14.1], [0, 14.3]], WHITE, 0, 4, 0, { n: 24 });
            const p = g.attributes.position, c = g.attributes.color;   // stripes: every other panel is darker
            for (let i = 0; i < p.count; i += 3) {
                const t = Math.atan2(p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2), p.getX(i) + p.getX(i + 1) + p.getX(i + 2)), v = Math.floor((t + PI) / PI * 6) % 2 ? 1 : 0.3;
                for (let j = 0; j < 3; j++) c.setXYZ(i + j, v, v, v);
            }
            m.box(1.7, 1.4, 1.7, 0xa87a50, 0, 0, 0); for (const [x, z] of CORNERS) m.bar([x * 0.8, 1.4, z * 0.8], [x * 0.7, 4.1, z * 0.7], 0.05, DARK);
            return { kit: m, many: spots, colors: [0xff5a3c, 0xffb52e, 0x3fa0ff, 0xe85aa8, 0x3cc48a, 0x9a7bff], height: (i, t) => 1 + (0.5 + 0.5 * Math.sin(t * (0.09 + i * 0.008) + i * 1.9)) * (9 + i % 3 * 3) };
        },

        palms(k) {
            const L = 22, R = 7.5, r = NR.rng(3);
            k.box(L * 2 + 2, 1.2, R * 2 + 1.6, STONE, 0, 0.15, 0); k.cyl(10, 10, 1.2, STONE, 0, 0.16, 0, { n: 32 }); k.box(3.4, 3.2, 1.4, WHITE, 0, 1.3, 9.4);
            for (let x = -L; x <= L; x += 4.4) k.put(new T.TorusGeometry(R, 0.14, 5, 20, PI).rotateY(PI / 2), WHITE, x, 3.2, 0);
            for (const [y, z] of [[3.2, R], [3.2, -R], [3.2 + R, 0], [3.2 + R * 0.7, R * 0.7], [3.2 + R * 0.7, -R * 0.7]]) k.box(L * 2, 0.16, 0.16, WHITE, 0, y, z);
            for (let i = 0; i < 6; i++) k.put(new T.TorusGeometry(9.3, 0.15, 5, 24, PI), WHITE, 0, 5.4, 0, { ry: i / 6 * PI });
            k.cyl(1, 1.2, 1.8, WHITE, 0, 14.6, 0); k.cyl(0, 1.1, 1.5, GOLD, 0, 16.4, 0);
            for (let i = 0; i < 15; i++) {
                const x = i < 3 ? (i - 1) * 4 : r.range(-L + 2, L - 2), z = r.range(-4, 4), h = i < 3 ? 6 + i : r.range(2.5, 5);
                k.cyl(0.18, 0.3, h, WOOD, x, 1.3, z, { n: 6 });
                for (let q = 0; q < 7; q++) k.put(new T.ConeGeometry(0.5, 3, 4).translate(0, 1.5, 0), [0x3f8a3a, 0x2f6e34, 0x62a044][q % 3], x, 1.3 + h, z, { rz: -1.75 + (q % 2) * 0.3, ry: q / 7 * PI * 2 });
            }
            for (let i = 0; i < 9; i++) k.ball(0.35, WARM, -20 + i * 5, 4, 0, { glow: 1 });
            const glass = T.mergeGeometries([new T.CylinderGeometry(R, R, L * 2, 24, 1, true, 0, PI).rotateZ(PI / 2).translate(0, 3.2, 0), new T.CylinderGeometry(9.3, 9.3, 4.2, 32, 1, true).translate(0, 3.4, 0), new T.SphereGeometry(9.3, 32, 10, 0, PI * 2, 0, PI / 2).translate(0, 5.4, 0)]);
            return { mesh: new T.Mesh(glass, new T.MeshStandardMaterial({ color: 0xa8d8d0, transparent: true, opacity: 0.22, roughness: 0.08, metalness: 0.3, side: T.DoubleSide, depthWrite: false })) };
        },

        lighthouse(k) {
            const r = NR.rng(8), Z = -4;
            k.box(9, 1, 34, 0x777b7c, 0, -0.5, 8);
            for (let i = 0; i < 34; i++) { const t = r() * PI * 2, q = r.range(8, 13); k.ball(r.range(1.4, 3), 0x555c5e, Math.cos(t) * q, -0.6, Math.sin(t) * q + Z, { sy: 0.6 }); }
            k.cyl(10, 11, 1.6, STONE, 0, -0.2, Z, { n: 28 });
            for (let i = 0; i < 5; i++) { const a = 4.3 - i * 0.42; k.cyl(a - 0.42, a, 4.8, i % 2 ? RED : WHITE, 0, 1.4 + i * 4.8, Z, { n: 28 }); if (i % 2 === 0) k.box(0.9, 1.5, 0.3, WARM, 0, 3 + i * 4.8, Z + a - 0.12, { glow: 1 }); }
            k.cyl(3.6, 3.2, 0.6, DARK, 0, 25.4, Z, { n: 28 }); k.hoop(3.5, 0.08, DARK, 0, 27.1, Z); ring(12, (s, c) => k.box(0.08, 1.1, 0.08, DARK, s * 3.5, 26, Z + c * 3.5));
            k.cyl(1.7, 1.7, 3, 0xfff0c0, 0, 26, Z, { glow: 1 }); ring(8, (s, c) => k.box(0.12, 3, 0.12, DARK, s * 1.8, 26, Z + c * 1.8)); k.cyl(0.2, 2.4, 2.2, RED, 0, 29, Z, { n: 28 }); k.ball(0.4, GOLD, 0, 31.4, Z);
            k.box(7, 4, 6, WHITE, 11, 0.4, -9); k.roof(0.1, 4.4, 3, RED, 11, 4.4, -9); k.box(1.2, 1.4, 0.2, WARM, 11, 1.8, -5.9, { glow: 1 });
            const cone = new T.CylinderGeometry(9, 0.8, 130, 20, 1, true).translate(0, 65, 0), n = cone.attributes.position.count, col = new Float32Array(n * 3);
            for (let i = 0; i < n; i++) { const v = (1 - cone.attributes.position.getY(i) / 130) * 0.5; col.set([v, v * 0.92, v * 0.7], i * 3); }
            cone.setAttribute("color", new T.BufferAttribute(col, 3));
            const mat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false });
            return { mesh: new T.Mesh(T.mergeGeometries([cone.clone().rotateZ(PI / 2), cone.clone().rotateZ(-PI / 2)]), mat), at: [0, 27.5, Z], tick(t, hour, g, lamps) { g.rotation.y = t * 0.5; mat.color.setScalar(lamps * 0.2); g.visible = lamps > 0.05; } };
        },

        ship(k) {
            k.box(46, 0.8, 13, WOOD, 0, -0.4, 10.4); for (let x = -22; x <= 22; x += 5.5) k.cyl(0.35, 0.35, 4, 0x4a3524, x, -2.6, 4.6, { n: 8 });
            k.box(1.8, 0.3, 6, WOOD, 4, 1.5, 4, { rx: 0.4 });
            const m = new Kit(), hull = (y, sx, sy, sz, c) => m.put(new T.SphereGeometry(1, 28, 8, 0, PI * 2, PI / 2, PI / 2), c, 0, y, 0, { sx, sy, sz });
            hull(3, 18, 5, 4.4, 0x3a261a); hull(1.6, 17.4, 4, 4.36, 0x8c2f24); m.put(new T.CircleGeometry(1, 30).rotateX(-PI / 2), 0xa88458, 0, 3, 0, { sx: 17.8, sz: 4.3 });
            m.put(new T.TorusGeometry(1, 0.03, 5, 40).rotateX(PI / 2), GOLD, 0, 3.4, 0, { sx: 18, sy: 12, sz: 4.4 }); m.box(6, 2.4, 5.4, 0x5a3a26, -12.6, 3, 0); m.box(6.6, 0.3, 6, GOLD, -12.6, 5.4, 0);
            for (const z of BOTH) for (let i = 0; i < 3; i++) m.box(0.9, 0.9, 0.1, WARM, -14.4 + i * 1.8, 3.9, z * 2.75, { glow: 1 });
            m.bar([15, 3.6, 0], [25, 8, 0], 0.22, WOOD);
            for (const [x, H] of [[-9, 21], [0, 27], [9, 23]]) {
                m.cyl(0.18, 0.4, H, WOOD, x, 3, 0, { n: 8 });
                for (let i = 0; i < 3; i++) {
                    const w = (11 - i * 2.4) * H / 27, h = H * 0.23, y = 6.6 + i * H * 0.26;
                    m.put(new T.CylinderGeometry(w, w, h, 10, 1, true, PI / 2 - 0.5, 1).translate(-w * 0.9, h / 2, 0), 0xf1e8d2, x + 0.5, y, 0, { ry: 0.75 }); m.bar([x - w * 0.34, y + h, -w * 0.37], [x + w * 0.34, y + h, w * 0.37], 0.12, WOOD);
                }
                m.box(1.8, 0.8, 0.06, RED, x - 0.9, H + 2.2, 0); m.ball(0.3, 0xffd890, x, H + 3.2, 0, { glow: 1 });
            }
            for (let i = 0; i <= 26; i++) { const x = -18 + i * 1.6; m.ball(0.17, 0xffd890, x, x < 0 ? 5 + (1 + x / 18) * 24 : 29 - x / 24 * 21, 0, { glow: 1 }); }
            return { kit: m, at: [0, -1, -2], tick(t, hour, g) { g.rotation.x = Math.sin(t * 0.7) * 0.025; g.rotation.z = Math.sin(t * 0.5 + 1) * 0.012; g.position.y = -1 + Math.sin(t * 0.6) * 0.18; } };
        }
    };

    NR.Landmarks = class extends T.Group {
        /** trees: the city's list of tree spots, which the sights add to. */
        constructor(city, trees) {
            super();
            const solid = [], shine = [];
            this.flood = { value: 0 }; this.movers = []; this.lamps = 0;
            this.mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.08, side: T.DoubleSide });
            this.mat.onBeforeCompile = s => {                      // floodlit after dark, brightest near the ground
                s.uniforms.flood = this.flood;
                s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying float vHigh;").replace("#include <project_vertex>", `#include <project_vertex>
                    vec4 hp=vec4(transformed,1.);
                    #ifdef USE_INSTANCING
                    hp=instanceMatrix*hp;
                    #endif
                    vHigh=(modelMatrix*hp).y;`);
                s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vHigh; uniform float flood;")
                    .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.82,.6)*flood*(.2+.5*exp(-max(0.,vHigh)/16.))*smoothstep(.3,1.6,vHigh);");
            };
            this.glowMat = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
            for (const q of city.sights) {
                if (!BUILD[q.id]) continue;
                // Buildings line up with their street and face the taxi's stop.
                const turn = Math.round(Math.atan2(q.at.x - q.x, q.at.y - q.y) / (PI / 2)) * PI / 2, side = Math.abs(Math.sin(turn)) > 0.5;
                const place = new T.Matrix4().makeRotationY(q.id === "stadium" && side ? 0 : turn).setPosition(q.x, 0, q.y), k = new Kit(place);
                if (q.cell) this.ground(k, q, side, trees);
                const part = BUILD[q.id](k);
                solid.push(...k.solid); shine.push(...k.shine);
                if (part) this.moving(part, place);
            }
            const body = new T.Mesh(T.mergeGeometries(solid), this.mat);
            body.castShadow = body.receiveShadow = true;
            this.add(body, new T.Mesh(T.mergeGeometries(shine), this.glowMat));
        }

        /** Lawn or paving over the block, with trees on three sides. The front stays open, so nothing blocks the view. */
        ground(k, q, side, trees) {
            const stadium = q.id === "stadium", w = (side && !stadium ? q.d : q.w) - 10, d = (side && !stadium ? q.w : q.d) - 10, green = !/stadium|clock|museum|temple/.test(q.id);
            k.flat(w, d, green ? GRASS : PAVING, 0, 0.17, 0);
            if (stadium) return;
            if (green) k.flat(6, d / 2, 0xa8977c, 0, 0.19, d / 4);
            const tree = (x, z, i) => { const v = new T.Vector3(x, 0, z).applyMatrix4(k.place); trees.push([v.x, v.z, 0.75 + i * 7 % 5 * 0.08, i]); };
            for (let i = 0; i < 6; i++) { const z = -d / 2 + 3 + i * d * 0.13; tree(-w / 2 + 3, z, i); tree(w / 2 - 3, z, i + 6); tree((i - 2.5) / 3 * (w / 2 - 4), -d / 2 + 3, i + 12); }
        }

        moving(part, place) {
            const g = new T.Group(), hold = new T.Group();
            hold.applyMatrix4(place); hold.add(g); this.add(hold);
            if (part.at) g.position.set(...part.at);
            if (part.mesh) g.add(part.mesh);
            if (part.many) {
                const m = new T.InstancedMesh(T.mergeGeometries(part.kit.solid), this.mat, part.many.length), M = new T.Matrix4();
                part.many.forEach((_, i) => m.setColorAt(i, new T.Color(part.colors[i])));
                m.castShadow = true; m.frustumCulled = false; g.add(m);
                this.movers.push(t => { part.many.forEach(([x, z], i) => m.setMatrixAt(i, M.makeTranslation(x + Math.sin(t * 0.2 + i) * 0.4, part.height(i, t), z))); m.instanceMatrix.needsUpdate = true; });
            } else if (part.kit) {
                const m = new T.Mesh(T.mergeGeometries(part.kit.solid), this.mat);
                m.castShadow = true; g.add(m);
                if (part.kit.shine.length) g.add(new T.Mesh(T.mergeGeometries(part.kit.shine), this.glowMat));
            }
            if (part.tick) this.movers.push((t, hour) => part.tick(t, hour, g, this.lamps));
        }

        animate(time, hour) { for (const f of this.movers) f(time, hour); }
        light(lamps, wet) { this.lamps = lamps; this.flood.value = lamps * 0.75; this.glowMat.color.setScalar(0.55 + lamps * 0.4); this.mat.roughness = wet ? 0.4 : 0.72; }
    };
})();

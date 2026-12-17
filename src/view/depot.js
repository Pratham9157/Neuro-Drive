/**
 * The fire department, hospital, police station and maintenance yard beside the
 * west ring road. depot.js in the engine says where they are and which truck is
 * in its bay; the trucks themselves are drawn by rescue.js. Posts in the gateways
 * sink into the ground for a truck that comes through.
 */
(function () {
    const T = THREE, PI = Math.PI, HIGH = 5.2, KERB = 0.14;
    const WHITE = 0xe9ebe8, BRICK = 0x8d4538, STEEL = 0x59636a, DARK = 0x23282c, GLASS = 0x17222b, WARM = 0xffd9a0, YELLOW = 0xd9a32b, SLAB = 0x6b7072, ASPHALT = 0x3f4447;
    const LOOK = { fire: { wall: BRICK, trim: 0xc3261f, sign: "#b3201b" }, hospital: { wall: WHITE, trim: 0xd9dfe0, sign: "#b3201b" }, police: { wall: 0xb9c2c8, trim: 0x1c3f7a, sign: "#173a78" }, maintenance: { wall: 0xa9a08c, trim: 0xd98a1c, sign: "#8a5410" } };

    NR.Depot = class extends T.Group {
        constructor(city, scape) {
            super(); const D = this.plan = city.depot, E = city.bounds.x0, k = new NR.Kit(), y0 = D.yard.y0, y1 = D.yard.y1, F = D.front, R = D.rear, mid = (F + R) / 2, deep = F - R;
            // ── The ground ──
            k.box(E - 14 - D.yard.x0, KERB, y1 - y0, SLAB, (E - 14 + D.yard.x0) / 2, 0, (y0 + y1) / 2);
            const tar = (x0, y0, x1, y1) => k.flat(x1 - x0, y1 - y0, ASPHALT, (x0 + x1) / 2, KERB + 0.02, (y0 + y1) / 2), line = (x, y, w, d) => k.flat(w, d, YELLOW, x, KERB + 0.035, y);
            tar(D.back - 3, D.enter - 3, E + 5, D.enter + 3); tar(D.back - 3, D.enter + 3, D.back + 3, y1 - 8); for (const h of D.houses) tar(D.back + 3, h.hall[0] + 0.4, R, h.hall[1] - 0.4);
            for (const h of D.houses) { tar(F, h.hall[0] - 0.5, E + 5, h.hall[1] + 2); h.bays.forEach(y => { for (const s of [-2.1, 2.1]) line((F + E) / 2 + 1, y + s, F * -1 + E - 3, 0.12); }); }
            for (const h of D.houses) this.house(k, h, LOOK[h.id], { F, R, mid, deep, scape });
            this.extras(k, D, { F, R, mid, E });
            const solid = new T.Mesh(T.mergeGeometries(k.solid), scape.sights.mat), shine = new T.Mesh(T.mergeGeometries(k.shine), scape.sights.glowMat); solid.castShadow = solid.receiveShadow = true; this.add(solid, shine);
            this.signs(D, F);
            for (let y = y0 + 4, i = 0; y < y1 + 4; y += 8, i++) scape.treeSpots.push([D.yard.x0 - 3.5, y, 0.85 + i * 7 % 5 * 0.07, i]);
            // ── Posts in the gateways ──
            this.posts = D.gaps.flatMap(([a, b]) => { const n = Math.round((b - a) / 1.7); return Array.from({ length: n + 1 }, (_, i) => ({ x: E - 0.2, y: NR.lerp(a, b, i / n), up: 1 })); });
            this.pins = NR.Models.instanced(T.mergeGeometries([new T.CylinderGeometry(0.11, 0.11, 0.95, 10).translate(0, 0.45, 0)]), new T.MeshStandardMaterial({ color: YELLOW, roughness: 0.5 }), this.posts.length);
            this.posts.forEach((p, i) => NR.Models.setInstance(this.pins, i, p.x, p.y, 0, 1, KERB)); this.pins.count = this.posts.length; this.pins.frustumCulled = false; this.add(this.pins);
        }

        /** The garage, open at both ends, and the building beside it. */
        house(k, h, L, { F, R, mid, deep, scape }) {
            const [a, b] = h.hall, w = b - a, c = (a + b) / 2, edges = [a + 0.2, ...h.bays.slice(1).map((y, i) => (y + h.bays[i]) / 2), b - 0.2];
            for (const y of [a + 0.2, b - 0.2]) k.box(deep, HIGH, 0.4, L.wall, mid, KERB, y);
            for (const y of edges) for (const x of [F - 0.3, R + 0.3]) k.box(0.6, HIGH, 0.6, L.wall, x, KERB, y);
            for (const x of [F - 0.25, R + 0.25]) { k.box(0.5, 1.15, w, L.wall, x, HIGH - 1, c); k.box(0.3, 0.45, w - 0.8, 0xc9cfd2, x + (x > mid ? -0.4 : 0.4), HIGH - 1.35, c); }   // the doors are rolled up
            k.box(deep + 0.8, 0.4, w + 0.4, DARK, mid, HIGH + KERB, c); k.box(0.16, 0.75, w + 0.4, L.trim, F + 0.42, HIGH - 0.1, c);
            k.flat(deep, w - 0.8, 0x555a5c, mid, KERB + 0.03, c); for (const y of h.bays) { k.box(deep - 3, 0.08, 0.3, WARM, mid, HIGH - 0.15, y, { glow: 1 }); k.flat(0.25, 4.2, YELLOW, F - 0.6, KERB + 0.04, y); }
            const [p, q] = h.rest, high = { fire: 13, hospital: 34, police: 13, maintenance: 7 }[h.id], t = { fire: [0.5, 0.2, 0.15], hospital: [0.66, 0.68, 0.68], police: [0.42, 0.48, 0.54], maintenance: [0.44, 0.4, 0.32] }[h.id];
            const add = (y, len, x, dx, hh, seed) => { scape.boxes.push({ x, y, w: dx, d: len, h: hh, at: 0, seed, shop: 0, tint: t }); scape.roofs.push([x, y, dx + 0.5, hh, 0.6, len + 0.5, 0]); };
            if (h.id === "hospital") { add(p + 10.5, 20, mid - 0.5, 13, high, 0.31); add(q - 9, 17.6, mid - 0.5, 12.6, 15, 0.62); } else add((p + q) / 2, q - p - 0.3, mid, deep, high, 0.2 + high * 0.03);
        }

        extras(k, D, { F, R, mid, E }) {
            const at = id => D.houses.find(h => h.id === id), fire = at("fire"), hos = at("hospital"), pol = at("police"), man = at("maintenance"), ball = (x, y, z, c, r = 0.35) => k.ball(r, c, x, y, z, { glow: 1 });
            // Fire: a tower to hang hoses in, and a bell.
            const ty = fire.rest[1] - 2.6; k.box(4.6, 19, 4.6, BRICK, R + 3, 0, ty); k.box(5.4, 0.5, 5.4, DARK, R + 3, 19, ty); for (const s of [3, 7, 11, 15]) k.box(0.1, 1.9, 1.5, GLASS, R + 5.32, s, ty); k.box(0.12, 3.4, 2.2, 0xc3261f, F + 0.1, 0.14, fire.rest[0] + 2.4); ball(F + 0.3, 4.1, fire.rest[0] + 2.4, 0xff4a30, 0.22);
            // Hospital: a red cross, a glass entrance under a roof, and a place for a helicopter on top.
            const hy = hos.rest[0] + 10.5; for (const [w, h] of [[1.4, 4.6], [4.6, 1.4]]) k.box(0.2, h, w, 0xff3428, F + 0.35, 27 - h / 2, hy, { glow: 1 });
            k.box(5, 0.35, 11, WHITE, F + 2.5, 3.6, hy); for (const z of [-4.8, 4.8]) k.box(0.35, 3.5, 0.35, STEEL, F + 4.6, KERB, hy + z); k.box(0.12, 2.9, 6.4, WARM, F + 0.2, KERB, hy, { glow: 1 }); for (const z of [-1.1, 1.1]) k.box(0.16, 2.9, 0.12, DARK, F + 0.26, KERB, hy + z);
            k.cyl(5.6, 5.6, 0.5, 0x3a4246, mid - 0.5, 34.6, hy, { n: 32 }); k.put(new T.RingGeometry(4.5, 4.9, 40).rotateX(-PI / 2), WHITE, mid - 0.5, 35.15, hy); for (const z of [-1.2, 1.2]) k.flat(3.8, 0.55, WHITE, mid - 0.5, 35.15, hy + z); k.flat(0.55, 2.4, WHITE, mid - 0.5, 35.15, hy);
            // Police: steps, a blue lamp on either side of the door, and a radio mast.
            const py = (pol.rest[0] + pol.rest[1]) / 2; k.box(2.4, 0.3, 5, 0x9aa0a2, F + 1.2, KERB, py); k.box(0.14, 2.8, 2.6, WARM, F + 0.1, 0.4, py, { glow: 1 }); k.box(0.2, 2.9, 0.12, DARK, F + 0.16, 0.4, py); k.box(2.6, 0.3, 4.6, 0x1c3f7a, F + 1.3, 3.5, py);
            for (const z of [-2.1, 2.1]) { k.box(0.16, 2.6, 0.16, STEEL, F + 2.2, KERB, py + z); ball(F + 2.2, 2.9, py + z, 0x3f7dff); } for (const [r, h] of [[0.16, 8], [0.09, 12]]) k.cyl(r, r, h, STEEL, mid, 13.4, py + 4, { n: 8 }); ball(mid, 25.5, py + 4, 0xff3020, 0.22);
            // Maintenance: spare street lamps, grit, pipes and cones.
            const my = man.hall[1]; for (let i = 0; i < 5; i++) k.bar([F - 1, 0.45 + (i % 2) * 0.32, my + 1.4 + i * 0.36], [F - 9, 0.45 + (i % 2) * 0.32, my + 1.4 + i * 0.36], 0.11, 0x8f999e); for (const x of [F - 2.4, F - 7.6]) k.box(0.3, 0.32, 2.4, 0x7a5a36, x, KERB, my + 2.1);
            k.cyl(0.2, 2.5, 1.9, 0xb9a98a, R + 1.4, KERB, my + 3.2, { n: 14 }); for (let i = 0; i < 6; i++) { const x = F + 1.6 + (i % 3) * 0.8, z = my + 1 + (i >> 1) * 0.9; k.box(0.42, 0.05, 0.42, 0xd8541a, x, KERB, z); k.cyl(0.04, 0.17, 0.62, 0xe0581c, x, KERB, z, { n: 8 }); }
            // Lamps over the forecourts.
            for (const h of D.houses) for (const y of [h.hall[0] - 0.6, h.hall[1] + 0.9]) { k.cyl(0.08, 0.12, 6.4, STEEL, E - 1.6, KERB, y, { n: 7 }); k.box(1.5, 0.12, 0.3, STEEL, E - 2.2, 6.4, y); k.box(0.9, 0.06, 0.24, WARM, E - 2.5, 6.34, y, { glow: 1 }); }
        }

        signs(D, F) {
            const tex = NR.canvasTex(1024, 512, g => D.houses.forEach((h, i) => { g.fillStyle = LOOK[h.id].sign; g.fillRect(0, i * 128, 1024, 128); g.strokeStyle = g.fillStyle = "#fff"; g.lineWidth = 6; g.strokeRect(9, i * 128 + 9, 1006, 110); g.font = "700 76px Bahnschrift, 'DIN Alternate', 'Arial Narrow', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(h.name.toUpperCase(), 512, i * 128 + 68, 940); }));
            const geos = D.houses.map((h, i) => { const w = Math.min(13, h.hall[1] - h.hall[0] - 0.6), g = new T.PlaneGeometry(w, w / 8), uv = g.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setY(j, 1 - (i + 1 - uv.getY(j)) / 4); return g.rotateY(PI / 2).translate(F + 0.56, HIGH + 0.75, (h.hall[0] + h.hall[1]) / 2); });
            this.board = new T.MeshBasicMaterial({ map: tex, color: 0xd8d8d8 }); this.add(new T.Mesh(T.mergeGeometries(geos), this.board));
        }

        /** Lets trucks through the gateways. */
        update(sim, dt) {
            if (!sim.fleet) return; let moved = false;
            const out = sim.fleet.filter(u => u.q && Math.abs(u.car.x - this.posts[0].x) < 13);
            this.posts.forEach((p, i) => { const want = out.some(u => Math.abs(u.car.y - p.y) < 5.5) ? 0 : 1; if (p.up === want) return; p.up = NR.clamp(p.up + (want ? dt : -dt) * 2.4, 0, 1); NR.Models.setInstance(this.pins, i, p.x, p.y, 0, 1, KERB - (1 - p.up) * 1.05); moved = true; });
            if (moved) this.pins.instanceMatrix.needsUpdate = true;
        }
        /** How far the ground is above the road here: the pavement and the yard. */
        static rise(city, x, y) { const D = city.depot, E = city.bounds.x0; return D && x < E + 5 && y > D.yard.y0 && y < D.yard.y1 ? KERB * NR.clamp((E + 5 - x) / 1.6, 0, 1) : 0; }
    };
})();

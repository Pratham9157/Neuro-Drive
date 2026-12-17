/**
 * Something to see wherever a car is stopped: bollards round the squares and
 * lawns, and a low rail along every edge of town. The walls themselves are in
 * the engine (city.solids, city.offRoad). People simply step over these.
 */
(function () {
    const T = THREE, G = NR.CITY;

    NR.Barriers = class extends T.Group {
        /** posts: more bollards, as [x, y, height of the ground]. */
        constructor(city, posts = []) {
            super();
            const B = city.bounds, K = city.kerb, V = city.river, spots = posts.slice(), bars = [];
            const row = (x0, y0, x1, y1, gap = 2.1) => { const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / gap)); for (let i = 0; i < n; i++) spots.push([NR.lerp(x0, x1, i / n), NR.lerp(y0, y1, i / n), 0.14]); };
            for (const b of city.blocks) {
                if (b.kind === "block") continue;
                const W = G.walk + 0.15, x0 = b.x0 + W, y0 = b.y0 + W, x1 = b.x1 - W, y1 = b.y1 - W, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
                if (b.kind === "park") { const g = 4.2; row(cx - g, y0, cx + g, y0); row(cx - g, y1, cx + g, y1); row(x0, cy - g, x0, cy + g); row(x1, cy - g, x1, cy + g); continue; }   // its hedge has four gaps
                row(x0, y0, x1, y0); row(x1, y0, x1, y1); row(x1, y1, x0, y1); row(x0, y1, x0, y0);
            }
            const rail = (x0, y0, x1, y1) => {
                const d = Math.hypot(x1 - x0, y1 - y0), a = -Math.atan2(y1 - y0, x1 - x0), n = Math.max(1, Math.round(d / 3)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
                for (const h of [0.52, 0.92]) bars.push(new T.BoxGeometry(d, 0.09, 0.07).rotateY(a).translate(cx, h, cy));
                for (let i = 0; i <= n; i++) bars.push(new T.BoxGeometry(0.1, 0.9, 0.1).translate(NR.lerp(x0, x1, i / n), 0.5, NR.lerp(y0, y1, i / n)));
            };
            const o = 0.2, y5 = city.tunnel.y;
            {   // along the west side, with gateways for the emergency services
                let from = B.y0 - o; for (const [a, b] of (city.depot ? city.depot.gaps : []).slice().sort((p, q) => p[0] - q[0])) { rail(B.x0 - o, from, B.x0 - o, a); from = b; } rail(B.x0 - o, from, B.x0 - o, B.y1 + o);
            }
            rail(B.x0, B.y0 - o, V.x0, B.y0 - o); rail(B.x0, B.y1 + o, V.x0, B.y1 + o);
            rail(V.x1, K.y0 - o, K.x1, K.y0 - o); rail(V.x1, K.y1 + o, K.x1 + o, K.y1 + o);
            for (const s of [-1, 1]) rail(K.x1 + o, y5 + s * 6.2, K.x1 + o, y5 + s * 12);
            const steel = new T.Mesh(T.mergeGeometries(bars), new T.MeshStandardMaterial({ color: 0x59636a, metalness: 0.5, roughness: 0.45 }));
            const post = NR.Models.instanced(T.mergeGeometries([new T.CylinderGeometry(0.1, 0.12, 0.85, 7).translate(0, 0.42, 0), new T.SphereGeometry(0.12, 7, 5).translate(0, 0.86, 0)]), new T.MeshStandardMaterial({ color: 0x2a3034, metalness: 0.4, roughness: 0.5 }), spots.length);
            spots.forEach(([x, y, h], i) => NR.Models.setInstance(post, i, x, y, 0, 1, h)); post.count = spots.length; NR.sift(post, 150);
            steel.userData.low = true; this.add(steel, post);
        }
    };
})();

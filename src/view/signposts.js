/**
 * Road signs. Panels over the road before junctions point the way to the
 * mountain and to the nearest sights, worked out with the same route planner
 * the taxis use. Small signs warn of bends, the tunnel, steep road and the
 * bridge that opens. Every word and picture is in one texture, so all the signs
 * are two draw calls.
 */
(function () {
    const T = THREE, PI = Math.PI, G = NR.CITY, SIZE = 2048, ROW = 92, WIDE = 680, ICONS = 1564, ICON = 160, PLATES = 1724, BLANK = 1984;
    const FONT = "Bahnschrift, 'DIN Alternate', 'Arial Narrow', sans-serif", BLUE = "#12508f", PANEL = "#0b5140", BROWN = "#9a5b24", LEAF = "#1f9a63";
    const PICTURES = ["50", "30", "20", "bends", "steep", "tunnel", "bridge", "people", "left", "right"], WORDS = ["GO SLOW", "SHARP BENDS", "TUNNEL", "STEEP ROAD", "OPENING BRIDGE", "HILL STATION 96 m", "RIVERSIDE", "CITY CENTRE"];

    /** An arrow in a square around (x, y): 0 straight on, 1 right, 2 left. */
    function arrow(g, x, y, s, way) {
        g.save(); g.translate(x, y); if (way === 2) g.scale(-1, 1); g.lineWidth = s * 0.46; g.lineCap = "butt"; g.lineJoin = "round"; g.beginPath();
        if (way) { g.moveTo(-s * 0.62, s); g.lineTo(-s * 0.62, s * 0.1); g.quadraticCurveTo(-s * 0.62, -s * 0.36, -s * 0.12, -s * 0.36); g.lineTo(s * 0.3, -s * 0.36); g.stroke(); g.beginPath(); g.moveTo(s * 0.22, -s); g.lineTo(s, -s * 0.36); g.lineTo(s * 0.22, s * 0.28); }
        else { g.moveTo(0, s); g.lineTo(0, -s * 0.1); g.stroke(); g.beginPath(); g.moveTo(-s * 0.72, -s * 0.06); g.lineTo(0, -s); g.lineTo(s * 0.72, -s * 0.06); }
        g.fill(); g.restore();
    }
    function picture(g, name) {                                    // in a square of 256
        if (/\d/.test(name)) {
            g.fillStyle = "#fff"; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.fill(); g.strokeStyle = "#cc1f1f"; g.lineWidth = 26; g.beginPath(); g.arc(128, 128, 106, 0, 7); g.stroke();
            g.fillStyle = "#111"; g.font = `700 124px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(name, 128, 138); return;
        }
        if (name === "left" || name === "right") {
            g.fillStyle = "#111"; g.fillRect(0, 0, 256, 256); g.fillStyle = "#ffd21f"; if (name === "left") { g.translate(256, 0); g.scale(-1, 1); }
            for (const x of [10, 130]) { g.beginPath(); g.moveTo(x, 20); g.lineTo(x + 52, 20); g.lineTo(x + 112, 128); g.lineTo(x + 52, 236); g.lineTo(x, 236); g.lineTo(x + 60, 128); g.fill(); } return;
        }
        g.lineJoin = "round"; g.fillStyle = "#ffd21f"; g.strokeStyle = "#111"; g.beginPath(); g.moveTo(128, 18); g.lineTo(242, 232); g.lineTo(14, 232); g.closePath(); g.lineWidth = 22; g.stroke(); g.fill(); g.strokeStyle = g.fillStyle = "#111"; g.lineCap = "round";
        if (name === "bends") { g.lineWidth = 17; g.beginPath(); g.moveTo(112, 214); g.bezierCurveTo(112, 160, 168, 176, 160, 140); g.bezierCurveTo(152, 112, 108, 132, 124, 92); g.stroke(); g.beginPath(); g.moveTo(134, 60); g.lineTo(148, 100); g.lineTo(106, 92); g.fill(); }
        if (name === "steep") { g.beginPath(); g.moveTo(62, 212); g.lineTo(196, 212); g.lineTo(196, 136); g.fill(); g.save(); g.translate(122, 150); g.rotate(-0.52); g.fillRect(-34, -14, 68, 18); g.fillRect(-18, -30, 34, 18); g.beginPath(); g.arc(-20, 7, 9, 0, 7); g.arc(20, 7, 9, 0, 7); g.fill(); g.restore(); }
        if (name === "tunnel") { g.beginPath(); g.moveTo(70, 212); g.lineTo(70, 160); g.arc(128, 160, 58, PI, 0); g.lineTo(186, 212); g.fill(); g.fillStyle = "#ffd21f"; g.beginPath(); g.moveTo(94, 212); g.lineTo(94, 168); g.arc(128, 168, 34, PI, 0); g.lineTo(162, 212); g.fill(); }
        if (name === "bridge") { g.lineWidth = 15; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(128 + s * 72, 176); g.lineTo(128 + s * 18, 118); g.stroke(); g.fillRect(128 + s * 72 - 10, 168, 20, 26); } g.lineWidth = 8; g.beginPath(); for (let x = 56; x <= 200; x += 4) g.lineTo(x, 208 + Math.sin(x * 0.17) * 6); g.stroke(); }
        if (name === "people") { for (const x of [104, 154]) { g.beginPath(); g.arc(x, 112, 13, 0, 7); g.fill(); g.lineWidth = 17; g.beginPath(); g.moveTo(x, 138); g.lineTo(x, 168); g.stroke(); g.lineWidth = 11; g.beginPath(); g.moveTo(x - 13, 210); g.lineTo(x, 170); g.lineTo(x + 15, 208); g.moveTo(x - 17, 162); g.lineTo(x, 142); g.lineTo(x + 18, 158); g.stroke(); } }
    }

    const WHITE = new T.Color(1, 1, 1), tint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute("color", new T.BufferAttribute(a, 3)); return g; };
    /** A flat rectangle with round corners, in one colour. */
    function slab(w, h, r, color, z) {
        const s = new T.Shape(), x = w / 2, y = h / 2; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -PI / 2, 0); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, PI / 2); s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, PI / 2, PI); s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, PI, PI * 1.5);
        const g = new T.ShapeGeometry(s, 6), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 32 / SIZE, 1 - (BLANK + 32) / SIZE); return tint(g.translate(0, 0, z), new T.Color(color));
    }

    NR.Signposts = class extends T.Group {
        /** scape: the Cityscape, which knows where trees and lamps already stand. */
        constructor(city, scape) {
            super();
            this.city = city; this.scape = scape; this.faces = []; this.metal = []; this.posts = [];
            const up = city.lanes.find(l => l.hill && l.through && l.k === 0);
            /** Places a board can point to. */
            this.goals = [{ name: "Mountain", stops: [{ lane: up, s: 20 }], icon: "summit", tile: LEAF }].concat(city.sights.filter(q => q.id !== "summit").map(q => ({ name: q.name, stops: [q.at, q.alt], icon: q.id, tile: BROWN })));
            this.ways(); this.warnings(); this.hill(up);
            const tex = NR.canvasTex(SIZE, SIZE, g => this.paint(g)); tex.anisotropy = 8;
            this.mat = new T.MeshBasicMaterial({ map: tex, alphaTest: 0.5, vertexColors: true });
            const steel = new T.Mesh(T.mergeGeometries(this.metal), new T.MeshStandardMaterial({ color: 0x59636a, metalness: 0.5, roughness: 0.5 })), boards = new T.Mesh(T.mergeGeometries(this.faces), this.mat);
            steel.castShadow = true; steel.userData.low = boards.userData.low = true; this.add(steel, boards); this.faces = this.metal = null;
        }

        // ── The texture ── rows of names with arrows on top, then pictures, then words.
        paint(g) {
            g.clearRect(0, 0, SIZE, SIZE);
            this.goals.forEach((q, n) => { for (let way = 0; way < 3; way++) {
                const [x, y] = this.rowAt(n, way), m = y + ROW / 2; g.fillStyle = PANEL; g.fillRect(x, y, WIDE, ROW); g.strokeStyle = g.fillStyle = "#fff"; arrow(g, x + 52, m, 29, way);
                g.fillStyle = q.tile; g.beginPath(); g.roundRect(x + 108, y + 11, 70, 70, 14); g.fill(); NR.sightPicture(g, q.icon, x + 143, m, 48);
                g.fillStyle = "#fff"; g.font = `600 52px ${FONT}`; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(q.name, x + 202, m + 4, WIDE - 220);
            } });
            g.fillStyle = "#fff"; g.fillRect(0, BLANK, 64, 64);
            PICTURES.forEach((name, i) => { g.save(); g.translate(i * ICON, ICONS); g.scale(ICON / 256, ICON / 256); g.beginPath(); g.rect(0, 0, 256, 256); g.clip(); picture(g, name); g.restore(); });
            WORDS.forEach((name, i) => { const x = i % 4 * 512, y = PLATES + (i >> 2) * 128, warn = i < 5; g.fillStyle = warn ? "#ffd21f" : BLUE; g.fillRect(x, y, 512, 128); g.strokeStyle = g.fillStyle = warn ? "#111" : "#fff"; g.lineWidth = 8; g.strokeRect(x + 8, y + 8, 496, 112); g.font = `700 76px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(name, x + 256, y + 69, 460); });
        }
        rowAt(n, way) { return [way * WIDE, n * ROW]; }

        // ── Building blocks ───────────────────────────────────────────────────
        /** A board w by h, its middle `high` above the ground and `side` metres to the right of the post (left if negative), facing the way `a` comes from. Spot: { x, y, a, ground }. */
        board(p, [u, v, du, dv], w, h, high, side = 0, back = null) {
            const m = new T.Matrix4().makeRotationY(-p.a - PI / 2).setPosition(p.x, p.ground, p.y), put = (box, turn) => {
                const g = new T.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, (box[0] + uv.getX(i) * box[2]) / SIZE, 1 - (box[1] + (1 - uv.getY(i)) * box[3]) / SIZE);
                g.translate(0, 0, 0.1); if (turn) g.rotateY(PI); this.faces.push(tint(g.translate(side, high, 0).applyMatrix4(m), WHITE));
            };
            put([u, v, du, dv]); if (back) put(back, true);
            return m;
        }
        plate(p, w, h, high, side = 0) { this.metal.push(new T.BoxGeometry(w, h, 0.1).translate(side, high, 0.03).applyMatrix4(new T.Matrix4().makeRotationY(-p.a - PI / 2).setPosition(p.x, p.ground, p.y)).toNonIndexed()); }
        post(p, high, deep = 0) { this.metal.push(new T.CylinderGeometry(0.06, 0.07, high + deep, 7).translate(p.x, p.ground + (high - deep) / 2, p.y).toNonIndexed()); if (!deep) this.posts.push([p.x, p.y]); }
        icon(name) { const i = PICTURES.indexOf(name); return [i * ICON, ICONS, ICON, ICON]; }
        words(name) { const i = WORDS.indexOf(name); return [i % 4 * 512, PLATES + (i >> 2) * 128, 512, 128]; }
        /** A picture with words under it. Either may be left out. */
        warn(p, name, words, deep = 0) {
            if (name) { this.board(p, this.icon(name), 1.15, 1.15, words ? 3.35 : 2.9); if (!/\d/.test(name)) { const back = new T.CylinderGeometry(0.64, 0.64, 0.05, 3).rotateX(PI / 2).rotateZ(PI).scale(0.95, 0.95, 1); this.metal.push(back.translate(0, words ? 3.14 : 2.69, 0.03).toNonIndexed().applyMatrix4(new T.Matrix4().makeRotationY(-p.a - PI / 2).setPosition(p.x, p.ground, p.y))); } else this.metal.push(new T.CylinderGeometry(0.53, 0.53, 0.05, 20).rotateX(PI / 2).translate(0, words ? 3.35 : 2.9, 0.03).toNonIndexed().applyMatrix4(new T.Matrix4().makeRotationY(-p.a - PI / 2).setPosition(p.x, p.ground, p.y))); }
            if (words) { this.board(p, this.words(words), 1.9, 0.475, 2.45); this.plate(p, 1.94, 0.515, 2.45); }
            this.post(p, name ? 3.5 : 2.6, deep);
        }
        /** A spot on the pavement beside a lane, or null where something already stands or a sight would be hidden. */
        beside(l, s, gap = 4) {
            const q = l.at(s), o = G.half - G.lane + 0.95, x = q.x - Math.sin(q.a) * o, y = q.y + Math.cos(q.a) * o, near = p => Math.hypot(p[0] - x, p[1] - y) < gap;
            return this.scape.inView(x, y) || this.city.depot && this.city.depot.clear(x, y) || this.scape.treeSpots.some(near) || this.scape.lampSet.spots.some(near) || this.posts.some(p => Math.hypot(p[0] - x, p[1] - y) < 12) ? null : { x, y, a: q.a, ground: this.city.ground(x, y) + 0.1 };
        }
        seek(l, from, to, gap) { for (let i = 0, n = Math.abs(to - from); i <= n; i++) { const p = this.beside(l, from + Math.sign(to - from) * i, gap); if (p) return { ...p, s: from + Math.sign(to - from) * i }; } return null; }

        // ── In town ───────────────────────────────────────────────────────────
        ways() {
            const C = this.city;
            for (const l of C.kerbs) {
                if (l.hill || l.len < 48 || l.to.ways < 3 || (l.from.i + l.from.j * 2 + l.k) % 3) continue;
                const p = this.seek(l, l.len - 17, 20, 4.5); if (!p) continue;
                const found = this.goals.map((q, n) => {
                    let best = null;
                    for (const t of q.stops) { if (t.lane === l) return null; const way = C.plan(l, p.s, t.lane, t.s); if (way) { const m = C.metres(way, p.s, t.s); if (!best || m < best.m) best = { n, m, way: way[1].rank }; } }
                    return best;
                }), order = way => [0, 2, 1][way % 3], rows = [found[0], ...found.slice(1).filter(Boolean).sort((a, b) => a.m - b.m).slice(0, 2)].filter(Boolean).sort((a, b) => order(a.way) - order(b.way));
                // One panel on an arm over the lane, high enough for a truck.
                const H = 0.64, W = H * WIDE / ROW, w = W + 0.3, h = rows.length * H + 0.28, side = -4.7, mid = 5.15 + h / 2, m = new T.Matrix4().makeRotationY(-p.a - PI / 2).setPosition(p.x, p.ground, p.y);
                this.faces.push(slab(w, h, 0.2, "#ffffff", 0.06).applyMatrix4(m.clone().multiply(new T.Matrix4().makeTranslation(side, mid, 0))), slab(w - 0.1, h - 0.1, 0.16, PANEL, 0.075).applyMatrix4(m.clone().multiply(new T.Matrix4().makeTranslation(side, mid, 0))));
                rows.forEach((q, i) => {
                    const [x, y] = this.rowAt(q.n, q.way), at = mid + h / 2 - 0.14 - H * (i + 0.5); this.board(p, [x + 2, y + 2, WIDE - 4, ROW - 4], W - 0.04, H - 0.03, at, side);
                    if (i && rows[i - 1].way !== q.way) this.faces.push(slab(W - 0.1, 0.025, 0.01, "#7fb5a4", 0.115).applyMatrix4(m.clone().multiply(new T.Matrix4().makeTranslation(side, at + H / 2, 0))));
                });
                const metal = g => { g = g.index ? g.toNonIndexed() : g; this.metal.push(g.applyMatrix4(m)); }, pole = (a, b, r, s) => { const u = new T.Vector3(...a), v = new T.Vector3(...b), d = v.clone().sub(u), g = new T.CylinderGeometry(s, r, d.length(), 9).translate(0, d.length() / 2, 0); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize())).translate(u.x, u.y, u.z); metal(g); };
                metal(slab(w, h, 0.2, "#fff", 0).deleteAttribute("color").rotateY(PI).translate(side, mid, 0.05)); metal(new T.BoxGeometry(w - 0.3, 0.07, 0.05).translate(side, mid + h / 4, 0.02)); metal(new T.BoxGeometry(w - 0.3, 0.07, 0.05).translate(side, mid - h / 4, 0.02));
                // The mast bends over into the arm.
                const bend = [[0, 0, -0.12], [0, mid - 1.1, -0.12], [-0.14, mid - 0.5, -0.12], [-0.5, mid - 0.12, -0.12], [-1.1, mid, -0.12], [side - w / 2 + 0.5, mid + 0.12, -0.12]]; for (let i = 1; i < bend.length; i++) pole(bend[i - 1], bend[i], 0.15 - i * 0.012, 0.138 - i * 0.012); metal(new T.CylinderGeometry(0.24, 0.28, 0.35, 10).translate(0, 0.17, -0.12));
                this.posts.push([p.x, p.y]);
            }
        }
        warnings() {
            const C = this.city, calm = C.blocks.filter(b => b.kind === "park" || b.kind === "plaza");
            for (const l of C.lanes) {
                if (l.gate) { const p = this.seek(l, 5, 20, 2); if (p) this.warn(p, "bridge", "OPENING BRIDGE"); continue; }
                if (l.hill || l.through || l.len < 48) continue;
                const q = l.at(l.len / 2), x = q.x - Math.sin(q.a) * 12, y = q.y + Math.cos(q.a) * 12, slow = calm.some(b => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1);
                if (!slow && (l.id * 7) % 5) continue;
                const p = this.seek(l, 16, 34, 3.5); if (p) this.warn(p, slow ? "people" : "50", slow ? "GO SLOW" : null);
            }
        }

        // ── Up the mountain ───────────────────────────────────────────────────
        hill(up) {
            const R = this.city.roads[0], pts = R.pts, end = pts[pts.length - 1].s, [IN, OUT] = R.tunnel, o = R.wall + 0.75;
            /** way 1: for cars going up, on their right. -1: for cars coming down. */
            const at = (s, way, side = way) => { const p = pts.reduce((a, b) => Math.abs(b.s - s) < Math.abs(a.s - s) ? b : a); return { x: p.x - Math.sin(p.a) * o * side, y: p.y + Math.cos(p.a) * o * side, a: way > 0 ? p.a : p.a + PI, ground: p.h }; };
            const DEEP = 3;
            this.warn(at(24, 1), "steep", "STEEP ROAD", DEEP); this.warn(at(48, 1), "tunnel", "TUNNEL", DEEP); this.warn(at(68, 1), "30", null, DEEP);
            this.warn(at(OUT + 30, -1), "tunnel", "TUNNEL", DEEP); this.warn(at(60, -1), null, "CITY CENTRE", DEEP); this.warn(at(end - 34, -1), "steep", "GO SLOW", DEEP);
            // Bends: a warning before each from both sides, and chevrons round the outside.
            let i = 0;
            while (i < pts.length - 1) {
                const turn = j => pts[j + 1].a - pts[j].a; if (Math.abs(turn(i)) < 1e-4) { i++; continue; }
                const first = i, dir = Math.sign(turn(i)); while (i < pts.length - 1 && turn(i) * dir > 1e-4) i++;
                const a = pts[first].s, b = pts[i].s;
                if (a - 26 > OUT + 8 || a > OUT && a < OUT + 60) this.warn(at(Math.max(OUT + 9, a - 26), 1), "bends", dir > 0 ? "SHARP BENDS" : "GO SLOW", DEEP);
                if (b + 26 < end - 40) this.warn(at(b + 26, -1), "bends", "GO SLOW", DEEP);
                for (let s = a + 7; s < b - 3; s += 9) { const p = at(s, 1, -dir); this.board(p, this.icon(dir > 0 ? "right" : "left"), 1.1, 1.1, 1.75, 0, this.icon(dir > 0 ? "left" : "right")); this.plate({ ...p, ground: p.ground - 0 }, 1.12, 1.12, 1.75); this.post(p, 1.9, DEEP); }
            }
            const p = at(end - 20, 1); this.board(p, this.words("HILL STATION 96 m"), 4.4, 1.1, 3.1, 1.6); this.plate(p, 4.46, 1.16, 3.1, 1.6); this.post(p, 3.6, DEEP);
        }

        light(lamps) { this.mat.color.setScalar(0.85 - lamps * 0.2); }
    };
})();

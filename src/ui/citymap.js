/**
 * Maps of the city: the small one in the corner, which follows the car, and
 * the big one with every street, bridge and sight named, where clicking a
 * sight sends the taxi there. Both look like a printed city guide by day and
 * like a sat-nav after dark.
 *
 * The land, water and streets never change, so they are drawn once for each
 * size and colour scheme and then copied. Everything that moves goes on top.
 */
(function () {
    const FONT = "'Segoe UI', 'SF Pro Text', system-ui, Roboto, 'Helvetica Neue', sans-serif", PI = Math.PI;
    const DAY = {
        land: "#f3f0e7", block: "#e5e1d5", park: "#c4e0b0", plaza: "#ecdcb9", tree: "#a5cf90", water: "#a8d5ea", shore: "#86bdd8", road: "#ffffff", edge: "#cbc5b6", text: "#2c3840", halo: "rgba(250,248,242,.92)", street: "#7c8388", sea: "#3f82a5", hill: "#6a5a3c",
        pin: "#b5602a", ring: "#ffffff", glyph: "#ffffff", ink: "rgba(40,36,28,.28)", way: "#2f7bf2", wayEdge: "#ffffff", car: "rgba(70,84,94,.5)", chip: "#ffffff", high: [[0, 214, 226, 196], [0.3, 196, 211, 170], [0.65, 214, 203, 168], [1, 242, 236, 222]]
    };
    const NIGHT = {
        land: "#1a232d", block: "#26313d", park: "#1f3d34", plaza: "#3a3428", tree: "#295244", water: "#14344d", shore: "#23597c", road: "#4a5765", edge: "#10171e", text: "#eef2f4", halo: "rgba(16,23,30,.9)", street: "#aeb9c2", sea: "#78b4d4", hill: "#cdbf9c",
        pin: "#e08b48", ring: "#141c24", glyph: "#1a130c", ink: "rgba(0,0,0,.5)", way: "#4ea0ff", wayEdge: "#0c141c", car: "rgba(214,224,232,.5)", chip: "#111921", high: [[0, 30, 46, 44], [0.3, 38, 57, 48], [0.65, 66, 66, 56], [1, 112, 110, 102]]
    };
    const GREEN = "#2f9a63", TARGET = "#ff6a2b", PICK = "#f0a020", AREA = { x0: -640, y0: -440, x1: 1190, y1: 470 };
    const $ = id => document.getElementById(id), text = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
    const cap = s => s.replace(/^the /, "").replace(/^./, c => c.toUpperCase());

    // ── What never changes ────────────────────────────────────────────────────
    const bases = new Map(); let relief = null;
    /** The mountain, coloured by height and lit from the north-west. */
    function mountain(city, look) {
        const b = city.hillBox, S = 8, w = Math.ceil((Math.min(b.x1, AREA.x1) - b.x0) / S), h = Math.ceil((b.y1 - b.y0) / S);
        if (!relief) {
            relief = new Float32Array((w + 1) * (h + 1)); for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) relief[j * (w + 1) + i] = city.terrain(b.x0 + i * S, b.y0 + j * S);
            for (let k = 0; k < 4; k++) { const o = relief.slice(); for (let j = 1; j < h; j++) for (let i = 1; i < w; i++) { const n = j * (w + 1) + i; relief[n] = (o[n] * 2 + o[n - 1] + o[n + 1] + o[n - w - 1] + o[n + w + 1]) / 6; } }   // every rock would only be noise at this size
        }
        const cv = document.createElement("canvas"), top = city.summit.h + 14; cv.width = w; cv.height = h; const g = cv.getContext("2d"), d = g.createImageData(w, h), R = (i, j) => relief[j * (w + 1) + i];
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
            const v = R(i, j), t = NR.clamp(v / top, 0, 1), L = look.high, n = L.findIndex(q => q[0] >= t), b1 = L[Math.max(1, n)], a1 = L[Math.max(1, n) - 1], f = (t - a1[0]) / (b1[0] - a1[0]);
            const light = NR.clamp(1 + ((R(i + 1, j) - v) + (R(i, j + 1) - v)) * 0.03, 0.84, 1.07), line = Math.floor(v / 12) !== Math.floor(R(i + 1, j) / 12) || Math.floor(v / 12) !== Math.floor(R(i, j + 1) / 12) ? 0.955 : 1, o = (j * w + i) * 4;
            for (let c = 0; c < 3; c++) d.data[o + c] = NR.lerp(a1[c + 1], b1[c + 1], f) * light * line; d.data[o + 3] = 255 * NR.clamp((v - 0.6) / 5, 0, 1) * NR.clamp((w - i) / 8, 0, 1);
        }
        g.putImageData(d, 0, 0); return { cv, x: b.x0, y: b.y0, w: w * S, h: h * S };
    }
    /** Land, water and streets at s pixels to the metre. */
    function base(city, look, s) {
        const key = look === DAY ? "day" : "night", full = s > 0.9 ? "big" : "small", id = key + full, had = bases.get(id); if (had && had.city === city && Math.abs(had.s - s) < 1e-3) return had.cv;
        const cv = document.createElement("canvas"), g = cv.getContext("2d"), B = city.bounds, V = city.river, t = city.tunnel, box = (b, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, r); g.fill(); };
        cv.width = Math.round((AREA.x1 - AREA.x0) * s); cv.height = Math.round((AREA.y1 - AREA.y0) * s); g.scale(s, s); g.translate(-AREA.x0, -AREA.y0); g.lineCap = g.lineJoin = "round";
        g.fillStyle = look.land; g.fillRect(AREA.x0, AREA.y0, 4000, 4000);
        const m = mountain(city, look); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(m.cv, m.x, m.y, m.w, m.h);
        // Water: the river with a soft edge, and the sea along the south.
        g.beginPath(); g.moveTo(V.x0, AREA.y0); g.lineTo(V.x0, B.y1 + 14); g.lineTo(AREA.x0, B.y1 + 14); g.lineTo(AREA.x0, AREA.y1 + 20); g.lineTo(AREA.x1, AREA.y1 + 20); g.lineTo(AREA.x1, B.y1 + 118); g.bezierCurveTo(900, B.y1 + 60, 760, B.y1 + 92, V.x1 + 40, B.y1 + 22); g.quadraticCurveTo(V.x1, B.y1 + 14, V.x1, B.y1); g.lineTo(V.x1, AREA.y0); g.closePath();
        g.strokeStyle = look.shore; g.lineWidth = 9; g.stroke(); g.fillStyle = look.water; g.fill(); g.strokeStyle = look.shore; g.globalAlpha = 0.45; g.lineWidth = 1.6; for (const [x, y, n] of [[-420, 340, 5], [-210, 372, 4], [30, 345, 6], [250, 366, 5], [590, 420, 4], [430, -330, 2], [452, -20, 2], [420, 120, 2]]) { g.beginPath(); for (let i = 0; i <= n * 8; i++) g.lineTo(x + i * 2.4, y + Math.sin(i * 0.8) * 2); g.stroke(); } g.globalAlpha = 1;
        // Blocks, with the parks and squares in their own colours.
        for (const b of city.blocks) {
            box({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }, 9, b.kind === "park" ? look.park : b.kind === "block" ? look.block : look.plaza);
            if (b.kind === "park") { const r = NR.rng(8); g.fillStyle = look.tree; for (let i = 0; i < 46; i++) { const x = r.range(b.x0 + 10, b.x1 - 10), y = r.range(b.y0 + 10, b.y1 - 10); g.beginPath(); g.arc(x, y, r.range(3, 6), 0, 7); g.fill(); } }
        }
        if (city.depot) for (const h of city.depot.houses) box({ x0: city.depot.rear, x1: city.depot.front, y0: Math.min(h.hall[0], h.rest[0]), y1: Math.max(h.hall[1], h.rest[1]) }, 2, look.block);
        // Streets: an edge first, then the road on top of it, so that junctions join up.
        const streets = new Path2D(), hill = new Path2D(), pass = r => r.pts.filter(o => !(r.tunnel && o.s > r.tunnel[0] && o.s < r.tunnel[1]));
        for (const l of city.lanes) if (l.k < 2 && !l.hill) { streets.moveTo(l.from.x, l.from.y); streets.lineTo(l.to.x, l.to.y); }
        for (const r of city.roads) { let was = null; for (const o of pass(r)) { if (was !== null && o.s - was < 30) hill.lineTo(o.x, o.y); else hill.moveTo(o.x, o.y); was = o.s; } }
        for (const [c, a, b] of [[look.edge, 19, 14], [look.road, 15, 10.5]]) { g.strokeStyle = c; g.lineWidth = a; g.stroke(streets); g.lineWidth = b; g.stroke(hill); }
        g.strokeStyle = look.edge; g.lineCap = "butt"; g.lineWidth = 10; g.setLineDash([9, 7]); g.beginPath(); g.moveTo(t.x0, t.y); g.lineTo(t.x1, t.y); g.stroke(); g.strokeStyle = look.road; g.lineWidth = 6.5; g.stroke(); g.setLineDash([]);
        // Bridges have railings.
        g.strokeStyle = look.street; g.lineWidth = 1.8; for (const b of city.bridges) for (const o of [-10, 10]) { g.beginPath(); g.moveTo(V.x0 - 3, b.y + o); g.lineTo(V.x1 + 3, b.y + o); g.stroke(); }
        bases.set(id, { cv, city, s }); return cv;
    }

    // ── The whole picture ─────────────────────────────────────────────────────
    /** Draws the city into a canvas with (cx, cy) in the middle, k pixels to the metre. full: write every name. night: 0..24 is the hour. Returns where the sights went. */
    function paint(cv, sim, focus, now, { cx, cy, k, full, chosen, over, hour }) {
        const { g, w, h } = NR.fit(cv), dpr = cv.width / w, look = hour > 6.2 && hour < 18.8 ? DAY : NIGHT, city = sim.city, B = city.bounds, V = city.river, mx = x => w / 2 + (x - cx) * k, my = y => h / 2 + (y - cy) * k, spots = [], t = city.tunnel, p = {};
        g.fillStyle = look.land; g.fillRect(0, 0, w, h); g.drawImage(base(city, look, k * dpr), mx(AREA.x0), my(AREA.y0), (AREA.x1 - AREA.x0) * k, (AREA.y1 - AREA.y0) * k); g.lineCap = g.lineJoin = "round";
        const path = (pts, c, lw) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); for (const [x, y] of pts) g.lineTo(mx(x), my(y)); g.stroke(); }, dot = (x, y, s, c) => { g.fillStyle = c; g.beginPath(); g.arc(mx(x), my(y), s, 0, 7); g.fill(); };
        if (sim.draw && sim.draw.phase !== "down") { const q = sim.draw; path([[q.mid - 26, q.y], [q.mid + 26, q.y]], look.water, 17 * k); for (const s of [-1, 1]) path([[q.mid + s * 30, q.y], [q.mid + s * 56, q.y]], PICK, 9 * k); }
        for (const { lane: { from: a, to: b } } of sim.closures) { const pts = [[NR.lerp(a.x, b.x, 0.12), NR.lerp(a.y, b.y, 0.12)], [NR.lerp(a.x, b.x, 0.88), NR.lerp(a.y, b.y, 0.88)]]; path(pts, "#d93a2b", 11 * k); g.setLineDash([5 * k, 13 * k]); path(pts, "#fff", 4 * k); g.setLineDash([]); }
        for (const c of sim.cars) dot(c.x, c.y, full ? 2 : 1.6, look.car);

        // ── The way ──
        const r = focus.route, left = r.left(), j = focus.job, goal = j ? j.state === "visit" && !j.lost ? null : j.at : focus.target, me = focus.car, X = mx(me.x), Y = my(me.y), shade = j && j.state === "pickup" ? PICK : look.way;
        if (!focus.roam || focus.target || focus.auto) { const pts = []; for (let d = 0; d <= left; d += 5) { r.at(d, p); pts.push([p.x, p.y]); } path(pts, look.wayEdge, full ? 8 : 6.5); path(pts, look.way, full ? 5 : 4); }

        // ── Names ── go where there is room. The first ones asked for get the best places.
        const taken = [], clash = b => taken.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]), fits = b => b[0] > 3 && b[1] > 3 && b[2] < w - 3 && b[3] < h - 3 && !clash(b);
        const write = (words, x, y, color, halo) => { g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round"; if (halo) { g.lineWidth = 4; g.strokeStyle = look.halo; g.strokeText(words, x, y); } g.fillStyle = color; g.fillText(words, x, y); };
        /** Beside a point: right, left, below or above it. */
        const beside = (words, x, y, size, color, gap, { weight = 600, must = false, style = "" } = {}) => {
            g.font = `${style} ${weight} ${size}px ${FONT}`; const W = g.measureText(words).width, H = size * 1.1, tries = [[x + gap, y - H / 2], [x - gap - W, y - H / 2], [x - W / 2, y + gap], [x - W / 2, y - gap - H]], rect = ([a, b]) => [a - 3, b - 1, a + W + 3, b + H + 1];
            let at = tries.map(rect).find(fits); if (!at && must) at = rect([NR.clamp(tries[0][0], 6, w - W - 6), NR.clamp(tries[0][1], 4, h - H - 4)]); if (!at) return false;
            taken.push(at); write(words, (at[0] + at[2]) / 2, (at[1] + at[3]) / 2 + 0.5, color, true); return true;
        };
        /** Along a street, on the road itself. `at`: places to try, [x, y] in metres. */
        const along = (words, at, up, size) => {
            g.font = `600 ${size}px ${FONT}`; g.letterSpacing = "0.4px"; const W = g.measureText(words).width, H = size;
            for (const [x, y] of at) { const u = mx(x), v = my(y), b = up ? [u - H / 2, v - W / 2 - 3, u + H / 2, v + W / 2 + 3] : [u - W / 2 - 3, v - H / 2, u + W / 2 + 3, v + H / 2]; if (!fits(b)) continue; taken.push(b); g.save(); g.translate(u, v); if (up) g.rotate(-PI / 2); g.lineWidth = 3; g.strokeStyle = look.road; g.lineJoin = "round"; g.textAlign = "center"; g.textBaseline = "middle"; g.strokeText(words, 0, 0.5); write(words, 0, 0.5, look.street, false); g.restore(); break; }
            g.letterSpacing = "0px";
        };
        /** Big quiet words over an area. */
        const area = (words, x, y, size, color, space = 3) => { g.font = `italic 600 ${size}px ${FONT}`; g.letterSpacing = space + "px"; const W = g.measureText(words).width, b = [mx(x) - W / 2, my(y) - size / 2, mx(x) + W / 2, my(y) + size / 2]; if (b[0] > 4 && b[2] < w - 4 && b[1] > 4 && b[3] < h - 4 && !clash(b)) { taken.push(b); g.globalAlpha = 0.9; write(words, mx(x) + space / 2, my(y), color, false); g.globalAlpha = 1; } g.letterSpacing = "0px"; };

        const gone = j && j.tour ? j.tour.stops.slice(0, j.tour.i) : [], R = full ? 13 : 9.5;
        const marks = city.sights.map(q => ({ q, x: mx(q.x), y: my(q.y), far: Math.hypot(q.x - me.x, q.y - me.y), on: j && j.sight === q && j.state !== "pickup", pick: chosen === q.id, over: over === q.id })).filter(m => m.x > -R && m.x < w + R && m.y > -R && m.y < h + R);
        for (const m of marks) { taken.push([m.x - R, m.y - R, m.x + R, m.y + R]); spots.push({ id: m.q.id, x: m.x, y: m.y }); }
        taken.push([X - 11, Y - 11, X + 11, Y + 11]);
        const gx = goal ? NR.clamp(mx(goal.x), 14, w - 14) : 0, gy = goal ? NR.clamp(my(goal.y), 24, h - 8) : 0; if (goal) taken.push([gx - 10, gy - 24, gx + 10, gy + 3]);
        const order = marks.slice().sort((a, b) => (b.pick || b.on || b.over) - (a.pick || a.on || a.over) || a.far - b.far), names = full ? order : order.slice(0, 6);
        for (const m of names) beside(m.q.name, m.x, m.y, full ? 13.5 : 11.5, look.text, (m.pick || m.on || m.over ? R * 1.28 : R) + 4, { weight: m.pick || m.on || m.over ? 700 : 600, must: m.pick || m.over });
        if (goal && !(j && j.sight && j.state === "ride")) beside(!j ? focus.target.name : `${j.state === "pickup" ? "Pick up" : "Drop off"} ${j.who}`, gx, gy - 12, full ? 13.5 : 12, look.text, 14, { weight: 700, must: true });
        if (full) beside(sim.walker ? "Your taxi" : focus === sim.player ? "You" : "Robotaxi", X, Y, 13.5, look.text, 14, { weight: 700, must: true });
        if (city.depot) for (const q of city.depot.houses) beside(q.name, mx(q.x), my(q.y), full ? 11.5 : 10.5, look.text, full ? 12 : 10);
        if (full) {
            for (const q of city.station) if (q.id !== "view") { const x = mx(q.x), y = my(q.y); if (beside(cap(q.name), x, y, 11.5, look.hill, 7)) { dot(q.x, q.y, 3.6, look.ring); dot(q.x, q.y, 2.5, look.hill); } }
            const onStreet = ([x, y]) => city.lanes.some(l => l.k < 2 && !l.hill && Math.abs((l.axis ? l.from.x : l.from.y) - (l.axis ? x : y)) < 2 && (l.axis ? y > l.from.y && y < l.to.y : x > l.from.x && x < l.to.x));
            const C = city.cols, N = city.rows, town = C.slice(0, -1), between = (L, i) => (L[i].v + L[i + 1].v) / 2, E = C[C.length - 1], slots = L => L.slice(0, -1).map((q, i) => i).sort((a, b) => Math.abs(a - 2.5) - Math.abs(b - 2.5)), size = NR.clamp(15 * k * 0.72, 8.5, 12);
            town.forEach((c, i) => { const at = slots(N).map(n => [c.v, between(N, n)]).filter(onStreet); along(c.name, at.slice(i % 2).concat(at.slice(0, i % 2)), true, size); }); along(E.name, [[E.v, -46], [E.v, 110]], true, size);
            N.forEach((q, i) => { const at = slots(town).map(n => [between(town, n), q.v]).filter(onStreet); along(q.name, at.slice(i % 3).concat(at.slice(0, i % 3)), false, size); });
            for (const b of city.bridges) beside(b.name, mx(V.mid), my(b.y), 11.5, look.text, 13 * k + 1, { weight: 600 });
            const M = city.roads[0].pts, up = M[Math.floor(M.length * 0.52)]; beside("Summit Tunnel", mx((t.x0 + t.x1) / 2), my(t.y) + 6, 11.5, look.hill, 12, { weight: 600 }); beside("Summit Road", mx(up.x), my(up.y), 11.5, look.hill, 12);
            area("RIVER", V.mid, -225, 12, look.sea, 4); area("THE SEA", 250, B.y1 + 62, 16, look.sea, 6); area("MOUNTAIN", city.summit.x + 5, city.summit.y + 189, 18, look.hill, 7);
            const bar = 100 * k; g.fillStyle = look.chip; g.globalAlpha = 0.85; g.beginPath(); g.roundRect(14, h - 40, bar + 24, 28, 6); g.fill(); g.globalAlpha = 1; g.strokeStyle = look.text; g.lineWidth = 1.5; g.beginPath(); g.moveTo(26, h - 24); g.lineTo(26, h - 19); g.lineTo(26 + bar, h - 19); g.lineTo(26 + bar, h - 24); g.stroke(); g.font = `600 11px ${FONT}`; write("100 m", 26 + bar / 2, h - 29, look.text, false);
        } else {
            for (const b of city.bridges) beside(b.name, mx(V.mid), my(b.y), 10.5, look.text, 10);
            area("RIVER", V.mid, NR.clamp(me.y - 50, B.y0 + 60, B.y1 - 60), 10.5, look.sea, 3); area("THE SEA", NR.clamp(me.x, B.x0 + 60, V.x0 - 80), B.y1 + 52, 11, look.sea, 3); area("MOUNTAIN", city.summit.x + 130, city.summit.y + 90, 12, look.hill, 3); beside("Summit Tunnel", mx((t.x0 + t.x1) / 2), my(t.y), 10.5, look.hill, 9);
            // The street being driven, on the road.
            const l = focus.lane; if (l && !l.hill && !l.bridge && l.name) along(l.name, [0.5, 0.25, 0.75].map(f => [NR.lerp(l.from.x, l.to.x, f), NR.lerp(l.from.y, l.to.y, f)]), !!l.axis, 9);
        }

        // ── Pins ── in the colours of the road signs, with the same little pictures.
        for (const m of marks.sort((a, b) => a.pick + a.over + !!a.on - b.pick - b.over - !!b.on)) {
            const hot = m.pick || m.over || m.on, s = hot ? R * 1.28 : R; g.globalAlpha = gone.includes(m.q) ? 0.5 : 1; g.shadowColor = look.ink; g.shadowBlur = 5; g.shadowOffsetY = 1.5; g.fillStyle = hot && look === NIGHT ? "#fff" : look.ring; g.beginPath(); g.arc(m.x, m.y, s, 0, 7); g.fill(); g.shadowColor = "transparent"; g.shadowBlur = g.shadowOffsetY = 0;
            g.fillStyle = m.pick || m.on ? TARGET : m.q.id === "summit" || m.q.id === "monster" ? GREEN : look.pin; g.beginPath(); g.arc(m.x, m.y, s - (full ? 2 : 1.6), 0, 7); g.fill(); NR.sightPicture(g, m.q.id, m.x, m.y, s * 1.16, m.pick || m.on ? "#fff" : look.glyph); g.globalAlpha = 1;
        }
        if (city.depot) for (const q of city.depot.houses) {
            const x = mx(q.x), y = my(q.y), s = full ? 8.5 : 7; if (x < -s || x > w + s || y < -s || y > h + s) continue;
            g.fillStyle = q.id === "maintenance" ? PICK : q.id === "police" ? "#2a62f0" : "#d02a2a"; g.beginPath(); g.roundRect(x - s, y - s, s * 2, s * 2, 3); g.fill(); g.font = `700 ${s * 1.5}px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#fff"; g.fillText(q.mark, x, y + 0.8);
        }
        if (sim.draw) { const q = sim.shipAt(), x = mx(q.x), y = my(q.y), s = full ? 10 : 8; g.fillStyle = look.chip; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); NR.sightPicture(g, "ship", x, y, s * 1.35, look.sea); }
        for (const d of sim.drivers) if (d !== focus) { dot(d.car.x, d.car.y, 4.6, look.ring); dot(d.car.x, d.car.y, 3.3, d === sim.player ? TARGET : "#18a3b8"); }
        for (const q of sim.rescues) { dot(q.car.x, q.car.y, 5, look.ring); dot(q.car.x, q.car.y, 3.6, q.kind === "crane" ? PICK : !q.car.siren || now % 600 < 300 ? "#e0202c" : "#2a62f0"); }
        if (sim.walker) { dot(sim.walker.x, sim.walker.y, 5.5, "#fff"); dot(sim.walker.x, sim.walker.y, 4, TARGET); }
        if (goal) { const lift = Math.abs(Math.sin(now / 420)) * 3; g.save(); g.translate(gx, gy); g.fillStyle = look.ink; g.beginPath(); g.ellipse(0, 0, 5, 2.4, 0, 0, 7); g.fill(); g.translate(0, -lift); g.fillStyle = shade; g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-3, -6, -8, -8.5, -8, -14); g.arc(0, -14, 8, PI, 0); g.bezierCurveTo(8, -8.5, 3, -6, 0, 0); g.stroke(); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.arc(0, -14, 3.2, 0, 7); g.fill(); g.restore(); }
        // The car itself is an arrow, so that the map also says which way it is going.
        g.save(); g.translate(X, Y); g.fillStyle = focus === sim.player ? "rgba(255,106,43,.2)" : "rgba(24,163,184,.22)"; g.beginPath(); g.arc(0, 0, 16 + Math.sin(now / 380) * 1.5, 0, 7); g.fill(); g.rotate(me.a); g.shadowColor = look.ink; g.shadowBlur = 5; g.beginPath(); g.moveTo(11, 0); g.lineTo(-7.5, 7.5); g.lineTo(-3.5, 0); g.lineTo(-7.5, -7.5); g.closePath(); g.lineWidth = 3.5; g.strokeStyle = "#fff"; g.stroke(); g.shadowColor = "transparent"; g.fillStyle = focus === sim.player ? TARGET : "#18a3b8"; g.fill(); g.restore();
        return spots;
    }

    /** The one in the corner. North is up, and the car stays near the middle. */
    NR.drawCityMap = function (cv, sim, focus, now, hour) {
        if (!cv.clientWidth) return;                               // hidden, with the rest of the panels
        const B = sim.city.bounds, k = 0.6, hw = cv.clientWidth / 2 / k, hh = cv.clientHeight / 2 / k;
        paint(cv, sim, focus, now, { k, hour, cx: NR.clamp(focus.car.x, B.x0 - 40 + hw, sim.city.summit.x + 260 - hw), cy: NR.clamp(focus.car.y, B.y0 - 30 + hh, B.y1 + 80 - hh) });
    };

    NR.BigMap = class {
        /** sim(), focus() and hour() give what to draw, go(id) drives to a sight, state(id) is a line about it. */
        constructor({ sim, focus, hour, go, state }) {
            this.chosen = this.over = null; this.spots = []; this.at = 0; this.given = { sim, focus, hour, state }; const cv = $("bigMap");
            const near = e => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, d = s => Math.hypot(s.x - x, s.y - y), s = this.spots.slice().sort((a, b) => d(a) - d(b))[0]; return s && d(s) < 26 ? s.id : null; };
            cv.onpointermove = e => { const id = near(e); if (id !== this.over) { this.over = id; this.at = 0; cv.classList.toggle("hit", !!id); } };
            cv.onpointerleave = () => { this.over = null; cv.classList.remove("hit"); };
            cv.onclick = e => { const id = near(e); if (id) this.choose(id); };
            $("mapGo").onclick = () => { const id = this.chosen; $("mapDlg").close(); go(id); };
            $("mapPick").onchange = e => { if (e.target.value) this.choose(e.target.value); };
        }
        open() {
            const pick = $("mapPick");
            if (pick.options.length < 2) for (const q of this.given.sim().city.sights.slice().sort((a, b) => a.name.localeCompare(b.name))) { const o = document.createElement("option"); o.value = q.id; o.textContent = q.name; pick.append(o); }
            $("mapDlg").showModal(); this.choose(null); this.draw(performance.now());
        }
        choose(id) {
            const q = id && this.given.sim().city.sights.find(s => s.id === id); this.chosen = id; this.at = 0; $("mapPick").value = id || ""; $("mapGo").disabled = !q;
            text("mapName", q ? q.name : "Where to?"); text("mapAbout", q ? `${q.about} ${this.given.state(id)}` : "Click a pin to see what it is and to drive there.");
        }
        draw(now) {
            if (!$("mapDlg").open || now - this.at < 50) return; this.at = now;
            const cv = $("bigMap"), sim = this.given.sim(), B = sim.city.bounds, x0 = B.x0 - 70, x1 = sim.city.summit.x + 290, y0 = B.y0 - 45, y1 = B.y1 + 88, k = Math.min(cv.clientWidth / (x1 - x0), cv.clientHeight / (y1 - y0));
            this.spots = paint(cv, sim, this.given.focus(), now, { k, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, full: true, chosen: this.chosen, over: this.over, hour: this.given.hour() });
        }
    };
})();

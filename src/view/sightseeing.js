/**
 * Looking at the sights: where to put the camera so that no tree, lamp or
 * building stands in front, and the photographs for the picture book. Adds
 * its methods to View.
 */
(function () {
    const T = THREE, PHOTO = [560, 315];
    const FROM = new T.Vector3(), TO = new T.Vector3();

    /** Everything near (x, y) that could be in the way: tree crowns as balls, lamps as posts, buildings as boxes. */
    function clutter(scape, x, y, reach) {
        const balls = [], posts = [], near = (u, v, m = 0) => Math.hypot(u - x, v - y) < reach + m;
        for (const [u, v, s] of scape.treeSpots) if (near(u, v)) balls.push([u, 3.8 * s, v, 2.15 * s]);
        for (const [u, h, v, s] of scape.hill.pines) if (near(u, v)) balls.push([u, h + 3.4 * s, v, 2 * s], [u, h + 5.8 * s, v, 1.5 * s], [u, h + 8 * s, v, 0.9 * s]);
        for (const set of [scape.lampSet, scape.hill.lampSet]) for (const p of set.spots) if (near(p[0], p[1])) posts.push([p[0], p[1], (p[3] || 0) + 8.6]);
        return { balls, posts, boxes: scape.boxes.filter(q => near(q.x, q.y, Math.max(q.w, q.d))) };
    }
    /** Does the straight line from a to b pass through a tree crown or along a lamp post? */
    function covered(a, b, list) {
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = dx * dx + dy * dy + dz * dz, F = dx * dx + dz * dz;
        for (const [x, y, z, r] of list.balls) {
            const t = NR.clamp(((x - a.x) * dx + (y - a.y) * dy + (z - a.z) * dz) / L, 0, 1), u = a.x + dx * t - x, v = a.y + dy * t - y, w = a.z + dz * t - z;
            if (u * u + v * v + w * w < r * r) return true;
        }
        for (const [x, z, top] of list.posts) {
            const t = NR.clamp(((x - a.x) * dx + (z - a.z) * dz) / F, 0, 1), u = a.x + dx * t - x, w = a.z + dz * t - z;
            if (u * u + w * w < 0.12 && a.y + dy * t < top) return true;
        }
        return false;
    }
    /** Points spread over a sight, as seen from direction `a`. */
    const facing = (q, a) => [0.1, 0.3, 0.55, 0.85].flatMap(h => [-1, 0, 1].map(s => { const w = s * Math.min(13, q.high * 0.3) * (h > 0.8 ? 0.5 : 1); return [q.x - Math.sin(a) * w, q.high * h, q.y + Math.cos(a) * w]; }));
    /** Room around the camera itself, so that it does not sit in a crown or against a wall. */
    const cramped = (c, list) => list.balls.some(([x, y, z, r]) => Math.hypot(c.x - x, c.y - y, c.z - z) < r + 1.6) || list.posts.some(([x, z, top]) => c.y < top + 1 && Math.hypot(c.x - x, c.z - z) < 1.6)
        || list.boxes.some(b => Math.abs(c.x - b.x) < b.w / 2 + 1.5 && Math.abs(c.z - b.y) < b.d / 2 + 1.5 && c.y > b.at - 1 && c.y < b.at + b.h + 1.5);

    /** How much clutter stands in the picture without hiding the sight: lamps in front of it, and big crowns close by. */
    function mess(q, c, list) {
        const dx = q.x - c.x, dz = q.y - c.z, d = Math.hypot(dx, dz), wide = Math.atan(Math.min(16, q.high * 0.4) / d); let n = 0;
        const seen = (x, z) => [Math.hypot(x - c.x, z - c.z), Math.abs(NR.wrapAngle(Math.atan2(z - c.z, x - c.x) - Math.atan2(dz, dx)))];
        for (const [x, z] of list.posts) { const [m, a] = seen(x, z); if (m < d && a < wide + 0.04) n += 0.3 + 5 / (m + 5); }
        for (const [x, y, z, r] of list.balls) { const [m, a] = seen(x, z); if (m < 24 && a < 0.8 && c.y - y < 6) n += r / m; }
        return n;
    }

    Object.assign(NR.View.prototype, {
        /** How much of sight q is hidden from point c, 0 to 1. */
        hidden(q, c, list) {
            const a = Math.atan2(c.z - q.y, c.x - q.x), pts = facing(q, a); let n = 0;
            for (const p of pts) { TO.set(...p); if (covered(c, TO, list) || this.cityscape.sees(c, TO, 0.2, list.boxes) < 1) n++; }
            return n / pts.length;
        },
        /**
         * The best place to look at sight q from, for a taxi stopped at `at`:
         * across the street at eye level if nothing is in the way, otherwise a
         * little round to the side, closer or higher. Worked out once per stop.
         */
        viewpoint(q, at, h) {
            const key = q.id + Math.round(at.x) + "," + Math.round(at.y), known = this.views || (this.views = new Map());
            if (known.has(key)) return known.get(key);
            const a0 = Math.atan2(at.py - q.y, at.px - q.x), d0 = Math.hypot(at.px - q.x, at.py - q.y), list = clutter(this.cityscape, q.x, q.y, d0 + 45), tries = [];
            for (const turn of [0, 0.12, -0.12, 0.25, -0.25, 0.4, -0.4, 0.6, -0.6, 0.85, -0.85, 1.15, -1.15]) for (const back of q.id === "stadium" ? [36, 28, 46] : [11, 7, 15, 3, 20, 27]) for (const up of q.id === "stadium" ? [46, 56] : [3.4, 5, 2, 7.5, 10.5, 14, 19, 26, 34])
                tries.push({ turn, back, up, cost: Math.abs(turn) * 1.1 + Math.abs(back - 11) * 0.03 + Math.abs(up - 3.4) * 0.07 });
            tries.sort((p, r) => p.cost - r.cost);
            let best = null;
            for (const t of tries) {
                if (best && t.cost >= best.score) break;
                const a = a0 + t.turn, r = d0 + t.back; FROM.set(q.x + Math.cos(a) * r, h + t.up, q.y + Math.sin(a) * r);
                if (cramped(FROM, list)) continue;
                const tidy = t.cost + mess(q, FROM, list) * 0.8;
                if (best && tidy >= best.score) continue;
                const score = tidy + this.hidden(q, FROM, list) * 12;
                if (!best || score < best.score) best = { score, a, r, up: t.up, pos: FROM.clone() };
            }
            if (!best) best = { score: 99, a: a0, r: d0 + 11, up: 22, pos: new T.Vector3(q.x + Math.cos(a0) * (d0 + 11), h + 22, q.y + Math.sin(a0) * (d0 + 11)) };
            known.set(key, best); return best;
        },
        /** Parked at a sight: a slow sway round the best viewpoint. Fills want and look, returns the field of view. */
        lookAt(q, at, h, t, want, look) {
            const v = this.viewpoint(q, at, h), a = v.a + Math.sin(t) * 0.025, high = v.up > 9 ? 0.36 : 0.42;
            want.set(q.x + Math.cos(a) * v.r, h + v.up, q.y + Math.sin(a) * v.r);
            const k = Math.min(0.96, 1 - 8 / v.r); look.set(NR.lerp(want.x, q.x, k), h + q.high * high * (q.id === "stadium" ? 0.7 : 1), NR.lerp(want.z, q.y, k));
            return NR.clamp(q.high / (v.r + 4) * 62 + 24, 44, 76);
        },
        /** Height angle for looking round a sight from direction a: as low as the player asked, or just high enough to see over what is in between. */
        overTop(q, a, R, up) {
            const list = this.roundIt && this.roundIt.id === q.id ? this.roundIt.list : (this.roundIt = { id: q.id, list: clutter(this.cityscape, q.x, q.y, 130) }).list;
            let best = up, least = 9;
            for (let u = up; u < 1.4; u += 0.07) {
                FROM.set(q.x + Math.cos(a) * Math.cos(u) * R, Math.max(2, q.high * 0.3 + Math.sin(u) * R), q.y + Math.sin(a) * Math.cos(u) * R);
                const n = this.hidden(q, FROM, list) + (u - up) * 0.3 + (cramped(FROM, list) ? 1 : 0);
                if (n < least) { least = n; best = u; }
                if (n < 0.12 + (u - up) * 0.3) break;
            }
            return best;
        },
        /** The monster seen from (ox, oy): sideways and up until nothing is in between. Returns [sideways, up]. */
        gazeFrom(g, ox, oh, oy) {
            if (g.from) return g.from;
            const dx = g.x - ox, dy = g.y - oy, d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d, list = clutter(this.cityscape, ox, oy, d + 8), clear = (s, u, b) => {
                FROM.set(ox - ux * b - uy * s, oh + 2.9 + u, oy - uy * b + ux * s);
                return !cramped(FROM, list) && [-5, 0, 5].every(w => { TO.set(g.x - uy * w, 4, g.y + ux * w); return !covered(FROM, TO, list) && this.cityscape.sees(FROM, TO, 0.2, list.boxes) === 1; });
            };
            for (const u of [0, 2.5, 5, 8, 12]) for (const s of [2.2, -2.2, 5, -5, 8.5, -8.5, 12, -12]) if (clear(s, u, 2.5)) return g.from = [s, u];
            return g.from = [2.2, 6];
        },

        /**
         * Ask for a photograph. It is taken during the next frame: the scene is
         * drawn once more from a good spot, without route, rings and outlines,
         * and then the normal picture goes over it. done: gets a JPEG data URL.
         */
        photograph(q, at, done) { this.film = { q, at, done }; },
        /** Called by drawCity once everything is in place. */
        shoot(focus) {
            const f = this.film; if (!f) return; this.film = null;
            const cam = this.camera, was = { pos: cam.position.clone(), fov: cam.fov, hour: this.orbit }, { q, at } = f, h = this.inCity.ground(at.x, at.y), want = new T.Vector3(), look = new T.Vector3(); let fov;
            if (q.id === "summit") { want.set(q.x - 7, h + 4.6, q.y - 2); look.set(q.x - 270, h - 46, q.y - 2); fov = 56; }
            else if (this.gaze && q.id === "monster") { want.copy(cam.position); look.copy(this.look); fov = cam.fov; }
            else fov = this.lookAt(q, at, h, 0, want, look);
            const extras = [this.ribbon, this.goal, this.outlines, this.stopWall, this.puffMesh, ...this.bubbles.map(b => b.s)], shown = extras.map(m => m.visible);
            for (const m of extras) m.visible = false;
            cam.position.copy(want); cam.up.set(0, 1, 0); cam.lookAt(look); cam.fov = fov; cam.updateProjectionMatrix();
            const c = focus.car, src = this.renderer.domElement, cv = document.createElement("canvas"); [cv.width, cv.height] = PHOTO;
            this.finish(0, want.x + (look.x - want.x) * 0.12, want.z + (look.z - want.z) * 0.12, c.a, 0);
            const W = Math.min(src.width, src.height * 16 / 9), H = W * 9 / 16;
            cv.getContext("2d").drawImage(src, (src.width - W) / 2, (src.height - H) / 2, W, H, 0, 0, ...PHOTO);
            extras.forEach((m, i) => { m.visible = shown[i]; });
            cam.position.copy(was.pos); cam.fov = was.fov; cam.updateProjectionMatrix();
            f.done(cv.toDataURL("image/jpeg", 0.84));
        }
    });
})();

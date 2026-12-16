/** Track thumbnails, the in-race map, and the freehand track editor. */
(function () {
    /** Returns a function mapping track metres to canvas pixels. */
    function mapper(track, w, h, pad) {
        const b = track.bounds, k = Math.min((w - pad * 2) / (b.maxX - b.minX), (h - pad * 2) / (b.maxY - b.minY));
        return (x, y) => [w / 2 + (x - b.cx) * k, h / 2 + (y - b.cy) * k];
    }
    function outline(g, track, map) {
        g.beginPath();
        for (let i = 0; i < track.n; i++) { const p = map(track.x[i], track.y[i]); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }
        g.closePath(); g.lineJoin = "round";
    }

    NR.drawThumb = function (cv, track) {
        const { g, w, h } = NR.fit(cv), map = mapper(track, w, h, 10);
        outline(g, track, map);
        g.strokeStyle = "#e9ede8"; g.lineWidth = 3; g.stroke();
        const s = map(track.x[0], track.y[0]);
        g.fillStyle = "#ff6a2b"; g.beginPath(); g.arc(s[0], s[1], 4.5, 0, 7); g.fill();
    };

    /** Draws the track's outline on a map. The path is built once per track and size, as long tracks have thousands of points. */
    const bases = new WeakMap();
    function base(cv, track) {
        const { g, w, h } = NR.fit(cv);
        let b = bases.get(cv);
        if (!b || b.track !== track || b.w !== w || b.h !== h) {
            const map = mapper(track, w, h, 14), path = new Path2D();
            for (let i = 0; i < track.n; i++) path.lineTo(...map(track.x[i], track.y[i]));
            path.closePath();
            bases.set(cv, b = { track, w, h, map, path });
        }
        g.lineJoin = "round";
        g.strokeStyle = "rgba(0,0,0,.6)"; g.lineWidth = 8; g.stroke(b.path); g.strokeStyle = "#e9ede8"; g.lineWidth = 3; g.stroke(b.path);
        return { g, map: b.map };
    }

    /** Training map: crashes underneath, then cars still driving in their species colour, then the leader. */
    NR.drawTrainMap = function (cv, track, frame, color) {
        if (!cv.clientWidth) return;
        const { g, map } = base(cv, track), c = frame.cars, dot = (i, r) => { const p = map(c[i * 6], c[i * 6 + 1]); g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fill(); };
        g.fillStyle = "rgba(255,77,64,.55)";
        for (let i = 0; i < frame.size; i++) if (c[i * 6 + 4] <= 0) dot(i, 2.2);
        g.strokeStyle = "#0c1014"; g.lineWidth = 1;
        for (let i = 0; i < frame.size; i++) if (c[i * 6 + 4] > 0 && i !== frame.leader) { g.fillStyle = color(c[i * 6 + 5]); dot(i, 3.2); g.stroke(); }
        g.fillStyle = color(c[frame.leader * 6 + 5]); dot(frame.leader, 6);
        g.strokeStyle = "#0c1014"; g.lineWidth = 5; g.stroke(); g.strokeStyle = "#fff"; g.lineWidth = 2; g.stroke();
    };

    NR.drawMap = function (cv, race, colors) {
        const { g, map } = base(cv, race.track);
        g.fillStyle = "#58b7ff";
        for (const k of race.pickups) if (k.wait <= 0) { const p = map(k.x, k.y); g.beginPath(); g.arc(p[0], p[1], 2.2, 0, 7); g.fill(); }
        race.cars.forEach((c, i) => {
            const p = map(c.x, c.y), me = c === race.player;
            g.fillStyle = colors[i]; g.strokeStyle = "#0c1014"; g.lineWidth = 2;
            g.beginPath(); g.arc(p[0], p[1], me ? 7 : 5, 0, 7); g.fill(); g.stroke();
        });
    };

    const METRES = 1250;                                           // width of the drawing area

    NR.Editor = class {
        constructor(pad, msg, useBtn) {
            this.pad = pad; this.msg = msg; this.btn = useBtn; this.clear();
            pad.addEventListener("pointerdown", e => { pad.setPointerCapture(e.pointerId); this.raw = [this.at(e)]; this.down = true; this.def = null; this.btn.disabled = true; });
            pad.addEventListener("pointermove", e => {
                if (!this.down) return;
                const p = this.at(e), q = this.raw[this.raw.length - 1];
                if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 6) { this.raw.push(p); this.draw(); }
            });
            for (const ev of ["pointerup", "pointercancel"]) pad.addEventListener(ev, () => { if (this.down) { this.down = false; this.build(); } });
        }
        at(e) { const r = this.pad.getBoundingClientRect(), k = METRES / r.width; return [(e.clientX - r.left - r.width / 2) * k, (e.clientY - r.top - r.height / 2) * k]; }
        clear() { this.raw = []; this.def = null; this.track = null; this.bad = null; this.btn.disabled = true; this.say("Press, drag one big loop, and let go. It closes itself."); this.draw(); }
        say(text, cls = "") { this.msg.textContent = text; this.msg.className = "note " + cls; }

        build() {
            if (this.raw.length < 8) { this.clear(); return; }
            const def = NR.trackFromDrawing(this.raw);
            this.track = new NR.Track(def); this.bad = NR.checkTrack(this.track);
            this.def = this.bad ? null : def; this.btn.disabled = !!this.bad;
            if (this.bad) this.say(this.bad.message + " Draw again to replace it.", "bad");
            else this.say(`Good track, ${(this.track.length / 1000).toFixed(1)} km. Draw again to replace it.`, "ok");
            this.draw();
        }

        draw() {
            if (!this.pad.clientWidth) return;
            const { g, w, h } = NR.fit(this.pad), k = w / METRES, map = (x, y) => [w / 2 + x * k, h / 2 + y * k];
            g.strokeStyle = "rgba(233,237,232,.06)"; g.lineWidth = 1;
            for (let m = 0; m < METRES; m += 100) { const x = Math.round(m * k) + 0.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); if (x < h) { g.moveTo(0, x); g.lineTo(w, x); } g.stroke(); }
            g.lineJoin = g.lineCap = "round";
            if (!this.down && this.track) {
                outline(g, this.track, map);
                g.strokeStyle = this.bad ? "#6b3330" : "#3a454c"; g.lineWidth = Math.max(5, this.track.half * 2 * k); g.stroke();
                g.strokeStyle = "#e9ede8"; g.lineWidth = 1; g.setLineDash([6, 6]); g.stroke(); g.setLineDash([]);
                const s = map(this.track.x[0], this.track.y[0]); g.fillStyle = "#ff6a2b"; g.beginPath(); g.arc(s[0], s[1], 6, 0, 7); g.fill();
                if (this.bad) { const p = map(this.bad.x, this.bad.y); g.strokeStyle = "#ff6f61"; g.lineWidth = 3; g.beginPath(); g.arc(p[0], p[1], 18, 0, 7); g.stroke(); }
            } else if (this.raw.length > 1) {
                g.strokeStyle = "#e9ede8"; g.lineWidth = 4; g.beginPath();
                this.raw.forEach((p, i) => { const q = map(p[0], p[1]); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.stroke();
            }
        }
    };
})();

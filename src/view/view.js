/**
 * View: draws one frame of either the training lab or a race, and owns the
 * cameras, effects and quality settings. It never touches the simulation.
 */
(function () {
    const T = THREE, { HeroCar, TrafficView, GhostView } = NR.Models;
    const LIFT = { h: 0, p: 0 };
    const CAMERAS = ["chase", "cockpit", "drone", "top", "trackside"];

    class View {
        constructor(canvas) {
            this.canvas = canvas;
            this.renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
            this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = T.PCFShadowMap;
            this.renderer.toneMapping = T.ACESFilmicToneMapping;
            this.scene = new T.Scene();
            this.camera = new T.PerspectiveCamera(58, 1, 0.1, 6000);
            this.env = new NR.Environment(this.scene, this.renderer);
            this.traffic = new TrafficView(); this.ghosts = new GhostView();
            this.scene.add(this.traffic, this.ghosts);
            this.leader = new HeroCar(0xff5a1f); this.scene.add(this.leader);
            this.racers = []; this.racerColors = [];
            this.phantom = new HeroCar(0x9fd8ff);                  // the player's own best lap
            this.phantom.traverse(o => { if (o.isMesh) { o.material = new T.MeshBasicMaterial({ color: 0x8fc8ee, transparent: true, opacity: 0.2, depthWrite: false }); o.castShadow = false; } });
            this.phantom.visible = false; this.scene.add(this.phantom);
            this.headlight = new T.SpotLight(0xfff0d6, 0, 95, 0.46, 0.75, 0.5);
            this.scene.add(this.headlight, this.headlight.target);
            this.buildBeams(); this.buildEffects(); this.buildPickups();

            this.composer = new T.EffectComposer(this.renderer, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 2 }));
            this.composer.addPass(new T.RenderPass(this.scene, this.camera));
            this.bloom = new T.UnrealBloomPass(new T.Vector2(4, 4), 0.4, 0.55, 0.95);
            // The glow is soft anyway: half the size looks the same and costs a quarter.
            const size = this.bloom.setSize.bind(this.bloom); this.bloom.setSize = (w, h) => { const k = this.quality === "high" ? 1 : 2; size(Math.ceil(w / k), Math.ceil(h / k)); };
            this.composer.addPass(this.bloom); this.composer.addPass(new T.OutputPass());
            this.mode = "chase"; this.orbit = 0; this.fov = 58; this.shake = 0; this.snap = true;
            this.look = new T.Vector3(); this.heading = 0;
            this.turn = { yaw: 0, pitch: 0, zoom: 1, used: false, idle: 0 };   // how far the player has dragged the view round
            this.hour = 19.1; this.rain = false; this.baseH = 0; this.tilt = 0;
            this.quality = "auto"; this.scale = 1; this.best = 1; this.slow = 0; this.fast = 0; this.frameMs = 16; this.idle = false;
            addEventListener("resize", () => this.resize());
            this.resize();
        }

        setTrack(track) {
            if (this.land) { this.scene.remove(this.land); this.land.dispose(); }
            this.track = track;
            this.land = new NR.Landscape(track);
            this.scene.add(this.land);
            this.snap = true; this.marks.count = 0; this.markAt = 0;
        }

        setRacers(colors) {
            for (const r of this.racers) { this.scene.remove(r); r.paint.dispose(); r.brake.dispose(); }
            this.racers = colors.map(c => { const r = new HeroCar(c); this.scene.add(r); return r; });
        }

        resize() {
            const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
            const ratio = Math.min(devicePixelRatio || 1, this.quality === "high" ? 2 : 1.5) * this.scale;
            this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false);
            this.composer.setPixelRatio(ratio); this.composer.setSize(w, h);
            this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
        }

        setQuality(q) {
            this.quality = q; this.scale = q === "low" ? 0.65 : q === "cool" ? 0.8 : 1; this.best = 1; this.slow = this.fast = 0;
            for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) { t.samples = q === "high" ? 4 : 2; t.dispose(); }
            this.renderer.shadowMap.enabled = this.env.sun.castShadow = q !== "low";
            this.resize();
        }

        /** In auto mode, trade resolution for smoothness when the machine struggles, and take it back once it copes. `idle`: the app draws fewer frames on purpose. */
        adapt(dt) {
            if (this.idle || dt <= 0) { this.slow = this.fast = 0; return; }
            this.frameMs = NR.lerp(this.frameMs, dt * 1000, 0.05);
            if (this.quality !== "auto" || dt > 0.25) return;
            this.fast = this.frameMs < 19 ? this.fast + dt : 0;
            if (this.fast > 10 && this.scale < this.best) { this.scale = Math.min(this.best, this.scale + 0.15); this.fast = 0; this.raised = performance.now(); if (this.scale >= 0.65) this.env.sun.castShadow = true; return this.resize(); }
            this.slow = this.frameMs > 25 ? this.slow + dt : 0;
            if (this.slow > 1.5 && this.scale > 0.5) {
                this.scale = Math.max(0.5, this.scale - 0.15); this.slow = 0;
                if (performance.now() - (this.raised || -1e9) < 15000) this.best = this.scale;   // that was too much for it: do not try again
                if (this.scale < 0.65) this.env.sun.castShadow = false;
                this.resize();
            }
        }

        // ── Sensor beams ──────────────────────────────────────────────────────
        buildBeams() {
            const n = NR.BEAMS.length, g = new T.BufferGeometry();
            this.beamPos = new T.BufferAttribute(new Float32Array(n * 4 * 3), 3).setUsage(T.DynamicDrawUsage);
            this.beamCol = new T.BufferAttribute(new Float32Array(n * 4 * 4), 4).setUsage(T.DynamicDrawUsage);
            g.setAttribute("position", this.beamPos); g.setAttribute("color", this.beamCol);
            g.setIndex(NR.BEAMS.flatMap((_, i) => [0, 1, 2, 2, 1, 3].map(k => k + i * 4)));
            this.beams = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false }));
            this.beams.frustumCulled = false; this.beams.renderOrder = 5;
            this.dots = NR.Models.instanced(new T.SphereGeometry(0.2, 10, 8), new T.MeshBasicMaterial(), n);
            this.scene.add(this.beams, this.dots);
        }

        /** Beams glow orange in proportion to how much each one is driving the current decision. */
        drawBeams(x, y, a, lead) {
            const { steer, throttle } = lead.explain, col = new T.Color();
            let max = 0.25;
            for (let i = 0; i < NR.BEAMS.length; i++) max = Math.max(max, Math.abs(steer[i]) + Math.abs(throttle[i]) * 0.6);
            NR.BEAMS.forEach((b, i) => {
                const k = Math.min(1, (Math.abs(steer[i]) + Math.abs(throttle[i]) * 0.6) / max), d = lead.dist[i], ux = Math.cos(a + b.a), uy = Math.sin(a + b.a), w = 0.05 + k * 0.13;
                const px = -uy * w, py = ux * w, ex = x + ux * d, ey = y + uy * d, sx = x + ux * 1.6, sy = y + uy * 1.6, o = i * 12, P = this.beamPos.array, C = this.beamCol.array;
                P.set([sx + px, 0.5, sy + py, sx - px, 0.5, sy - py, ex + px * 1.6, 0.5, ey + py * 1.6, ex - px * 1.6, 0.5, ey - py * 1.6], o);
                const r = NR.lerp(0.45, 2.4, k), g = NR.lerp(0.62, 0.75, k), bl = NR.lerp(0.72, 0.12, k), al = NR.lerp(0.14, 0.85, k);
                for (let v = 0; v < 4; v++) C.set([r, g, bl, al * (v < 2 ? 0.35 : 1)], (i * 4 + v) * 4);
                const hit = d < b.range - 0.5;
                NR.Models.setInstance(this.dots, i, ex, ey, 0, hit ? 0.55 + k * 0.9 : 0.001, 0.5);
                this.dots.setColorAt(i, lead.onCar[i] ? col.setRGB(2.2, 0.25, 0.2) : col.setRGB(r * 0.9, g, bl));
            });
            this.dots.count = NR.BEAMS.length;
            this.beamPos.needsUpdate = this.beamCol.needsUpdate = this.dots.instanceMatrix.needsUpdate = this.dots.instanceColor.needsUpdate = true;
        }

        // ── Tyre marks and smoke ──────────────────────────────────────────────
        buildEffects() {
            this.marks = NR.Models.instanced(new T.PlaneGeometry(1, 0.26).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0x07080a, transparent: true, opacity: 0.4, depthWrite: false }), 1600);
            this.marks.renderOrder = 1; this.markAt = 0; this.scene.add(this.marks);
            const N = this.puffMax = 260, g = new T.BufferGeometry();
            this.puffs = Array.from({ length: N }, () => ({ life: 0, floor: 0, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, size: 1, hot: 0 })); this.puffAt = 0;
            for (const [k, s] of [["position", 3], ["info", 3]]) g.setAttribute(k, new T.BufferAttribute(new Float32Array(N * s), s).setUsage(T.DynamicDrawUsage));
            this.puffMesh = new T.Points(g, new T.ShaderMaterial({
                transparent: true, depthWrite: false, uniforms: { map: { value: NR.glowTex() }, tint: { value: new T.Color() }, h: { value: 900 } },
                vertexShader: `attribute vec3 info; varying vec2 vI; uniform float h; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); vI=vec2(info.x*smoothstep(2.,9.,-p.z),info.z); gl_Position=projectionMatrix*p; gl_PointSize=min(420.,info.y*h/max(.5,-p.z)); }`,
                fragmentShader: `uniform sampler2D map; uniform vec3 tint; varying vec2 vI; void main(){ float a=texture2D(map,gl_PointCoord).a; gl_FragColor=vec4(mix(tint,vec3(2.6,1.1,.25),vI.y),a*vI.x); }`
            }));
            this.puffMesh.frustumCulled = false; this.puffMesh.renderOrder = 6; this.scene.add(this.puffMesh);
        }

        buildPickups() {
            const can = T.mergeGeometries([new T.CylinderGeometry(0.34, 0.34, 1.0, 14), new T.CylinderGeometry(0.16, 0.3, 0.24, 14).translate(0, 0.62, 0)]);
            const disc = new T.PlaneGeometry(4.6, 4.6).rotateX(-Math.PI / 2);
            this.cans = NR.Models.instanced(can, new T.MeshBasicMaterial({ color: new T.Color(0.25, 1.1, 2.6) }), 80);
            this.canGlow = NR.Models.instanced(disc, new T.MeshBasicMaterial({ map: NR.glowTex(), color: 0x3fa9ff, transparent: true, opacity: 0.75, blending: T.AdditiveBlending, depthWrite: false }), 80);
            this.canGlow.renderOrder = 3;
            this.scene.add(this.cans, this.canGlow);
        }
        drawPickups(list) {
            const t = performance.now() / 1000;
            let n = 0;
            for (const p of list) {
                if (p.wait > 0 || n >= 80) continue;
                NR.Models.setInstance(this.cans, n, p.x, p.y, t * 2, 1.15, 1.15 + Math.sin(t * 2.6 + p.s) * 0.14);
                NR.Models.setInstance(this.canGlow, n++, p.x, p.y, 0, 1, 0.06);
            }
            this.cans.count = this.canGlow.count = n;
            this.cans.instanceMatrix.needsUpdate = this.canGlow.instanceMatrix.needsUpdate = true;
        }

        /** Height h and slope p of the road under (x, y) for something pointing along a. Flat everywhere but in the city's east. Reuses one object. */
        lift(x, y, a) {
            const c = this.inCity, L = LIFT;
            if (!c || x < c.bounds.x1 - 4) { L.h = L.p = 0; return L; }
            const u = Math.cos(a) * 1.6, v = Math.sin(a) * 1.6, f = c.ground(x + u, y + v), b = c.ground(x - u, y - v);
            L.h = (f + b) / 2; L.p = Math.atan2(f - b, 3.2);
            return L;
        }

        /** y is metres above the road under the car being watched. */
        puff(x, y, z, vx, vy, vz, size, hot = 0) {
            y += this.baseH;
            Object.assign(this.puffs[this.puffAt], { life: 1, floor: this.baseH, x, y, z, vx, vy, vz, size, hot });
            this.puffAt = (this.puffAt + 1) % this.puffMax;
        }

        sparks(x, y, n = 14, up = 0.5) { for (let i = 0; i < n; i++) this.puff(x, up, y, (Math.random() - 0.5) * 14, Math.random() * 6, (Math.random() - 0.5) * 14, 0.25, 1); }

        /** Rubber, smoke, spray and exhaust for one race car. */
        carEffects(x, y, a, c, dt) {
            const ca = Math.cos(a), sa = Math.sin(a), slide = Math.abs(c.vl);
            if (slide > 3 && Math.abs(c.vf) > 6) for (const s of [-0.85, 0.85]) {
                const wx = x - ca * 1.36 - sa * s, wy = y - sa * 1.36 + ca * s;
                NR.Models.setInstance(this.marks, this.markAt, wx, wy, Math.atan2(c.vy, c.vx), 1, this.baseH + 0.045 + (this.markAt % 8) * 0.0006, this.tilt);
                this.markAt = (this.markAt + 1) % 1600; this.marks.count = Math.min(1600, Math.max(this.marks.count, this.markAt));
                this.marks.instanceMatrix.needsUpdate = true;
                if (Math.random() < dt * 30) this.puff(wx, 0.3, wy, c.vx * 0.15, 0.8, c.vy * 0.15, 1.5 + slide * 0.1);
            }
            if (this.rain && c.vf > 12 && Math.random() < dt * 40) this.puff(x - ca * 2.3, 0.4, y - sa * 2.3, c.vx * 0.4, 1.2, c.vy * 0.4, 1.6);
            if (c.scraping && Math.random() < dt * 45) { const sd = Math.sign(c.d) || 1; this.puff(x - sa * sd, 0.6, y + ca * sd, c.vx * 0.5, 2 + Math.random() * 2, c.vy * 0.5, 0.16, 1); }
            if (c.boosting) for (const s of [-0.4, 0.4]) this.puff(x - ca * 2.4 - sa * s, 0.4, y - sa * 2.4 + ca * s, c.vx * 0.75, 0, c.vy * 0.75, 0.55, 1);
        }

        updateEffects(dt) {
            const P = this.puffMesh.geometry.attributes.position, I = this.puffMesh.geometry.attributes.info;
            this.puffs.forEach((p, i) => {
                if (p.life > 0) {
                    p.life -= dt * (p.hot ? 3.5 : 1.1); p.x += p.vx * dt; p.y = Math.max(p.floor + (p.hot ? 0.05 : p.size * 0.42), p.y + p.vy * dt); p.z += p.vz * dt;
                    if (p.hot) p.vy -= 12 * dt; else p.size += dt * 2.4;
                }
                P.setXYZ(i, p.x, p.y, p.z); I.setXYZ(i, Math.max(0, p.life) * (p.hot ? 1 : 0.22), p.size, p.hot);
            });
            P.needsUpdate = I.needsUpdate = true;
            const u = this.puffMesh.material.uniforms;
            u.tint.value.copy(this.scene.fog.color).lerp(new T.Color(0.6, 0.6, 0.6), 0.5); u.h.value = this.renderer.domElement.height;
        }

        // ── Cameras ───────────────────────────────────────────────────────────
        nextCamera() { if (this.walker && this.walker.ride) { this.walker.outside = !this.walker.outside; this.snap = true; return this.mode; }   // in the cable car: inside or from outside
            this.mode = CAMERAS[(CAMERAS.indexOf(this.mode) + 1) % CAMERAS.length]; this.snap = true; return this.mode; }

        moveCamera(dt, x, y, a, v, fast) {
            const town = this.inCity, h = this.baseH, t = this.tilt, hole = town && town.tunnel, near = (px, py, m) => !!hole && Math.abs(py - hole.y) < 9 && px > hole.x0 - m && px < hole.x1 + m;
            // Near its ends too, where a camera outside the car would still be in the rock.
            const inside = near(x, y, this.mode === "cockpit" || this.mode === "chase" ? 0 : 24);
            // Inside the tunnel only the two cameras that stay with the car can see anything.
            const cam = this.camera; let mode = fast && this.mode !== "top" ? "far" : inside && this.mode !== "cockpit" ? "chase" : this.mode;
            if (mode !== this.lastMode) { this.snap = true; this.lastMode = mode; }
            if (Math.hypot(x - this.look.x, y - this.look.z) > 260 && !fast) this.snap = true;
            const ease = r => this.snap ? 1 : 1 - Math.exp(-r * dt);
            this.heading = NR.lerpAngle(this.heading, a, ease(mode === "cockpit" ? 60 : 4.2));
            const spin = this.turn; spin.idle += dt; if (town && spin.idle > 1.5 && Math.abs(v) > 2 && !this.sight && !this.walker) { spin.yaw *= Math.exp(-2.5 * dt); spin.pitch *= Math.exp(-2.5 * dt); spin.used = false; }
            const face = this.heading + (town && mode === "chase" || mode === "cockpit" && town ? spin.yaw : 0), c = Math.cos(face), s = Math.sin(face), speed = Math.min(1.2, Math.abs(v) / NR.CAR.vmax);
            const want = new T.Vector3(), look = new T.Vector3(x, h + 0.9, y);
            let fov = 58, rate = 30, lookRate = 30;
            this.leaderHidden = mode === "cockpit";
            if (mode === "chase") {
                const back = 7.4 + speed * 1.8;
                want.set(x - c * back, h - back * t * 0.7 + 2.75 + speed * 0.3 + (town ? spin.pitch * 9 : 0), y - s * back); look.set(x + c * 7, h + 7 * t + 1.1, y + s * 7); fov = 56 + speed * 20; rate = 22;
            } else if (mode === "cockpit") {
                const eye = town ? 1.5 : 1.12, ca = Math.cos(this.heading), sa = Math.sin(this.heading);   // on a street you need to see over the car ahead
                want.set(x + ca * 0.55, h + eye + t * 0.55, y + sa * 0.55); look.set(x + c * 30, h + eye - (town ? 0.9 + spin.pitch * 24 : 0.22) + t * 30 * Math.cos(town ? spin.yaw : 0), y + s * 30); fov = 68 + speed * 14; rate = lookRate = 200;
            } else if (mode === "drone") {
                this.orbit += dt * 0.16;
                const R = this.inCity ? 15 : 24;                 // between buildings the drone stays in closer
                want.set(x + Math.cos(this.orbit) * R, h + 10 + Math.sin(this.orbit * 0.7) * 4, y + Math.sin(this.orbit) * R); fov = 46; rate = 5; lookRate = 9;
            } else if (mode === "top") {
                want.set(x + c * 14 - 0.01, h + (fast ? 190 : 72), y + s * 14); look.set(x + c * 14, h, y + s * 14); fov = 46; rate = fast ? 3 : 9; lookRate = rate;
            } else if (mode === "far") {
                // Fast-forward: a whole circuit seen from above, or a high follow on the long expressway.
                const b = this.track.bounds, whole = this.track.kind !== "highway", size = whole ? Math.max((b.maxY - b.minY) * 1.25, (b.maxX - b.minX) * 2 / cam.aspect) : 520;
                const cx = whole ? b.cx : x, cy = whole ? b.cy : y;
                want.set(cx, size * 1.02, cy + size * 0.42); look.set(cx, 0, cy + size * 0.03); fov = 50; rate = whole ? 3 : 9; lookRate = rate;
            } else if (h > 0 && town.roadAt(x, y)) {               // mountain road: posts on the outside of the rail
                const q = town.roadAt(x + c * 12, y + s * 12) || town.roadAt(x, y), post = 1000 * (q.road.id + 1) + Math.round(q.s / 70), k = NR.clamp(Math.round(q.s / 70) * 35, 0, q.road.pts.length - 1), p = q.road.pts[k], o = q.road.wall + 1.2;
                if (post !== this.post) { this.post = post; this.snap = true; }
                want.set(p.x + Math.sin(p.a) * o, p.h + 4.2, p.y - Math.cos(p.a) * o); fov = NR.clamp(1300 / (Math.hypot(want.x - x, want.z - y) + 12), 18, 62); rate = 200; lookRate = 14;
            } else if (town) {                                     // street corner: a camera on the nearest junction
                let n = null, best = Infinity;
                for (const q of this.inCity.nodes) if (q.ways) { const d = Math.hypot(q.x - x - c * 18, q.y - y - s * 18) - (q.id === this.post ? 14 : 0); if (d < best) { best = d; n = q; } }
                if (n.id !== this.post) { this.post = n.id; this.snap = true; }
                want.set(n.x + 10.5, 4.6, n.y + 10.5); fov = NR.clamp(1300 / (Math.hypot(want.x - x, want.z - y) + 12), 18, 62); rate = 200; lookRate = 14;
            } else {                                               // trackside: fixed posts that pan with the car
                const gap = 130, post = Math.round((this.track.s[this.track.nearestIndex(x, y)] + 30) / gap);
                const p = this.track.at(post * gap, (post % 2 ? 1 : -1) * (this.track.half + 3));
                if (post !== this.post) { this.post = post; this.snap = true; }
                want.set(p.x, 3.2, p.y); const d = Math.hypot(p.x - x, p.y - y); fov = NR.clamp(1400 / (d + 14), 16, 60); rate = 200; lookRate = 14;
            }
            const free = this.walker || this.gaze || this.sight || this.passing;
            if (town && free) {
                mode = this.walker ? "foot" : "sight"; this.leaderHidden = false;
                if (this.lastFree !== mode) { this.lastFree = mode; if (mode === "foot") this.snap = true; }
                ({ fov, rate, lookRate } = this.freeCamera(dt, x, y, h, want, look));
            } else if (this.lastFree) { this.lastFree = null; this.snap = true; spin.yaw = spin.pitch = 0; spin.zoom = 1; spin.used = false; }
            cam.position.lerp(want, ease(rate)); this.look.lerp(look, ease(lookRate));
            cam.up.set(mode === "top" ? c : 0, mode === "top" ? 0 : 1, mode === "top" ? s : 0);
            if (this.shake > 0.01) {
                cam.position.x += (Math.random() - 0.5) * this.shake; cam.position.y += (Math.random() - 0.5) * this.shake * 0.6;
                this.shake *= Math.exp(-6 * dt);
            }
            const p = cam.position;
            // A camera still in the tunnel stays under its roof, wherever the car has got to; any other stays above the ground.
            if (near(p.x, p.z, 1.5)) p.y = NR.clamp(p.y, town.ground(p.x, p.z) + 0.6, town.ground(p.x, p.z) + 5.4);
            else if (town && town.terrain) p.y = Math.max(p.y, Math.max(p.x > town.hillBox.x0 ? town.terrain(p.x, p.z) : 0, p.x > town.bounds.x1 ? town.ground(p.x, p.z) : 0) + 0.8);
            p.y = Math.max(0.5, p.y);
            cam.lookAt(this.look);
            this.fov = NR.lerp(this.fov, fov, ease(4));
            if (Math.abs(cam.fov - this.fov) > 0.02) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
            this.snap = false;
        }

        /** Cameras that are not about driving: on foot, the monster, and looking at a sight, which dragging turns round. Fills want and look. */
        freeCamera(dt, x, y, h, want, look) {
            const spin = this.turn, w = this.walker, g = this.gaze, q = this.sight;
            if (g) {                                               // first over the car (or the shoulder) with everybody pointing, then close up
                const ox = w ? w.x : x, oy = w ? w.y : y, oh = w ? w.h : h, dx = g.x - ox, dy = g.y - oy, d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d, close = NR.clamp((g.t - 1.8) / 1.5, 0, 1), u = close * close * (3 - 2 * close);
                const back = NR.lerp(w ? 5.5 : 8.5, 2.5, u), [side, up] = this.gazeFrom(g, ox, oh, oy), o = NR.lerp(2.2, side, u);
                want.set(ox - ux * back - uy * o, oh + NR.lerp(3.4, 2.9 + up, u), oy - uy * back + ux * o); look.set(g.x, NR.lerp(3, 4.2, u), g.y);
                this.keepClear(want, ox, oh + 2, oy);
                return { fov: NR.lerp(46, NR.clamp(1150 / d, 12, 44), u), rate: 5, lookRate: 5 };
            }
            if (!w && this.passing) {                              // the ship goes through the open bridge, seen from over the water behind it
                const p = this.passing; want.set(p.x, 13, p.y); look.set(p.ship.x, 6.5, p.ship.y); this.leaderHidden = false;
                return { fov: NR.clamp(2600 / Math.hypot(p.ship.x - p.x, p.ship.y - p.y), 30, 62), rate: 200, lookRate: 4 };
            }
            if (w) {
                const far = w.ride ? w.outside ? 9 * spin.zoom : 0 : this.mode === "cockpit" ? 0 : 4.6 * spin.zoom, up = NR.clamp(0.16 + spin.pitch, -0.35, 1.2), c = Math.cos(w.yaw), s = Math.sin(w.yaw);
                if (!far) { want.set(w.x, w.h + 1.66, w.y); look.set(w.x + c * 20, w.h + 1.66 - Math.tan(up - 0.16) * 20, w.y + s * 20); return { fov: w.ride ? 72 : 66, rate: w.ride ? 1e3 : 60, lookRate: w.ride ? 1e3 : 60 }; }
                // Pull in rather than look through a wall.
                let m = w.ride ? far : 0.6; while (m < far && w.clear(w.x - c * Math.cos(up) * (m + 0.5), w.y - s * Math.cos(up) * (m + 0.5))) m += 0.4; m = Math.min(m, far);
                want.set(w.x - c * Math.cos(up) * m, w.h + 1.7 + Math.sin(up) * m, w.y - s * Math.cos(up) * m); look.set(w.x + c * 2, w.h + 1.6 - Math.sin(up) * 0.6, w.y + s * 2);
                return { fov: 60, rate: 16, lookRate: 22 };
            }
            const at = this.sightAt, dx = q.x - at.px, dy = q.y - at.py;
            if (q.id === "summit") {                               // over their shoulder, at the whole city
                const a = Math.PI + spin.yaw, sway = spin.used ? 0 : Math.sin(this.orbit += dt * 0.35) * 5;
                want.set(q.x + 13 * Math.cos(a + Math.PI), h + 5.2, q.y - 2 + sway + 13 * Math.sin(a + Math.PI)); look.set(want.x + Math.cos(a) * 260, h - 46 - spin.pitch * 220, want.z + Math.sin(a) * 260);
                return { fov: 58 * spin.zoom, rate: spin.used ? 12 : 2.2, lookRate: spin.used ? 12 : 2.6 };
            }
            if (spin.used) {                                       // all the way round it
                const R = (Math.max(q.high * 1.15, q.cell ? Math.max(q.w, q.d) * 0.62 : 34) + 6) * spin.zoom, a = Math.atan2(-dy, -dx) + spin.yaw, up = this.overTop(q, a, R, NR.clamp(0.22 + spin.pitch, 0.04, 1.35));
                look.set(q.x, q.high * 0.42, q.y); want.set(q.x + Math.cos(a) * Math.cos(up) * R, Math.max(2, q.high * 0.3 + Math.sin(up) * R), q.y + Math.sin(a) * Math.cos(up) * R);
                return { fov: 54, rate: 9, lookRate: 9 };
            }
            return { fov: this.lookAt(q, at, h, this.orbit += dt * 0.35, want, look), rate: 2.2, lookRate: 2.6 };   // parked: the best view from this side
        }
        /** Brings a camera position in towards (x, y) when a building stands in between. h: height there. */
        keepClear(want, x, h, y) { const a = this.eyeAt = this.eyeAt || new T.Vector3(); a.set(x, h, y); const f = this.cityscape.sees(a, want); if (f < 1) want.lerpVectors(a, want, Math.max(0.1, f)); }
        /** The player drags the view by dx, dy pixels. On foot that also turns the walker. */
        drag(dx, dy) { const s = this.turn; if (this.walker) this.walker.turn(dx * 0.005); else s.yaw += dx * (this.sight ? -0.006 : 0.005); s.pitch = NR.clamp(s.pitch + dy * 0.004, -0.5, 1.15); s.used = true; s.idle = 0; }
        zoom(k) { this.turn.zoom = NR.clamp(this.turn.zoom * k, 0.5, 1.8); if (this.sight) this.turn.used = true; }

        // ── Frames ────────────────────────────────────────────────────────────
        /** One frame of the lab. f: latest worker frame. */
        drawTraining(f, dt, colorOf, showBeams) {
            const o = f.leader * 6, x = f.cars[o], y = f.cars[o + 1], a = f.cars[o + 2], L = f.lead, fast = f.rate > 6;
            this.wide = fast && this.mode !== "top";
            for (const r of this.racers) r.visible = false;
            this.phantom.visible = false; this.cans.count = this.canGlow.count = 0;
            this.ghosts.visible = true; this.ghosts.update(f.cars, f.leader, colorOf, this.wide ? 4.5 : 1);
            this.traffic.update(f.traffic, performance.now() / 1000);
            this.leader.paint.color.copy(L.alive ? colorOf(L.species) : new T.Color(0x3a3d40));
            this.leader.scale.setScalar(this.wide ? 5.5 : 1);
            this.leader.place(x, y, a, { throttle: L.throttle, vf: L.speed, yaw: L.steer * 0.6 }, dt);
            this.moveCamera(dt, x, y, a, L.speed, fast);
            this.leader.visible = !this.leaderHidden;
            this.beams.visible = this.dots.visible = showBeams && L.alive && !this.leaderHidden && !this.wide;
            if (this.beams.visible) this.drawBeams(x, y, a, L);
            this.finish(dt, x, y, a, L.speed);
        }

        /** One frame of a race. k: how far we are between two physics steps. */
        drawRace(race, k, dt, phantom) {
            this.wide = false;
            this.leader.visible = this.beams.visible = this.dots.visible = this.ghosts.visible = false;
            const list = race.traffic.cars, data = new Float32Array(list.length * 5);
            list.forEach((c, i) => data.set([NR.lerp(c.px, c.x, k), NR.lerp(c.py, c.y, k), NR.lerpAngle(c.pa, c.a, k), c.type, c.signal], i * 5));
            this.traffic.update(data, performance.now() / 1000);
            this.drawPickups(race.pickups);
            const me = race.player;
            let pose = null;
            race.cars.forEach((c, i) => {
                const x = NR.lerp(c.px, c.x, k), y = NR.lerp(c.py, c.y, k), a = NR.lerpAngle(c.pa, c.a, k), m = this.racers[i];
                m.place(x, y, a, c, dt);
                if (dt > 0) this.carEffects(x, y, a, c, dt);
                if (c === me) pose = { x, y, a };
            });
            this.phantom.visible = !!phantom;
            if (phantom) this.phantom.place(phantom.x, phantom.y, phantom.a);
            this.moveCamera(dt, pose.x, pose.y, pose.a, me.vf, false);
            race.cars.forEach((c, i) => { this.racers[i].visible = !(c === me && this.leaderHidden); });
            this.finish(dt, pose.x, pose.y, pose.a, me.vf);
        }

        finish(dt, x, y, a, v) {
            this.env.set(this.hour, this.rain);
            // The air clears with height, so the whole city shows from the mountain.
            const high = NR.clamp((this.camera.position.y - 20) / 70, 0, 1), under = !!this.inCity && !!this.inCity.tunnel && this.inCity.inTunnel(this.camera.position.x, this.camera.position.z), h = this.baseH;
            this.scene.fog.density = this.wide ? 0.00025 : (this.rain ? 0.0042 : 0.0017) * (1 - high * (this.rain ? 0.55 : 0.68)) * (this.inCity && !this.rain ? 1 - 0.4 * this.env.lamps * (1 - high) : 1);   // lit windows carry far on a clear night
            this.env.rainMesh.visible = this.rain && !this.wide && !under;
            this.land.light(this.env.lamps, this.rain);
            const c = Math.cos(a), s = Math.sin(a);
            this.headlight.intensity = this.wide ? 0 : this.rain ? 9 : 15 * this.env.lamps;
            if (under && !this.wide) this.headlight.intensity = 24;
            this.headlight.position.set(x + c * 2.1, h + 0.95, y + s * 2.1); this.headlight.target.position.set(x + c * 24, h + 0.1 + 24 * this.tilt, y + s * 24);
            this.env.update(dt, this.camera, this.leaderHidden || this.walker ? this.camera.position : new T.Vector3(x, h, y));
            this.ghosts.mat.uniforms.glow.value = 0.75 + this.env.lamps * 0.35;
            this.updateEffects(dt);
            this.bloom.strength = 0.08 + this.env.lamps * (this.inCity ? 0.22 + high * 0.14 : 0.2); if (this.inCity) this.land.farLights.look(this.renderer.domElement.height, this.scene.fog.density);
            this.renderer.toneMappingExposure = this.env.expo;
            this.adapt(dt); NR.siftAll(this.camera, this.env.sun.target.position.x, this.env.sun.target.position.z);
            this.composer.render(dt);
        }
    }
    View.CAMERAS = CAMERAS;
    NR.View = View;
})();

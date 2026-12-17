/**
 * Everything that stands still: road, barriers, kerbs, lamps, city and trees,
 * generated from whatever track is loaded.
 */
(function () {
    const T = THREE;
    const canvasTex = (w, h, draw, srgb = true) => {
        const c = document.createElement("canvas"); c.width = w; c.height = h;
        draw(c.getContext("2d"), w, h);
        const t = new T.CanvasTexture(c);
        t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 12;
        if (srgb) t.colorSpace = T.SRGBColorSpace;
        return t;
    };

    function asphalt(g, w, h) {
        const r = NR.rng(4);
        g.fillStyle = "#34373a"; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 26000; i++) { const v = 34 + r() * 46; g.fillStyle = `rgba(${v},${v + 2},${v + 4},.5)`; g.fillRect(r() * w, r() * h, 1.6, 1.6); }
        const px = m => m / (NR.ROAD.half * 2) * w, mid = w / 2;
        g.globalAlpha = 0.16; g.fillStyle = "#0c0d0e";            // darker wheel tracks in each lane
        for (const lane of [-1, 0, 1]) for (const s of [-0.8, 0.8]) g.fillRect(mid + px(lane * NR.ROAD.laneWidth + s) - px(0.32), 0, px(0.64), h);
        g.globalAlpha = 1; g.fillStyle = "#d8d9d2";
        for (const x of [-2.1, 2.1]) g.fillRect(mid + px(x) - px(0.08), 0, px(0.16), h * 0.36);
        for (const x of [-6.45, 6.45]) g.fillRect(mid + px(x) - px(0.1), 0, px(0.2), h);
    }

    const glowTex = () => canvasTex(128, 128, (g, w) => {
        const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
        r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.35, "rgba(255,255,255,.42)"); r.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = r; g.fillRect(0, 0, w, w);
    });

    /** Street lamps at [x, y, angle, height], reaching out to the left. Returns a function that sets how brightly they burn. */
    function lampMeshes(group, spots, own = m => m) {
        const n = spots.length, { instanced, setInstance } = NR.Models;
        const pole = T.mergeGeometries([new T.CylinderGeometry(0.09, 0.15, 8.4, 6).translate(0, 4.2, 0), new T.BoxGeometry(0.12, 0.1, 2.9).translate(0, 8.4, -1.35)]);
        const bulb = own(new T.MeshBasicMaterial()), pool = own(new T.MeshBasicMaterial({ map: own(glowTex()), transparent: true, blending: T.AdditiveBlending, depthWrite: false, color: 0xffb26a }));
        const meshes = [instanced(pole, own(new T.MeshStandardMaterial({ color: 0x2a3034, metalness: 0.5, roughness: 0.5 })), n), instanced(new T.BoxGeometry(0.34, 0.1, 0.95).translate(0, 8.32, -2.6), bulb, n),
            instanced(new T.PlaneGeometry(25, 17).rotateX(-Math.PI / 2).translate(0, 0.05, -4.6), pool, n)];
        spots.forEach((s, i) => { meshes.forEach((m, j) => setInstance(m, i, s[0], s[1], s[2], 1, s[3], j === meshes.length - 1 ? s[4] : 0)); });   // the light lies along a sloping road
        for (const m of meshes) m.count = n;
        NR.sift(meshes[0], 600); NR.sift(meshes[1]); NR.sift(meshes[2], 900);
        meshes[2].renderOrder = 2;
        group.add(...meshes);
        const set = (lamps, wet) => {
            bulb.color.setRGB(0.4 + 3 * lamps, 0.4 + 2 * lamps, 0.38 + lamps);
            pool.opacity = lamps * (wet ? 0.36 : 0.3); pool.visible = lamps > 0.02;
        };
        // Lets one lamp be taken away while it lies broken (repair.js).
        const kept = meshes.map(m => m.full.slice());
        return Object.assign(set, { spots, poleShape: pole, bulbShape: meshes[1].geometry, steel: meshes[0].material, show(i, on) { meshes.forEach((m, j) => { for (let e = 0; e < 16; e++) m.full[i * 16 + e] = on ? kept[j][i * 16 + e] : 0; m.sieve.stale = true; }); } });
    }

    /** Trees at [x, y, size, turn]. */
    function treeMeshes(group, spots, r, own = m => m) {
        const trunk = new T.CylinderGeometry(0.14, 0.22, 2.2, 5).translate(0, 1.1, 0).toNonIndexed();
        const crown = T.mergeGeometries([new T.IcosahedronGeometry(1.7, 0).scale(1, 1.15, 1).translate(0, 3.4, 0), new T.IcosahedronGeometry(1.2, 0).translate(0.7, 4.7, 0.3), new T.IcosahedronGeometry(1.1, 0).translate(-0.7, 4.2, -0.5)]);
        const a = NR.Models.instanced(trunk, own(new T.MeshStandardMaterial({ color: 0x3a2d22, roughness: 1 })), spots.length);
        const b = NR.Models.instanced(crown, own(new T.MeshStandardMaterial({ roughness: 0.95, flatShading: true })), spots.length), col = new T.Color();
        spots.forEach((s, i) => { for (const m of [a, b]) NR.Models.setInstance(m, i, s[0], s[1], s[3], s[2]); b.setColorAt(i, col.setHSL(0.27 + r() * 0.09, 0.32, 0.13 + r() * 0.09)); });
        a.count = b.count = spots.length; b.castShadow = true; NR.sift(a, 260); NR.sift(b, 1100);
        group.add(a, b);
    }

    class Landscape extends T.Group {
        constructor(track) {
            super();
            this.track = track; this.owned = [];
            this.rand = NR.rng(track.n * 31 + 7);
            this.mapClearance();
            this.road(); this.barriers(); this.gantry(); this.streetLamps(); this.city(); this.trees(); this.ground();
        }

        own(...x) { this.owned.push(...x); return x[0]; }
        dispose() {
            this.traverse(o => { if (o.sieve) NR.unsift(o); if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
            for (const o of this.owned) o.dispose();
        }

        /** Coarse grid holding the distance to the road, so scenery can keep clear of it. */
        mapClearance() {
            const b = this.track.bounds, CELL = this.cell = 12, M = 380;
            this.gx = b.minX - M; this.gy = b.minY - M;
            this.gw = Math.ceil((b.maxX - b.minX + M * 2) / CELL); this.gh = Math.ceil((b.maxY - b.minY + M * 2) / CELL);
            const d = this.dist = new Float32Array(this.gw * this.gh).fill(1e9), R = 30;
            for (let i = 0; i < this.track.n; i += 2) {
                const cx = Math.floor((this.track.x[i] - this.gx) / CELL), cy = Math.floor((this.track.y[i] - this.gy) / CELL);
                for (let y = Math.max(0, cy - R); y <= Math.min(this.gh - 1, cy + R); y++) for (let x = Math.max(0, cx - R); x <= Math.min(this.gw - 1, cx + R); x++) {
                    const q = Math.hypot(this.gx + (x + 0.5) * CELL - this.track.x[i], this.gy + (y + 0.5) * CELL - this.track.y[i]);
                    if (q < d[y * this.gw + x]) d[y * this.gw + x] = q;
                }
            }
        }
        clearance(x, y) {
            const cx = Math.floor((x - this.gx) / this.cell), cy = Math.floor((y - this.gy) / this.cell);
            return cx < 0 || cy < 0 || cx >= this.gw || cy >= this.gh ? 1e9 : this.dist[cy * this.gw + cx];
        }

        /** Strip that follows the track. edge(i) returns [offsetA, heightA, offsetB, heightB] or null to leave a gap. */
        ribbon(edge, vScale, colorOf) {
            const t = this.track, n = t.n, pos = [], uv = [], col = [], idx = [];
            for (let k = 0; k <= n; k++) {
                const i = k % n, e = edge(i), q = e || [0, 0, 0, 0], v = (k === n ? t.length : t.s[i]) * vScale;
                for (const [o, h, u] of [[q[0], q[1], 0], [q[2], q[3], 1]]) { pos.push(t.x[i] - t.ty[i] * o, h, t.y[i] + t.tx[i] * o); uv.push(u, v); }
                if (colorOf) { const c = colorOf(i); col.push(...c, ...c); }
                if (k < n && e && edge((k + 1) % n)) { const a = k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
            }
            const g = new T.BufferGeometry();
            g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
            if (colorOf) g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
            g.setIndex(idx); g.computeVertexNormals();
            return g;
        }

        road() {
            const t = this.track, h = t.half, tex = this.own(canvasTex(1024, 1024, asphalt));
            this.roadMat = this.own(new T.MeshStandardMaterial({ map: tex, roughness: 0.82, metalness: 0.02, side: T.DoubleSide }));
            const road = new T.Mesh(this.ribbon(() => [-h, 0.02, h, 0.02], Math.round(t.length / 12) / t.length), this.roadMat);
            road.receiveShadow = true;
            this.add(road);
            if (t.kind === "highway") return;
            const curvy = new Uint8Array(t.n);
            for (let i = 0; i < t.n; i++) if (Math.abs(t.curv[i]) > 1 / 140) for (let k = -3; k <= 3; k++) curvy[(i + k + t.n) % t.n] = 1;
            const kerb = this.own(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: T.DoubleSide }));
            for (const s of [-1, 1]) {
                const g = this.ribbon(i => curvy[i] ? [s * (h - 0.85), 0.035, s * h, 0.07] : null, 1, i => i % 2 ? [0.62, 0.05, 0.03] : [0.75, 0.75, 0.72]).toNonIndexed();
                const c = g.attributes.color, p = g.attributes.position;
                for (let v = 0; v < p.count; v += 6) for (let k = 1; k < 6; k++) c.setXYZ(v + k, c.getX(v), c.getY(v), c.getZ(v));
                const m = new T.Mesh(g, kerb); m.receiveShadow = true;
                this.add(m);
            }
        }

        barriers() {
            const h = this.track.half + 0.12, hw = this.track.kind === "highway";
            const wall = this.own(new T.MeshStandardMaterial({ color: hw ? 0x6d7377 : 0x85898b, roughness: 0.8, side: T.DoubleSide }));
            this.stripMat = this.own(new T.MeshBasicMaterial({ side: T.DoubleSide }));
            for (const s of [-1, 1]) {
                const w = new T.Mesh(this.ribbon(() => [s * h, 0, s * (h + 0.1), 0.85], 1), wall), cap = new T.Mesh(this.ribbon(() => [s * (h + 0.1), 0.85, s * (h + 0.45), 0.85], 1), wall);
                w.receiveShadow = true;
                this.add(w, cap, new T.Mesh(this.ribbon(() => [s * (h + 0.03), 0.6, s * (h + 0.05), 0.7], 1), this.stripMat));
            }
        }

        gantry() {
            const t = this.track, p = t.at(0, 0), g = new T.Group(), h = t.half + 1;
            const steel = this.own(new T.MeshStandardMaterial({ color: 0x23282c, metalness: 0.6, roughness: 0.4 }));
            const add = (w, hh, d, x, y, z, m = steel) => { const b = new T.Mesh(new T.BoxGeometry(w, hh, d), m); b.position.set(x, y, z); b.castShadow = true; g.add(b); };
            add(0.5, 7.4, 0.5, 0, 3.7, h); add(0.5, 7.4, 0.5, 0, 3.7, -h); add(0.7, 1.7, h * 2 + 0.5, 0, 6.6, 0);
            const sign = this.own(canvasTex(1024, 96, (c, w, H) => {
                c.fillStyle = "#0d1216"; c.fillRect(0, 0, w, H);
                for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) { c.fillStyle = "#e9ece8"; c.fillRect(i * 24, j * 24, 24, 24); c.fillRect(w - 96 + i * 24, j * 24, 24, 24); }
                c.fillStyle = "#ff6a2b"; c.font = "700 60px Bahnschrift, 'DIN Alternate', 'Arial Narrow', sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
                c.fillText(t.name.toUpperCase(), w / 2, H / 2 + 4, w - 240);
            }));
            const face = new T.Mesh(new T.PlaneGeometry(h * 2, 1.35), this.own(new T.MeshBasicMaterial({ map: sign })));
            face.position.set(-0.37, 6.6, 0); face.rotation.y = -Math.PI / 2; g.add(face);
            const check = this.own(canvasTex(160, 32, (c) => { for (let i = 0; i < 20; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? "#e8e9e4" : "#15181a"; c.fillRect(i * 8, j * 8, 8, 8); } }));
            check.magFilter = T.NearestFilter;
            const line = new T.Mesh(new T.PlaneGeometry(t.half * 2, 2.6), this.own(new T.MeshStandardMaterial({ map: check, roughness: 0.8 })));
            line.rotation.set(-Math.PI / 2, 0, Math.PI / 2); line.position.y = 0.04; line.receiveShadow = true; g.add(line);
            g.position.set(p.x, 0, p.y); g.rotation.y = -p.a;
            this.add(g);
        }

        streetLamps() {
            const t = this.track, gap = t.kind === "highway" ? 44 : 52, spots = [];
            for (let i = 0; i < Math.floor(t.length / gap); i++) { const side = i % 2 ? 1 : -1, p = t.at((i + 0.5) * gap, side * (t.half + 1.1)); spots.push([p.x, p.y, side > 0 ? p.a : p.a + Math.PI]); }
            this.lampSet = lampMeshes(this, spots, m => this.own(m));
        }

        city() {
            const r = this.rand, hw = this.track.kind === "highway", STEP = 34, list = [];
            const x1 = this.gx + this.gw * this.cell, y1 = this.gy + this.gh * this.cell;
            for (let x = this.gx; x < x1; x += STEP) for (let y = this.gy; y < y1; y += STEP) {
                const c = this.clearance(x, y);
                if (c < 46 || c > 345 || r() < (hw ? 0.3 : 0.42)) continue;
                const core = 0.5 + 0.5 * Math.sin(x * 0.0042 + 1) * Math.cos(y * 0.0051);  // denser, taller districts
                const tall = 9 + (r() ** 2.4) * 95 * core + r() * 12;
                list.push([x + r.range(-6, 6), y + r.range(-6, 6), r.range(13, 25), Math.min(tall, c * 0.75), r.range(13, 25), r.int(4) * Math.PI / 2, r()]);
            }
            const n = Math.min(list.length, 5200), geo = new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), U = this.cityU = { lit: { value: 1 } };
            const mat = this.own(new T.MeshStandardMaterial({ roughness: 0.75, metalness: 0.1 }));
            mat.onBeforeCompile = s => {
                s.uniforms.lit = U.lit;
                s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nattribute float seed; varying vec3 vB; varying vec3 vS; varying vec3 vBN; varying float vSeed;`)
                    .replace("#include <begin_vertex>", `#include <begin_vertex>\nvS=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vB=position*vS; vBN=normal; vSeed=seed;`);
                s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nuniform float lit; varying vec3 vB; varying vec3 vS; varying vec3 vBN; varying float vSeed;
                        float hs(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }`)
                    .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
                        if(abs(vBN.y)<.5){ vec2 w=vec2(abs(vBN.x)>.5?vB.z+vS.z*.5:vB.x+vS.x*.5, vB.y)/vec2(2.6,3.3); vec2 f=fract(w); vec2 c=floor(w);
                        float on=step(.16,f.x)*step(f.x,.84)*step(.25,f.y)*step(f.y,.8)*step(.9,w.y); float k=hs(vec3(c,vSeed*91.+vBN.x*3.+vBN.z*7.));
                        float far=smoothstep(520.,160.,length(vViewPosition));
                        diffuseColor.rgb*=mix(1.,.45,on*far); float l=step(.66,k)*lit; vec3 tone=mix(vec3(1.,.62,.3),vec3(.72,.86,1.),step(.88,k));
                        totalEmissiveRadiance+=tone*l*mix(.10,on*(.35+.9*fract(k*17.)),far); }`);
            };
            const m = new T.InstancedMesh(geo, mat, n), q = new T.Object3D(), col = new T.Color(), seed = new Float32Array(n);
            for (let i = 0; i < n; i++) {
                const b = list[i];
                q.position.set(b[0], 0, b[1]); q.scale.set(b[2], b[3], b[4]); q.rotation.y = b[5]; q.updateMatrix(); m.setMatrixAt(i, q.matrix);
                const v = 0.13 + b[6] * 0.2; m.setColorAt(i, col.setRGB(v * 1.02, v, v * (0.92 + b[6] * 0.14))); seed[i] = b[6];
            }
            geo.setAttribute("seed", new T.InstancedBufferAttribute(seed, 1));
            m.frustumCulled = false;
            this.add(m);
        }

        trees() {
            const r = this.rand, t = this.track, spots = [];
            const N = t.kind === "highway" ? 2200 : 1100;
            for (let i = 0; i < N * 2 && spots.length < N; i++) {
                const side = r() < 0.5 ? -1 : 1, p = t.at(r() * t.length, side * (t.half + 5 + r() ** 1.6 * 34)), c = this.clearance(p.x, p.y);
                if (c > 13 && c < 40) spots.push([p.x, p.y, r.range(0.7, 1.5), r() * 6.28]);
            }
            treeMeshes(this, spots, r, m => this.own(m));
        }

        ground() {
            const b = this.track.bounds, tex = this.own(canvasTex(256, 256, (g, w, h) => {
                const r = NR.rng(9); g.fillStyle = "#39422f"; g.fillRect(0, 0, w, h);
                for (let i = 0; i < 9000; i++) { const v = r(); g.fillStyle = `rgba(${38 + v * 44},${46 + v * 44},${32 + v * 28},.45)`; g.fillRect(r() * w, r() * h, 2, 2); }
            }));
            tex.repeat.set(500, 500);
            const g = new T.Mesh(new T.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), this.own(new T.MeshStandardMaterial({ map: tex, roughness: 1 })));
            g.position.set(b.cx, -0.06, b.cy); g.receiveShadow = true;
            this.add(g);
        }

        /** lamps: 0 in daylight, 1 at night. wet: rain on the road. */
        light(lamps, wet) {
            this.lampSet(lamps, wet);
            const hw = this.track.kind === "highway", k = 0.35 + lamps * 0.85;
            this.stripMat.color.setRGB((hw ? 1 : 0.95) * k, (hw ? 0.5 : 0.28) * k, (hw ? 0.12 : 0.1) * k);
            this.cityU.lit.value = Math.max(0, lamps - 0.05);
            this.roadMat.roughness = wet ? 0.36 : 0.82; this.roadMat.metalness = wet ? 0.12 : 0.02;
            this.roadMat.color.setScalar(wet ? 0.6 : 1);
        }
    }
    NR.lazy = f => { let v; return () => v || (v = f()); };
    NR.Landscape = Landscape; NR.canvasTex = canvasTex; NR.glowTex = glowTex; NR.lampMeshes = lampMeshes; NR.treeMeshes = treeMeshes;
})();

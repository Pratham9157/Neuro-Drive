/**
 * The city's scenery: streets, buildings, signals, park, plaza and seafront,
 * generated from NR.City. Built once and kept, since the map never changes.
 * Like Landscape, it answers to light(lamps, wet).
 */
(function () {
    const T = THREE, G = NR.CITY;
    const flat = (w, d) => new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
    const speckle = (base, lo, hi, joints) => NR.canvasTex(256, 256, (g, w, h) => {
        const r = NR.rng(12); g.fillStyle = base; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 7000; i++) { const v = lo + r() * (hi - lo); g.fillStyle = `rgba(${v},${v + 1},${v + 3},.45)`; g.fillRect(r() * w, r() * h, 1.8, 1.8); }
        if (joints) { g.strokeStyle = "rgba(20,22,24,.45)"; g.lineWidth = 2; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); } }
    });

    /** One material for every building. Windows line up with each wall, reflect the sky by day and light up at night. */
    function facade(lit) {
        const mat = new T.MeshStandardMaterial({ roughness: 0.82, metalness: 0.05 });
        mat.onBeforeCompile = s => {
            s.uniforms.lit = lit;
            s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>
                attribute vec2 kind; varying vec3 vB,vS,vBN; varying vec2 vK;`)
                .replace("#include <begin_vertex>", `#include <begin_vertex>
                vS=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vB=position*vS; vBN=normal; vK=kind;`);
            s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
                uniform float lit; varying vec3 vB,vS,vBN; varying vec2 vK;
                float hs(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }`)
                .replace("#include <color_fragment>", `#include <color_fragment>
                float pane=0., mirror=0.; vec3 glow=vec3(0.);
                if(abs(vBN.y)<.5){
                  bool side=abs(vBN.x)>.5; float W=side?vS.z:vS.x, x=(side?vB.z:vB.x)+W*.5, off=length(vViewPosition), far=smoothstep(1500.,700.,off), reach=1.+2.1*smoothstep(50.,420.,off);   // from far away a lit window has to shine to be seen at all
                  float st=floor(vK.x*4.), y=vB.y-4.6*vK.y; vec3 id=vec3(0.,0.,vK.x*191.+vBN.x*3.+vBN.z*7.);
                  if(y<0.){                                        // shop fronts along the pavement
                    float n=max(1.,floor(W/4.6+.5)), u=x/W*n; vec2 f=vec2(fract(u),vB.y/4.6); id.xy=vec2(floor(u),77.);
                    pane=step(.05,f.x)*step(f.x,.95)*step(.1,f.y)*step(f.y,.72); float k=hs(id);
                    vec3 tone=k>.8?vec3(.55,.8,1.):k>.6?vec3(1.,.55,.65):k>.5?vec3(.6,1.,.75):vec3(1.,.72,.42);
                    float stock=step(.12,f.y)*step(f.y,.2+.2*hs(vec3(floor(u*9.),id.z,3.)));   // things on display
                    float shelf=(.35+.9*smoothstep(.1,.72,f.y))*(1.-.75*stock)*(.8+.2*step(.04,abs(f.x-.5)));
                    glow=tone*pane*step(.12,fract(k*31.))*shelf*(.05+lit*.48); mirror=.5;
                    diffuseColor.rgb*=mix(.55,.3,pane);
                  } else {
                    vec2 cell=st<1.?vec2(2.7,3.4):st<2.?vec2(1.9,3.5):st<3.?vec2(4.4,3.7):vec2(1.55,3.3);
                    vec2 m=st<1.?vec2(.2,.24):st<2.?vec2(.24,.2):st<3.?vec2(.07,.3):vec2(.05,.07);
                    float n=max(1.,floor(W/cell.x+.5)); vec2 q=vec2(x/W*n,y/cell.y), f=fract(q); id.xy=floor(q);
                    float on=step(m.x,f.x)*step(f.x,1.-m.x)*step(m.y,f.y)*step(f.y,1.-m.y)*step(vB.y,vS.y-1.);
                    float k=hs(id), l=step(st>2.5?.74:.6,k); float hue=fract(k*61.); vec3 tone=hue<.62?vec3(1.,.56,.2):hue<.84?vec3(1.,.76,.44):vec3(.6,.82,1.); tone=mix(tone,tone*tone,smoothstep(100.,500.,off)*.75);
                    pane=mix(.45,on,far); mirror=st>2.5?1.:.75;
                    glow=tone*l*lit*reach*mix(.1,on*(.16+.56*fract(k*17.)),far);
                    diffuseColor.rgb*=mix(1.,st>2.5?.25:.35,pane); diffuseColor.rgb*=.93+.07*step(.06,f.y);
                    // A line of light along the top of some buildings, in their own colour.
                    float own=hs(vec3(vK.x*57.,3.,1.)); if(own>.52) glow+=(own>.88?vec3(.35,.7,1.):own>.8?vec3(1.,.35,.5):own>.72?vec3(.4,1.,.8):vec3(1.,.66,.3))*smoothstep(vS.y-.75,vS.y-.55,vB.y)*lit*.75*min(reach,2.);
                  }
                  glow+=diffuseColor.rgb*vec3(1.,.62,.32)*lit*.34*exp(-vB.y*.13);   // what the street lamps throw up the wall
                }`)
                .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.12,pane*mirror);`)
                .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,.85,pane*mirror); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.5,.56),pane*mirror*.8);`)
                .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\ntotalEmissiveRadiance+=glow;`);
        };
        return mat;
    }

    class Cityscape extends T.Group {
        /** Lamp number i, counting the town's first and then the mountain's: [set, index in it]. */
        lampAt(i) { const n = this.lampSet.spots.length; return i < n ? [this.lampSet, i] : [this.hill.lampSet, i - n]; }
        /** What a car can run into: [trees, lamps, sign posts] for CitySim.setPosts(). */
        posts() { return [this.treeSpots.concat(this.hill.pines.map(p => [p[0], p[2], p[3] * 1.3])), this.lampSet.spots.concat(this.hill.lampSet.spots), this.signposts.posts]; }
        /** How much of the way from a to b (scene points) is free of buildings, 0 to 1. One that a is inside does not count. */
        sees(a, b, gap = 0.7, boxes = this.boxes) {
            let free = 1;
            for (const q of boxes) {
                const lo = [q.x - q.w / 2 - gap, q.at - gap, q.y - q.d / 2 - gap], hi = [q.x + q.w / 2 + gap, q.at + q.h + gap, q.y + q.d / 2 + gap], from = [a.x, a.y, a.z], to = [b.x, b.y, b.z];
                let t0 = 0, t1 = 1;
                for (let i = 0; i < 3 && t0 <= t1; i++) {
                    const v = to[i] - from[i];
                    if (Math.abs(v) < 1e-6) { if (from[i] < lo[i] || from[i] > hi[i]) t0 = 2; continue; }
                    const p = (lo[i] - from[i]) / v, r = (hi[i] - from[i]) / v; t0 = Math.max(t0, Math.min(p, r)); t1 = Math.min(t1, Math.max(p, r));
                }
                if (t0 <= t1 && t0 > 0) free = Math.min(free, t0);
            }
            return free;
        }
        constructor(city) {
            super();
            this.city = city; this.rand = NR.rng(41); this.lit = { value: 1 }; this.boxes = []; this.roofs = []; this.signs = []; this.treeSpots = []; this.shown = new Uint8Array(2048).fill(9);
            this.streets(); this.lines(); this.add(this.junctions = new T.Group()); this.blocks(); this.horizon(); this.park(); this.plaza(); this.seafront();
            this.add(this.sights = new NR.Landmarks(city, this.treeSpots)); this.add(this.river = new NR.River(city, this), this.hill = new NR.Mountain(city, this)); this.add(new NR.Barriers(city, this.hill.posts)); if (city.depot) this.add(this.depot = new NR.Depot(city, this));
            this.build(); this.neon(); this.setLights(); this.lamps();
            this.treeSpots = this.treeSpots.filter(([x, y]) => !this.inView(x, y));
            NR.treeMeshes(this, this.treeSpots, this.rand);
            this.add(this.signposts = new NR.Signposts(city, this), this.farLights = new NR.FarLights(city, this));
        }

        streets() {
            const B = this.city.bounds, w = B.x1 - B.x0, d = B.y1 - B.y0, tex = speckle("#34373a", 34, 78), pave = this.paveTex = speckle("#84888a", 100, 160, true);
            tex.repeat.set(w / 7, d / 7);
            this.roadMat = new T.MeshStandardMaterial({ map: tex, roughness: 0.82, metalness: 0.02 });
            // The same asphalt for roads that are not part of the big sheet: bridges, the far bank and the mountain. Their own points say how it repeats.
            const same = tex.clone(); same.repeat.set(1, 1); same.needsUpdate = true; this.sweepMat = this.roadMat.clone(); this.sweepMat.map = same;
            const K = this.city.kerb, far = new T.Mesh(flat(K.x1 - K.x0 + 4, K.y1 - K.y0).translate((K.x0 + K.x1) / 2 + 2, 0, (K.y0 + K.y1) / 2), this.sweepMat); far.geometry.attributes.uv.array.forEach((v, i, a) => { a[i] = v * (i % 2 ? (K.y1 - K.y0) / 7 : 4); }); far.receiveShadow = true; this.add(far);
            const road = new T.Mesh(flat(w, d).translate((B.x0 + B.x1) / 2, 0, (B.y0 + B.y1) / 2), this.roadMat);
            road.receiveShadow = true; this.add(road);
            this.paveMat = new T.MeshStandardMaterial({ map: pave, roughness: 0.85 });
            const W = G.walk, H = G.half, R = this.city.river, ys = this.city.bridges.map(b => b.y), y3 = ys[ys.length - 1], list = this.city.blocks.map(b => [b.x0, b.y0, b.x1, b.y1, 3.2]).concat([
                [B.x0 - 14, B.y0 - 14, R.x0, B.y0 + W, 0.1], [B.x0 - 14, B.y1 - W, R.x0, B.y1 + 14, 0.1], [B.x0 - 14, B.y0 + W, B.x0 + W, B.y1 - W, 0.1],
                // Both banks of the river, with a gap where each bridge lands.
                ...ys.map((y, i) => [B.x1 - W, i ? ys[i - 1] + H : B.y0 + W, R.x0, y - H, 0.1]), ...ys.slice(1).map((y, i) => [R.x1, ys[i] + H, K.x0 + W, y - H, 0.1]),
                [R.x1, K.y0, K.x1 + 22, K.y0 + W, 0.1], [K.x1 - W, K.y0 + W, K.x1 + 22, y3 - H, 0.1], [R.x1, y3 + H, K.x1 + 70, B.y1 + 14, 0.1]]);
            const geos = list.map(([x0, y0, x1, y1, r]) => {
                const s = new T.Shape();
                s.moveTo(x0 + r, y0); s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r); s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1);
                s.lineTo(x0 + r, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r); s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
                const g = new T.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: false, curveSegments: 5 }).rotateX(Math.PI / 2).translate(0, 0.14, 0), uv = g.attributes.uv;
                for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 6, uv.getY(i) / 6);
                return g;
            });
            const m = new T.Mesh(T.mergeGeometries(geos), this.paveMat); m.receiveShadow = true; this.add(m);
        }

        lines() {
            const white = [], yellow = [], quad = (list, x, y, w, d) => list.push(flat(w, d).translate(x, 0.03, y));
            const bar = (list, x, y, k, along, across) => quad(list, x, y, k % 2 ? across : along, k % 2 ? along : across);
            for (const l of this.city.lanes) {
                if (l.bridge || l.hill) continue;                  // river.js and mountain.js paint their own
                const rx = -l.uy, ry = l.ux, trim = G.stop - G.box;
                if (l.k < 2) for (const o of [-0.14, 0.14]) { const p = l.at(l.len / 2); bar(yellow, p.x + rx * (o - G.lane), p.y + ry * (o - G.lane), l.k, l.len - trim * 2, 0.11); }
                for (let s = 8; s < l.len - 8; s += 6.6) { const p = l.at(s + 2.6); bar(white, p.x + rx * 2.35, p.y + ry * 2.35, l.k, 3.2, 0.1); }
            }
            const mat = c => new T.MeshStandardMaterial({ color: c, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
            this.lineMat = mat(0xcfd1cb); this.yellowMat = mat(0xd79a2b);
            for (const [list, m] of [[white, this.lineMat], [yellow, this.yellowMat]]) { const q = new T.Mesh(T.mergeGeometries(list), m); q.receiveShadow = true; this.add(q); }
        }

        /** What stands and is painted at junctions: lights with zebra crossings, or a broken give-way line. Call again after city.setLights(). */
        setLights() {
            for (const o of this.junctions.children) { if (o.sieve) NR.unsift(o); o.geometry.dispose(); if (o.dispose) o.dispose(); }
            this.junctions.clear();
            const white = [], bar = (x, y, k, along, across) => white.push(flat(k % 2 ? across : along, k % 2 ? along : across).translate(x, this.city.ground(x, y) + 0.035, y));
            for (const l of this.city.lanes) {
                const { ux, uy } = l.end, rx = -uy, ry = ux, p = l.at(l.stopS);
                if (l.to.signal) {
                    bar(p.x + ux * 0.25, p.y + uy * 0.25, l.k2, 0.45, 4.2);
                    for (let o = -6.3; o <= 6.4; o += 1.05) { const q = l.at(l.len - 0.5); bar(q.x + rx * (o - G.lane), q.y + ry * (o - G.lane), l.k2, 2.7, 0.52); }
                } else if (l.to.ways > 2) for (let o = -1.8; o <= 1.9; o += 0.9) bar(p.x + ux * 1.2 + rx * o, p.y + uy * 1.2 + ry * o, l.k2, 0.4, 0.5);
            }
            if (white.length) { const m = new T.Mesh(T.mergeGeometries(white), this.lineMat); m.receiveShadow = m.userData.moves = true; this.junctions.add(m); }
            this.signals();
        }

        /** Buildings shoulder to shoulder around every block, tallest near the plaza. */
        blocks() {
            const r = this.rand, W = G.walk;
            for (const b of this.city.blocks) {
                if (b.kind !== "block") continue;
                const x0 = b.x0 + W, y0 = b.y0 + W, x1 = b.x1 - W, y1 = b.y1 - W, depth = Math.min(20, (y1 - y0) / 2 - 1, (x1 - x0) / 2 - 1);
                const row = (from, to, put) => { let a = from; while (a < to - 0.5) { let w = r.range(13, 25); if (to - a - w < 11) w = to - a; put(a + w / 2, w); a += w; } };
                const add = (x, y, w, d, fx, fy) => this.tower(x, y, w, d, fx, fy);
                row(x0, x1, (c, w) => add(c, y0 + depth / 2, w, depth, 0, -1)); row(x0, x1, (c, w) => add(c, y1 - depth / 2, w, depth, 0, 1));
                row(y0 + depth, y1 - depth, (c, w) => add(x0 + depth / 2, c, depth, w, -1, 0)); row(y0 + depth, y1 - depth, (c, w) => add(x1 - depth / 2, c, depth, w, 1, 0));
            }
            // One row of houses along the far bank, between the street and the mountain.
            const K = this.city.kerb; let a = K.y0;
            while (a < K.y1 - 24) { const w = Math.min(r.range(13, 22), K.y1 - 24 - a); if (w > 7) this.tower(K.x1 + 9, a + w / 2, 18, w, -1, 0); a += w; }
        }
        tower(x, y, w, d, fx, fy) {
            const r = this.rand, core = Math.exp(-((x + 70) ** 2 + (y + 60) ** 2) / 34000), h = 11 + r() * 13 + (r() ** 1.7) * 78 * core, seed = r(), v = 0.2 + r() * 0.32, warm = r();
            const tint = warm < 0.4 ? [v * 1.25, v * 0.86, v * 0.7] : warm < 0.7 ? [v * 1.12, v * 1.08, v] : [v * 0.82, v * 0.92, v];
            this.boxes.push({ x, y, w, d, h: h > 45 ? h * 0.62 : h, at: 0, seed, shop: 1, tint });
            let top = h, tw = w, td = d;
            if (h > 45) { tw = w * 0.74; td = d * 0.74; this.boxes.push({ x, y, w: tw, d: td, h: h * 0.38, at: h * 0.62, seed, shop: 0, tint }); this.roofs.push([x, y, 0.5, top + 7, 14, 0.5, 1]); }
            this.roofs.push([x, y, tw + 0.5, (h > 45 ? top : h), 0.7, td + 0.5, 0]);
            for (let i = 0; i < 2; i++) this.roofs.push([x + r.range(-0.3, 0.3) * tw, y + r.range(-0.3, 0.3) * td, r.range(1.6, 4), top, r.range(1.2, 2.8), r.range(1.6, 4), 0]);
            if (r() < 0.62) this.signs.push({ x: x + fx * (w / 2 + 0.12) + (fx ? 0 : r.range(-0.2, 0.2) * w), y: y + fy * (d / 2 + 0.12) + (fy ? 0 : r.range(-0.2, 0.2) * d), a: Math.atan2(fx, fy), n: r.int(24), tall: r() < 0.3, fx, fy });
        }

        /** Far-off skyline on three sides, sea on the fourth. */
        horizon() {
            const r = this.rand, B = this.city.bounds, M = this.city.hillBox, V = this.city.river;
            for (let i = 0; i < 520; i++) {
                const x = r.range(B.x0 - 520, B.x1 + 520), y = r.range(B.y0 - 560, B.y1);
                const out = Math.max(B.x0 - x, x - B.x1, B.y0 - y);
                if (out < 34 || x > V.x0 - 20 && x < V.x1 + 70 && y > B.y0 - 140 || y < B.y0 - 100 && Math.abs(x - V.mid + 75) < 170 || x > M.x0 - 30 && y > M.y0 - 20) continue;
                const v = r.range(0.16, 0.34);
                this.boxes.push({ x, y, w: r.range(15, 30), d: r.range(15, 30), h: r.range(9, 20) + r() ** 3 * 75, at: 0, seed: r(), shop: 0, tint: [v, v, v * 1.02] });
            }
            for (let i = 0; i < 260; i++) { const s = r.int(3), o = r.range(16, 30); this.treeSpots.push(s === 0 ? [B.x0 - o, r.range(B.y0, B.y1), r.range(0.8, 1.4), r() * 6] : s === 1 ? [V.x1 + 6 + o, r.range(B.y0 - 130, B.y0 + 60), r.range(0.8, 1.4), r() * 6] : [r.range(B.x0, B.x1), B.y0 - o, r.range(0.8, 1.4), r() * 6]); }
            const Y = this.city.depot && this.city.depot.yard;     // the emergency services stand here
            if (Y) { this.boxes = this.boxes.filter(b => b.x + b.w / 2 < Y.x0 - 2 || b.x - b.w / 2 > Y.x1 || b.y + b.d / 2 < Y.y0 - 4 || b.y - b.d / 2 > Y.y1 + 4); this.treeSpots = this.treeSpots.filter(([x, y]) => x < Y.x0 - 2 || x > Y.x1 || y < Y.y0 - 3 || y > Y.y1 + 3); }
            const grass = speckle("#39422f", 34, 70); this.landMat = new T.MeshStandardMaterial({ map: grass, roughness: 1 });   // river.js lays the land, since the river cuts it in two
        }

        build() {
            const list = this.boxes, n = list.length, geo = new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), kind = new Float32Array(n * 2), c = new T.Color(), M = new T.Matrix4();
            const m = new T.InstancedMesh(geo, facade(this.lit), n);
            list.forEach((b, i) => { m.setMatrixAt(i, M.makeScale(b.w, b.h, b.d).setPosition(b.x, b.at, b.y)); m.setColorAt(i, c.setRGB(...b.tint)); kind[i * 2] = b.seed; kind[i * 2 + 1] = b.shop; });
            geo.setAttribute("kind", new T.InstancedBufferAttribute(kind, 2));
            m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.add(m);
            const roof = new T.InstancedMesh(geo.clone().deleteAttribute("kind"), new T.MeshStandardMaterial({ color: 0x2b3033, roughness: 0.9 }), this.roofs.length);
            this.roofs.forEach((b, i) => roof.setMatrixAt(i, M.makeScale(b[2], b[4], b[5]).setPosition(b[0], b[3], b[1])));
            roof.frustumCulled = false; this.add(roof);
            const masts = this.roofs.filter(b => b[6]);             // aircraft warning lights
            this.beaconMat = new T.MeshBasicMaterial();
            const red = new T.InstancedMesh(new T.SphereGeometry(0.45, 8, 6), this.beaconMat, masts.length);
            masts.forEach((b, i) => red.setMatrixAt(i, M.makeTranslation(b[0], b[3] + b[4], b[1]))); red.frustumCulled = false; this.add(red);
        }

        neon() {
            const WORDS = ["NOODLES", "HOTEL ADA", "CINEMA", "BOOKS", "PHARMACY", "JAZZ CLUB", "ARCADE", "BAKERY", "RECORDS", "ESPRESSO", "SUSHI", "FLOWERS", "CURRY HOUSE", "BARBER", "GALLERY", "DUMPLINGS", "TOY SHOP", "PIZZERIA", "TAILOR", "TEA ROOM", "CAMERAS", "24 HOURS", "GROCERY", "BIKES"];
            const HUES = ["#ff6a5c", "#ffd27a", "#7fe3ff", "#ff8ad0", "#8dffb0", "#ffffff", "#ffa14a", "#b9a4ff"];
            const tex = NR.canvasTex(1024, 1024, g => WORDS.forEach((w, i) => {
                const x = (i % 2) * 512, y = (i >> 1) * 85;
                g.fillStyle = i % 3 ? "#101418" : "#1b1214"; g.fillRect(x, y, 512, 85); g.strokeStyle = g.fillStyle = HUES[i % 8]; g.lineWidth = 4; g.strokeRect(x + 8, y + 8, 496, 69);
                g.font = "700 54px Bahnschrift, 'DIN Alternate', 'Arial Narrow', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(w, x + 256, y + 46, 460);
            }));
            const geos = this.signs.flatMap(s => {
                const g = new T.PlaneGeometry(6.4, 1.06), uv = g.attributes.uv, x = (s.n % 2) * 0.5, y = 1 - ((s.n >> 1) + 1) * 85 / 1024;
                for (let i = 0; i < uv.count; i++) uv.setXY(i, x + uv.getX(i) * 0.5, y + uv.getY(i) * 85 / 1024);
                // Blade signs hang out over the pavement; the rest sit flat above the shop.
                if (!s.tall) return [g.rotateY(s.a).translate(s.x, 4.05, s.y)];
                g.rotateZ(Math.PI / 2).translate(0, 0, 0.06);
                return [g.clone().rotateY(s.a + Math.PI / 2), g.rotateY(s.a - Math.PI / 2)].map(q => q.translate(s.x + s.fx * 0.75, 9, s.y + s.fy * 0.75));
            });
            this.signMat = new T.MeshBasicMaterial({ map: tex });
            this.add(new T.Mesh(T.mergeGeometries(geos), this.signMat));
        }

        signals() {
            const list = this.sig = this.city.lanes.filter(l => l.to.signal), n = list.length; this.shown.fill(9); if (!n) return;
            const { instanced, setInstance } = NR.Models;
            const pole = T.mergeGeometries([new T.CylinderGeometry(0.09, 0.13, 6.2, 8).translate(0, 3.1, 0), new T.BoxGeometry(0.1, 0.1, 6.2).translate(0, 5.95, -3.1), new T.BoxGeometry(0.24, 1.2, 0.46).translate(0, 5.5, -5.9), new T.BoxGeometry(0.24, 1.2, 0.46).translate(0, 3, -0.3)]);
            const poles = instanced(pole, new T.MeshStandardMaterial({ color: 0x1c2124, roughness: 0.6, metalness: 0.3 }), n);
            this.bulbs = instanced(new T.SphereGeometry(0.16, 10, 8), new T.MeshBasicMaterial(), n * 6);
            list.forEach((l, i) => {
                const { ux, uy } = l.end, x = l.to.x + ux * 8.3 - uy * 8.2, y = l.to.y + uy * 8.3 + ux * 8.2;
                setInstance(poles, i, x, y, l.k2 * Math.PI / 2);
                for (let b = 0; b < 6; b++) { const o = b < 3 ? 5.9 : 0.3, h = (b < 3 ? 5.5 : 3) + 0.37 - (b % 3) * 0.37; setInstance(this.bulbs, i * 6 + b, x - ux * 0.13 + uy * o, y - uy * 0.13 - ux * o, 0, 1, h); this.bulbs.setColorAt(i * 6 + b, new T.Color(0, 0, 0)); }
            });
            poles.count = n; this.bulbs.count = n * 6; poles.castShadow = true; NR.sift(poles, 420); NR.sift(this.bulbs, 420);
            this.junctions.add(poles, this.bulbs);
        }
        updateSignals(time) {
            const ON = [[0.2, 4.2, 1.2], [5, 2.4, 0.1], [5.5, 0.22, 0.12]], OFF = [[0.02, 0.09, 0.05], [0.1, 0.07, 0.02], [0.11, 0.025, 0.02]], c = new T.Color();
            let changed = false;
            this.sig.forEach((l, i) => {
                const v = this.city.light(l.to, l.axis, time);
                if (this.shown[i] === v) return;
                this.shown[i] = v; changed = true;
                for (let b = 0; b < 6; b++) { const k = 2 - b % 3; this.bulbs.setColorAt(i * 6 + b, c.setRGB(...(k === v ? ON : OFF)[k])); }   // red on top
            });
            if (changed) this.bulbs.instanceColor.needsUpdate = true;
        }

        /** Is this spot right in front of someone looking at a sight from its taxi stop? */
        inView(x, y) {
            return this.city.sights.some(q => { const d = Math.hypot(q.x - q.at.px, q.y - q.at.py), ux = (q.x - q.at.px) / d, uy = (q.y - q.at.py) / d, f = (x - q.at.px) * ux + (y - q.at.py) * uy, s = Math.abs((y - q.at.py) * ux - (x - q.at.px) * uy); return f > -16 && f < d * 0.7 && s < 9 + Math.max(0, f) * 0.2; });
        }
        lamps() {
            const spots = [];
            for (const l of this.city.lanes) if (!l.hill) for (let s = l.k < 2 ? 12 : 27, i = 0; s < l.len - 6; s += 30, i++) {
                const at = o => { const p = l.at(s + o), d = G.half - G.lane + 0.8; return [p.x - l.uy * d, p.y + l.ux * d]; };
                if (l.gate && Math.abs(at(0)[0] - this.city.draw.mid) < this.city.draw.hinge + 5) continue;   // that part of the road lifts
                const free = o => !(this.city.depot && this.city.depot.clear(...at(o)));
                if (free(0) && !this.inView(...at(0))) { const p = at(0), G = this.city.ground, u = Math.cos(l.a) * 2; spots.push([...p, l.a, G(...p), l.bridge ? Math.atan2(G(p[0] + u, p[1]) - G(p[0] - u, p[1]), 4) : 0]); }
                if (!l.bridge && s + 15 < l.len - 12 && free(15)) this.treeSpots.push([...at(15), this.rand.range(0.6, 0.85), this.rand() * 6]);
            }
            this.lampSet = NR.lampMeshes(this, spots);
            this.shimmer(spots);
        }

        /** Which lights show on the water: lamps near the shore, windows facing it, and the big wheel. */
        shimmer(spots) {
            const V = this.city.river, B = this.city.bounds, G = this.river.glints, c = new T.Color(), sea = B.y1 + 14, r = NR.rng(3), by = (x, y, far) => y > sea - far || x > V.x0 - far && x < V.x1 + far && y > B.y0 - 200;
            for (const [x, y, , h] of spots) if (by(x, y, 34)) G.add(x, 8.3 + h, y, c.setRGB(1.5, 0.95, 0.5), 1.2);
            for (const b of this.boxes) if (b.h > 9 && by(b.x, b.y, 62)) for (let i = 0; i < 1 + b.h / 16; i++) { const t = r(); if (r() < 0.75) G.add(b.x + r.range(-0.4, 0.4) * b.w, b.at + r.range(0.15, 0.95) * b.h, b.y + r.range(-0.4, 0.4) * b.d, t < 0.7 ? c.setRGB(0.75, 0.46, 0.2) : t < 0.88 ? c.setRGB(0.4, 0.55, 0.75) : c.setHSL(r(), 0.8, 0.45), 0.8); }
            const [x, y, R] = this.wheelAt; this.wheelGlint = [];
            for (let i = 0; i < 24; i++) { const t = i / 24 * 6.2832; this.wheelGlint.push([t, G.add(x + Math.cos(t) * R, R + 5 + Math.sin(t) * R, y, c.setHSL(i / 24, 0.85, 0.5), 1.4)]); }
        }

        park() {
            const b = this.city.blocks.find(q => q.kind === "park"), W = G.walk, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, w = b.x1 - b.x0 - W * 2, d = b.y1 - b.y0 - W * 2, r = this.rand;
            const tex = speckle("#42562f", 40, 90); tex.repeat.set(w / 8, d / 8);
            const lawn = new T.Mesh(flat(w, d).translate(cx, 0.17, cy), new T.MeshStandardMaterial({ map: tex, color: 0xa9c98a, roughness: 1 })); lawn.receiveShadow = true;
            const hedge = new T.MeshStandardMaterial({ color: 0x24381d, roughness: 1 }), path = [flat(w, 4).translate(cx, 0.2, cy), flat(4, d).translate(cx, 0.2, cy), new T.RingGeometry(24, 28, 48).rotateX(-Math.PI / 2).translate(cx, 0.21, cy)];
            const walk = new T.Mesh(T.mergeGeometries(path), new T.MeshStandardMaterial({ color: 0xa8977c, roughness: 0.95 })); walk.receiveShadow = true;
            const fence = T.mergeGeometries([[w / 2 - 4, -1], [w / 2 - 4, 1]].flatMap(([L, s]) => [new T.BoxGeometry(L, 0.9, 1).translate(cx - L / 2 - 4, 0.6, cy + s * (d / 2 - 0.5)), new T.BoxGeometry(L, 0.9, 1).translate(cx + L / 2 + 4, 0.6, cy + s * (d / 2 - 0.5))])
                .concat([-1, 1].flatMap(s => { const L = d / 2 - 4; return [new T.BoxGeometry(1, 0.9, L).translate(cx + s * (w / 2 - 0.5), 0.6, cy - L / 2 - 4), new T.BoxGeometry(1, 0.9, L).translate(cx + s * (w / 2 - 0.5), 0.6, cy + L / 2 + 4)]; })));
            const h = new T.Mesh(fence, hedge); h.castShadow = true;
            this.waterMat = new T.MeshStandardMaterial({ color: 0x1a3440, roughness: 0.06, metalness: 0.75 });
            const pond = new T.Mesh(new T.CircleGeometry(20, 48).rotateX(-Math.PI / 2).translate(cx, 0.22, cy), this.waterMat);
            this.add(lawn, walk, h, pond);
            for (let i = 0; i < 260; i++) { const x = cx + r.range(-0.47, 0.47) * w, y = cy + r.range(-0.46, 0.46) * d, q = Math.hypot(x - cx, y - cy); if (Math.abs(x - cx) > 5 && Math.abs(y - cy) > 5 && q > 31 && Math.hypot(x - cx + 58, y - cy + 66) > 29) this.treeSpots.push([x, y, r.range(0.8, 1.6), r() * 6]); }
        }

        /** A glowing neural network turns over the fountain in the plaza. */
        plaza() {
            const b = this.city.blocks.find(q => q.kind === "plaza"), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, r = NR.rng(5), stone = new T.MeshStandardMaterial({ color: 0x9a9d9c, roughness: 0.7 });
            const basin = new T.Mesh(T.mergeGeometries([new T.CylinderGeometry(15, 15.6, 0.9, 48, 1, true), new T.RingGeometry(13.6, 15, 48).rotateX(-Math.PI / 2).translate(0, 0.45, 0), new T.CylinderGeometry(1.2, 2.2, 6, 12).translate(0, 2.5, 0)].map(g => g.toNonIndexed())), stone);
            stone.side = T.DoubleSide; basin.position.set(cx, 0.5, cy); basin.castShadow = true;
            const pool = new T.Mesh(new T.CircleGeometry(14, 48).rotateX(-Math.PI / 2).translate(cx, 0.6, cy), this.waterMat);
            const layers = [5, 7, 7, 4], pts = [], links = [], net = this.net = new T.Group();
            layers.forEach((n, L) => { for (let i = 0; i < n; i++) { const t = i / n * Math.PI * 2 + L, q = L === 0 || L === 3 ? 3.2 : 6.4; pts.push([Math.cos(t) * q, (L - 1.5) * 4.4, Math.sin(t) * q, L]); } });
            for (const a of pts) for (const c of pts) if (c[3] === a[3] + 1 && r() < 0.6) links.push(a[0], a[1], a[2], c[0], c[1], c[2]);
            const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(links, 3));
            this.netLine = new T.LineBasicMaterial({ color: 0x6ad0ff }); this.netDot = new T.MeshBasicMaterial();
            const dots = new T.InstancedMesh(new T.SphereGeometry(0.55, 14, 10), this.netDot, pts.length); pts.forEach((p, i) => dots.setMatrixAt(i, new T.Matrix4().makeTranslation(p[0], p[1], p[2])));
            net.add(new T.LineSegments(g, this.netLine), dots); net.position.set(cx, 15.5, cy);
            this.add(basin, pool, net);
            for (let i = 0; i < 22; i++) { const t = i / 22 * 6.283, q = 24 + (i % 2) * 5; this.treeSpots.push([cx + Math.cos(t) * q, cy + Math.sin(t) * q * 0.9, 0.75, t]); }
        }

        seafront() {
            const B = this.city.bounds, y = B.y1 + 14, { instanced, setInstance } = NR.Models;
            this.waveT = { value: 0 }; this.seaMat = NR.wavy(new T.MeshStandardMaterial({ color: 0x12303c, roughness: 0.12, metalness: 0.7 }), this.waveT);
            this.add(new T.Mesh(flat(5200, 2400).translate(0, -0.6, y + 1200), this.seaMat));
            const x1 = this.city.river.x0, rail = [new T.BoxGeometry(x1 - B.x0 + 14, 0.08, 0.08).translate((x1 + B.x0 - 14) / 2, 1.15, y - 0.5)];
            for (let x = B.x0 - 12; x < x1; x += 4) rail.push(new T.BoxGeometry(0.08, 1.05, 0.08).translate(x, 0.6, y - 0.5));
            this.add(new T.Mesh(T.mergeGeometries(rail), new T.MeshStandardMaterial({ color: 0x30383c, metalness: 0.6, roughness: 0.4 })));
            // The big wheel stands on a pier at the end of the promenade.
            const R = 27, wheel = this.wheel = new T.Group(), steel = new T.MeshStandardMaterial({ color: 0xb9c0c4, metalness: 0.5, roughness: 0.4 });
            const spokes = []; for (let i = 0; i < 16; i++) spokes.push(new T.BoxGeometry(0.14, R * 2, 0.14).rotateZ(i / 16 * Math.PI));
            wheel.add(new T.Mesh(T.mergeGeometries([new T.TorusGeometry(R, 0.28, 6, 72).translate(0, 0, 1.4), new T.TorusGeometry(R, 0.28, 6, 72).translate(0, 0, -1.4), ...spokes]), steel));
            this.wheelMat = new T.MeshBasicMaterial();
            const bulbs = new T.InstancedMesh(new T.SphereGeometry(0.34, 8, 6), this.wheelMat, 96), c = new T.Color();
            for (let i = 0; i < 96; i++) { const t = i / 96 * 6.2832; bulbs.setMatrixAt(i, new T.Matrix4().makeTranslation(Math.cos(t) * R, Math.sin(t) * R, 1.9)); bulbs.setColorAt(i, c.setHSL(i / 96, 0.75, 0.6)); }
            wheel.add(bulbs); wheel.position.set(96, R + 5, y + 16); this.wheelAt = [96, y + 16, R];
            this.cabins = instanced(new T.CylinderGeometry(1.25, 1.25, 2.3, 10).rotateX(Math.PI / 2).translate(0, -1.6, 0), new T.MeshStandardMaterial({ color: 0xd9dde0, roughness: 0.4 }), 16); this.cabins.count = 16;
            const legs = [-1, 1].flatMap(s => [-1, 1].map(q => new T.BoxGeometry(0.7, R + 8, 0.7).translate(0, -(R + 8) / 2, 0).rotateZ(q * 0.32).translate(96, R + 5, y + 16 + s * 3.2)));
            this.add(wheel, this.cabins, new T.Mesh(T.mergeGeometries(legs.concat(new T.BoxGeometry(46, 1, 34).translate(96, -0.4, y + 15))), steel));
            this.setCabin = (i, a) => setInstance(this.cabins, i, 96 + Math.cos(a) * R, y + 16, 0, 1, R + 5 + Math.sin(a) * R);
        }

        /** draw: the state of the bridge that opens (core/drawbridge.js). */
        animate(dt, time, hour, draw) {
            this.sights.animate(time, hour); this.river.animate(time, draw); this.waveT.value = time % 2000;
            for (const [t, i] of this.wheelGlint) this.river.glints.set(i, this.wheelAt[0] + Math.cos(t + time * 0.05) * this.wheelAt[2], this.wheelAt[2] + 5 + Math.sin(t + time * 0.05) * this.wheelAt[2], this.wheelAt[1]);
            this.updateSignals(time);
            this.net.rotation.y = time * 0.25;
            this.wheel.rotation.z = time * 0.05;
            for (let i = 0; i < 16; i++) this.setCabin(i, time * 0.05 + i / 16 * Math.PI * 2);
            this.cabins.instanceMatrix.needsUpdate = true;
            const on = time % 1.6 < 0.5; this.beaconMat.color.setRGB(on ? 4 : 0.2, 0.04, 0.03);
        }

        light(lamps, wet) {
            this.lampSet(lamps, wet); this.sights.light(lamps, wet); this.river.light(lamps); this.hill.light(lamps, wet);
            this.lit.value = Math.max(0, lamps - 0.05); this.signposts.light(lamps); this.farLights.light(lamps);
            this.roadMat.roughness = wet ? 0.3 : 0.82; this.roadMat.metalness = wet ? 0.15 : 0.02; this.roadMat.color.setScalar(wet ? 0.6 : 1);
            for (const k of ["roughness", "metalness"]) this.sweepMat[k] = this.roadMat[k]; this.sweepMat.color.copy(this.roadMat.color);
            this.paveMat.roughness = wet ? 0.45 : 0.85; this.paveMat.color.setScalar(wet ? 0.65 : 0.9);
            this.signMat.color.setScalar(0.55 + lamps * 0.5);
            this.netLine.color.setRGB(0.3 + lamps * 0.5, 0.7 + lamps * 1.1, 1 + lamps * 1.6); this.netDot.color.setRGB(1 + lamps * 2.4, 0.5 + lamps * 0.7, 0.2);
            this.wheelMat.color.setScalar(0.5 + lamps * 1.5);
        }
    }
    NR.Cityscape = Cityscape;
})();

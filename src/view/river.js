/**
 * Water and everything on it: waves, the city's lights stretched across the
 * surface, the bridges, boats, and two things worth looking out for.
 */
(function () {
    const T = THREE, PI = Math.PI, G = NR.CITY, WATER = -0.6, LAIR = 25;
    const STONE = 0xa89e8c, DARKSTONE = 0x7d7466, STEEL = 0x3f6f78, RED = 0xb23a24, WHITE = 0xeceae2, WOOD = 0x6a4a30, WARM = 0xffc070, DARK = 0x23292c;
    const lerp = NR.lerp;

    /**
     * Sweeps a cross-section along a line. frames: { x, h, y, a }, the road's
     * centre; section: [offset to the right, height] points. Roads, kerbs,
     * rails and tunnels are all made this way.
     */
    NR.sweep = function (frames, section, scale = 7) {
        const pos = [], uv = [], idx = [];
        let along = 0;
        for (let s = 0; s < section.length - 1; s++) {             // each face gets its own points, so edges stay sharp
            const base = pos.length / 3; along = 0;
            frames.forEach((f, i) => {
                if (i) along += Math.hypot(f.x - frames[i - 1].x, f.y - frames[i - 1].y);
                for (const [o, y] of [section[s], section[s + 1]]) { pos.push(f.x - Math.sin(f.a) * o, f.h + y, f.y + Math.cos(f.a) * o); uv.push((o + y) / scale, along / scale); }
                if (i) { const k = base + i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
            });
        }
        const g = new T.BufferGeometry();
        g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
        return g;
    };

    /** Gentle waves, worked out per pixel so one flat sheet will do. They fade with distance, where they would only shimmer. */
    NR.wavy = function (mat, time) {
        mat.onBeforeCompile = s => {
            s.uniforms.waveT = time;
            s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSea;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSea=(modelMatrix*vec4(position,1.)).xyz;");
            s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vSea; uniform float waveT;
                vec2 wave(vec2 p,vec2 d,float k,float v,float a){ return d*cos(dot(p,d)*k+waveT*v)*a; }`)
                .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
                { vec2 p=vSea.xz+sin(vSea.zx*.11+waveT*.2)*2.; float off=length(vViewPosition), far=exp(-off*.012);
                vec2 w=(wave(p,vec2(.8,.6),.42,1.1,.05)+wave(p,vec2(-.45,.89),.8,1.5,.045))*exp(-off*.0045)+(wave(p,vec2(.2,-.98),1.7,2.2,.05)+wave(p,vec2(-.95,-.3),2.6,2.9,.045)+wave(p,vec2(.6,.8),4.3,3.7,.035))*far;
                normal=normalize((viewMatrix*vec4(-w.x,1.,-w.y,0.)).xyz); }`);
        };
        return mat;
    };

    /** Reflections of lamps and windows: one streak each, lying where a mirror would show the light and pointing at the camera. */
    class Glints extends T.Mesh {
        constructor(max, city) {
            const g = new T.InstancedBufferGeometry(), q = new T.PlaneGeometry(1, 1, 1, 10);
            g.index = q.index; g.setAttribute("position", q.attributes.position);
            const at = new T.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(T.DynamicDrawUsage), tint = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(T.DynamicDrawUsage);
            g.setAttribute("lamp", at); g.setAttribute("tint", tint); g.instanceCount = 0;
            const U = { power: { value: 1 }, time: { value: 0 }, banks: { value: new T.Vector4(city.river.x0, city.river.x1, city.bounds.y1 + 14, city.bounds.y0 - 40) } };
            super(g, new T.ShaderMaterial({
                transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: U,
                vertexShader: `attribute vec3 lamp; attribute vec4 tint; varying vec2 vQ; varying vec3 vW; varying vec4 vT;
                    void main(){ float L=${WATER.toFixed(2)}+.04, hc=max(.3,cameraPosition.y-L), hl=max(.3,lamp.y-L); vec2 d=lamp.xz-cameraPosition.xz; float D=max(1.,length(d)); vec2 u=d/D, r=cameraPosition.xz+d*hc/(hc+hl);
                    float len=3.+hl*.5+min(34.,D*.16)*min(1.,40./hc), wide=(.35+hl*.03+D*.004)*tint.w; vQ=position.xy*2.;
                    vec2 p=r+u*position.y*len*2.+vec2(-u.y,u.x)*position.x*wide*2.; vW=vec3(p.x,L,p.y); vT=vec4(tint.rgb*smoothstep(900.,250.,D),D); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
                fragmentShader: `varying vec2 vQ; varying vec3 vW; varying vec4 vT; uniform float power,time; uniform vec4 banks;
                    void main(){ bool river=vW.x>banks.x&&vW.x<banks.y&&vW.z>banks.w; if(!river&&vW.z<banks.z) discard;
                    float wob=sin(vW.z*1.9+time*2.1+sin(vW.x*1.3+time))*.5+sin(vW.z*4.1-time*3.+vW.x*2.)*.3, x=vQ.x+wob*.35;
                    float bands=.55+.45*sin(vW.z*2.7+vW.x*1.1+time*1.7+wob*2.), a=exp(-x*x*3.2)*(1.-vQ.y*vQ.y)*(1.-vQ.y*vQ.y);
                    gl_FragColor=vec4(vT.rgb*a*mix(bands*bands,.45,smoothstep(120.,400.,vT.w))*power,1.); }`
            }));
            Object.assign(this, { at, tint, U, n: 0, max, frustumCulled: false, renderOrder: 1 });
        }
        /** Returns a slot that set() can move later. */
        add(x, h, y, color, wide = 1) { if (this.n >= this.max) return -1; const i = this.n++; this.geometry.instanceCount = this.n; this.set(i, x, h, y, color, wide); return i; }
        set(i, x, h, y, color, wide = 1) { if (i < 0) return; this.at.setXYZ(i, x, h, y); this.at.needsUpdate = true; if (color) { this.tint.setXYZW(i, color.r, color.g, color.b, wide); this.tint.needsUpdate = true; } }
    }

    // ═══ Boats ════════════════════════════════════════════════════════════════
    // Bow towards +x, waterline at 0. The river ones are low enough for the stone bridge.
    const hull = (k, len, wide, high, color, trim = WHITE) => {
        const s = new T.Shape(); s.moveTo(-len / 2, -wide / 2); s.lineTo(len * 0.2, -wide / 2); s.quadraticCurveTo(len * 0.42, -wide * 0.4, len / 2, 0); s.quadraticCurveTo(len * 0.42, wide * 0.4, len * 0.2, wide / 2); s.lineTo(-len / 2, wide / 2);
        k.put(new T.ExtrudeGeometry(s, { depth: high + 0.5, bevelEnabled: false, curveSegments: 6 }).rotateX(PI / 2), color, 0, high, 0); k.put(new T.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false, curveSegments: 6 }).rotateX(PI / 2).scale(1.02, 1, 1.05), trim, 0, high + 0.02, 0);
    };
    const sailor = (k, x, y, z, shirt) => { k.cyl(0.14, 0.18, 0.7, shirt, x, y, z, { n: 8 }); k.ball(0.15, 0xc99a74, x, y + 0.88, z); };
    const BOATS = {
        rowing(k) { hull(k, 4.2, 1.5, 0.35, WOOD, 0xc9a36a); k.box(0.3, 0.1, 1.3, 0xc9a36a, 0.3, 0.3, 0); sailor(k, 0.1, 0.35, 0, 0x2f6f9f); for (const s of [-1, 1]) k.bar([0.1, 0.8, s * 0.3], [0.5, -0.1, s * 2.4], 0.04, 0xc9a36a); },
        speed(k) { hull(k, 7, 2.3, 0.7, WHITE, 0xd8301f); k.box(1.6, 0.5, 1.7, DARK, 0.5, 0.7, 0, { rz: -0.1 }); k.box(2, 0.35, 1.9, 0xd8301f, -2, 0.7, 0); sailor(k, -0.6, 0.8, 0.4, 0x222222); k.box(0.2, 0.14, 0.2, 0xff3020, 3, 0.8, -0.5, { glow: 1 }); k.box(0.2, 0.14, 0.2, 0x30ff60, 3, 0.8, 0.5, { glow: 1 }); },
        tour(k) {
            hull(k, 22, 5, 1, 0x1d4f73); k.box(15, 1.7, 4.2, WHITE, -1.5, 1, 0); k.box(15.6, 0.16, 4.6, 0x1d4f73, -1.5, 2.7, 0);
            for (const s of [-1, 1]) for (let x = -8; x < 6; x += 1.5) k.box(1.1, 0.9, 0.08, WARM, x, 1.4, s * 2.12, { glow: 1 });
            for (let x = -7.5; x < 5; x += 1.7) sailor(k, x, 2.1, (x * 7 % 3) * 0.5, [0xb8352a, 0x2f6f9f, 0xe0b23a, 0x4c8a55][Math.abs(x * 3 | 0) % 4]);
            for (let x = -8.5; x < 6; x += 1.2) for (const s of [-1, 1]) k.ball(0.07, 0xffe0a0, x, 2.95, s * 2.2, { glow: 1 });
        },
        barge(k) { hull(k, 26, 6, 1.1, 0x3a3f42, 0x8a5a2b); [0xb8352a, 0x2f6f9f, 0x4c8a55, 0xd9a23a].forEach((c, i) => { k.box(4, 1.7, 2.2, c, 6 - i * 4.4, 0.9, -1.2); k.box(4, 1.7, 2.2, [0xd9a23a, 0xeceae2, 0xb8352a, 0x2f6f9f][i], 6 - i * 4.4, 0.9, 1.2); }); k.box(2.6, 2, 4, WHITE, -11, 1, 0); k.box(0.1, 0.8, 3.4, WARM, -9.65, 1.9, 0, { glow: 1 }); },
        sail(k) { hull(k, 9, 2.8, 0.9, WHITE, 0x1d4f73); k.box(3, 0.5, 1.6, WOOD, -0.5, 0.9, 0); k.cyl(0.07, 0.1, 12, WHITE, 0.6, 0.9, 0); const s = new T.Shape(); s.moveTo(0, 0); s.lineTo(-4.4, 0); s.lineTo(0, 10); const j = new T.Shape(); j.moveTo(0, 0); j.lineTo(3.6, 0); j.lineTo(0, 9); k.put(new T.ShapeGeometry(s), 0xf4efe2, 0.4, 2, 0, { ry: 0.25 }); k.put(new T.ShapeGeometry(j), 0xe06a3a, 0.8, 1.8, 0, { ry: 0.2 }); k.ball(0.12, 0xffffff, 0.6, 13, 0, { glow: 1 }); },
        cargo(k) { hull(k, 110, 17, 8, 0x7a2a20, 0x2c3236); for (let i = 0; i < 6; i++) for (let z = -1; z < 2; z++) for (let h = 0; h < 2 + (i * 3 + z * 5 + 9) % 3; h++) k.box(11, 2.7, 4.6, [0xb8352a, 0x2f6f9f, 0x4c8a55, 0xd9a23a, 0x8a8f94][(i + z * 2 + h * 3 + 9) % 5], 32 - i * 11.8, 8 + h * 2.8, z * 5); k.box(11, 17, 15, WHITE, -43, 8, 0); k.box(0.3, 1.8, 13, WARM, -37.3, 21, 0, { glow: 1 }); k.cyl(1.6, 1.8, 6, 0xd8301f, -47, 25, 0); },
        cruise(k) {
            hull(k, 150, 20, 10, WHITE, 0x1d4f73);
            for (let d = 0; d < 5; d++) { const L = 118 - d * 9; k.box(L, 2.6, 18 - d, WHITE, -8 - d * 2, 10 + d * 3, 0); for (const s of [-1, 1]) for (let i = 0; i < L / 4 - 1; i++) if ((i * 7 + d * 5) % 4) k.box(2.4, 1.2, 0.15, WARM, -8 - d * 2 - L / 2 + 3 + i * 4, 10.8 + d * 3, s * (9.05 - d / 2), { glow: 1 }); }
            for (const x of [-30, -12]) k.cyl(2.6, 3.2, 9, 0xd8301f, x, 25, 0);
        }
    };

    // ═══ Bridges ══════════════════════════════════════════════════════════════
    function frames(city, b, from = b.x0, to = b.x1, n = 40) { return Array.from({ length: n + 1 }, (_, i) => { const x = lerp(from, to, i / n); return { x, h: city.deck(b, x), y: b.y, a: 0 }; }); }
    const BRIDGES = {
        /** Three arches of old stone, with parapets. */
        stone(k, b, deck, glow) {
            const mid = (b.x0 + b.x1) / 2, s = new T.Shape(), arches = [[42, 16.5], [0, 20], [-42, 16.5]];
            s.moveTo(b.x0, -2.5); for (let i = 0; i <= 40; i++) { const x = lerp(b.x0, b.x1, i / 40); s.lineTo(x, deck(x) - 0.06); } s.lineTo(b.x1, -2.5);
            for (const [o, r] of arches) { const c = mid + o, top = deck(c) - 0.95 + 1.6; s.lineTo(c + r, -2.5); for (let i = 0; i <= 18; i++) { const t = i / 18 * PI; s.lineTo(c + Math.cos(t) * r, -1.6 + Math.sin(t) ** 0.8 * top); } s.lineTo(c - r, -2.5); }
            k.put(new T.ExtrudeGeometry(s, { depth: 23.4, bevelEnabled: false }), STONE, 0, 0, b.y - 11.7);
            for (const z of [-1, 1]) {
                k.put(NR.sweep(deck.frames, [[z * 11.4 - 0.3, 0], [z * 11.4 - 0.3, 1.05], [z * 11.4 + 0.3, 1.05], [z * 11.4 + 0.3, 0]]), DARKSTONE);
                k.put(NR.sweep(deck.frames, [[z * 11.4 - 0.42, 1.05], [z * 11.4 - 0.42, 1.2], [z * 11.4 + 0.42, 1.2], [z * 11.4 + 0.42, 1.05]]), STONE);
                for (const o of [-21.5, 21.5]) {                   // pointed piers that split the current, with a lantern on each
                    k.cyl(2.2, 3, deck(mid + o) + 1.8, DARKSTONE, mid + o, -1.6, b.y + z * 11.9, { n: 6 }); k.cyl(0.1, 0.16, 1.6, DARK, mid + o, deck(mid + o) + 0.2, b.y + z * 12.4); k.ball(0.4, WARM, mid + o, deck(mid + o) + 2.1, b.y + z * 12.4, { glow: 1 }); glow(mid + o, deck(mid + o) + 2, b.y + z * 12.4, WARM);
                }
            }
        },
        /** A steel arch high over the road, holding it up with hangers. */
        arch(k, b, deck, glow) {
            const a = b.x0 + 6, c = b.x1 - 6, n = 22, H = t => deck(lerp(a, c, t)) - 1 + 25 * Math.sin(t * PI) ** 0.9, X = t => lerp(a, c, t);
            for (const z of [-1, 1]) {
                const y = b.y + z * 11.9;
                for (let i = 0; i < n; i++) {
                    const t = i / n, u = (i + 1) / n, deep = 2.2;
                    k.bar([X(t), H(t), y], [X(u), H(u), y], 0.42, STEEL); k.bar([X(t), H(t) - deep, y], [X(u), H(u) - deep, y], 0.3, STEEL); k.bar([X(t), H(t), y], [X(u), H(u) - deep, y], 0.15, STEEL);
                    if (i) { k.bar([X(t), H(t), y], [X(t), H(t) - deep, y], 0.17, STEEL); if (H(t) - deep > deck(X(t)) + 1) k.bar([X(t), H(t) - deep, y], [X(t), deck(X(t)), y], 0.08, STEEL); k.ball(0.17, 0xbfe6ff, X(t), H(t) + 0.55, y, { glow: 1 }); if (i % 2) glow(X(t), H(t), y, 0x9fd8ff); }
                }
                k.box(5, 5, 4, STONE, a, -2.4, y); k.box(5, 5, 4, STONE, c, -2.4, y);
            }
            for (let i = 3; i < n - 2; i += 2) { const t = i / n, u = (i + 2) / n; k.bar([X(t), H(t), b.y - 11.9], [X(t), H(t), b.y + 11.9], 0.2, STEEL); if (i < n - 4) k.bar([X(t), H(t), b.y - 11.9], [X(u), H(u), b.y + 11.9], 0.12, STEEL); }
        },
        /** Two red towers and a pair of cables. */
        suspension(k, b, deck, glow) {
            const mid = (b.x0 + b.x1) / 2, S = 33, TOP = 36, cable = x => { const d = Math.abs(x - mid); return d < S ? deck(mid) + 2.4 + (TOP - 2.4 - deck(mid)) * (d / S) ** 2 : lerp(TOP, 0.6, ((d - S) / ((b.x1 - b.x0) / 2 - S)) ** 0.82); };
            for (const o of [-S, S]) {
                for (const z of [-1, 1]) { k.box(2.6, TOP + 3.5, 2, RED, mid + o, -2.5, b.y + z * 12.4); k.box(5, 3.4, 4.4, STONE, mid + o, -2.6, b.y + z * 12.4); k.box(3.1, 0.7, 2.5, RED, mid + o, TOP + 0.6, b.y + z * 12.4); k.ball(0.35, 0xff3020, mid + o, TOP + 1.8, b.y + z * 12.4, { glow: 1 }); }
                for (const y of [13, 23.5, 32.5]) k.box(1.6, 2.1, 23, RED, mid + o, y, b.y);
            }
            for (const z of [-1, 1]) {
                const y = b.y + z * 11.9;
                for (let x = b.x0 + 1; x < b.x1 - 1.5; x += 3) {
                    k.bar([x, cable(x), y], [Math.min(b.x1 - 1, x + 3), cable(Math.min(b.x1 - 1, x + 3)), y], 0.24, RED);
                    if (cable(x) > deck(x) + 1.4) k.bar([x, cable(x), y], [x, deck(x), y], 0.05, 0x8a3a2c);
                    k.ball(0.2, 0xffd9a0, x, cable(x) + 0.3, y, { glow: 1 }); if (Math.round(x) % 2) glow(x, cable(x), y, 0xffc070);
                }
            }
        }
    };

    // ═══ The river ════════════════════════════════════════════════════════════
    NR.River = class extends T.Group {
        /** scape: the Cityscape, for its road, paving, sea and painted materials. */
        constructor(city, scape) {
            super();
            const B = city.bounds, R = this.R = city.river; this.city = city; this.lamps = 1; this.time = 0;
            this.glints = new Glints(1400, city); this.add(this.glints);
            this.mat = scape.sights.mat; this.glowMat = scape.sights.glowMat;
            // North of the city the river wanders off to the west. bend(y) is how far.
            this.bend = y => y < B.y0 - 60 ? -150 * (1 - Math.cos(Math.min(PI, (B.y0 - 60 - y) / 420))) : 0;
            this.banks(scape); this.bridges(scape); this.boats(); this.monster(); this.first();
        }
        put(kit, parent = this) {
            for (const [list, mat] of [[kit.solid, this.mat], [kit.shine, this.glowMat]]) if (list.length) { const m = new T.Mesh(T.mergeGeometries(list), mat); if (mat === this.mat) m.castShadow = m.receiveShadow = true; parent.add(m); }
            return parent;
        }

        banks(scape) {
            const B = this.city.bounds, { x0, x1 } = this.R, end = B.y1 + 14, line = [];
            for (let y = end; y > -1500; y -= y > B.y0 - 60 ? 30 : 24) line.push(y);
            const strip = (pair, h, uv) => { const g = new T.PlaneGeometry(1, 1, 1, line.length - 1), P = g.attributes.position, U = g.attributes.uv, N = g.attributes.normal; line.forEach((y, i) => pair(y).forEach((x, j) => { const k = i * 2 + j; P.setXYZ(k, x, h, y); N.setXYZ(k, 0, 1, 0); U.setXY(k, x / uv, y / uv); })); const X = g.index.array; for (let i = 0; i < X.length; i += 3) { const t = X[i]; X[i] = X[i + 1]; X[i + 1] = t; } return g; };
            this.add(new T.Mesh(strip(y => [x0 + this.bend(y), x1 + this.bend(y)], WATER, 10), scape.seaMat));
            // The land, in two halves with the river between them.
            const land = new T.Mesh(T.mergeGeometries([strip(y => [-2600, x0 + this.bend(y)], -0.08, 13), strip(y => [x1 + this.bend(y), 2600], -0.08, 13)]), scape.landMat); land.receiveShadow = true; this.add(land);
            // Stone quays, with a railing on the city stretch.
            const k = new NR.Kit(), side = (x, s) => line.map(y => ({ x: x + this.bend(y), h: 0, y, a: -PI / 2 }));
            for (const [x, s] of [[x0, 1], [x1, -1]]) k.put(NR.sweep(side(x), [[-0.5, -1.6], [-0.5, 0.3], [0.5, 0.3], [0.5, -1.6]]), STONE);
            const gaps = this.city.bridges.map(b => b.y), clear = y => gaps.every(g => Math.abs(y - g) > 12);
            for (const [x, o] of [[x0, -0.2], [x1, 0.2]]) for (let y = B.y0; y < end - 4; y += 4) if (clear(y) && clear(y + 4)) { k.box(0.08, 0.9, 0.08, DARK, x + o, 0.3, y); k.box(0.08, 0.08, 4, DARK, x + o, 1.15, y + 2); k.box(0.05, 0.05, 4, DARK, x + o, 0.75, y + 2); }
            this.put(k);
        }

        bridges(scape) {
            const k = new NR.Kit(), c = new T.Color(), lists = [[], [], [], []], glow = (x, h, y, color) => this.glints.add(x, h, y, c.setHex(color).multiplyScalar(0.5), 0.8);
            for (const b of this.city.bridges) {
                if (b.kind === "draw") { this.gate = new NR.DrawBridge(this, b, lists, k, scape, glow); continue; }
                this.span(b, b.x0, b.x1, lists, k); const deck = x => this.city.deck(b, x); deck.frames = frames(this.city, b); BRIDGES[b.kind](k, b, deck, glow);
            }
            lists.forEach((list, i) => { const m = new T.Mesh(T.mergeGeometries(list), [scape.sweepMat, scape.paveMat, scape.lineMat, scape.yellowMat][i]); m.receiveShadow = true; this.add(m); });
            this.put(k);
        }
        /** The deck of a bridge between two places: road, footways, paint and railings. */
        span(b, from0, to0, [road, walk, white, yellow], k, n = 40) {
            const deck = x => this.city.deck(b, x), all = frames(this.city, b, from0, to0, n), dash = (o, w, list, from, to, n = 2) => list.push(NR.sweep(frames(this.city, b, from, to, n), [[o - w / 2, 0.03], [o + w / 2, 0.03]]));
            road.push(NR.sweep(all, [[-7.1, 0], [7.1, 0]], 7));
            for (const s of [-1, 1]) walk.push(NR.sweep(all, s > 0 ? [[7, 0], [7, 0.14], [11.6, 0.14]] : [[-11.6, 0.14], [-7, 0.14], [-7, 0]], 6));
            for (const o of [-0.14, 0.14]) dash(o, 0.11, yellow, Math.max(from0, b.x0 + 2), Math.min(to0, b.x1 - 2), 30);
            for (const o of [-4.65, 4.65]) for (let x = from0 + 3; x < to0 - 4; x += 6.6) dash(o, 0.1, white, x, x + 3.2);
            if (b.kind !== "stone") {
                k.put(NR.sweep(all, [[-11.6, 0.1], [-11.6, -0.95], [11.6, -0.95], [11.6, 0.1]]), b.kind === "arch" ? STEEL : b.kind === "draw" ? 0x3f6f9a : RED);
                for (const s of [-1, 1]) { for (const h of [0.65, 1.15]) k.put(NR.sweep(all, [[s * 11.5 - 0.05, h - 0.05], [s * 11.5 - 0.05, h + 0.05], [s * 11.5 + 0.05, h + 0.05], [s * 11.5 + 0.05, h - 0.05]]), DARK); for (let x = from0 + 1; x < to0; x += 2.6) k.box(0.08, 1.05, 0.08, DARK, x, deck(x) + 0.1, b.y + s * 11.5); }
            }
        }

        boats() {
            const B = this.city.bounds, sea = B.y1 + 14, M = this.R.mid, r = NR.rng(9), c = new T.Color(WARM).multiplyScalar(0.5);
            this.fleet = [];
            const add = (kind, path, speed, start, lights = []) => { const k = new NR.Kit(); BOATS[kind](k); const g = this.put(k, new T.Group()); this.add(g); this.fleet.push({ g, path, speed, at: start % path.len, go: 1, x: 0, y: 0, a: 0, len: path.len, lights: lights.map(([x, h]) => [x, h, this.glints.add(0, -50, 0, c, 1.2)]), size: { rowing: 0.6, speed: 1.6, tour: 2.6, barge: 2.8, sail: 1, cargo: 9, cruise: 10 }[kind], wild: kind === "speed" ? 2.2 : 1 }); };
            // Up the river on one side, back down on the other.
            const south = sea + 170, north = -860, river = (o => { const run = south - north, arc = PI * o, len = (run + arc) * 2; return { len, at(d, p) {
                if (d < run) { p.y = south - d; p.x = M + o; } else if ((d -= run) < arc) { const t = d / o; p.y = north - Math.sin(t) * o; p.x = M + Math.cos(t) * o; } else if ((d -= arc) < run) { p.y = north + d; p.x = M - o; } else { const t = (d - run) / o; p.y = south + Math.sin(t) * o; p.x = M - Math.cos(t) * o; }
                p.x += this.bend ? this.bend(p.y) : 0; } }; })(8.5);
            river.at = river.at.bind(this);
            const ring = (x, y, w, h) => ({ len: (w + h) * 4.6, at(d, p) { const t = d / ((w + h) * 4.6) * PI * 2; p.x = x + Math.cos(t) * w; p.y = y + Math.sin(t) * h; } }), pass = (y, dir) => ({ len: 3600, at(d, p) { p.x = dir * (d - 1800); p.y = y; } });
            ["tour", "rowing", "barge", "speed", "tour", "rowing", "speed", "barge", "tour"].forEach((kind, i) => add(kind, river, 5, i / 9 * river.len + r() * 60, kind === "tour" ? [[-6, 2], [2, 2]] : kind === "barge" ? [[-10, 2.5]] : []));
            add("sail", ring(-30, sea + 190, 150, 50), 6.5, 0); add("sail", ring(230, sea + 120, 90, 40), 5.5, 200); add("sail", ring(-420, sea + 240, 120, 70), 6, 100); add("sail", ring(-210, sea + 100, 130, 34), 6, 300); add("sail", ring(40, sea + 290, 240, 60), 7, 500);
            add("tour", ring(-60, sea + 78, 300, 22), 7, 400, [[-6, 2], [2, 2]]); add("speed", ring(60, sea + 140, 260, 70), 15, 0); add("speed", ring(-260, sea + 170, 180, 90), 13, 600);
            add("cargo", pass(sea + 620, 1), 11, 1300, [[-37, 22]]); add("cruise", pass(sea + 430, -1), 9, 1900, [[-40, 14], [-10, 17], [20, 14]]);
            const foam = NR.canvasTex(128, 256, (g, w, h) => { g.filter = "blur(5px)"; for (const s of [-1, 1]) { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, "rgba(255,255,255,.95)"); q.addColorStop(1, "rgba(255,255,255,0)"); g.strokeStyle = q; g.lineWidth = 9; g.beginPath(); g.moveTo(w / 2 + s * 6, 4); g.lineTo(w / 2 + s * 52, h - 6); g.stroke(); } const q = g.createLinearGradient(0, 0, 0, h * 0.7); q.addColorStop(0, "rgba(255,255,255,.5)"); q.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = q; g.fillRect(w / 2 - 12, 0, 24, h * 0.7); });
            this.wakeMat = new T.MeshBasicMaterial({ map: foam, transparent: true, depthWrite: false, color: 0xffffff, opacity: 0.4 });
            this.wakes = NR.Models.instanced(new T.PlaneGeometry(4, 12).rotateX(-PI / 2).rotateY(-PI / 2).translate(-5.4, 0, 0), this.wakeMat, this.fleet.length + 1); this.wakes.count = this.fleet.length + 1; this.wakes.renderOrder = 1; this.add(this.wakes);
        }
        /** ship: where the tall ship is, { x, y, a, v }. Everybody else on the river keeps clear of it, and of the boat in front. */
        sail(time, dt, ship) {
            const p = {}, q = {}, river = this.fleet[0].path; this.shipNow = ship;
            this.fleet.forEach((b, i) => {
                let stop = false;
                if (b.path === river) {
                    stop = this.fleet.some(o => o !== b && o.path === river && (o.at - b.at + b.len) % b.len < 34);
                    if (ship) { const dx = ship.x - b.x, dy = ship.y - b.y, f = dx * Math.cos(b.a) + dy * Math.sin(b.a), l = Math.abs(dy * Math.cos(b.a) - dx * Math.sin(b.a)); stop = stop || f > -15 && f < 36 && l < 12; }
                    if (!stop && this.risen(time) && Math.hypot(b.x - this.beast.position.x, b.y - this.beast.position.z) > LAIR) for (let s = 0; s < b.size * 4 + 14 && !stop; s += 3) { b.path.at((b.at + s) % b.len, p); stop = Math.hypot(p.x - this.beast.position.x, p.y - this.beast.position.z) < LAIR; }   // nobody sails into the monster
                }
                b.go += NR.clamp((stop ? 0 : 1) - b.go, -dt * 0.5, dt * 0.3); b.at = (b.at + b.speed * b.go * dt) % b.len;
                const d = b.at; b.path.at(d, p); b.path.at((d + 2) % b.len, q);
                const jump = Math.hypot(q.x - p.x, q.y - p.y) > 60, a = jump ? b.a || 0 : Math.atan2(q.y - p.y, q.x - p.x), bob = Math.sin(time * 1.1 + i * 2) * 0.07; b.a = a;
                b.x = p.x; b.y = p.y;
                b.g.position.set(p.x, WATER + bob, p.y); b.g.rotation.set(Math.sin(time * 0.8 + i) * 0.025, -a, Math.sin(time * 0.9 + i * 3) * 0.012);
                NR.Models.setInstance(this.wakes, i, p.x - Math.cos(a) * b.size * 0.6, p.y - Math.sin(a) * b.size * 0.6, a, b.size * (0.25 + 0.75 * b.go), WATER + 0.06);
                for (const [x, h, slot] of b.lights) this.glints.set(slot, p.x + Math.cos(a) * x, h, p.y + Math.sin(a) * x);
            });
            this.wakes.instanceMatrix.needsUpdate = true;
        }

        // ── Something in the water ────────────────────────────────────────────
        monster() {
            const q = this.city.sights.find(s => s.id === "monster"), skin = new T.MeshStandardMaterial({ color: 0x2f5a44, roughness: 0.32, metalness: 0.15 }), belly = new T.MeshStandardMaterial({ color: 0x8fae7a, roughness: 0.45 });
            const g = this.beast = new T.Group(), mesh = (geo, m, x = 0, y = 0, z = 0, to = g) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; to.add(o); return o; };
            g.position.set(q.x + 24, WATER, q.y);
            const neck = this.neck = new T.Group(); g.add(neck);
            const curve = new T.CatmullRomCurve3([[0, -3, 0], [0.4, 1.5, 0], [-0.5, 4.2, 0], [0.5, 6.8, 0], [2, 7.9, 0]].map(v => new T.Vector3(...v))), tube = new T.TubeGeometry(curve, 30, 1, 14), P = tube.attributes.position, v = new T.Vector3(), n = 15;
            for (let i = 0; i < P.count; i++) { const t = Math.floor(i / n) / 30, m = curve.getPointAt(t), r = lerp(1.35, 0.62, t ** 0.7); v.fromBufferAttribute(P, i).sub(m).multiplyScalar(r).add(m); P.setXYZ(i, v.x, v.y, v.z); }
            tube.computeVertexNormals(); mesh(tube, skin, 0, 0, 0, neck);
            const head = this.head = new T.Group(); head.position.set(2.1, 8, 0); neck.add(head);
            mesh(new T.SphereGeometry(1, 20, 14).scale(1.45, 0.82, 0.95), skin, 0.5, 0.15, 0, head); mesh(new T.SphereGeometry(0.8, 18, 12).scale(1.3, 0.62, 0.95), skin, 1.6, -0.05, 0, head); mesh(new T.SphereGeometry(0.7, 16, 10).scale(1.5, 0.4, 0.9), belly, 1.35, -0.48, 0, head);
            for (const s of [-1, 1]) { mesh(new T.SphereGeometry(0.27, 14, 10), new T.MeshBasicMaterial({ color: new T.Color(1.6, 1.5, 0.6) }), 0.75, 0.72, s * 0.5, head); mesh(new T.SphereGeometry(0.13, 10, 8), new T.MeshBasicMaterial({ color: 0x050505 }), 0.97, 0.76, s * 0.54, head); mesh(new T.ConeGeometry(0.16, 0.8, 8), belly, 0.05, 1.05, s * 0.38, head); mesh(new T.SphereGeometry(0.07, 8, 6), belly, 2.5, 0.2, s * 0.28, head); }
            for (let i = 0; i < 7; i++) { const t = 0.28 + i * 0.1, m = curve.getPointAt(t); const f = mesh(new T.ConeGeometry(0.3, 0.9, 4).scale(1, 1, 0.35), belly, m.x - lerp(1.3, 0.75, t), m.y + 0.1, 0, neck); f.rotation.z = 1.1 - t * 0.5; }
            this.humps = [[-5, 1.9], [-10, 1.6], [-14.5, 1.2]].map(([x, r]) => mesh(new T.TorusGeometry(r, r * 0.62, 10, 22, PI), skin, x, -0.4, 0));
            const tail = new T.CatmullRomCurve3([[-17, -2, 0], [-18.5, 1.4, 0], [-20.4, 2.6, 0], [-21.6, 1.8, 0]].map(v => new T.Vector3(...v))); this.humps.push(mesh(new T.TubeGeometry(tail, 16, 0.36, 8), skin)); this.humps.push(mesh(new T.ConeGeometry(0.8, 1.5, 4).scale(1, 1, 0.3).rotateZ(2.2), belly, -21.8, 1.5, 0));
            // Foam and spray where it breaks the surface.
            this.ripples = [0, 1, 2].map(i => { const m = new T.Mesh(new T.RingGeometry(0.82, 1, 48).rotateX(-PI / 2), new T.MeshBasicMaterial({ color: 0xdfeef2, transparent: true, depthWrite: false })); m.position.y = 0.08; m.renderOrder = 1; g.add(m); return m; });
            g.visible = false; this.up = 0; this.shown = 99; this.cried = -99; this.eye = null; this.calls = -99; this.due = 60; this.add(g);
        }
        /** Somebody is at the water. It comes up for them, but only when it has rested: five to seven minutes from one time to the next. */
        call() {
            if (this.time < this.due || !this.clearWater()) return; this.calls = this.time + 0.4; this.due = this.time + 300 + Math.random() * 120;
        }
        /** Is it up, or on its way? */
        risen(time) { const t = time - this.calls; return t > -1 && t < 20.5; }
        /** No boat where it comes up, and the tall ship not about to pass. Otherwise it waits a little. */
        clearWater() {
            const { x, z } = this.beast.position, S = this.shipNow;
            if (this.fleet.some(b => Math.hypot(b.x - x, b.y - z) < LAIR + b.size * 4 + 12)) return false;
            if (S) for (let t = 0; t < 26; t += 2) if (Math.hypot(S.x + Math.cos(S.a) * S.v * t - x, S.y + Math.sin(S.a) * S.v * t - z) < LAIR + 16) return false;
            return true;
        }
        swim(time) {
            const t = time - this.calls, g = this.beast;           // up for twenty seconds
            this.shown = t; this.up = NR.clamp(Math.min(t / 3.5, (20 - t) / 3), 0, 1); g.visible = this.up > 0;
            if (!g.visible) return;
            const u = this.up * this.up * (3 - 2 * this.up), sink = (1 - u) * 11;
            const idle = 0.35 + Math.sin(time * 0.25) * 0.5; g.rotation.y = NR.lerpAngle(g.rotation.y, this.eye ? 0.5 - Math.atan2(this.eye.y - g.position.z, this.eye.x - g.position.x) : idle, 0.03);   // turns to whoever is staring
            this.neck.position.y = -sink; this.neck.rotation.set(Math.sin(time * 0.9) * 0.06, Math.sin(time * 0.5) * 0.35, Math.sin(time * 0.7) * 0.07); this.head.rotation.set(Math.sin(time * 1.3) * 0.1, Math.sin(time * 0.6) * 0.6, -0.12 + Math.sin(time * 1.7) * 0.1 + 0.75 * Math.max(0, Math.sin(NR.clamp((time - this.cried) / 2.4, 0, 1) * PI)));   // throws its head back to roar
            this.humps.forEach((m, i) => { m.position.y = (i > 2 ? (i === 4 ? 1.5 : 0) : -0.4) - sink * 0.45 + Math.sin(time * 1.2 - i * 0.9) * 0.45; });
            this.ripples.forEach((m, i) => { const q = (time * 0.35 + i / 3) % 1; m.scale.setScalar(1.5 + q * 11); m.material.opacity = (1 - q) * 0.35 * u; });
        }

        /** The very first car of this project, drawn flat as it always was, moored under the old bridge. */
        first() {
            const b = this.city.bridges[0], x = this.R.x1 - 7, y = b.y - 27, k = new NR.Kit();
            for (let i = 0; i < 5; i++) k.cyl(0.4, 0.4, 7, WOOD, -3.5, 0.1, -1.8 + i * 0.9, { rz: -PI / 2, n: 8 });
            k.bar([0, 0.3, -1.3], [0, 4.6, -1.3], 0.08, WOOD); k.bar([0, 0.3, 1.3], [0, 4.6, 1.3], 0.08, WOOD);
            const g = this.raft = this.put(k, new T.Group());
            const art = NR.canvasTex(256, 384, (c, w, h) => {
                c.fillStyle = "#d3d3d3"; c.fillRect(0, 0, w, h); c.strokeStyle = "#fff"; c.lineWidth = 8; c.setLineDash([26, 26]); c.beginPath(); c.moveTo(w * 0.1, 0); c.lineTo(w * 0.1, h); c.moveTo(w * 0.9, 0); c.lineTo(w * 0.9, h); c.stroke(); c.setLineDash([]);
                c.lineWidth = 5; c.strokeStyle = "#e8c400"; for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(w / 2, h * 0.62); c.lineTo(w / 2 + i * 52, h * 0.12); c.stroke(); }
                c.fillStyle = "#1e63d0"; c.beginPath(); c.roundRect(w / 2 - 38, h * 0.46, 76, 136, 16); c.fill(); c.fillStyle = "#101820"; c.fillRect(w / 2 - 28, h * 0.53, 56, 24); c.fillRect(w / 2 - 28, h * 0.73, 56, 14); for (const [a, e] of [[-46, 0.5], [36, 0.5], [-46, 0.7], [36, 0.7]]) c.fillRect(w / 2 + a, h * e, 10, 28);
                c.fillStyle = "#101820"; c.font = "700 30px monospace"; c.textAlign = "center"; c.fillText("v1.0", w / 2, h * 0.95);
            });
            const m = new T.Mesh(new T.PlaneGeometry(3, 4.4), new T.MeshStandardMaterial({ map: art, side: T.DoubleSide, roughness: 0.8, emissive: 0xffffff, emissiveMap: art, emissiveIntensity: 0.12 })); m.position.set(0.1, 2.9, 0); m.rotation.y = PI / 2; g.add(m);
            g.position.set(x, WATER, y); g.rotation.y = -0.9; this.firstAt = { x, y }; this.add(g);
        }

        animate(time, draw) {
            const dt = NR.clamp(time - this.time, 0, 0.1); this.time = time; this.glints.U.time.value = time;
            const ship = draw && this.gate.pose(draw, time, dt);
            this.sail(time, dt, ship); this.swim(time);
            this.raft.position.y = WATER + Math.sin(time * 0.9) * 0.08; this.raft.rotation.z = Math.sin(time * 0.7) * 0.04;
        }
        light(lamps) { this.glints.U.power.value = NR.clamp((lamps - 0.15) * 1.1, 0, 1); this.glints.visible = lamps > 0.16; this.wakeMat.color.setScalar(1 - lamps * 0.6); this.wakeMat.opacity = 0.42 - lamps * 0.18; }
    };
})();

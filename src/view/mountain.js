/**
 * The mountain east of the river: rock, forest and snow, the road with its
 * tunnel and rails, the hill station on top, and a cable car. Its shape comes
 * from city.terrain() and city.roads (core/outskirts.js).
 */
(function () {
    const T = THREE, PI = Math.PI, lerp = NR.lerp, clamp = NR.clamp, smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const CONCRETE = 0x8b8a84, WOOD = 0x6e4a2c, DARKWOOD = 0x4a3020, PLASTER = 0xe9e2d2, ROOF = 0x7a3526, WARM = 0xffc070, STEEL = 0x9aa3a6, DARK = 0x23292c, STONE = 0x9c9486, RED = 0xb8352a;

    /** Alpine houses and the rest of the hill station. +z faces the road. */
    const BUILD = {
        hotel(k) {
            for (const [x, w, h, d] of [[0, 34, 15, 14], [-23, 14, 10, 12], [23, 14, 10, 12]]) {
                k.box(w, 4, d, STONE, x, -0.5, 0); k.box(w, h - 3.5, d, PLASTER, x, 3.5, 0);
                gable(k, w + 3, 6 + h * 0.12, d + 4, ROOF, x, h, 0);
                const n = Math.floor(w / 3.2);
                for (let f = 0; f * 3.2 + 4.6 < h; f++) for (let i = 0; i < n; i++) for (const s of [-1, 1]) k.box(1.3, 1.5, 0.12, (i * 5 + f * 3 + x) % 4 ? WARM : 0x2a3a44, x + (i - (n - 1) / 2) * 3.1, 4.4 + f * 3.2, s * (d / 2 + 0.03), { glow: (i * 5 + f * 3 + x) % 4 ? 1 : 0 });
                for (let f = 0; f * 3.2 + 4.6 < h; f++) { k.box(w - 1, 0.14, 1.3, DARKWOOD, x, 3.9 + f * 3.2, d / 2 + 0.6); k.box(w - 1, 0.7, 0.1, WOOD, x, 4 + f * 3.2, d / 2 + 1.2); }
            }
            k.box(7, 0.4, 5, DARKWOOD, 0, 3.4, 9); for (const s of [-1, 1]) k.cyl(0.18, 0.18, 3.6, DARKWOOD, s * 3, 0, 11); k.box(3, 2.8, 0.2, WARM, 0, 0.1, 7.05, { glow: 1 });
            sign(k, "GRAND HOTEL", 9, 0, 5, 11.6);
        },
        chalets(k) {
            for (let i = -2; i <= 2; i++) {
                const x = i * 14.5, z = Math.abs(i) % 2 * 3;
                k.box(8.4, 2.4, 7.4, STONE, x, -0.4, z); k.box(8.8, 3.2, 7.8, i % 2 ? WOOD : 0x84603a, x, 2, z); gable(k, 11.4, 4, 10.4, i % 2 ? 0x57402f : ROOF, x, 5.2, z, true);
                for (const s of [-1, 1]) k.box(1.4, 1.3, 0.1, WARM, x + s * 2.2, 2.9, z + 3.95, { glow: 1 });
                k.box(8.4, 0.14, 1.2, DARKWOOD, x, 2.2, z + 4.5); k.box(8.4, 0.7, 0.1, DARKWOOD, x, 2.3, z + 5.05); k.box(0.9, 2.6, 0.9, STONE, x + 2.4, 7.2, z - 1.5);
            }
        },
        chapel(k) {
            k.box(8, 6, 13, PLASTER, 0, -0.3, -3); gable(k, 9.6, 5, 14.4, 0x4c5a60, 0, 5.7, -3, true); k.box(4.6, 13, 4.6, PLASTER, 0, -0.3, 4.6); k.roof(0.06, 2.7, 9, 0x4c5a60, 0, 12.7, 4.6);
            k.cyl(0.05, 0.05, 1.8, 0xd9a23a, 0, 21.4, 4.6); k.box(0.9, 0.09, 0.09, 0xd9a23a, 0, 22.6, 4.6);
            k.box(1.8, 2.6, 0.12, DARKWOOD, 0, 0, 6.95); k.put(new T.CircleGeometry(0.9, 20), 0xfff0cc, 0, 9.8, 6.95, { glow: 1 });
            for (const s of [-1, 1]) for (let z = -8; z < 2; z += 3) k.box(0.1, 2.4, 0.9, 0x9fd0ff, s * 4.03, 1.8, z, { glow: 1 });
            k.cyl(16, 16, 0.1, 0x9a9488, 0, -0.02, 2, { n: 40 });
            for (let i = 0; i < 6; i++) { const t = i / 6 * PI * 2 + 0.5; k.box(2.2, 0.12, 0.5, WOOD, Math.cos(t) * 12, 0.5, 2 + Math.sin(t) * 12, { ry: -t + PI / 2 }); }
        },
        cafe(k) {
            k.cyl(6.4, 6.8, 3.6, 0x2f4f52, -1, -0.2, -2, { n: 24 }); k.put(new T.CylinderGeometry(6.46, 6.46, 1.7, 24, 1, true), WARM, -1, 2, -2, { glow: 1 }); k.cyl(0.6, 8, 2.4, RED, -1, 3.4, -2, { n: 24 });
            [[-9, 4, RED], [-4, 6.5, 0xe0b23a], [2, 6.8, 0x4c8a55], [7, 4.5, 0x2f6f9f]].forEach(([x, z, color]) => { k.cyl(0.7, 0.7, 0.08, 0xeceae2, x, 0.85, z); k.cyl(0.05, 0.05, 2.4, STEEL, x, 0.1, z); k.cyl(0.05, 1.7, 0.6, color, x, 2.2, z, { n: 8 }); for (const s of [-1, 1]) k.box(0.45, 0.5, 0.45, WOOD, x + s * 1.1, 0.1, z); });
            sign(k, "CLOUD CAFÉ", 6.5, -1, 3.5, 5.6);
        },
        cable(k) {
            // Open at the sides. Local x is across the cables (the line waits at x = 4.75, people get out at -4.75), +z is the road.
            const TEAL = 0x3f6f78, CREAM = 0xf1ece0;
            k.box(13.2, 1.6, 15, CONCRETE, 0, -1.45, -2);
            for (const s of [-1, 1]) {
                for (const z of [-8.9, -3.9, 5]) k.box(0.4, 6.3, 0.4, TEAL, s * 6.2, 0.1, z);
                for (const [a, b] of s > 0 ? [[-9.2, -3.9], [0.1, 5.2]] : [[-9.2, -6.6], [-2, 5.2]]) { for (const h of [0.75, 1.15]) k.box(0.07, 0.07, b - a, STEEL, s * 3.85, h, (a + b) / 2); for (let z = a; z <= b + 0.01; z += (b - a) / 3) k.box(0.1, 1.1, 0.1, STEEL, s * 3.85, 0.15, z); }
                k.box(2.4, 0.07, 0.07, STEEL, s * 5, 1.15, -9.2); k.box(2.4, 0.07, 0.07, STEEL, s * 5, 0.75, -9.2);
                k.box(0.07, 0.07, 14.2, STEEL, s * 6.4, 1.15, -2.1); k.box(0.07, 0.07, 14.2, STEEL, s * 6.4, 0.75, -2.1);
                k.box(0.2, 0.03, 3.8, 0xe8b93a, s * 3.85, 0.14, s > 0 ? -1.9 : -4.3);
            }
            for (const h of [0.75, 1.15]) k.box(7.7, 0.07, 0.07, STEEL, 0, h, 5.2);
            for (let i = 0; i < 5; i++) k.box(0.7, 0.03, 0.12, 0xe8b93a, 4.75, 0.14, -0.7 + i * 1.05);
            k.box(14.4, 0.45, 16.4, CREAM, 0, 6.4, -2); k.box(14.6, 0.5, 0.2, RED, 0, 6.4, 6.25); for (const s of [-1, 1]) k.box(0.5, 0.1, 12, WARM, s * 4.8, 6.3, -2, { glow: 1 });
            sign(k, "CABLE CAR", 7, 0, 7.6, 6.4);
        },
        view(k) {
            k.box(15, 0.35, 13, WOOD, 0, -0.2, -2); for (let x = -7; x <= 7; x += 3.5) k.bar([x, -0.2, -8], [x, -7, -2], 0.22, DARKWOOD);
            for (const [a, b] of [[[-7.4, -8.4], [7.4, -8.4]], [[-7.4, -8.4], [-7.4, 4]], [[7.4, -8.4], [7.4, 4]]]) {
                for (const h of [0.55, 1.1]) k.bar([a[0], h, a[1]], [b[0], h, b[1]], 0.06, STEEL);
                for (let i = 0; i <= 6; i++) k.box(0.1, 1.1, 0.1, STEEL, lerp(a[0], b[0], i / 6), 0.1, lerp(a[1], b[1], i / 6));
            }
            for (const x of [-5.4, 5.4]) { k.cyl(0.09, 0.16, 1.15, DARK, x, 0.1, -7.3); k.cyl(0.17, 0.24, 0.8, 0x3a7a8a, x, 1.4, -7.4, { rx: -PI / 2 - 0.12 }); }
            k.cyl(0.07, 0.09, 7, 0xeceae2, -7.4, 0.1, 4.6); k.box(2.6, 1.4, 0.06, RED, -6.1, 5.6, 4.6); k.ball(0.16, 0xd9a23a, -7.4, 7.2, 4.6);
            sign(k, "SUMMIT  96 m", 4.6, 5.2, 1.9, 4.2, true);
        }
    };
    /** A pitched roof. `front` turns the gable towards the road. */
    function gable(k, w, h, d, color, x, y, z, front) {
        const [a, b] = front ? [w, d] : [d, w], s = new T.Shape(), fill = new T.Shape(), ry = front ? 0 : PI / 2;
        s.moveTo(-a / 2, 0); s.lineTo(0, h); s.lineTo(a / 2, 0); s.lineTo(a / 2 - 0.5, -0.35); s.lineTo(0, h - 0.6); s.lineTo(-a / 2 + 0.5, -0.35);
        fill.moveTo(-a / 2 + 1.4, 0); fill.lineTo(0, h - 0.9); fill.lineTo(a / 2 - 1.4, 0);
        k.put(new T.ExtrudeGeometry(s, { depth: b, bevelEnabled: false }).translate(0, 0, -b / 2), color, x, y, z, { ry });
        k.put(new T.ExtrudeGeometry(fill, { depth: b - 2.6, bevelEnabled: false }).translate(0, 0, -(b - 2.6) / 2), 0x6e4a2c, x, y, z, { ry });
    }
    const signs = [];
    function sign(k, words, w, x, y, z, posts) {
        signs.push({ words, w, m: new T.Matrix4().copy(k.place).multiply(new T.Matrix4().makeTranslation(x, y, z)) });
        k.box(w + 0.16, w / 7 + 0.16, 0.1, DARKWOOD, x, y - w / 14 - 0.08, z);   // a solid board, with the words on both sides
        if (posts) for (const s of [-1, 1]) k.box(0.12, y + 0.2, 0.12, DARKWOOD, x + s * w * 0.42, 0, z - 0.08);
    }

    NR.Mountain = class extends T.Group {
        constructor(city, scape) {
            super();
            this.city = city; this.rand = NR.rng(23);
            [this.climb, this.loop] = city.roads;
            this.night = { value: 0 };
            this.mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: T.DoubleSide });
            this.mat.onBeforeCompile = s => { s.uniforms.night = this.night; s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float night;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.8,.55)*night*.16;"); };
            this.glowMat = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
            this.rock(); this.road(scape); this.tunnel(); this.cableCar(); this.station(); this.forest();
            const { x, y } = city.station.find(q => q.id === "view"), r = NR.rng(6);
            /** People who only stand about at the viewpoint. cityview.js draws them with the crowd. */
            this.tourists = Array.from({ length: 9 }, (_, i) => ({ px: x - 6.2 + (i % 3) * 1.1 + r() * 0.6, py: y - 6 + i * 1.4, a: PI + r.range(-0.5, 0.5), near: i === 3 }));
        }
        put(k, parent = this, mat = this.mat) {
            for (const [list, m] of [[k.solid, mat], [k.shine, this.glowMat]]) if (list.length) { const o = new T.Mesh(T.mergeGeometries(list), m); if (m === mat) o.castShadow = o.receiveShadow = true; parent.add(o); }
            return parent;
        }

        rock() {
            const b = this.city.hillBox, S = 5.5, ends = [this.city.tunnel.x0, this.city.tunnel.x1], xs = [], ny = Math.ceil((b.y1 - b.y0) / S), idx = [], H = (i, j) => pos[(j * (nx + 1) + i) * 3 + 1];
            // The ground falls away sharply at each end of the tunnel, inside the thickness of the stone front, so the grid gets two extra columns there.
            for (let x = b.x0; x < b.x1 + S; x += S) if (ends.every(e => Math.abs(x - e) > 1.8)) xs.push(x);
            for (const e of ends) xs.push(e - 0.9, e + 0.9); xs.sort((p, q) => p - q);
            const nx = xs.length - 1, pos = new Float32Array((nx + 1) * (ny + 1) * 3);
            for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = xs[i], y = b.y0 + j * S; pos.set([x, this.city.terrain(x, y), y], (j * (nx + 1) + i) * 3); }
            for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, c = a + nx + 1; if (Math.max(H(i, j), H(i + 1, j), H(i, j + 1), H(i + 1, j + 1)) < -3) continue; idx.push(a, c, a + 1, a + 1, c, c + 1); }
            const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
            const t = this.city.tunnel, h0 = this.city.ground(t.x0, t.y), h1 = this.city.ground(t.x1, t.y), mat = new T.MeshStandardMaterial({ roughness: 0.96 });
            // Grass where it is flat, rock where it is steep, snow near the peak. The tunnel is simply left out.
            mat.onBeforeCompile = s => {
                s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vP,vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvP=position; vW=normal;");
                s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vP,vW;
                    float rh(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
                    float rn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(rh(i),rh(i+vec2(1,0)),f.x),mix(rh(i+vec2(0,1)),rh(i+1.),f.x),f.y); }`)
                    .replace("#include <color_fragment>", `#include <color_fragment>
                    if(vP.x>${(t.x0 - 1).toFixed(1)}&&vP.x<${(t.x1 + 1).toFixed(1)}&&abs(vP.z-${t.y.toFixed(2)})<6.3&&vP.y<7.6+mix(${h0.toFixed(2)},${h1.toFixed(2)},(vP.x-${t.x0.toFixed(1)})/${(t.x1 - t.x0).toFixed(1)})) discard;
                    float n1=rn(vP.xz*.09), n2=rn(vP.xz*.55), n3=rn(vec2(vP.x+vP.z,vP.y*3.)*.35), up=normalize(vW).y;
                    vec3 grass=mix(vec3(.10,.145,.055),vec3(.2,.215,.085),n1)*(.75+.5*n2), stone=mix(vec3(.2,.19,.175),vec3(.36,.34,.31),n3)*(.7+.5*n2);
                    float bare=smoothstep(.86,.72,up+(n1-.5)*.12); bare=max(bare,smoothstep(118.,140.,vP.y+n1*16.));
                    diffuseColor.rgb=mix(grass,stone,bare); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.3,.27,.2),smoothstep(3.,.4,vP.y)*.6);
                    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82,.86,.92),smoothstep(136.,156.,vP.y+n1*22.)*smoothstep(.5,.68,up+n2*.1));`);
                s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLit;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLit=position;");
                NR.Lumen.paint(s, "normalize(vW)");
            };
            const m = new T.Mesh(g, mat); m.receiveShadow = true; m.userData.land = true; this.add(m);
        }

        /** Points of a road between two distances. */
        line(road, from, to) { return road.pts.filter(p => p.s >= from && p.s <= to).map(p => ({ x: p.x, y: p.y, a: p.a, h: p.h })); }

        road(scape) {
            const C = this.climb, L = this.loop, end = C.pts[C.pts.length - 1].s, lap = L.pts[L.pts.length - 1].s, [IN, OUT] = C.tunnel, road = [], white = [], yellow = [], walk = [], k = new NR.Kit(), top = this.city.summit;
            road.push(NR.sweep(this.line(C, 6, end - 6), [[-C.half, 0], [C.half, 0]]), NR.sweep(this.line(L, 6, lap - 6), [[-L.half, 0], [L.half, 0]]));
            const patch = new T.PlaneGeometry(14.6, 14.6).rotateX(-PI / 2).translate(top.x, top.h + 0.004, top.y); patch.attributes.uv.array.forEach((v, i, a) => { a[i] = v * 2; }); road.push(patch);
            k.put(NR.sweep(this.line(C, 14, end - 6), [[-C.wall - 0.6, -0.5], [-C.half, -0.03], [C.half, -0.03], [C.wall + 0.6, -0.5]]), 0x6a6458);
            const strip = (list, pts, o, w) => list.push(NR.sweep(pts, [[o - w / 2, 0.035], [o + w / 2, 0.035]]));
            for (const o of [-0.14, 0.14]) { strip(yellow, this.line(C, 14, end - 13), o, 0.11); strip(yellow, this.line(L, 12, lap - 12), o, 0.11); }
            for (const o of [-C.half + 0.25, C.half - 0.25]) strip(white, this.line(C, 12, end - 10), o, 0.12);
            for (const s of [-1, 1]) walk.push(NR.sweep(this.line(L, 12, lap - 12), s > 0 ? [[7, 0], [7, 0.14], [10.4, 0.14], [10.4, -0.5]] : [[-10.4, -0.5], [-10.4, 0.14], [-7, 0.14], [-7, 0]], 6));
            for (const [list, m] of [[road, scape.sweepMat], [walk, scape.paveMat], [white, scape.lineMat], [yellow, scape.yellowMat]]) { const o = new T.Mesh(T.mergeGeometries(list), m); o.receiveShadow = true; this.add(o); }
            // Crash barriers with a reflector on every other post: red on the right, white on the left.
            for (const [a, b] of [[12, IN - 0.8], [OUT + 0.8, end - 10.8]]) for (const s of [-1, 1]) {
                const pts = this.line(C, a, b), o = s * (C.wall - 0.15);
                k.put(NR.sweep(pts, [[o, 0.42], [o - s * 0.06, 0.52], [o, 0.6], [o - s * 0.06, 0.68], [o, 0.78]]), STEEL);
                pts.forEach((p, i) => {
                    if (i % 2) return;
                    const at = q => [p.x - Math.sin(p.a) * q, p.y + Math.cos(p.a) * q], [x, y] = at(o + s * 0.08), [u, v] = at(o - s * 0.1);
                    k.box(0.12, 1.1, 0.12, DARK, x, p.h - 0.35, y); if (i % 4 === 0) k.box(0.13, 0.13, 0.13, s > 0 ? 0xff4020 : 0xf4f4e0, u, p.h + 0.78, v, { glow: 1 });
                });
            }
            // A wooden fence along both sides of the hilltop loop, and bollards where people walk through.
            this.posts = [];
            const plank = (a, b) => { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4)); for (let i = 0; i < n; i++) { const p = [lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n)], q = [lerp(a[0], b[0], (i + 1) / n), lerp(a[1], b[1], (i + 1) / n)], open = this.city.station.some(t => t.id !== "chalets" && Math.hypot(t.x - p[0], t.y - p[1]) < (t.size > 20 ? 25 : 13)); if (open) { for (const u of [0, 0.5]) this.posts.push([lerp(p[0], q[0], u), lerp(p[1], q[1], u), top.h]); continue; } k.box(0.14, 1.15, 0.14, DARKWOOD, p[0], top.h, p[1]); for (const u of [0.5, 0.95]) k.bar([p[0], top.h + u, p[1]], [q[0], top.h + u, q[1]], 0.05, WOOD, 4); } };
            for (const s of [-1, 1]) {
                let was = null;
                this.line(L, 0, lap).forEach((p, i) => {
                    if (i % 2) return;
                    const x = p.x - Math.sin(p.a) * 10.8 * s, y = p.y + Math.cos(p.a) * 10.8 * s, q = this.city.roadAt(x, y, L), c = this.city.roadAt(x, y, C), off = Math.max(Math.abs(x - top.x), Math.abs(y - top.y)) < 10.7 || Math.abs(q.d) < 10.5 || c && Math.abs(c.d) < C.wall + 0.5 && !c.past;
                    if (!off && was) plank(was, [x, y]);
                    was = off ? null : [x, y];
                });
            }
            for (const s of [-1, 1]) plank([top.x + s * 10.8, top.y + 10.8], [top.x + s * 6.1, top.y + 10.8]);
            plank([top.x - 10.8, top.y + 10.8], [top.x - 10.8, top.y]);
            this.put(k);
            const spots = []; for (const p of L.pts) if (p.s > 14 && p.s < lap - 14 && Math.round(p.s / 2) % 13 === 0) spots.push([p.x - Math.sin(p.a) * 7.9, p.y + Math.cos(p.a) * 7.9, p.a, p.h]);
            this.lampSet = NR.lampMeshes(this, spots);
        }

        tunnel() {
            const t = this.city.tunnel, pts = this.line(this.climb, this.climb.tunnel[0] - 1, this.climb.tunnel[1] + 1), k = new NR.Kit(), inside = new NR.Kit();
            const arch = [[-6.2, -0.2], [-6.2, 4], [-5.2, 5.6], [-3, 6.8], [0, 7.2], [3, 6.8], [5.2, 5.6], [6.2, 4], [6.2, -0.2]];
            inside.put(NR.sweep(pts, arch), 0x4c4a46);
            for (const s of [-1, 1]) { inside.put(NR.sweep(pts, [[s * 6.14, 0.9], [s * 6.14, 2.3]]), 0x9a927e); inside.put(NR.sweep(pts, [[s * 6.2, 0.3], [s * 5.3, 0.3], [s * 5.3, 0]]), CONCRETE); }
            pts.forEach((p, i) => {
                if (i % 4 === 2) for (const s of [-1, 1]) k.box(1.7, 0.1, 0.3, 0xffd9a0, p.x, p.h + 6.3, p.y + s * 3.4, { glow: 1 });
                if (i % 6 === 0) for (const s of [-1, 1]) k.box(0.2, 0.2, 0.1, s > 0 ? 0xff4020 : 0x60ff90, p.x, p.h + 0.6, p.y + s * 6.1, { glow: 1 });
            });
            for (const [x, s, words] of [[t.x0, 1, "SUMMIT TUNNEL"], [t.x1, -1, "CITY"]]) {
                const h = this.city.ground(x, t.y), f = new T.Shape(), hole = new T.Path();
                f.moveTo(-17, -1.5); f.lineTo(-16, 6); f.lineTo(-9, 11.5); f.lineTo(9, 11.5); f.lineTo(16, 6); f.lineTo(17, -1.5);
                hole.moveTo(-6.15, -1.4); for (const [a, b] of arch.slice(1, -1)) hole.lineTo(a, b); hole.lineTo(6.15, -1.4); f.holes.push(hole);
                k.put(new T.ExtrudeGeometry(f, { depth: 2.4, bevelEnabled: false }).translate(0, 0, -1.2).rotateY(PI / 2), CONCRETE, x, h, t.y);
                for (let i = 0; i < arch.length - 1; i++) { const q = arch[i], o = arch[i + 1]; k.bar([x - s * 1.25, h + q[1], t.y + q[0]], [x - s * 1.25, h + o[1], t.y + o[0]], 0.28, STONE, 5); }
                signs.push({ words, w: s > 0 ? 9 : 4, m: new T.Matrix4().makeRotationY(-s * PI / 2).setPosition(x - s * 1.35, h + 9.2, t.y) });
            }
            // Lit by its own lamps, not by the sky: a pool of warm light under each pair.
            const lit = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), lamp = pts[2].x, gap = pts[6].x - lamp;
            lit.onBeforeCompile = s => {
                s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vIn;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvIn=position;");
                s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vIn;").replace("#include <opaque_fragment>", `float pool=.5+.5*cos((vIn.x-${lamp.toFixed(2)})*${(PI * 2 / gap).toFixed(4)});
                    outgoingLight=outgoingLight*.3+diffuseColor.rgb*vec3(1.,.74,.42)*(.16+.5*pool*pool);
                    #include <opaque_fragment>`);
            };
            this.put(inside, this, lit); this.put(k);
        }

        station() {
            for (const q of this.city.station) { const k = new NR.Kit(new T.Matrix4().makeRotationY(q.turn * PI / 2).setPosition(q.x, this.city.summit.h, q.y)); BUILD[q.id](k); this.put(k); }
            const tex = NR.canvasTex(1024, 1024, g => signs.forEach((s, i) => { g.fillStyle = "#17323a"; g.fillRect(0, i * 128, 1024, 124); g.strokeStyle = g.fillStyle = "#fff6e0"; g.lineWidth = 6; g.strokeRect(8, i * 128 + 8, 1008, 108); g.font = "700 84px Bahnschrift, 'Arial Narrow', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(s.words, 512, i * 128 + 66, 960); }));
            const geos = signs.flatMap((s, i) => { const g = new T.PlaneGeometry(s.w, s.w / 7), uv = g.attributes.uv; for (let j = 0; j < 4; j++) uv.setY(j, 1 - (i + (1 - uv.getY(j)) * 0.968) / 8); g.translate(0, 0, 0.07); return [g.clone().rotateY(PI).applyMatrix4(s.m), g.applyMatrix4(s.m)]; });
            this.signMat = new T.MeshBasicMaterial({ map: tex }); this.add(new T.Mesh(T.mergeGeometries(geos), this.signMat)); signs.length = 0;
        }

        cableCar() { this.add(this.cable = new NR.Cableway(this.city, this, sign)); }

        forest() {
            const r = this.rand, b = this.city.hillBox, pines = [], rocks = [], c = this.city, t = c.tunnel, v = c.station.find(q => q.id === "view"), way = c.cableway();
            for (let i = 0; i < 5200 && pines.length < 1250; i++) {
                const x = r.range(b.x0 + 8, b.x1 - 60), y = r.range(b.y0 + 20, b.y1 - 20), h = c.terrain(x, y), q = c.roadAt(x, y);
                if (h < 1.2 || h > 138) continue;
                if (q && Math.abs(q.d) < q.road.wall + 3.5 && !c.inTunnel(x, y)) continue;
                if (Math.abs(y - t.y) < 18 && (Math.abs(x - t.x0) < 16 || Math.abs(x - t.x1) < 16) || c.station.some(s => Math.hypot(s.x - x, s.y - y) < s.size + 6 || s.id === "chalets" && Math.abs(s.x - x) < 42 && Math.abs(s.y - y) < 12)) continue;
                if (x < v.x && x > v.x - 45 && Math.abs(y - v.y) < 38 && h > 55) continue;   // nothing in front of the viewpoint
                if (Math.abs(y - way.q.y) < 8 && x < way.q.x && h + 16 > way.height(x)) continue;   // nor in the way of the cable car
                const steep = Math.hypot(c.terrain(x + 3, y) - h, c.terrain(x, y + 3) - h) / 3;
                if (steep < 0.95 && r() < 0.9) pines.push([x, h - 0.3, y, r.range(0.75, 1.5), r() * 6]); else if (rocks.length < 260) rocks.push([x, h, y, r.range(0.6, 2.6), r() * 6]);
            }
            this.pines = pines;
            const { instanced, setInstance } = NR.Models, cone = (rad, h, y) => new T.ConeGeometry(rad, h, 7, 1).translate(0, y, 0), col = new T.Color();
            const leaf = new T.MeshStandardMaterial({ roughness: 0.95, flatShading: true });
            leaf.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vLit;").replace("#include <project_vertex>", "#include <project_vertex>\nvLit=(instanceMatrix*vec4(transformed,1.)).xyz;"); NR.Lumen.paint(s, "normalize(cross(dFdx(vLit),dFdy(vLit)))"); };
            const tree = instanced(T.mergeGeometries([cone(2.1, 4, 3.4), cone(1.65, 3.6, 5.6), cone(1.1, 3.2, 7.6)]), leaf, pines.length);
            const trunk = instanced(new T.CylinderGeometry(0.2, 0.3, 2, 5).translate(0, 0.9, 0), new T.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 1 }), pines.length);
            const stone = instanced(new T.DodecahedronGeometry(1, 0).scale(1.3, 0.8, 1), new T.MeshStandardMaterial({ color: 0x77726a, roughness: 1, flatShading: true }), rocks.length);
            pines.forEach((p, i) => { setInstance(tree, i, p[0], p[2], p[4], p[3], p[1]); setInstance(trunk, i, p[0], p[2], p[4], p[3], p[1]); tree.setColorAt(i, col.setHSL(0.34 + r() * 0.07, 0.34, 0.1 + r() * 0.07)); });
            rocks.forEach((p, i) => setInstance(stone, i, p[0], p[2], p[4], p[3], p[1]));
            tree.count = trunk.count = pines.length; stone.count = rocks.length; tree.castShadow = true; NR.sift(tree); NR.sift(trunk, 260); NR.sift(stone, 700); this.add(tree, trunk, stone);
        }

        light(lamps, wet) { this.lampSet(lamps, wet); this.night.value = lamps; this.glowMat.color.setScalar(0.5 + lamps * 1.2); this.signMat.color.setScalar(0.6 + lamps * 0.7); this.mat.roughness = wet ? 0.45 : 0.8; }
    };
})();

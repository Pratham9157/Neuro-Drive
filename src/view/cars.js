/**
 * Car models, built in code. Forward is +X, up is +Y, the driver's right is +Z.
 * Simulation (x, y, angle) maps to scene (x, 0, y) with rotation.y = -angle.
 */
(function () {
    const T = THREE;

    /** Extrude a side profile to a given width, narrowing towards the roof. */
    function slab(points, width, bevel, taperFrom, taper) {
        const shape = new T.Shape(points.map(p => new T.Vector2(p[0], p[1])));
        const g = new T.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel * 0.7, bevelThickness: bevel, bevelSegments: 2, steps: 1 });
        g.translate(0, 0, -(width - bevel * 2) / 2);
        const p = g.attributes.position;
        if (taper) for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > taperFrom) p.setZ(i, p.getZ(i) * (1 - (y - taperFrom) * taper)); }
        g.deleteAttribute("uv");
        g.computeVertexNormals();
        return g;
    }
    function box(w, h, d, x, y, z) { const g = new T.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed(); g.deleteAttribute("uv"); return g; }
    function wheel(x, z, r, w) { const g = new T.CylinderGeometry(r, r, w, 18).rotateX(Math.PI / 2).translate(x, r, z).toNonIndexed(); g.deleteAttribute("uv"); return g; }
    const merge = list => T.mergeGeometries(list);
    const pair = (w, h, d, x, y, z) => [box(w, h, d, x, y, z), box(w, h, d, x, y, -z)];

    const MODELS = {
        racer() {
            const body = merge([
                slab([[-2.2, 0.42], [-2.28, 0.72], [-2.1, 0.94], [-1.2, 0.98], [0.75, 0.86], [1.85, 0.66], [2.25, 0.48], [2.22, 0.24], [-2.1, 0.36]], 1.8, 0.12, 0.7, 0.22),
                box(0.42, 0.05, 1.8, -2.12, 1.24, 0), ...pair(0.3, 0.26, 0.05, -2.08, 1.1, 0.62)
            ]);
            const glass = slab([[-1.65, 0.93], [-0.75, 1.27], [0.15, 1.29], [1.05, 0.83]], 1.5, 0.08, 0.9, 0.42);
            const dark = merge([wheel(1.38, 0.88, 0.37, 0.28), wheel(1.38, -0.88, 0.37, 0.28), wheel(-1.36, 0.88, 0.4, 0.34), wheel(-1.36, -0.88, 0.4, 0.34), box(0.5, 0.07, 1.86, 2.1, 0.17, 0), box(3.2, 0.1, 1.94, 0, 0.2, 0)]);
            return { body, glass, dark, head: merge(pair(0.16, 0.09, 0.42, 2.13, 0.58, 0.62)), tail: merge([box(0.06, 0.07, 1.6, -2.3, 0.78, 0)]), length: 4.5 };
        },
        hatch() {
            return {
                body: slab([[-2.1, 0.32], [-2.2, 0.95], [-1.9, 1.02], [1.0, 0.95], [2.0, 0.78], [2.22, 0.5], [2.15, 0.26], [-2.05, 0.24]], 1.9, 0.12, 0.8, 0.12),
                glass: slab([[-2.0, 0.98], [-1.65, 1.46], [0.25, 1.48], [1.15, 0.94]], 1.62, 0.08, 1.0, 0.3),
                dark: merge([wheel(1.35, 0.84, 0.34, 0.24), wheel(1.35, -0.84, 0.34, 0.24), wheel(-1.35, 0.84, 0.34, 0.24), wheel(-1.35, -0.84, 0.34, 0.24), box(3.6, 0.12, 1.8, 0, 0.26, 0)]),
                head: merge(pair(0.1, 0.14, 0.34, 2.16, 0.7, 0.66)), tail: merge(pair(0.08, 0.22, 0.24, -2.18, 0.88, 0.74)), length: 4.5
            };
        },
        suv() {
            return {
                body: slab([[-2.45, 0.42], [-2.55, 1.15], [-2.3, 1.22], [1.15, 1.15], [2.35, 1.0], [2.56, 0.65], [2.5, 0.36], [-2.4, 0.34]], 2.06, 0.12, 1.0, 0.1),
                glass: slab([[-2.35, 1.18], [-2.15, 1.76], [0.35, 1.78], [1.25, 1.12]], 1.8, 0.08, 1.2, 0.2),
                dark: merge([wheel(1.6, 0.92, 0.41, 0.28), wheel(1.6, -0.92, 0.41, 0.28), wheel(-1.6, 0.92, 0.41, 0.28), wheel(-1.6, -0.92, 0.41, 0.28), box(4.4, 0.14, 1.96, 0, 0.36, 0)]),
                head: merge(pair(0.1, 0.12, 0.4, 2.5, 0.88, 0.7)), tail: merge(pair(0.08, 0.44, 0.16, -2.54, 1.0, 0.86)), length: 5.2
            };
        },
        truck() {
            return {
                body: merge([box(6.9, 2.7, 2.46, -1.25, 1.95, 0), slab([[2.5, 0.5], [2.5, 2.6], [3.7, 2.6], [4.5, 1.5], [4.7, 0.9], [4.7, 0.45]], 2.4, 0.1, 9, 0)]),
                glass: slab([[3.2, 1.6], [3.2, 2.35], [3.78, 2.35], [4.35, 1.6]], 2.46, 0.04, 9, 0),
                dark: merge([3.6, -1.9, -3.4].flatMap(x => [wheel(x, 1.0, 0.5, 0.4), wheel(x, -1.0, 0.5, 0.4)]).concat(box(9.0, 0.3, 1.9, 0, 0.62, 0))),
                head: merge(pair(0.1, 0.18, 0.4, 4.72, 0.85, 0.85)), tail: merge(pair(0.08, 0.3, 0.3, -4.74, 0.78, 0.95)), length: 9.5
            };
        }
    };

    const glassMat = new T.MeshStandardMaterial({ color: 0x0a1016, metalness: 0.9, roughness: 0.08, envMapIntensity: 1.4 });
    const darkMat = new T.MeshStandardMaterial({ color: 0x101214, metalness: 0.2, roughness: 0.75 });
    const headMat = new T.MeshBasicMaterial({ color: new T.Color(3.2, 3.0, 2.5) });
    const tailMat = new T.MeshBasicMaterial({ color: new T.Color(1.5, 0.05, 0.04) });

    /** A single detailed car, used for the leader, rivals and the player. */
    class HeroCar extends T.Group {
        constructor(color) {
            super();
            const m = HeroCar.model = HeroCar.model || MODELS.racer();
            this.paint = new T.MeshPhysicalMaterial({ color, metalness: 0.45, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 });
            this.brake = tailMat.clone();
            this.pose = new T.Group();                             // leans and squats, so the lights move with it
            for (const [geo, mat] of [[m.body, this.paint], [m.glass, glassMat], [m.head, headMat], [m.tail, this.brake]]) this.pose.add(new T.Mesh(geo, mat));
            this.wheels = new T.Mesh(m.dark, darkMat);
            this.add(this.pose, this.wheels); this.rotation.order = "YZX";   // so that a car can roll about its own length
            this.traverse(o => { if (o.isMesh && o.material !== headMat) o.castShadow = true; });
            this.roll = 0; this.pitch = 0;
        }
        /** h and slope: height of the road and how steeply it climbs ahead. Both are 0 except on bridges and the mountain. */
        place(x, y, a, c = {}, dt = 0.016, h = 0, slope = 0) {
            this.position.set(x, h, y); this.rotation.set(0, -a, slope);
            const k = Math.min(1, dt * 8);
            this.roll += (NR.clamp((c.yaw || 0) * (c.vf || 0) * 0.0035, -0.06, 0.06) - this.roll) * k;
            this.pitch += (NR.clamp(-(c.throttle || 0) * 0.018, -0.02, 0.03) - this.pitch) * k;
            this.pose.rotation.set(-this.roll, 0, -this.pitch);
            const braking = (c.throttle || 0) < -0.1;
            this.brake.color.setRGB(braking ? 7 : 1.5, braking ? 0.2 : 0.05, braking ? 0.12 : 0.04);
        }
    }

    const m4 = new Float32Array(16), LEVEL = { h: 0, p: 0 };
    /** Writes a turned (and, on a slope, tilted) transform straight into an instance buffer; far cheaper than building matrices. */
    function setInstance(mesh, i, x, y, a, scale = 1, height = 0, slope = 0) {
        const c = Math.cos(a) * scale, s = Math.sin(a) * scale, u = slope ? Math.cos(slope) : 1, v = slope ? Math.sin(slope) : 0;
        m4[0] = c * u; m4[1] = v * scale; m4[2] = s * u; m4[3] = 0; m4[4] = -c * v; m4[5] = scale * u; m4[6] = -s * v; m4[7] = 0;
        m4[8] = -s; m4[9] = 0; m4[10] = c; m4[11] = 0; m4[12] = x; m4[13] = height; m4[14] = y; m4[15] = 1;
        if (mesh.full) { mesh.full.set(m4, i * 16); mesh.sieve.stale = true; } else mesh.instanceMatrix.array.set(m4, i * 16);   // see sift.js
    }
    /** The same for a car that has been rolled by `roll` about its length. Its middle is b above its wheels and has come up by `rise`. Returns the matrix. */
    function setRolled(mesh, i, x, y, a, height, slope, { roll, rise, b }) {
        const c = Math.cos(a), s = Math.sin(a), u = Math.cos(slope), v = Math.sin(slope), k = Math.cos(roll), q = Math.sin(roll), Y = [-c * v, u, -s * v], Z = [-s, 0, c], up = Y.map((n, j) => k * n + q * Z[j]), side = Z.map((n, j) => k * n - q * Y[j]);
        m4.set([c * u, v, s * u, 0, ...up, 0, ...side, 0, x - b * up[0], height + b + rise - b * up[1], y - b * up[2], 1]);
        if (mesh.full) { mesh.full.set(m4, i * 16); mesh.sieve.stale = true; } else mesh.instanceMatrix.array.set(m4, i * 16); return m4;
    }
    function instanced(geo, mat, max) {
        const m = new T.InstancedMesh(geo, mat, max);
        m.frustumCulled = false; m.count = 0;
        m.instanceMatrix.setUsage(T.DynamicDrawUsage);
        return m;
    }

    /** Highway traffic: three vehicle types, drawn as instances. */
    class TrafficView extends T.Group {
        constructor(max = 420) {
            super();
            const paint = this.colours = [0xb8bec2, 0x2c4a63, 0x7b2d26, 0x30363a, 0xd9d4c7, 0x4d5b46, 0x8a8f94].map(c => new T.Color(c));
            this.kinds = ["hatch", "suv", "truck"].map(name => {
                const g = MODELS[name](), bodyMat = new T.MeshStandardMaterial({ metalness: 0.35, roughness: 0.4 });
                const parts = [instanced(g.body, bodyMat, max), instanced(g.glass, glassMat, max), instanced(g.dark, darkMat, max), instanced(g.head, headMat, max), instanced(g.tail, tailMat, max)];
                parts[0].castShadow = true;
                for (let i = 0; i < max; i++) parts[0].setColorAt(i, paint[(i * 5 + name.length) % paint.length]);
                for (const [i, far] of [420, 420, 130, 600, 600].entries()) NR.sift(parts[i], far);
                this.add(...parts);
                return parts;
            });
            this.blink = instanced(new T.BoxGeometry(0.2, 0.16, 0.3), new T.MeshBasicMaterial({ color: new T.Color(4, 1.6, 0.1) }), max * 2);
            this.add(this.blink);
            this.max = max; this.tint = new Map();
        }
        /** The colour of the i-th car of a kind, and how to give one another colour. */
        colourOf(kind, i) { return this.colours[(i * 5 + ["hatch", "suv", "truck"][kind].length) % this.colours.length]; }
        /** data: x, y, angle, type, signal per car. lift(x, y, a) gives the road's height h and slope p there. loose: by car number, the ones off their wheels, see setRolled; they flash on both sides, and may bring their own `colour`. */
        update(data, time, lift, loose) {
            const n = [0, 0, 0], len = [2.15, 2.5, 4.6], wid = [0.85, 0.95, 1.15];
            let b = 0;
            const on = time % 0.8 < 0.45, spots = [];
            for (let o = 0; o < data.length; o += 5) {
                const k = data[o + 3], i = n[k]++, x = data[o], y = data[o + 1], a = data[o + 2], sig = data[o + 4], { h, p: tilt } = lift ? lift(x, y, a) : LEVEL;
                const w = loose && loose.get(o / 5);
                if (w) {
                    let M; for (const p of this.kinds[k]) M = setRolled(p, i, x, y, a, h, tilt, w);
                    if (w.colour) { this.tint.set(k * 1000 + i, 2); this.kinds[k][0].setColorAt(i, w.colour); this.kinds[k][0].instanceColor.needsUpdate = true; }
                    if (on && w.flash) for (const e of [len[k], -len[k]]) for (const z of [wid[k], -wid[k]]) { const q = M, X = q[0] * e + q[4] * 0.8 + q[8] * z + q[12], H = q[1] * e + q[5] * 0.8 + q[9] * z + q[13], V = q[2] * e + q[6] * 0.8 + q[10] * z + q[14]; spots.push([X, V, a, H]); }
                    continue;
                }
                for (const p of this.kinds[k]) setInstance(p, i, x, y, a, 1, h, tilt);
                if (sig && on) {
                    const c = Math.cos(a), s = Math.sin(a), z = wid[k] * sig;
                    for (const e of [len[k], -len[k]]) setInstance(this.blink, b++, x + c * e - s * z, y + s * e + c * z, a, 1, 0.8 + h + e * tilt);
                }
            }
            // Whoever has this place after a burnt car gets a clean coat again.
            for (const [j, left] of this.tint) if (left > 1) this.tint.set(j, 1); else { const k = Math.floor(j / 1000), i = j % 1000; this.kinds[k][0].setColorAt(i, this.colourOf(k, i)); this.kinds[k][0].instanceColor.needsUpdate = true; this.tint.delete(j); }
            for (const [x, y, a, h] of spots) setInstance(this.blink, b++, x, y, a, 1.25, h);
            this.kinds.forEach((parts, k) => parts.forEach(p => { p.count = n[k]; p.instanceMatrix.needsUpdate = true; }));
            this.blink.count = b; this.blink.instanceMatrix.needsUpdate = true;
        }
    }

    /** The rest of the population: translucent holograms tinted by species. */
    class GhostView extends T.Group {
        constructor(max = 400) {
            super();
            const m = MODELS.racer(), geo = merge([m.body, m.glass]);
            this.fade = new T.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(T.DynamicDrawUsage);
            this.tint = new T.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(T.DynamicDrawUsage);
            geo.setAttribute("fade", this.fade); geo.setAttribute("tint", this.tint);
            this.mat = new T.ShaderMaterial({
                transparent: true, depthWrite: false,
                uniforms: { glow: { value: 1 } },
                vertexShader: `attribute float fade; attribute vec3 tint; varying vec3 vC; varying float vF; varying vec3 vN; varying vec3 vE; varying float vD;
                    void main(){ vec4 w = modelViewMatrix * instanceMatrix * vec4(position,1.); vC=tint; vF=fade;
                    vN=normalize(normalMatrix * mat3(instanceMatrix) * normal); vE=normalize(-w.xyz); vD=length(w.xyz); gl_Position=projectionMatrix*w; }`,
                fragmentShader: `varying vec3 vC; varying float vF; varying vec3 vN; varying vec3 vE; varying float vD; uniform float glow;
                    void main(){ float rim = pow(1.-abs(dot(normalize(vN),normalize(vE))), 1.6);
                    gl_FragColor = vec4(vC*(.75+rim*1.1)*glow, vF*(.10+rim*.5)*smoothstep(6.,17.,vD)); }`
            });
            this.mesh = instanced(geo, this.mat, max);
            this.add(this.mesh);
        }
        /** data: x, y, angle, steer, alive(1) or -secondsDead, species */
        update(data, skip, colorOf, scale = 1) {
            let n = 0;
            for (let o = 0, i = 0; o < data.length; o += 6, i++) {
                const life = data[o + 4] > 0 ? 1 : 1 + data[o + 4] / 1.4;
                if (i === skip || life <= 0) continue;
                setInstance(this.mesh, n, data[o], data[o + 1], data[o + 2], scale);
                const c = colorOf(data[o + 5]);
                this.fade.array[n] = life * 0.85;
                this.tint.array.set(data[o + 4] > 0 ? [c.r, c.g, c.b] : [0.5, 0.12, 0.08], n * 3);
                n++;
            }
            this.mesh.count = n;
            this.mesh.instanceMatrix.needsUpdate = this.fade.needsUpdate = this.tint.needsUpdate = true;
        }
    }

    NR.Models = { MODELS, HeroCar, TrafficView, GhostView, setInstance, instanced };
})();

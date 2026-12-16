/**
 * Points of light for what is too small to draw from far away: street lamps,
 * the lights of moving cars, and the streets of the suburbs. Close up they fade
 * out, because there the real lamps and headlights are drawn.
 */
(function () {
    const T = THREE, HEAD = [1, 0.9, 0.72], TAIL = [1, 0.12, 0.06], MAX = 400;

    function dots(n, U) {
        const g = new T.BufferGeometry();
        g.setAttribute("position", new T.BufferAttribute(new Float32Array(n * 3), 3).setUsage(T.DynamicDrawUsage)); g.setAttribute("tint", new T.BufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage));
        const p = new T.Points(g, new T.ShaderMaterial({
            transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: U,
            // tint.w: how wide the light is, in metres. Never smaller than a few pixels, or it would flicker.
            vertexShader: `attribute vec4 tint; uniform float power,high,haze; varying vec3 vC; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); float d=length(p.xyz), k=d*haze;
                vC=tint.rgb*power*smoothstep(70.,260.,d)*exp(-k*k); gl_Position=projectionMatrix*p; gl_PointSize=max(tint.w*projectionMatrix[1][1]*high*.5/max(1.,-p.z),high*.0042); }`,
            fragmentShader: `varying vec3 vC; void main(){ float r=length(gl_PointCoord-.5)*2.; if(r>1.) discard; float a=1.-r; gl_FragColor=vec4(vC*(a*a*.8+smoothstep(.45,.1,r)),1.); }`
        }));
        p.frustumCulled = false; p.renderOrder = 3; return p;
    }

    NR.FarLights = class extends T.Group {
        constructor(city, scape) {
            super();
            this.U = { power: { value: 1 }, high: { value: 900 }, haze: { value: 0.001 } };
            const list = [], r = NR.rng(91), B = city.bounds, V = city.river, M = city.hillBox, add = (x, h, y, c, w = 6) => list.push([x, h, y, ...c, w]);
            for (const [x, y, a, h] of [...scape.lampSet.spots, ...scape.hill.lampSet.spots]) add(x + Math.sin(a) * 2.6, h + 8.2, y - Math.cos(a) * 2.6, [1, 0.55, 0.2]);
            // Streets beyond the ring road: strings of lamps, where the far houses stand.
            const free = (x, y) => Math.max(B.x0 - x, B.y0 - y) > 30 && y < B.y1 + 10 && !(x > V.x0 - 25 && x < V.x1 + 75 && y > B.y0 - 150) && !(x > M.x0 - 30 && y > M.y0 - 20) && !(y < B.y0 - 100 && Math.abs(x - V.mid + 75) < 175);
            const street = (x, y, dx, dy, n) => { for (let i = 0; i < n; i++) { const u = x + dx * i, v = y + dy * i; if (free(u, v)) add(u, 8, v, r() < 0.12 ? [0.7, 0.85, 1] : [1, 0.55, 0.2], 7); } };
            for (let x = B.x0 - 500; x < B.x1 + 500; x += r.range(88, 120)) street(x, B.y0 - 540, 0, 27, 40);
            for (let y = B.y0 - 520; y < B.y1; y += r.range(88, 120)) street(B.x0 - 510, y, 27, 0, 66);
            const p = this.still = dots(list.length, this.U); list.forEach((q, i) => { p.geometry.attributes.position.setXYZ(i, q[0], q[1], q[2]); p.geometry.attributes.tint.setXYZW(i, q[3], q[4], q[5], q[6]); });
            this.moving = dots(MAX, this.U); this.add(p, this.moving);
        }
        /** data: x, y, angle, kind, signal of every car, as TrafficView takes it. */
        cars(data, ground) {
            const g = this.moving.geometry, P = g.attributes.position, C = g.attributes.tint, n = Math.min(MAX / 2, data.length / 5); if (!this.visible) return;
            for (let i = 0; i < n; i++) {
                const [x, y, a] = data.subarray(i * 5, i * 5 + 3), h = ground(x, y) + 0.9, u = Math.cos(a) * 2.4, v = Math.sin(a) * 2.4;
                P.setXYZ(i * 2, x + u, h, y + v); P.setXYZ(i * 2 + 1, x - u, h, y - v); C.setXYZW(i * 2, ...HEAD, 3); C.setXYZW(i * 2 + 1, ...TAIL, 2.4);
            }
            g.setDrawRange(0, n * 2); P.needsUpdate = C.needsUpdate = true;
        }
        light(lamps) { this.U.power.value = lamps * 1.9; this.visible = lamps > 0.05; }
        /** high: pixels from top to bottom. haze: density of the fog. */
        look(high, haze) { this.U.high.value = high; this.U.haze.value = haze; }
    };
})();

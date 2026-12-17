/**
 * A car on fire: flames, smoke, the glow on the road, the bits that fell off
 * it, and the water from the fire hoses. emergency.js says how hot it is.
 */
(function () {
    const T = THREE, FIRES = 4, TONGUES = 7, BITS = 16, DROPS = 70, JETS = 3, HIDE = new T.Matrix4().makeScale(0, 0, 0), m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), s = new T.Vector3();

    NR.Blaze = class extends T.Group {
        constructor(view) {
            super(); this.view = view;
            const g = new T.PlaneGeometry(1, 1).translate(0, 0.5, 0), r = NR.rng(21), n = FIRES * TONGUES, seed = new Float32Array(n * 2), at = this.at = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage);
            for (let i = 0; i < n; i++) seed.set([r() * 40, 0.75 + r() * 0.5], i * 2);
            const geo = new T.InstancedBufferGeometry(); geo.index = g.index; geo.setAttribute("position", g.attributes.position); geo.setAttribute("uv", g.attributes.uv); geo.setAttribute("at", at); geo.setAttribute("seed", new T.InstancedBufferAttribute(seed, 2)); geo.instanceCount = n;
            this.time = { value: 0 };
            // Each tongue is an upright card that turns to the camera. at: where it stands, and how big it is.
            this.flames = new T.Mesh(geo, new T.ShaderMaterial({
                transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { time: this.time },
                vertexShader: `attribute vec4 at; attribute vec2 seed; varying vec2 vU; varying float vS; void main(){ vU=uv; vS=seed.x; vec3 r=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0])+vec3(1e-5,0.,0.));
                    vec3 p=at.xyz+r*position.x*at.w*1.15*seed.y+vec3(0.,position.y*at.w*2.1*seed.y,0.); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
                fragmentShader: `varying vec2 vU; varying float vS; uniform float time; float h(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5); }
                    float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
                    void main(){ float y=vU.y, t=time+vS; float w=n(vec2(vU.x*3.+vS,y*2.6-t*2.3))*.65+n(vec2(vU.x*7.-vS,y*6.-t*4.1))*.35; float x=abs(vU.x-.5+(w-.5)*.42*y)*2.;
                    float f=(1.-smoothstep(0.,.95-y*.72,x))*(1.-smoothstep(.15,1.,y+(.55-w)*.9)); f*=smoothstep(0.,.07,y); if(f<.01) discard;
                    vec3 c=mix(vec3(.75,.06,.01),vec3(1.9,.62,.06),smoothstep(.12,.5,f)); c=mix(c,vec3(2.6,1.7,.55),smoothstep(.55,.95,f)); gl_FragColor=vec4(c,min(1.,f*1.5)); }`
            }));
            this.flames.frustumCulled = false; this.flames.renderOrder = 6; this.add(this.flames);
            this.glows = Array.from({ length: FIRES }, () => { const k = new T.Mesh(new T.PlaneGeometry(15, 15).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: NR.glowTex(), color: 0xff7a20, transparent: true, blending: T.AdditiveBlending, depthWrite: false })); k.renderOrder = 2; k.visible = false; this.add(k); return k; });
            this.bits = new T.InstancedMesh(new T.BoxGeometry(0.34, 0.05, 0.22), new T.MeshStandardMaterial({ color: 0x17181a, roughness: 0.9 }), FIRES * BITS); this.bits.frustumCulled = false; this.bits.castShadow = true; this.add(this.bits);
            this.water = new T.InstancedMesh(new T.SphereGeometry(1, 6, 5), new T.MeshBasicMaterial({ color: 0xcfe6f2, transparent: true, opacity: 0.5, depthWrite: false }), JETS * DROPS); this.water.frustumCulled = false; this.add(this.water);
        }
        /** high(x, y): the ground. */
        update(sim, k, dt, time, high) {
            const A = this.at.array, me = this.view, night = 0.25 + 0.75 * me.env.lamps; this.time.value = time; A.fill(0); let n = 0, drops = 0; this.glows.forEach(g => { g.visible = false; });
            for (let i = 0; i < FIRES * BITS; i++) this.bits.setMatrixAt(i, HIDE);
            for (const c of sim.wrecks) {
                const w = c.wreck; if (!w.fire && !w.burnt || n >= FIRES) continue;
                const x = NR.lerp(c.px, c.x, k), y = NR.lerp(c.py, c.y, k), cs = Math.cos(c.a), sn = Math.sin(c.a), h = high(x, y) + w.z, r = NR.rng((c.id || 0) * 7 + 3), z = w.z;
                for (let i = 0; i < TONGUES; i++) { const f = (r() - 0.5) * c.length * 0.7, l = (r() - 0.5) * c.width * 0.7, size = w.heat * (1 + r() * 0.9); A.set([x + cs * f - sn * l, h + 0.35 + r() * 0.5, y + sn * f + cs * l, size], (n * TONGUES + i) * 4); }
                if (w.heat > 0.02) { const g = this.glows[n]; g.visible = true; g.position.set(x, h + 0.09, y); g.material.opacity = w.heat * night * (0.55 + 0.12 * Math.sin(time * 13) + 0.1 * Math.sin(time * 29)); }
                // What fell off lies about until the car is on the truck.
                if (!w.held || z < 0.6) { const b = this.spot(c); for (let i = 0; i < BITS; i++) { const a = r() * 6.3, d = 1.4 + r() * 2.4, u = b.x + Math.cos(a) * d, t = b.y + Math.sin(a) * d, big = w.char * (0.5 + r()); m.compose(v.set(u, high(u, t) + 0.04, t), q.setFromEuler(e.set(r() - 0.5, r() * 6, r() - 0.5)), s.setScalar(big)); this.bits.setMatrixAt(n * BITS + i, m); } }
                if (dt) { if (Math.random() < dt * 16 * w.heat) me.puff(x + (Math.random() - 0.5) * 2, z + 1.6, y + (Math.random() - 0.5) * 2, 0.6, 2.6, 0.3, 1.5); if (w.heat > 0.3 && Math.random() < dt * 7) me.puff(x, z + 1, y, (Math.random() - 0.5) * 3, 5, (Math.random() - 0.5) * 3, 0.14, 1); if (w.burnt && !w.held && Math.random() < dt * 3) me.puff(x, z + 0.9, y, 0.3, 1.2, 0.2, 0.7); }
                n++;
            }
            for (const o of sim.rescues) {
                const man = o.staff[0]; if (!o.spray || !man || drops >= JETS * DROPS) continue;
                const c = o.at, x0 = NR.lerp(man.px, man.x, k) + Math.cos(man.a) * 0.75, y0 = NR.lerp(man.py, man.y, k) + Math.sin(man.a) * 0.75, h0 = high(x0, y0) + 1.2, h1 = high(c.x, c.y) + 0.7, sway = Math.sin(time * 1.7) * 0.9, x1 = c.x - Math.sin(man.a) * sway, y1 = c.y + Math.cos(man.a) * sway;
                for (let i = 0; i < DROPS; i++) { const t = (i / DROPS + time * 1.9) % 1, j = t * t * 0.35, u = Math.sin(i * 91.7), w = Math.sin(i * 47.3); m.makeScale(1, 1, 1).scale(s.setScalar(0.035 + t * 0.085)).setPosition(NR.lerp(x0, x1, t) + u * j, NR.lerp(h0, h1, t) + Math.sin(t * Math.PI) * 0.9 + w * j, NR.lerp(y0, y1, t) + Math.sin(i * 23.9) * j); this.water.setMatrixAt(drops++, m); }
                if (dt && Math.random() < dt * 14) me.puff(x1, 1, y1, (Math.random() - 0.5) * 2, 2.2, (Math.random() - 0.5) * 2, 0.9);
            }
            this.at.needsUpdate = this.bits.instanceMatrix.needsUpdate = this.water.instanceMatrix.needsUpdate = true; this.water.count = drops; this.flames.visible = this.bits.visible = n > 0; this.water.visible = drops > 0;
        }
        /** Where a burnt car lay before it was lifted. */
        spot(c) { const w = c.wreck; if (!this.spots) this.spots = new WeakMap(); if (!w.held || !this.spots.has(w)) this.spots.set(w, { x: c.x, y: c.y }); return this.spots.get(w); }
    };
})();

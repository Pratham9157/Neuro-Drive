/**
 * Draws what the garage sells: paint, flames, trails, underglow, roof
 * ornaments, things in the air, snow on the city, and the night sky. Nothing
 * is built until it is first worn, so it costs nothing to those who never buy.
 */
(function () {
    const T = THREE, DARK = new T.Color();
    const w3 = new T.Vector3();
    const additive = { transparent: true, depthWrite: false, blending: T.AdditiveBlending };

    // What falls: colours, size in metres, fall speed, sway, how many.
    const AIR = {
        snow: { colors: [0xffffff, 0xe8f2ff], size: 0.075, fall: 1.9, sway: 0.5, n: 4200, round: 1 },
        blossom: { colors: [0xffb7d0, 0xffd9e6, 0xff94ba], size: 0.1, fall: 0.9, sway: 1.1, n: 1500, round: 0 },
        leaves: { colors: [0xd9822b, 0xb5482a, 0xe0b23a, 0x8a5a2b], size: 0.15, fall: 1.2, sway: 1.5, n: 1100, round: 0 }
    };

    class Cosmetics {
        constructor(view) { this.view = view; this.on = {}; this.parts = {}; this.snowU = { value: 0 }; this.push = 0; this.time = 0; }

        /** on: { slot: item id } */
        wear(on) {
            this.on = { ...on };
            const cab = this.view.cabs[0];
            if (cab) this.dress(cab);
            if (this.on.weather === "snow") this.coat();
        }
        look(id) { return (NR.SHOP.find(q => q.id === id) || {}).look; }
        /** Things fixed to the player's taxi. */
        dress(cab) {
            this.cab = cab;
            const p = this.look(this.on.paint) || { color: 0xff7a1f, metal: 0.45, rough: 0.32 };
            cab.paint.color.setHex(p.color); cab.paint.metalness = p.metal; cab.paint.roughness = p.rough;
            for (const k of ["fire", "glow", "duck", "crown"]) if (this.parts[k]) this.parts[k].visible = false;
            if (this.on.exhaust === "fire") this.part("fire", cab.pose).visible = true;
            if (this.on.glow) this.part("glow", cab).visible = true;
            if (this.on.roof) this.part(this.on.roof, cab.pose).visible = true;
            cab.pod.visible = !this.on.roof;
        }
        part(k, parent) { if (!this.parts[k]) { this.parts[k] = this[k](); parent.add(this.parts[k]); } return this.parts[k]; }

        // ── On the car ────────────────────────────────────────────────────────
        fire() {
            this.fireU = { time: { value: 0 }, power: { value: 0 } };
            const mat = new T.ShaderMaterial({
                ...additive, side: T.DoubleSide, uniforms: this.fireU,
                vertexShader: `varying vec2 vU; varying vec3 vN,vE; uniform float time,power; void main(){ vU=uv; vec3 p=position; float t=uv.y;   // 0 at the pipe, 1 at the tip
                    p.x*=.35+1.5*power; p.y+=sin(time*31.+t*7.)*.035*t; p.z+=cos(time*27.+t*6.)*.035*t; vec4 e=modelViewMatrix*vec4(p,1.); vN=normalMatrix*normal; vE=-e.xyz; gl_Position=projectionMatrix*e; }`,
                fragmentShader: `varying vec2 vU; varying vec3 vN,vE; uniform float time,power;
                    float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); }
                    float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
                    void main(){ float t=vU.y, k=n(vec2(vU.x*9.,t*3.-time*7.));
                    vec3 c=mix(vec3(.45,.75,2.6),mix(vec3(3.2,1.5,.3),vec3(2.2,.25,.04),smoothstep(.35,.9,t)),smoothstep(.0,.22,t));
                    float a=smoothstep(1.,.45,t+k*.45)*smoothstep(.0,.06,t)*(.25+.75*power); a*=pow(abs(dot(normalize(vN),normalize(vE))),1.3)*1.5; gl_FragColor=vec4(c*a,a); }`
            });
            const g = new T.Group();
            for (const z of [-0.42, 0.42]) for (const [r, len] of [[0.17, 1.5], [0.09, 1]]) {
                const m = new T.Mesh(new T.ConeGeometry(r, len, 14, 8, true).rotateZ(Math.PI / 2).translate(-len / 2, 0, 0), mat);
                m.position.set(-2.28, 0.42, z); m.renderOrder = 6; m.frustumCulled = false; g.add(m);
            }
            // A soft ball of light over each pipe, because from straight behind a flame is mostly that.
            this.hot = [-0.42, 0.42].map(z => { const s = new T.Sprite(new T.SpriteMaterial({ ...additive, map: NR.glowTex(), color: 0xff8a30 })); s.position.set(-2.6, 0.42, z); s.renderOrder = 6; g.add(s); return s; });
            return g;
        }
        glow() {
            this.glowMat = new T.MeshBasicMaterial({ ...additive, map: NR.glowTex() });
            const m = new T.Mesh(new T.PlaneGeometry(7.6, 5).rotateX(-Math.PI / 2).translate(0, 0.07, 0), this.glowMat);
            m.renderOrder = 4;
            return m;
        }
        duck() {
            const g = new T.Group(), ball = (r, c, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new T.Mesh(new T.SphereGeometry(r, 18, 14).scale(sx, sy, sz), new T.MeshStandardMaterial({ color: c, roughness: 0.35 })); m.position.set(x, y, z); m.castShadow = true; g.add(m); };
            ball(0.36, 0xffd21f, -0.05, 0.26, 0, 1.25, 0.8, 1); ball(0.2, 0xffd21f, -0.48, 0.42, 0, 1, 0.8, 0.7); ball(0.24, 0xffd21f, 0.24, 0.66, 0);
            ball(0.12, 0xff7a1f, 0.5, 0.62, 0, 1.2, 0.45, 1.2); for (const z of [-0.12, 0.12]) ball(0.04, 0x101010, 0.42, 0.74, z);
            g.position.set(-0.35, 1.28, 0); g.scale.setScalar(0.85);
            return g;
        }
        /** A king's crown: a jewelled band on white fur, eight gold lilies and crosses, four arches over red velvet, and an orb on top. */
        crown() {
            const std = (color, roughness, metalness = 0, o) => new T.MeshStandardMaterial({ color, roughness, metalness, ...o }), g = new T.Group(), gold = [], fur = [], gems = [], at = (r, a, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
            const put = (list, geo, p = [0, 0, 0], turn = 0) => { if (geo.index) geo = geo.toNonIndexed(); list.push(geo.rotateY(-turn).translate(...p)); }, mesh = (list, mat) => { const m = new T.Mesh(Array.isArray(list) ? T.mergeGeometries(list) : list, mat); m.castShadow = true; g.add(m); return m; };
            put(gold, new T.LatheGeometry([[0.415, 0.06], [0.44, 0.08], [0.425, 0.1], [0.425, 0.25], [0.445, 0.27], [0.42, 0.3], [0.4, 0.28], [0.395, 0.08], [0.415, 0.06]].map(p => new T.Vector2(...p)), 40));
            for (let i = 0; i < 26; i++) put(fur, new T.SphereGeometry(0.066, 7, 5), at(0.425, i / 26 * 6.2832, 0.045));
            for (let i = 0; i < 8; i++) {
                const a = i / 8 * 6.2832;
                if (i % 2) {                                       // a lily: one tall petal between two that curl away
                    put(gold, new T.SphereGeometry(0.06, 8, 6).scale(0.5, 1.75, 0.85), at(0.425, a, 0.41), a);
                    for (const e of [-1, 1]) put(gold, new T.SphereGeometry(0.045, 8, 6).scale(0.5, 1.2, 0.8).rotateX(e * 0.75).translate(0, 0, e * 0.066), at(0.425, a, 0.365), a);
                } else {                                           // a cross, where an arch begins
                    put(gold, new T.BoxGeometry(0.04, 0.2, 0.07), at(0.425, a, 0.39), a); put(gold, new T.BoxGeometry(0.04, 0.07, 0.19), at(0.425, a, 0.41), a);
                    put(gold, new T.TubeGeometry(new T.CatmullRomCurve3([[0.42, 0.3], [0.45, 0.46], [0.4, 0.61], [0.25, 0.7], [0.1, 0.68], [0, 0.65]].map(([r, y]) => new T.Vector3(...at(r, a, y)))), 18, 0.026, 6));
                    for (const [r, y] of [[0.475, 0.47], [0.44, 0.58], [0.34, 0.69]]) put(fur, new T.SphereGeometry(0.027, 7, 5), at(r, a, y));   // pearls along it
                }
                gems.push([at(0.435, a, 0.175), i % 2 ? [0.02, 0.22, 0.85] : [0.8, 0.02, 0.06], 1.25], [at(0.435, a + 0.39, 0.175), [0.01, 0.5, 0.2], 0.75]);
            }
            put(gold, new T.SphereGeometry(0.085, 14, 10), [0, 0.74, 0]); put(gold, new T.BoxGeometry(0.04, 0.2, 0.04), [0, 0.9, 0]); put(gold, new T.BoxGeometry(0.04, 0.04, 0.14), [0, 0.92, 0]);
            mesh(gold, std(0xe2a11c, 0.34, 0.6, { emissive: 0x3a2200, side: T.DoubleSide })); mesh(fur, std(0xf3efe6, 0.9)); mesh(new T.SphereGeometry(0.385, 24, 12, 0, 6.2832, 0, 1.5708).scale(1, 0.95, 1).translate(0, 0.24, 0), std(0x7a0f22, 0.95));
            const stones = new T.InstancedMesh(new T.OctahedronGeometry(0.05, 1).scale(0.5, 1, 1), std(0xffffff, 0.15, 0.1, { emissive: 0x222222 }), gems.length), c = new T.Color(), M = new T.Matrix4();
            gems.forEach(([p, rgb, s], i) => { stones.setMatrixAt(i, M.makeRotationY(-Math.atan2(p[2], p[0])).scale(w3.setScalar(s)).setPosition(...p)); stones.setColorAt(i, c.setRGB(...rgb)); });
            g.add(stones); g.position.set(-0.35, 1.27, 0); g.scale.setScalar(1.06); g.rotation.z = -0.05;
            return g;
        }

        // ── Trails: confetti and stardust ─────────────────────────────────────
        trail() {
            const n = this.trailMax = 420, g = new T.BufferGeometry(); this.bits = Array.from({ length: n }, () => ({ life: 0 })); this.bitAt = 0; this.due = 0;
            for (const [k, s] of [["position", 3], ["color", 3], ["info", 2]]) g.setAttribute(k, new T.BufferAttribute(new Float32Array(n * s), s).setUsage(T.DynamicDrawUsage));
            const m = new T.Points(g, new T.ShaderMaterial({
                transparent: true, depthWrite: false, uniforms: { h: { value: 900 }, star: { value: 0 } },
                vertexShader: `attribute vec3 color; attribute vec2 info; varying vec3 vC; varying vec2 vI; uniform float h; void main(){ vC=color; vI=info; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=info.y*h/max(.5,-p.z); }`,
                // Confetti are little squares that turn over as they fall; stars are soft four-pointed sparkles.
                fragmentShader: `varying vec3 vC; varying vec2 vI; uniform float star; void main(){ vec2 q=gl_PointCoord*2.-1.; float a;
                    if(star>.5){ q=abs(q); a=smoothstep(.2,.0,q.x*q.y*9.)*smoothstep(1.,.1,length(q)); } else a=step(abs(q.x),.35+.6*abs(sin(vI.x*19.)))*step(abs(q.y),.8);
                    a*=smoothstep(0.,.25,vI.x); if(a<.02) discard; gl_FragColor=vec4(vC,a); }`
            }));
            m.frustumCulled = false; m.renderOrder = 6;
            return m;
        }
        stepTrail(dt, x, y, a, v) {
            const kind = this.on.exhaust, on = kind === "confetti" || kind === "stardust", star = kind === "stardust";
            if (!on) { if (this.parts.trail) this.parts.trail.visible = false; return; }
            const m = this.part("trail", this.view.cityLayer), P = m.geometry.attributes.position, C = m.geometry.attributes.color, I = m.geometry.attributes.info, c = DARK;
            m.visible = true; m.material.uniforms.h.value = this.view.renderer.domElement.height; m.material.uniforms.star.value = star ? 1 : 0;
            this.due += dt * Math.min(90, Math.abs(v) * 9);
            for (; this.due > 1; this.due--) {
                const i = this.bitAt = (this.bitAt + 1) % this.trailMax, side = (Math.random() - 0.5) * 1.5;
                Object.assign(this.bits[i], { life: 1, x: x - Math.cos(a) * 2.3 - Math.sin(a) * side, y: this.view.baseH + 0.35 + Math.random() * 0.4, floor: this.view.baseH, z: y - Math.sin(a) * 2.3 + Math.cos(a) * side, vx: Math.cos(a) * v * 0.35 + Math.random() - 0.5, vy: 1 + Math.random() * 2, vz: Math.sin(a) * v * 0.35 + Math.random() - 0.5, size: star ? 0.16 + Math.random() * 0.22 : 0.07 + Math.random() * 0.05 });
                if (star) { c.setHSL(0.11 + Math.random() * 0.5, 0.6, 0.7); C.setXYZ(i, c.r * 2.4, c.g * 2.4, c.b * 2.4); } else { c.setHSL(Math.random(), 0.85, 0.55); C.setXYZ(i, c.r, c.g, c.b); }
            }
            this.bits.forEach((b, i) => {
                if (b.life > 0) { b.life -= dt * (star ? 0.7 : 0.45); b.vy -= dt * (star ? 1.2 : 2.4); const drag = Math.exp(-1.6 * dt); b.vx *= drag; b.vz *= drag; b.x += b.vx * dt; b.z += b.vz * dt; b.y = Math.max(b.floor + 0.04, b.y + b.vy * dt); P.setXYZ(i, b.x, b.y, b.z); }
                I.setXY(i, Math.max(0, b.life), b.life > 0 ? b.size : 0);
            });
            P.needsUpdate = C.needsUpdate = I.needsUpdate = true;
        }

        // ── In the air, and on the ground ─────────────────────────────────────
        air(kind) {
            const A = AIR[kind], pos = new Float32Array(A.n * 3), col = new Float32Array(A.n * 3), c = new T.Color();
            for (let i = 0; i < A.n; i++) { pos.set([Math.random() * 70, Math.random() * 30, Math.random() * 70], i * 3); c.setHex(A.colors[i % A.colors.length]); col.set([c.r, c.g, c.b], i * 3); }
            const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos, 3)); g.setAttribute("color", new T.BufferAttribute(col, 3));
            const m = new T.Points(g, new T.ShaderMaterial({
                transparent: true, depthWrite: false, uniforms: { eye: { value: new T.Vector3() }, time: { value: 0 }, h: { value: 900 }, light: { value: 1 } },
                vertexShader: `attribute vec3 color; uniform vec3 eye; uniform float time,h; varying vec3 vC; varying vec2 vK; void main(){ float s=fract(position.x*7.13+position.z*3.7), t=time*(.75+.5*s);
                    vec3 d=position+vec3(sin(t*1.3+s*40.)*${A.sway.toFixed(1)}+time*.5,-time*${A.fall.toFixed(1)}*(.7+.6*s),cos(t*1.1+s*60.)*${A.sway.toFixed(1)});
                    vec3 B=vec3(70.,30.,70.), q=mod(d-eye,B)-B*.5; vec4 p=viewMatrix*vec4(q+eye,1.); float L=length(q); vC=color; vK=vec2(smoothstep(.8,2.5,L)*smoothstep(35.,22.,L),t*3.+s*20.);
                    gl_Position=projectionMatrix*p; gl_PointSize=clamp(${A.size.toFixed(3)}*(.7+.6*s)*h/max(.5,-p.z),1.5,26.); }`,
                fragmentShader: `varying vec3 vC; varying vec2 vK; uniform float light; void main(){ vec2 q=gl_PointCoord*2.-1.; ${A.round ? "float a=smoothstep(1.,.2,length(q));" : "float c=cos(vK.y),s=sin(vK.y); q=mat2(c,s,-s,c)*q; q.y/=.35+.45*abs(sin(vK.y*.7)); float a=smoothstep(1.,.8,length(q));"}
                    gl_FragColor=vec4(vC*light,a*vK.x*.95); }`
            }));
            m.frustumCulled = false; m.renderOrder = 7;
            return m;
        }
        /** Let snow lie on everything in the city that faces up. Streets keep only a dusting, so their markings stay readable. */
        coat() {
            const city = this.view.cityscape;
            if (this.coated || !city) return;
            this.coated = true;
            const seen = new Set(), depth = m => m === city.roadMat || m === city.sweepMat ? ".22" : m === city.seaMat || m === city.waterMat ? "0." : ".85";
            city.traverse(o => {
                const m = o.material;
                if (!m || !m.isMeshStandardMaterial || seen.has(m)) return;
                seen.add(m);
                const before = m.onBeforeCompile, key = "snow" + depth(m) + before.toString(), k = depth(m);
                m.onBeforeCompile = (s, r) => {
                    before.call(m, s, r);
                    s.uniforms.snow = this.snowU;
                    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float snow;")
                        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.83,.9),snow*${k}*smoothstep(.35,.8,inverseTransformDirection(normal,viewMatrix).y));`);
                };
                m.customProgramCacheKey = () => key;
                m.needsUpdate = true;
            });
        }

        // ── Night sky ─────────────────────────────────────────────────────────
        aurora() {
            this.auroraU = { time: { value: 0 }, power: { value: 0 } };
            const g = new T.CylinderGeometry(2400, 2100, 1300, 96, 1, true, 0, Math.PI * 2).translate(0, 900, 0);
            const m = new T.Mesh(g, new T.ShaderMaterial({
                ...additive, side: T.BackSide, uniforms: this.auroraU,
                vertexShader: `varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
                fragmentShader: `varying vec2 vU; uniform float time,power;
                    float h(float x){ return fract(sin(x*127.1)*43758.5); } float n(float x){ float i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(h(i),h(i+1.),f); }
                    void main(){ float x=vU.x*6.2832, w=sin(x*2.+time*.05)+.6*sin(x*5.-time*.07)+.3*sin(x*11.+time*.11), y=vU.y, c=0.;
                    vec3 col=vec3(0.);
                    for(int i=0;i<2;i++){ float f=float(i), base=.16+.07*w+f*.2+.05*sin(x*3.+f*4.+time*.06), up=y-base;
                      float s=x*38.+w*5.+f*30., ray=.35+.65*n(mod(s+time*.5,238.76)); float a=smoothstep(0.,.025,up)*exp(-max(up,0.)*(5.5-f))*ray*(.45+.55*sin(x*2.+f*2.4+time*.04));
                      col+=max(a,0.)*mix(vec3(.1,1.,.5),vec3(.6,.2,.95),smoothstep(.05,.42,up)); }
                    gl_FragColor=vec4(col*power*.75,1.); }`
            }));
            m.frustumCulled = false; m.renderOrder = -5;
            return m;
        }
        fireworks() {
            const g = new T.Group(); this.shells = [];
            for (let i = 0; i < 5; i++) {
                const n = 130, dir = new Float32Array(n * 3), geo = new T.BufferGeometry();
                for (let k = 0; k < n; k++) { const u = Math.random() * 2 - 1, t = Math.random() * 6.2832, r = Math.sqrt(1 - u * u), q = 0.82 + Math.random() * 0.18; dir.set([r * Math.cos(t) * q, u * q, r * Math.sin(t) * q], k * 3); }
                geo.setAttribute("position", new T.BufferAttribute(dir, 3));
                const U = { age: { value: 9 }, tint: { value: new T.Color() }, h: { value: 900 } }, m = new T.Points(geo, new T.ShaderMaterial({
                    ...additive, uniforms: U,
                    vertexShader: `uniform float age,h; varying float vA; void main(){ float rise=step(age,0.), t=max(age,0.); vec3 p=position*40.*(1.-exp(-t*1.9)); p.y-=3.2*t*t; p=mix(p,vec3(position.x*.6,age*52.+position.y*3.,position.z*.6),rise);
                        vA=mix(smoothstep(2.6,.5,t)*(.6+.4*sin(t*30.+position.x*50.)),.5,rise); vec4 q=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*q; gl_PointSize=clamp(2.6*h/max(1.,-q.z),2.,40.); }`,
                    fragmentShader: `uniform vec3 tint; varying float vA; void main(){ float a=smoothstep(1.,0.,length(gl_PointCoord*2.-1.)); gl_FragColor=vec4(tint*a*vA,a*vA); }`
                }));
                m.frustumCulled = false; m.visible = false; g.add(m); this.shells.push({ m, U });
            }
            this.nextShell = 0;
            return g;
        }
        stepFireworks(dt, x, y, dark) {
            const on = this.on.sky === "fireworks" && dark > 0.5;
            if (!on) { if (this.parts.fireworks) this.parts.fireworks.visible = false; return; }
            const g = this.part("fireworks", this.view.cityLayer); g.visible = true;
            this.nextShell -= dt;
            for (const s of this.shells) {
                s.U.age.value += dt; s.U.h.value = this.view.renderer.domElement.height;
                s.m.visible = s.U.age.value < 2.7;
                if (s.m.visible || this.nextShell > 0) continue;
                // Over the far end of the street ahead, where no roof hides them.
                const cam = this.view.camera, d = cam.getWorldDirection(new T.Vector3()), a = Math.atan2(d.z, d.x) + (Math.random() - 0.5) * 0.7, r = 190 + Math.random() * 110;
                s.m.position.set(x + Math.cos(a) * r, this.view.baseH + r * 0.27 + Math.random() * 22, y + Math.sin(a) * r);
                s.U.tint.value.setHSL(Math.random(), 0.75, 0.6).multiplyScalar(3); s.U.age.value = -1.3; s.m.visible = true;
                this.nextShell = 0.5 + Math.random() * 1.3;
            }
        }

        /** Every frame, with the player's taxi as drawn. */
        update(dt, x, y, a, car) {
            const v = this.view, dark = v.env.lamps, cam = v.camera.position;
            this.time += dt;
            if (v.cabs[0] && v.cabs[0] !== this.cab) this.dress(v.cabs[0]);
            if (this.on.exhaust === "fire") {
                const want = NR.clamp(0.12 + car.throttle * 2.1, 0, 1) * NR.clamp(0.3 + Math.abs(car.vf) / 12, 0, 1);
                this.push += (want - this.push) * (1 - Math.exp(-(want > this.push ? 9 : 3) * dt));
                this.fireU.time.value = this.time; this.fireU.power.value = this.push; this.parts.fire.visible = this.push > 0.03;
                for (const s of this.hot) { const f = 0.85 + 0.15 * Math.sin(this.time * 40 + s.position.z); s.scale.setScalar((0.5 + 0.8 * this.push) * f); s.material.color.setRGB(1.2, 0.42, 0.1).multiplyScalar(0.35 + 0.65 * this.push); }
                if (this.push > 0.7 && Math.random() < dt * 12) v.puff(x - Math.cos(a) * 3.2, 0.45, y - Math.sin(a) * 3.2, car.vx * 0.6, 0.8 + Math.random(), car.vy * 0.6, 0.13, 1);
            }
            if (this.on.glow) {
                const hue = this.look(this.on.glow).hue;
                this.glowMat.color.setHSL(hue === null ? this.time * 0.12 % 1 : hue, 1, 0.5).multiplyScalar(0.75 + dark * 1.1);
            }
            this.stepTrail(dt, x, y, a, car.vf);
            const kind = this.on.weather, rain = v.rain;             // real rain washes everything else out of the air
            for (const k of Object.keys(AIR)) {
                const on = k === kind && !rain;
                if (!on) { if (this.parts["air-" + k]) this.parts["air-" + k].visible = false; continue; }
                const m = this.parts["air-" + k] || (this.parts["air-" + k] = this.air(k)), U = m.material.uniforms;
                if (!m.parent) v.cityLayer.add(m);
                m.visible = true; U.eye.value.copy(cam); U.time.value = this.time; U.h.value = v.renderer.domElement.height; U.light.value = 1 - dark * 0.45;
            }
            this.snowU.value += ((kind === "snow" && !rain ? 1 : 0) - this.snowU.value) * (1 - Math.exp(-dt * 0.8));
            const glow = this.on.sky === "aurora" && !rain ? NR.clamp((dark - 0.55) * 2.4, 0, 1) : 0;
            if (glow > 0) { const m = this.part("aurora", v.cityLayer); m.visible = true; m.position.set(cam.x, 0, cam.z); this.auroraU.time.value = this.time; this.auroraU.power.value = glow; }
            else if (this.parts.aurora) this.parts.aurora.visible = false;
            this.stepFireworks(dt, x, y, dark);
            // The mountain's floodlights come on at dusk, and fade away if they are taken off.
            const show = this.on.mountain === "lumen"; if (show && !this.lumen) v.cityLayer.add(this.lumen = NR.buildLumen(v.inCity, v.cityscape.hill));
            if (this.lumen) { this.lumen.step(dt, show ? NR.clamp((dark - 0.25) * 1.8, 0, 1) : 0, v.renderer.domElement.height); this.lumen.visible = show || NR.Lumen.power.value > 0.01; }
        }
    }
    NR.Cosmetics = Cosmetics;

    // ═══ Closed streets ═══════════════════════════════════════════════════════
    const lazy = NR.lazy;
    const mats = lazy(() => {
        const std = (color, o) => new T.MeshStandardMaterial({ color, roughness: 0.7, ...o });
        const board = NR.canvasTex(256, 32, (g, w, h) => { g.fillStyle = "#f2f2ee"; g.fillRect(0, 0, w, h); g.fillStyle = "#d8301f"; for (let x = -32; x < w + 32; x += 64) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 32, 0); g.lineTo(x + 64, 0); g.lineTo(x + 32, h); g.fill(); } });
        const sign = NR.canvasTex(256, 128, (g, w, h) => { g.fillStyle = "#c8281c"; g.fillRect(0, 0, w, h); g.strokeStyle = g.fillStyle = "#fff"; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16); g.font = "700 44px Bahnschrift, 'Arial Narrow', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("ROAD", w / 2, 44); g.fillText("CLOSED", w / 2, 88); });
        return {
            board: new T.MeshStandardMaterial({ map: board, roughness: 0.5 }), sign: new T.MeshBasicMaterial({ map: sign, color: 0xd0d0d0 }), steel: std(0x3a4044), cone: std(0xff6a1f), white: std(0xf2f2ee), police: std(0xf0f3f5, { metalness: 0.3, roughness: 0.35 }), navy: std(0x15264a, { metalness: 0.3 }),
            glass: std(0x0a1016, { metalness: 0.9, roughness: 0.1 }), dark: std(0x141618), yellow: std(0xf0b41e, { roughness: 0.45 }), dirt: std(0x6a4a30, { roughness: 1 }), crust: std(0x26282b, { roughness: 1 }), water: std(0x1c2a31, { metalness: 0.55, roughness: 0.08, transparent: true, opacity: 0.66, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
        };
    });

    /**
     * A hole in the road that can be looked into. It is a flat sheet on the
     * asphalt; the shader follows each line of sight down to the earth below it,
     * so the walls, the pipe and the floor shift as the camera moves.
     * rx, rz: half its length and width. deep: metres. wet: water in it, 0..1.
     */
    function pit(rx, rz, deep, wet) {
        const U = { half: { value: new T.Vector2(rx, rz) }, deep: { value: deep }, wet: { value: wet }, light: { value: 1 }, eye: { value: new T.Vector3() } };
        const m = new T.Mesh(new T.PlaneGeometry((rx + 0.9) * 2, (rz + 0.9) * 2).rotateX(-Math.PI / 2), new T.ShaderMaterial({
            transparent: true, depthWrite: false, uniforms: U, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
            vertexShader: `varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
            fragmentShader: `varying vec3 vP; uniform vec2 half_; uniform vec3 eye; uniform float deep,wet,light;
                float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
                float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y); }
                float inside(vec2 p){ vec2 q=abs(p)-half_+.55; return -(length(max(q,0.))+min(max(q.x,q.y),0.)-.55)+(noise(p*2.3)-.5)*.42+(noise(p*7.)-.5)*.16; }   // metres from the rim, above 0 in the hole
                float ground(vec2 p){ float d=inside(p); return d<=0.?0.:-deep*smoothstep(0.,.5,d)*(.86+.14*noise(p*1.7))-.05*noise(p*9.)*smoothstep(.2,.6,d); }
                void main(){
                    float rim=inside(vP.xz); if(rim<-.16) discard;
                    if(rim<0.){ float crack=smoothstep(-.16,-.02,rim)*(.5+.5*noise(vP.xz*16.)); gl_FragColor=vec4(vec3(.03,.03,.032)*light,crack*.85); return; }
                    vec3 ray=normalize(vP-eye), p=vP; ray.y=min(ray.y,-.04); float t=0.; bool pipe=false; float top=0.;
                    for(int i=0;i<44;i++){ float h=p.y-ground(p.xz); if(h<.012||inside(p.xz)<0.) break; vec2 c=vec2(p.y+deep*.62,p.z-.15*half_.y); if(wet<.5&&length(c)<.2){ pipe=true; top=c.x/.2; break; } p+=ray*max(.018,min(h,length(c)-.18)*.42); }
                    float e=.05, gx=ground(p.xz+vec2(e,0))-ground(p.xz-vec2(e,0)), gz=ground(p.xz+vec2(0,e))-ground(p.xz-vec2(0,e)); vec3 n=normalize(vec3(-gx,2.*e,-gz));
                    float d=clamp(-p.y/deep,0.,1.), sun=.45+.55*max(0.,dot(n,normalize(vec3(.45,.8,.3)))), grit=.75+.5*noise(p.xz*13.+p.y*9.);
                    vec3 earth=mix(vec3(.21,.125,.065),vec3(.10,.062,.036),d); earth=mix(earth,vec3(.26,.2,.13),smoothstep(.55,.7,noise(vec2(p.y*9.,p.x*.4+p.z*.4))));   // bands in the soil
                    if(-p.y<.13) earth=vec3(.045,.046,.05); else if(-p.y<.26) earth=vec3(.2,.19,.175)*(.6+.8*noise(p.xz*20.+p.y*30.));      // asphalt on top, gravel under it
                    vec3 c=earth*grit*sun*mix(1.,.5,d);
                    if(pipe) c=mix(vec3(.03,.07,.11),vec3(.16,.34,.46),smoothstep(-.6,1.,top))*(fract(p.x*.55)<.07?.45:1.);
                    if(wet>.5&&-p.y>deep*.45) c=mix(c,vec3(.10,.16,.18)*(.8+.4*noise(p.xz*5.)),.85);
                    gl_FragColor=vec4(c*light*1.5,1.); }`.replace(/half_/g, "half2")
        }));
        m.material.uniforms.half2 = U.half; delete U.half; m.renderOrder = 3;   // over the light pools of the street lamps
        m.userData.low = true;
        m.onBeforeRender = (r, s, cam) => { U.eye.value.setFromMatrixPosition(cam.matrixWorld); m.worldToLocal(U.eye.value); m.material.uniformsNeedUpdate = true; };
        m.light = U.light; return m;
    }

    /** The barriers and whatever is going on behind them. Local x runs along the street, from its middle. */
    NR.ClosureProps = class extends T.Group {
        /** lift(x): height of the street at local x, when it is a bridge. */
        constructor(q, lift) {
            super();
            const M = mats(), lane = q.lane, half = lane.len / 2 - 7, lists = {}, add = (mat, g, x = 0, y = 0, z = 0, ry = 0) => { if (ry) g.rotateY(ry); g.translate(x, y, z); if (g.index) g = g.toNonIndexed(); (lists[mat] = lists[mat] || []).push(g); };
            const box = (w, h, d) => new T.BoxGeometry(w, h, d), cone = (x, z) => { add("cone", new T.ConeGeometry(0.2, 0.7, 12), x, 0.4, z); add("white", new T.CylinderGeometry(0.1, 0.14, 0.13, 12), x, 0.47, z); add("cone", box(0.46, 0.05, 0.46), x, 0.03, z); };
            for (const e of [-1, 1]) {
                for (let z = -5.6; z <= 5.7; z += 2.8) { add("board", box(2.4, 0.32, 0.06), e * half, 1, z, Math.PI / 2); add("board", box(2.4, 0.32, 0.06), e * half, 0.5, z, Math.PI / 2); for (const o of [-1, 1]) add("steel", box(0.5, 1.2, 0.06), e * half, 0.6, z + o * 0.95); }
                add("sign", new T.PlaneGeometry(2.2, 1.1), e * (half + 0.1), 1.85, 0, e * Math.PI / 2);
                for (const z of [-4, -1.4, 1.4, 4]) cone(e * (half + 2.2), z);
            }
            this.flash = [];
            const bulb = (x, y, z, color, phase) => { const m = new T.Mesh(new T.BoxGeometry(0.2, 0.14, 0.4), new T.MeshBasicMaterial()); m.position.set(x, y, z); this.add(m); this.flash.push({ m, color, phase }); };
            if (q.kind === "police") {
                const H = NR.Models.MODELS.hatch;
                for (const e of [-1, 1]) {
                    const car = H(), x = e * (half - 4.5), turn = e * 1.05;
                    for (const [k, mat] of [["body", "police"], ["glass", "glass"], ["dark", "dark"]]) add(mat, car[k], x, 0, 0, turn);
                    add("navy", box(2.1, 0.3, 1.98), x, 0.62, 0, turn); add("steel", box(0.3, 0.08, 1.1), x - Math.cos(turn) * 0.7, 1.52, Math.sin(turn) * 0.7, turn);
                    for (const [o, c, p] of [[-0.32, [5, 0.1, 0.1], 0], [0.32, [0.1, 0.4, 6], 1]]) bulb(x - Math.cos(turn) * 0.7 + Math.sin(turn) * o, 1.62, Math.sin(turn) * 0.7 + Math.cos(turn) * o, c, p);
                }
            } else {
                for (const e of [-1, 1]) bulb(e * half, 1.32, 2.8 * e, [5, 2, 0.1], e > 0 ? 1 : 0);
                for (let i = 0; i < 12; i++) { const t = i / 12 * 6.283; cone(Math.cos(t) * 5, Math.sin(t) * 4.2); }
            }
            if (q.kind === "works") {
                this.pit = pit(2.9, 1.75, 1.5, 0); this.pit.position.set(-1.1, 0.055, 0); this.add(this.pit);
                const r = NR.rng(q.lane.id + 3), lump = (x, z, s, mat) => { const g = new T.IcosahedronGeometry(s, 1), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const n = 0.82 + 0.3 * Math.abs(Math.sin(P.getX(i) * 9 / s + P.getZ(i) * 7 / s + s * 20)); P.setXYZ(i, P.getX(i) * n * 1.25, Math.max(0, P.getY(i) * n * 0.75), P.getZ(i) * n); } g.computeVertexNormals(); add(mat, g, x, 0, z); };
                for (const [x, z, s] of [[3.6, -1.3, 1.15], [3.5, 1.5, 0.95], [-0.9, 3.1, 0.75], [0.6, -3, 0.6]]) lump(x, z, s, "dirt");
                for (let i = 0; i < 16; i++) { const a = r() * 6.283; add("crust", box(0.2 + r() * 0.35, 0.08, 0.15 + r() * 0.25).rotateY(r() * 3), -1.1 + Math.cos(a) * (3.2 + r() * 0.3), 0.05, Math.sin(a) * (2.05 + r() * 0.3)); }   // broken pieces of road
                for (const z of [-2.45, 2.45]) for (const x of [-3.2, 1.1]) { add("steel", box(0.05, 1.05, 0.05), x, 0.52, z); } for (const z of [-2.45, 2.45]) for (const y of [0.55, 1]) add("board", box(4.3, 0.16, 0.04), -1.05, y, z);
                const x = -8.5;                                     // a digger at the edge of the hole
                for (const z of [-0.9, 0.9]) add("dark", new T.CapsuleGeometry(0.42, 2.2, 4, 10).rotateZ(Math.PI / 2), x, 0.42, z);
                add("yellow", box(2.5, 0.95, 1.9), x - 0.3, 1.35, 0); add("glass", box(1.1, 1.1, 1), x + 0.3, 2.35, -0.4); add("yellow", box(1.25, 0.12, 1.15), x + 0.3, 2.95, -0.4);
                add("yellow", box(3.6, 0.35, 0.3).rotateZ(0.6), x + 2.6, 2.8, 0.45); add("yellow", box(0.28, 2.5, 0.26).rotateZ(0.25), x + 4.4, 2.7, 0.45); add("dark", box(0.9, 0.6, 0.9), x + 4.8, 1.3, 0.45);
            }
            if (q.kind === "burst") {
                const pool = new T.CircleGeometry(1, 72), E = pool.attributes.position; for (let i = 1; i < E.count; i++) { const a = Math.atan2(E.getY(i), E.getX(i)), n = 0.9 + 0.09 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 5 + 2.4) + 0.03 * Math.sin(a * 11); E.setXY(i, E.getX(i) * n * 6.6, E.getY(i) * n * 4.6); } add("water", pool.rotateX(-Math.PI / 2), 0, 0.05, 0); this.pit = pit(0.75, 0.7, 0.9, 1); this.pit.position.y = 0.075; this.add(this.pit);
                const n = 500, r = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) r[i] = Math.random();
                const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(r, 3));
                this.spray = { time: { value: 0 }, h: { value: 900 }, light: { value: 1 } };
                const m = new T.Points(g, new T.ShaderMaterial({
                    transparent: true, depthWrite: false, uniforms: this.spray,
                    vertexShader: `uniform float time,h; varying float vA; void main(){ float t=fract(time*.62+position.x)*1.6, a=position.y*6.2832, s=.5+position.z*1.6; vec3 p=vec3(cos(a)*s*t,9.6*t*(.75+.25*position.z)-4.9*t*t*1.22,sin(a)*s*t);
                        vA=smoothstep(1.6,1.1,t)*step(0.,p.y); vec4 q=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*q; gl_PointSize=(.1+.14*t)*h/max(.5,-q.z); }`,
                    fragmentShader: `uniform float light; varying float vA; void main(){ float a=smoothstep(1.,.1,length(gl_PointCoord*2.-1.)); gl_FragColor=vec4(vec3(.75,.88,.95)*light,a*vA*.55); }`
                }));
                m.frustumCulled = false; m.renderOrder = 6; this.add(m);
            }
            for (const [k, list] of Object.entries(lists)) { const plain = list.map(g => { if (k !== "board" && k !== "sign") g.deleteAttribute("uv"); return g; }), all = T.mergeGeometries(plain), P = all.attributes.position, m = new T.Mesh(all, M[k]); if (lift) for (let i = 0; i < P.count; i++) P.setY(i, P.getY(i) + lift(P.getX(i))); m.castShadow = k !== "water"; m.receiveShadow = true; this.add(m); }
            if (lift && this.pit) this.pit.position.y += lift(this.pit.position.x);
            if (lift) for (const o of this.children) if (o.isPoints || o.geometry.type === "BoxGeometry") o.position.y += lift(o.position.x);
            this.position.set(q.x, 0, q.y); this.rotation.y = -lane.a;
        }
        animate(time, view) {
            for (const f of this.flash) { const on = (time * 2.4 + f.phase * 0.5) % 1 < 0.5; f.m.material.color.setRGB(...f.color.map(v => v * (on ? 1 : 0.06))); }
            if (this.pit) this.pit.light.value = 1 - view.env.lamps * 0.72;
            if (this.spray) { this.spray.time.value = time; this.spray.h.value = view.renderer.domElement.height; this.spray.light.value = 1 - view.env.lamps * 0.5; }
        }
        dispose() { this.traverse(o => { if (o.geometry) o.geometry.dispose(); }); for (const f of this.flash) f.m.material.dispose(); }
    };
})();

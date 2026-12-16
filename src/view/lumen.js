/**
 * The Mountain of Light, the garage's dearest item: floodlights washing the
 * slopes in slowly changing colours, beams sweeping the sky, fairy lights in
 * every pine, a running line of lamps up the road, and a star on the peak.
 * Shows after dark. Built the first time somebody wears it; until then the
 * mountain only carries an unused switch in its shaders.
 */
(function () {
    const T = THREE, LAMPS = 9, additive = { transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false };
    const PALETTE = `vec3 tone(float k){ float h=.5+.5*sin(k); return mix(mix(vec3(.03,.5,1.),vec3(.34,.12,1.),smoothstep(0.,.45,h)),mix(vec3(1.,.1,.62),vec3(1.,.42,.08),smoothstep(.72,1.,h)),smoothstep(.42,.74,h)); }`;

    /** Shared by the rock and the trees. spots: x, z, aim (angle), and where in the colour cycle each lamp is. */
    const U = NR.Lumen = { power: { value: 0 }, time: { value: 0 }, spots: { value: Array.from({ length: LAMPS }, () => new T.Vector4()) }, peak: { value: new T.Vector3() } };
    /** Adds the floodlights to a material. It needs a world position `vLit` and a world normal `nLit` in the fragment shader. */
    U.paint = function (s, normal) {
        s.uniforms.lumen = U.power; s.uniforms.lumenT = U.time; s.uniforms.lumenAt = U.spots; s.uniforms.lumenTop = U.peak;
        s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vLit; uniform float lumen,lumenT; uniform vec4 lumenAt[${LAMPS}]; uniform vec3 lumenTop; ${PALETTE}`)
            .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
            if(lumen>.001){ vec3 sum=vec3(0.), nL=${normal};
                for(int i=0;i<${LAMPS};i++){ vec4 L=lumenAt[i]; vec2 d=vLit.xz-L.xy, u=vec2(cos(L.z),sin(L.z)); float f=dot(d,u), c=abs(d.x*u.y-d.y*u.x), w=19.+max(0.,f)*.27;
                    float face=clamp(dot(nL,normalize(vec3(-u.x*f,10.,-u.y*f)-vec3(0.,vLit.y*.35,0.)))*.75+.45,0.,1.);
                    sum+=tone(lumenT*.16+L.w)*exp(-c*c/(w*w))*smoothstep(-8.,9.,f)*exp(-max(0.,f)*.0078)*1.15*face; }
                float top=smoothstep(95.,10.,distance(vLit,lumenTop)); sum+=mix(vec3(1.,.6,.22),vec3(.75,.85,1.),.5+.5*sin(lumenT*.21))*top*.4;
                totalEmissiveRadiance+=sum*(min(diffuseColor.rgb,vec3(.42))*1.25+.05)*lumen; }`);
    };

    /** Builds everything that is an object of its own. Returns a group with a step(dt, dark, time) method. */
    NR.buildLumen = function (city, hill) {
        const g = new T.Group(), r = NR.rng(77), b = city.hillBox, P = city.peak, at = (x, y) => city.terrain(x, y), top = city.summit;
        // The highest ground really drawn near the peak.
        let peak = [P.x, at(P.x, P.y), P.y]; for (let x = P.x - 70; x <= P.x + 70; x += 5) for (let y = P.y - 70; y <= P.y + 70; y += 5) { const h = at(x, y); if (h > peak[1]) peak = [x, h, y]; }
        U.peak.value.set(...peak);

        // ── Floodlights along the foot, and two higher up, all aimed at the middle of the mountain ──
        const steel = [], lens = [];
        U.spots.value.forEach((v, i) => {
            const up = i > 6, y = up ? P.y + (i === 7 ? -95 : 95) : top.y + (i - 3) * 74, x = up ? P.x - 80 : b.x0 + 14, aim = Math.atan2((P.y - y) * (up ? 1 : 0.18), P.x - x);
            v.set(x, y, aim, i * 0.9);
            const h = at(x, y), m = new T.Matrix4().makeRotationY(-aim).setPosition(x, h, y);
            for (const s of [-1.6, 0, 1.6]) { steel.push(new T.BoxGeometry(0.9, 1.1, 1.3).rotateZ(0.5).translate(0, 1.5, s).applyMatrix4(m), new T.BoxGeometry(0.2, 1.4, 0.2).translate(0, 0.5, s).applyMatrix4(m)); lens.push(new T.BoxGeometry(0.1, 0.9, 1.1).translate(0.47, 0, 0).rotateZ(0.5).translate(0, 1.5, s).applyMatrix4(m)); }
        });
        const glass = new T.MeshBasicMaterial({ color: 0xffffff }); g.add(new T.Mesh(T.mergeGeometries(steel), new T.MeshStandardMaterial({ color: 0x23292c, roughness: 0.6 })), new T.Mesh(T.mergeGeometries(lens), glass));

        // ── Beams in the sky: one shared cone shape, each swinging in its own time ──
        const LONG = 330, cone = new T.CylinderGeometry(11, 0.5, LONG, 22, 1, true).translate(0, LONG / 2, 0), beams = [];
        const beam = (x, h, y, lean, turn, phase, pace, dim) => {
            const m = new T.Mesh(cone, new T.ShaderMaterial({
                ...additive, side: T.DoubleSide, uniforms: { power: U.power, time: U.time, phase: { value: phase }, dim: { value: dim } },
                vertexShader: `varying float vY; varying vec3 vN,vE; void main(){ vY=position.y/${LONG.toFixed(1)}; vec4 e=modelViewMatrix*vec4(position,1.); vN=normalMatrix*normal; vE=-e.xyz; gl_Position=projectionMatrix*e; }`,
                fragmentShader: `varying float vY; varying vec3 vN,vE; uniform float power,time,phase,dim; ${PALETTE} void main(){ float a=abs(dot(normalize(vN),normalize(vE))); gl_FragColor=vec4((tone(time*.16+phase)+.12)*pow(a+.0001,2.2)*pow(max(.0001,1.-vY),1.35)*smoothstep(0.,.015,vY)*power*dim,1.); }`
            }));
            m.position.set(x, h, y); m.frustumCulled = false; m.renderOrder = 4; g.add(m); beams.push({ m, lean, turn, phase, pace });
        };
        for (let i = 0; i < 6; i++) { const x = P.x - 120 + r.range(-18, 18), y = P.y - 190 + i * 76; beam(x, at(x, y) + 1, y, 0.42, Math.PI + (i - 2.5) * 0.16, i * 1.1, 0.16 + i * 0.013, 0.3); }
        for (let i = 0; i < 4; i++) beam(peak[0], peak[1] - 1, peak[2], 0.5, i * Math.PI / 2, 3 + i * 0.5, 0, 0.34);   // these four turn together, like a crown

        // ── Points of light: the pines, and the road with a wave running up it ──
        const pos = [], col = [], info = [], warm = [[1, 0.72, 0.34], [1, 0.82, 0.5], [1, 0.62, 0.25]], fun = [[1, 0.25, 0.6], [0.3, 0.65, 1], [0.25, 1, 0.8], [0.65, 0.4, 1]];
        for (const [x, h, y, s] of hill.pines) {
            const a0 = r() * 6.3, c0 = r() < 0.68 ? r.pick(warm) : r.pick(fun), n = 7;
            for (let i = 0; i < n; i++) { const u = (i + 0.4) / n, a = a0 + u * 11, rad = NR.lerp(1.95, 0.25, u) * s; pos.push(x + Math.cos(a) * rad, h + NR.lerp(2.1, 9, u) * s, y + Math.sin(a) * rad); col.push(...c0); info.push(0.5, r() * 6.3, -1); }
            pos.push(x, h + 9.4 * s, y); col.push(1, 0.9, 0.65); info.push(0.9, r() * 6.3, -1);
        }
        for (const road of city.roads) { const end = road.pts[road.pts.length - 1].s; road.pts.forEach((p, i) => {
            if (i % 2 || p.s < 14 || p.s > end - 12 || city.inTunnel(p.x, p.y)) return;
            for (const s of [-1, 1]) { const o = s * (road.wall - 0.15); pos.push(p.x - Math.sin(p.a) * o, p.h + 1, p.y + Math.cos(p.a) * o); col.push(1, 0.78, 0.42); info.push(0.62, 0, p.s + (road.tunnel ? 0 : end)); }
        }); }
        // Strings of lights hanging down the cliff that faces the city, with the light running down them like water.
        for (let n = 0; n < 23; n++) {
            const y = top.y - 154 + n * 14, long = 46 + r() * 34, c0 = n % 4 === 3 ? r.pick(fun) : r.pick(warm); let run = 0, x = null, was = null;
            for (let u = top.x - 10; u > b.x0 + 4; u -= 1) if (at(u, y) - at(u - 6, y) > 4) { x = u; break; }
            if (x === null) continue;
            while (x > b.x0 + 2 && run < long) { const h = at(x, y) + 0.5; if (h < 3) break; if (was) run += Math.hypot(x - was[0], h - was[1]); was = [x, h]; pos.push(x, h, y); col.push(...c0); info.push(0.85, 0, 4000 - run * 3.2 + n * 47); x -= Math.min(2.6, 2.6 / Math.max(1, (h - at(x - 2, y)) / 2)); }
        }
        const geo = new T.BufferGeometry(); for (const [k, l, n] of [["position", pos, 3], ["tint", col, 3], ["info", info, 3]]) geo.setAttribute(k, new T.BufferAttribute(new Float32Array(l), n));
        const size = { value: 900 }, dots = new T.Points(geo, new T.ShaderMaterial({
            ...additive, uniforms: { power: U.power, time: U.time, h: size },
            vertexShader: `attribute vec3 tint,info; varying vec3 vC; uniform float power,time,h; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); float d=-p.z, px=info.x*h/max(1.,d), few=clamp(px/2.1,.16,1.);
                float k=info.z<0.?.55+.45*sin(time*(1.2+fract(info.y)*1.6)+info.y*9.):.45+1.5*pow(.5+.5*sin(info.z*.045-time*2.2),6.);
                vC=tint*k*power*few*1.5; gl_Position=projectionMatrix*p; gl_PointSize=clamp(px,2.1,26.); }`,
            fragmentShader: `varying vec3 vC; void main(){ float q=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vC*(smoothstep(1.,.1,q)+smoothstep(.45,0.,q)),1.); }`
        }));
        dots.frustumCulled = false; dots.renderOrder = 3; g.add(dots);

        // ── The star on the peak ──
        const star = new T.Sprite(new T.SpriteMaterial({ ...additive, map: NR.canvasTex(256, 256, c => {
            const q = c.createRadialGradient(128, 128, 0, 128, 128, 128); q.addColorStop(0, "rgba(255,250,235,1)"); q.addColorStop(0.07, "rgba(255,236,190,.85)"); q.addColorStop(0.22, "rgba(255,196,110,.1)"); q.addColorStop(0.5, "rgba(255,180,90,.025)"); q.addColorStop(1, "rgba(255,170,80,0)"); c.fillStyle = q; c.fillRect(0, 0, 256, 256);
            c.translate(128, 128); c.globalCompositeOperation = "lighter";
            for (let i = 0; i < 8; i++) { const l = i % 2 ? 62 : 122, w = c.createLinearGradient(0, 0, l, 0); w.addColorStop(0, "rgba(255,244,215,.95)"); w.addColorStop(1, "rgba(255,220,150,0)"); c.fillStyle = w; c.beginPath(); c.moveTo(0, -3.4); c.lineTo(l, 0); c.lineTo(0, 3.4); c.fill(); c.rotate(Math.PI / 4); }
        }) }));
        star.position.set(peak[0], peak[1] + 9, peak[2]); star.renderOrder = 5; g.add(star);

        const up = new T.Vector3(0, 1, 0), dir = new T.Vector3();
        g.step = (dt, dark, height) => {
            U.time.value += dt; const t = U.time.value, p = U.power.value += (dark - U.power.value) * (1 - Math.exp(-dt * 1.2)); g.visible = true; size.value = height;
            for (const q of beams) { const a = q.pace ? q.turn + Math.sin(t * q.pace + q.phase * 2) * 0.75 : q.turn + t * 0.22, lean = q.pace ? q.lean + Math.sin(t * q.pace * 1.4 + q.phase) * 0.24 : q.lean + Math.sin(t * 0.3) * 0.14; dir.set(Math.cos(a) * Math.sin(lean), Math.cos(lean), Math.sin(a) * Math.sin(lean)); q.m.quaternion.setFromUnitVectors(up, dir); q.m.visible = p > 0.01; }
            glass.color.setRGB(0.3 + 2.2 * p, 0.3 + 2 * p, 0.34 + 2.4 * p); dots.visible = star.visible = p > 0.01; star.material.opacity = Math.min(1, p); star.scale.setScalar(74 + Math.sin(t * 1.7) * 7); star.material.rotation = Math.sin(t * 0.2) * 0.12;
        };
        return g;
    };
})();

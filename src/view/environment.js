/**
 * Sky, light and weather. One number (hour of day) drives everything:
 * sky gradient, sun or moon, fog, street lamps and lit windows.
 */
(function () {
    const T = THREE;
    const KEYS = [
        { h: 0,    top: 0x03060d, mid: 0x0a1420, low: 0x1b2530, sun: 0x8fb0d8, power: 0.6, sky: 0.6, lamps: 1, expo: 1.25 },
        { h: 5,    top: 0x08111f, mid: 0x1c2c3f, low: 0x4a4246, sun: 0x9fb4d0, power: 0.6, sky: 0.62, lamps: 1, expo: 1.2 },
        { h: 6.6,  top: 0x28466a, mid: 0x7d8794, low: 0xe8a06a, sun: 0xffb070, power: 2.0, sky: 0.6, lamps: 0.6, expo: 1.0 },
        { h: 9,    top: 0x2d6aa8, mid: 0x82aecf, low: 0xd5dfe2, sun: 0xfff0d8, power: 3.1, sky: 0.9, lamps: 0, expo: 0.85 },
        { h: 15,   top: 0x2767a8, mid: 0x7fb0d2, low: 0xd6e0e2, sun: 0xfff4e2, power: 3.3, sky: 0.95, lamps: 0, expo: 0.85 },
        { h: 17.8, top: 0x244466, mid: 0x8c8582, low: 0xf2a35c, sun: 0xff9a50, power: 2.6, sky: 0.6, lamps: 0.45, expo: 0.95 },
        { h: 19.2, top: 0x0d1a2c, mid: 0x34404f, low: 0xb9613a, sun: 0xff7a3c, power: 1.1, sky: 0.8, lamps: 1, expo: 1.2 },
        { h: 21,   top: 0x050a14, mid: 0x101c2a, low: 0x2f3540, sun: 0x8fb0d8, power: 0.6, sky: 0.62, lamps: 1, expo: 1.25 },
        { h: 24,   top: 0x03060d, mid: 0x0a1420, low: 0x1b2530, sun: 0x8fb0d8, power: 0.6, sky: 0.6, lamps: 1, expo: 1.25 }
    ];
    // Mirrored light is eased off before it blinds: up to KNEE it looks as it should, and nothing goes past KNEE + ROOM.
    const soft = v => `{ float m=max(${v}.r,max(${v}.g,${v}.b)); if(m>.32) ${v}*=(.32+.34*(1.-exp(-(m-.32)/.34)))/m; }`;
    T.ShaderChunk.lights_fragment_end += `\n${soft("reflectedLight.directSpecular")}\n${soft("reflectedLight.indirectSpecular")}
        #ifdef USE_CLEARCOAT\n${soft("clearcoatSpecularDirect")}\n${soft("clearcoatSpecularIndirect")}\n#endif\n`;

    const c1 = new T.Color(), c2 = new T.Color();
    const mix = (a, b, t, out) => out.copy(c1.setHex(a)).lerp(c2.setHex(b), t);

    class Environment {
        constructor(scene, renderer) {
            this.scene = scene; this.renderer = renderer; this.lamps = 1; this.rain = 0; this.hour = -1; this.expo = 1; this.lightDir = new T.Vector3(0, 1, 0);
            this.uniforms = {
                top: { value: new T.Color() }, mid: { value: new T.Color() }, low: { value: new T.Color() }, sunCol: { value: new T.Color() },
                sunDir: { value: new T.Vector3(0, 1, 0) }, moonDir: { value: new T.Vector3(0, 1, 0) }, sunUp: { value: 1 }, moonUp: { value: 0 }, stars: { value: 1 }, cloud: { value: 0 }, time: { value: 0 }
            };
            const skyMat = new T.ShaderMaterial({
                side: T.BackSide, depthWrite: false, fog: false, uniforms: this.uniforms,
                vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`,
                fragmentShader: `varying vec3 vD; uniform vec3 top,mid,low,sunCol,sunDir,moonDir; uniform float stars,cloud,time,sunUp,moonUp;
                    float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
                    vec3 h3(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
                    float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
                    // Stars live in cells on the sphere itself, so they stay round and even in every direction.
                    vec3 starLayer(vec3 d, float cells, float keep, float size){
                      vec3 c=floor(d*cells), r=h3(c); if(r.x>keep) return vec3(0.);
                      vec3 q=c+.25+.5*h3(c+19.); if(abs(length(q)-cells)>.22) return vec3(0.);   // keep the whole star inside its cell
                      vec3 p=normalize(q); float a=length(d-p);
                      float glint=.75+.25*sin(time*(1.5+r.y*3.)+r.z*40.), mag=.12+.88*pow(r.y,4.);
                      return mix(vec3(1.,.83,.66),vec3(.7,.83,1.),r.z)*smoothstep(size*(.6+mag),0.,a)*mag*glint; }
                    void main(){ vec3 d=normalize(vD); float y=max(d.y,0.);
                    vec3 c=mix(low,mid,smoothstep(0.,.16,y)); c=mix(c,top,smoothstep(.1,.62,y));
                    float s=max(dot(d,sunDir),0.)*sunUp; c+=sunCol*(pow(s,700.)*5.+pow(s,24.)*.28+pow(s,5.)*.1)*(1.-cloud*.85);
                    float k=0.;
                    if(d.y>.02){ vec2 u=d.xz/(d.y+.16); float f=n(u*1.5+time*.01)*.55+n(u*3.4)*.28+n(u*8.)*.17;
                      k=smoothstep(.52-cloud*.4,.82-cloud*.2,f)*smoothstep(.02,.2,d.y); }
                    float clear=(1.-k*.95)*smoothstep(.0,.22,d.y), m=dot(d,moonDir), R=.034;
                    vec3 mx=normalize(cross(vec3(0.,1.,0.),moonDir)), my=cross(moonDir,mx); vec2 q=vec2(dot(d,mx),dot(d,my))/R; float e=length(q);
                    float disc=m>0.?smoothstep(1.02,.96,e):0.;
                    if(stars>.01) c+=(starLayer(d,40.,.5,.0019)+starLayer(d,95.,.3,.0012)*.6)*min(stars,1.)*clear*(1.-disc)*(1.-.75*moonUp*pow(max(m,0.),30.))*1.7;
                    if(moonUp>.01&&m>0.){ float z=sqrt(max(0.,1.-e*e)); vec3 N=vec3(q,z);
                      float sea=smoothstep(.42,.68,n(q*1.7+3.1)*.65+n(q*4.3+9.)*.35), spots=n(q*9.+5.)*.5+n(q*19.)*.5;
                      float lit=smoothstep(-.08,.35,dot(N,normalize(vec3(.62,.3,.72))));
                      vec3 face=vec3(1.,.95,.85)*(1.05-.5*sea-.28*spots)*(.04+lit)*(.72+.28*z);
                      float veil=moonUp*(1.-k*.8)*(1.-cloud*.9)*smoothstep(.0,.06,d.y);
                      c=mix(c,face*.8,disc*veil); c+=vec3(.55,.68,.9)*(exp(-max(0.,e-1.)*.55)*.05+pow(m,90.)*.035)*veil*(1.-disc); }
                    c=mix(c,mix(mid,low,.45)*(.95+.35*s),k*.65*(1.-disc*.35));
                    gl_FragColor=vec4(c,1.); }`
            });
            this.sky = new T.Mesh(new T.SphereGeometry(10, 48, 32), skyMat);
            this.sky.renderOrder = 100;   // after everything solid, so that only the sky you can see is worked out
            this.sky.frustumCulled = false;
            scene.add(this.sky);
            this.skyScene = new T.Scene(); this.skyScene.add(new T.Mesh(this.sky.geometry, skyMat));
            this.pmrem = new T.PMREMGenerator(renderer);

            this.sun = new T.DirectionalLight(0xffffff, 1);
            this.sun.castShadow = true;
            this.sun.shadow.mapSize.set(2048, 2048);
            Object.assign(this.sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 420 });
            this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.05;
            this.fill = new T.HemisphereLight(0xffffff, 0x23282a, 0.5);
            scene.add(this.sun, this.sun.target, this.fill);
            scene.fog = new T.FogExp2(0x000000, 0.002);
            this.buildRain();
        }

        buildRain() {
            const N = 3200, pos = new Float32Array(N * 6), end = new Float32Array(N * 2);
            for (let i = 0; i < N; i++) {
                const x = Math.random() * 60 - 30, y = Math.random() * 30, z = Math.random() * 60 - 30;
                pos.set([x, y, z, x, y, z], i * 6); end[i * 2 + 1] = 1;
            }
            const g = new T.BufferGeometry();
            g.setAttribute("position", new T.BufferAttribute(pos, 3)); g.setAttribute("tip", new T.BufferAttribute(end, 1));
            this.rainU = { fall: { value: new T.Vector3() }, eye: { value: new T.Vector3() }, streak: { value: new T.Vector3() }, col: { value: new T.Color() } };
            this.lastEye = new T.Vector3(); this.eyeVel = new T.Vector3(); this.drop = new T.Vector3();
            this.rainMesh = new T.LineSegments(g, new T.ShaderMaterial({
                transparent: true, depthWrite: false, uniforms: this.rainU,
                vertexShader: `attribute float tip; uniform vec3 fall,eye,streak; varying float vA;
                    void main(){ vec3 q=mod(position+fall,vec3(60.,30.,60.))-vec3(30.,15.,30.);
                    vA=(1.-tip)*smoothstep(1.5,6.,length(q))*smoothstep(30.,16.,length(q)); vec3 p=q+eye+streak*tip; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
                fragmentShader: `varying float vA; uniform vec3 col; void main(){ gl_FragColor=vec4(col,.34*vA); }`
            }));
            this.rainMesh.frustumCulled = false; this.rainMesh.visible = false;
            this.scene.add(this.rainMesh);
        }

        set(hour, rain) {
            if (Math.abs(hour - this.hour) < 1e-4 && rain === this.rain) return;
            let i = 0;
            while (KEYS[i + 1].h < hour) i++;
            const a = KEYS[i], b = KEYS[i + 1], t = (hour - a.h) / (b.h - a.h), u = this.uniforms, f = k => NR.lerp(a[k], b[k], t);
            for (const k of ["top", "mid", "low"]) {
                mix(a[k], b[k], t, u[k].value);
                if (rain) { const v = u[k].value, g = (v.r + v.g + v.b) / 3; v.lerp(c1.setRGB(g * 0.8, g * 0.88, g * 0.96), 0.7).multiplyScalar(0.72); }
            }
            mix(a.sun, b.sun, t, u.sunCol.value);
            // Sun up from 05:48 to 19:48. The moon rises opposite the sunset, peaks after midnight and sets at dawn.
            const day = hour > 5.8 && hour < 19.8, ang = (hour - 5.8) / 14 * Math.PI, night = ((hour + 6.6) % 24) / 13.4;
            u.sunDir.value.set(Math.cos(ang) * 0.9, Math.max(-0.2, Math.sin(ang) * 0.95), -0.42).normalize();
            u.sunUp.value = NR.clamp(Math.min(hour - 5.5, 20 - hour) * 3, 0, 1);
            const arc = Math.min(1, night) * Math.PI;
            u.moonDir.value.set(Math.cos(arc) * 0.95, Math.sin(arc) * 0.6, 0.45).normalize();
            u.moonUp.value = night < 1 ? Math.min(1, f("lamps") * 1.3) * Math.min(1, Math.sin(arc) * 6) : 0;
            this.lightDir.copy(day ? u.sunDir.value : u.moonDir.value);
            this.lightDir.y = Math.max(day ? 0.06 : 0.28, this.lightDir.y); this.lightDir.normalize();
            u.stars.value = rain ? 0 : Math.max(0, 1 - f("sky")) * f("lamps") * 2.2;
            u.cloud.value = rain ? 1 : 0.12;
            this.sun.color.copy(u.sunCol.value); this.sun.intensity = f("power") * (rain ? 0.35 : 1);
            this.fill.color.copy(u.mid.value).lerp(c1.setRGB(0.75, 0.86, 1), 0.5); this.fill.intensity = f("sky") * 1.7;
            this.lamps = Math.max(f("lamps"), rain ? 0.6 : 0); this.expo = f("expo");
            this.scene.fog.color.copy(u.low.value).lerp(u.mid.value, 0.55);
            this.rainU.col.value.copy(u.low.value).lerp(c1.setRGB(0.75, 0.82, 0.9), 0.6);
            this.rain = rain;
            if (Math.abs(hour - (this.bakedHour ?? -9)) > 0.25 || rain !== this.bakedRain) {
                const old = this.baked;
                this.baked = this.pmrem.fromScene(this.skyScene, 0.02);
                this.scene.environment = this.baked.texture;
                if (old) old.dispose();
                this.bakedHour = hour; this.bakedRain = rain;
            }
            this.scene.environmentIntensity = f("sky") * 0.9;
            this.hour = hour;
        }

        /**
         * Rain falls in a box that travels with the camera. Drops move by their
         * own fall minus a share of the camera's motion, and each streak lies
         * exactly along that path, so the slant always matches the movement.
         */
        updateRain(dt, eye) {
            const U = this.rainU;
            if (dt > 0) {
                const v = this.drop.copy(eye).sub(this.lastEye).divideScalar(dt);
                if (v.length() < 130) this.eyeVel.lerp(v.clampLength(0, 60), 1 - Math.exp(-5 * dt));   // ignore camera cuts
                this.lastEye.copy(eye);
            }
            const d = this.drop.set(1.6, -17, 0.8).addScaledVector(this.eyeVel, -0.3);
            U.fall.value.addScaledVector(d, dt);
            for (const [k, n] of [["x", 60], ["y", 30], ["z", 60]]) U.fall.value[k] = ((U.fall.value[k] % n) + n) % n;
            U.streak.value.copy(d).multiplyScalar(-0.032);
            U.eye.value.copy(eye);
        }

        update(dt, camera, focus) {
            this.uniforms.time.value += dt;
            this.updateRain(dt, camera.position);
            const step = 140 / 2048;                              // snap so shadow edges do not shimmer
            const fx = Math.round(focus.x / step) * step, fz = Math.round(focus.z / step) * step;
            this.sun.target.position.set(fx, focus.y, fz);
            this.sun.position.set(fx, focus.y, fz).addScaledVector(this.lightDir, 220);
        }
    }
    NR.Environment = Environment;
})();

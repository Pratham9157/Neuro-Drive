/**
 * Draws the living city: people, taxis, traffic glow, and what the car being
 * watched can see. Adds its methods to View, which owns the renderer, the
 * cameras and the weather.
 */
(function () {
    const T = THREE, { HeroCar, TrafficView, setInstance, instanced } = NR.Models;

    /** How high a passenger's feet are: on the pavement, on the road, or stepping between the two. */
    const stepUp = r => { const a = r.at.lane.at(r.at.s).a; return 0.14 * NR.clamp(((r.y - r.at.py) * Math.cos(a) - (r.x - r.at.px) * Math.sin(a) + 1.7) / 0.4, 0, 1); };
    const SPARE = 41, ME = 40;                                     // places in the crowd kept for passengers, and the last of them for the player on foot

    /** A crowd in one draw call. The vertex shader swings arms and legs from how far each person has walked. */
    class People extends T.Group {
        constructor(max) {
            super(); this.max = max;
            const parts = [], add = (g, part, limb = 0, pivot = 0) => {
                g = g.toNonIndexed(); g.deleteAttribute("uv");
                const n = g.attributes.position.count, a = new Float32Array(n * 3);
                for (let i = 0; i < n; i++) a.set([part, limb, pivot], i * 3);
                g.setAttribute("bone", new T.BufferAttribute(a, 3)); parts.push(g);
            };
            const box = (w, h, d, x, y, z) => new T.BoxGeometry(w, h, d).translate(x, y, z);
            add(new T.SphereGeometry(0.125, 10, 8).scale(1, 1.15, 1).translate(0.01, 1.6, 0), 0); add(new T.SphereGeometry(0.135, 10, 6, 0, 6.3, 0, 1.7).translate(-0.02, 1.63, 0), 3);
            add(new T.CylinderGeometry(0.055, 0.06, 0.12, 6).translate(0, 1.48, 0), 0);
            add(new T.CylinderGeometry(0.19, 0.15, 0.62, 8).scale(0.72, 1, 1.12).translate(0, 1.15, 0), 1);
            for (const s of [-1, 1]) { add(new T.BoxGeometry(0.15, 0.82, 0.14, 1, 6, 1).translate(0, 0.45, s * 0.09), 2, s, 0.85); add(box(0.24, 0.08, 0.12, 0.04, 0.05, s * 0.09), 3, s, 0.85); add(box(0.1, 0.56, 0.1, 0, 1.14, s * 0.255), 1, -s, 1.4); add(box(0.09, 0.12, 0.09, 0, 0.82, s * 0.255), 0, -s, 1.4); }
            const geo = T.mergeGeometries(parts), R = NR.rng(77), attr = (name, size, fill) => { const a = new T.InstancedBufferAttribute(new Float32Array(max * size), size); for (let i = 0; i < max; i++) a.array.set(fill(i), i * size); geo.setAttribute(name, a); return a; };
            const col = (h, s, l) => { const c = new T.Color().setHSL(h, s, l); return [c.r, c.g, c.b]; };
            attr("shirt", 3, i => i === max - 1 ? [1, 0.2, 0.02] : col(R(), 0.2 + R() * 0.5, 0.18 + R() * 0.45)); attr("pants", 3, () => col(0.58 + R() * 0.1, R() * 0.35, 0.08 + R() * 0.22));
            attr("skin", 3, () => { const t = R(); return col(0.065, 0.45, 0.16 + t * 0.5); }); attr("hair", 3, () => col(0.07, 0.4, 0.03 + R() ** 3 * 0.3));
            this.walk = attr("walk", 2, () => [0, 0]).setUsage(T.DynamicDrawUsage);
            const mat = new T.MeshStandardMaterial({ roughness: 0.85 });
            mat.onBeforeCompile = s => {
                s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nattribute vec3 bone,shirt,pants,skin,hair; attribute vec2 walk; varying vec3 vCloth;`)
                    .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>\nfloat sw=bone.y*sin(walk.x*4.4)*clamp(walk.y,0.,1.)*.62; bool arm=bone.z>1.&&bone.y!=0., leg=bone.z<1.&&bone.y!=0.;\n                        if(arm&&(walk.y>1.5||walk.y<-4.5)) sw=walk.y<-5.5?1.25+bone.y*.12:.42; else if(walk.y<-3.5&&walk.y>-4.5) sw=leg?(bone.y>0.?1.5:.06):arm?1.05+sin(walk.x+bone.y)*.18:0.; else if(walk.y<-2.5&&walk.y>-3.5) sw=leg?bone.y*(.2+.45*sin(walk.x*1.3+bone.y)):arm?1.3*sin(walk.x*1.7+bone.y*2.1)-.5:0.;\n                        else if(walk.y<0.&&walk.y>-2.5&&bone.y>0.&&bone.z>1.) sw=walk.y<-1.5?1.62+sin(walk.x)*.05:2.7+sin(walk.x)*.35; float cw=cos(sw),zw=sin(sw); objectNormal.xy=mat2(cw,zw,-zw,cw)*objectNormal.xy;
                        bool kneel=leg&&walk.y<-3.5&&walk.y>-4.5;`)
                    .replace("#include <begin_vertex>", `#include <begin_vertex>\nif(kneel){ float q=.45-transformed.y; if(q>0.){ float b=min(1.,q*9.)*1.5; transformed=vec3(transformed.x*cos(b)-q*sin(b),.45-q*cos(b)-transformed.x*sin(b),transformed.z); } }   // one knee down, the other up\n                        transformed.y-=bone.z; transformed.xy=mat2(cw,zw,-zw,cw)*transformed.xy; transformed.y+=bone.z+abs(sin(walk.x*4.4))*.03*clamp(walk.y,0.,1.);
                        vCloth=bone.x<.5?skin:bone.x<1.5?shirt:bone.x<2.5?pants:hair;`);
                s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vCloth;`).replace("#include <color_fragment>", `#include <color_fragment>\ndiffuseColor.rgb=vCloth;`);
            };
            this.body = instanced(geo, mat, max); this.body.castShadow = true;
            const dome = T.mergeGeometries([new T.ConeGeometry(0.62, 0.26, 8, 1, true).translate(0, 2.06, 0), new T.CylinderGeometry(0.012, 0.012, 0.95, 4, 1, true).translate(0, 1.6, 0)]);
            this.brolly = instanced(dome, new T.MeshStandardMaterial({ roughness: 0.5, side: T.DoubleSide }), max);
            for (let i = 0; i < max; i++) this.brolly.setColorAt(i, new T.Color().setHSL(R(), R() < 0.5 ? 0.6 : 0.05, 0.12 + R() * 0.35));
            this.add(this.body, this.brolly);
        }
        /** One person, for a small group of known size: put() each, then finish(how many). */
        put(n, x, y, a, phase, stride, h) { setInstance(this.body, n, x, y, a, 1, h); this.walk.array[n * 2] = phase; this.walk.array[n * 2 + 1] = stride; }
        finish(n) { this.body.count = n; this.body.instanceMatrix.needsUpdate = this.walk.needsUpdate = true; }
        /** part: shirt, pants, skin or hair (which is also the shoes). */
        paint(i, part, rgb) { this.body.geometry.attributes[part].array.set(rgb, i * 3); }
        /** Somebody who has been knocked down: p.hurt says how high their middle is and how far they have turned over. */
        lie(n, p, k, ground) {
            const h = p.hurt, x = NR.lerp(p.px, p.x, k), y = NR.lerp(p.py, p.y, k), a = NR.lerpAngle(p.pa, p.a, k), t = NR.lerp(h.ptilt, h.tilt, k), s = Math.sin(t) * 0.9;
            setInstance(this.body, n, x + Math.cos(a) * s, y + Math.sin(a) * s, a, 1, ground(x, y) + NR.lerp(h.pz, h.z, k) - 0.9 * Math.cos(t) + (h.state !== "carried" && this.path && this.path(x, y) ? 0.14 : 0), t); setInstance(this.brolly, n, 0, 0, 0, 0, -9);
            this.walk.array[n * 2] = h.flail; this.walk.array[n * 2 + 1] = h.state === "carried" ? 0 : -3;
        }
        /** extras: passengers, { px, py, a, near, look } and walk when on the move. `look` picks their clothes, so they keep them. idle: people who only stand about. beast: the monster while people can see it, and they all point at it. */
        update(sim, k, rain, extras, idle, time, beast) {
            const ground = sim.city.ground || (() => 0); this.path = (x, y) => sim.city.onPath(x, y);
            let n = 0;
            const put = (x, y, a, phase, stride, h, size = 1) => {
                h += ground(x, y);
                setInstance(this.body, n, x, y, a, size, h); setInstance(this.brolly, n, x + Math.cos(a) * 0.16 + Math.sin(a) * -0.2, y + Math.sin(a) * 0.16 + Math.cos(a) * 0.2, a, size, h);
                this.walk.array[n * 2] = phase; this.walk.array[n * 2 + 1] = stride; n++;
            };
            for (const p of sim.people) {
                if (p.hurt) { if (p.hurt.state === "inside") put(0, 0, 0, 0, 0, -9, 0); else { this.lie(n, p, k, ground); n++; } continue; }
                const x = NR.lerp(p.px ?? p.x, p.x, k), y = NR.lerp(p.py ?? p.y, p.y, k), cross = p.angry > 0 && !p.road && p.scared < 2.6, amazed = beast && p.gaze > sim.time && !p.road && !p.watch;   // shakes a fist at the car
                if (amazed) { put(x, y, Math.atan2(beast.y - y, beast.x - x), time * 5 + p.id, -2, 0.14); continue; }
                put(x, y, cross ? Math.atan2(p.at.y - y, p.at.x - x) : p.a, cross ? time * 13 : p.walk + (p.scared > 2.5 ? time * 3 : 0), cross ? -1 : p.vf || p.scared > 2.5 ? 1 : 0, p.road ? 0 : 0.14);
            }
            for (const w of idle) { const see = beast && w.river, a = see ? Math.atan2(beast.y - w.py, beast.x - w.px) : w.a; put(w.px, w.py, a, time * 4 + w.px, see ? -2 : w.near && time % 9 < 3 ? -1 : 0, w.river ? 0.14 : 0.2); }
            const first = n; for (let i = 0; i < SPARE; i++) put(0, 0, 0, 0, 0, -9, 0);
            for (const w of extras) { n = w.me ? this.max - 1 : first + w.look % (SPARE - 1); put(w.px, w.py, w.a, w.walk ?? time * 5, w.point ? -2 : w.walk !== undefined ? (w.vf ? 1 : 0) : w.near ? -1 : 0, w.h ?? 0.14); }   // stand still, and wave once the taxi is close
            // The player has the very last place, so that their clothes never change.
            n = first + SPARE - 1; while (n < this.max - 1) put(0, 0, 0, 0, 0, -9, 0);
            if (!extras.some(w => w.me)) put(0, 0, 0, 0, 0, -9, 0);
            n = this.max; this.body.count = n; this.brolly.count = rain ? n : 0;
            this.body.instanceMatrix.needsUpdate = this.brolly.instanceMatrix.needsUpdate = this.walk.needsUpdate = true;
        }
    }

    NR.People = People;

    /** A taxi: the racing car's body with a sensor pod, or a lit sign for the player. */
    function cab(color, mine) {
        const c = new HeroCar(color), pod = new T.Mesh(mine ? new T.BoxGeometry(0.3, 0.2, 0.85).translate(-0.4, 1.4, 0) : new T.CylinderGeometry(0.17, 0.2, 0.2, 14).translate(-0.35, 1.4, 0), mine ? new T.MeshBasicMaterial({ color: new T.Color(2.4, 1.5, 0.3) }) : new T.MeshStandardMaterial({ color: 0x15181a, roughness: 0.3 }));
        c.pose.add(pod); c.pod = pod;
        if (!mine) { const ring = new T.Mesh(new T.CylinderGeometry(0.205, 0.205, 0.05, 14, 1, true).translate(-0.35, 1.42, 0), new T.MeshBasicMaterial({ color: new T.Color(0.3, 1.8, 2.2) })); c.pose.add(ring); }
        // The kerbside back door, hinged at its front edge. Shut, it is part of the body and not drawn.
        const door = c.door = new T.Group(); door.position.set(0.12, 0, 0.9); door.visible = false; door.add(new T.Mesh(new T.BoxGeometry(1.05, 0.5, 0.06).translate(-0.52, 0.62, 0), c.paint)); c.swing = 0; c.pose.add(door);
        door.children[0].castShadow = true;
        // Hazard lights, only there when something has hit it.
        c.hazard = new T.Mesh(T.mergeGeometries([2.05, -2.15].flatMap(x => [-0.82, 0.82].map(z => new T.BoxGeometry(0.2, 0.12, 0.26).translate(x, 0.66, z)))), new T.MeshBasicMaterial({ color: new T.Color(4, 1.6, 0.1) })); c.hazard.visible = false; c.pose.add(c.hazard);
        return c;
    }

    const SOOT = new T.Color(0x0c0c0d);
    const RIBBON = 70, BOXES = 48, EDGES = [0, 1, 1, 3, 3, 2, 2, 0, 4, 5, 5, 7, 7, 6, 6, 4, 0, 4, 1, 5, 2, 6, 3, 7];

    Object.assign(NR.View.prototype, {
        enterCity(sim) {
            if (!this.cityscape) this.buildCity(sim.city);
            this.trackLand = this.land; this.scene.remove(this.land); this.land = this.cityscape;
            this.scene.add(this.cityscape, this.cityLayer);
            this.leader.visible = this.beams.visible = this.dots.visible = this.ghosts.visible = this.phantom.visible = false; this.cans.count = this.canGlow.count = this.marks.count = this.markAt = 0;
            for (const r of this.racers) r.visible = false;
            this.wide = false; this.snap = true; this.inCity = sim.city;
        },
        leaveCity() {
            if (!this.inCity) return;
            this.scene.remove(this.cityscape, this.cityLayer);
            this.land = this.trackLand; this.scene.add(this.land); this.inCity = null; this.baseH = this.tilt = 0; this.snap = true;
            this.marks.count = this.markAt = 0; this.flair.snowU.value = 0;   // trees share a material with the tracks
        },

        buildCity(city) {
            this.inCity = city; this.cityscape = new NR.Cityscape(city);
            const lift = (x, y, a) => this.lift(x, y, a);
            const L = this.cityLayer = new T.Group();
            this.crowd = new People(330); this.print = new NR.Footprint(this.cityscape, city); this.watchers = this.lookouts(city); this.bubbles = []; this.words = new Map(); this.parked = new TrafficView(Math.max(420, city.parked.length + 1));
            this.parked.update(new Float32Array(city.parked.flatMap(c => [c.x, c.y, c.a, c.type, 0])), 0, lift);
            for (const parts of this.parked.kinds) { parts[0].castShadow = false; parts[3].visible = parts[4].visible = false; }   // lights off
            this.cabs = []; this.flair = new NR.Cosmetics(this); this.works = new Map(); this.repairs = new NR.Repairs(this, this.cityscape); this.rescue = new NR.Rescues(this, this.cityscape); this.lots = new Map(); this.away = new Set(); const nth = [0, 0]; for (const c of city.parked) this.lots.set(c, nth[c.type]++);
            // Headlight pools on the road for everyday traffic. Far cheaper than real lights, and at this size nobody can tell.
            this.beamPool = instanced(new T.PlaneGeometry(13, 6).rotateX(-Math.PI / 2).translate(8, 0.06, 0), new T.MeshBasicMaterial({ map: NR.glowTex(), color: 0xfff0d0, transparent: true, opacity: 0.3, blending: T.AdditiveBlending, depthWrite: false }), 140);
            this.beamPool.renderOrder = 2;

            // The planned route, as a ribbon of moving chevrons.
            const g = new T.BufferGeometry(), uv = new Float32Array(RIBBON * 4), idx = [];
            for (let i = 0; i < RIBBON; i++) { uv.set([0, i * 2, 1, i * 2], i * 4); if (i) { const a = i * 2 - 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
            this.ribPos = new T.BufferAttribute(new Float32Array(RIBBON * 6), 3).setUsage(T.DynamicDrawUsage);
            g.setAttribute("position", this.ribPos); g.setAttribute("uv", new T.BufferAttribute(uv, 2)); g.setIndex(idx);
            this.ribU = { tint: { value: new T.Color() }, time: { value: 0 }, reach: { value: 100 } };
            this.ribbon = new T.Mesh(g, new T.ShaderMaterial({
                transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: this.ribU, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5,
                vertexShader: `varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
                fragmentShader: `varying vec2 vU; uniform vec3 tint; uniform float time,reach; void main(){ float x=abs(vU.x-.5)*2., c=fract((vU.y+x*.9)/4.-time*1.6);
                    float a=(.26+.6*smoothstep(.5,.62,c)*smoothstep(1.,.88,c))*smoothstep(1.,.8,x)*smoothstep(0.,5.,vU.y)*smoothstep(reach,reach*.55,vU.y); if(a<.01) discard; gl_FragColor=vec4(tint,a); }`
            }));
            this.ribbon.frustumCulled = false; this.ribbon.renderOrder = 3;

            // Outlines around whatever the car has noticed, and a glowing wall where it means to stop.
            const b = new T.BufferGeometry();
            this.boxPos = new T.BufferAttribute(new Float32Array(BOXES * 24 * 3), 3).setUsage(T.DynamicDrawUsage); this.boxCol = new T.BufferAttribute(new Float32Array(BOXES * 24 * 3), 3).setUsage(T.DynamicDrawUsage);
            b.setAttribute("position", this.boxPos); b.setAttribute("color", this.boxCol);
            this.outlines = new T.LineSegments(b, new T.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9 })); this.outlines.frustumCulled = false;
            const fade = NR.canvasTex(4, 64, (c, w, h) => { const q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, "rgba(255,255,255,0)"); q.addColorStop(1, "rgba(255,255,255,1)"); c.fillStyle = q; c.fillRect(0, 0, w, h); });
            const glow = (geo, color) => new T.Mesh(geo, new T.MeshBasicMaterial({ map: fade, color, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
            this.stopWall = glow(new T.PlaneGeometry(4, 1.5).rotateY(-Math.PI / 2).translate(0, 0.75, 0), new T.Color(3, 0.25, 0.15));
            this.goal = new T.Group(); this.goalBeam = glow(new T.CylinderGeometry(1.7, 1.7, 16, 28, 1, true).translate(0, 8, 0), new T.Color(2, 1, 0.2));
            this.goalRing = new T.Mesh(new T.RingGeometry(2.6, 3.1, 40).rotateX(-Math.PI / 2).translate(0, 0.2, 0), new T.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.6 }));
            this.goal.add(this.goalBeam, this.goalRing);
            L.add(this.repairs, this.rescue, this.crowd, this.parked, this.beamPool, this.ribbon, this.outlines, this.stopWall, this.goal);
        },

        /** Shows or hides a parked car in its row. A crash takes it out of there, and the crane brings it back. */
        park(c, on) { const i = this.lots.get(c), L = this.lift(c.x, c.y, c.a); for (const p of this.parked.kinds[c.type]) { setInstance(p, i, c.x, c.y, c.a, on ? 1 : 0, on ? L.h : -9, L.p); p.instanceMatrix.needsUpdate = true; } },
        /** How a loose car lies, for drawing. */
        lying(c, k) { const w = c.wreck, roll = NR.lerp(w.proll, w.roll, k); return { roll, b: NR.carMiddle(c), rise: NR.carRise(c, roll) + NR.lerp(w.pz, w.z, k), flash: w.bad && !w.held && !w.burnt, colour: w.char > 0.02 ? (c.ash = c.ash || new T.Color()).copy(c.home ? this.parked.colourOf(c.type, this.lots.get(c)) : this.traffic.colourOf(c.type, this.cabNo.get(c) || 0)).lerp(SOOT, w.char) : null }; },

        /** focus: the driver being watched. overlay: show what it sees. */
        drawCity(sim, focus, k, dt, overlay) {
            const time = sim.time + k * NR.DT, cars = sim.loose.length ? sim.cars.concat(sim.loose) : sim.cars, loose = sim.wrecks.length ? new Map() : null, data = new Float32Array(cars.length * 5), n = this.env.lamps > 0.25 ? cars.length : 0;
            const nth = [0, 0, 0]; this.cabNo = this.cabNo || new Map(); if (loose) for (const c of cars) this.cabNo.set(c, nth[c.type]++);
            cars.forEach((c, i) => {
                const x = NR.lerp(c.px, c.x, k), y = NR.lerp(c.py, c.y, k), a = NR.lerpAngle(c.pa, c.a, k);
                data.set([x, y, a, c.type, c.stun > 0 ? (time % 1.6 < 0.8 ? 1 : -1) : c.signal], i * 5);
                if (c.wreck) { const w = this.lying(c, k); if (c.home && !w.colour) w.colour = this.parked.colourOf(c.type, this.lots.get(c)); loose.set(i, w); }
                if (n) { const L = this.lift(x, y, a); setInstance(this.beamPool, i, x, y, a, c.home || c.wreck && (c.wreck.z > 0.1 || Math.abs(Math.sin(c.wreck.roll / 2)) > 0.2) ? 0 : 1, L.h, L.p); }
            });
            for (const c of sim.loose) if (!this.away.has(c)) { this.away.add(c); this.park(c, false); }
            for (const c of this.away) if (!c.moved) { this.away.delete(c); this.park(c, true); }
            this.traffic.update(data, time, (x, y, a) => this.lift(x, y, a), loose); this.cityscape.farLights.cars(data, (x, y) => sim.city.ground(x, y));
            for (const q of sim.closures) if (q.ready && !this.works.has(q)) { const b = q.lane.bridge, p = new NR.ClosureProps(q, b && (x => sim.city.deck(b, q.x + Math.cos(q.lane.a) * x))); this.works.set(q, p); this.cityLayer.add(p); }
            for (const [q, p] of this.works) if (sim.closures.includes(q)) p.animate(time, this); else { this.cityLayer.remove(p); p.dispose(); this.works.delete(q); }
            this.repairs.update(sim, k, dt, time); this.rescue.update(sim, k, dt, time);
            this.beamPool.count = n; this.beamPool.instanceMatrix.needsUpdate = true; this.beamPool.material.opacity = 0.34 * this.env.lamps;
            while (this.cabs.length < sim.drivers.length) { const mine = sim.drivers[this.cabs.length] === sim.player, c = cab(mine ? 0xff7a1f : 0xe9eef0, mine); this.cabs.push(c); this.cityLayer.add(c); }
            let pose = null;
            const waiting = [];
            sim.drivers.forEach((d, i) => {
                const c = d.car, x = NR.lerp(c.px, c.x, k), y = NR.lerp(c.py, c.y, k), a = NR.lerpAngle(c.pa, c.a, k);
                const L = this.lift(x, y, a), h = L.h, tilt = L.p, cab = this.cabs[i], mates = sim.riders.filter(r => r.d === d);
                cab.place(x, y, a, c, dt, h, tilt); this.baseH = h; this.tilt = tilt; cab.hazard.visible = !!c.wreck && c.wreck.bad && !c.wreck.held && !c.wreck.burnt && time % 0.8 < 0.45;
                if (c.wreck) { const w = this.lying(c, k); cab.rotation.x = w.roll; cab.updateMatrix(); const e = cab.matrix.elements; cab.position.x -= w.b * e[4]; cab.position.y += w.b + w.rise - w.b * e[5]; cab.position.z -= w.b * e[6]; }
                const soot = c.wreck ? c.wreck.char : 0; if (soot || cab.soot) { cab.tone = cab.tone || cab.paint.color.clone(); cab.paint.color.copy(cab.tone).lerp(SOOT, soot); cab.paint.clearcoat = 1 - soot; cab.soot = soot; }
                // The door opens for anyone within reach of it.
                const by = sim.door(c), open = mates.some(r => !r.gone && Math.hypot(r.x - by.x, r.y - by.y) < 1.5) || d.hold > 0.35 && d.job && d.job.boarding && mates.some(r => r.in);
                cab.swing = NR.clamp(cab.swing + (open ? 3.2 : -3.2) * dt, 0, 1); cab.door.visible = cab.swing > 0.01; cab.door.rotation.y = cab.swing * 1.15;
                for (const r of mates) if (!r.in) waiting.push({ px: NR.lerp(r.px, r.x, k), py: NR.lerp(r.py, r.y, k), a: r.a, walk: r.walk, vf: r.vf, look: r.look, h: stepUp(r) });
                if (d === focus) pose = { x, y, a, h, tilt };
                if (d === sim.player) this.flair.update(dt, x, y, a, c);
                if (dt > 0 && (d === sim.player || d === focus)) this.carEffects(x, y, a, c, dt);
                const j = d.job;
                if (d === sim.player && sim.walker) { const w = sim.walker, px = NR.lerp(w.px, w.x, k), py = NR.lerp(w.py, w.y, k); this.walker = this.walker || { turn: v => { const q = sim.walker; if (q) q.yaw += v; }, clear: (u, v) => sim.walkable(u, v) }; const inside = !!w.cabin && w.rise > 0.6, high = w.cabin ? this.cityscape.hill.cable.feet(w, px, py, (1 - k) * NR.DT) : sim.footing(px, py); if (!inside) this.walker.outside = false; Object.assign(this.walker, { x: px, y: py, yaw: w.yaw, ride: inside, h: this.walker.h === undefined || w.cabin ? high : NR.lerp(this.walker.h, high, Math.min(1, dt * 12)) }); if (d !== focus || (inside ? this.walker.outside || this.gaze : this.mode !== "cockpit")) waiting.push({ me: true, px, py, a: this.gaze ? Math.atan2(this.gaze.y - py, this.gaze.x - px) : w.a, walk: w.walk, vf: w.vf, point: !!this.gaze, h: this.walker.h - (sim.city.ground ? sim.city.ground(px, py) : 0) }); }
                if (j && j.state === "pickup" && !j.boarding) waiting.push({ look: j.look, px: j.at.px, py: j.at.py, a: Math.atan2(y - j.at.py, x - j.at.px), near: Math.hypot(x - j.at.px, y - j.at.py) < 45 });
                // On a tour they step out and look at the sight, then wave when they want to go.
                if (j && j.state === "visit") waiting.push({ look: j.look, px: j.at.px, py: j.at.py, a: Math.atan2(j.sight.y - j.at.py, j.sight.x - j.at.px), near: j.lost });
            });
            if (!sim.walker) this.walker = null;
            const strolling = this.walker; if (focus !== sim.player) this.walker = null;   // watching another car meanwhile
            this.baseH = pose.h; this.tilt = pose.tilt;
            const river = this.cityscape.river, beast = river.up > 0.35 ? { x: river.beast.position.x, y: river.beast.position.z } : null; if (this.gaze) this.gaze.t += dt;
            this.cityscape.hill.cable.draw(sim, k, time, this.camera.position); this.crowd.update(sim, k, this.rain, waiting, this.watchers, time, beast); this.drawBubbles(dt);
            const was = this.sight; this.sight = focus.job && focus.job.state === "visit" && !focus.job.lost ? focus.job.sight : focus.roam && focus.parkedAt || null; this.sightAt = this.sight && (focus.job ? focus.job.at : this.sight.near || this.sight.at);
            if (this.sight !== was) Object.assign(this.turn, { yaw: 0, pitch: 0, zoom: 1, used: false });
            if (this.sight && this.sight.id === "monster") this.cityscape.river.call();
            this.shoot(focus);
            this.moveCamera(dt, pose.x, pose.y, pose.a, focus.car.vf, false);
            sim.drivers.forEach((d, i) => { this.cabs[i].visible = !(d === focus && this.leaderHidden); });
            this.walker = strolling;
            this.drawPlan(focus, time, overlay);
            this.cityscape.animate(dt, time, this.hour, sim.draw);
            this.finish(dt, pose.x, pose.y, pose.a, focus.car.vf);
        },

        /** People who stand by the river all day, on both banks, hoping to see the monster. Added to the ones at the viewpoint on the mountain. */
        lookouts(city) {
            const q = city.sights.find(s => s.id === "monster"), V = city.river, r = NR.rng(14), out = this.cityscape.hill.tourists.slice(); if (!q) return out;
            for (const [x, a, y0] of [[V.x0 - 0.9, 0, q.y - 46], [V.x1 + 0.9, Math.PI, q.y - 30]]) for (let i = 0; i < (a ? 6 : 8); i++) out.push({ px: x + (a ? 1 : -1) * r() * 0.7, py: y0 + i * 11 + r() * 4 - (i % 2) * 8, a: a + r.range(-0.4, 0.4), near: false, river: true });
            return out;
        },

        /** Put words over someone's head for a moment. */
        say(person, words) {
            if (!this.words.has(words)) this.words.set(words, NR.canvasTex(512, 160, (g, w) => {
                g.font = "800 58px Bahnschrift, 'Arial Narrow', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
                const half = Math.min(250, g.measureText(words).width / 2 + 30); g.fillStyle = "#fffdf6"; g.beginPath(); g.roundRect(w / 2 - half, 6, half * 2, 104, 26); g.moveTo(w / 2 - 18, 108); g.lineTo(w / 2 + 2, 150); g.lineTo(w / 2 + 22, 108); g.fill();
                g.fillStyle = "#c22a14"; g.fillText(words, w / 2, 61, half * 2 - 30);
            }));
            let b = this.bubbles.find(q => q.life <= 0);
            if (!b) { if (this.bubbles.length > 5) return; b = { life: 0, s: new T.Sprite(new T.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false })) }; b.s.renderOrder = 9; b.s.center.set(0.5, 0); this.bubbles.push(b); this.cityLayer.add(b.s); }
            b.s.material.map = this.words.get(words); b.s.material.needsUpdate = true; b.person = person; b.life = 2.2;
        },
        drawBubbles(dt) {
            for (const b of this.bubbles) {
                b.life -= dt; b.s.visible = b.life > 0; if (!b.s.visible) continue;
                const p = { x: b.person.x ?? b.person.px, y: b.person.y ?? b.person.py }, pop = Math.min(1, (2.2 - b.life) * 9), far = NR.clamp(this.camera.position.distanceTo(b.s.position) / 14, 0.8, 2.6), bright = 1 - this.env.lamps * 0.35;
                b.s.position.set(p.x, this.inCity.ground(p.x, p.y) + 2.15, p.y); b.s.scale.set(2.5 * far * pop, 0.78 * far * pop, 1); b.s.material.opacity = Math.min(1, b.life * 3); b.s.material.color.setScalar(bright);
            }
        },

        drawPlan(d, time, overlay) {
            const G = d.sim.city.ground || (() => 0), r = d.route, P = this.ribPos.array, p = {}, left = Math.max(0, r.left()), reach = Math.min((RIBBON - 1) * 2, left + 1), auto = d.auto, u = d.control.throttle;
            for (let i = 0; i < RIBBON; i++) {
                r.at(Math.min(i * 2, left), p);
                const w = 0.85, ox = -Math.sin(p.a) * w, oy = Math.cos(p.a) * w;
                const h = G(p.x, p.y) + 0.065;
                P.set([p.x - ox, h, p.y - oy, p.x + ox, h, p.y + oy], i * 6);
            }
            this.ribPos.needsUpdate = true; this.ribbon.visible = !d.roam || auto || !!d.target;        // nowhere to go, nothing to show
            this.ribU.reach.value = Math.max(8, reach); this.ribU.time.value = time * 0.35;
            // Blue while it accelerates or cruises, warming to red as the brain brakes.
            const brake = auto ? NR.clamp(-u * 2.2, 0, 1) : 0;
            this.ribU.tint.value.setRGB(0.15 + brake * 2.2, 0.75 - brake * 0.5, 1.9 - brake * 1.7).multiplyScalar(0.5 + 0.6 * this.env.lamps);
            const j = d.job || d.target && { state: "ride", at: d.target }, s = d.seen, wall = overlay && s.stop < NR.CITY_SEE - 1 && s.why !== "arriving";
            this.goal.visible = !!j && (j.lost || j.state !== "visit" && j.state !== "return");
            if (j) { this.goal.position.set(j.at.x, G(j.at.x, j.at.y), j.at.y); const c = j.state === "pickup" ? [1, 0.5, 0.1] : [0.1, 0.65, 1.1]; this.goalBeam.material.color.setRGB(...c).multiplyScalar(NR.clamp((this.camera.position.distanceTo(this.goal.position) - 12) / 30, 0, 1)); this.goalRing.material.color.setRGB(...c); this.goalRing.scale.setScalar(1 + Math.sin(time * 3) * 0.06); }
            this.stopWall.visible = wall;
            if (wall) { r.at(s.stop + NR.CAR.length / 2 + 0.6, p); this.stopWall.position.set(p.x, G(p.x, p.y), p.y); this.stopWall.rotation.y = -p.a; }
            this.outlines.visible = overlay && !this.leaderHidden && !this.gaze;
            if (this.outlines.visible) this.drawOutlines(d);
        },

        drawOutlines(d) {
            const c = d.car, sim = d.sim, G = sim.city.ground || (() => 0), near = [];
            const look = (o, l, w, h, y) => { const q = Math.hypot(o.x - c.x, o.y - c.y); if (o !== c && q < 46) near.push([q, o, l, w, h, y + G(o.x, o.y)]); };
            for (const o of sim.movers) look(o, o.length + 0.3, o.width + 0.25, o.type === 2 ? 3.4 : 1.65, 0.1);
            for (const p of sim.people) if (!p.hurt || p.hurt.state !== "inside") look(p, 0.6, 0.75, 1.85, p.road ? 0 : 0.14);
            near.sort((a, b) => (b[1] === d.seen.who) - (a[1] === d.seen.who) || a[0] - b[0]);
            const V = new Float32Array(24), n = Math.min(BOXES, near.length), P = this.boxPos.array, C = this.boxCol.array;
            for (let i = 0; i < n; i++) {
                const [q, o, l, w, h, y] = near[i], cs = Math.cos(o.a), sn = Math.sin(o.a), hot = o === d.seen.who, f = NR.clamp(1.3 - q / 46, 0.1, 1) * (0.45 + 0.35 * this.env.lamps), col = hot ? [2.4, 0.5, 0.12] : o.road ? [1.6 * f, 1.2 * f, 0.3 * f] : [0.35 * f, 0.75 * f, 0.95 * f];
                for (let v = 0; v < 8; v++) { const a = (v & 1 ? 0.5 : -0.5) * l, b = (v & 2 ? 0.5 : -0.5) * w; V[v * 3] = o.x + cs * a - sn * b; V[v * 3 + 1] = y + (v & 4 ? h : 0); V[v * 3 + 2] = o.y + sn * a + cs * b; }
                EDGES.forEach((v, e) => { const t = (i * 24 + e) * 3; for (let m = 0; m < 3; m++) { P[t + m] = V[v * 3 + m]; C[t + m] = col[m]; } });
            }
            this.outlines.geometry.setDrawRange(0, n * 24);
            this.boxPos.needsUpdate = this.boxCol.needsUpdate = true;
        }
    });
})();

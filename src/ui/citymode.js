/**
 * The City tab: a taxi that you or an evolved brain can drive, a fleet of
 * robotaxis to watch, and a driving school that evolves your own city brain
 * in the background. app.js calls frame(), key() and drive().
 */
(function () {
    const $ = id => document.getElementById(id), text = (id, v) => { const e = $(id); if (e.textContent !== String(v)) e.textContent = v; };
    const pressed = (el, on) => el.setAttribute("aria-pressed", String(!!on));
    const dist = m => m >= 1000 ? (m / 1000).toFixed(1) + " km" : Math.max(0, Math.round(m / 10) * 10) + " m", money = v => "$" + v.toFixed(2), clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
    const ANGRY = ["HEY!", "Watch it!", "Slow down!", "I\u2019m walking here!", "Are you blind?!", "Learn to drive!"], SCARED = ["AAAH!", "WHOA!", "HEY!!", "Are you crazy?!"];
    const HELP = ["Call an ambulance!", "Oh no!", "Somebody help!", "Are they breathing?!"];
    const PUSHED = ["HEY! There\u2019s a line!", "Back of the line!", "We were here first!", "How rude!", "Unbelievable!"];
    const LOOK = ["LOOK!", "What IS that?!", "It\u2019s real!", "Over there!"];
    const FLEET = 6, AGES = { newborn: "Newborn", learner: "Learner", graduate: "Graduate", mine: "Yours" };

    /** The decision in words: [steering, pedals], each [what, why]. */
    NR.explainCity = function (d, e) {
        const [s, t] = e.out, v = d.seen, I = NR.CITY_INPUTS, c = d.car;
        const top = (arr, sign) => { let b = -1, m = 0.04; arr.forEach((x, i) => { if (I[i] !== "bias" && x * sign > m) { m = x * sign; b = i; } }); return I[b]; };
        const thing = v.who && `a ${v.who.pace ? "person crossing" : v.who.type === 2 ? "truck" : "car"} ${v.gap < 2 ? "right in front" : Math.round(v.gap) + " m ahead"}`;
        const stop = { "red light": "the light is red", "amber light": "the light is changing", "junction is full": "the junction ahead is full", "giving way": "it is another car's turn", arriving: "this is the stop", drawbridge: "the bridge is open", roadworks: "a crew is mending a street lamp" }[v.why];
        const steer = Math.abs(s) < 0.08 ? ["Holding its lane", ""] : [`Steering ${s < 0 ? "left" : "right"}`, top(e.steer, Math.sign(s)) === "lane offset" ? "to get back to the middle of the lane" : "to follow the route"];
        if (c.wreck) return [["Crashed", ""], c.wreck.own ? ["Rolling", "until it is back on its wheels"] : ["Help", "is on the way"]];
        if (d.helped > 0) return [["Safety driver", "is steering for a moment"], ["", "because the brain stalled here twice"]];
        if (d.gazing) return [["Stopped", ""], ["Looking", "at something in the river"]];
        if (d.hold > 0) return [["Parked", ""], ["Waiting", d.job && d.job.state === "visit" ? "while the passenger looks around" : "while the passenger gets " + (d.job && d.job.state === "ride" ? "out" : "in")]];
        if (t >= 0.08) return [steer, [t > 0.7 ? "Accelerating" : "Easing along", v.gap > 30 && v.stop > 30 ? "because the road is clear" : "because there is still room ahead"]];
        if (t > -0.08) return [steer, ["Coasting", ""]];
        const why = top(e.throttle, -1), because = /gap|closing|road/.test(why) && thing ? `because of ${thing}` : /line$/.test(why) && stop ? `because ${stop}` : why === "speed" ? "because it is going fast enough" : v.stop < v.gap && stop ? `because ${stop}` : thing ? `because of ${thing}` : "out of habit, no single sensor decides it";
        return [steer, [Math.abs(c.vf) < 0.6 ? "Waiting" : t < -0.6 ? "Braking hard" : "Braking", because]];
    };

    NR.CityMode = class {
        /** app: { view, store, vault, settings, save, toast, sound, makeWorker, sync, clock } */
        constructor(app) {                                         // clock(hour) shows the time of day and lights the scene
            Object.assign(this, app); this.sim = null; this.paused = false; this.debt = 0; this.worker = null;
            this.brainView = new NR.BrainView($("cityBrain"), NR.CITY_INPUTS);
            this.garage = new NR.Garage({ vault: this.vault, changed: () => { this.dress(); this.showCareer(); }, sound: this.sound });
            this.album = new NR.Album({ vault: this.vault, store: this.store, sights: () => this.sim.city.sights, here: () => this.atSight, again: id => this.snap(id, true), visit: id => this.goSee(id) });
            const known = id => this.vault.book.album.includes(id) ? "It is in your picture book." : this.vault.book.seen.includes(id) ? "You have been here, but have no photo yet." : "You have not been here yet.";
            this.bigMap = new NR.BigMap({ sim: () => this.sim, focus: () => this.focus, hour: () => this.hour ?? this.settings.hour, go: id => this.goSee(id), state: known });
            $("cityMap").onclick = $("bigMapBtn").onclick = () => this.bigMap.open();
            $("receiptOk").onclick = () => this.receipt(null);
            // The brain, who drives, and the school share one panel.
            const panes = [...document.querySelectorAll("[data-pane]")];
            for (const b of panes) b.onclick = () => { for (const o of panes) { o.setAttribute("aria-selected", String(o === b)); $("pane-" + o.dataset.pane).hidden = o !== b; } if (this.sim) this.showSchool(); };
            const menu = on => { $("cityMenu").hidden = !on; $("menuBtn").setAttribute("aria-expanded", String(on)); if (on && !$("radio").hidden) $("radioBtn").click(); };
            $("menuBtn").onclick = () => menu($("cityMenu").hidden);
            addEventListener("pointerdown", e => {
                if (!$("cityMenu").hidden && !e.target.closest("#cityMenu, #menuBtn")) menu(false);
                if (!$("radio").hidden && !e.target.closest("#radio, #radioBtn")) this.radio.open(false);   // the music plays on
            });
            // The game may be open in two tabs. Take over what the other one saved, so neither overwrites the other's money.
            addEventListener("storage", e => { if (e.key !== "nr3d.city.career") return; this.vault.sync(); if (this.sim) { this.dress(); this.showCareer(); } if ($("shopDlg").open) this.garage.show(); });
            $("lightsSeg").querySelectorAll("button").forEach(b => { b.onclick = () => this.setLights(b.dataset.lights); });
            $("work").querySelectorAll("button").forEach(b => { b.onclick = () => this.setWork(b.dataset.work); });
            const s = this.store.get("city.school"), g = s && NR.cityGenome(s.genome);
            this.school = g ? { ...s, genome: g } : null;
            if (g && g !== s.genome) Object.assign(this.school, { score: null, tests: [] });   // saved before the harder driving test
            this.crashes = []; this.sentAt = 0;
            $("autoBtn").onclick = () => this.setAuto(!this.me.auto);
            $("helpSeg").querySelectorAll("button").forEach(b => { b.onclick = () => this.setHelp(b.dataset.help === "on"); });
            $("visionBtn").onclick = () => { this.settings.vision = !this.settings.vision; this.save(); pressed($("visionBtn"), this.settings.vision); };
            $("watchBtn").onclick = () => this.watch((this.sim.drivers.indexOf(this.focus) + 1) % this.sim.drivers.length);
            $("footBtn").onclick = () => this.walk();
            // Dragging looks around: round the car, round a sight, or on foot.
            const stage = $("stage"); let held = null, finger = null;
            // Whatever happens, the mouse is let go again: on release, when the window loses it, and if the release was never seen.
            const letGo = () => { held = null; if (finger !== null && stage.hasPointerCapture(finger)) stage.releasePointerCapture(finger); finger = null; };
            stage.addEventListener("pointerdown", e => { if (!this.sim || document.body.dataset.mode !== "city") return; if (e.button) return; held = [e.clientX, e.clientY]; finger = e.pointerId; stage.setPointerCapture(finger); });
            stage.addEventListener("pointermove", e => { if (!held) return; if (!e.buttons) return letGo(); this.view.drag(e.clientX - held[0], e.clientY - held[1]); held = [e.clientX, e.clientY]; });
            for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) stage.addEventListener(ev, letGo); addEventListener("blur", letGo); document.addEventListener("visibilitychange", letGo);
            stage.addEventListener("wheel", e => { if (document.body.dataset.mode === "city") this.view.zoom(Math.exp(Math.sign(e.deltaY) * 0.1)); }, { passive: true });
            $("cityPause").onclick = () => this.pause(!this.paused);
            $("schoolBtn").onclick = () => this.worker ? this.stopSchool() : this.startSchool();
            $("schoolBoost").onclick = () => this.startSchool(NR.CITY_BRAINS.graduate);
            $("schoolReset").onclick = () => { if (!confirm("Delete the city brain you evolved and start from random ones?")) return; this.stopSchool(); this.school = null; this.store.set("city.school", null); if (this.settings.age === "mine") this.setAge("graduate"); this.teachCity(); this.showSchool(); };
            for (const [k, name] of Object.entries(AGES)) { const b = document.createElement("button"); b.textContent = name; b.dataset.age = k; b.onclick = () => this.setAge(k); $("ages").append(b); }
            for (let i = 0; i <= FLEET; i++) { const b = document.createElement("button"); b.textContent = i ? "Robotaxi " + i : "Your taxi"; b.append(document.createElement("small")); b.onclick = () => this.watch(i); $("fleet").append(b); }
            pressed($("visionBtn"), this.settings.vision);
        }

        brain(age) { return age === "mine" ? this.school && this.school.genome : NR.CITY_BRAINS[age].genome; }

        /** What everyday traffic and the robotaxis drive with: your brain once it beats the Graduate and passes the traffic road test, until then the Graduate. */
        get bestAge() { return this.school && this.school.fleet && this.school.score > NR.CITY_BRAINS.graduate.score ? "mine" : "graduate"; }
        teachCity() {
            if (!this.sim) return;
            const age = this.bestAge, g = this.brain(age);
            if (this.taught !== g) { this.taught = g; this.sim.teachTraffic(g); for (const d of this.sim.drivers) if (d !== this.me) d.setBrain(g); this.shown = null; }
            const s = this.school, G = NR.CITY_BRAINS.graduate.score;
            text("trafficNote", age === "mine" ? `Your brain also drives the traffic and robotaxis now. It beat the Graduate, ${s.score}% to ${G}%.` : s && s.score > G ? "Yours beats the Graduate, but is not yet safe enough with 85 cars sharing it, so traffic keeps the Graduate." : `Traffic and robotaxis drive with the Graduate (${G}%). Beat that and they all switch to yours.`);
        }

        enter() {
            if (!this.sim) {
                const sim = this.sim = new NR.CitySim({ city: new NR.City(), seed: (Math.random() * 1e6) | 0, cars: 92, people: 260 });
                sim.city.setLights(this.settings.lights); sim.teachTraffic(this.brain(this.bestAge));
                for (let i = 0; i < 240; i++) sim.step();
                if (this.settings.age === "mine" && !this.school) this.settings.age = "graduate";
                this.me = this.focus = sim.player = sim.addDriver(this.brain(this.settings.age));
                for (let i = 0; i < FLEET; i++) sim.addDriver(NR.CITY_BRAINS.graduate.genome);
                this.setAge(this.settings.age, true); sim.hazards = sim.real = true;
                this.startWork();
            }
            this.teachCity(); this.showTour(); this.radio.enter();
            this.sim.grip = this.settings.rain ? 0.72 : 1;
            this.view.enterCity(this.sim); this.sim.footprint = (x, y) => this.view.print.at(x, y); if (!this.sim.posts) this.sim.setPosts(...this.view.cityscape.posts()); this.dress(); this.setLights(this.settings.lights); this.setHelp(this.settings.help !== false); this.debt = 0; this.watch(0); this.pause(false); this.showSchool(); this.showCareer();
            if (this.vault.restored && !this.told) { this.told = true; this.toast("Your saved money had been changed outside the game, so the last real amount is back."); }
            if (this.me.auto) this.callout("Autopilot is driving. Steer any time to take over.", 4200);
        }
        leave() { this.receipt(null); this.view.passing = null; $("cityMenu").hidden = true; this.radio.leave(); this.hour = null; this.clock(this.settings.hour); this.sim.stepIn(true); this.endGaze(); this.view.leaveCity(); this.sound.tunnel(false); this.sound.update(null); this.sound.ambience(0); this.sound.emergency(0, 0); }

        dress() { if (this.view.flair) this.view.flair.wear(this.vault.book.on); }
        /** Do cranes, ambulances and fire engines come after a crash? */
        setHelp(on) {
            this.settings.help = on; this.save(); this.sim.setHelp(on);
            $("helpSeg").querySelectorAll("button").forEach(b => pressed(b, (b.dataset.help === "on") === on));
        }
        /** "all", "few" or "off": how many junctions have traffic lights. */
        setLights(mode) {
            const city = this.sim.city, change = city.lights !== mode;
            this.settings.lights = mode; this.save();
            if (change) { city.setLights(mode); this.view.cityscape.setLights(); }
            $("lightsSeg").querySelectorAll("button").forEach(b => pressed(b, b.dataset.lights === mode));
        }

        pause(on) { this.paused = on; pressed($("cityPause"), on); $("cityPause").textContent = on ? "Resume" : "Pause"; }
        setAuto(on) {
            if (this.me.auto === on) return;
            this.me.auto = on; this.me.input = { steer: 0, throttle: 0 }; this.me.stuck = this.me.jam = 0;
            const j = this.me.job; if (j && j.state !== "visit") this.me.go(j.at.lane, j.at.s); if (this.me.roam) this.sim.wander(this.me, true);
            pressed($("autoBtn"), on); $("autoBtn").title = on ? "The brain is driving (T)" : "You are driving (T)";
            this.callout(on ? "Autopilot on" : "You have the wheel"); this.sound.chime(on ? [523, 784] : [784, 523]);
        }
        setAge(age, quiet) {
            if (age === "mine" && !this.school) { this.toast("Start the driving school first. Your brain appears here after one generation."); return; }
            this.settings.age = age; this.save();
            if (this.me) { this.me.setBrain(this.brain(age)); this.shown = null; if (!quiet) { this.watch(0); this.setAuto(true); } }
            $("ages").querySelectorAll("button").forEach(b => pressed(b, b.dataset.age === age));
            const b = age === "mine" ? this.school : NR.CITY_BRAINS[age];
            text("ageNote", `Generation ${b.gen}. Driving test: ${b.score === null ? "not retaken yet" : b.score + "%"}.` + (age === "newborn" ? " Expect trouble." : ""));
        }
        /** Give the taxi the chosen kind of job. Fine to call when it already has one. */
        startWork() {
            const w = this.settings.work, me = this.me, sim = this.sim;
            if (w === "explore") { sim.roam(me, true); return; }
            if (me.roam) sim.roam(me, false);
            if (w !== "rides") sim.startTour(me, w === "short" ? 5 : 99);
        }
        /** "rides", "short", "grand" or "explore". It stays that way until changed, so after one tour comes the next. */
        setWork(work) {
            const j = this.me.job, busy = j && !j.tour && j.state !== "pickup", was = this.settings.work;
            this.settings.work = work; this.save(); this.watch(0);
            if (work === was && (work === "explore") === !!this.me.roam && /short|grand/.test(work) === !!(j && j.tour)) return;
            if (busy) this.toast(work === "rides" ? "Staying with normal rides." : work === "explore" ? `You can explore once ${j.who} gets home.` : `The tour starts after ${j.who} gets home.`);
            else this.newJob();
            this.showTour();
        }
        /** Give the taxi a fresh job of the chosen kind. */
        newJob() {
            const w = this.settings.work; this.me.parkedAt = null;
            if (w === "rides" && !this.me.roam) this.sim.offer(this.me); else this.startWork();
            if (w === "explore") this.callout("Off duty. Go wherever you like", 2600); else if (w === "rides") this.callout("Back to normal rides"); else this.callout(`${this.me.job.who} wants to see the city`, 2600);
        }
        showTour() {
            const j = this.me.job, t = j && j.tour;
            $("work").querySelectorAll("button").forEach(b => pressed(b, b.dataset.work === this.settings.work));
            $("tourList").hidden = !t;
            if (!t) return;
            $("tourList").replaceChildren(...t.stops.map((q, i) => { const li = document.createElement("li"); li.textContent = q.name; li.className = i < t.i ? "done" : i === t.i && j.state !== "pickup" ? "now" : ""; return li; }));
        }
        watch(i) {
            this.focus = this.sim.drivers[i]; this.view.snap = true; if (i) this.endGaze(); this.shown = null;
            $("fleet").querySelectorAll("button").forEach((b, k) => pressed(b, k === i));
        }
        callout(t, ms = 1600) { const c = $("cityCall"); c.textContent = t; c.classList.add("show"); clearTimeout(this.callT); this.callT = setTimeout(() => c.classList.remove("show"), ms); }

        key(code) {
            if (code === "KeyT") this.setAuto(!this.me.auto);
            if (code === "KeyE") this.walk();
            if (code === "KeyQ" && this.focus === this.me && this.sim.cable && this.sim.cable.line.length) this.join(true);
            if (code === "KeyR" && this.sim.walker) { this.sim.stepIn(true); this.view.snap = true; return; }
            if (code === "KeyV") $("visionBtn").click();
            if (code === "KeyG") this.garage.open();
            if (code === "KeyB") this.album.open();
            if (code === "KeyM") this.bigMap.open();
            if (/^Digit[123]$/.test(code)) this.choose(+code[5] - 1);
            if (code === "KeyJ") $("radioBtn").click();
            if (code === "KeyN") this.radio.skip(1);
            if (code === "KeyF") $("watchBtn").click();
            if (code === "KeyP" || code === "Escape") this.pause(!this.paused);
            if (code === "KeyR" && !this.me.auto) { this.sim.recover(this.me); this.view.snap = true; }
        }

        /** Get out of the taxi and walk, or get back in. */
        walk() {
            const sim = this.sim, me = this.me;
            if (this.focus !== me) this.watch(0);
            if (!sim.walker) {
                if (!sim.stepOut(me)) return this.callout(Math.abs(me.car.vf) > 1.2 ? "Stop the car first. Space is the handbrake" : "No room to get out here");
                this.sound.door(true); this.callout("W A S D to walk, drag to look, Shift to run", 3200);
            } else if (sim.walker.cabin) this.callout("The cabin goes round and brings you back here", 2600);
            else if (sim.walker.queue) { const skip = sim.walker.skip; sim.leaveCable(); this.callout(skip ? "You let them go first" : "You left the line"); }
            else if (this.join()) return;
            else if (sim.stepIn()) { this.sound.door(true); this.view.snap = true; }
            else this.callout("Walk up to your taxi to get in, or press R to jump back", 2600);
        }

        /** At the cable car: get in line, or skip it. False when the player is not there. */
        join(skip) {
            const sim = this.sim, n = sim.cable ? sim.cable.line.length : 0; if (!sim.joinCable(skip)) return false;
            if (!skip) this.callout(n ? `In line. ${n} ahead of you` : "First in line", 2600); this.sound.chime([587, 740]); return true;
        }
        /** What the keys do for a walker at the cable car, for as long as they are there. */
        showTip() {
            const sim = this.sim, w = sim.walker, Q = sim.cable, box = $("footTip"), n = Q ? Q.line.length : 0, k = w && Q ? Q.line.indexOf(w) : -1; let tip = [];
            if (w && Q && this.focus === this.me && !this.view.gaze) {
                if (w.skip) tip = [["E", "Let them go first"]];
                else if (w.queue) tip = [["E", "Leave the line"], ["", k > 0 ? `${k} ahead of you` : "You are next"]];
                else if (sim.cableSpot()) tip = n ? [["E", "Join the line"], ["Q", "Skip the line ($" + NR.LINE_FINE + " fine)"]] : [["E", "Ride the cable car"]];
            }
            const key = tip.join("|"); if (key === this.tipKey) return; this.tipKey = key; box.hidden = !tip.length;
            box.replaceChildren(...tip.map(([a, b]) => { const s = document.createElement("span"); if (a) { const c = document.createElement("kbd"); c.textContent = a; s.append(c); } s.append(b); return s; }));
        }

        // ── The monster ───────────────────────────────────────────────────────
        /** Everything stops: the taxi pulls up, people point, the camera finds it, and then it roars. */
        startGaze(at) {
            const me = this.me, sim = this.sim, c = sim.walker || me.car;
            me.gazing = true; this.view.gaze = { x: at.x, y: at.y, t: 0 }; this.roared = false; this.view.cityscape.river.eye = { x: c.x, y: c.y }; this.met = this.view.cityscape.river.calls;
            if (this.plain && (this.atSight === "monster" || me.job && me.job.state === "visit" && me.job.sight.id === "monster")) this.arrive("monster", true);
            const near = sim.people.filter(p => !p.road && Math.hypot(p.x - at.x, p.y - at.y) < 130).concat(this.view.watchers.filter(w => w.river)).sort((a, b) => Math.hypot((a.x ?? a.px) - c.x, (a.y ?? a.py) - c.y) - Math.hypot((b.x ?? b.px) - c.x, (b.y ?? b.py) - c.y));
            for (const p of near) if (p.x !== undefined) p.gaze = sim.time + 9;
            near.slice(0, 3).forEach((p, i) => this.view.say(p, LOOK[i])); this.sound.shout(0.5); this.sound.dread(3.6);
        }
        endGaze() { if (!this.view.gaze) return; this.view.gaze = null; this.me.gazing = false; this.view.cityscape.river.eye = null; this.view.snap = true; }
        gazing() {
            const g = this.view.gaze, me = this.me, river = this.view.cityscape.river; if (!g) return;
            me.gazing = true; me.hold = Math.max(me.hold, 0.15);
            if (g.t > 3.6 && !this.roared) {
                this.roared = true; river.cried = river.time; this.sound.roar(1); this.view.shake = 0.9;
                const won = this.vault.find("monster"); this.callout(won ? `You saw the river monster! +${money(won)}` : "The river monster!", 3600); if (won) this.showCareer();
            }
            if (g.t > 7.8) this.endGaze();
        }

        /** The ship blows its horn, heard far over the water. blasts: how long each one lasts. */
        shipHorn(blasts) {
            const s = this.sim.shipAt(), c = this.sim.walker || this.focus.car, near = NR.clamp(1 - Math.hypot(s.x - c.x, s.y - c.y) / 420, 0, 1) ** 1.6; let t = 0;
            for (const len of blasts) { this.sound.horn(near, len, t); t += len + 0.45; }
        }
        /** Two short blasts as it passes between the raised halves of the road. */
        shipPassing() { const q = this.sim.draw; if (q && q.phase === "open" && !this.hooted && Math.abs(this.sim.shipAt().y - q.y) < 12) { this.hooted = true; this.shipHorn([0.7, 1.5]); } }

        /** Stopped at the gate, the view moves out over the water and follows the ship through the bridge. Any driving key brings it back. */
        watchShip(input) {
            const sim = this.sim, q = sim.draw, d = this.me, c = d.car, was = this.view.passing, end = () => { this.view.passing = null; this.view.snap = true; this.shipDone = true; };
            if (!q || q.phase === "down") { if (was) end(); this.shipDone = false; return; }
            const touched = Math.abs(input.steer) > 0.2 || Math.abs(input.throttle) > 0.2, at = sim.shipAt(), dy = at.y - q.y, away = this.focus !== d || !!sim.walker || !!this.view.gaze;
            if (was) { was.ship = at; if (touched || away || q.phase === "lower" && (was.side > 0 || q.angle < 0.35)) end(); return; }
            const near = q.phase === "open" && (q.ship.leg ? dy > -31 && dy < 10 : dy < 30 && dy > -20);
            if (this.shipDone || touched || away || !near || Math.abs(c.vf) > 0.5 || sim.gateAhead(d.route, c.length / 2, 45) > 45) return;
            const side = q.ship.leg ? 1 : -1;                      // over the far side of the river from the ship, where the raised road does not hide it
            this.view.passing = { side, x: q.mid + side * 50, y: q.y - 60, ship: at }; this.view.snap = true;
            this.callout(side > 0 ? "The tall ship sails back out to sea" : "The tall ship comes in", 3200); if (!this.shipTold) { this.shipTold = true; this.toast("Press any driving key to go back to your taxi."); }
        }

        /** What the last ride paid and why, for a few seconds. j: the job, or null to put it away. */
        receipt(j, got) {
            const box = $("receipt"); clearTimeout(this.receiptT); document.body.classList.toggle("paid", !!j); if (!j) { box.classList.remove("show"); return; }
            const tour = !!j.tour, stars = Math.round(j.stars), most = j.fare * 0.4, row = (a, b, c = "") => { const li = document.createElement("li"), s = document.createElement("span"), v = document.createElement("b"); s.textContent = a; v.textContent = b; li.append(s, v); li.className = c; return li; };
            text("receiptTitle", tour ? "Tour complete" : "Ride complete"); text("receiptWho", tour ? `${j.who} saw ${j.tour.stops.length} ${j.tour.stops.length === 1 ? "sight" : "sights"}` : `${j.who} has arrived at ${j.at.name}`); text("receiptSum", "+" + money(got));
            $("receiptStars").replaceChildren(...[1, 2, 3, 4, 5].map(i => { const s = document.createElement("i"); s.textContent = "★"; if (i <= stars) s.className = "on"; return s; })); $("receiptStars").setAttribute("aria-label", `${stars} of 5 stars`);
            const rows = [row("Fare", money(j.fare)), j.tip < 0.005 ? row("No tip", money(0), "off") : j.tip > most - 0.01 ? row("Full tip", money(j.tip)) : row(`Tip (${money(most)} with 5 stars)`, money(j.tip))];
            if (!tour && j.par) rows.push(j.time <= j.par ? row("On time", `${clock(j.par - j.time)} to spare`) : row("Late", `by ${clock(j.time - j.par)}`, "bad"));
            $("receiptRows").replaceChildren(...rows);
            text("receiptNote", NR.rideNote(stars, j.notes)); $("receiptNote").classList.toggle("bad", j.notes.length > 0);
            box.classList.add("show"); this.receiptT = setTimeout(() => this.receipt(null), 3700);
        }

        /** Take another of the waiting requests instead. */
        choose(i) {
            if (this.sim.take(this.me, i)) { this.callout(`On the way to ${this.me.job.who}`); this.sound.chime([659, 784]); this.boardKey = null; this.showT = 0; }
        }

        frame(dt, input) {
            const sim = this.sim, me = this.me;
            if (!this.paused && !(document.querySelector("dialog[open]") && !me.auto)) {   // wait for someone who is driving and shopping
                const w = sim.walker; if (w) { const still = !!this.view.gaze; w.go = still ? 0 : input.throttle; w.turn = still ? 0 : input.steer; w.run = input.nitro; if (Math.floor(w.walk / 0.8) !== this.strode) { this.strode = Math.floor(w.walk / 0.8); this.sound.step(); } }
                this.gazing(); this.showTip(); this.watchShip(input); this.shipPassing();
                if (!w && me.auto && (input.handbrake || Math.abs(input.steer) > 0.3 || Math.abs(input.throttle) > 0.3)) { if (this.focus !== me) this.watch(0); this.setAuto(false); }
                // Full throttle is far too much for a street, so the pedals are softer here than on the track.
                if (w) Object.assign(me.input, { steer: 0, throttle: 0, handbrake: true });
                else if (!me.auto) Object.assign(me.input, { steer: input.steer, throttle: input.throttle * (input.throttle > 0 ? 0.6 : 0.75), handbrake: input.handbrake });
                this.debt += dt; sim.watched = this.focus.car;
                while (this.debt >= NR.DT) { if (sim.tick % 60 === 0) this.remember(); sim.step(); this.debt -= NR.DT; }
                for (const e of sim.events.splice(0)) this.event(e);
            }
            if (!this.paused) { this.hour = ((this.hour ?? this.settings.hour) + dt / 90) % 24; this.clock(this.hour); }   // an hour passes every minute and a half
            this.view.drawCity(sim, this.focus, NR.clamp(this.debt / NR.DT, 0, 1), this.paused ? 0 : dt, this.settings.vision);
            this.show();
            // Brains tap the pedals many times a second. The dial and the engine note follow with a little lag, like real ones.
            const c = this.focus.car, ease = this.dialFor === this.focus ? 1 - Math.exp(-(this.paused ? 0 : dt) / 0.45) : 1;
            this.dialFor = this.focus; this.dial = NR.lerp(this.dial || 0, Math.abs(c.vf), ease); this.pedal = NR.lerp(this.pedal || 0, c.throttle, ease);
            this.sound.update(this.paused ? null : { vf: this.dial, vl: c.vl, throttle: this.pedal, drifting: c.drifting }, sim.walker && this.focus === me ? 0.12 : this.radio.playing ? 0.35 : 0.55);
            this.radio.mute(!this.sound.on);
            this.sound.ambience(this.paused ? 0 : 1); this.emergencies();
        }

        /** Alarms and sirens, as loud as they are near. */
        emergencies() {
            const { sim } = this, me = sim.walker && this.focus === this.me ? sim.walker : this.focus.car, near = (o, far) => NR.clamp(1 - Math.hypot(o.x - me.x, o.y - me.y) / far, 0, 1); let alarm = 0, siren = 0;
            if (!this.paused) { for (const c of sim.wrecks) if (c.alarm > 0) alarm = Math.max(alarm, near(c, 80)); for (const q of sim.rescues) if (q.kind !== "crane" && q.car.siren && /coming|leave/.test(q.phase) && sim.help) siren = Math.max(siren, near(q.car, 170) ** 1.5); }
            this.sound.emergency(alarm, siren);
            if (!this.paused) for (const c of sim.wrecks) if (c.wreck.heat > 0) this.sound.fire(near(c, 60) * c.wreck.heat, 1 / 60);
        }

        /** Keep the last few seconds of every self-driving taxi, one snapshot a second, in case the next thing that happens is a crash. */
        remember() {
            for (const d of this.sim.drivers) {
                const p = d.past || (d.past = []);
                if (!d.auto || !d.net) { p.length = 0; continue; }
                if ((this.sim.drivers.indexOf(d) + Math.round(this.sim.tick / 60)) % 2 && d !== this.me) continue;
                const s = this.sim.snapshot(d);
                if (s) { p.push(s); if (p.length > 6) p.shift(); }
            }
        }
        /** Turn a taxi's crash into a lesson, starting three to ten seconds before it. */
        report(d) {
            const snap = d.auto && d.net && (d.past || []).filter(s => this.sim.time - s.time > 3 && this.sim.time - s.time < 10).pop();
            if (!snap || this.sim.time - this.sentAt < 8) return;
            this.sentAt = this.sim.time; d.past.length = 0;
            if (this.worker) this.worker.postMessage({ type: "crash", snap }); else { this.crashes.push(snap); if (this.crashes.length > 6) this.crashes.shift(); }
        }

        event(e) {
            const d = e.who, mine = d === this.me, c = this.focus.car, near = e.x === undefined ? 1 : NR.clamp(1 - Math.hypot(e.x - c.x, e.y - c.y) / 70, 0, 1), riding = mine && d.job && d.job.state !== "pickup";
            const fault = (stars, note, say) => { if (!mine) return; this.sim.fault(d, stars, note); this.callout(say + (riding ? `  −${stars} ★` : "")); };
            if (e.type === "bump") {
                if (e.kind === "car") this.report(d);
                this.view.sparks(e.x, e.y, Math.min(20, 3 + Math.round(e.force * 2))); this.sound.crash(e.force, near);
                if (d === this.focus) this.view.shake = Math.max(this.view.shake, Math.min(0.9, e.force * 0.06));
                if (mine) { if (this.trip) this.trip.bumps++; if (e.kind === "tree") this.vault.note("trees"); }
                if (!(mine && d.car.wreck && d.car.wreck.own)) fault(1, "bumping into something", e.kind === "lamp" ? "Street lamp down" : e.kind === "tree" ? "That tree is not moving" : e.kind === "sign" ? "You hit a road sign" : "Bump");
            }
            if (e.type === "thud") { this.sound.crash(e.force, near); this.view.sparks(e.x, e.y, Math.min(12, Math.round(e.force)), 0.3); }
            if (e.type === "help" && near > 0.1 && this.sim.time - (this.helpAt ?? -99) > 45) { this.helpAt = this.sim.time; this.callout("Help is on the way", 2600); }
            if (e.type === "blaze") { this.sound.thump(1, near); this.sound.burst && this.sound.ctx && this.sound.on && near > 0.05 && this.sound.burst("lowpass", 420, 0.7, 0.9 * near, 0.9); }
            if (e.type === "respawn" && d === this.focus) this.view.snap = true;
            if (e.type === "hoist" && near > 0.1) for (const t of [0, 1, 2, 3]) setTimeout(() => this.sound.beep(880, 0.2, 0.06 * near), t * 420);
            if (e.type === "siren" && mine) this.toast("You are in the way of the rescue truck. Move your taxi a little.");
            if (e.type === "struck") {
                this.sound.thump(1, near); this.sound.crash(2.5, near); this.sound.shout(near); if (mine) { if (this.trip) this.trip.bumps++; this.view.shake = Math.max(this.view.shake, 0.4); }
                fault(4, "hitting someone", "You hit someone!");
            }
            if (e.type === "flip" && mine) { this.sound.crash(14, 1); this.sound.thump(1, 1); this.view.shake = 1.1; if (this.trip) this.trip.bumps++; fault(3, "rolling the taxi over", "You rolled the taxi!"); }
            if (e.type === "flop") this.sound.thump(0.6, near);
            if (e.type === "gasp") this.shout(e, near, HELP);
            if (e.type === "lamp") { this.sound.clang(near); if (mine) this.vault.note("lamps"); }
            if (e.type === "makeway" && mine) this.toast("Move your taxi a little, so the crew can get to the lamp.");
            if (e.type === "works" && near > 0.1) for (const t of [0, 1, 2]) setTimeout(() => this.sound.beep(880, 0.2, 0.06 * near), t * 420);
            if (e.type === "fixed" && near > 0.35) { this.vault.note("mended"); this.callout("Street lamp mended. The road is open", 2400); this.sound.chime([523, 784]); }
            if (e.type === "red") fault(1, "running a red light", "Red light");
            if (e.type === "scare") { fault(1, "scaring someone", "Watch out for people"); this.shout(e, near, SCARED); }
            if (e.type === "pushin" && mine) {
                const paid = this.vault.fine(NR.LINE_FINE); this.vault.note("pushedin"); this.showCareer(); this.sound.chime([330, 247, 185]);
                this.callout(paid ? `You skipped the line. Fine: −${money(paid)}` : "You skipped the line, and cannot even pay the fine", 3600);
            }
            if (e.type === "pushin") e.people.slice(0, 4).forEach((p, i) => setTimeout(() => { this.view.say(p, PUSHED[(i + Math.floor(this.sim.time)) % PUSHED.length]); this.sound.shout(0.8); }, i * 380));
            if (e.type === "aboard") { this.callout("Off we go. Drag to look around, C for outside", 3600); this.sound.door(true); }
            if (e.type === "landed") { this.vault.note("cablerides"); this.callout("Back at the top. Your taxi is where you left it", 3200); this.sound.chime([659, 784]); }
            if (e.type === "unqueue") this.callout("You left the line");
            if (e.type === "shout") { this.shout(e, near, ANGRY); if (mine && !this.me.auto) this.vault.note("shouts"); }
            if (e.type === "honk") this.sound.honk(near);
            if (e.type === "reset" && mine) this.callout(d.helped > 0 ? "Safety driver helping out" : "Towed back to its lane");
            if (e.type === "board" && mine) { this.trip = { auto: false, bumps: 0, hill: !!e.job.at.lane.hill }; this.callout(`${e.job.who} is in`); this.sound.chime([587, 740]); }
            if (e.type === "sight" && mine) {
                const q = e.job.sight, fresh = this.vault.see(q.id);
                if (fresh) this.showCareer();
                this.callout(q.name + (fresh ? "  (new)" : ""), 3400); this.arrive(q.id); if ((this.hints = (this.hints || 0) + 1) < 4) this.toast("Drag to look all around it. Press E to get out and walk."); this.sound.chime([659, 784, 988]);
            }
            if (e.type === "ready" && mine) { this.callout(e.job.tour.i < e.job.tour.stops.length ? `${e.job.who} is ready. Next: ${e.job.tour.stops[e.job.tour.i].name}` : `${e.job.who} has seen it all`, 2800); this.sound.chime([784, 988]); }
            if (e.type === "left" && mine) { fault(1, "leaving someone behind", `You left ${e.job.who} behind! Go back`); this.sound.chime([440, 330]); }
            if (e.type === "paid" && mine) {
                const j = e.job, q = this.trip || {}, hand = !q.auto, got = this.vault.ride(j.fare + j.tip, j.stars, { hand, clean: !q.bumps }); this.trip = null;
                this.countRide(j, hand, q);
                this.showCareer(); if ($("shopDlg").open) this.garage.show();
                this.receipt(j, got); this.sound.cash();
                this.startWork(); if (d.roam) setTimeout(() => this.callout("Off duty. Go wherever you like", 2600), 4000);
            }
            if (e.type === "stop" && mine) { this.callout(`Done. On to ${e.job.at.name}`, 2600); this.sound.chime([587, 740]); }
            if (e.type === "twist" && mine) { if (this.trip) this.trip.twist = true; this.callout(`${e.job.who} has a new idea: ${e.job.at.name}`, 3400); this.sound.chime([740, 587, 740]); }
            if (e.type === "bridge") { if (e.phase === "warn") this.sound.bell(NR.clamp(1 - Math.hypot(e.x - c.x, e.y - c.y) / 190, 0, 1)); if (e.phase === "up") this.shipHorn([2.4]); if (e.phase === "open") this.hooted = false; }
            if (e.type === "hurry" && mine) { this.callout(e.n < e.of ? "A ship is waiting. Please clear the bridge" : "Last warning! Clear the bridge, or the police will", 3200); this.sound.horn(0.6); if (e.n === e.of) this.sound.chime([330, 247]); }
            if (e.type === "caught" && mine) { this.callout("Police! Stay where you are", 3000); this.sound.door(true); }
            if (e.type === "arrest" && mine) {
                const paid = this.vault.fine(NR.BRIDGE_FINE); this.showCareer(); this.trip = null; if (this.focus !== d) this.watch(0); this.view.passing = null; this.view.snap = true; this.sound.chime([330, 247, 185]);
                const b = document.body.classList; b.remove("arrested"); void document.body.offsetWidth; b.add("arrested"); setTimeout(() => b.remove("arrested"), 1900);
                this.callout(paid ? `Arrested! Fine: −${money(paid)}` : "Arrested!", 4200); this.toast("You blocked the bridge for too long. When a ship is waiting, drive off it.");
            }
            if (e.type === "closing") { const q = e.closure; if (q.detour) { this.vault.note("detours"); this.callout(`${q.name} on ${q.street}. New route`, 3600); this.sound.chime([440, 554, 440]); } }
            if (/^(board|sight|ready|paid)$/.test(e.type) && mine) this.showTour();
        }

        shout(e, near, lines) {
            if (near < 0.1) return;
            this.view.say(e.person, lines[Math.floor(Math.random() * lines.length)]); this.sound.shout(near);
        }

        /** Things to notice on the way: doors, the tunnel, the top of the mountain, and what hides in the water. */
        notice(d) {
            const c = d.car, city = this.sim.city, river = this.view.cityscape.river, mine = d === this.me, dist = p => Math.hypot(p.x - c.x, p.y - c.y), top = !!d.lane.hill && !d.lane.through;
            const open = this.view.cabs[this.sim.drivers.indexOf(d)], ajar = !!open && open.swing > 0.5; if (ajar !== !!this.ajar) { this.ajar = ajar; if (this.doorFor === d) this.sound.door(!ajar); } this.doorFor = d;
            this.sound.tunnel(city.inTunnel(c.x, c.y));
            if (mine) { this.tallyUp(d); this.watchForPhoto(); if (top && !this.atTop) this.vault.note("summits"); if (this.radio.playing && !this.paused) this.vault.note("music", 0.2); }
            if (top && !this.atTop && mine) this.callout(`The hill station, ${Math.round(city.summit.h)} m up`, 3000);
            this.atTop = top;
            if (!mine) return;
            const w = this.sim.walker, me = w || c, V = city.river, at = { x: river.beast.position.x, y: river.beast.position.z }, j = d.job, visit = j && j.state === "visit" && j.sight.id === "monster" && !j.beast;
            if (!this.view.gaze && me.x > V.x0 - 22 && me.x < V.x1 + 28 && Math.abs(me.y - at.y) < 85) {
                river.call();                                      // it comes up when somebody is there to see it, if it has rested
                if (river.up > 0.45 && river.shown < 9 && this.met !== river.calls && Math.abs(me.y - at.y) < 78 && (w || d.route.piece.from || Math.abs(c.vf) < 1)) { if (visit) j.beast = true; this.startGaze(at); }
            }
            this.sightsee(d, w);
            if (dist(river.firstAt) < 62 || w && Math.hypot(river.firstAt.x - w.x, river.firstAt.y - w.y) < 62) { const won = this.vault.find("first"); if (won) { this.callout(`You found the very first car! +${money(won)}`, 6000); this.sound.chime([392, 523, 659, 784, 1047]); this.showCareer(); } }
        }

        /** Off duty or on foot, sights count when you stop at them or walk up to them. */
        sightsee(d, w) {
            const c = d.car, q = this.sim.city.sights.find(q => w ? Math.hypot(q.x - w.x, q.y - w.y) < (q.cell ? Math.max(q.w, q.d) / 2 + 4 : 42) : d.roam && Math.abs(c.vf) < 0.6 && [q.at, q.alt].some(t => Math.hypot(t.x - c.x, t.y - c.y) < 16));
            if (!d.roam || !w && (Math.abs(c.vf) > 0.8 || !q || d.parkedAt && d.parkedAt.id !== q.id)) d.parkedAt = null;
            if (!q) { this.atSight = null; return; }
            if (d.roam && !w && !d.parkedAt) d.parkedAt = { ...q, near: [q.at, q.alt].sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0] };
            if (this.atSight === q.id || d.job && d.job.state === "visit") return;
            this.atSight = q.id; const fresh = this.vault.see(q.id); if (fresh) this.showCareer();
            this.callout(q.name + (fresh ? "  (new)" : ""), 3000); this.sound.chime([659, 784, 988]); this.arrive(q.id);
        }

        // ── The picture book ──────────────────────────────────────────────────
        /** At a sight. The first visit is photographed as soon as the view is clear. The monster gets a while to show up; if it comes later, there is a second photo. */
        arrive(id, again) { if (again || !this.album.photo(id) || !this.vault.book.album.includes(id)) this.toShoot = { id, at: this.sim.time + (id === "monster" ? 14 : 1.4) }; }
        /** Take the photo that is due, if the taxi or the walker is still there. */
        watchForPhoto() {
            const q = this.toShoot; if (!q) return;
            if (q.id === "monster" && this.view.gaze ? !this.roared : this.sim.time < q.at) return;
            if (this.focus === this.me) { this.toShoot = null; if (q.id === "monster") this.plain = !this.view.gaze; this.snap(q.id); }
        }
        snap(id) {
            const q = this.sim.city.sights.find(s => s.id === id), c = this.sim.walker || this.me.car, at = [q.at, q.alt].sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
            this.view.photograph(q, at, src => {
                const hour = this.hour ?? this.settings.hour, rain = this.settings.rain, won = this.vault.snap(id);
                this.album.keep(id, src, hour, rain); if (this.view.env.lamps > 0.6) this.vault.note("nightshots"); if (rain) this.vault.note("rainshots");
                this.sound.shutter(); const f = $("flash"); f.classList.remove("go"); void f.offsetWidth; f.classList.add("go");
                this.callout(won ? `${q.name} is in your picture book! +${money(won)}` : `New photo of ${q.name}`, 3600); this.showCareer();
            });
        }
        /** Off duty, with the autopilot driving to a sight. */
        goSee(id) {
            if (this.me.job && !this.me.job.tour && this.me.job.state !== "pickup") return this.toast(`You can go once ${this.me.job.who} gets home.`);
            if (this.sim.walker) this.sim.stepIn(true);
            this.watch(0); this.setWork("explore"); const q = this.sim.city.sights.find(s => s.id === id), d = this.me, at = this.sim.sightStop(q, ...this.sim.whereIs(d));
            d.target = { ...at, name: q.name }; this.setAuto(true); this.sim.wander(d, true); this.showT = 0; this.callout(`On the way to ${q.name}`, 2800);
        }

        // ── What achievements count ───────────────────────────────────────────
        countRide(j, hand, trip) {
            const v = this.vault, q = this.sim.city, dark = this.view.env.lamps > 0.6;
            v.note(hand ? "hands" : "robot"); v.note("longest", j.metres); if (j.kind === "hurry" && j.time <= j.par) v.note("hurry");
            if (trip.hill || j.at.lane.hill) v.note("hillrides"); if (dark) v.note("nightrides"); if (this.settings.rain) v.note("rainrides"); if (trip.twist) v.note("twists");
            if (j.tour) { v.note("tours"); if (j.tour.stops.length >= q.sights.length) v.note("grands"); }
        }
        /** Five times a second: distance, bridges, the tunnel, and waiting for ships. */
        tallyUp(d) {
            const v = this.vault, w = this.sim.walker, c = w || d.car, was = this.lastAt, city = this.sim.city; this.lastAt = { x: c.x, y: c.y, foot: !!w };
            if (!was || was.foot !== !!w || this.paused) return;
            const m = Math.hypot(c.x - was.x, c.y - was.y); if (m < 25 && !(w && w.cabin)) v.note(w ? "walked" : "driven", m);
            if (w) return;
            if (d.auto && this.trip) this.trip.auto = true;
            const R = city.river, on = city.bridges.findIndex(b => Math.abs(b.y - c.y) < 9 && c.x > R.x0 - 4 && c.x < R.x1 + 4), side = c.x < R.x0 ? -1 : c.x > R.x1 ? 1 : 0;
            if (on >= 0 && !this.over) this.over = { on, from: this.side }; if (side) { if (this.over && this.over.from && this.over.from !== side) v.note("bridge", "b" + this.over.on); this.over = null; this.side = side; }
            const hole = city.inTunnel(c.x, c.y); if (this.hole && !hole) v.note("tunnels"); this.hole = hole;
            const q = this.sim.draw, wait = !!q && /up|open/.test(q.phase) && Math.abs(d.car.vf) < 0.6 && this.sim.gateAhead(d.route, c.length / 2, 40) < 40;
            if (wait && !this.shipSeen) v.note("ships"); this.shipSeen = wait || this.shipSeen && q.phase !== "down";
        }

        // ── Panels ────────────────────────────────────────────────────────────
        showCareer() { const k = this.vault.book; text("cEarned", "$" + Math.floor(this.vault.cash).toLocaleString("en-US")); text("cRides", `${k.rides} ride${k.rides === 1 ? "" : "s"}`); text("cRating", k.rides ? (k.stars / k.rides).toFixed(1) + " ★" : ""); text("albumCount", `${k.album.length}/${this.sim.city.sights.length}`); }

        show() {
            const d = this.focus, c = d.car, now = performance.now(), mine = d === this.me;
            // Only change the number once the speed has clearly moved, so it cannot flicker between two values.
            const kmh = (this.dial || 0) * 3.6;
            if (Math.abs(kmh - (this.kmh ?? -9)) > 0.8) this.kmh = Math.round(kmh);
            text("citySpeed", this.kmh); $("citySpeedBox").classList.toggle("over", this.kmh > 56);
            if (this.settings.cityRight && d.net && (d.auto || !mine)) {
                if (this.shown !== d.genome) { this.shown = d.genome; this.brainView.setBrain({ nodes: d.net.order, conns: d.genome.conns.filter(q => q.on) }); const h = d.genome.nodes.filter(q => q.type === 2).length; text("cityBrainSize", `${h} hidden neuron${h === 1 ? "" : "s"}, ${d.genome.conns.filter(q => q.on).length} connections`); }
                this.brainView.draw(d.net.value);
            }
            if (this.settings.cityMap) NR.drawCityMap($("cityMap"), this.sim, d, now, this.hour ?? this.settings.hour);
            this.bigMap.draw(now);
            if (now - (this.showT || 0) < 200) return;
            this.showFoot();
            this.showT = now;
            this.showBoard(); this.showLight(d); this.notice(d);
            const j = d.job;
            text("jobWhy", j && !j.tour ? `${j.why}. About $${Math.round(j.fare)}${j.kind === "hurry" ? ", in a hurry" : ""}` : "");
            if (j && j.tour) {
                const left = d.route.left(), n = j.tour.stops.length, out = j.state === "visit", go = j.state === "return";
                text("jobTitle", j.state === "pickup" ? `Pick up ${j.who} for a tour` : j.lost ? `Go back for ${j.who}` : out ? `${j.who} is looking around` : go ? `${j.who} is getting in` : `Drive to ${j.sight.name}`);
                text("jobWhere", out || go ? j.sight.about : j.at.name); text("jobDist", j.boarding || out && !j.lost || go ? "" : dist(left));
                text("jobExtra", out && !j.lost ? "Wait here until they are ready" : j.state === "pickup" ? `${n} sights` : !d.auto && mine && left < 45 ? "Stop in the ring" : `Sight ${Math.min(n, j.tour.i + 1)} of ${n}, ${j.stars} ★`);
            } else if (j) {
                const left = d.route.left();
                text("jobTitle", j.state === "pickup" ? (j.boarding ? `${j.who} is getting in` : `Pick up ${j.who}`) : j.boarding ? (j.leg < j.legs.length - 1 ? `${j.who} will be right back` : `${j.who} has arrived`) : j.leg < j.legs.length - 1 ? `First stop for ${j.who}` : `Drive ${j.who}`);
                text("jobWhere", j.at.name); text("jobDist", j.boarding ? "" : dist(left));
                text("jobExtra", j.state === "ride" ? `${j.stars} ★, ${j.time < j.par ? clock(j.par - j.time) + " left for a full tip" : "running late"}` : mine && !d.auto && left < 45 ? "Stop in the ring" : "");
            }
            else if (d.target) { text("jobTitle", `On the way to ${d.target.name}`); text("jobWhere", "For your picture book."); text("jobDist", dist(d.route.left())); text("jobExtra", d.auto ? "" : "Stop in the ring"); }
            else if (d.roam) {
                const q = this.sim.city.sights.filter(q => !this.vault.book.seen.includes(q.id)).sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
                text("jobTitle", "Exploring"); text("jobWhere", "Nobody asks for a ride until you choose Rides or a tour."); text("jobDist", q ? dist(Math.hypot(q.at.x - c.x, q.at.y - c.y)) : ""); text("jobExtra", q ? `to ${q.name}, which you have not seen yet` : "You have seen every sight");
            }
            if (d.net && (d.auto || !mine)) {
                const [a, b] = NR.explainCity(d, d.explain());
                for (const [id, [head, why]] of [["cityWhyA", a], ["cityWhyB", b]]) { const h = document.createElement("b"); h.textContent = head; $(id).replaceChildren(h, why ? " " + why : ""); }
            } else { text("cityWhyA", "You are driving."); text("cityWhyB", "Press T to let the brain take over."); }
            $("fleet").querySelectorAll("small").forEach((s, i) => { const q = this.sim.drivers[i].stats, t = `${q.rides} ride${q.rides === 1 ? "" : "s"}, ${q.reds} red, ${q.bumps} bump${q.bumps === 1 ? "" : "s"}`; if (s.textContent !== t) s.textContent = t; });
        }

        /** Requests from people nearby, while the taxi is still empty. */
        showBoard() {
            const d = this.me, j = d.job, on = this.focus === d && j && j.state === "pickup" && !j.boarding && !j.tour && d.board && d.board.length > 0;
            $("boardBox").hidden = !on;
            if (!on) { this.boardKey = null; return; }
            const key = d.board.map(b => b.who + b.look).join();
            if (key === this.boardKey) return;
            this.boardKey = key;
            $("board").replaceChildren(...d.board.map((b, i) => {
                const li = document.createElement("li"), btn = document.createElement("button"), mk = (tag, t) => { const e = document.createElement(tag); e.textContent = t; return e; };
                btn.append(mk("b", b.who), mk("span", `${dist(b.metres)}, $${Math.round(b.fare)}`), mk("small", b.kind === "sight" ? `${b.why}: ${b.legs[0].name}` : b.why));
                btn.title = `Take this one instead (${i + 1})`; btn.onclick = () => this.choose(i); li.append(btn); return li;
            }));
        }
        showFoot() {
            const w = this.sim.walker, m = w ? Math.hypot(w.x - this.me.car.x, w.y - this.me.car.y) : 0;
            text("footBtn", !w ? "Get out" : w.cabin ? "Riding" : w.queue ? "Leave line" : this.sim.cableSpot() ? "Join line" : m < 4.6 ? "Get in" : `Taxi ${Math.round(m)} m`); pressed($("footBtn"), !!w);
        }
        /** "Red light ahead", with the distance and how long it stays red. The same for the bridge that opens. */
        showLight(d) {
            if (d === this.me && this.sim.walker) { $("lightAlert").hidden = true; return; }
            const q = this.sim.draw, gate = this.sim.gateAhead(d.route, d.car.length / 2, 110);
            if (q && q.phase !== "down" && (gate < 110 || /warn|clear/.test(q.phase) && this.sim.onBridge().includes(d.car))) {
                $("lightAlert").hidden = false; $("lightAlert").classList.toggle("amber", q.phase === "warn" || q.phase === "lower");
                return text("lightText", gate === Infinity ? "A ship is coming. Drive off the bridge" : q.phase === "lower" ? "The bridge is closing again" : /up|open/.test(q.phase) && gate < 6 ? "Bridge open. Wait for the ship" : `The bridge is opening. Stop at the gate, ${Math.max(5, Math.round(gate / 5) * 5)} m`);
            }
            const works = this.sim.worksAhead(d.route, d.car.length / 2, 110), crew = works < 110 && this.sim.crews.slice().sort((a, b) => Math.hypot(a.lamp.x - d.car.x, a.lamp.y - d.car.y) - Math.hypot(b.lamp.x - d.car.x, b.lamp.y - d.car.y))[0];
            if (crew) { $("lightAlert").hidden = false; $("lightAlert").classList.add("amber"); return text("lightText", crew.phase === "work" ? `Road closed to mend a lamp. Open in ${Math.ceil(NR.CREW_WORK - crew.t)} s` : "A repair crew is arriving. Stop here"); }
            const n = this.settings.lights === "off" ? null : this.sim.nextLight(d), show = !!n && n.state > 0, el = $("lightAlert");
            el.hidden = !show;
            if (!show) return;
            el.classList.toggle("amber", n.state === 1);
            text("lightText", n.state === 1 ? "Light changing" : n.metres < 4 ? `Red light. Green in ${Math.ceil(n.wait)} s` : `Red light ahead, ${Math.max(5, Math.round(n.metres / 5) * 5)} m`);
        }

        // ── Driving school ────────────────────────────────────────────────────
        /** from: a shipped brain to begin with, if you have none of your own. */
        startSchool(from) {
            const w = this.makeWorker();
            if (!(w instanceof Worker)) return this.toast("This browser blocks background workers, which the driving school needs.");
            this.worker = w; const s = this.school; this.base = s ? s.total : 0;
            w.onmessage = e => this.onSchool(e.data);
            w.postMessage({ type: "school", opts: { seed: (Math.random() * 1e6) | 0, seeds: s ? [s.genome] : from ? [from.genome] : [] } });
            for (const snap of this.crashes.splice(0)) w.postMessage({ type: "crash", snap });
            this.sync(); this.showSchool("Warming up the first class…");
        }
        stopSchool() { if (this.worker) this.worker.terminate(); this.worker = null; this.sync(); this.showSchool(); }
        onSchool(m) {
            if (!this.worker) return;
            if (m.type === "class") text("schoolNow", `Generation ${m.gen + this.base}, ${m.replay ? "replaying a real crash from your city" : ["dry roads", "rain", "sudden braking", "tricky spots"][m.lesson]}: ${m.alive} of ${m.size} still driving`);
            if (m.type === "enrolled" && this.school) { this.school.score = m.score; this.school.fleet = m.fleet; this.setAge(this.settings.age, true); this.teachCity(); }
            if (m.type !== "graduation") return;
            this.vault.note("classes");
            const old = this.school, first = !old, tests = (old ? old.tests : []).concat(m.stat.test).slice(-200);
            if (first || m.stat.improved) this.school = { genome: m.champion, score: m.stat.score, fleet: m.stat.fleet, gen: (old ? old.total : 0) + 1, total: (old ? old.total : 0) + 1, tests };
            else this.school = { ...old, total: old.total + 1, tests };
            this.school.why = m.stat.why;
            this.store.set("city.school", this.school); this.teachCity();
            if (this.school.score > NR.CITY_BRAINS.graduate.score) this.vault.note("master");
            if (first) this.setAge("mine");
            else if (m.stat.improved && this.settings.age === "mine") { this.setAge("mine", true); this.callout(`Your brain got better: ${m.stat.score}%`); this.sound.chime([659, 880]); }
            this.showSchool();
        }
        showSchool(note) {
            const s = this.school, on = !!this.worker;
            $("schoolBtn").textContent = on ? "Stop the school" : s ? "Keep training yours" : "Evolve your own";
            $("schoolBtn").className = on ? "" : "go"; $("schoolReset").hidden = !s; $("schoolBoost").hidden = on || !!s; $("schoolTab").classList.toggle("busy", on);
            text("schoolNow", note || (on ? $("schoolNow").textContent : s ? `Best so far: ${s.score === null ? "not retested yet" : s.score + "%"} on the driving test, after ${s.total} generations.` : "90 random brains, one city. Watch your taxi improve as they learn."));
            const cv = $("schoolChart"); cv.hidden = !s || s.tests.length < 2;
            if (!cv.hidden) NR.drawTests(cv, s.tests);
        }
    };

    /** Test result of every generation, with the best so far as a line. */
    NR.drawTests = function (cv, tests) {
        const { g, w, h } = NR.fit(cv), X = i => 30 + i / Math.max(1, tests.length - 1) * (w - 38), Y = v => h - 8 - v / 100 * (h - 16);
        g.textBaseline = "middle"; g.textAlign = "right"; g.fillStyle = "#a3adb0"; g.strokeStyle = "rgba(233,237,232,.1)"; g.lineWidth = 1;
        for (const v of [0, 50, 100]) { g.fillText(v, 24, Y(v)); g.beginPath(); g.moveTo(30, Y(v)); g.lineTo(w, Y(v)); g.stroke(); }
        g.fillStyle = "#3987e5"; tests.forEach((v, i) => { g.beginPath(); g.arc(X(i), Y(v), 2, 0, 7); g.fill(); });
        let best = 0; g.strokeStyle = "#d95926"; g.lineWidth = 2; g.beginPath(); tests.forEach((v, i) => { best = Math.max(best, v); i ? g.lineTo(X(i), Y(best)) : g.moveTo(X(i), Y(best)); }); g.stroke();
    };
})();

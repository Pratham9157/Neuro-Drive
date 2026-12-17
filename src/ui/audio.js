/** Synthesised sound: engine, tyres, wind and beeps. No audio files. */

/**
 * What the engine sounds like at a speed (m/s) and throttle (0..1). Pitch
 * follows road speed from idle to top speed; each gear only adds a small rise
 * and drop on top, so a crawling car always growls low. Pass the gear from last
 * time: it changes down a little later than it changes up, so it cannot flutter.
 */
NR.engineNote = function (speed, load = 0, boosting = false, gear = 1) {
    const top = [0, 12, 20, 29, 39, 50, 80], s = Math.abs(speed), all = Math.min(1.2, s / 56), moving = Math.min(1, s / 12);
    load = NR.clamp(load, 0, 1);
    while (gear < 6 && s > top[gear]) gear++;
    while (gear > 1 && s < top[gear - 1] * 0.88) gear--;
    const rev = NR.clamp((s - top[gear - 1]) / (top[gear] - top[gear - 1]), 0, 1);
    return {
        gear, hz: 38 + 128 * all ** 0.8 + (rev - 0.5) * 18 * moving, cutoff: 240 + 1500 * all ** 0.8 + load * 900 * (0.15 + 0.85 * moving),
        gain: 0.07 + 0.07 * all + load * 0.11 * (0.25 + 0.75 * moving) + (boosting ? 0.08 : 0)
    };
};

NR.Sound = class {
    constructor() { this.on = true; this.ctx = null; }

    /** Browsers only allow audio after a click or key press, so this is called from one. */
    start() {
        if (this.ctx) { this.ctx.resume(); return; }
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return;
        const ctx = this.ctx = new C();
        this.master = ctx.createGain(); this.master.gain.value = 0; this.master.connect(ctx.destination);
        this.filter = ctx.createBiquadFilter(); this.filter.type = "lowpass"; this.filter.Q.value = 2;
        this.engine = ctx.createGain(); this.engine.gain.value = 0;
        this.oscs = [["sawtooth", 1, 0.4], ["square", 0.5, 0.35], ["sawtooth", 1.51, 0.12]].map(([type, ratio, vol]) => {
            const o = ctx.createOscillator(), g = ctx.createGain();
            o.type = type; g.gain.value = vol; o.connect(g).connect(this.filter); o.start();
            return { o, ratio };
        });
        this.filter.connect(this.engine).connect(this.master);
        const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const noise = (type, f, q) => {
            const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
            s.buffer = buf; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0;
            s.connect(b).connect(g).connect(this.master); s.start();
            return g;
        };
        this.skid = noise("bandpass", 1150, 5); this.wind = noise("lowpass", 620, 0.5); this.scrape = noise("bandpass", 2600, 1.2);
        // One-off effects skip the engine's volume, so they are still heard when it is quiet.
        this.fx = ctx.createGain(); this.fx.gain.value = 0.8;
        const limit = ctx.createDynamicsCompressor(); this.fx.connect(limit).connect(ctx.destination);
        this.noise = buf;
        const bed = (type, f, q) => { const g = noise(type, f, q); g.disconnect(); g.connect(this.fx); return g; };
        this.rainBed = bed("highpass", 2400, 0.3); this.cityBed = bed("lowpass", 170, 0.8);
    }

    set(param, v, t = 0.06) { param.setTargetAtTime(v, this.ctx.currentTime, t); }

    /** Call every frame with the car being driven, or null for silence. */
    update(c, level = 1) {
        if (!this.ctx) return;
        this.set(this.master.gain, this.on && c ? 0.5 * level : 0, 0.1);
        if (!c) return;
        const speed = Math.abs(c.vf), n = NR.engineNote(speed, c.throttle, c.boosting, this.gear);
        this.gear = n.gear;
        for (const { o, ratio } of this.oscs) this.set(o.frequency, n.hz * ratio, 0.09);
        this.set(this.filter.frequency, n.cutoff, 0.09);
        this.set(this.engine.gain, n.gain, 0.09);
        this.set(this.skid.gain, c.drifting ? Math.min(0.3, Math.abs(c.vl) * 0.03) : 0);
        this.set(this.scrape.gain, c.scraping ? 0.35 : 0, 0.03);
        this.set(this.wind.gain, speed / 56 * 0.14 + (c.boosting ? 0.15 : 0));
    }

    /** Background: rain anywhere, plus the hum of a city (0..1). */
    ambience(city, rain = this.raining) {
        this.raining = rain;
        if (!this.ctx) return;
        this.set(this.rainBed.gain, this.on && rain ? 0.07 : 0, 0.5); this.set(this.cityBed.gain, this.on ? city * 0.22 : 0, 0.5);
    }
    honk(near = 1) { if (this.ctx && this.on && near > 0.05) for (const d of Math.random() < 0.5 ? [0] : [0, 0.28]) for (const hz of [392, 494]) this.tone("sawtooth", hz, hz * 0.99, 0.1 * near, d ? 0.4 : 0.2, d); }

    beep(hz, len = 0.16, vol = 0.22) {
        if (!this.ctx || !this.on) return;
        const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.frequency.value = hz; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
        o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + len);
    }

    /** A burst of filtered noise that dies away. */
    burst(type, hz, q, vol, len, delay = 0) {
        const t = this.ctx.currentTime + delay, s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
        s.buffer = this.noise; f.type = type; f.frequency.value = hz; f.Q.value = q;
        g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
        s.connect(f).connect(g).connect(this.fx); s.start(t, Math.random() * 1.5); s.stop(t + len);
    }
    tone(type, from, to, vol, len, delay = 0) {
        const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
        g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
        o.connect(g).connect(this.fx); o.start(t); o.stop(t + len);
    }

    /** Layers grow with impact: body thump, crunch, ringing metal, then broken glass. near: 0..1 loudness. */
    crash(force, near = 1) {
        if (!this.ctx || !this.on || near < 0.03) return;
        const k = Math.min(1, force / 16), v = near * (0.3 + 0.7 * k);
        this.tone("sine", 130 + k * 40, 38, 0.9 * v, 0.16 + k * 0.16);
        this.burst("lowpass", 700 + k * 1500, 0.7, 0.9 * v, 0.12 + k * 0.3);
        if (force > 3) for (const hz of [410, 633, 987]) this.tone("square", hz * (0.92 + Math.random() * 0.16), hz * 0.8, 0.07 * v, 0.16 + k * 0.25);
        if (force > 9) for (let i = 0; i < 6; i++) this.burst("bandpass", 4200 + Math.random() * 4000, 9, 0.45 * v, 0.07, 0.05 + Math.random() * 0.35);
    }

    /** Somebody shouting "hey!": a buzzing throat through two moving resonances, like a mouth opening and closing. near: 0..1. */
    shout(near = 1) {
        if (!this.ctx || !this.on || near < 0.05) return;
        const ctx = this.ctx, t = ctx.currentTime, high = Math.random() < 0.5, hz = (high ? 265 : 150) * (0.9 + Math.random() * 0.2), len = 0.34 + Math.random() * 0.12, k = high ? 1.16 : 1;
        const o = ctx.createOscillator(), out = ctx.createGain();
        o.type = "sawtooth"; o.frequency.setValueAtTime(hz * 0.95, t); o.frequency.linearRampToValueAtTime(hz * 1.45, t + 0.1); o.frequency.linearRampToValueAtTime(hz * 1.02, t + len);
        out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(1.5 * near, t + 0.05); out.gain.setValueAtTime(1.5 * near, t + len * 0.55); out.gain.exponentialRampToValueAtTime(0.001, t + len);
        for (const [from, to, q, vol] of [[560, 340, 8, 1], [1750, 2250, 12, 0.7], [2600, 2900, 14, 0.35]]) { const f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = "bandpass"; f.Q.value = q; f.frequency.setValueAtTime(from * k, t); f.frequency.linearRampToValueAtTime(to * k, t + len * 0.8); g.gain.value = vol; o.connect(f).connect(g).connect(out); }
        out.connect(this.fx); this.burst("highpass", 1800, 0.6, 0.12 * near, 0.07); o.start(t); o.stop(t + len);
    }
    door(shut) { if (this.ctx && this.on) { this.burst("lowpass", shut ? 420 : 900, 1, shut ? 0.5 : 0.18, shut ? 0.12 : 0.06); this.tone("sine", shut ? 120 : 260, shut ? 55 : 200, shut ? 0.35 : 0.08, 0.09); } }
    /** A big empty space for a sound to echo in, made once. */
    get cavern() {
        if (this.hall) return this.hall;
        const ctx = this.ctx, n = Math.floor(ctx.sampleRate * 3.2), b = ctx.createBuffer(2, n, ctx.sampleRate), c = this.hall = ctx.createConvolver(), wet = ctx.createGain();
        for (const ch of [0, 1]) { const d = b.getChannelData(ch); let low = 0; for (let i = 0; i < n; i++) { const t = i / n; low += ((Math.random() * 2 - 1) - low) * (0.5 - 0.42 * t); d[i] = low * (1 - t) ** 3.2; } }
        c.buffer = b; wet.gain.value = 0.9; c.connect(wet).connect(this.fx); return c;
    }
    /**
     * One breath of something huge. A throat of three rough voices, torn up by a
     * flutter too fast to hear as a beat, goes through a mouth that opens and
     * shuts; air rushes past it, and the ground shakes underneath.
     */
    growl(at, len, hz, vol, open) {
        const ctx = this.ctx, t = ctx.currentTime + at, out = ctx.createGain(), bite = ctx.createWaveShaper(), curve = new Float32Array(1025), flutter = ctx.createGain(), shake = ctx.createOscillator(), depth = ctx.createGain();
        const shape = (p, list) => list.forEach(([x, v], i) => i ? p.exponentialRampToValueAtTime(Math.max(0.0001, v), t + len * x) : p.setValueAtTime(Math.max(0.0001, v), t + len * x));
        for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 5 + Math.sin(x * 9) * 0.5); } bite.curve = curve;
        shape(out.gain, [[0, 0.0001], [0.16, vol * 0.6], [0.36, vol], [0.62, vol * 0.8], [1, 0.0001]]); out.connect(this.fx); out.connect(this.cavern);
        shake.type = "sawtooth"; shape(shake.frequency, [[0, 19], [0.35, 33], [1, 13]]); depth.gain.value = 0.46; flutter.gain.value = 0.54; shake.connect(depth).connect(flutter.gain); shake.start(t); shake.stop(t + len);
        for (const [f0, f1, f2, q, g] of [[190, 520 * open, 170, 3, 1.5], [620, 1250 * open, 480, 5, 1], [1500, 2700 * open, 1100, 6, 0.55]]) { const f = ctx.createBiquadFilter(), v = ctx.createGain(); f.type = "bandpass"; f.Q.value = q; shape(f.frequency, [[0, f0], [0.36, f1], [0.6, f1 * 0.85], [1, f2]]); v.gain.value = g; flutter.connect(f).connect(v).connect(out); }
        bite.connect(flutter);
        for (const [ratio, type, g] of [[1, "sawtooth", 0.5], [1.013, "sawtooth", 0.45], [0.5, "square", 0.4], [2.97, "sawtooth", 0.14]]) { const o = ctx.createOscillator(), v = ctx.createGain(); o.type = type; shape(o.frequency, [[0, hz * ratio * 0.75], [0.3, hz * ratio * 1.5], [0.55, hz * ratio * 1.25], [1, hz * ratio * 0.5]]); v.gain.value = g; o.connect(v).connect(bite); o.start(t); o.stop(t + len); }
        const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = this.noise; s.loop = true; f.type = "bandpass"; f.Q.value = 0.8; shape(f.frequency, [[0, 350], [0.4, 1900 * open], [1, 240]]); g.gain.value = 0.9; s.connect(f).connect(g).connect(flutter); s.start(t); s.stop(t + len);
    }
    /** Something is coming up: a drone under the water that tightens for `len` seconds. */
    dread(len = 3.6) {
        if (!this.ctx || !this.on) return;
        const ctx = this.ctx, t = ctx.currentTime, out = ctx.createGain(), f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.setValueAtTime(90, t); f.frequency.exponentialRampToValueAtTime(1100, t + len);
        out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(0.7, t + len * 0.92); out.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.12); f.connect(out).connect(this.fx); out.connect(this.cavern);
        for (const [a, b] of [[41, 46], [43.5, 49], [61.5, 73.4], [87, 103.8]]) { const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + len); o.connect(f); o.start(t); o.stop(t + len + 0.2); }
        for (const d of [0.5, 1.5, 2.3, 2.9, 3.3]) this.tone("triangle", 96, 38, 0.55, 0.3, d * len / 3.6);   // a heart, or a tail against the river bed
    }
    /** The river monster: a scream over a roar, a thump in the chest, and a second, lower answer from the hills. */
    roar(near = 1) {
        if (!this.ctx || !this.on || near < 0.05) return;
        this.tone("sine", 74, 25, 0.5 * near, 2.4, 0.1); this.tone("sine", 43, 29, 0.35 * near, 4, 0.3);
        this.growl(0, 3.6, 82, 1.5 * near, 1); this.growl(0.12, 3.1, 123, 0.95 * near, 1.25);
        const ctx = this.ctx, t = ctx.currentTime + 0.35, c = ctx.createOscillator(), m = ctx.createOscillator(), d = ctx.createGain(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        c.type = "sawtooth"; c.frequency.setValueAtTime(310, t); c.frequency.exponentialRampToValueAtTime(940, t + 0.55); c.frequency.setValueAtTime(940, t + 1); c.frequency.exponentialRampToValueAtTime(230, t + 2.3);
        m.frequency.setValueAtTime(91, t); m.frequency.linearRampToValueAtTime(57, t + 2.3); d.gain.value = 420; m.connect(d).connect(c.frequency); f.type = "bandpass"; f.frequency.value = 1900; f.Q.value = 0.9;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.34 * near, t + 0.45); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.3); c.connect(f).connect(g); g.connect(this.fx); g.connect(this.cavern); c.start(t); m.start(t); c.stop(t + 2.4); m.stop(t + 2.4);
        this.growl(3.5, 2.8, 58, 1.3 * near, 0.65);
        this.burst("bandpass", 900, 0.5, 0.4 * near, 3, 0.2);      // water pouring off it
    }
    /** Crackling. Call every frame near a fire. */
    fire(near, dt) {
        if (!this.ctx || !this.on || near < 0.03 || !dt) return;
        if (Math.random() < dt * 26) this.burst("bandpass", 900 + Math.random() * 2600, 1.6, (0.05 + Math.random() * 0.16) * near, 0.02 + Math.random() * 0.05);
        if (Math.random() < dt * 5) this.burst("lowpass", 260, 0.6, 0.32 * near, 0.6);
    }
    /** Two sounds that go on for as long as something is wrong: a car alarm and an ambulance. Call every frame, 0 for silence. */
    emergency(alarm, siren) {
        if (!this.ctx) return;
        const ctx = this.ctx, osc = (type, hz) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = hz; o.start(); return o; }, gain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
        if (!this.warn) {
            if (!alarm && !siren) return;
            const a = gain(0), s = gain(0), chop = gain(0.5), horn = osc("square", 560), hop = gain(170), beat = osc("square", 2.4), cut = ctx.createBiquadFilter(), wail = osc("sawtooth", 980), sweep = gain(390), slow = osc("sine", 0.32), tone = ctx.createBiquadFilter(), half = gain(0.5);
            cut.type = "lowpass"; cut.frequency.value = 2100; beat.connect(hop).connect(horn.frequency); osc("square", 4.8).connect(half).connect(chop.gain); horn.connect(cut).connect(chop).connect(a).connect(this.fx);
            tone.type = "bandpass"; tone.frequency.value = 1300; tone.Q.value = 0.8; slow.connect(sweep).connect(wail.frequency); wail.connect(tone).connect(s).connect(this.fx); this.warn = { a: a.gain, s: s.gain };
        }
        this.set(this.warn.a, this.on ? alarm * 0.1 : 0, 0.05); this.set(this.warn.s, this.on ? siren * 0.2 : 0, 0.12);
    }
    /** Somebody is knocked down, or lands. */
    thump(hard, near = 1) { if (!this.ctx || !this.on || near < 0.05) return; this.tone("sine", 110, 42, 0.8 * hard * near, 0.16); this.burst("lowpass", 480, 0.8, 0.7 * hard * near, 0.13); }
    /** The bell at a bridge that is about to open. */
    bell(near = 1) { if (this.ctx && this.on && near > 0.05) for (let i = 0; i < 8; i++) this.tone("triangle", i % 2 ? 880 : 1046, i % 2 ? 870 : 1036, 0.22 * near, 0.35, i * 0.42); }
    /** A steel pole coming down. */
    clang(near = 1) { if (!this.ctx || !this.on || near < 0.05) return; for (const t of [0.9, 1.08]) { for (const hz of [287, 611, 1043]) this.tone("triangle", hz, hz * 0.985, 0.2 * near * (t > 1 ? 0.4 : 1), 0.7, t); this.burst("lowpass", 900, 0.8, 0.5 * near, 0.15, t); } }
    /** A ship's horn, far too deep for a car: a low chord that swells, holds for `len` seconds and rolls away over the water. */
    horn(near = 1, len = 1.8, delay = 0) {
        if (!this.ctx || !this.on || near < 0.03) return;
        const ctx = this.ctx, t = ctx.currentTime + delay, f = ctx.createBiquadFilter(), g = ctx.createGain(), end = t + len;
        f.type = "lowpass"; f.Q.value = 0.8; f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(950, t + 0.25); f.frequency.setValueAtTime(950, end); f.frequency.linearRampToValueAtTime(300, end + 0.35);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3 * near, t + 0.16); g.gain.setValueAtTime(0.3 * near, end); g.gain.exponentialRampToValueAtTime(0.0001, end + 0.4);
        for (const hz of [87.3, 87.9, 110, 131.2]) { const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(hz * 0.955, t); o.frequency.exponentialRampToValueAtTime(hz, t + 0.2); o.frequency.setValueAtTime(hz, end); o.frequency.exponentialRampToValueAtTime(hz * 0.95, end + 0.4); o.connect(f); o.start(t); o.stop(end + 0.45); }
        f.connect(g); g.connect(this.fx); g.connect(this.cavern);
    }
    /** Money coming in: the drawer, two bright bells, and coins. */
    cash() {
        if (!this.ctx || !this.on) return;
        this.burst("bandpass", 1700, 1.5, 0.35, 0.05); this.burst("lowpass", 500, 1, 0.3, 0.08, 0.03);
        [[1568, 0.1], [2093, 0.19]].forEach(([hz, at]) => { for (const [k, v, len] of [[1, 0.16, 0.75], [2.01, 0.07, 0.5], [2.99, 0.035, 0.3]]) this.tone("sine", hz * k, hz * k * 0.998, v, len, at); });
        for (let i = 0; i < 6; i++) { const hz = 3600 + Math.random() * 2400; this.tone("sine", hz, hz, 0.035, 0.1, 0.34 + i * 0.06 + Math.random() * 0.03); }
    }
    /** A camera: two quick clicks. */
    shutter() { if (this.ctx && this.on) { this.burst("highpass", 2600, 1, 0.5, 0.04); this.burst("bandpass", 1500, 2, 0.5, 0.06, 0.09); } }
    step() { if (this.ctx && this.on) this.burst("lowpass", 500 + Math.random() * 250, 1, 0.12, 0.06); }
    /** Inside a tunnel the engine comes back off the walls. */
    tunnel(on) {
        if (!this.ctx || on === !!this.hollow) return;
        this.hollow = on;
        if (!this.echo) { const d = this.ctx.createDelay(0.5), g = this.ctx.createGain(); this.echo = this.ctx.createGain(); d.delayTime.value = 0.11; g.gain.value = 0.55; this.echo.gain.value = 0; this.master.connect(this.echo).connect(d).connect(g).connect(d); d.connect(this.ctx.destination); }
        this.set(this.echo.gain, on ? 0.6 : 0, 0.15);
    }

    pickup() { if (this.ctx && this.on) { this.tone("triangle", 520, 1250, 0.3, 0.2); this.burst("highpass", 5000, 0.7, 0.14, 0.35, 0.05); } }
    chime(notes) { if (this.ctx && this.on) notes.forEach((n, i) => this.tone("triangle", n, n, 0.16, 0.28, i * 0.09)); }
};

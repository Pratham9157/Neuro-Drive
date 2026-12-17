/**
 * The bank: money, what it bought, and the sights seen. This is the only code
 * that can change them.
 *
 * Everything lives in private fields, so nothing on the page can reach it, and
 * what it saves is signed. A save changed by hand no longer matches its
 * signature and the last honest copy comes back instead. It also pays out no
 * faster than anyone could earn. With no server this cannot stop someone who
 * rewrites the game's own code in their browser; it does stop editing.
 */
(function () {
    const { stringify, parse } = JSON, { round, min, max } = Math, clock = performance.now.bind(performance);   // our own copies, in case someone swaps the page's
    const KEY = "city.career", SPARE = "city.career2", ID = "city.id";
    /** One item per slot can be in use. `look` is what cosmetics.js needs to draw it. */
    const SLOTS = { paint: "Paint", exhaust: "Exhaust", weather: "In the air", sky: "Night sky", glow: "Lights underneath", roof: "On the roof", mountain: "On the mountain" };
    const SHOP = [
        { id: "midnight", slot: "paint", name: "Midnight blue", price: 150, look: { color: 0x14284f, metal: 0.55, rough: 0.28 } },
        { id: "green", slot: "paint", name: "Racing green", price: 150, look: { color: 0x0f4a2c, metal: 0.4, rough: 0.3 } },
        { id: "pink", slot: "paint", name: "Bubblegum", price: 200, look: { color: 0xff5c9e, metal: 0.25, rough: 0.35 } },
        { id: "chrome", slot: "paint", name: "Chrome", price: 900, look: { color: 0xdfe6ea, metal: 0.75, rough: 0.12 } },
        { id: "gold", slot: "paint", name: "Solid gold", price: 2500, look: { color: 0xffab1f, metal: 0.65, rough: 0.2 } },
        { id: "confetti", slot: "exhaust", name: "Confetti", price: 600, about: "A party wherever you have been" },
        { id: "stardust", slot: "exhaust", name: "Stardust", price: 1200, about: "Glitters brightest after dark" },
        { id: "fire", slot: "exhaust", name: "Fire boosters", price: 2000, about: "Flames that grow with the throttle" },
        { id: "ice", slot: "glow", name: "Ice glow", price: 400, look: { hue: 0.54 } },
        { id: "ember", slot: "glow", name: "Ember glow", price: 400, look: { hue: 0.03 } },
        { id: "rainbow", slot: "glow", name: "Rainbow glow", price: 1400, look: { hue: null } },
        { id: "duck", slot: "roof", name: "Rubber duck", price: 300 },
        { id: "crown", slot: "roof", name: "Crown", price: 1100 },
        { id: "leaves", slot: "weather", name: "Autumn leaves", price: 500, about: "Drifting down over every street" },
        { id: "blossom", slot: "weather", name: "Cherry blossom", price: 800, about: "Petals on the breeze" },
        { id: "snow", slot: "weather", name: "Snowfall", price: 1000, about: "Falling snow and white rooftops" },
        { id: "aurora", slot: "sky", name: "Northern lights", price: 1500, about: "Shows after dark in dry weather" },
        { id: "fireworks", slot: "sky", name: "Fireworks", price: 1800, about: "Shows after dark" },
        { id: "lumen", slot: "mountain", name: "Mountain of Light", price: 6000, about: "Floodlit slopes, a hundred thousand watts of sky beams, and fairy lights in every pine. Shows after dark" }
    ];
    /** Secrets around the city, each with a one-off reward. */
    const SECRETS = { monster: 100, first: 250 };
    /** What the first photo of a sight pays. */
    const PHOTO = { summit: 200, monster: 150, lighthouse: 100, stadium: 100 }, PLACES = Object.freeze(["fountain", "wheel", "lighthouse", "ship", "palms", "clock", "stadium", "rocket", "observatory", "robot", "museum", "windmill", "temple", "balloons", "monster", "summit"]);
    const { best: BEST, sets: SETS, sums: SUMS } = NR.TALLY, LIST = NR.AWARDS, has = Object.hasOwn;
    const RATE = 2.5, START = 60;                                  // dollars a second, far above what driving earns
    for (const q of SHOP) { if (q.look) Object.freeze(q.look); Object.freeze(q); }
    NR.PHOTO_PAY = id => has(PHOTO, id) ? PHOTO[id] : 60;
    NR.SHOP = Object.freeze(SHOP); NR.SLOTS = Object.freeze(SLOTS);
    const item = id => SHOP.find(q => q.id === id);

    // ── SHA-256, by hand like everything else. Returns hex. ───────────────────
    const K = new Uint32Array(64), H0 = new Uint32Array(8);
    for (let n = 2, i = 0; i < 64; n++) { let prime = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) prime = false; if (!prime) continue; if (i < 8) H0[i] = (Math.sqrt(n) % 1) * 2 ** 32; K[i++] = (Math.cbrt(n) % 1) * 2 ** 32; }
    const sha = NR.sha256 = function (text) {
        const src = new TextEncoder().encode(text), data = new Uint8Array((src.length + 9 + 63) >> 6 << 6), dv = new DataView(data.buffer), w = new Uint32Array(64), h = H0.slice(), rot = (v, n) => v >>> n | v << 32 - n;
        data.set(src); data[src.length] = 128; dv.setUint32(data.length - 4, src.length * 8);
        for (let o = 0; o < data.length; o += 64) {
            for (let i = 0; i < 64; i++) w[i] = i < 16 ? dv.getUint32(o + i * 4) : w[i - 16] + (rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ w[i - 15] >>> 3) + w[i - 7] + (rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ w[i - 2] >>> 10);
            let [a, b, c, d, e, f, g, q] = h;
            for (let i = 0; i < 64; i++) {
                const t = q + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + (e & f ^ ~e & g) + K[i] + w[i] | 0, u = (rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + (a & b ^ a & c ^ b & c) | 0;
                q = g; g = f; f = e; e = d + t | 0; d = c; c = b; b = a; a = t + u | 0;
            }
            [a, b, c, d, e, f, g, q].forEach((v, i) => { h[i] += v; });
        }
        return Array.from(h, v => v.toString(16).padStart(8, "0")).join("");
    };
    const sign = (id, d) => sha("rubber-duck/" + id + "/" + sha(d.length + id + d));

    /** A career with anything missing, broken or unknown put right. */
    function clean(raw) {
        const r = raw && typeof raw === "object" ? raw : {}, num = (v, hi = 1e9) => Number.isFinite(v) ? NR.clamp(v, 0, hi) : 0, words = v => Array.isArray(v) ? [...new Set(v.filter(x => typeof x === "string"))].slice(0, 100) : [];
        const earned = num(r.earned), owned = words(r.owned).filter(item), on = {};
        for (const slot of Object.keys(SLOTS)) { const id = r.on && typeof r.on === "object" ? r.on[slot] : null; if (owned.includes(id) && item(id).slot === slot) on[slot] = id; }
        const t = r.tally && typeof r.tally === "object" ? r.tally : {}, tally = {}, sets = {};
        for (const key of [...SUMS, ...BEST]) if (has(t, key) && num(t[key])) tally[key] = num(t[key]);
        for (const key of SETS) { const l = words(r.sets && typeof r.sets === "object" ? r.sets[key] : null).slice(0, 12); if (l.length) sets[key] = l; }
        const runs = { five: 0, high: 0, clean: 0 }; for (const key of Object.keys(runs)) runs[key] = Math.floor(num(r.runs && r.runs[key]));
        const album = words(r.album).filter(id => PLACES.includes(id)), got = words(r.got).filter(id => LIST.some(q => q.id === id));
        return { tally, sets, runs, album, got, earned, spent: num(r.spent, earned), rides: Math.floor(num(r.rides)), stars: num(r.stars), seen: words(r.seen), found: words(r.found).filter(k => k in SECRETS), owned, on };
    }

    NR.Vault = class {
        #k; #store; #id; #since; #budget = START; #now; #won = []; #dirty = false;
        /** store: { get, set }. old: accept one save from before saves were signed. now: seconds, for tests. */
        constructor(store, { old = false, now = () => clock() / 1000 } = {}) {
            this.#store = store; this.#now = now; this.#since = now();
            const id = store.get(ID), raw = store.get(KEY);
            this.#id = typeof id === "string" && /^[0-9a-f]{32}$/.test(id) ? id : null;
            const first = !this.#id;
            if (first) { this.#id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join(""); store.set(ID, this.#id); }
            const good = this.#open(raw) || this.#open(store.get(SPARE));
            /** True when a save was there but had been changed by someone else. */
            this.restored = !!raw && !this.#open(raw) && !(first && old);
            this.#k = good || clean(first && old && raw && !raw.s ? raw : null);
            for (const id of this.#k.found) this.#best(id === "monster" ? "monsters" : "relic", 1);   // found before there were achievements
            if (this.#k.owned.includes("lumen")) this.#best("lumen", 1);
            this.#honour(); this.#save(); Object.freeze(this);
        }
        #open(v) {
            if (!v || typeof v.d !== "string" || v.s !== sign(this.#id, v.d)) return null;
            try { return clean(parse(v.d)); } catch { return null; }
        }
        #save() { this.#dirty = false; const d = stringify(this.#k), v = { d, s: sign(this.#id, d) }; this.#store.set(KEY, v); this.#store.set(SPARE, v); }
        /** The other tab saved something. Take it over if it is genuine. */
        sync() { const k = this.#open(this.#store.get(KEY)); if (k) { this.#k = k; this.#dirty = false; } else this.#save(); }
        /** Write down what was only noted so far. Called now and then, and when the page closes. */
        tidy() { if (this.#dirty) this.#save(); }

        get cash() { return this.#k.earned - this.#k.spent; }
        /** A copy to look at. Changing it changes nothing. */
        get book() { const k = this.#k; return { ...k, seen: k.seen.slice(), found: k.found.slice(), owned: k.owned.slice(), album: k.album.slice(), got: k.got.slice(), on: { ...k.on }, tally: { ...k.tally }, runs: { ...k.runs }, sets: Object.fromEntries(Object.entries(k.sets).map(([a, l]) => [a, l.slice()])) }; }

        /** How far along the thing an achievement counts is. */
        #at(of) {
            const k = this.#k;
            if (of === "rides" || of === "earned") return k[of];
            if (of === "owned" || of === "album") return k[of].length;
            if (of === "worn") return Object.keys(k.on).length;
            return SETS.includes(of) ? (k.sets[of] || []).length : k.tally[of] || 0;
        }
        /** Hand out every achievement that has been reached. One can bring in the money for the next. */
        #honour() {
            const k = this.#k;
            for (let more = true; more;) {
                more = false;
                for (const q of LIST) if (!k.got.includes(q.id) && this.#at(q.of) >= q.goal) { k.got.push(q.id); k.earned += q.pay; this.#won.push(q); more = true; }
            }
        }
        #add(key, n) { const t = this.#k.tally; t[key] = min(1e9, BEST.includes(key) ? max(t[key] || 0, n) : (t[key] || 0) + n); }
        #best(key, n) { if (n > (this.#k.tally[key] || 0)) this.#k.tally[key] = n; }
        /** Something happened that achievements count. Unknown keys and odd numbers are ignored. */
        note(key, n = 1) {
            if (SETS.includes(key)) { const l = this.#k.sets[key] || (this.#k.sets[key] = []); if (typeof n !== "string" || n.length > 20 || l.length >= 12 || l.includes(n)) return; l.push(n); }
            else if (!Number.isFinite(n) || n <= 0 || !SUMS.includes(key) && !BEST.includes(key)) return;
            else this.#add(key, n);
            const before = this.#won.length; this.#honour(); this.#dirty = true; if (this.#won.length > before) this.#save();
        }
        /** Achievements won since the last call. */
        news() { return this.#won.splice(0); }
        /** Every achievement with how far along it is. */
        progress() { const got = this.#k.got; return LIST.map(q => ({ q, at: min(q.goal, this.#at(q.of)), got: got.includes(q.id) })); }

        /** The first photo of a sight goes in the book and pays. Returns how much, 0 if there was one already. */
        snap(id) {
            const k = this.#k; if (!PLACES.includes(id) || k.album.includes(id)) return 0;
            const pay = has(PHOTO, id) ? PHOTO[id] : 60; k.album.push(id); k.earned += pay; this.#honour(); this.#save(); return pay;
        }

        /** Bank a finished ride. Returns what was paid. `hand`: the player drove. `clean`: without a bump. */
        ride(amount, stars, { hand = false, clean = false } = {}) {
            const t = this.#now(); this.#budget = min(4000, this.#budget + max(0, t - this.#since) * RATE); this.#since = t;
            const paid = Number.isFinite(amount) ? round(NR.clamp(amount, 0, this.#budget) * 100) / 100 : 0;
            this.#budget -= paid; this.#k.earned += paid; this.#k.rides++; const s = NR.clamp(+stars || 0, 0, 5), run = this.#k.runs; this.#k.stars += s;
            run.five = s === 5 ? run.five + 1 : 0; run.high = s >= 4.5 ? run.high + 1 : 0; if (hand) run.clean = clean ? run.clean + 1 : 0;
            if (s === 5) this.#add("fives", 1); if (s >= 4) this.#add("fours", 1); if (paid) this.#add("bigfare", paid);
            this.#best("run5", run.five); this.#best("run45", run.high); this.#best("clean", run.clean); this.#honour(); this.#save();
            return paid;
        }
        /** Buys and puts on an item. False if it is unknown, already owned or too expensive. */
        buy(id) {
            const q = item(id), k = this.#k;
            if (!q || k.owned.includes(id) || this.cash < q.price) return false;
            k.spent += q.price; k.owned.push(id); k.on[q.slot] = id; if (id === "lumen") this.#best("lumen", 1); this.#honour(); this.#save();
            return true;
        }
        /** A fine, at most NR.BRIDGE_FINE and never more than there is. Returns what was taken. */
        fine(n) { const k = this.#k, take = min(NR.clamp(+n || 0, 0, 500), max(0, k.earned - k.spent)); k.spent += take; this.#save(); return take; }
        wear(id, on) { const q = item(id), k = this.#k; if (!q || !k.owned.includes(id)) return; if (on) k.on[q.slot] = id; else if (k.on[q.slot] === id) delete k.on[q.slot]; this.#honour(); this.#save(); }
        /** Note a sight. True the first time. */
        see(id) { if (this.#k.seen.includes(id)) return false; this.#k.seen.push(String(id)); this.#save(); return true; }
        /** Note a secret. Returns its reward the first time, otherwise 0. */
        find(id) { if (!Object.hasOwn(SECRETS, id) || this.#k.found.includes(id)) return 0; this.#k.found.push(id); this.#k.earned += SECRETS[id]; this.#best(id === "monster" ? "monsters" : "relic", 1); this.#honour(); this.#save(); return SECRETS[id]; }
    };

    /** Once everything is loaded: nobody opens a second vault or swaps the game's functions from the console. */
    NR.lock = function () {
        delete NR.Vault; delete NR.sha256;
        for (const v of Object.values(NR)) if (typeof v === "function") { if (v.prototype) Object.freeze(v.prototype); Object.freeze(v); }
        for (const o of [NR, Math, JSON, Number]) Object.freeze(o);
        Object.defineProperty(globalThis, "NR", { writable: false, configurable: false });
    };
})();

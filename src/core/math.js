NR.define(function (NR) {
    NR.clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
    NR.lerp = (a, b, t) => a + (b - a) * t;
    NR.wrapAngle = a => {
        a %= Math.PI * 2;
        return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a;
    };
    NR.lerpAngle = (a, b, t) => a + NR.wrapAngle(b - a) * t;

    /** Small seedable random generator (mulberry32), so worlds and tests can be repeated. */
    NR.rng = function (seed) {
        let s = seed >>> 0;
        const next = () => {
            s = (s + 0x6D2B79F5) | 0;
            let t = Math.imul(s ^ (s >>> 15), 1 | s);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        next.range = (a, b) => a + (b - a) * next();
        next.int = n => Math.floor(next() * n);
        next.pick = arr => arr[Math.floor(next() * arr.length)];
        next.gauss = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
        return next;
    };
});

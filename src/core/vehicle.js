/**
 * Vehicle physics, shared by evolving cars, rival cars and the human player,
 * so nobody gets different rules. Velocity is kept in world space and pulled
 * towards the car's heading by tyre grip: less grip means a slide.
 */
NR.define(function (NR) {
    NR.DT = 1 / 60;
    NR.CAR = { length: 4.5, width: 1.95, vmax: 56, accel: 11, brake: 19, grip: 9, maxLat: 15, wheelbase: 2.7 };
    const C = NR.CAR, NITRO_MIN = NR.NITRO_MIN = 0.08;

    NR.makeCar = function (track, s, d) {
        const p = track.at(s, d);
        const c = {
            x: p.x, y: p.y, a: p.a, px: p.x, py: p.y, pa: p.a, vx: 0, vy: 0, vf: 0, vl: 0, steer: 0, throttle: 0, yaw: 0,
            idx: p.i, s: 0, d: 0, prog: 0, nitro: 0, boosting: false, spent: false, handbrake: false, drifting: false, hit: 0, alive: true
        };
        track.project(c.x, c.y, c);
        return c;
    };

    /** Advance one fixed step. input: { steer, throttle: -1..1, handbrake, nitro }, and for a person on a street: coast, how fast it slows with both feet up, and hand, how hard the handbrake bites (m/s²). */
    NR.stepCar = function (c, input, track, grip = 1) {
        const dt = NR.DT;
        c.px = c.x; c.py = c.y; c.pa = c.a;
        c.steer += NR.clamp(NR.clamp(input.steer, -1, 1) - c.steer, -5 * dt, 5 * dt);
        c.throttle = NR.clamp(input.throttle, -1, 1);
        c.handbrake = !!input.handbrake;
        // Boost needs a little in the tank to start, and once it runs dry the button must be released first.
        if (!input.nitro) c.boosting = c.spent = false;
        else if (c.boosting) { if (c.nitro <= 0) { c.boosting = false; c.spent = true; } }
        else c.boosting = !c.spent && c.nitro >= NITRO_MIN && c.throttle > 0;

        const cos = Math.cos(c.a), sin = Math.sin(c.a);
        let vf = c.vx * cos + c.vy * sin, vl = -c.vx * sin + c.vy * cos;

        const vmax = c.boosting ? C.vmax * 1.22 : C.vmax;
        if (c.throttle >= 0) {
            const push = C.accel * (c.boosting ? 1.9 : 1) * c.throttle * Math.max(0, 1 - Math.max(0, vf) / vmax) * 1.25;
            if (!(c.handbrake && input.hand)) vf += push * dt;
        } else if (vf > 0.4) vf = Math.max(0, vf + C.brake * c.throttle * Math.sqrt(grip) * dt);
        else vf = Math.max(-8, vf + C.accel * 0.5 * c.throttle * dt);
        vf -= vf * 0.035 * dt;
        if (c.handbrake) vf -= Math.sign(vf) * Math.min(Math.abs(vf), (input.hand || 7) * Math.sqrt(grip) * dt);
        else if (input.coast && !c.throttle) vf -= Math.sign(vf) * Math.min(Math.abs(vf), input.coast * dt);
        if (c.boosting) c.nitro = Math.max(0, c.nitro - dt / 2.6);

        // Turn rate: bicycle model at low speed, limited by tyre grip at high speed.
        const lock = 0.5 * c.steer;
        let yaw = vf / C.wheelbase * Math.tan(lock);
        const limit = C.maxLat * grip * (c.handbrake ? 1.5 : 1) / Math.max(4, Math.abs(vf)) * Math.abs(c.steer);
        yaw = NR.clamp(yaw, -limit, limit);
        c.yaw += (yaw - c.yaw) * Math.min(1, 14 * dt);
        c.a += c.yaw * dt;

        // Sideways speed dies off with grip; what is left over is the drift.
        vl *= Math.exp(-C.grip * grip * (c.handbrake ? 0.17 : 1) * dt);
        const nx = Math.cos(c.a), ny = Math.sin(c.a);
        const vx = vf * cos - vl * sin, vy = vf * sin + vl * cos;
        // Keep world velocity through the rotation, then bleed most of the new slip back into forward speed.
        const before = Math.hypot(vx, vy);
        let nf = vx * nx + vy * ny, nl = -vx * ny + vy * nx;
        const keep = c.handbrake ? 0.995 : 1, after = Math.sqrt(Math.max(0, before * before - nl * nl));
        nf = Math.sign(nf || 1) * NR.lerp(Math.abs(nf), after, keep);
        c.vx = nf * nx - nl * ny; c.vy = nf * ny + nl * nx;
        c.vf = nf; c.vl = nl;
        c.drifting = Math.abs(nl) > 3.2 && Math.abs(nf) > 9;

        c.x += c.vx * dt; c.y += c.vy * dt;
        const old = c.s;
        track.project(c.x, c.y, c);
        c.prog += track.delta(old, c.s);
        if (c.hit > 0) c.hit--;
    };

    /** How far the body sticks out past the wall line (positive = touching). */
    NR.wallOverlap = function (c, track) {
        const rel = c.a - Math.atan2(track.ty[c.idx], track.tx[c.idx]);
        const ext = Math.abs(Math.sin(rel)) * C.length / 2 + Math.abs(Math.cos(rel)) * C.width / 2;
        return Math.abs(c.d) + ext - track.half;
    };

    /** Racing response to a wall: push back on the road, kill speed into the wall, scrub the rest. */
    NR.bounceWall = function (c, track) {
        const over = NR.wallOverlap(c, track);
        if (over <= 0) return 0;
        const side = Math.sign(c.d) || 1, nx = -track.ty[c.idx] * side, ny = track.tx[c.idx] * side;   // points out of the road
        c.x -= nx * over; c.y -= ny * over;
        const into = c.vx * nx + c.vy * ny;
        if (into > 0) {
            c.vx -= nx * into * 1.35; c.vy -= ny * into * 1.35;
            const scrub = Math.max(0.55, 1 - into * 0.035);
            c.vx *= scrub; c.vy *= scrub;
            const road = Math.atan2(track.ty[c.idx], track.tx[c.idx]);
            const aim = Math.abs(NR.wrapAngle(c.a - road)) > Math.PI / 2 ? road + Math.PI : road;
            c.a += NR.wrapAngle(aim - c.a) * Math.min(0.12, into * 0.012);
        }
        track.project(c.x, c.y, c);
        return Math.max(0, into);
    };

    /** Oriented box overlap. Returns null or { depth, nx, ny } with the normal pointing from a to b. */
    NR.boxHit = function (a, b, la = C.length, wa = C.width, lb = C.length, wb = C.width) {
        const dx = b.x - a.x, dy = b.y - a.y;
        const reach = (la + lb + wa + wb) / 2;
        if (dx * dx + dy * dy > reach * reach) return null;
        const ca = Math.cos(a.a), sa = Math.sin(a.a), cb = Math.cos(b.a), sb = Math.sin(b.a);
        const axes = [ca, sa, -sa, ca, cb, sb, -sb, cb];
        let depth = Infinity, bx = 0, by = 0;
        for (let k = 0; k < 8; k += 2) {
            const ux = axes[k], uy = axes[k + 1];
            const ra = Math.abs(ux * ca + uy * sa) * la / 2 + Math.abs(-ux * sa + uy * ca) * wa / 2;
            const rb = Math.abs(ux * cb + uy * sb) * lb / 2 + Math.abs(-ux * sb + uy * cb) * wb / 2;
            const dist = dx * ux + dy * uy, o = ra + rb - Math.abs(dist);
            if (o <= 0) return null;
            if (o < depth) { depth = o; const sg = dist < 0 ? -1 : 1; bx = ux * sg; by = uy * sg; }
        }
        return { depth, nx: bx, ny: by };
    };
});

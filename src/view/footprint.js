/**
 * Where a person can walk among the sights. Nobody drew collision shapes for
 * those, so this reads them off the models themselves: anything solid between
 * knee and head height is a wall, anything flat below the knee is a floor.
 * Worked out for the surroundings once, and again after walking a good way.
 */
(function () {
    const T = THREE, CELL = 0.4, HALF = 130, N = HALF * 2, REACH = CELL * HALF;

    NR.Footprint = class {
        /** root: the Cityscape. base(x, y): height of the ground the models there stand on. */
        constructor(root, city) { this.root = root; this.city = city; this.hit = new Uint8Array(N * N); this.floor = new Float32Array(N * N); this.x = this.y = Infinity; }
        /** Returns { hit, floor } at a point; floor is null where the models have none. */
        at(x, y) {
            if (this.city.bridges.some(b => x > b.x0 && x < b.x1 && Math.abs(y - b.y) < 13)) return null;
            if (Math.max(Math.abs(x - this.x), Math.abs(y - this.y)) > REACH - 12) this.scan(x, y);
            const i = Math.floor((x - this.x) / CELL) + HALF, j = Math.floor((y - this.y) / CELL) + HALF, k = j * N + i, f = this.floor[k];
            return { hit: this.hit[k] === 1, floor: f > -50 ? f : null };
        }
        scan(x, y) {
            this.x = x; this.y = y; this.hit.fill(0); this.floor.fill(-99);
            const top = this.city.summit, base = Math.hypot(x - top.x, y - top.y) < 260 && x > this.city.kerb.x1 ? top.h : 0, lo = base + 0.6, hi = base + 1.7, V = [new T.Vector3(), new T.Vector3(), new T.Vector3()], ball = new T.Sphere();
            this.root.traverseVisible(o => {
                if (!o.isMesh || o.isInstancedMesh || o.userData.low || o.userData.land || o.material.transparent || o.isPoints) return;
                const g = o.geometry, P = g.attributes.position, I = g.index; if (!P || g.isInstancedBufferGeometry) return;
                if (!g.boundingSphere) g.computeBoundingSphere();
                ball.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); if (Math.hypot(ball.center.x - x, ball.center.z - y) > ball.radius + REACH * 1.5) return;
                const n = I ? I.count : P.count, still = o.matrixWorld.equals(IDENTITY), A = P.array;
                for (let i = 0; i < n; i += 3) {
                    const a = I ? I.getX(i) : i, b = I ? I.getX(i + 1) : i + 1, c = I ? I.getX(i + 2) : i + 2;
                    if (still && (Math.abs(A[a * 3] - x) > REACH + 60 || Math.abs(A[a * 3 + 2] - y) > REACH + 60)) continue;
                    V[0].fromBufferAttribute(P, a); V[1].fromBufferAttribute(P, b); V[2].fromBufferAttribute(P, c);
                    if (!still) for (const v of V) v.applyMatrix4(o.matrixWorld);
                    this.mark(V, lo, hi);
                }
            });
        }
        /** Dots a triangle finely enough to leave no gaps. */
        mark([a, b, c], lo, hi) {
            const y0 = Math.min(a.y, b.y, c.y), y1 = Math.max(a.y, b.y, c.y); if (y0 > hi || y1 < lo - 1.2) return;
            const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
            const ny = uz * vx - ux * vz, flat = Math.abs(ny) > 0.75 * Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx);
            const m = Math.min(400, Math.ceil(Math.hypot(ux, uy, uz) / 0.3) + 1), n = Math.min(400, Math.ceil(Math.hypot(vx, vy, vz) / 0.3) + 1);
            for (let i = 0; i <= m; i++) for (let j = 0, e = Math.floor(n * (1 - i / m)); j <= e; j++) {
                const s = i / m, t = j / n, h = a.y + uy * s + vy * t; if (h > hi) continue;
                const p = Math.floor((a.x + ux * s + vx * t - this.x) / CELL) + HALF, q = Math.floor((a.z + uz * s + vz * t - this.y) / CELL) + HALF;
                if (p < 0 || q < 0 || p >= N || q >= N) continue;
                if (h >= lo) this.hit[q * N + p] = 1; else if (flat && h > lo - 1) this.floor[q * N + p] = Math.max(this.floor[q * N + p], h);
            }
        }
    };
    const IDENTITY = new T.Matrix4();
})();

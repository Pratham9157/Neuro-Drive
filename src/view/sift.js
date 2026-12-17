/**
 * Draws only what can be seen. Cars, people, trees, lamps and bollards are
 * drawn many at once from one list each, and three.js draws such a list whole:
 * the far side of town and everything behind the camera too. That kept the
 * graphics chip busy for nothing.
 *
 * NR.sift(mesh, far) keeps the whole list aside, and before each frame
 * NR.siftAll() picks the ones in view and nearer than `far` metres. The code
 * that fills a mesh does not change: setInstance(), setColorAt() and `count`
 * work on the whole list. NR.chunk(mesh) does the same for one big fixed model
 * by cutting it into squares.
 */
(function () {
    const T = THREE, SHADE = 105, all = new Set(), box = new T.Frustum(), M = new T.Matrix4(), eye = new T.Vector3(), way = new T.Vector3();
    const was = { x: 1e9, y: 0, z: 0, a: 0, b: 0, c: 0, fov: 0, aspect: 0, fx: 1e9, fy: 0 };

    /** far: how many metres away it can still be seen from street level; more from higher up. */
    NR.sift = (mesh, far = Infinity) => {
        const g = mesh.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
        const S = mesh.sieve = { mesh, far, total: mesh.count, shown: mesh.count, shade: 0, stale: true, reach: g.boundingSphere.center.length() + g.boundingSphere.radius, extra: [] };
        // The whole list stays in the old arrays; the graphics chip gets new ones, filled afresh.
        const twin = a => { const b = new T.InstancedBufferAttribute(new a.array.constructor(a.array.length), a.itemSize, a.normalized).setUsage(T.DynamicDrawUsage); S.extra.push([a.array, b, a.itemSize]); return b; };
        mesh.full = mesh.instanceMatrix.array; mesh.instanceMatrix = twin(mesh.instanceMatrix);
        for (const [k, a] of Object.entries(g.attributes)) if (a.isInstancedBufferAttribute) { a.full = a.array; g.setAttribute(k, twin(a)); }
        if (mesh.instanceColor) { const full = mesh.instanceColor.array; mesh.instanceColor = twin(mesh.instanceColor); mesh.setColorAt = (i, c) => { c.toArray(full, i * 3); S.stale = true; }; }
        Object.defineProperty(mesh, "count", { get: () => S.shown, set: n => { S.total = n; S.stale = true; } });
        // Only what stands around the car being watched can throw a shadow into the picture. Those come first in the list.
        mesh.onBeforeShadow = () => { S.all = S.shown; S.shown = S.shade; }; mesh.onAfterShadow = () => { S.shown = S.all; };
        mesh.frustumCulled = false; all.add(S); return mesh;
    };

    const inScene = o => { while (o) { if (!o.visible) return false; if (o.isScene) return true; o = o.parent; } return false; };
    const keep = [], rest = [];
    function pick(S, fresh, fx, fy, reach) {
        if (!fresh && !S.stale || !inScene(S.mesh)) return;
        S.stale = false; keep.length = rest.length = 0;
        const A = S.mesh.full, P = box.planes, far = (S.far * reach) ** 2, cast = S.mesh.castShadow, shade = SHADE ** 2;
        for (let i = 0, o = 0; i < S.total; i++, o += 16) {
            const x = A[o + 12], y = A[o + 13], z = A[o + 14], s = Math.hypot(A[o], A[o + 1], A[o + 2]); if (!s) continue;
            if (cast && (x - fx) ** 2 + (z - fy) ** 2 < shade) { keep.push(i); continue; }
            if ((x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2 > far) continue;
            const r = S.reach * s + 3; let seen = true;
            for (let k = 0; k < 4 && seen; k++) { const n = P[k].normal; seen = n.x * x + n.y * y + n.z * z + P[k].constant > -r; }
            if (seen) rest.push(i);
        }
        S.shade = keep.length; S.shown = keep.length + rest.length;
        for (const [from, to, n] of S.extra) {
            const B = to.array; let k = 0;
            for (const list of [keep, rest]) for (const i of list) { const o = i * n; for (let e = 0; e < n; e++) B[k++] = from[o + e]; }
            to.clearUpdateRanges(); if (k) { to.addUpdateRange(0, k); to.needsUpdate = true; }
        }
    }
    /** Call once per frame, after the camera has moved. (fx, fy): the middle of the part with shadows. */
    NR.siftAll = (cam, fx, fy) => {
        cam.updateMatrixWorld(); eye.setFromMatrixPosition(cam.matrixWorld); cam.getWorldDirection(way); box.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
        // Fixed things are only gone through again when the view has changed a little; the 3 m of slack above cover that.
        const turned = Math.abs(way.x - was.a) + Math.abs(way.y - was.b) + Math.abs(way.z - was.c) > 0.002, moved = Math.hypot(eye.x - was.x, eye.y - was.y, eye.z - was.z) > 0.8 || Math.hypot(fx - was.fx, fy - was.fy) > 2;
        const fresh = turned || moved || cam.fov !== was.fov || cam.aspect !== was.aspect;
        if (fresh) Object.assign(was, { x: eye.x, y: eye.y, z: eye.z, a: way.x, b: way.y, c: way.z, fov: cam.fov, aspect: cam.aspect, fx, fy });
        const reach = 1 + Math.max(0, eye.y) / 45; for (const S of all) pick(S, fresh, fx, fy, reach);
    };
    /** Forget a mesh that is thrown away. */
    NR.unsift = mesh => { all.delete(mesh.sieve); };

    /**
     * Cuts one big fixed model into squares of `cell` metres, so that those out
     * of view are skipped. The model itself stays in the scene, undrawn, for
     * code that reads its shape (footprint.js).
     */
    NR.chunk = (mesh, cell = 240) => {
        const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry, P = g.attributes.position.array, n = P.length / 9, squares = new Map(); mesh.updateWorldMatrix(true, false);
        for (let i = 0; i < n; i++) { const o = i * 9, k = Math.floor((P[o] + P[o + 3] + P[o + 6]) / 3 / cell) * 4096 + Math.floor((P[o + 2] + P[o + 5] + P[o + 8]) / 3 / cell); if (!squares.has(k)) squares.set(k, []); squares.get(k).push(i); }
        if (squares.size < 2) return;
        for (const list of squares.values()) {
            const q = new T.BufferGeometry();
            for (const [k, a] of Object.entries(g.attributes)) { const m = a.itemSize * 3, b = new a.array.constructor(list.length * m); list.forEach((t, i) => b.set(a.array.subarray(t * m, t * m + m), i * m)); q.setAttribute(k, new T.BufferAttribute(b, a.itemSize, a.normalized)); }
            const c = new T.Mesh(q, mesh.material); c.castShadow = mesh.castShadow; c.receiveShadow = mesh.receiveShadow; c.renderOrder = mesh.renderOrder; c.userData.low = true; mesh.add(c);
        }
        mesh.layers.disableAll();
        // It never moves, so three.js need not work out again in every frame where its pieces are.
        mesh.updateMatrixWorld(true); mesh.updateMatrixWorld = () => {};
    };
    /** Goes through a finished piece of scenery and cuts up everything that is big and fixed. */
    NR.chunkAll = root => {
        const big = []; root.updateMatrixWorld(true);
        root.traverse(o => { if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.geometry.isInstancedBufferGeometry || o.userData.moves) return; const g = o.geometry, n = (g.index || g.attributes.position).count / 3; if (n < 8000) return;   /* every piece is one more order to the graphics chip, so small ones are cheaper whole */ if (!g.boundingSphere) g.computeBoundingSphere(); if (g.boundingSphere.radius > 95) big.push(o); });
        for (const o of big) NR.chunk(o);
    };
})();

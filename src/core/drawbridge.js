/**
 * The Harbour Bridge opens in the middle for a tall ship. The ship sails a
 * fixed loop: in from the sea, round the basin, a rest at the quay, and out
 * again. Each time it needs the bridge, the lights turn red, the near gates
 * close, everyone still on the bridge drives off, the far gates close, and only
 * then does the road go up. Whoever sits on it through three warnings is
 * fetched by the police. Adds its methods to CitySim; `sim.draw` is its state,
 * or null where there is no such bridge (the driving school).
 */
NR.define(function (NR) {
    const CRUISE = 5, TURNING = 2.4, EASE = 0.5, ASK = 100, WARN = 3.5, LIFT = 5, REST = 60, BOOM = 1.6, PATIENCE = 7, AGAIN = 13, WARNINGS = 3;

    Object.assign(NR.CitySim.prototype, {
        startBridge() {
            const D = this.city.draw; if (!D || this.school) return null;
            return { ...D, phase: "down", t: 0, angle: 0, walls: [], wait: 0, ship: { s: D.holds[0] - 260, v: CRUISE, leg: 0, rest: 0 },
                booms: D.gates.flatMap((x, i) => [-1, 1].map(side => ({ x, side, near: (i === 0) === (side > 0), down: 0, wall: { x, y: D.y + side * 5.9, a: 0, w: 0.7, h: 11.8 } }))) };
        },
        /** May nobody drive onto the bridge right now? */
        bridgeShut() { return !!this.draw && this.draw.phase !== "down"; },
        /** Cars (or the player on foot) between the gates. */
        onBridge() {
            const q = this.draw, on = o => o.x > q.gates[0] - 2 && o.x < q.gates[1] + 2 && Math.abs(o.y - q.y) < 12;
            const list = this.movers.filter(on); if (this.walker && on(this.walker)) list.push(this.walker);
            return list;
        },
        stepBridge() {
            const q = this.draw; if (!q) return;
            const dt = NR.DT, ship = q.ship, hold = q.holds[ship.leg], shut = q.phase !== "down";
            // ── The ship ──
            let far = hold - ship.s; if (far < -1) far = Infinity;
            let v = ship.s > q.basin[0] && ship.s < q.basin[1] ? TURNING : CRUISE;
            if (q.phase !== "open" && far < Infinity) v = Math.min(v, Math.sqrt(Math.max(0, far) * 2 * EASE * 0.7));
            ship.v += NR.clamp(v - ship.v, -EASE * 1.5 * dt, EASE * dt); ship.s += ship.v * dt;
            if (ship.leg === 1 && far < 0.6 && ship.rest < REST) ship.rest += dt;         // tied up in the basin for a while
            const wants = far < (ship.leg ? ship.rest < REST ? 0 : 5 : ASK);
            if (ship.s > q.clears[ship.leg] && q.phase === "open") { this.setBridge("lower"); ship.leg = 1 - ship.leg; ship.rest = 0; if (ship.leg === 0) ship.s -= q.lap; }
            // ── The bridge ──
            q.t += dt;
            if (q.phase === "down" && wants) this.setBridge("warn");
            else if (q.phase === "warn" && q.t > WARN) this.setBridge("clear");
            else if (q.phase === "clear") {
                if (this.tick % 6 === 0) q.busy = this.onBridge();
                const busy = q.busy || (q.busy = this.onBridge());
                q.wait = busy.length ? q.wait + dt : 0;
                const mine = !!this.player && (busy.includes(this.player.car) || busy.includes(this.walker));
                if (!mine) q.warned = 0;
                else if (q.wait > PATIENCE && this.time - (q.told || -99) > AGAIN) {
                    q.told = this.time; const gone = this.player.auto && !this.walker;       // the autopilot is doing its best
                    if (gone || q.warned < WARNINGS) { q.warned = gone ? 1 : q.warned + 1; this.emit("hurry", this.player, { n: q.warned, of: WARNINGS }); } else this.callPolice();
                }
                if (!busy.length && q.booms.every(b => b.down === 1)) this.setBridge("up");
            }
            else if (q.phase === "up" && (q.angle = Math.min(1, q.angle + dt / LIFT)) === 1) this.setBridge("open");
            else if (q.phase === "lower" && (q.angle = Math.max(0, q.angle - dt / LIFT)) === 0) this.setBridge("down");
            // ── The gates ── near ones stop traffic coming on; the far ones stay up until the bridge is empty.
            for (const b of q.booms) {
                const want = !(q.phase === "clear" && this.rescues.some(r => r.phase !== "wait" && Math.abs(r.car.x - b.x) < 24 && Math.abs(r.car.y - q.y) < 12)) && (q.phase === "up" || q.phase === "open" || q.phase === "lower" || q.phase === "clear" && (b.near || !(q.busy && q.busy.length)));
                if (want && !b.down && this.movers.some(o => Math.abs(o.x - b.x) < o.length / 2 + 1.5 && (o.y - q.y) * b.side > -1.5 && Math.abs(o.y - q.y) < 12)) continue;   // never onto a roof
                b.down = NR.clamp(b.down + (want ? dt : -dt) / BOOM, 0, 1);
            }
            if (shut || q.walls.length) q.walls = q.booms.filter(b => b.down > 0.4).map(b => b.wall);
        },
        setBridge(phase) { const q = this.draw; q.phase = phase; q.t = 0; q.wait = 0; q.busy = null; q.warned = 0; this.emit("bridge", null, { phase, x: q.mid, y: q.y }); },
        /** Metres from a car's nose to a closed gate on its way, or Infinity. `half` is half the car's length. */
        gateAhead(route, half, within) {
            if (!this.bridgeShut()) return Infinity;
            let d = -route.s;
            for (let i = route.i; i < route.pieces.length && d < within; i++) { const p = route.pieces[i]; if (p.gate) { const m = d + p.gate - half; if (m > -1.5) return m; } d += p.len; }
            return Infinity;
        },
        shipAt(out = {}) { const q = this.draw, P = q.path, s = ((q.ship.s % q.lap) + q.lap) % q.lap, f = s / q.lap * (P.length - 1), i = Math.min(P.length - 2, Math.floor(f)), t = f - i; out.x = NR.lerp(P[i].x, P[i + 1].x, t); out.y = NR.lerp(P[i].y, P[i + 1].y, t); out.a = NR.lerpAngle(P[i].a, P[i + 1].a, t); return out; }
    });
});

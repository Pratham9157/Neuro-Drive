/**
 * One small picture for every sight, used wherever the place is named: on the
 * road signs, the corner map and the big map. Drawn in code in a box of 24 by
 * 24, in one colour.
 */
(function () {
    const PI = Math.PI;
    /** Each gets a canvas with fill and stroke set, and lines 2 wide with round ends. */
    const DRAW = {
        fountain(g) { arc(g, 12, 9, 7.5, PI * 1.12, PI * 1.5); arc(g, 12, 9, 7.5, PI * 1.5, PI * 1.88); arc(g, 12, 11.5, 3.6, PI * 1.05, PI * 1.95); line(g, [12, 3, 12, 16]); fill(g, [3, 16.5, 21, 16.5, 18, 21.5, 6, 21.5]); },
        wheel(g) { arc(g, 12, 10.5, 8, 0, PI * 2); for (let i = 0; i < 4; i++) { const c = Math.cos(i * PI / 4) * 8, s = Math.sin(i * PI / 4) * 8; line(g, [12 - c, 10.5 - s, 12 + c, 10.5 + s], 1.2); } line(g, [7, 22, 12, 10.5, 17, 22]); },
        lighthouse(g) { fill(g, [9.6, 9, 14.4, 9, 16, 21.5, 8, 21.5]); fill(g, [9, 4.5, 12, 2, 15, 4.5, 15, 7.8, 9, 7.8]); line(g, [3, 3.5, 6.5, 5]); line(g, [3, 8.5, 6.5, 7]); line(g, [21, 3.5, 17.5, 5]); line(g, [21, 8.5, 17.5, 7]); },
        ship(g) { fill(g, [2.5, 16, 21.5, 16, 18.5, 21, 5.5, 21]); fill(g, [11, 3, 11, 14.2, 4, 14.2]); fill(g, [13, 5, 20, 14.2, 13, 14.2]); },
        palms(g) { g.lineWidth = 2.4; g.beginPath(); g.moveTo(11, 21.5); g.quadraticCurveTo(13.5, 15, 12, 9); g.stroke(); for (const [x, y, u, v] of [[4, 5, 3, 10.5], [20, 5, 21, 10.5], [7.5, 1.5, 4.5, 4], [16.5, 1.5, 19.5, 4]]) { g.beginPath(); g.moveTo(12, 9); g.quadraticCurveTo(x, y, u, v); g.stroke(); } },
        clock(g) { arc(g, 12, 12, 9, 0, PI * 2); line(g, [12, 6.5, 12, 12, 15.8, 14.4]); },
        stadium(g) { g.lineWidth = 2.6; g.beginPath(); g.ellipse(12, 12, 9.8, 6.8, 0, 0, 7); g.stroke(); g.beginPath(); g.ellipse(12, 12, 4.6, 2.6, 0, 0, 7); g.fill(); },
        rocket(g) { g.beginPath(); g.moveTo(12, 1.5); g.quadraticCurveTo(17.5, 7, 16, 16); g.lineTo(8, 16); g.quadraticCurveTo(6.5, 7, 12, 1.5); g.fill(); fill(g, [7, 11.5, 3.5, 18, 7.4, 17]); fill(g, [17, 11.5, 20.5, 18, 16.6, 17]); fill(g, [9.6, 17.4, 14.4, 17.4, 12, 22.5]); },
        observatory(g) { g.beginPath(); g.arc(12, 13, 8.5, PI, 0); g.fill(); fill(g, [2.5, 14.5, 21.5, 14.5, 21.5, 21, 2.5, 21]); line(g, [15, 6, 20.5, 2.2], 3); },
        robot(g) { g.beginPath(); g.roundRect(4, 7, 16, 13.5, 3); g.moveTo(10.6, 12.8); g.arc(8.6, 12.8, 2, 0, 7); g.moveTo(17.4, 12.8); g.arc(15.4, 12.8, 2, 0, 7); g.fill("evenodd"); line(g, [12, 6.5, 12, 3]); g.beginPath(); g.arc(12, 2.6, 1.6, 0, 7); g.fill(); },
        museum(g) { fill(g, [12, 2, 22, 8.5, 2, 8.5]); for (const x of [4, 9.2, 14.4]) g.fillRect(x + 0.3, 10, 2.6, 8); g.fillRect(19 - 0.4, 10, 2, 8); g.fillRect(2.2, 19, 19.6, 2.8); },
        windmill(g) { fill(g, [9.6, 12, 14.4, 12, 16.5, 22, 7.5, 22]); for (let i = 0; i < 4; i++) { g.save(); g.translate(12, 9.5); g.rotate(PI / 4 + i * PI / 2); g.fillRect(-0.7, -9.4, 1.4, 9.4); g.fillRect(0.6, -9.4, 2.7, 6.6); g.restore(); } },
        temple(g) { for (const [y, w] of [[2, 5], [8, 7.2], [14, 9.6]]) fill(g, [12, y, 12 + w, y + 4.6, 12 - w, y + 4.6]); g.fillRect(9.6, 18, 4.8, 4); },
        balloons(g) { g.beginPath(); g.moveTo(9.5, 17); g.bezierCurveTo(1.5, 10, 4.5, 1.5, 12, 1.5); g.bezierCurveTo(19.5, 1.5, 22.5, 10, 14.5, 17); g.fill(); g.fillRect(9.3, 18.8, 5.4, 3.7); },
        monster(g) { g.lineWidth = 2.8; g.beginPath(); g.moveTo(6.5, 18); g.lineTo(6.5, 9); g.quadraticCurveTo(6.5, 3.5, 2.8, 5.2); g.stroke(); arc(g, 12.4, 18, 3, PI, 0, 2.8); arc(g, 19, 18, 2.2, PI, 0, 2.6); line(g, [1.8, 21.6, 22.2, 21.6], 1.6); },
        summit(g) { fill(g, [1.5, 21, 9.5, 5.5, 13.4, 13, 15.8, 9.4, 22.5, 21]); }
    };
    const line = (g, p, w = 2) => { g.lineWidth = w; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
    const fill = (g, p) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.fill(); };
    const arc = (g, x, y, r, a, b, w = 2) => { g.lineWidth = w; g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); };

    /** Draws the picture of a sight with its middle at (x, y), `size` across. */
    NR.sightPicture = function (g, id, x, y, size, color = "#fff") {
        if (!DRAW[id]) return;
        g.save(); g.translate(x - size / 2, y - size / 2); g.scale(size / 24, size / 24); g.fillStyle = g.strokeStyle = color; g.lineCap = g.lineJoin = "round"; DRAW[id](g); g.restore();
    };
})();

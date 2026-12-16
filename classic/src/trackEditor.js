/**
 * TrackEditor — modal doodle canvas.
 * - Square 580×580 drawing area (instead of the old thin rectangle)
 * - Game world is 2000×2000 (coords –1000..+1000 in both axes)
 * - User draws freely; start = first drawn point, finish = last point
 * - Callbacks: onApply(customRoad, laneCount, mode)  mode = "ai"|"player"
 *               onReset()
 */
class TrackEditor {
    static GAME_RANGE = 2000;  // world is –1000 to +1000 in both axes

    constructor() {
        // Smaller canvas — easier to draw a precise track and fits most screens
        const sqSize = Math.min(window.innerHeight - 160, 420);
        this.cvW = sqSize;
        this.cvH = sqSize;

        this.rawPoints      = [];
        this.isDrawing      = false;
        this._applyCallback = null;
        this._resetCallback = null;

        this._buildDOM();
    }

    // ── DOM ───────────────────────────────────────────────────────────────────
    _buildDOM() {
        this.modal = document.createElement("div");
        this.modal.id = "trackEditorModal";
        this.modal.style.cssText = `
            display:none; position:fixed; inset:0;
            background:rgba(0,0,0,0.85);
            z-index:1000; justify-content:center; align-items:center;
        `;

        const panel = document.createElement("div");
        panel.style.cssText = `
            display:flex; gap:20px; align-items:flex-start;
            background:#0f0f1a; border:2px solid #FFD700;
            border-radius:12px; padding:22px; max-width:97vw; max-height:97vh;
            overflow:auto;
        `;

        // ── Canvas ───────────────────────────────────────────────────────────
        this.canvas = document.createElement("canvas");
        this.canvas.width  = this.cvW;
        this.canvas.height = this.cvH;
        this.canvas.style.cssText = `
            border:2px solid #333; border-radius:6px; cursor:crosshair;
            touch-action:none; flex-shrink:0;
        `;
        this.ctx = this.canvas.getContext("2d");

        this.canvas.addEventListener("mousedown",  e => this._onDown(e));
        this.canvas.addEventListener("mousemove",  e => this._onMove(e));
        this.canvas.addEventListener("mouseup",    ()  => this._onUp());
        this.canvas.addEventListener("mouseleave", ()  => this._onUp());
        this.canvas.addEventListener("touchstart",  e => { e.preventDefault(); this._onDown(e.touches[0]); }, { passive: false });
        this.canvas.addEventListener("touchmove",   e => { e.preventDefault(); this._onMove(e.touches[0]); }, { passive: false });
        this.canvas.addEventListener("touchend",    ()  => this._onUp(),                                       { passive: false });

        // ── Controls panel ────────────────────────────────────────────────────
        const ctrl = document.createElement("div");
        ctrl.style.cssText = "display:flex;flex-direction:column;gap:12px;min-width:185px;";

        const title = document.createElement("h3");
        title.innerHTML = "🗺 <span style='color:#FFD700'>Track Editor</span>";
        title.style.margin = "0";

        const hint = document.createElement("p");
        hint.innerHTML = `
            Draw your track center-line freely.<br>
            <b style="color:#00e676">First click = START</b><br>
            <b style="color:#FFD700">Release = FINISH</b><br>
            <span style="color:#888;font-size:0.78rem">Use the entire canvas — tracks are no
            longer restricted to a rectangle!</span>
        `;
        hint.style.cssText = "color:#aaa;font-size:0.8rem;line-height:1.6;margin:0;";

        const btnClear   = this._btn("🗑  Clear",              "#c62828", () => this._clearPath());
        const btnAI      = this._btn("🤖  Apply — AI Mode",   "#1a5276", () => this._apply("ai"));
        const btnPlayer  = this._btn("🎮  Apply — Play Mode", "#6a1b9a", () => this._apply("player"));
        const btnReset   = this._btn("↺  Straight Road",      "#1565c0", () => this._resetDefault());
        const btnCancel  = this._btn("✕  Cancel",             "#424242", () => this.hide());

        ctrl.append(title, hint, btnClear, btnAI, btnPlayer, btnReset, btnCancel);
        panel.append(this.canvas, ctrl);
        this.modal.appendChild(panel);
        document.body.appendChild(this.modal);

        document.addEventListener("keydown", e => { if (e.key === "Escape") this.hide(); });
        this.modal.addEventListener("click", e => { if (e.target === this.modal) this.hide(); });

        this._renderEmpty();
    }

    _labeledSlider(label, id, min, max, val, showInt = false) {
        const container = document.createElement("div");
        container.style.cssText = "color:#ccc;font-size:0.82rem;";
        const lspan = document.createElement("span");
        lspan.textContent = label;
        const input = document.createElement("input");
        input.type = "range"; input.min = min; input.max = max; input.value = val;
        input.id = id;
        input.style.display = "block";
        const valEl = document.createElement("b");
        valEl.textContent = val;
        valEl.style.color = "#FFD700";
        container.append(lspan, input, valEl);
        return { container, input, valEl };
    }

    _btn(text, bg, fn) {
        const b = document.createElement("button");
        b.textContent = text;
        b.style.cssText = `
            padding:8px 12px; border:none; border-radius:6px; cursor:pointer;
            font-weight:bold; color:#fff; background:${bg};
            font-size:0.82rem; text-align:left; width:100%;
        `;
        b.onmouseenter = () => b.style.opacity = "0.8";
        b.onmouseleave = () => b.style.opacity = "1";
        b.onclick = fn;
        return b;
    }

    // ── Input ─────────────────────────────────────────────────────────────────
    _getPos(e) {
        const r = this.canvas.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    _onDown(e) { this.isDrawing = true; this.rawPoints = []; this.rawPoints.push(this._getPos(e)); }
    _onMove(e) {
        if (!this.isDrawing) return;
        this.rawPoints.push(this._getPos(e));
        if (this.rawPoints.length % 4 === 0) this._renderPreview();
    }
    _onUp() { if (!this.isDrawing) return; this.isDrawing = false; this._renderPreview(); }

    // ── Coord mapping ─────────────────────────────────────────────────────────
    // Editor pixel → game world coord (–1000 to +1000 both axes)
    _editorToGame(pt) {
        const half = TrackEditor.GAME_RANGE / 2;
        return {
            x:  (pt.x / this.cvW) * TrackEditor.GAME_RANGE - half,
            y:  (pt.y / this.cvH) * TrackEditor.GAME_RANGE - half
        };
    }

    // ── Rendering ─────────────────────────────────────────────────────────────
    _renderEmpty() {
        const { ctx, cvW, cvH } = this;
        ctx.fillStyle = "#1a1a2e";
        ctx.fillRect(0, 0, cvW, cvH);

        ctx.strokeStyle = "#2a2a42";
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        for (let x = 0; x < cvW; x += 50) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, cvH); ctx.stroke(); }
        for (let y = 0; y < cvH; y += 50) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cvW, y); ctx.stroke(); }
        ctx.setLineDash([]);

        ctx.fillStyle = "#333";
        ctx.font = "14px 'Segoe UI',Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("Draw your track freely anywhere on this canvas", cvW/2, cvH/2 - 12);
        ctx.font = "12px 'Segoe UI',Arial";
        ctx.fillText("First click = START  |  Release = FINISH", cvW/2, cvH/2 + 12);
    }

    _renderPreview() {
        this._renderEmpty();
        if (this.rawPoints.length < 4) return;

        const ds = downsamplePath(this.rawPoints, 6);
        const rs = resamplePath(ds, 10);   // uniform spacing removes dense corner clusters
        const sm = smoothPath(rs, 16);     // heavier smoothing rounds off sharp bends
        if (sm.length < 2) return;

        // Road width matches the straight road exactly (STRAIGHT_ROAD_WIDTH global constant)
        const roadW      = (typeof STRAIGHT_ROAD_WIDTH !== "undefined") ? STRAIGHT_ROAD_WIDTH : 300;
        const gameHalf   = roadW / 2;
        const editorHalf = gameHalf * (this.cvW / TrackEditor.GAME_RANGE);
        const { left, right } = computeRoadBorders(sm, editorHalf);
        const ctx = this.ctx;

        // Surface
        ctx.beginPath();
        ctx.moveTo(left[0].x, left[0].y);
        for (let i = 1; i < left.length; i++) ctx.lineTo(left[i].x, left[i].y);
        for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
        ctx.closePath();
        ctx.fillStyle = "#343";
        ctx.fill();

        // Borders
        const drawBorder = (pts) => {
            ctx.strokeStyle = "#ccc"; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
            ctx.stroke();
        };
        drawBorder(left); drawBorder(right);

        // Always 3 lanes (same as the straight road)
        const laneCount   = 3;
        ctx.strokeStyle = "#FFD70088"; ctx.lineWidth = 1.5; ctx.setLineDash([8, 6]);
        for (let i = 1; i < laneCount; i++) {
            const divOffset = editorHalf * (1 - 2 * i / laneCount);
            const { left: div } = computeRoadBorders(sm, divOffset);
            ctx.beginPath(); ctx.moveTo(div[0].x, div[0].y);
            for (let k = 1; k < div.length; k++) ctx.lineTo(div[k].x, div[k].y);
            ctx.stroke();
        }
        ctx.setLineDash([]);

        // Start / Finish dots
        const st = sm[0], fn = sm[sm.length-1];
        ctx.fillStyle = "#00e676"; ctx.beginPath(); ctx.arc(st.x, st.y, 8, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = "#FFD700"; ctx.beginPath(); ctx.arc(fn.x, fn.y, 8, 0, Math.PI*2); ctx.fill();

        ctx.font = "bold 11px Arial"; ctx.textAlign = "center";
        ctx.fillStyle = "#00e676"; ctx.fillText("START", st.x, st.y - 12);
        ctx.fillStyle = "#FFD700"; ctx.fillText("FINISH", fn.x, fn.y - 12);
    }

    // ── Actions ───────────────────────────────────────────────────────────────
    _clearPath() { this.rawPoints = []; this._renderEmpty(); }

    _apply(mode = "ai") {
        if (this.rawPoints.length < 8) {
            this._showCanvasError("Draw a longer path — hold the mouse and drag across the canvas.");
            return;
        }
        const ds = downsamplePath(this.rawPoints, 6);
        const rs = resamplePath(ds, 10);   // uniform spacing first
        const sm = smoothPath(rs, 20);     // aggressive smoothing removes sharp kinks

        // Reject paths that cross themselves (would create blocked tunnels)
        if (pathSelfIntersects(sm)) {
            this._showCanvasError("Track crosses itself — please redraw without overlapping.");
            return;
        }

        const gamePts   = sm.map(p => this._editorToGame(p));
        const roadWidth = (typeof STRAIGHT_ROAD_WIDTH !== "undefined") ? STRAIGHT_ROAD_WIDTH : 300;
        
        // Check if road borders overlap on tight curves (even if centerline doesn't cross)
        if (trackBordersOverlap(gamePts, roadWidth / 2)) {
            this._showCanvasError("Track curves too sharply — road edges overlap. Draw wider turns.");
            return;
        }
        
        const laneCount = 3;
        const road      = new CustomRoad(gamePts, roadWidth, laneCount);

        if (this._applyCallback) this._applyCallback(road, laneCount, mode);
        this.hide();
    }

    /** Overlay a red error message on the editor canvas (no alert popup). */
    _showCanvasError(msg) {
        const { ctx, cvW, cvH } = this;
        // Keep the current preview visible beneath the overlay
        ctx.fillStyle = "rgba(160, 0, 0, 0.62)";
        ctx.fillRect(0, 0, cvW, cvH);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 15px 'Segoe UI', Arial";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("\u26A0 " + msg, cvW / 2, cvH / 2 - 14);
        ctx.fillStyle = "#FFD700";
        ctx.font = "12px 'Segoe UI', Arial";
        ctx.fillText("Click & drag to redraw", cvW / 2, cvH / 2 + 14);
    }

    _resetDefault() {
        if (this._resetCallback) this._resetCallback();
        this.hide();
    }

    // ── API ───────────────────────────────────────────────────────────────────
    show()       { this.modal.style.display = "flex"; }
    hide()       { this.modal.style.display = "none"; }
    onApply(cb)  { this._applyCallback = cb; }
    onReset(cb)  { this._resetCallback = cb; }
}

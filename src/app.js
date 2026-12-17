/** Glue: settings, worker, training screen, race screen, input and the main loop. */
(function () {
    const $ = id => document.getElementById(id), text = (id, v) => { const e = $(id); if (e.textContent !== String(v)) e.textContent = v; };
    const clock = t => t == null ? "–" : `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`;
    const dist = m => m >= 1000 ? (m / 1000).toFixed(2) + " km" : Math.round(m) + " m";
    const pressed = (el, on) => el.setAttribute("aria-pressed", String(!!on));

    const store = {
        get(k, fallback = null) { try { return JSON.parse(localStorage.getItem("nr3d." + k)) ?? fallback; } catch { return fallback; } },
        set(k, v) { try { localStorage.setItem("nr3d." + k, JSON.stringify(v)); } catch { toast("Could not save. Browser storage is full or blocked."); } }
    };
    const defaults = { track: "harbour", hour: 19.1, rain: false, sound: true, help: true, quality: "auto", population: 150, mutation: 1, transfer: true, field: "mixed", laps: 3, left: true, right: true, map: true, cityLeft: true, cityRight: true, cityMap: true, vision: true, age: "graduate", mode: "train", work: "rides", lights: "few" };
    const settings = { ...defaults };
    {   // saved settings count only if they are the right kind of value, so a damaged save cannot break the page
        const was = store.get("settings", {}), one = { quality: ["auto", "high", "low", "cool"], population: [80, 150, 250], field: ["rookie", "mixed", "ace", "duel"], laps: [1, 3, 5], age: ["newborn", "learner", "graduate", "mine"], mode: ["train", "race", "city"], work: ["rides", "short", "grand", "explore"], lights: ["all", "few", "off"] };
        for (const k of Object.keys(defaults)) if (was && typeof was[k] === typeof defaults[k] && (!one[k] || one[k].includes(was[k]))) settings[k] = was[k];
        settings.hour = NR.clamp(settings.hour, 0, 23.9) || 0; settings.mutation = NR.clamp(settings.mutation, 0.3, 2.5) || 1;
    }
    const saveSettings = () => store.set("settings", settings);

    function toast(msg) { const t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 3200); }

    let view;
    try { view = new NR.View($("stage")); }
    catch (err) {
        console.error(err);
        const p = document.createElement("p"), a = document.createElement("a");
        p.className = "no-gl"; a.href = "classic/index.html"; a.textContent = "the classic 2D version";
        p.append("NeuroCitySim needs WebGL 2, which this browser has turned off or does not support. Try turning on hardware acceleration, or open ", a, "."); document.body.replaceChildren(p);
        return;
    }
    const colors = new NR.SpeciesColors(), sound = new NR.Sound(), brainView = new NR.BrainView($("brain"));
    const fitChart = new NR.FitnessChart($("fitChart"), $("tip")), spChart = new NR.SpeciesChart($("spChart"), $("tip"), colors);
    const film = []; let head = 0;                                 // the last frames from the worker, and how far playback has got
    let mode = "train", trackDef, track, frame = null, waiting = false, paused = false, beams = true, history = [], session = null, token = 0, lastTick = 0;

    // ═══ Training worker ══════════════════════════════════════════════════════
    const worker = makeWorker();
    worker.onmessage = e => onWorker(e.data);

    function makeWorker() {
        try { return new Worker(URL.createObjectURL(new Blob([NR.workerSource()], { type: "text/javascript" }))); }
        catch (err) {                                              // same code, same messages, on the page's own thread
            console.warn("Workers are unavailable, training on the main thread.", err);
            const page = { onmessage: null, postMessage: d => setTimeout(() => port.onmessage({ data: d }), 0) };
            const port = { onmessage: null, postMessage: d => setTimeout(() => page.onmessage && page.onmessage({ data: d }), 0) };
            NR.startWorker(port);
            return page;
        }
    }

    function train(seeds = [], limit = 0) {
        frame = null; film.length = 0; waiting = false; history = []; session = null;
        colors.reset(); fitChart.set([]); spChart.set([]);
        $("log").replaceChildren(); $("why").replaceChildren(); $("spList").replaceChildren();
        const li = document.createElement("li"); li.className = "note"; li.textContent = "Appears after the first generation."; $("lineage").replaceChildren(li);
        worker.postMessage({ type: "create", opts: { track: trackDef, size: settings.population, mutation: settings.mutation, grip: grip(), seeds, limit, token: ++token } });
        showFacts();
    }
    const grip = () => settings.rain ? 0.72 : 1;
    const saved = () => { const s = store.get("brain." + trackDef.id); return s && NR.validGenome(s.genome) ? s : null; };

    function onWorker(m) {
        if (m.token !== undefined && m.token !== token) return;    // left over from before a restart
        if (m.type === "frame") { frame = m; m.at = performance.now(); film.push(m); if (film.length > 24) film.shift(); waiting = false; if (m.lead.brain) { brainView.setBrain(m.lead.brain); brainText(m.lead.brain); } }
        if (m.type === "generation") onGeneration(m);
    }

    function brainText(b) {
        const h = b.nodes.filter(n => n.type === 2).length;
        text("brainSize", `${h} hidden neuron${h === 1 ? "" : "s"}, ${b.conns.length} connections`);
    }

    function onGeneration(m) {
        const s = m.stat;
        colors.live(s.species.map(x => x.id));
        for (const x of s.species) x.color = colors.css(x.id);
        const before = history.length ? history[history.length - 1].bestLap : null; history.push(s); if (history.length > 400) history.shift();
        vault.note("gens");
        if (trackDef.kind !== "highway" && s.bestLap !== null) {
            vault.note("alive", s.survivors / s.size * 100);
            if (s.laps >= 1) { vault.note("ailap"); if (!NR.TRACKS.some(t => t.id === trackDef.id)) vault.note("ownlap"); }
            if (before !== null && s.bestLap < before - 0.01) vault.note("records");
        }
        if (m.champion && mode === "train" && frame && frame.rate < 6) sound.chime([659, 880]);
        if (m.champion) {
            session = m.champion;
            const old = saved();
            if (!old || session.fitness > old.fitness) store.set("brain." + trackDef.id, session);
        }
        if (onGeneration.queued) return;                           // at Max speed several can land per frame
        onGeneration.queued = true;
        const lineage = m.lineage || onGeneration.lineage; onGeneration.lineage = lineage;
        requestAnimationFrame(() => { onGeneration.queued = false; showHistory(lineage); });
    }

    function showHistory(lineage) {
        const s = history[history.length - 1];
        if (!s) return;
        fitChart.set(history.slice(-200)); spChart.set(history.slice(-200));
        const row = (tag, cells) => { const r = document.createElement(tag); cells.forEach(c => r.append(c)); return r; };
        const el = (tag, t, style) => { const e = document.createElement(tag); if (t !== null) e.textContent = t; if (style) e.style.cssText = style; return e; };
        $("why").replaceChildren(...Object.entries(s.why).sort((a, b) => b[1] - a[1]).map(([k, n]) => row("li", [el("span", k), el("i", null, `width:${n / s.size * 100}%`), el("span", n)])));
        $("spList").replaceChildren(...s.species.slice().sort((a, b) => b.n - a.n).map(x => { const li = el("li", null); li.append(el("i", null, `background:${x.color}`), `Species ${x.id + 1}: ${x.n}`); return li; }));
        $("log").replaceChildren(...history.slice(-120).reverse().map(h => row("tr", [h.gen, Math.round(h.best), Math.round(h.median), dist(h.dist), h.neurons].map(v => el("td", v)))));
        if (lineage) $("lineage").replaceChildren(...lineage.map(a => { const li = row("li", [el("span", "Gen " + a.gen), el("span", a.how)]); if (/neuron|New conn/.test(a.how)) li.className = "big"; return li; }));
        showFacts();
    }

    /** The leader's engine, plus the thud of nearby cars hitting things. Silent above 5x, where it would only be noise. */
    function trainingSound(f) {
        const L = f.lead, calm = f.rate < 6 && !paused, o = f.leader * 6, now = performance.now(), was = trainingSound.alive;
        sound.update(calm && L.alive ? { vf: L.speed, vl: L.slide, throttle: L.throttle, drifting: L.drifting } : null, 0.6);
        if (calm && was && was.length === f.size && trainingSound.gen === f.gen) for (let i = 0; i < f.size; i++) {
            if (!(was[i] > 0 && f.cars[i * 6 + 4] <= 0) || now - (trainingSound.t || 0) < 70) continue;
            const d = Math.hypot(f.cars[i * 6] - f.cars[o], f.cars[i * 6 + 1] - f.cars[o + 1]);
            if (d < 60) { trainingSound.t = now; sound.crash(i === f.leader ? 9 : 5, (1 - d / 60) * 0.5); }
        }
        trainingSound.alive = Array.from({ length: f.size }, (_, i) => f.cars[i * 6 + 4]); trainingSound.gen = f.gen;
    }

    function showFacts() {
        const hw = trackDef.kind === "highway", best = history.reduce((a, s) => !a || s.best > a.best ? s : a, null), mine = saved();
        text("bestDist", best ? dist(best.dist) + (!hw && best.laps < 1 ? `, ${Math.floor(best.laps * 100)}% of a lap` : "") : "–");
        text("recLabel", hw ? "Most overtakes" : "Best lap");
        text("bestLap", hw ? (best ? Math.max(...history.map(s => s.overtakes)) : "–") : clock(history.length ? history[history.length - 1].bestLap : null));
        const end = history[history.length - 1]; text("survived", end ? `${end.survivors} of ${end.size} (${Math.round(end.survivors / end.size * 100)}%)` : "–");
        text("champInfo", session ? `from gen ${session.gen}` : mine ? "saved from last time" : "none yet");
    }

    function showFrame() {
        const f = frame, L = f.lead;
        text("gen", f.gen); text("genTab", f.gen); text("alive", f.alive); text("popSize", "/" + f.size);
        $("genTime").style.transform = `scaleX(${Math.max(0, 1 - f.time / f.limit).toFixed(3)})`;
        text("lSpeed", Math.round(Math.abs(L.speed) * 3.6) + " km/h"); text("lDist", dist(Math.max(0, L.prog)));
        const hw = track.kind === "highway";
        text("lExtraLabel", hw ? "Overtakes" : "Laps"); text("lExtra", hw ? L.overtakes : Math.max(0, L.prog / track.length).toFixed(1));
        if (settings.right) brainView.draw(L.values);
        if (settings.map) NR.drawTrainMap($("trainMap"), track, f, id => colors.css(id));
        const now = performance.now();
        if (now - (showFrame.t || 0) > 220) {                      // slow enough to read
            showFrame.t = now;
            const [a, b] = NR.explainInWords(L);
            for (const [id, [head, why]] of [["whySteer", a], ["whyPedal", b]]) {
                const h = document.createElement("b"); h.textContent = head;
                $(id).replaceChildren(h, why ? (L.alive ? " " : ": ") + why : "");
            }
            text("rate", paused ? "paused" : `${f.rate < 10 ? f.rate.toFixed(1) : Math.round(f.rate)}× real time`);
        }
    }

    // ═══ Tracks ═══════════════════════════════════════════════════════════════
    const validDef = d => d && typeof d.id === "string" && Array.isArray(d.points) && d.points.length > 20 && d.points.length < 5000 && d.points.every(p => Array.isArray(p) && p.length >= 2 && p.every(v => Number.isFinite(v) && Math.abs(v) < 1e5));
    const myTracks = () => { const l = store.get("tracks", []); return Array.isArray(l) ? l.filter(validDef) : []; };
    const allTracks = () => NR.TRACKS.concat(myTracks());
    const forget = id => { for (const k of ["brain", "times", "ghost"]) localStorage.removeItem(`nr3d.${k}.${id}`); };
    {   // the first release kept a single custom track; move it into the list
        const old = store.get("customTrack");
        if (validDef(old)) { if (!myTracks().some(t => t.id === old.id)) store.set("tracks", [...myTracks(), old]); localStorage.removeItem("nr3d.customTrack"); }
    }

    function loadTrack(def) {
        trackDef = def; track = new NR.Track(def);
        settings.track = def.id; saveSettings();
        text("trackName", def.name); text("trackLen", (track.length / 1000).toFixed(1) + " km"); requestAnimationFrame(showSign);   // the name's width moves the button
        view.setTrack(track);
    }

    function chooseTrack(def) {
        const carry = settings.transfer && session ? session.genome : null;
        loadTrack(def);
        const mine = saved();
        train(mine ? [mine.genome] : carry ? [carry] : [], mine ? mine.limit : 0);
        if (mine) toast("Continuing with the brain you trained here before.");
        else if (carry) toast("New track. Starting from your current champion.");
        if (mode === "race") openSetup();
    }

    function showTracks() {
        const defs = allTracks();
        $("trackGrid").replaceChildren(...defs.map(d => {
            const make = t => document.createElement(t), box = make("div"), b = make("button"), c = make("canvas"), n = make("span"), s = make("small");
            box.className = "track-item"; b.className = "track-card"; n.textContent = d.name; s.textContent = d.blurb || "Your track"; pressed(b, d.id === trackDef.id);
            b.append(c, n, s); b.onclick = () => { $("trackDlg").close(); if (d.id !== trackDef.id) chooseTrack(d); };
            box.append(b);
            if (!NR.TRACKS.includes(d)) {
                const tools = make("div"), x = make("button"), e = make("button"); tools.className = "tools";
                e.textContent = "Rename"; e.setAttribute("aria-label", "Rename " + d.name); e.onclick = () => renameTrack(d, box, n);
                x.className = "del"; x.textContent = "Delete"; x.setAttribute("aria-label", "Delete " + d.name); x.onclick = () => deleteTrack(d);
                tools.append(e, x); box.append(tools);
            }
            return box;
        }));
        const own = document.createElement("button"), bits = [["i", "+"], ["span", "Make your own track"], ["small", "Draw a loop and the cars learn it"]]; own.className = "track-card make"; own.onclick = drawNew;
        own.append(...bits.map(([t, words]) => { const e = document.createElement(t); e.textContent = words; return e; })); $("trackGrid").prepend(own);
        if (!$("trackDlg").open) $("trackDlg").showModal();
        $("trackGrid").querySelectorAll("canvas").forEach((c, i) => NR.drawThumb(c, new NR.Track(defs[i])));
    }

    /** A name field in place of the name on the card. */
    function renameTrack(d, box, label) {
        const old = box.querySelector("form"); if (old) return old.querySelector("input").focus();
        const f = document.createElement("form"), i = document.createElement("input"), ok = document.createElement("button");
        f.className = "rename"; i.maxLength = 28; i.value = d.name; i.setAttribute("aria-label", "New name"); ok.textContent = "Save"; ok.className = "go"; f.append(i, ok); box.append(f); i.focus(); i.select();
        i.onkeydown = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); f.remove(); } };
        f.onsubmit = e => {
            e.preventDefault(); const name = i.value.trim().replace(/\s+/g, " "); f.remove(); if (!name || name === d.name) return;
            d.name = label.textContent = name; store.set("tracks", myTracks().map(t => t.id === d.id ? { ...t, name } : t));
            if (d.id === trackDef.id) { trackDef.name = name; text("trackName", name); }
            toast(`Renamed to ${name}.`);
        };
    }

    function deleteTrack(d) {
        if (!confirm(`Delete "${d.name}"? Its trained brain, lap times and ghost go too.`)) return;
        store.set("tracks", myTracks().filter(t => t.id !== d.id)); forget(d.id);
        if (d.id === trackDef.id) { session = null; $("trackDlg").close(); chooseTrack(NR.TRACKS[1]); }
        else showTracks();
        toast(`Deleted ${d.name}.`);
    }

    function addTrack(def, name) {
        def.id = "my-" + Date.now().toString(36); def.name = name;
        store.set("tracks", [...myTracks(), def]);
        chooseTrack(def); showSign();
    }
    const freeName = () => { const used = new Set(allTracks().map(t => t.name)); let i = 1; while (used.has("My Track " + i)) i++; return "My Track " + i; };
    const editor = new NR.Editor($("drawPad"), $("drawMsg"), $("drawUse"));
    $("trackBtn").onclick = showTracks;
    function drawNew() { $("trackDlg").close(); $("drawDlg").showModal(); $("drawName").value = freeName(); editor.clear(); store.set("knowsTracks", true); showSign(); }
    $("makeBtn").onclick = drawNew;
    /** Points out the button until somebody has used it or waved it away. */
    function showSign() {
        const on = !store.get("knowsTracks") && !myTracks().length, sign = $("makeSign"), b = $("makeBtn").getBoundingClientRect(); sign.hidden = !on; if (!on || !b.width) return;
        const left = Math.max(8, Math.min(b.left, innerWidth - 340)); sign.style.left = left + "px"; sign.style.setProperty("--tip", b.left + b.width / 2 - left - 8 + "px");
    }
    $("makeSignOk").onclick = () => { store.set("knowsTracks", true); showSign(); };
    addEventListener("resize", () => showSign());
    $("drawClear").onclick = () => editor.clear();
    $("drawUse").onclick = () => { $("drawDlg").close(); addTrack(editor.def, $("drawName").value.trim() || freeName()); vault.note("drawn"); };
    $("randomBtn").onclick = () => { $("trackDlg").close(); const seed = (Math.random() * 1e5) | 0; addTrack(NR.randomTrack(seed), "Random " + seed); };

    // ═══ Race ═════════════════════════════════════════════════════════════════
    const PAINT = { you: "#ff5a1f", rookie: "#4cc38a", pro: "#4a90e8", ace: "#e8c547", mine: "#d8dde0" };
    let race = null, raceColors = [], debt = 0, racePaused = false, ghost = null;

    function rivals() {
        const b = NR.BRAINS[trackDef.id] || NR.BRAINS.velocity, mine = saved(), list = [], add = (kind, name) => list.push({ name, genome: b[kind].genome, color: PAINT[kind] });
        if (settings.field === "rookie") ["Rookie A", "Rookie B", "Rookie C"].forEach(n => add("rookie", n));
        if (settings.field === "ace") ["Ace A", "Ace B", "Ace C"].forEach(n => add("ace", n));
        if (settings.field === "mixed") { add("ace", "Ace"); add("pro", "Pro"); add("rookie", "Rookie"); }
        if (mine) list.unshift({ name: "Your AI", genome: mine.genome, color: PAINT.mine });
        return list;
    }

    function openSetup() {
        const mine = saved();
        $("lapsField").hidden = trackDef.kind === "highway";
        $("field").querySelector("[data-v=duel]").disabled = !mine;
        if (!mine && settings.field === "duel") settings.field = "mixed";
        $("myAi").textContent = mine ? `Your AI, trained to generation ${mine.gen} on this track, joins the grid.` : "Train a brain on this track first and it will join the grid.";
        for (const [id, key] of [["field", "field"], ["laps", "laps"]]) $(id).querySelectorAll("button").forEach(b => {
            pressed(b, b.dataset.v === String(settings[key]));
            b.onclick = () => { settings[key] = key === "laps" ? +b.dataset.v : b.dataset.v; saveSettings(); openSetup(); };
        });
        if (!$("raceDlg").open) $("raceDlg").showModal();
    }

    const radio = new NR.Radio({ store, toast });
    // Saves from before they were signed only ever existed on the owner's own computer, so only a page opened from disk accepts one.
    const vault = new NR.Vault(store, { old: location.protocol === "file:" });
    const awards = new NR.Awards({ vault, sound, paid: () => { if (city.sim) city.showCareer(); if ($("shopDlg").open) city.garage.show(); } });
    const city = new NR.CityMode({ radio, view, store, vault, settings, save: saveSettings, toast, sound, makeWorker, sync: () => sync(), clock: h => showHour(h) });
    function setMode(m) {
        if (mode === "city" && m !== "city") city.leave();
        settings.mode = m; saveSettings();
        mode = m; document.body.dataset.mode = m; document.body.classList.remove("bare");
        document.querySelectorAll("[data-mode-btn]").forEach(b => pressed(b, b.dataset.modeBtn === m));
        view.snap = true;
        if (m !== "race") { race = null; sound.update(null); }
        if (m === "race") { previewRace(); openSetup(); }
        if (m === "city") city.enter();
        if (m === "train") requestAnimationFrame(() => { fitChart.set(fitChart.rows); spChart.set(spChart.rows); showSign(); });   // they had no size while hidden
        sync();
    }

    function previewRace() { buildRace(); racePaused = true; }

    function buildRace() {
        const field = rivals();
        race = new NR.Race(track, field, { laps: settings.laps, grip: grip() });
        raceColors = field.map(r => r.color).concat(PAINT.you);
        view.setRacers(raceColors); view.snap = true; view.marks.count = view.markAt = 0;
        const key = ghostKey(), g = store.get(key);
        ghost = trackDef.kind !== "highway" && g && Array.isArray(g.t) ? g : null;
        debt = 0; $("callout").classList.remove("show"); $("lights").hidden = true;
    }
    const ghostKey = () => "ghost." + trackDef.id;

    function startRace() {
        for (const d of ["raceDlg", "resultDlg", "pauseDlg"]) $(d).close();
        buildRace(); racePaused = false; sound.start(); document.activeElement?.blur();
        $("lights").hidden = false; lights(3);
    }
    function lights(left) { $("lights").querySelectorAll("i").forEach((l, i) => l.classList.toggle("on", i < 4 - left && left <= 3)); }
    function callout(t) { const c = $("callout"); c.textContent = t; c.classList.add("show"); clearTimeout(callout.t); callout.t = setTimeout(() => c.classList.remove("show"), 1100); }

    function raceEvent(e) {
        if (e.type === "light") { lights(e.left); sound.beep(440); }
        if (e.type === "go") { $("lights").hidden = true; callout("Go"); sound.beep(880, 0.5); }
        if (e.type === "crash") {
            if (e.mine) view.shake = Math.max(view.shake, Math.min(1.1, e.force * 0.06));
            view.sparks(e.x, e.y, Math.min(22, 3 + Math.round(e.force * 2))); sound.crash(e.force, e.near);
        }
        if (e.type === "pickup") { callout("Nitro"); sound.pickup(); }
        if (e.type === "nearmiss") { callout("Near miss"); vault.note("closecalls"); }
        if (e.type === "lap" && race.player.finish === null && race.player.dist < race.distance) { callout(e.best && e.lap > 1 ? `Best lap ${clock(e.time)}` : `Lap ${clock(e.time)}`); sound.beep(660, 0.2); }
        if (e.type === "finish") sound.chime([523, 659, 784, 1047]);
        if (e.type === "finish") setTimeout(showResults, 900, race);
    }

    function showResults(r) {
        if (r !== race) return;                                    // the player already left or restarted
        const res = r.results(), me = res.findIndex(x => x.you), laps = r.player.lapTimes, hw = track.kind === "highway";
        const recKey = "times." + trackDef.id, rec = store.get(recKey, {}), best = laps.length ? Math.min(...laps) : null, raceKey = hw ? "sprint" : "race" + settings.laps;
        const notes = [], ai = res.findIndex(x => x.name === "Your AI");
        vault.note("races"); if (best !== null && rec.lap && best < rec.lap) vault.note("pbs");
        if (me === 0 && res.length > 1) { vault.note("wins"); if (settings.field === "ace") vault.note("acewins"); if (!hw && NR.TRACKS.some(t => t.id === trackDef.id)) vault.note("circuit", trackDef.id); }
        if (ai >= 0) vault.note(me < ai ? "beatown" : "lostown");
        if (best !== null && (!rec.lap || best < rec.lap)) { notes.push(`New lap record: ${clock(best)}.`); rec.lap = best; }
        else if (rec.lap) notes.push(`Your lap record here is ${clock(rec.lap)}.`);
        if (!rec[raceKey] || r.player.finish < rec[raceKey]) {
            rec[raceKey] = r.player.finish;
            if (!hw) { store.set(ghostKey(), { laps: settings.laps, t: r.trace }); notes.push("This run is now your ghost."); } else notes.push("New best time on the expressway.");
        }
        store.set(recKey, rec);
        $("resultTitle").textContent = me === 0 ? "You won" : `You finished ${["", "", "second", "third", "fourth", "fifth"][me + 1] || me + 1 + "th"}`;
        $("resultRows").replaceChildren(...res.map((x, i) => {
            const tr = document.createElement("tr"); if (x.you) tr.className = "you";
            for (const v of [i + 1, x.name, (x.finished ? "" : "~") + clock(x.time), hw ? "" : clock(x.bestLap)]) { const td = document.createElement("td"); td.textContent = v; tr.append(td); }
            return tr;
        }));
        $("resultNote").textContent = notes.join(" ");
        $("resultDlg").showModal();
    }

    function showRace() {
        const p = race.player, hw = track.kind === "highway", lapNow = race.time - p.lapStart;
        text("place", p.place); text("placeOf", "of " + race.cars.length);
        text("lapNo", hw ? `${dist(Math.max(0, race.distance - p.dist))} to go` : `Lap ${NR.clamp(p.laps + 1, 1, settings.laps)} of ${settings.laps}`);
        text("lapTime", clock(hw ? race.time : lapNow).slice(0, -1));
        text("lapBest", race.bestLap ? "Best " + clock(race.bestLap) : "");
        text("kmh", Math.round(Math.abs(p.vf) * 3.6));
        $("nitro").style.transform = `scaleX(${p.nitro.toFixed(3)})`; $("nitro").parentElement.classList.toggle("on", p.boosting);
        text("dashNote", p.wrongWay ? "Wrong way" : p.boosting ? "Nitro" : p.spent || p.nitro < NR.NITRO_MIN ? "Nitro empty" : p.slip ? "Slipstream" : p.drifting ? "Drift" : p.stuck > 2 ? "Press R to reset" : "");
        const rows = race.order.map(c => { const gap = c === p || race.state === "countdown" ? "" : `${c.dist > p.dist ? "+" : "−"}${Math.round(Math.abs(c.dist - p.dist))} m`; return [c, gap]; });
        const key = rows.map(([c, g]) => c.name + g).join();
        if (key !== showRace.key) {
            showRace.key = key;
            $("order").replaceChildren(...rows.map(([c, g], i) => {
                const li = document.createElement("li"); if (c === p) li.className = "you";
                const dot = document.createElement("i"); dot.style.background = raceColors[race.cars.indexOf(c)];
                const mk = t => { const s = document.createElement("span"); s.textContent = t; return s; };
                li.append(mk(i + 1), dot, mk(c.name), mk(g)); return li;
            }));
        }
        NR.drawMap($("map"), race, raceColors);
    }

    /** Where the player's best run was at this moment. */
    function ghostPose() {
        if (!ghost || race.state !== "racing" || ghost.laps !== settings.laps) return null;
        const q = race.time * NR.Race.GHOST_HZ - 1, i = Math.floor(q) * 3, t = ghost.t, k = q - Math.floor(q);
        if (i < 0 || i + 5 >= t.length) return null;
        return { x: NR.lerp(t[i], t[i + 3], k), y: NR.lerp(t[i + 1], t[i + 4], k), a: NR.lerpAngle(t[i + 2], t[i + 5], k) };
    }

    $("raceGo").onclick = $("resAgain").onclick = $("pRestart").onclick = startRace;
    $("raceBack").onclick = $("resTrain").onclick = $("pQuit").onclick = () => { for (const d of ["raceDlg", "resultDlg", "pauseDlg"]) $(d).close(); setMode("train"); };
    $("resSetup").onclick = () => { $("resultDlg").close(); previewRace(); openSetup(); };
    const pauseRace = () => { if (mode === "race" && race && !racePaused && race.state !== "finished") { racePaused = true; $("pauseDlg").showModal(); } };
    $("racePause").onclick = pauseRace;
    $("pResume").onclick = () => $("pauseDlg").close();
    $("pauseDlg").addEventListener("close", () => { if (mode === "race" && race.state !== "finished") racePaused = false; });
    $("raceDlg").addEventListener("cancel", e => { e.preventDefault(); $("raceDlg").close(); setMode("train"); });
    $("resultDlg").addEventListener("cancel", e => { e.preventDefault(); $("resSetup").click(); });

    // ═══ Input ════════════════════════════════════════════════════════════════
    const keys = new Set();                                        // one listener for the whole app; nothing to leak
    const held = (...k) => k.some(x => keys.has(x));
    addEventListener("blur", () => { keys.clear(); pauseRace(); });

    function playerInput() {
        const i = { steer: held("ArrowRight", "KeyD") - held("ArrowLeft", "KeyA"), throttle: held("ArrowUp", "KeyW") - held("ArrowDown", "KeyS"), handbrake: held("Space"), nitro: held("ShiftLeft", "ShiftRight") };
        const pad = navigator.getGamepads ? [...navigator.getGamepads()].find(p => p && p.mapping === "standard") : null;
        if (pad) {
            const x = pad.axes[0], b = n => pad.buttons[n] ? pad.buttons[n].value : 0;
            if (Math.abs(x) > 0.12) i.steer = Math.sign(x) * ((Math.abs(x) - 0.12) / 0.88) ** 1.5;
            if (b(7) > 0.05 || b(6) > 0.05) i.throttle = b(7) - b(6);
            i.nitro = i.nitro || b(0) > 0.5; i.handbrake = i.handbrake || b(1) > 0.5;
        }
        return i;
    }

    addEventListener("keydown", e => {
        if (document.body.classList.contains("titled")) {
            if (document.querySelector("dialog[open]")) return;
            if (/^(Tab|Shift|Control|Alt|Meta)/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey || /^F\d/.test(e.key) || (e.target.tagName === "BUTTON" && /^(Enter| )$/.test(e.key))) return;
            e.preventDefault(); return begin(settings.mode);
        }
        if (document.querySelector("dialog[open]") || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
        if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
        keys.add(e.code);
        if (e.repeat) return;
        if (e.code === "KeyC") nextCamera();
        if (e.code === "KeyK") return guide.open();
        if (mode === "city") {
            city.key(e.code);
            if (e.code === "BracketLeft") $("handleCityLeft").click();
            if (e.code === "BracketRight") $("handleCityRight").click();
            if (e.code === "KeyH") document.body.classList.toggle("bare");
        } else if (mode === "race") {
            if (e.code === "Escape" || e.code === "KeyP") { e.preventDefault(); pauseRace(); }
            if (e.code === "KeyR" && race.state === "racing") race.recover(race.player);
        } else {
            if (e.code === "Space") setPaused(!paused);
            if (e.code === "KeyB") $("beamBtn").click();
            if (e.code === "KeyN") $("skipBtn").click();
            if (e.code === "KeyM") $("mapBtn").click();
            if (e.code === "BracketLeft") $("handleLeft").click();
            if (e.code === "BracketRight") $("handleRight").click();
            if (e.code === "KeyH" && document.body.classList.toggle("bare")) toast("Press H to bring everything back.");
        }
    });
    for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, () => sound.start());   // browsers need a click or key first
    addEventListener("keyup", e => keys.delete(e.code));
    // A clicked button keeps focus, and Space would press it again instead of pausing.
    document.addEventListener("click", e => { const b = e.target.closest("button"); if (b && e.detail > 0 && !b.closest("dialog")) b.blur(); });

    // ═══ Controls ═════════════════════════════════════════════════════════════
    function setPaused(on) { paused = on; pressed($("pauseBtn"), on); $("pauseBtn").textContent = on ? "Resume" : "Pause"; }
    function nextCamera() { const m = view.nextCamera(); document.querySelectorAll("[data-camera] b").forEach(b => { b.textContent = m; }); }
    /** Training carries on in the background during a race or when the tab is hidden, unless paused. */
    function sync() { waiting = false; worker.postMessage({ type: "background", on: !paused && !city.worker && (mode !== "train" || document.hidden) }); }

    document.querySelectorAll("[data-mode-btn]").forEach(b => { b.onclick = () => { if (mode !== b.dataset.modeBtn) setMode(b.dataset.modeBtn); else if (mode === "race") { previewRace(); openSetup(); } }; });
    document.querySelectorAll("[data-camera]").forEach(b => { b.onclick = nextCamera; });
    document.querySelectorAll("[data-close]").forEach(b => { b.onclick = () => b.closest("dialog").close(); });
    // A click beside a window closes it, the same way Escape does. A drag that only ends out there does not.
    for (const d of document.querySelectorAll("dialog")) {
        const beside = e => { const r = d.getBoundingClientRect(); return e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); }; let began = false;
        d.addEventListener("pointerdown", e => { began = beside(e); });
        d.addEventListener("click", e => { if (began && beside(e) && !(d.id === "drawDlg" && editor.def) && d.dispatchEvent(new Event("cancel", { cancelable: true }))) d.close(); began = false; });
    }
    document.querySelectorAll("[data-speed]").forEach(b => { b.onclick = () => {
        document.querySelectorAll("[data-speed]").forEach(x => pressed(x, x === b));
        worker.postMessage({ type: "speed", value: b.dataset.speed === "max" ? Infinity : +b.dataset.speed });
        setPaused(false);
    }; });
    document.querySelectorAll("[data-tab]").forEach(b => { b.onclick = () => {
        document.querySelectorAll("[data-tab]").forEach(x => { x.setAttribute("aria-selected", String(x === b)); $("tab-" + x.dataset.tab).hidden = x !== b; });
        fitChart.set(fitChart.rows); spChart.set(spChart.rows);
    }; });
    $("pauseBtn").onclick = () => setPaused(!paused);
    $("skipBtn").onclick = () => worker.postMessage({ type: "skip" });
    $("beamBtn").onclick = () => { beams = !beams; pressed($("beamBtn"), beams); };
    function layout() {
        for (const [key, panel, side, name, k] of [["left", "panelLeft", "Left", "evolution", "["], ["right", "panelRight", "Right", "live brain", "]"], ["cityLeft", "cityLeft", "CityLeft", "taxi", "["], ["cityRight", "cityRight", "CityRight", "autopilot", "]"]]) {
            const open = settings[key], h = $("handle" + side), label = `${open ? "Hide" : "Show"} the ${name} panel`;
            $(panel).classList.toggle("closed", !open);
            h.setAttribute("aria-expanded", String(open)); h.setAttribute("aria-label", label); h.title = `${label} (${k})`;
        }
        pressed($("mapBtn"), settings.map); $("trainMap").hidden = !settings.map; document.body.classList.toggle("map-on", settings.map);
        pressed($("cityMapBtn"), settings.cityMap); $("cityMap").hidden = !settings.cityMap; document.body.classList.toggle("city-map-on", settings.cityMap);
    }
    for (const [id, key] of [["handleLeft", "left"], ["handleRight", "right"], ["mapBtn", "map"], ["handleCityLeft", "cityLeft"], ["handleCityRight", "cityRight"], ["cityMapBtn", "cityMap"]]) $(id).onclick = () => { settings[key] = !settings[key]; saveSettings(); layout(); };
    layout();
    $("helpBtn").onclick = () => $("helpDlg").showModal();
    let keysStopped = false;                                       // a window opened from the top bar stopped the race, so closing it starts it again
    const holdRace = on => {
        if (on) { keysStopped = mode === "race" && !!race && !racePaused; if (keysStopped) racePaused = true; }
        else if (keysStopped) { keysStopped = racePaused = false; keys.clear(); }
    };
    const guide = new NR.KeyGuide({ store, mode: () => document.body.classList.contains("titled") ? settings.mode : mode, pause: holdRace });
    // Contact: the address opens the visitor's own mail program, or can be copied. The site sends nothing itself.
    for (const id of ["contactBtn", "titleContact"]) $(id).onclick = e => { e.stopPropagation(); if (document.querySelector("dialog[open]")) return; holdRace(true); $("contactDlg").showModal(); };
    $("contactDlg").addEventListener("close", () => { holdRace(false); $("contactCopy").textContent = "Copy address"; });
    $("contactCopy").onclick = async () => {
        const a = $("contactMail"); let ok = true;
        try { await navigator.clipboard.writeText(a.textContent); } catch { ok = false; getSelection().selectAllChildren(a); }   // no clipboard here: leave it selected, ready for Ctrl+C
        $("contactCopy").textContent = ok ? "Copied" : "Press Ctrl+C";
    };

    const showHour = (hour = settings.hour) => { const h = Math.floor(hour), m = Math.floor(hour % 1 * 60); $("hourOut").textContent = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`; view.hour = hour; if (document.activeElement !== $("hour")) $("hour").value = hour; };
    $("hour").oninput = e => { settings.hour = +e.target.value; city.hour = null; showHour(); };
    $("hour").onchange = e => { saveSettings(); e.target.blur(); };
    $("rainBtn").onclick = () => {
        settings.rain = view.rain = !settings.rain; pressed($("rainBtn"), settings.rain); saveSettings();
        worker.postMessage({ type: "grip", value: grip() });
        if (race) race.opts.grip = grip();
        if (city.sim) city.sim.grip = grip();
        sound.ambience(mode === "city" ? 1 : 0, settings.rain);
        toast(settings.rain ? "Wet road: 28% less grip for everyone, including your AI." : "Dry road again.");
    };
    $("soundBtn").onclick = () => { settings.sound = sound.on = !settings.sound; pressed($("soundBtn"), sound.on); saveSettings(); };
    $("quality").onchange = e => { settings.quality = e.target.value; view.setQuality(settings.quality); saveSettings(); };
    $("mutation").oninput = e => { settings.mutation = +e.target.value; $("mutationOut").textContent = settings.mutation.toFixed(1) + "×"; worker.postMessage({ type: "mutation", value: settings.mutation }); };
    $("mutation").onchange = saveSettings;
    $("population").onchange = e => { settings.population = +e.target.value; saveSettings(); const s = session || saved(); train(s ? [s.genome] : [], s ? s.limit : 0); };
    $("transfer").onchange = e => { settings.transfer = e.target.checked; saveSettings(); };
    $("resetBtn").onclick = () => {
        if (!confirm(`Start from random brains on ${trackDef.name}? This deletes the brain saved for this track.`)) return;
        localStorage.removeItem("nr3d.brain." + trackDef.id); train([]);
    };
    $("exportBtn").onclick = () => {
        const s = saved();
        if (!s) return toast("No brain to export yet. Let one generation finish.");
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: "NeuroCitySim", track: trackDef.name, ...s })], { type: "application/json" }));
        a.download = `neurocitysim-${trackDef.id}-gen${s.gen}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    $("importBtn").onclick = () => $("importFile").click();
    $("importFile").onchange = async e => {
        const f = e.target.files[0]; e.target.value = "";
        if (!f) return;
        if (f.size > 2e6) return toast("That file is too big to be a NeuroCitySim brain.");
        let d = null; try { d = JSON.parse(await f.text()); } catch { /* reported below */ }
        if (!d || !NR.validGenome(d.genome)) return toast("That file is not a NeuroCitySim brain.");
        train([d.genome]); toast("Brain imported. The new population descends from it.");
    };

    // ═══ Main loop ════════════════════════════════════════════════════════════
    let last = performance.now();
    /**
     * Frames from the worker arrive a little early or late, and showing each as
     * it comes makes cars stutter. So they are played back a moment behind, on
     * a clock that runs evenly, with positions worked out in between.
     */
    function playback(dt) {
        const z = film[film.length - 1], a0 = film[0], took = (z.at - a0.at) / 1000, pace = took > 0 ? (z.clock - a0.clock) / took : 1;
        if (film.length < 4 || pace > 8 || paused) { head = z.clock; return z; }
        const aim = z.clock - 0.034 * pace; head += dt * pace;
        head = Math.abs(aim - head) > 0.1 * Math.max(1, pace) ? aim : head + (aim - head) * Math.min(1, dt * 3);
        head = NR.clamp(head, a0.clock, z.clock);
        let i = film.length - 2; while (i > 0 && film[i].clock > head) i--;
        const a = film[i], b = film[i + 1], t = b.clock > a.clock ? NR.clamp((head - a.clock) / (b.clock - a.clock), 0, 1) : 1;
        if (a.gen !== b.gen || a.cars.length !== b.cars.length || a.traffic.length !== b.traffic.length) return t < 1 ? a : b;
        const between = (p, q, n) => { const out = q.slice(); for (let o = 0; o < q.length; o += n) if (Math.hypot(q[o] - p[o], q[o + 1] - p[o + 1]) < 12) { out[o] = NR.lerp(p[o], q[o], t); out[o + 1] = NR.lerp(p[o + 1], q[o + 1], t); out[o + 2] = NR.lerpAngle(p[o + 2], q[o + 2], t); } return out; };
        return { ...b, cars: between(a.cars, b.cars, 6), traffic: between(a.traffic, b.traffic, 5) };
    }

    /**
     * How many screen refreshes to let pass per picture. Nobody needs more than
     * about 60 a second, even on a 144 Hz screen, and half of that will do
     * while the game is paused, a window is open over it or another program is
     * in front. The rest would only be heat.
     */
    let beat = 16, seen = 0, skipped = 0;
    function every(now) {
        beat = NR.lerp(beat, NR.clamp(now - seen, 4, 40), 0.03); seen = now;
        const still = document.querySelector("dialog[open]") || !document.hasFocus() || (mode === "city" ? city.paused : mode === "race" ? racePaused : paused);
        view.idle = !!still || settings.quality === "cool";
        return Math.max(1, Math.floor((1000 / beat + 5) / 60)) * (view.idle && beat < 22 ? 2 : 1);
    }

    function loop(now) {
        requestAnimationFrame(loop);
        if (++skipped < every(now)) return; skipped = 0;
        const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
        if (mode === "city") return city.frame(dt, playerInput());
        if (mode === "race" && race) {
            if (!racePaused) {
                debt += dt;
                const input = playerInput();
                while (debt >= NR.DT) { race.step(input); debt -= NR.DT; }
                for (const e of race.events.splice(0)) raceEvent(e);
            }
            view.drawRace(race, NR.clamp(debt / NR.DT, 0, 1), racePaused ? 0 : dt, ghostPose());
            showRace(); sound.update(racePaused || race.state === "finished" ? null : race.player);
            return;
        }
        if (!waiting) { waiting = true; worker.postMessage({ type: "tick", dt: Math.min(0.1, (now - lastTick) / 1000), paused }); lastTick = now; }
        if (frame) { view.drawTraining(playback(dt), dt, id => { colors.claim(id); return colors.three(id); }, beams); showFrame(); trainingSound(frame); } else sound.update(null);
    }
    document.addEventListener("visibilitychange", () => { if (document.hidden) pauseRace(); last = performance.now(); sync(); });

    // ═══ Start ════════════════════════════════════════════════════════════════
    $("hour").value = settings.hour; showHour(); view.rain = settings.rain; sound.on = settings.sound;
    pressed($("rainBtn"), settings.rain); pressed($("soundBtn"), settings.sound);
    $("mutation").value = settings.mutation; $("mutationOut").textContent = settings.mutation.toFixed(1) + "×";
    $("population").value = settings.population; $("transfer").checked = settings.transfer; $("quality").value = settings.quality;
    view.setQuality(settings.quality);
    loadTrack(allTracks().find(t => t.id === settings.track) || NR.TRACKS[1]);
    const mine = saved();
    train(mine ? [mine.genome] : [], mine ? mine.limit : 0);
    if (mine) toast(`Welcome back. Continuing from your generation ${mine.gen} champion.`);

    /**
     * The title screen. Browsers keep a page silent until its first click or
     * key press, so this makes that press the natural way in: from here on
     * there is sound.
     */
    view.mode = "drone";
    function begin(m) {
        if (!document.body.classList.contains("titled")) return;
        document.body.classList.remove("titled"); keys.clear(); document.activeElement?.blur(); showSign();
        view.mode = "chase"; view.snap = true;
        sound.start(); sound.ambience(0, settings.rain); sound.chime([392, 523, 659, 784]);
        if (m !== "train") setMode(m); else { settings.mode = "train"; saveSettings(); }
        if (m === "train" && !store.get("seen")) { store.set("seen", true); $("helpDlg").showModal(); }
    }
    document.querySelectorAll("[data-start]").forEach(b => { b.onclick = e => { e.stopPropagation(); begin(b.dataset.start); }; });
    $("title").onclick = () => begin(settings.mode);
    requestAnimationFrame(loop);
NR.lock();                                                     // nothing is handed to the console: see vault.js
})();

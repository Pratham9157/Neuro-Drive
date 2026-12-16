/**
 * The taxi's radio, used in the City only. Three sources: free full-length
 * songs from Audius (a public music service, no account or key), a Spotify or
 * YouTube link in that service's own player, or the listener's own files. Nothing here
 * contacts the internet until someone picks a station, searches or pastes a link.
 */
(function () {
    const $ = id => document.getElementById(id), API = "https://api.audius.co/v1/tracks/", APP = "app_name=browser-radio";
    const STATIONS = { "Lo-Fi": "Lo-Fi", Electronic: "Electronic", "Hip-hop": "Hip-Hop/Rap", House: "House", Jazz: "Jazz", Rock: "Rock", Pop: "Pop", Ambient: "Ambient" };

    /** "https://open.spotify.com/track/ID" or "spotify:track:ID" → the address of Spotify's embedded player, or null. */
    NR.spotifyEmbed = function (text) {
        const m = /(?:^|open\.spotify\.com\/(?:intl-[a-z-]+\/)?|spotify:)(track|album|playlist|artist|episode|show)[/:]([A-Za-z0-9]{22})(?:$|[?/#\s])/.exec(text.trim());
        return m && `https://open.spotify.com/embed/${m[1]}/${m[2]}?theme=0`;
    };

    /** A YouTube or YouTube Music link, playlist or single video → the address of YouTube's embedded player, or null. */
    NR.youtubeEmbed = function (text) {
        if (!/^(https?:\/\/)?([a-z]+\.)?(youtube\.com|youtu\.be)\//i.test(text.trim())) return null;
        const list = /[?&]list=([\w-]{10,64})(?:[&#\s]|$)/.exec(text), one = /(?:[?&]v=|youtu\.be\/|\/shorts\/)([\w-]{11})(?:[?&#\s]|$)/.exec(text), base = "https://www.youtube-nocookie.com/embed/";
        return list ? `${base}videoseries?list=${list[1]}&autoplay=1` : one ? `${base}${one[1]}?autoplay=1` : null;
    };
    /** Spotify's player tells the page how long the piece it plays is. Songs are never this short, its samples always are. */
    NR.spotifySample = m => !!m && m.type === "playback_update" && !!m.payload && m.payload.duration > 0 && m.payload.duration < 31000;

    NR.Radio = class {
        /** app: { store, toast } */
        constructor(app) {
            Object.assign(this, app);
            const s = this.store.get("radio", {}) || {};
            this.volume = Number.isFinite(s.volume) ? NR.clamp(s.volume, 0, 1) : 0.6;
            this.list = []; this.at = 0; this.asked = 0; this.fails = 0; this.files = []; this.away = true; this.resume = false; this.spotify = null;
            const a = this.audio = new Audio(); a.preload = "none"; a.volume = this.volume ** 2;
            a.onended = () => this.skip(1);
            a.onplaying = () => { this.fails = 0; this.show(); };
            a.onpause = a.onwaiting = () => this.show();
            a.onerror = () => { if (!a.getAttribute("src")) return; if (++this.fails < 4 && this.list.length > 1) this.skip(1); else { this.stop(); this.say("Could not play that. Check your connection."); } };
            for (const name of Object.keys(STATIONS)) { const b = document.createElement("button"); b.textContent = name; b.onclick = () => this.station(name); $("stations").append(b); }
            $("radioBtn").onclick = () => this.open($("radio").hidden);
            $("radioPlay").onclick = () => this.toggle();
            $("radioNext").onclick = () => this.skip(1); $("radioPrev").onclick = () => this.skip(-1);
            $("radioVol").value = this.volume;
            $("radioVol").oninput = e => { this.volume = +e.target.value; a.volume = this.volume ** 2; };
            $("radioVol").onchange = e => { this.store.set("radio", { volume: this.volume }); e.target.blur(); };
            $("radioFind").onsubmit = e => { e.preventDefault(); const q = $("radioQuery"), v = q.value.trim(); q.blur(); if (v) this.find(v); };
            $("radioQuery").onfocus = e => e.target.select();
            $("radioQuery").onkeydown = e => { if (e.key === "Escape") e.target.blur(); };
            $("radioFiles").onchange = e => { this.own([...e.target.files]); e.target.value = ""; e.target.blur(); };
            $("spotifyAgain").onclick = () => this.embed(this.spotify);
            addEventListener("message", e => {                     // only believe Spotify, and only the player we opened
                const f = $("spotify").firstChild;
                if (e.origin === "https://open.spotify.com" && f && e.source === f.contentWindow && NR.spotifySample(e.data)) $("sampleNote").hidden = false;
            });
            this.show();
        }
        get playing() { return !this.audio.paused; }
        open(on) { $("radio").hidden = !on; $("radioBtn").setAttribute("aria-expanded", String(on)); }
        say(t) { $("radioNow").textContent = t; $("radioBy").textContent = ""; }

        find(v) {
            const link = NR.spotifyEmbed(v);
            if (link) return this.playSpotify(link);
            const tube = NR.youtubeEmbed(v);
            if (tube) return location.protocol === "file:" ? this.toast("YouTube only plays once the game is on a website. It refuses pages opened from a file.") : this.playSpotify(tube);
            if (/spotify/i.test(v) && /[/:]/.test(v)) return this.toast("That does not look like a Spotify song, album or playlist link.");
            this.load(`search?query=${encodeURIComponent(v)}&limit=30&${APP}`, `Nothing found for “${v}”.`);
        }
        station(name) { this.load(`trending?genre=${encodeURIComponent(STATIONS[name])}&limit=50&${APP}`, "That station is empty right now.", true, name); }

        async load(path, empty, shuffle, station = null) {
            const ask = ++this.asked;                              // only the newest request may change what is playing
            this.stop(); this.mark = station; this.say("Tuning in…"); this.marks();
            try {
                const r = await fetch(API + path); if (!r.ok) throw new Error(r.status);
                const found = ((await r.json()).data || []).filter(t => t && t.id && t.is_streamable !== false && !t.is_stream_gated && !(t.access && t.access.stream === false))
                    .map(t => ({ title: String(t.title), by: String((t.user && t.user.name) || ""), link: t.permalink, src: `${API}${encodeURIComponent(t.id)}/stream?${APP}` }));
                if (ask !== this.asked) return;
                if (!found.length) return this.say(empty);
                if (shuffle) for (let i = found.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [found[i], found[j]] = [found[j], found[i]]; }
                this.list = found; this.play(0);
            } catch { if (ask === this.asked) this.say("No connection to the music service. Your own files still work."); }
        }
        own(files) {
            files = files.filter(f => /^audio\//.test(f.type) || /\.(mp3|m4a|ogg|wav|flac|opus)$/i.test(f.name));
            if (!files.length) return;
            this.asked++; this.stop(); this.files.forEach(URL.revokeObjectURL); this.mark = null; this.marks();
            this.list = files.map(f => ({ title: f.name.replace(/\.[^.]+$/, ""), by: "Your file", src: URL.createObjectURL(f) }));
            this.files = this.list.map(t => t.src); this.play(0);
        }

        play(i) {
            this.at = (i + this.list.length) % this.list.length; this.audio.src = this.list[this.at].src; this.start();
        }
        start() {
            if (this.away) { this.resume = true; return; }
            this.audio.play().catch(() => this.show()); this.show();
        }
        skip(n) { if (this.list.length) this.play(this.at + n); }
        toggle() { if (this.playing) this.audio.pause(); else if (this.list.length) this.start(); else this.station("Lo-Fi"); }
        stop() { this.audio.pause(); this.audio.removeAttribute("src"); this.list = []; this.embed(null); this.show(); }

        playSpotify(url) { this.asked++; this.stop(); this.mark = null; this.marks(); this.embed(url); this.show(); }
        embed(url) {
            this.spotify = url; $("spotify").replaceChildren(); $("sampleNote").hidden = true;
            if (!url || this.away) return;
            const f = document.createElement("iframe");
            const tube = url.includes("youtube");
            Object.assign(f, { src: url, title: tube ? "YouTube player" : "Spotify player", allow: "autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture", referrerPolicy: "strict-origin-when-cross-origin", width: "100%", height: tube ? 226 : 152 });
            $("spotify").append(f);
        }

        /** The radio belongs to the taxi: it goes quiet when you leave the city and carries on when you are back. */
        enter() { this.away = false; if (this.spotify) this.embed(this.spotify); if (this.resume) { this.resume = false; this.start(); } }
        leave() { this.resume = this.playing; this.audio.pause(); this.away = true; $("spotify").replaceChildren(); $("sampleNote").hidden = true; }
        mute(on) { if (this.audio.muted !== on) this.audio.muted = on; }

        marks() { for (const b of $("stations").children) b.setAttribute("aria-pressed", String(b.textContent === this.mark)); }
        show() {
            const t = this.list[this.at], s = !!this.spotify;
            $("radioPlay").textContent = this.playing ? "Pause" : "Play"; $("radioPlayer").hidden = s;
            $("radioBtn").classList.toggle("on-air", this.playing || s);
            $("radioNext").disabled = $("radioPrev").disabled = this.list.length < 2;
            $("radioNow").textContent = t ? t.title : "Nothing playing"; $("radioBy").replaceChildren();
            if (!t) return;
            $("radioBy").append(t.by);
            if (t.link) { const a = document.createElement("a"); a.href = "https://audius.co" + (String(t.link).startsWith("/") ? "" : "/") + t.link; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = "on Audius"; $("radioBy").append(" ", a); }
        }
    };
})();

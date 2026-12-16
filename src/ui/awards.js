/**
 * The achievements window and the note that pops up when one is won, and the
 * picture book with a photo of every sight visited. vault.js decides what has
 * been won and pays for it; this only shows it.
 */
(function () {
    const $ = id => document.getElementById(id), money = v => "$" + Math.floor(v).toLocaleString("en-US");
    const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined && text !== "") e.textContent = text; if (cls) e.className = cls; return e; };
    const medal = (q, won = true) => { const m = el("i", "★", `medal r${q.rank}${won ? "" : " off"}`); m.setAttribute("aria-hidden", "true"); return m; };
    /** How far along, in words: "3 of 10", "1.2 of 5 km", "$340 of $500". */
    function tell(q, at) {
        if (q.unit === "$") return `${money(at)} of ${money(q.goal)}`;
        if (q.unit === "m") return q.goal >= 1000 ? `${(Math.floor(at / 100) / 10).toFixed(1)} of ${q.goal / 1000} km` : `${Math.floor(at)} of ${q.goal} m`;
        if (q.unit === "s") return `${Math.floor(at / 60)} of ${q.goal / 60} min`;
        return `${Math.floor(at)}${q.unit} of ${q.goal}${q.unit}`;
    }

    NR.Awards = class {
        /** app: { vault, sound, paid() } */
        constructor(app) {
            this.app = app; this.queue = []; this.filter = "all";
            $("awardsBtn").onclick = () => this.open();
            $("awardsSeg").querySelectorAll("button").forEach(b => { b.onclick = () => { this.filter = b.dataset.show; this.show(); $("awardsList").scrollTop = 0; }; });
            setInterval(() => this.look(), 700); setInterval(() => app.vault.tidy(), 5000); addEventListener("pagehide", () => app.vault.tidy());
            this.count();
        }
        open() { this.show(); $("awardsDlg").showModal(); }
        count() { const n = this.app.vault.book.got.length; $("awardsCount").textContent = `${n}/${NR.AWARDS.length}`; }

        /** Anything new to announce? Not over the title screen. */
        look() {
            if (document.body.classList.contains("titled")) return;
            const fresh = this.app.vault.news();
            if (fresh.length) {
                this.count(); this.app.paid(); if ($("awardsDlg").open) this.show();
                // Somebody who has played for a while gets a whole pile on the first day.
                if (fresh.length > 4) this.queue.push({ name: `${fresh.length} achievements at once`, line: "You were busy before anyone was counting.", pay: fresh.reduce((t, q) => t + q.pay, 0), rank: 3 }); else this.queue.push(...fresh);
            }
            if (!this.queue.length || this.showing) return;
            const q = this.queue.shift(), box = $("award"), text = el("div"); this.showing = true;
            text.append(el("small", "Achievement"), el("b", q.name), el("span", q.line)); box.replaceChildren(medal(q), text, el("strong", "+" + money(q.pay)));
            // An open dialog covers the rest of the page, so the note goes inside it.
            (document.querySelector("dialog[open]") || document.body).append(box);
            requestAnimationFrame(() => box.classList.add("show")); this.app.sound.chime([659, 784, 988, 1319]);
            setTimeout(() => { box.classList.remove("show"); setTimeout(() => { document.body.append(box); this.showing = false; }, 400); }, 4600);
        }

        show() {
            const all = this.app.vault.progress(), won = all.filter(a => a.got).length, pick = { all: () => true, won: a => a.got, open: a => !a.got }[this.filter];
            $("awardsSum").textContent = `${won} of ${all.length} won`;
            $("awardsSeg").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.show === this.filter)));
            // What is still open comes nearest to done first.
            const near = (a, b) => this.filter === "open" ? b.at / b.q.goal - a.at / a.q.goal : 0;
            const boxes = [...new Set(NR.AWARDS.map(q => q.group))].map(group => {
                const mine = all.filter(a => a.q.group === group), rows = mine.filter(pick).sort(near); if (!rows.length) return null;
                const box = el("section"), list = el("ul"), head = el("h3", group); head.append(el("small", `${mine.filter(a => a.got).length} of ${mine.length}`));
                list.append(...rows.map(({ q, at, got }) => {
                    const li = el("li", "", got ? "got" : ""), text = el("div");
                    text.append(el("b", q.name), el("em", q.line), el("small", got || q.goal === 1 ? q.how : `${q.how} (${tell(q, at)})`));
                    if (!got && q.goal > 1) { const bar = el("div", "", "bar-fill"), fill = el("i"); fill.style.width = at / q.goal * 100 + "%"; bar.append(fill); text.append(bar); }
                    li.append(medal(q, got), text, el("strong", (got ? "" : "+") + money(q.pay))); return li;
                }));
                box.append(head, list); return box;
            }).filter(Boolean);
            $("awardsList").replaceChildren(...boxes.length ? boxes : [el("p", this.filter === "won" ? "Nothing won yet. Your first one is a single taxi ride away." : "All done. Every last one.", "note")]);
        }
    };

    // ── The picture book ──────────────────────────────────────────────────────
    const when = p => { const h = p.hour, t = h < 5 ? "Night" : h < 8 ? "Sunrise" : h < 12 ? "Morning" : h < 17 ? "Afternoon" : h < 20 ? "Evening" : "Night"; return t + (p.rain ? ", in the rain" : ""); };

    NR.Album = class {
        /** app: { vault, store, sights(), here(), again(id), visit(id) } */
        constructor(app) { this.app = app; $("albumBtn").onclick = () => this.open(); $("albumBig").onclick = () => this.enlarge(null); }
        open() { this.enlarge(null); this.show(); $("albumDlg").showModal(); }
        /** A saved photo, if it really is one. */
        photo(id) {
            const p = this.app.store.get("album." + id);
            return p && typeof p.src === "string" && p.src.length < 400000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(p.src) && Number.isFinite(p.hour) ? p : null;
        }
        keep(id, src, hour, rain) { this.app.store.set("album." + id, { src, hour: Math.round(hour * 10) / 10, rain: !!rain }); if ($("albumDlg").open) this.show(); }
        show() {
            const sights = this.app.sights(), had = this.app.vault.book.album, here = this.app.here();
            $("albumSum").textContent = `${had.length} of ${sights.length} places`;
            $("albumPages").replaceChildren(...sights.map(q => {
                const p = had.includes(q.id) && this.photo(q.id), li = el("li", "", p ? "photo" : "empty"), cap = el("b", q.name);
                if (p) {
                    const b = el("button"), img = el("img"); img.src = p.src; img.alt = `Your photo of ${q.name}`; b.append(img); b.setAttribute("aria-label", `Look closer at ${q.name}`); b.onclick = () => this.enlarge(q, p);
                    li.append(b, cap, el("small", when(p)));
                } else {
                    const gap = el("div", had.includes(q.id) ? "Photo lost. Visit again for a new one" : `First photo pays ${money(NR.PHOTO_PAY(q.id))}`, "gap"); li.append(gap, cap);
                }
                if (here === q.id && p) { const b = el("button", "Take a new photo", "again"); b.onclick = () => { $("albumDlg").close(); this.app.again(q.id); }; li.append(b); }
                else if (here !== q.id && !p) { const b = el("button", "Take me there", "again"); b.onclick = () => { $("albumDlg").close(); this.app.visit(q.id); }; li.append(b); }
                return li;
            }));
        }
        enlarge(q, p) {
            const big = $("albumBig"); big.hidden = !q; $("albumPages").hidden = !!q; if (!q) return;
            const img = el("img"), text = el("p", q.about); img.src = p.src; img.alt = ""; big.replaceChildren(img, el("b", q.name), text, el("small", when(p) + ". Click to go back to the pages.")); big.focus();
        }
    };
})();

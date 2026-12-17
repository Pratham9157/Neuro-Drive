/**
 * The list of every key and shortcut. KEYS is the one place they are written
 * down for the player; the code that acts on them is in app.js and citymode.js.
 */
(function () {
    const $ = id => document.getElementById(id);
    const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };

    // Each line: the keys, then what they do. "or" between keys is shown as a word.
    const KEYS = {
        train: [
            ["While they learn", [["Space"], "Pause or carry on"], [["N"], "Skip to the next generation"], [["B"], "Sensor beams on or off"], [["M"], "Corner map on or off"]],
            ["What you see", [["C"], "Change the camera"], [["["], "Left panel"], [["]"], "Right panel"], [["H"], "Hide everything, press again to bring it back"], [["K"], "This list"]]
        ],
        race: [
            ["Driving", [["W", "A", "S", "D", "or", "arrows"], "Drive"], [["Space"], "Handbrake"], [["Shift"], "Nitro. Blue canisters refill it"], [["R"], "Put the car back on the road"]],
            ["Other", [["C"], "Change the camera"], [["P", "or", "Esc"], "Pause"], [["K"], "This list"]],
            ["Gamepad", [["Left stick"], "Steer"], [["RT"], "Accelerate"], [["LT"], "Brake"], [["A"], "Nitro"], [["B"], "Handbrake"]]
        ],
        city: [
            ["Driving", [["W", "A", "S", "D", "or", "arrows"], "Drive. Takes the wheel from the autopilot"], [["Space"], "Handbrake"], [["T"], "Autopilot on or off"], [["R"], "Put the taxi back on the road"], [["1", "2", "3"], "Take another ride request"]],
            ["On foot", [["E"], "Get out of the stopped taxi, or back in"], [["W", "A", "S", "D"], "Walk"], [["Shift"], "Run"], [["R"], "Jump back to the taxi"], [["E"], "At the cable car: join the line, or leave it"], [["Q"], "At the cable car: skip the line. Costs $100"], [["C"], "In the cable car: from inside or outside"]],
            ["Looking around", [["Drag"], "Look around with the mouse"], [["Scroll"], "Closer or further away"], [["C"], "Change the camera"], [["F"], "Watch the next robotaxi"], [["V"], "Car vision: see what the brain sees"]],
            ["Open", [["M"], "Big map. Click a sight to be driven there"], [["G"], "Garage"], [["B"], "Picture book"], [["J"], "Music"], [["N"], "Next song"], [["K"], "This list"]],
            ["Screen", [["P", "or", "Esc"], "Pause"], [["["], "Left panel"], [["]"], "Right panel"], [["H"], "Hide everything, press again to bring it back"]]
        ]
    };

    NR.KeyGuide = class {
        /** app: { mode(), pause(on), store }. pause() stops a race while the list is open. */
        constructor(app) {
            this.app = app;
            $("keysBtn").classList.toggle("fresh", !app.store.get("knowsKeys"));   // stands out until it has been opened once
            $("keysBtn").onclick = () => this.open();
            $("titleKeys").onclick = e => { e.stopPropagation(); this.open(); };
            $("helpKeys").onclick = () => { $("helpDlg").close(); this.open(); };
            $("keysSeg").querySelectorAll("button").forEach(b => { b.onclick = () => this.show(b.dataset.keys); });
            $("keysDlg").addEventListener("close", () => app.pause(false));
        }
        open() {
            if (document.querySelector("dialog[open]")) return;
            this.app.store.set("knowsKeys", true); $("keysBtn").classList.remove("fresh");
            this.app.pause(true); this.show(this.app.mode()); $("keysDlg").showModal();
        }
        show(mode) {
            $("keysSeg").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.keys === mode)));
            $("keysList").replaceChildren(...KEYS[mode].map(([name, ...lines]) => {
                const part = el("section"), list = el("dl"); part.append(el("h3", name), list);
                for (const [keys, what] of lines) {
                    const k = el("dt"); for (const c of keys) k.append(c === "or" ? el("span", "or") : el("kbd", c));
                    const row = el("div"); row.append(k, el("dd", what)); list.append(row);
                }
                return part;
            }));
            $("keysDlg").scrollTop = 0;
        }
    };
})();

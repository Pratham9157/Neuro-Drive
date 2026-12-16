/**
 * The garage window: what taxi money buys. Everything here is for looks only
 * and never changes how a car drives. vault.js keeps the money and the list of
 * items; view/cosmetics.js draws them.
 */
(function () {
    const $ = id => document.getElementById(id), money = v => "$" + Math.floor(v).toLocaleString("en-US");

    NR.Garage = class {
        /** app: { vault, changed(), sound } */
        constructor(app) { this.app = app; $("shopBtn").onclick = () => this.open(); }
        open() { this.show(); $("shopDlg").showModal(); }
        show() {
            const { vault } = this.app, k = vault.book, cash = vault.cash, el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
            $("shopCash").textContent = money(cash);
            $("shopList").replaceChildren(...Object.entries(NR.SLOTS).map(([slot, title]) => {
                const box = el("section"), list = el("ul", "", "shop-items");
                for (const q of NR.SHOP.filter(i => i.slot === slot)) {
                    const own = k.owned.includes(q.id), on = k.on[slot] === q.id, li = el("li"), text = el("div"), b = el("button", own ? (on ? "Take off" : "Use") : money(q.price));
                    text.append(el("b", q.name)); if (q.about) text.append(el("small", q.about));
                    if (!own) { b.className = cash >= q.price ? "go" : ""; b.disabled = cash < q.price; b.title = b.disabled ? `${money(q.price - cash)} more to go` : ""; }
                    b.setAttribute("aria-label", `${own ? b.textContent : "Buy"} ${q.name}${own ? "" : " for " + money(q.price)}`);
                    b.onclick = () => {
                        if (own) vault.wear(q.id, !on);
                        else { if (!vault.buy(q.id)) return; this.app.sound.chime([523, 659, 784, 1047]); }
                        this.app.changed(); this.show();
                        const again = $("shopList").querySelector(`[data-item="${q.id}"]`); if (again) again.focus();   // the list was redrawn
                    };
                    b.dataset.item = q.id; if (on) li.className = "on";
                    if (q.look && q.look.color !== undefined) { const s = el("i"); s.style.background = "#" + q.look.color.toString(16).padStart(6, "0"); li.append(s); }
                    li.append(text, b); list.append(li);
                }
                box.append(el("h3", title), list);
                return box;
            }));
        }
    };
})();

// "The code": every file and function of the game, with a search box.
import { $, make, loadCode, colour, button } from "./lib.js";

const PLACES = { server: "Server", shared: "Shared by both", client: "Browser", "client/views": "Browser, the screens", framework: "The mini-framework" };
const folder = (p) => p.slice(0, p.lastIndexOf("/"));

export function startCode() {
    const search = make("input", { type: "search", id: "code-search", placeholder: "Try bomb, chat or timer", autocomplete: "off" });
    const found = make("p", { class: "small", role: "status" });
    const list = make("div", { class: "files", role: "group", "aria-label": "Files and functions" });
    const view = make("div", { class: "code-view" });
    $("code-box").append(make("div", { class: "code-side" }, make("label", { for: "code-search" }, "Search files and functions"), search, found, list), view);
    let files = null, path = null, name = null;

    function results() {
        const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
        const hit = (s) => words.every((w) => s.toLowerCase().includes(w));
        let nf = 0, nn = 0, group = null;
        const out = [];
        for (const f of files) {
            const fns = words.length ? f.fns.filter(([n, , , note]) => hit(`${n} ${note}`)) : [];
            if (words.length && !fns.length && !hit(`${f.p} ${f.note}`)) continue;
            if (folder(f.p) !== group) { group = folder(f.p); out.push(make("h4", {}, PLACES[group])); }
            nf++;
            nn += words.length ? fns.length : f.fns.length;
            out.push(make("button", { class: "file-row", "aria-current": String(f.p === path && !name), onclick: () => open(f.p) }, make("b", {}, f.p.slice(f.p.lastIndexOf("/") + 1)), make("span", {}, String(f.fns.length || ""))));
            for (const [n] of fns) out.push(make("button", { class: "fn-row", "aria-current": String(f.p === path && n === name), onclick: () => open(f.p, n) }, n));
        }
        list.replaceChildren(...out);
        found.textContent = !words.length ? `${nf} files, ${nn} functions.` : nf ? `${nn} ${nn === 1 ? "function" : "functions"} in ${nf} ${nf === 1 ? "file" : "files"}.` : "Nothing fits. Try another word.";
    }
    function open(p, n = null, focus = false) {
        const f = files.find((x) => x.p === p);
        path = p;
        name = n;
        const fn = f.fns.find((x) => x[0] === n);
        if (!fn) name = null;
        const code = make("ol", { class: "source", tabindex: "0", "aria-label": `Source of ${p}` });
        f.src.split("\n").forEach((l, i) => code.append(make("li", { class: fn && i + 1 >= fn[1] && i + 1 <= fn[2] ? "on" : "" }, ...colour(l))));
        view.replaceChildren(
            make("h3", { tabindex: "-1" }, p),
            make("p", {}, f.note),
            f.fns.length ? make("div", { class: "fn-chips", role: "group", "aria-label": "Functions in this file" }, f.fns.map(([x]) => make("button", { "aria-pressed": String(x === name), onclick: () => open(p, x === name ? null : x) }, x))) : "",
            fn ? make("p", { class: "say" }, make("b", {}, `${fn[0]}: `), fn[3]) : "",
            code);
        if (fn) code.scrollTop = Math.max(0, code.children[fn[1] - 1].offsetTop - code.offsetTop - 24);
        results();
        if (focus) view.querySelector("h3").focus({ preventScroll: true });
    }
    const ready = () => loadCode().then((data) => { if (!files) { files = data; open("server/game.js"); } }, () => {
        view.replaceChildren(make("p", {}, "The code could not be loaded."), button("Try again", ready));
    });
    search.addEventListener("input", () => { if (files) results(); });
    new IntersectionObserver((e, me) => { if (e[0].isIntersecting) { me.disconnect(); ready(); } }, { rootMargin: "800px" }).observe($("code"));
    // links anywhere on the page: data-open="server/game.js#explode"
    document.addEventListener("click", async (e) => {
        const a = e.target.closest("[data-open]");
        if (!a) return;
        e.preventDefault();
        await ready();
        if (!files) return;
        const [p, n] = a.dataset.open.split("#");
        search.value = "";
        open(p, n || null, true);
        history.pushState(null, "", "#code");
        $("code").scrollIntoView();
    });
}

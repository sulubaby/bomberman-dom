// ─────────────────────────────────────────────────────────────
// router.js — routing: keeping the URL and the state in sync
//
//   URL   -> state : the path, its :params and ?query are copied into the
//                    state, plus whatever data the matching route returns
//   state -> URL   : navigate("/active") changes the URL
//
// All pages are listed in ONE route table:
//
//   createRouter(store, {
//     "/":           () => ({ page: "home" }),
//     "/user/:id":   ({ params }) => ({ page: "user", userId: params.id }),
//     "/old-page":   "/",                     // a string redirects
//     "*":           () => ({ page: "notFound" })
//   });
//
// Ideas taken from well-known small routers: patterns with :params and
// splats (page.js, Navigo), the most specific match wins whatever the order
// (Vue Router's ranking), named routes + href() for links (Navigo, Vue),
// guards that can cancel or redirect (Vue's beforeEach, Navigo's hooks),
// async route data where only the latest navigation wins (Mithril's
// onmatch), and an optional history mode without "#" (page.js, Navigo).
// ─────────────────────────────────────────────────────────────

let active = null;   // the running router, used by navigate() / href()

/* ───────── reading the URL ───────── */

function decode(text) {
    try {
        return decodeURIComponent(text);
    } catch {
        return text;   // a broken % sequence: keep the raw text
    }
}

// "?tag=a&tag=b&q=hi" -> { tag: ["a", "b"], q: "hi" }
function parseQuery(search) {
    const query = {};
    for (const [key, value] of new URLSearchParams(search)) {
        if (key in query) {
            query[key] = [].concat(query[key], value);
        } else {
            query[key] = value;
        }
    }
    return query;
}

// { q: "hi", tag: ["a", "b"] } -> "?q=hi&tag=a&tag=b"
function buildQuery(query = {}) {
    const params = new URLSearchParams();
    for (const key in query) {
        for (const value of [].concat(query[key])) {
            if (value !== undefined && value !== null && value !== false) {
                params.append(key, value === true ? "" : String(value));
            }
        }
    }
    const text = params.toString();
    return text ? "?" + text : "";
}

function normalize(path) {
    if (!path.startsWith("/")) {
        path = "/" + path;
    }
    // "/active/" and "/active" are the same page
    return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}

// the raw path and query from the URL, e.g. { raw: "/user/7", search: "?tab=1" }
function readUrl(mode, base) {
    let text;
    if (mode === "history") {
        text = location.pathname + location.search;
        if (base && text.startsWith(base)) {
            text = text.slice(base.length);
        }
    } else {
        text = location.hash.slice(1);   // "#/active" -> "/active"
    }
    const q = text.indexOf("?");
    const raw = normalize(q === -1 ? text : text.slice(0, q));
    return { raw, search: q === -1 ? "" : text.slice(q) };
}

/* ───────── matching ───────── */

// "/user/:id/:tab?" -> a matcher with a score: static parts beat :params,
// :params beat splats, so the most specific route wins.
function compile(pattern) {
    const parts = normalize(pattern).split("/").filter(Boolean);
    const names = [];
    let score = 0;
    let source = "";

    for (const part of parts) {
        if (part === "*" || /^\*\w+$/.test(part) || /^:\w+\*$/.test(part)) {
            // "*", "*rest" or ":rest*": everything that is left
            const name = part === "*" ? "wild" : part.replace(/[*:]/g, "");
            names.push(name);
            source += "(?:/(.*))?";
            score += 1;
        } else if (part.startsWith(":")) {
            const optional = part.endsWith("?");
            names.push(part.slice(1).replace("?", ""));
            source += optional ? "(?:/([^/]+))?" : "/([^/]+)";
            score += optional ? 2 : 3;
        } else {
            source += "/" + part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            score += 4;
        }
    }

    const regex = new RegExp("^" + (source || "/") + "/?$", "i");
    return { pattern, regex, names, score: score * 100 + parts.length };
}

// Fill a pattern with params: ("/user/:id", { id: 7 }) -> "/user/7"
function fill(pattern, params = {}) {
    const path = pattern
        .split("/")
        .map((part) => {
            if (part === "*") {
                return params.wild ?? "";
            }
            const name = part.replace(/^[:*]|[?*]$/g, "");
            if (part.startsWith(":") || part.startsWith("*")) {
                const value = params[name];
                if (value === undefined || value === null || value === "") {
                    if (part.endsWith("?") || part.startsWith("*") || part.endsWith("*")) {
                        return "";
                    }
                    throw new Error(`router: missing param "${name}" for "${pattern}"`);
                }
                return part.endsWith("*") || part.startsWith("*")
                    ? String(value).split("/").map(encodeURIComponent).join("/")
                    : encodeURIComponent(value);
            }
            return part;
        })
        .filter((part, i) => i === 0 || part !== "")
        .join("/");
    return normalize(path);
}

// A route value can be:
//   a function  (ctx) => data          the data is merged into the state
//   a string    "/somewhere"           redirect (":params" are filled in)
//   an object   { name, data, redirect, beforeEnter }
function toRoute(pattern, value) {
    const route = typeof value === "object" && value !== null ? { ...value } : {};
    if (typeof value === "function") route.data = value;
    if (typeof value === "string") route.redirect = value;
    return { ...route, ...compile(pattern) };
}

/* ───────── the router ───────── */

// createRouter(store)                       only keeps state.route in sync
// createRouter(store, routes)               with a route table
// createRouter(store, routes, options)      options:
//    beforeEach(to, from)   return false to cancel, or a path to redirect
//    afterEach(to, from)    after the state was updated (e.g. scroll to top)
//    mode                   "hash" (default) or "history" (URLs without #;
//                           the server must answer every path with index.html)
//    base                   history mode: the folder the app lives in, e.g. "/app"
//
// Each navigation sets in the state:
//    route   "/user/7"           the path (decoded)
//    params  { id: "7" }         the :params of the matching route
//    query   { tab: "posts" }    the part after "?"
//    routeName                   the matching route's name (or its pattern)
//
// Returns a function that stops the router.
export function createRouter(store, routes = {}, options = {}) {
    const mode = options.mode === "history" ? "history" : "hash";
    const base = (options.base || "").replace(/\/$/, "");

    const table = Object.keys(routes)
        .filter((pattern) => pattern !== "*")
        .map((pattern) => toRoute(pattern, routes[pattern]))
        .sort((a, b) => b.score - a.score);   // stable: equal scores keep their order
    const fallback = "*" in routes ? toRoute("*", routes["*"]) : null;

    const byName = new Map();
    for (const route of table) {
        if (route.name) byName.set(route.name, route);
    }

    let current = null;   // the last place we arrived at
    let ticket = 0;       // which navigation is the latest (for async data)

    function match(raw) {
        for (const route of table) {
            const found = route.regex.exec(raw);
            if (found) {
                const params = {};
                route.names.forEach((name, i) => {
                    if (found[i + 1] !== undefined) params[name] = decode(found[i + 1]);
                });
                return { route, params };
            }
        }
        if (fallback) {
            return { route: fallback, params: { wild: decode(raw.slice(1)) } };
        }
        return { route: null, params: {} };
    }

    function urlFor(path) {
        return mode === "history" ? base + path : "#" + path;
    }

    function go(path, replace) {
        const url = urlFor(path);
        if (mode === "history") {
            history[replace ? "replaceState" : "pushState"](null, "", url);
            sync();
        } else if (replace) {
            location.replace(url);
        } else {
            location.hash = path;
        }
    }

    function sync(hops = 0) {
        const { raw, search } = readUrl(mode, base);
        const { route, params } = match(raw);
        const to = {
            path: decode(raw),
            params,
            query: parseQuery(search),
            name: route ? route.name || route.pattern : null,
            toString() { return this.path; },   // old routes received the path
        };

        // redirects (a loop of more than 10 is a mistake in the table)
        if (hops > 10) {
            throw new Error(`router: too many redirects at "${to.path}"`);
        }
        let target = route && route.redirect;
        if (typeof target === "function") target = target(to);
        if (typeof target === "string") {
            target = fill(target, params) + search;
            if (target !== raw + search) {
                replaceWith(target, hops);
                return;
            }
        }

        // guards: false cancels (the URL goes back), a string redirects
        for (const guard of [options.beforeEach, route && route.beforeEnter]) {
            if (!guard) continue;
            const answer = guard(to, current);
            if (answer === false) {
                if (current) replaceWith(current.url, hops, true);
                return;
            }
            if (typeof answer === "string" && normalize(answer) !== raw) {
                replaceWith(answer, hops);
                return;
            }
        }

        const from = current;
        current = { ...to, url: raw + search };
        const mine = ++ticket;

        const where = { route: to.path, params, query: to.query, routeName: to.name };
        const data = route && route.data ? route.data(to) : null;

        if (data && typeof data.then === "function") {
            // async data: show the new route now, merge the data when it
            // arrives, unless the user has already moved on
            store.setState(where);
            data.then((value) => {
                if (mine === ticket && value) store.setState(value);
            });
        } else {
            store.setState({ ...data, ...where });
        }

        if (options.afterEach) options.afterEach(to, from);
    }

    function replaceWith(path, hops, silent = false) {
        if (mode === "history") {
            history.replaceState(null, "", urlFor(path));
            if (!silent) sync(hops + 1);
        } else if (silent) {
            // put the old URL back without running the routes again
            ignoreNext = location.hash !== "#" + path;
            location.replace("#" + path);
        } else {
            redirectHops = hops + 1;
            location.replace("#" + path);
        }
    }

    let ignoreNext = false;
    let redirectHops = 0;
    function onHashChange() {
        if (ignoreNext) {
            ignoreNext = false;
            return;
        }
        const hops = redirectHops;
        redirectHops = 0;
        sync(hops);
    }

    // history mode: plain <a href="/about"> links are handled without a reload
    function onClick(event) {
        if (event.defaultPrevented || event.button !== 0
            || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
            return;
        }
        const link = event.target.closest && event.target.closest("a[href]");
        if (!link || link.target || link.hasAttribute("download") || link.getAttribute("rel") === "external") {
            return;
        }
        const url = new URL(link.href, location.href);
        if (url.origin !== location.origin || (base && !url.pathname.startsWith(base))) {
            return;
        }
        event.preventDefault();
        go(url.pathname.slice(base.length) + url.search, false);
    }

    // The browser tells us about URL changes (link clicks, back/forward,
    // the address bar). Internal use only: framework users never call
    // addEventListener themselves.
    if (mode === "history") {
        window.addEventListener("popstate", onHashChange);
        document.addEventListener("click", onClick);
    } else {
        window.addEventListener("hashchange", onHashChange);
    }

    const router = {
        go,
        href(target, params, query) {
            return urlFor(router.resolve(target, params, query));
        },
        resolve(target, params, query) {
            if (typeof target === "object" && target !== null) {
                ({ params, query } = target);
                target = target.name ?? target.path;
            }
            const named = byName.get(target);
            const path = named ? fill(named.pattern, params) : fill(target, params);
            return path + buildQuery(query);
        },
        stop() {
            window.removeEventListener("hashchange", onHashChange);
            window.removeEventListener("popstate", onHashChange);
            document.removeEventListener("click", onClick);
            if (active === router) active = null;
        },
        get current() {
            return current;
        },
    };
    active = router;

    sync();   // read the URL once at startup
    return router.stop;
}

/* ───────── helpers for the app ───────── */

// navigate("/user/7")                                  a path
// navigate("/search", { query: { q: "cats" } })        with a query
// navigate({ name: "user", params: { id: 7 } })        a named route
// navigate("/login", { replace: true })                no new history entry
export function navigate(target, { replace = false, params, query } = {}) {
    if (!active) {
        // no router yet: plain hash navigation
        location.hash = typeof target === "string" ? target : "/";
        return;
    }
    active.go(active.resolve(target, params, query), replace);
}

// href for links: h("a", { href: href("user", { id: 7 }) }, "Profile")
//   -> "#/user/7" (hash mode) or "/user/7" (history mode)
export function href(target, params, query) {
    if (!active) {
        return "#" + target;
    }
    return active.href(target, params, query);
}

// isActive("/users") is true on "/users" and "/users/7";
// isActive("/users", true) only on "/users" itself.
export function isActive(path, exact = false) {
    const now = active && active.current ? active.current.path : readUrl("hash", "").raw;
    path = normalize(path);
    return exact || path === "/"
        ? now === path
        : now === path || now.startsWith(path + "/");
}

export function back() {
    history.back();
}

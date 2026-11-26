// ─────────────────────────────────────────────────────────────
// router.js — routing: keeping the URL and the state in sync
//
//   URL   -> state : the part after "#" is copied into state.route
//   state -> URL   : navigate("/active") changes the URL
//
// Hash routing ("index.html#/active") never reloads the page, and the
// browser's back / forward buttons work for free.
// ─────────────────────────────────────────────────────────────

function currentPath() {
    let path = location.hash.slice(1);        // "#/active" -> "/active"
    try {
        path = decodeURIComponent(path);      // "#/caf%C3%A9" -> "/café"
    } catch {
        // a broken % sequence: keep the raw text
    }
    if (path === "") {
        return "/";
    }
    return path.startsWith("/") ? path : "/" + path;
}

// Returns a function that stops the router.
export function createRouter(store) {
    function sync() {
        const route = currentPath();
        if (store.getState().route !== route) {
            store.setState({ route });
        }
    }

    // The browser fires "hashchange" on link clicks, back/forward and when
    // the address bar changes. (Internal use only: framework users never
    // call addEventListener themselves.)
    window.addEventListener("hashchange", sync);
    sync();   // read the URL once at startup

    return () => window.removeEventListener("hashchange", sync);
}

export function navigate(path) {
    location.hash = path;
}

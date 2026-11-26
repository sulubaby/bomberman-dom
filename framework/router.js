function currentPath() {
    const path = location.hash.slice(1);
    if (path === "") {
        return "/";
    }
    return path.startsWith("/") ? path : "/" + path;
}

export function createRouter(store) {
    function sync() {
        store.setState({ route: currentPath() });
    }

    window.addEventListener("hashchange", sync);
    sync();
}

export function navigate(path) {
    location.hash = path;
}

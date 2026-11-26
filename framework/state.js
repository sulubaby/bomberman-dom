export function createStore(initialState) {
    let state = initialState;
    const listeners = [];

    function getState() {
        return state;
    }

    function setState(changes) {
        const next = typeof changes === "function" ? changes(state) : changes;
        state = { ...state, ...next };
        listeners.slice().forEach((fn) => fn(state));
    }

    function subscribe(fn) {
        listeners.push(fn);
        return () => {
            const i = listeners.indexOf(fn);
            if (i !== -1) {
                listeners.splice(i, 1);
            }
        };
    }

    return { getState, setState, subscribe };
}

// ─────────────────────────────────────────────────────────────
// state.js — state management
//
// A store is ONE object holding everything the app knows right now.
// Anyone who has the store can read it (getState), change it
// (setState) or ask to be told about changes (subscribe).
// ─────────────────────────────────────────────────────────────

export function createStore(initialState = {}) {
    let state = initialState;
    const listeners = [];

    function getState() {
        return state;
    }

    // setState({ filter: "done" })            -> merge these changes
    // setState((s) => ({ count: s.count + 1 })) -> compute them from the old state
    // Returning nothing or {} from the function means "no change": nobody is told.
    function setState(changes) {
        const next = typeof changes === "function" ? changes(state) : changes;
        if (next === null || next === undefined || Object.keys(next).length === 0) {
            return;
        }
        state = { ...state, ...next };
        // a copy, so a listener may unsubscribe while we loop
        for (const fn of listeners.slice()) {
            fn(state);
        }
    }

    // subscribe(fn): fn(state) is called after every change.
    // It returns a function that cancels the subscription.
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

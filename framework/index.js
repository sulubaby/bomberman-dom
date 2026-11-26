import { createElement, patchChildren, toChildren } from "./dom.js";

export { h, mount, createElement, patch } from "./dom.js";
export { createStore } from "./state.js";
export { createRouter, navigate } from "./router.js";
export { addHandler, removeHandler } from "./events.js";

export function createApp({ root, store, view, afterRender }) {
    let oldKids = null;

    function render() {
        const state = store.getState();
        const newKids = toChildren([view(state)]);

        if (oldKids === null) {
            root.textContent = "";
            for (const kid of newKids) {
                root.appendChild(createElement(kid));
            }
        } else {
            patchChildren(root, oldKids, newKids);
        }

        oldKids = newKids;

        if (afterRender) {
            afterRender(state);
        }
    }

    // batch several state changes into one redraw
    let booked = false;

    function scheduleRender() {
        if (booked) {
            return;
        }
        booked = true;
        queueMicrotask(() => {
            booked = false;
            render();
        });
    }

    store.subscribe(scheduleRender);
    render();
}

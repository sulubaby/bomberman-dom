// element -> { click: fn, ... }; one document listener per event type
const registry = new WeakMap();

const listening = {};

function dispatch(event) {
    let node = event.target;
    while (node) {
        const handlers = registry.get(node);
        if (handlers && handlers[event.type]) {
            handlers[event.type](event);
            if (event.cancelBubble) {
                return;
            }
        }
        node = node.parentNode;
    }
}

export function addHandler(el, type, fn) {
    const handlers = registry.get(el) || {};
    handlers[type] = fn;
    registry.set(el, handlers);

    if (!listening[type]) {
        // capture phase, so non-bubbling events (blur, focus) are caught too
        document.addEventListener(type, dispatch, true);
        listening[type] = true;
    }
}

export function removeHandler(el, type) {
    const handlers = registry.get(el);
    if (handlers) {
        delete handlers[type];
    }
}

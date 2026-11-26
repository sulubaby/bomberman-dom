// ─────────────────────────────────────────────────────────────
// events.js — our own event system (no addEventListener for users)
//
// Users write   onclick: someFunction   inside an element's attributes.
// We keep a "guest book" (registry) of which element wants which
// function, and ONE listener per event type on the document acts as a
// receptionist: it finds the element that was hit, walks up through its
// parents, and calls the functions it finds in the guest book.
//
// window is not inside the document, so window events (resize, hashchange,
// online...) get one listener on window itself instead.
// ─────────────────────────────────────────────────────────────

// element -> { click: fn, keydown: fn, ... }
// A WeakMap forgets an element automatically once it leaves the page.
const registry = new WeakMap();

// which event types already have a listener, e.g. { click: true }
const listening = {};
const listeningOnWindow = {};

function dispatch(event) {
    // Events that don't bubble (focus, blur, mouseenter, load...) belong to
    // their target only: a parent's onblur must not run when a child blurs.
    if (!event.bubbles) {
        const handlers = registry.get(event.target);
        if (handlers && handlers[event.type]) {
            handlers[event.type](event);
        }
        return;
    }

    let node = event.target;
    while (node) {
        const handlers = registry.get(node);
        if (handlers && handlers[event.type]) {
            handlers[event.type](event);
            // if a handler called event.stopPropagation(), stop walking up
            if (event.cancelBubble) {
                return;
            }
        }
        node = node.parentNode;
    }
}

function dispatchOnWindow(event) {
    // events aimed at window itself; the ones that only pass through
    // window on their way to an element are handled by dispatch()
    if (event.target !== window) {
        return;
    }
    const handlers = registry.get(window);
    if (handlers && handlers[event.type]) {
        handlers[event.type](event);
    }
}

export function addHandler(el, type, fn) {
    type = type.toLowerCase();
    const handlers = registry.get(el) || {};
    handlers[type] = fn;
    registry.set(el, handlers);

    if (el === window) {
        if (!listeningOnWindow[type]) {
            window.addEventListener(type, dispatchOnWindow);
            listeningOnWindow[type] = true;
        }
    } else if (!listening[type]) {
        // "true" = capture phase, so events that normally don't bubble
        // (focus, blur, scroll...) still reach us.
        document.addEventListener(type, dispatch, true);
        listening[type] = true;
    }
}

export function removeHandler(el, type) {
    const handlers = registry.get(el);
    if (handlers) {
        delete handlers[type.toLowerCase()];
    }
}

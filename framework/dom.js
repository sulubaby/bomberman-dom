import { addHandler, removeHandler } from "./events.js";

function isAttrs(value) {
    return value !== null
        && typeof value === "object"
        && !Array.isArray(value)
        && !("tag" in value);
}

export function toChildren(list) {
    return list
        .flat(Infinity)
        .filter((child) => child !== null && child !== undefined
                        && child !== false && child !== true)
        .map((child) => (typeof child === "object" ? child : String(child)));
}

export function h(tag, attrs, ...children) {
    if (!isAttrs(attrs)) {
        if (attrs !== null && attrs !== undefined) {
            children.unshift(attrs);
        }
        attrs = {};
    }
    return { tag, attrs, children: toChildren(children) };
}

const isEvent = (name, value) => name.startsWith("on") && typeof value === "function";

const eventType = (name) => name.slice(2).toLowerCase();

// set as live DOM properties too, not only as attributes
const PROPS = ["value", "checked"];

function setAttr(el, name, value) {
    if (name === "value") {
        const text = value === null || value === undefined ? "" : String(value);
        el.setAttribute("value", text);
        if (el.value !== text) {
            el.value = text;
        }
    } else if (name === "checked") {
        el.toggleAttribute("checked", Boolean(value));
        el.checked = Boolean(value);
    } else if (value === false || value === null || value === undefined) {
        el.removeAttribute(name);
    } else {
        el.setAttribute(name, value === true ? "" : value);
    }
}

function removeAttr(el, name) {
    if (name === "value") {
        el.removeAttribute("value");
        el.value = "";
    } else if (name === "checked") {
        el.removeAttribute("checked");
        el.checked = false;
    } else {
        el.removeAttribute(name);
    }
}

export function createElement(vnode) {
    if (typeof vnode === "string") {
        return document.createTextNode(vnode);
    }

    const el = document.createElement(vnode.tag);

    for (const name in vnode.attrs) {
        const value = vnode.attrs[name];
        if (isEvent(name, value)) {
            addHandler(el, eventType(name), value);
        } else if (!PROPS.includes(name)) {
            setAttr(el, name, value);
        }
    }

    for (const child of vnode.children) {
        el.appendChild(createElement(child));
    }

    // after the children, so e.g. a <select> already has its options
    for (const name of PROPS) {
        if (name in vnode.attrs) {
            setAttr(el, name, vnode.attrs[name]);
        }
    }

    return el;
}

export function mount(vnode, container) {
    container.appendChild(createElement(vnode));
}

function changed(a, b) {
    return typeof a !== typeof b
        || (typeof a === "string" && a !== b)
        || a.tag !== b.tag;
}

function updateAttrs(el, oldAttrs, newAttrs) {
    for (const name in newAttrs) {
        const value = newAttrs[name];

        if (isEvent(name, oldAttrs[name]) && !isEvent(name, value)) {
            removeHandler(el, eventType(name));
        }

        if (isEvent(name, value)) {
            addHandler(el, eventType(name), value);
        } else if (PROPS.includes(name)) {
            // always re-apply: the user may have changed it on screen
            setAttr(el, name, value);
        } else if (oldAttrs[name] !== value) {
            setAttr(el, name, value);
        }
    }

    for (const name in oldAttrs) {
        if (!(name in newAttrs)) {
            if (isEvent(name, oldAttrs[name])) {
                removeHandler(el, eventType(name));
            } else {
                removeAttr(el, name);
            }
        }
    }
}

export function patchChildren(el, oldKids, newKids) {
    for (let i = 0; i < newKids.length; i++) {
        patch(el, oldKids[i], newKids[i], i);
    }

    for (let i = oldKids.length - 1; i >= newKids.length; i--) {
        el.removeChild(el.childNodes[i]);
    }
}

export function patch(parent, oldNode, newNode, index = 0) {
    const el = parent.childNodes[index];

    if (oldNode === undefined) {
        parent.appendChild(createElement(newNode));
        return;
    }

    if (changed(oldNode, newNode)) {
        parent.replaceChild(createElement(newNode), el);
        return;
    }

    if (typeof newNode === "string") {
        return;
    }

    updateAttrs(el, oldNode.attrs, newNode.attrs);
    patchChildren(el, oldNode.children, newNode.children);
}

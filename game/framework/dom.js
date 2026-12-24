// ─────────────────────────────────────────────────────────────
// dom.js — abstracting the DOM (a small "virtual DOM")
//
//   1. h()            describe an element as a plain object
//   2. createElement  turn that description into a real element
//   3. patch          compare old and new descriptions and update the
//                     real page only where something changed
// ─────────────────────────────────────────────────────────────
import { addHandler, removeHandler } from "./events.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const XLINK_NS = "http://www.w3.org/1999/xlink";

/* ───────── 1. Describing elements ───────── */

// Is this value an attributes object (and not a child)?
function isAttrs(value) {
    return value !== null
        && typeof value === "object"
        && !Array.isArray(value)
        && !("tag" in value);
}

// Clean up a list of children:
//  - arrays are flattened      ( [a, b] inside the list  ->  a, b )
//  - null / undefined / false / true are dropped (conditional rendering)
//  - numbers become text
export function toChildren(list) {
    return list
        .flat(Infinity)
        .filter((child) => child !== null && child !== undefined
                        && child !== false && child !== true)
        .map((child) => (typeof child === "object" ? child : String(child)));
}

// h("div", { class: "box" }, "Hello")
//   -> { tag: "div", attrs: { class: "box" }, children: ["Hello"], key: undefined }
//
// h(Card, { title: "Hi" }, "body")   a function as the tag is a component:
//   it is called with its attributes (+ children) and returns a description.
//
// key: give the items of a list a stable key (h("li", { key: todo.id }, ...))
//   so the diff moves the real element together with its item, instead of
//   rewriting every element after an insertion or a removal.
export function h(tag, attrs, ...children) {
    if (!isAttrs(attrs)) {
        // the attrs argument was left out: h("p", "just text")
        if (attrs !== null && attrs !== undefined) {
            children.unshift(attrs);
        }
        attrs = {};
    }

    if (typeof tag === "function") {
        return tag({ ...attrs, children: toChildren(children) });
    }

    let key;
    if ("key" in attrs) {
        ({ key, ...attrs } = attrs);   // the key is for the diff, not for the page
    }
    return { tag, attrs, children: toChildren(children), key };
}

/* ───────── 2. Building real elements ───────── */

const isEvent = (name, value) => name.startsWith("on") && typeof value === "function";

// "onClick" and "onclick" both mean the "click" event
const eventType = (name) => name.slice(2).toLowerCase();

// "value", "checked" and "selected" are special: what the user sees lives in
// a live DOM *property*, not in the HTML attribute, so we set the property too.
const PROPS = ["value", "checked", "selected"];

// names people often write the JavaScript way
const ALIASES = { className: "class", htmlFor: "for" };

// style can be a string ("color: red") or an object ({ color: "red", "--c": "#fff" })
const isStyleObject = (value) => value !== null && typeof value === "object";
const cssName = (name) => (name.startsWith("--") ? name : name.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()));

function setStyle(el, oldStyle, newStyle) {
    if (!isStyleObject(newStyle)) {
        if (newStyle === false || newStyle === null || newStyle === undefined) {
            el.removeAttribute("style");
        } else {
            el.setAttribute("style", newStyle);
        }
        return;
    }
    if (!isStyleObject(oldStyle)) {
        el.removeAttribute("style");
        oldStyle = {};
    }
    // only touch the properties that changed
    for (const name in oldStyle) {
        if (!(name in newStyle)) {
            el.style.removeProperty(cssName(name));
        }
    }
    for (const name in newStyle) {
        const value = newStyle[name];
        if (value === null || value === undefined || value === false) {
            el.style.removeProperty(cssName(name));
        } else if (oldStyle[name] !== value) {
            el.style.setProperty(cssName(name), String(value));
        }
    }
}

function setAttr(el, name, value, oldValue) {
    name = ALIASES[name] || name;
    if (name === "style") {
        setStyle(el, oldValue, value);
    } else if (name === "value") {
        const text = value === null || value === undefined ? "" : String(value);
        el.setAttribute("value", text);
        if (el.value !== text) {
            el.value = text;
        }
    } else if (name === "checked" || name === "selected") {
        el.toggleAttribute(name, Boolean(value));
        el[name] = Boolean(value);
    } else if (value === false || value === null || value === undefined) {
        removeAttr(el, name);
    } else if (name.startsWith("xlink:")) {
        el.setAttributeNS(XLINK_NS, name, value === true ? "" : value);
    } else {
        el.setAttribute(name, value === true ? "" : value);
    }
}

function removeAttr(el, name) {
    name = ALIASES[name] || name;
    if (name === "value") {
        el.removeAttribute("value");
        el.value = "";
    } else if (name === "checked" || name === "selected") {
        el.removeAttribute(name);
        el[name] = false;
    } else if (name.startsWith("xlink:")) {
        el.removeAttributeNS(XLINK_NS, name.slice(6));
    } else {
        el.removeAttribute(name);
    }
}

// Should new children of this real element be SVG elements?
// (everything inside <svg> is, except what sits in a <foreignObject>)
function insideSvg(parent) {
    return parent.namespaceURI === SVG_NS && parent.localName !== "foreignObject";
}

// svg = true when the element sits inside an <svg>
export function createElement(vnode, svg = false) {
    // text
    if (typeof vnode === "string") {
        return document.createTextNode(vnode);
    }

    svg = svg || vnode.tag === "svg";
    const el = svg
        ? document.createElementNS(SVG_NS, vnode.tag)
        : document.createElement(vnode.tag);

    // attributes and events (value/checked/selected wait until the children exist)
    for (const name in vnode.attrs) {
        const value = vnode.attrs[name];
        if (isEvent(name, value)) {
            addHandler(el, eventType(name), value);
        } else if (!PROPS.includes(name)) {
            setAttr(el, name, value);
        }
    }

    // children, built the same way (recursion)
    const childSvg = svg && vnode.tag !== "foreignObject";
    for (const child of vnode.children) {
        el.appendChild(createElement(child, childSvg));
    }

    // after the children, so e.g. a <select> already has its options
    for (const name of PROPS) {
        if (name in vnode.attrs) {
            setAttr(el, name, vnode.attrs[name]);
        }
    }

    return el;
}

// Draw a description inside a container, once. Returns the real element.
export function mount(vnode, container) {
    const el = createElement(vnode, insideSvg(container));
    container.appendChild(el);
    return el;
}

/* ───────── 3. Diffing: update only what changed ───────── */

// Is the new node so different that the old real node can't be reused?
function changed(a, b) {
    return typeof a !== typeof b
        || (typeof a !== "string" && (a.tag !== b.tag || a.key !== b.key));
}

function updateAttrs(el, oldAttrs, newAttrs) {
    // removals first, so "onClick" -> "onclick" (same event) ends up attached
    for (const name in oldAttrs) {
        if (!(name in newAttrs)) {
            if (isEvent(name, oldAttrs[name])) {
                removeHandler(el, eventType(name));
            } else {
                removeAttr(el, name);
            }
        }
    }

    for (const name in newAttrs) {
        const value = newAttrs[name];
        const old = oldAttrs[name];

        if (isEvent(name, old) && !isEvent(name, value)) {
            removeHandler(el, eventType(name));
        }

        if (isEvent(name, value)) {
            // always refresh: the function is a new copy on every render
            addHandler(el, eventType(name), value);
        } else if (PROPS.includes(name)) {
            // compare with what is really on screen, not with the old
            // description (the user may have typed or clicked in between)
            setAttr(el, name, value);
        } else if (old !== value) {
            setAttr(el, name, value, old);
        }
    }
}

// Make the real node `el` look like newNode. Returns the node that is on the
// page afterwards (a new one when the old one had to be replaced).
function patchNode(parent, el, oldNode, newNode) {
    // the very same description object: nothing can have changed
    if (oldNode === newNode) {
        return el;
    }

    // a different kind of node: swap it
    if (changed(oldNode, newNode)) {
        const fresh = createElement(newNode, insideSvg(parent));
        parent.replaceChild(fresh, el);
        return fresh;
    }

    // text: change the words in place
    if (typeof newNode === "string") {
        el.nodeValue = newNode;
        return el;
    }

    // same element: update its attributes, then compare its children
    updateAttrs(el, oldNode.attrs, newNode.attrs);
    patchChildren(el, oldNode.children, newNode.children);
    return el;
}

const keyOf = (node) => (typeof node === "object" ? node.key : undefined);
const hasKeys = (kids) => kids.some((kid) => keyOf(kid) !== undefined);

// Compare two lists of children and patch the real children of `el`.
export function patchChildren(el, oldKids, newKids) {
    if (hasKeys(oldKids) || hasKeys(newKids)) {
        patchKeyed(el, oldKids, newKids);
        return;
    }

    // no keys: compare position by position
    for (let i = 0; i < newKids.length; i++) {
        patch(el, oldKids[i], newKids[i], i);
    }

    // children that no longer exist are removed from the end,
    // counting backwards so positions don't shift under us
    for (let i = Math.min(oldKids.length, el.childNodes.length) - 1; i >= newKids.length; i--) {
        el.removeChild(el.childNodes[i]);
    }
}

// Keyed lists: a child with a key reuses the old child that had the same key,
// wherever it was; children without a key are matched in order.
function patchKeyed(el, oldKids, newKids) {
    const oldEls = Array.from(el.childNodes).slice(0, oldKids.length);
    const used = new Array(oldKids.length).fill(false);

    const byKey = new Map();
    const unkeyed = [];
    oldKids.forEach((kid, i) => {
        const key = keyOf(kid);
        if (key === undefined) {
            unkeyed.push(i);
        } else if (!byKey.has(key)) {
            byKey.set(key, i);
        }
    });
    let nextUnkeyed = 0;

    for (let j = 0; j < newKids.length; j++) {
        const kid = newKids[j];
        const key = keyOf(kid);
        let i;
        if (key === undefined) {
            i = unkeyed[nextUnkeyed++];
        } else {
            i = byKey.get(key);
            byKey.delete(key);   // a repeated key gets a fresh element
        }

        let node;
        if (i === undefined || !oldEls[i]) {
            node = createElement(kid, insideSvg(el));
        } else {
            used[i] = true;
            node = patchNode(el, oldEls[i], oldKids[i], kid);
        }

        // put it at position j (nothing moves when it is already there)
        const here = el.childNodes[j] || null;
        if (here !== node) {
            el.insertBefore(node, here);
        }
    }

    // old children that nobody claimed
    oldEls.forEach((node, i) => {
        if (!used[i] && node.parentNode === el) {
            el.removeChild(node);
        }
    });
}

// Make the real child number `index` of `parent` look like `newNode`.
export function patch(parent, oldNode, newNode, index = 0) {
    const el = parent.childNodes[index];

    // nothing was here before (or the real node went missing): build it
    if (oldNode === undefined || !el) {
        parent.appendChild(createElement(newNode, insideSvg(parent)));
        return;
    }

    patchNode(parent, el, oldNode, newNode);
}

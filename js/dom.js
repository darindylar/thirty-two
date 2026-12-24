// Small helpers for building the page. Text always goes in as text, never as HTML.
const SVG_NS = 'http://www.w3.org/2000/svg';

function fill(el, props, children) {
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'value') el.value = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat(3)) {
    if (child === undefined || child === null || child === false) continue;
    el.append(child.nodeType ? child : String(child));
  }
  return el;
}

export const h = (tag, props, ...children) => fill(document.createElement(tag), props, children);
export const s = (tag, props, ...children) => fill(document.createElementNS(SVG_NS, tag), props, children);

// Replaces what's inside an element, skipping anything empty.
export const put = (el, ...children) => el.replaceChildren(...children.flat(3).filter((c) => c !== false && c !== null && c !== undefined));

export const tally = (n) => n.toLocaleString('en-GB'); // 4,367
export const plural = (n, one, many = `${one}s`) => `${tally(n)} ${n === 1 ? one : many}`;

export function clock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = String(total % 60).padStart(2, '0');
  return hours ? `${hours}:${String(mins).padStart(2, '0')}:${secs}` : `${mins}:${secs}`;
}

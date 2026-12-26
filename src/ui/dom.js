// Tiny element helpers. Text is always set with textContent.
const SVG_NS = 'http://www.w3.org/2000/svg';

export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of [].concat(children)) {
    if (c == null || c === false) continue;
    node.append(c);
  }
  return node;
}

// Icon from a static path string (trusted constants only, never user data).
export function icon(d, size = 22, strokeWidth = 2) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  const attrs = {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': strokeWidth, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true'
  };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

// Appends children, skipping null/false so optional pieces never show as text.
export function append(parent, ...kids) {
  for (const k of kids.flat()) if (k != null && k !== false) parent.append(k);
  return parent;
}

export function clear(node) {
  node.replaceChildren();
}

// Keeps the app above the on-screen keyboard (iOS): sizes it to the visual viewport, but only
// while the keyboard is open. Otherwise the CSS height applies (in the installed app the visual
// viewport can be shorter than the screen by the status bar).
// Android shrinks the page itself (interactive-widget=resizes-content), so there the keyboard shows
// only as a height well below the tallest one seen while a field has the focus.
const tallest = new Map(); // viewport width -> tallest height seen

// Calls onChange(open) now and on every viewport change. Returns a stop function.
export function watchKeyboard(onChange) {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  const style = document.documentElement.style;
  const fit = () => {
    const overlaid = document.documentElement.clientHeight - vv.height > 100;
    if (overlaid) style.setProperty('--vvh', vv.height + 'px');
    else style.removeProperty('--vvh');
    const width = window.innerWidth;
    const max = Math.max(tallest.get(width) || 0, vv.height);
    tallest.set(width, max);
    const shrunk = document.activeElement?.tagName === 'INPUT' && max - vv.height > 100;
    onChange(overlaid || shrunk);
    window.scrollTo(0, 0);
  };
  vv.addEventListener('resize', fit);
  fit();
  return () => { vv.removeEventListener('resize', fit); style.removeProperty('--vvh'); };
}

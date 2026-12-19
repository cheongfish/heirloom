// DOM helpers: building elements, and keeping SEED scroll-fog in step with scrolling.



// ------------------------------------------------------------------ DOM helpers

/**
 * SEED scroll-fog fades an edge of a scroller while content is hidden past it; it reads
 * --scrollable-<side> (0 or 1), which this keeps in step with the scroll position.
 * @param {HTMLElement} el
 */
function updateFog(el) {
  const x = el.scrollLeft;
  const y = el.scrollTop;
  el.style.setProperty('--scrollable-left', x > 1 ? '1' : '0');
  el.style.setProperty('--scrollable-right', x + el.clientWidth < el.scrollWidth - 1 ? '1' : '0');
  el.style.setProperty('--scrollable-top', y > 1 ? '1' : '0');
  el.style.setProperty('--scrollable-bottom', y + el.clientHeight < el.scrollHeight - 1 ? '1' : '0');
}
let fogQueued = false;
/** Recheck every scroller once per frame after the page changed. */
function updateFogs() {
  if (fogQueued) return;
  fogQueued = true;
  window.requestAnimationFrame(() => {
    fogQueued = false;
    for (const el of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.seed-scroll-fog'))) updateFog(el);
  });
}
document.addEventListener('scroll', (ev) => void (ev.target instanceof HTMLElement && ev.target.classList.contains('seed-scroll-fog') && updateFog(ev.target)), true);
document.addEventListener('toggle', updateFogs, true);
window.addEventListener('resize', updateFogs);
void document.fonts.ready.then(updateFogs);
new MutationObserver(updateFogs).observe(document.body, { childList: true, subtree: true });

/** @typedef {Node | string | number | null | undefined | false | Child[]} Child */

/**
 * @param {Element} el
 * @param {Child[]} children
 */
function append(el, children) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(typeof c === 'number' ? String(c) : c);
  }
}

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {Record<string, unknown>} [props]
 * @param {...Child} children
 * @returns {HTMLElementTagNameMap[K]}
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = String(value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), /** @type {EventListener} */ (value));
    else if (key === 'value') /** @type {HTMLInputElement} */ (el).value = String(value);
    // The page's CSP refuses style attributes; properties set through the CSSOM are allowed.
    else if (key === 'style') {
      for (const decl of String(value).split(';')) {
        const at = decl.indexOf(':');
        if (at > 0) el.style.setProperty(decl.slice(0, at).trim(), decl.slice(at + 1).trim());
      }
    }
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  append(el, children);
  return el;
}

export const SVG_NS = 'http://www.w3.org/2000/svg';
/**
 * @param {string} tag
 * @param {Record<string, string | number>} attrs
 * @param {...(Node | string)} children
 */
export function svgEl(tag, attrs, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  el.append(...children);
  return el;
}

/** @param {Element} el @param {...Child} children */
export function replace(el, ...children) {
  el.replaceChildren();
  append(el, children);
}

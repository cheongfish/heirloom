/**
 * The address as a link target when it is http(s), else null.
 * @param {unknown} value
 * @returns {string | null}
 */
export function webHref(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

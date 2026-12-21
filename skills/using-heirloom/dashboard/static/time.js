// How long ago a timestamp was, in Korean ("방금", "3시간 전", "6일 전"). Pure, so the unit
// tests import it directly; page.js shows the exact time beside it as a tooltip.

const FORMAT = new Intl.RelativeTimeFormat('ko', { numeric: 'always' });

/** Units from the largest down, with their length in milliseconds. @type {[Intl.RelativeTimeFormatUnit, number][]} */
const UNITS = [
  ['year', 365 * 24 * 3600_000],
  ['month', 30 * 24 * 3600_000],
  ['day', 24 * 3600_000],
  ['hour', 3600_000],
  ['minute', 60_000],
];

/**
 * @param {string | null | undefined} iso
 * @param {number} [now] milliseconds since the epoch
 */
export function relativeTime(iso, now = Date.now()) {
  const at = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(at)) return '알 수 없음';
  const diff = at - now;
  for (const [unit, ms] of UNITS) {
    const n = Math.trunc(diff / ms);
    if (n !== 0) return FORMAT.format(n, unit);
  }
  return '방금';
}

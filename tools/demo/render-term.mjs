// Render tmux `capture-pane -e` snapshots (.ans) to 1280x800 PNGs of a terminal window.
// usage: node render-term.mjs <list file: one "<in.ans> <out.png>" per line> [title]
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [, , listFile, title = 'shop — claude'] = process.argv;
const jobs = (await readFile(listFile, 'utf8')).trim().split('\n').map((l) => l.split(' '));

const BASE = ['#1e1e1e', '#e06c75', '#98c379', '#e5c07b', '#61afef', '#c678dd', '#56b6c2', '#d0d0d0'];
const BRIGHT = ['#7f848e', '#ff7b86', '#b5e890', '#ffd68a', '#7cc4ff', '#de8cf0', '#7fd8e3', '#ffffff'];
const FG = '#d4d4d4';
const BG = '#1b1d23';

/** xterm 256-colour palette entry. @param {number} n */
function x256(n) {
  if (n === 22) return '#1d3b26';
  if (n === 52) return '#4b2126';
  if (n < 8) return BASE[n];
  if (n < 16) return BRIGHT[n - 8];
  if (n < 232) {
    const i = n - 16;
    const v = (/** @type {number} */ c) => (c === 0 ? 0 : 55 + c * 40);
    return `rgb(${v(Math.floor(i / 36))},${v(Math.floor(i / 6) % 6)},${v(i % 6)})`;
  }
  const g = 8 + (n - 232) * 10;
  return `rgb(${g},${g},${g})`;
}

/** @param {number} cp */
const wide = (cp) =>
  (cp >= 0x1100 && cp <= 0x115f) || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe4f) || (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0xffe0 && cp <= 0xffe6) || (cp >= 0x1f300 && cp <= 0x1faff);

const esc = (/** @type {string} */ s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** @param {string} text */
function toHtml(text) {
  const rows = [];
  for (const raw of text.split('\n')) {
    // A hint tmux alone shows; a normal terminal never prints it.
    // The home directory holds the user name, and the GIF is public.
    const line = raw.includes('tmux focus-events off') ? '' : raw.replaceAll(homedir(), '~');
    /** @type {{ fg: string | null, bg: string | null, bold: boolean, dim: boolean, italic: boolean, under: boolean, inv: boolean }} */
    let st = { fg: null, bg: null, bold: false, dim: false, italic: false, under: false, inv: false };
    let out = '';
    const re = /\x1b\[([0-9;]*)m|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-9;?]*[A-Za-z]|([^\x1b])/gsu;
    let m;
    while ((m = re.exec(line))) {
      if (m[1] !== undefined) {
        const p = m[1] === '' ? [0] : m[1].split(';').map(Number);
        for (let i = 0; i < p.length; i++) {
          const c = p[i];
          if (c === 0) st = { fg: null, bg: null, bold: false, dim: false, italic: false, under: false, inv: false };
          else if (c === 1) st.bold = true;
          else if (c === 2) st.dim = true;
          else if (c === 3) st.italic = true;
          else if (c === 4) st.under = true;
          else if (c === 7) st.inv = true;
          else if (c === 22) st.bold = st.dim = false;
          else if (c === 23) st.italic = false;
          else if (c === 24) st.under = false;
          else if (c === 27) st.inv = false;
          else if (c >= 30 && c <= 37) st.fg = BASE[c - 30];
          else if (c === 39) st.fg = null;
          else if (c >= 40 && c <= 47) st.bg = BASE[c - 40];
          else if (c === 49) st.bg = null;
          else if (c >= 90 && c <= 97) st.fg = BRIGHT[c - 90];
          else if (c >= 100 && c <= 107) st.bg = BRIGHT[c - 100];
          else if (c === 38 || c === 48) {
            const col = p[i + 1] === 5 ? x256(p[i + 2]) : `rgb(${p[i + 2]},${p[i + 3]},${p[i + 4]})`;
            i += p[i + 1] === 5 ? 2 : 4;
            if (c === 38) st.fg = col;
            else st.bg = col;
          }
        }
      } else if (m[2] !== undefined) {
        const ch = m[2] === '⏵' ? '▸' : m[2];
        const w = wide(ch.codePointAt(0) ?? 0) ? 2 : 1;
        let fg = st.fg ?? FG;
        let bg = st.bg;
        if (st.inv) [fg, bg] = [bg ?? BG, fg];
        const css = [`color:${fg}`, bg ? `background:${bg}` : '', st.bold ? 'font-weight:700' : '', st.dim ? 'opacity:.6' : '', st.italic ? 'font-style:italic' : '', st.under ? 'text-decoration:underline' : '', w === 2 ? 'width:2ch;font-size:1.2em;line-height:1;text-align:center' : ''].filter(Boolean).join(';');
        out += `<i style="${css}">${ch === ' ' ? '&nbsp;' : esc(ch)}</i>`;
      }
    }
    rows.push(`<div class="r">${out || '&nbsp;'}</div>`);
  }
  return rows.join('');
}

const page = (/** @type {string} */ body) => `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;width:1280px;height:800px;background:#c9ced6;font-family:"DejaVu Sans Mono","UnDotum",monospace}
.win{position:absolute;inset:14px 16px;border-radius:10px;overflow:hidden;background:${BG};box-shadow:0 8px 30px rgba(0,0,0,.35)}
.bar{height:30px;background:#2b2e36;display:flex;align-items:center;gap:8px;padding:0 12px;color:#9aa0aa;font:13px "DejaVu Sans","UnDotum",sans-serif}
.dot{width:12px;height:12px;border-radius:50%}
.t{flex:1;text-align:center;margin-right:60px}
.term{padding:10px 14px;font-size:17.4px;line-height:22.6px;white-space:pre}
.r{height:22.6px;display:flex}
.r i{font-style:normal;display:inline-block;width:1ch;text-align:left;overflow:visible}
</style><div class="win"><div class="bar"><span class="dot" style="background:#ff5f57"></span><span class="dot" style="background:#febc2e"></span><span class="dot" style="background:#28c840"></span><span class="t">${esc(title)}</span></div><div class="term">${body}</div></div>`;

const pw = await import(pathToFileURL(path.join(/** @type {string} */ (process.env.PLAYWRIGHT_CORE), 'index.mjs')).href);
const { chromium } = pw.default ?? pw;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, headless: true });
const p = await browser.newPage({ viewport: { width: 1280, height: 800 } });
for (const [input, output] of jobs) {
  await p.setContent(page(toHtml(await readFile(input, 'utf8'))));
  await p.screenshot({ path: output });
}
await browser.close();

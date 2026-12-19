// Layout checks for the plugin tree. Each check takes the plugin root and
// returns a list of human-readable violations (empty when the layout is valid).
// See AGENTS.md sections 2, 3 and 5.

import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

/**
 * Recursively list files and directories under `dir`.
 * @param {string} dir
 * @returns {Promise<{ files: string[], dirs: string[] }>} absolute paths
 */
async function walk(dir) {
  /** @type {string[]} */
  const files = [];
  /** @type {string[]} */
  const dirs = [];
  /** @param {string} current */
  async function visit(current) {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const abs = path.join(current, entry.name);
      if (entry.isDirectory()) {
        dirs.push(abs);
        await visit(abs);
      } else {
        files.push(abs);
      }
    }
  }
  await visit(dir);
  return { files, dirs };
}

/** @param {string} p */
async function exists(p) {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {string} root
 * @param {string} abs
 */
function rel(root, abs) {
  return path.relative(root, abs).split(path.sep).join('/');
}

/**
 * List skill directories (direct children of skills/).
 * @param {string} root
 * @returns {Promise<string[]>} directory names
 */
async function skillDirs(root) {
  try {
    const entries = await readdir(path.join(root, 'skills'), { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => e.name).sort();
  } catch {
    return [];
  }
}

/**
 * Parse the simple `key: value` frontmatter used by SKILL.md files.
 * Returns null when the file does not start with a frontmatter block.
 * @param {string} text
 * @returns {Record<string, string> | null}
 */
export function parseFrontmatter(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0] !== '---') return null;
  const end = lines.indexOf('---', 1);
  if (end === -1) return null;
  /** @type {Record<string, string>} */
  const fields = {};
  for (const line of lines.slice(1, end)) {
    const match = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!match) continue;
    let value = match[2].trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    fields[match[1]] = value;
  }
  return fields;
}

/**
 * Every skill directory has a SKILL.md whose frontmatter name matches the
 * directory, has a non-empty description, and follows the naming rule.
 * @param {string} root
 * @returns {Promise<string[]>}
 */
export async function checkSkillFrontmatter(root) {
  /** @type {string[]} */
  const errors = [];
  for (const dir of await skillDirs(root)) {
    const file = path.join(root, 'skills', dir, 'SKILL.md');
    if (!(await exists(file))) {
      errors.push(`${dir}: SKILL.md is missing`);
      continue;
    }
    const fields = parseFrontmatter(await readFile(file, 'utf8'));
    if (!fields) {
      errors.push(`${dir}: frontmatter is missing`);
      continue;
    }
    const name = fields.name ?? '';
    if (name !== dir) errors.push(`${dir}: name "${name}" does not match directory`);
    if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)+$/.test(name)) {
      errors.push(`${dir}: name "${name}" must be lowercase verb-noun kebab-case`);
    }
    if (name.startsWith('heirloom')) errors.push(`${dir}: name must not start with "heirloom"`);
    if (!(fields.description ?? '').trim()) errors.push(`${dir}: description is empty`);
  }
  return errors;
}

/** A SKILL.md is read whole each time its skill runs; detail read only now and then goes to references/. */
export const SKILL_MD_MAX_BYTES = 16 * 1024;

/**
 * Every SKILL.md stays within SKILL_MD_MAX_BYTES, and every `references/<file>` a skill's
 * Markdown names exists in that skill.
 * @param {string} root
 * @returns {Promise<string[]>}
 */
export async function checkSkillDocs(root) {
  /** @type {string[]} */
  const errors = [];
  for (const dir of await skillDirs(root)) {
    const skillRoot = path.join(root, 'skills', dir);
    const skill = path.join(skillRoot, 'SKILL.md');
    if (await exists(skill)) {
      const size = (await stat(skill)).size;
      if (size > SKILL_MD_MAX_BYTES) errors.push(`${dir}: SKILL.md is ${size} bytes, over ${SKILL_MD_MAX_BYTES}; move rarely needed detail to references/`);
    }
    const docs = (await walk(skillRoot)).files.filter((f) => f.endsWith('.md')).sort();
    for (const doc of docs) {
      for (const [ref] of (await readFile(doc, 'utf8')).matchAll(/\breferences\/[\w.-]+\.md\b/g)) {
        if (!(await exists(path.join(skillRoot, ref)))) errors.push(`${rel(root, doc)}: names ${ref}, which is not in skills/${dir}`);
      }
    }
  }
  return errors;
}

const IMPORT_PATTERNS = [
  // static import / export ... from '...'
  /\b(?:import|export)\s+(?:[^'"`;]*?\s+from\s+)?['"]([^'"]+)['"]/g,
  // dynamic import('...')
  /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
];

/**
 * Extract module specifiers from JavaScript source.
 * @param {string} source
 * @returns {string[]}
 */
export function importSpecifiers(source) {
  /** @type {string[]} */
  const specs = [];
  for (const pattern of IMPORT_PATTERNS) {
    for (const match of source.matchAll(pattern)) specs.push(match[1]);
  }
  return specs;
}

/** @param {string} file */
function isScript(file) {
  return /\.(mjs|cjs|js)$/.test(file);
}

/**
 * Runtime code under skills/ may import only relative files that exist and stay
 * inside skills/, or node: builtins. No packages (no runtime dependencies).
 * @param {string} root
 * @returns {Promise<string[]>}
 */
export async function checkImports(root) {
  /** @type {string[]} */
  const errors = [];
  const skillsRoot = path.join(root, 'skills');
  const { files } = await walk(skillsRoot);
  for (const file of files.filter(isScript).sort()) {
    const source = await readFile(file, 'utf8');
    for (const spec of importSpecifiers(source)) {
      const where = rel(root, file);
      if (spec.startsWith('./') || spec.startsWith('../')) {
        const target = path.resolve(path.dirname(file), spec);
        if (!target.startsWith(skillsRoot + path.sep)) {
          errors.push(`${where}: "${spec}" resolves outside skills/`);
        } else if (!(await exists(target))) {
          errors.push(`${where}: "${spec}" does not exist`);
        }
      } else if (!spec.startsWith('node:')) {
        errors.push(`${where}: "${spec}" is not a node: builtin (runtime dependencies are not allowed)`);
      }
    }
  }
  return errors;
}

// Statements at the start of a line only, so JSDoc `import('./x.js')` types do not count.
const STATIC_IMPORT = /^\s*(?:import|export)\s+(?:[^'"`;]*?\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/gm;

/**
 * The dashboard's static modules load in the browser as ES modules. A static import cycle
 * between them makes one module run before the bindings it imports are initialized.
 * @param {string} root
 * @returns {Promise<string[]>} one entry per cycle, as the chain of files
 */
export async function checkDashboardImportCycles(root) {
  const staticDir = path.join(root, 'skills', 'using-heirloom', 'dashboard', 'static');
  const files = (await walk(staticDir)).files.filter(isScript).sort();
  /** @type {Map<string, string[]>} */
  const graph = new Map();
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    graph.set(file, [...source.matchAll(STATIC_IMPORT)].map((m) => path.resolve(path.dirname(file), m[1])));
  }
  /** @type {string[]} */
  const errors = [];
  /** @type {Set<string>} */
  const done = new Set();
  /** @type {string[]} */
  const stack = [];
  /** @param {string} file */
  const visit = (file) => {
    const at = stack.indexOf(file);
    if (at !== -1) {
      errors.push([...stack.slice(at), file].map((f) => rel(root, f)).join(' -> '));
      return;
    }
    if (done.has(file) || !graph.has(file)) return;
    stack.push(file);
    for (const next of graph.get(file) ?? []) visit(next);
    stack.pop();
    done.add(file);
  };
  for (const file of files) visit(file);
  return errors;
}

const DEV_DIR_NAMES = new Set(['fixtures', '__fixtures__', 'tests', '__tests__', 'test', 'evals', 'scenarios', 'node_modules']);
const DEV_FILE_PATTERNS = [
  /\.(test|spec)\.[cm]?[jt]s$/,
  /(?<!\.d)\.[cm]?ts$/,
  /^package(-lock)?\.json$/,
  /^[jt]sconfig\.json$/,
  /^\.gitkeep$/,
];

/**
 * Skill directories ship as-is, so they must not contain tests, fixtures,
 * eval scenarios, package manifests or TypeScript sources.
 * @param {string} root
 * @returns {Promise<string[]>}
 */
export async function checkNoDevFiles(root) {
  /** @type {string[]} */
  const errors = [];
  const { files, dirs } = await walk(path.join(root, 'skills'));
  for (const dir of dirs.sort()) {
    if (DEV_DIR_NAMES.has(path.basename(dir))) {
      errors.push(`${rel(root, dir)}: development directory inside skills/`);
    }
  }
  for (const file of files.sort()) {
    const base = path.basename(file);
    if (DEV_FILE_PATTERNS.some((p) => p.test(base))) {
      errors.push(`${rel(root, file)}: development file inside skills/`);
    }
  }
  return errors;
}

const SIGN_ALLOWED = ['skills/using-heirloom/lib/', 'skills/using-heirloom/dashboard/'];
const SIGN_MODULE = 'skills/using-heirloom/lib/sign.mjs';

/**
 * Only lib/ and dashboard/ may obtain signing functions. Elsewhere, sign.mjs may be
 * imported only as `import { verify } from '.../sign.mjs'`.
 * @param {string} root
 * @returns {Promise<string[]>}
 */
export async function checkSignUsage(root) {
  /** @type {string[]} */
  const errors = [];
  const signModule = path.join(root, SIGN_MODULE);
  const { files } = await walk(path.join(root, 'skills'));
  for (const file of files.filter(isScript).sort()) {
    const where = rel(root, file);
    if (SIGN_ALLOWED.some((prefix) => where.startsWith(prefix))) continue;
    const source = await readFile(file, 'utf8');

    /** @param {string} spec */
    const targetsSign = (spec) =>
      (spec.startsWith('./') || spec.startsWith('../')) && path.resolve(path.dirname(file), spec) === signModule;

    for (const match of source.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) {
      if (targetsSign(match[1])) errors.push(`${where}: dynamic import of sign.mjs is only allowed in lib/ and dashboard/`);
    }
    for (const match of source.matchAll(/\b(?:import|export)\s+([^'"`;]*?)\s+from\s+['"]([^'"]+)['"]/g)) {
      if (!targetsSign(match[2])) continue;
      // Outside lib/ and dashboard/ only `import { verify } from '.../sign.mjs'` is allowed.
      const named = /^\{([^}]*)\}$/.exec(match[1].trim());
      const names = named ? named[1].split(',').map((part) => part.trim().split(/\s+as\s+/)[0].trim()).filter(Boolean) : [];
      if (!named || names.some((n) => n !== 'verify')) {
        errors.push(`${where}: sign.mjs may only be imported as { verify } outside lib/ and dashboard/`);
      }
    }
  }
  return errors;
}

export const SEED_PACKAGE = '@seed-design/css';
export const SEED_VERSION = '3.2.1';
const DASHBOARD = 'skills/using-heirloom/dashboard';
const SEED_DIR = `${DASHBOARD}/vendor/seed-design`;
const STATIC_DIR = `${DASHBOARD}/static`;
const SEED_CLASS = /(?<![\w-])seed-[A-Za-z0-9_-]+/g;
const BRAND = /당근|daangn|karrot/i;

/**
 * The vendored SEED Design CSS (MVP-PLAN 6.7): pinned version, LICENSE and NOTICE,
 * files unchanged since vendoring, every SEED class the dashboard uses defined in the
 * copied CSS, and no Karrot brand resources in the dashboard's own files.
 * @param {string} root
 * @returns {Promise<string[]>}
 */
export async function checkVendoredSeed(root) {
  /** @type {string[]} */
  const errors = [];
  const seedDir = path.join(root, SEED_DIR);
  let manifest;
  try {
    manifest = JSON.parse(await readFile(path.join(seedDir, 'VENDOR.json'), 'utf8'));
  } catch {
    return [`${SEED_DIR}/VENDOR.json: missing or not JSON (run tools/vendor-seed-design.mjs)`];
  }
  if (manifest.package !== SEED_PACKAGE || manifest.version !== SEED_VERSION) {
    errors.push(`${SEED_DIR}: expected ${SEED_PACKAGE}@${SEED_VERSION}, found ${manifest.package}@${manifest.version}`);
  }
  const listed = Object.keys(manifest.files ?? {});
  for (const required of ['LICENSE', 'NOTICE', 'base.min.css']) {
    if (!listed.includes(required)) errors.push(`${SEED_DIR}: ${required} is required`);
  }
  let css = '';
  for (const file of listed) {
    let bytes;
    try {
      bytes = await readFile(path.join(seedDir, file));
    } catch {
      errors.push(`${SEED_DIR}/${file}: listed in VENDOR.json but missing`);
      continue;
    }
    if (createHash('sha256').update(bytes).digest('hex') !== manifest.files[file]) {
      errors.push(`${SEED_DIR}/${file}: differs from the vendored copy (do not edit; re-run tools/vendor-seed-design.mjs)`);
    }
    if (file.endsWith('.css')) css += bytes.toString('utf8');
  }
  const { files } = await walk(seedDir);
  for (const file of files.sort()) {
    const name = path.relative(seedDir, file).split(path.sep).join('/');
    if (name !== 'VENDOR.json' && !listed.includes(name)) errors.push(`${SEED_DIR}/${name}: not listed in VENDOR.json`);
  }

  let html = '';
  try {
    html = await readFile(path.join(root, STATIC_DIR, 'index.html'), 'utf8');
  } catch {
    // no page yet
  }
  if (html) {
    const linked = new Set([...html.matchAll(/href="\/assets\/seed\/([^"]+\.css)"/g)].map((m) => m[1]));
    for (const file of listed.filter((f) => f.endsWith('.css'))) {
      if (!linked.has(file)) errors.push(`${STATIC_DIR}/index.html: vendored ${file} is not linked`);
    }
    for (const file of linked) if (!listed.includes(file)) errors.push(`${STATIC_DIR}/index.html: links ${file}, which is not vendored`);
  }

  const defined = new Set([...css.matchAll(/\.(seed-[A-Za-z0-9_-]+)/g)].map((m) => m[1]));
  const { files: own } = await walk(path.join(root, STATIC_DIR));
  for (const file of own.sort()) {
    const where = rel(root, file);
    if (!/\.(html|js|css)$/.test(file)) {
      errors.push(`${where}: only HTML, JS and CSS belong in dashboard/static/ (no images or brand resources)`);
      continue;
    }
    const source = await readFile(file, 'utf8');
    if (BRAND.test(source)) errors.push(`${where}: Karrot brand names must not appear in the dashboard`);
    for (const cls of new Set([...source.matchAll(SEED_CLASS)].map((m) => m[0]))) {
      if (!defined.has(cls)) errors.push(`${where}: class ${cls} is not defined in the vendored SEED CSS`);
    }
  }
  return errors;
}

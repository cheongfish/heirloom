// Atomic writes, owner-file locks, JSON/JSONL helpers, a path existence check and a bounded map.

import { randomBytes } from 'node:crypto';
import { access, appendFile, mkdir, readFile, rename, rm, rmdir, stat, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { HeirloomError } from './errors.mjs';
import { ensureDir } from './paths.mjs';

/**
 * @typedef {object} WriteOptions
 * @property {number} [mode] file mode (default 0o600)
 * @property {number} [dirMode] mode for a created parent directory (default 0o700)
 */

/**
 * Write via a temp file in the same directory followed by rename.
 * @param {string} file
 * @param {string | Uint8Array} data
 * @param {WriteOptions} [options]
 */
export async function writeFileAtomic(file, data, options = {}) {
  const { mode = 0o600, dirMode = 0o700 } = options;
  await ensureDir(path.dirname(file), dirMode);
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  await writeFile(tmp, data, { mode });
  try {
    await rename(tmp, file);
  } catch (err) {
    await rm(tmp, { force: true });
    throw err;
  }
}

/**
 * @param {string} file
 * @param {unknown} value
 * @param {WriteOptions} [options]
 */
export async function writeJsonAtomic(file, value, options) {
  await writeFileAtomic(file, `${JSON.stringify(value, null, 2)}\n`, options);
}

/**
 * @param {string} file
 * @returns {Promise<unknown>} parsed JSON, or undefined when the file does not exist
 */
export async function readJson(file) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err).code === 'ENOENT') return undefined;
    throw err;
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new HeirloomError('E_INPUT', `JSON 형식이 올바르지 않음: ${file}`, { cause: err });
  }
}

/**
 * @param {string} p
 * @returns {Promise<boolean>} whether the path exists (following symlinks)
 */
export async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * `fn` over `items` with at most `limit` calls running at once, results in the order of `items`.
 * Use it wherever each call opens files or starts processes: hundreds at once fail with EMFILE
 * under a low open-file limit (256 by default on macOS).
 * @template T, R
 * @param {readonly T[]} items
 * @param {number} limit
 * @param {(item: T) => Promise<R>} fn
 * @returns {Promise<R[]>}
 */
export async function mapLimit(items, limit, fn) {
  /** @type {R[]} */
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** @param {unknown} err */
const errCode = (err) => /** @type {NodeJS.ErrnoException} */ (err).code;

/**
 * Run `fn` while holding `<target>.lock/`. The holder is the caller that created `owner` in it
 * and touches `owner` every `staleMs / 3`, so an `owner` untouched for `staleMs` was abandoned.
 * @template T
 * @param {string} target
 * @param {() => Promise<T>} fn
 * @param {{ staleMs?: number, timeoutMs?: number, retryMs?: number, busy?: () => Error }} [options]
 *   `busy` makes the error thrown when the lock stays held past `timeoutMs`
 * @returns {Promise<T>}
 */
export async function withLock(target, fn, options = {}) {
  const { staleMs = 30_000, timeoutMs = 10_000, retryMs = 25, busy } = options;
  const lockDir = `${target}.lock`;
  const owner = path.join(lockDir, 'owner');
  const token = randomBytes(8).toString('hex');
  await ensureDir(path.dirname(target));
  const started = Date.now();
  for (;;) {
    try {
      await mkdir(lockDir).catch((err) => {
        if (errCode(err) !== 'EEXIST') throw err;
      });
      await writeFile(owner, token, { flag: 'wx', mode: 0o600 });
      break;
    } catch (err) {
      if (errCode(err) !== 'EEXIST' && errCode(err) !== 'ENOENT') throw err;
    }
    if (await reclaimAbandoned(owner, staleMs)) continue;
    if (Date.now() - started > timeoutMs) {
      throw (
        busy?.() ??
        new HeirloomError('E_TRANSIENT', `잠금을 얻지 못함: ${lockDir}`, {
          hint: '다른 Heirloom 프로세스가 끝난 뒤 다시 시도한다. 프로세스가 없는데 남아 있다면 잠금 디렉터리를 지운다.',
        })
      );
    }
    await sleep(retryMs);
  }
  const heartbeat = setInterval(() => {
    const now = new Date();
    utimes(owner, now, now).catch(() => {});
  }, staleMs / 3);
  heartbeat.unref();
  try {
    return await fn();
  } finally {
    clearInterval(heartbeat);
    if ((await readFile(owner, 'utf8').catch(() => null)) === token) {
      await rm(owner, { force: true });
      await rmdir(lockDir).catch(() => {});
    }
  }
}

/**
 * Remove an abandoned `owner`. Callers that saw the same holder abandoned take turns through a
 * claim named after it, so none of them removes the `owner` of a later holder.
 * @param {string} owner
 * @param {number} staleMs
 * @returns {Promise<boolean>} whether an abandoned `owner` was removed
 */
async function reclaimAbandoned(owner, staleMs) {
  const abandonedHolder = async () => {
    const { mtimeMs } = await stat(owner);
    return Date.now() - mtimeMs > staleMs ? readFile(owner, 'utf8') : null;
  };
  const holder = await abandonedHolder().catch(() => null);
  if (holder === null) return false;
  const claim = path.join(path.dirname(owner), `reclaim-${holder}`);
  try {
    await mkdir(claim);
  } catch {
    return false;
  }
  try {
    if ((await abandonedHolder().catch(() => null)) !== holder) return false;
    await rm(owner, { force: true });
    return true;
  } finally {
    await rmdir(claim).catch(() => {});
  }
}

/**
 * Append one JSON line without locking. Callers that read-validate-append must hold the lock.
 * @param {string} file
 * @param {unknown} value
 */
export async function appendJsonLine(file, value) {
  await ensureDir(path.dirname(file));
  await appendFile(file, `${JSON.stringify(value)}\n`, { mode: 0o600 });
}

/**
 * @param {string} file
 * @param {unknown} value
 */
export async function appendJsonl(file, value) {
  await withLock(file, () => appendJsonLine(file, value));
}

/**
 * Read a JSONL file. A malformed final line (torn write) is ignored; a malformed line
 * anywhere else is an error.
 * @param {string} file
 * @returns {Promise<unknown[]>}
 */
export async function readJsonl(file) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err).code === 'ENOENT') return [];
    throw err;
  }
  const lines = text.split('\n');
  /** @type {unknown[]} */
  const values = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line.trim()) continue;
    try {
      values.push(JSON.parse(line));
    } catch (err) {
      const isLast = lines.slice(i + 1).every((rest) => !rest.trim());
      if (isLast) break;
      throw new HeirloomError('E_INPUT', `JSONL ${i + 1}번째 줄이 올바르지 않음: ${file}`, { cause: err });
    }
  }
  return values;
}

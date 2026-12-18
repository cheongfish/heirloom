// Source and material state hashing. A state is the content of the task's changes, not a
// commit id: committing the same content keeps the state.

import { createHash } from 'node:crypto';
import { lstat, readFile, readlink } from 'node:fs/promises';
import path from 'node:path';

import { HeirloomError } from './errors.mjs';
import { changedFiles, git, readBlobs, tryGit } from './git.mjs';
import { REPO_DIR } from './paths.mjs';

/** @typedef {{ path: string, status: 'A' | 'M' | 'D', sha256: string }} FileState */

/**
 * Hash of the file list: `path\0status\0sha256\n` sorted by path.
 * @param {FileState[]} files
 * @returns {string} "sha256:<hex>"
 */
export function hashEntries(files) {
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const h = createHash('sha256');
  for (const f of sorted) h.update(`${f.path}\0${f.status}\0${f.sha256}\n`);
  return `sha256:${h.digest('hex')}`;
}

/** @param {string | Uint8Array} data */
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

/**
 * Commit a submodule directory points at: its checked-out HEAD, else the superproject's index entry.
 * @param {string} abs
 * @returns {Promise<string>}
 */
async function gitlinkOid(abs) {
  const checkedOut = await lstat(path.join(abs, '.git')).then(() => true, () => false);
  if (checkedOut) return (await tryGit(['rev-parse', '--verify', '-q', 'HEAD'], { cwd: abs })) ?? '';
  const entry = await git(['ls-files', '-s', '-z', '--', path.basename(abs)], { cwd: path.dirname(abs) });
  return entry.split(' ')[1] ?? '';
}

/**
 * Content hash of one working-tree entry. Raw bytes for files, the link target for
 * symlinks, and the commit a directory (submodule) points at. Null when the entry is gone.
 * @param {string} abs
 * @returns {Promise<string | null>}
 */
export async function hashEntry(abs) {
  let info;
  try {
    info = await lstat(abs);
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err).code === 'ENOENT') return null;
    throw err;
  }
  if (info.isSymbolicLink()) return sha256(`symlink\0${await readlink(abs)}`);
  if (info.isDirectory()) return sha256(`gitlink\0${await gitlinkOid(abs)}`);
  return sha256(await readFile(abs));
}

/**
 * @param {{ root: string, mergeBase: string }} options
 * @returns {Promise<{ hash: string, files: FileState[] }>}
 */
export async function computeSourceState({ root, mergeBase }) {
  /** @type {FileState[]} */
  const files = [];
  for (const file of await changedFiles({ root, mergeBase })) {
    const digest = file.status === 'D' ? null : await hashEntry(path.join(root, file.path));
    files.push(digest === null ? { path: file.path, status: 'D', sha256: 'deleted' } : { ...file, sha256: digest });
  }
  return { hash: hashEntries(files), files };
}

/**
 * Hash of a material (spec, design, review...) given relative to the repository root
 * or as an absolute path.
 * @param {string} root
 * @param {string} ref
 * @returns {Promise<string>} hex sha256
 */
export async function hashMaterial(root, ref) {
  const abs = path.resolve(root, ref);
  try {
    return sha256(await readFile(abs));
  } catch (err) {
    if (/** @type {NodeJS.ErrnoException} */ (err).code === 'ENOENT') {
      throw new HeirloomError('E_INPUT', `자료 파일을 찾을 수 없음: ${ref}`, { cause: err });
    }
    throw err;
  }
}

/**
 * Source state of a commit relative to the merge-base, computed from git objects only.
 * Produces the same hash as computeSourceState for a clean working tree at that commit,
 * so a review that covered `commit` can be compared with the current state.
 * @param {{ root: string, mergeBase: string, commit: string }} options
 * @returns {Promise<{ hash: string, files: FileState[] }>}
 */
export async function computeCommitState({ root, mergeBase, commit }) {
  const resolved = await tryGit(['rev-parse', '--verify', '-q', `${commit}^{commit}`], { cwd: root });
  if (!resolved) throw new HeirloomError('E_INPUT', `커밋을 찾을 수 없음: ${commit}`);
  const diff = (await git(['diff', '--raw', '--no-abbrev', '-z', '--no-renames', mergeBase, resolved, '--'], { cwd: root })).split('\0');
  /** @type {{ path: string, letter: string, mode: string, object: string }[]} */
  const entries = [];
  for (let i = 0; i + 1 < diff.length; i += 2) {
    const file = diff[i + 1];
    if (!diff[i] || !file || file.startsWith(`${REPO_DIR}/`)) continue;
    const [, mode, , object, letter] = diff[i].split(' ');
    entries.push({ path: file, letter, mode, object });
  }
  const contents = await readBlobs({ cwd: root, oids: entries.filter((e) => e.letter !== 'D' && e.mode !== '160000').map((e) => e.object) });
  /** @type {FileState[]} */
  const files = [];
  let next = 0;
  for (const { path: file, letter, mode, object } of entries) {
    if (letter === 'D') {
      files.push({ path: file, status: 'D', sha256: 'deleted' });
      continue;
    }
    let digest;
    if (mode === '160000') digest = sha256(`gitlink\0${object}`);
    else {
      const bytes = contents[next++];
      digest = mode === '120000' ? sha256(`symlink\0${bytes.toString('utf8')}`) : sha256(bytes);
    }
    files.push({ path: file, status: letter === 'A' ? 'A' : 'M', sha256: digest });
  }
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { hash: hashEntries(files), files };
}

/**
 * Source state against the merge-base as it is now. After a rebase or merge of the target
 * branch the frozen merge-base is no longer the task's base; the task's own changes are
 * what counts. Falls back to the frozen merge-base when the ref is gone.
 * @param {{ root: string, base: { ref: string, mergeBase: string } }} options
 * @returns {Promise<{ mergeBase: string, hash: string, files: FileState[] }>}
 */
export async function currentSourceState({ root, base }) {
  const mergeBase = (await tryGit(['merge-base', base.ref, 'HEAD'], { cwd: root })) ?? base.mergeBase;
  return { mergeBase, ...(await computeSourceState({ root, mergeBase })) };
}

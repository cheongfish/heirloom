// Approval signing with a per-user ed25519 key.
// Only lib/ and dashboard/ may import anything but `verify` from this module (layout test).

import { execFile, spawn } from 'node:child_process';
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
} from 'node:crypto';
import { accessSync, constants } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

import { canonicalJson } from './canonical.mjs';
import { readJson, withLock, writeFileAtomic, writeJsonAtomic } from './fsx.mjs';
import { homePaths } from './paths.mjs';

const execFileP = promisify(execFile);
const SERVICE = 'heirloom-signing-key';
const FINGERPRINT = /^SHA256:[A-Za-z0-9_-]{43}$/;

/** @typedef {'file' | 'macos-keychain' | 'secret-tool'} Keystore */
/** @typedef {{ keystore?: Keystore }} KeyOptions */

/** @param {string} home */
function keyPaths(home) {
  const dir = homePaths(home).keys;
  return {
    dir,
    current: path.join(dir, 'current.json'),
    privateFile: path.join(dir, 'private.key'),
    publicDir: path.join(dir, 'public'),
    /** @param {string} fingerprint */
    publicFile: (fingerprint) => path.join(dir, 'public', `${fingerprint.slice('SHA256:'.length)}.pub`),
  };
}

/** @param {string} command */
function commandExists(command) {
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (!dir) continue;
    try {
      accessSync(path.join(dir, command), constants.X_OK);
      return true;
    } catch {
      // keep looking
    }
  }
  return false;
}

/**
 * Keychain first (macOS `security`, Linux `secret-tool` with a D-Bus session), else a 0600 file.
 * HEIRLOOM_KEYSTORE=file forces the file store.
 * @param {KeyOptions} [options]
 * @param {{ platform: string, env: Record<string, string | undefined>, has: (command: string) => boolean }} [system]
 * @returns {Keystore}
 */
export function chooseKeystore(options = {}, system = { platform: process.platform, env: process.env, has: commandExists }) {
  if (options.keystore) return options.keystore;
  if (system.env.HEIRLOOM_KEYSTORE === 'file') return 'file';
  if (system.platform === 'darwin' && system.has('security')) return 'macos-keychain';
  if (system.platform === 'linux' && system.env.DBUS_SESSION_BUS_ADDRESS && system.has('secret-tool')) return 'secret-tool';
  return 'file';
}

/** @param {import('node:crypto').KeyObject} publicKey */
function fingerprintOf(publicKey) {
  const der = publicKey.export({ type: 'spki', format: 'der' });
  return `SHA256:${createHash('sha256').update(der).digest('base64url')}`;
}

/**
 * @param {string} command
 * @param {string[]} args
 * @param {string} stdin
 */
function runWithStdin(command, args, stdin) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', 'ignore', 'ignore'] });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(undefined) : reject(new Error(`${command} exited with ${code}`))));
    child.stdin.end(stdin);
  });
}

/**
 * @param {Keystore} store
 * @param {string} home
 * @param {string} fingerprint
 * @param {import('node:crypto').KeyObject} privateKey
 * @returns {Promise<Keystore>} where the key actually went
 */
async function storePrivate(store, home, fingerprint, privateKey) {
  const pem = /** @type {string} */ (privateKey.export({ type: 'pkcs8', format: 'pem' }));
  try {
    if (store === 'macos-keychain') {
      const der = privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
      await runWithStdin('security', ['-i'], `add-generic-password -U -a ${fingerprint} -s ${SERVICE} -w ${der}\n`);
    } else if (store === 'secret-tool') {
      await runWithStdin('secret-tool', ['store', '--label=Heirloom signing key', 'service', SERVICE, 'account', fingerprint], pem);
    }
    if (store !== 'file' && (await loadPrivate(home, { fingerprint, storage: store }))) return store;
  } catch {
    // keychain unavailable: fall back to the file store
  }
  const file = keyPaths(home).privateFile;
  if (store !== 'file') process.emitWarning(`${store}에 서명 개인키를 저장하지 못해 평문 파일 ${file}(mode 0600)에 저장함`);
  await writeFileAtomic(file, pem, { mode: 0o600 });
  return 'file';
}

/**
 * @param {unknown} err
 * @param {Keystore} storage
 */
function isMissing(err, storage) {
  const { code, stderr } = /** @type {{ code?: unknown, stderr?: string }} */ (err);
  if (storage === 'macos-keychain') return code === 44;
  if (storage === 'secret-tool') return code === 1 && !stderr?.trim();
  return code === 'ENOENT';
}

/**
 * @param {string} home
 * @param {{ fingerprint: string, storage: Keystore }} current
 * @returns {Promise<import('node:crypto').KeyObject | undefined>} undefined when the key is gone or is not the current one
 */
async function loadPrivate(home, current) {
  let text;
  try {
    if (current.storage === 'macos-keychain') {
      text = (await execFileP('security', ['find-generic-password', '-a', current.fingerprint, '-s', SERVICE, '-w'])).stdout.trim();
    } else if (current.storage === 'secret-tool') {
      text = (await execFileP('secret-tool', ['lookup', 'service', SERVICE, 'account', current.fingerprint])).stdout.trim();
    } else {
      text = await readFile(keyPaths(home).privateFile, 'utf8');
    }
  } catch (err) {
    if (isMissing(err, current.storage)) return undefined;
    throw err;
  }
  let privateKey;
  try {
    privateKey = current.storage === 'macos-keychain'
      ? createPrivateKey({ key: Buffer.from(text, 'base64'), format: 'der', type: 'pkcs8' })
      : createPrivateKey(text);
  } catch {
    return undefined;
  }
  return fingerprintOf(createPublicKey(privateKey)) === current.fingerprint ? privateKey : undefined;
}

/**
 * @param {string} home
 * @param {KeyOptions} options
 */
async function createKey(home, options) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const fingerprint = fingerprintOf(publicKey);
  const paths = keyPaths(home);
  const storage = await storePrivate(chooseKeystore(options), home, fingerprint, privateKey);
  await writeFileAtomic(paths.publicFile(fingerprint), /** @type {string} */ (publicKey.export({ type: 'spki', format: 'pem' })), { mode: 0o644 });
  await writeJsonAtomic(paths.current, { schemaVersion: 1, fingerprint, storage, createdAt: new Date().toISOString() });
  return { fingerprint, storage, privateKey };
}

/**
 * The current key with its private key, created on first use, under the keys lock.
 * @param {string} home
 * @param {KeyOptions} options
 */
function currentKey(home, options) {
  const file = keyPaths(home).current;
  return withLock(file, async () => {
    const current = /** @type {{ fingerprint: string, storage: Keystore } | undefined} */ (await readJson(file));
    if (current && FINGERPRINT.test(current.fingerprint)) {
      const privateKey = await loadPrivate(home, current);
      if (privateKey) return { fingerprint: current.fingerprint, storage: current.storage, privateKey };
    }
    return createKey(home, options);
  });
}

/**
 * The current signing key, created on first use. Never returns the private key.
 * @param {string} home
 * @param {KeyOptions} [options]
 * @returns {Promise<{ fingerprint: string, storage: Keystore }>}
 */
export async function ensureSigningKey(home, options = {}) {
  const { fingerprint, storage } = await currentKey(home, options);
  return { fingerprint, storage };
}

/**
 * Replace the current key. Previous public keys stay so past approvals still verify.
 * @param {string} home
 * @param {KeyOptions} [options]
 */
export async function rotateSigningKey(home, options = {}) {
  const { fingerprint, storage } = await withLock(keyPaths(home).current, () => createKey(home, options));
  return { fingerprint, storage };
}

/**
 * Sign an approval record: sets approver.fingerprint and adds `signature` over the
 * canonical JSON of everything else.
 * @template {{ approver: { fingerprint: string } } & Record<string, any>} R
 * @param {string} home
 * @param {R} record
 * @param {KeyOptions} [options]
 * @returns {Promise<R & { signature: string }>}
 */
export async function sign(home, record, options = {}) {
  const { fingerprint, privateKey } = await currentKey(home, options);
  const { signature: _ignored, ...rest } = /** @type {Record<string, any>} */ (record);
  const unsigned = { ...rest, approver: { ...record.approver, fingerprint } };
  const signature = cryptoSign(null, Buffer.from(canonicalJson(unsigned)), privateKey).toString('base64');
  return /** @type {R & { signature: string }} */ ({ ...unsigned, signature });
}

/**
 * @param {string} home
 * @param {Record<string, any>} record
 * @returns {Promise<{ ok: true } | { ok: false, reason: 'missing_signature' | 'unknown_key' | 'bad_signature' }>}
 */
export async function verify(home, record) {
  const { signature, ...rest } = record ?? {};
  if (typeof signature !== 'string' || !signature) return { ok: false, reason: 'missing_signature' };
  const fingerprint = rest.approver?.fingerprint;
  if (typeof fingerprint !== 'string' || !FINGERPRINT.test(fingerprint)) return { ok: false, reason: 'unknown_key' };
  let publicKey;
  try {
    publicKey = createPublicKey(await readFile(keyPaths(home).publicFile(fingerprint), 'utf8'));
  } catch {
    return { ok: false, reason: 'unknown_key' };
  }
  if (fingerprintOf(publicKey) !== fingerprint) return { ok: false, reason: 'unknown_key' };
  let ok = false;
  try {
    ok = cryptoVerify(null, Buffer.from(canonicalJson(rest)), publicKey, Buffer.from(signature, 'base64'));
  } catch {
    ok = false;
  }
  return ok ? { ok: true } : { ok: false, reason: 'bad_signature' };
}

// Requests to the dashboard server. A request that changes state carries the session token.



const TOKEN = document.querySelector('meta[name="heirloom-token"]')?.getAttribute('content') ?? '';

// ------------------------------------------------------------------ API

export class ApiError extends Error {
  /** @param {number} status @param {string} code @param {string} message */
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** @param {string} path @param {RequestInit} [init] */
async function api(path, init) {
  let res;
  try {
    res = await fetch(path, { cache: 'no-store', ...init });
  } catch {
    throw new ApiError(0, 'E_NETWORK', '대시보드 서버에 연결할 수 없습니다. 에이전트에게 open-dashboard 실행을 요청하세요.');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.ok === false) {
    const code = body.error?.code ?? 'E_INTERNAL';
    let message = body.error?.message ?? `요청 실패 (${res.status})`;
    if (res.status === 403 && code === 'E_FORBIDDEN') message = '대시보드 서버가 다시 시작됐습니다. 화면을 새로 고친 뒤 다시 시도하세요.';
    throw new ApiError(res.status, code, message);
  }
  return body;
}

/** Requests that draw the page, numbered: only the answer to the latest one draws. */
let draws = 0;
/**
 * GET what the page draws from; null when a later request started meanwhile, so an older answer
 * that arrives late never covers a newer one.
 * @param {string} path
 */
export async function latestOnly(path) {
  const n = ++draws;
  const body = await api(path);
  return n === draws ? body : null;
}

/** @param {string} path @param {unknown} body */
export const post = (path, body) =>
  api(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-heirloom-token': TOKEN }, body: JSON.stringify(body) });

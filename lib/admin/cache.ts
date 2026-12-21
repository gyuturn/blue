import { type SourceError, type SourceResult, toSourceError } from './result.ts';

// 운영 대시보드(#232) 출처별 TTL 캐시 — 서버리스 인스턴스 메모리에 둔다.
// 외부 호출이 실패하면 마지막 정상값을 stale로 돌려준다.
interface Entry {
  value: unknown;
  at: number;
}

const store = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();
// 실패한 출처는 잠시 다시 부르지 않는다 — 새로고침이 요청 한도를 더 깎지 않게
const failures = new Map<string, { error: SourceError; at: number }>();
const FAILURE_BACKOFF_MS = 60_000;

export async function cachedSource<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<SourceResult<T>> {
  const now = Date.now();
  const hit = store.get(key);
  if (hit && now - hit.at < ttlMs) {
    return { ok: true, data: hit.value as T, fetchedAt: hit.at, stale: false };
  }

  const failed = failures.get(key);
  if (failed && now - failed.at < Math.min(ttlMs, FAILURE_BACKOFF_MS) && !inflight.has(key)) {
    return hit && failed.error.code !== 'not_configured'
      ? { ok: true, data: hit.value as T, fetchedAt: hit.at, stale: true, error: failed.error }
      : { ok: false, data: null, fetchedAt: failed.at, stale: false, error: failed.error };
  }

  // 같은 키를 동시에 여러 번 부르면 외부 호출은 한 번만 한다
  let pending = inflight.get(key) as Promise<T> | undefined;
  if (!pending) {
    pending = load();
    inflight.set(key, pending);
  }

  try {
    const value = await pending;
    const at = Date.now();
    store.set(key, { value, at });
    failures.delete(key);
    return { ok: true, data: value, fetchedAt: at, stale: false };
  } catch (err) {
    const error = toSourceError(err);
    failures.set(key, { error, at: Date.now() });
    if (error.code !== 'not_configured') console.error(`[admin] ${key} failed:`, error.code, error.message);
    if (hit && error.code !== 'not_configured') {
      return { ok: true, data: hit.value as T, fetchedAt: hit.at, stale: true, error };
    }
    return { ok: false, data: null, fetchedAt: now, stale: false, error };
  } finally {
    inflight.delete(key);
  }
}

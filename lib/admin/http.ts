import { SourceFailure, errorCodeFromStatus } from './result.ts';

const TIMEOUT_MS = 10_000;

export interface JsonResponse<T> {
  data: T;
  headers: Headers;
}

// 운영 대시보드 외부 API 호출 — 캐시는 cachedSource가 하므로 fetch 캐시는 끈다
export async function fetchJson<T>(url: string, init: RequestInit = {}): Promise<JsonResponse<T>> {
  const res = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) {
    // GitHub은 요청 한도 초과도 403으로 준다 — 남은 횟수가 0이면 한도 초과로 본다
    const limited = res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0';
    throw new SourceFailure(limited ? 'rate_limited' : errorCodeFromStatus(res.status), `HTTP ${res.status}`);
  }
  try {
    return { data: (await res.json()) as T, headers: res.headers };
  } catch {
    throw new SourceFailure('bad_response', 'JSON이 아닌 응답');
  }
}

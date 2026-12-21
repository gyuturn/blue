import { SITE_URL } from '@/lib/site';
import { cachedSource } from './cache.ts';
import { toSourceError } from './result.ts';

export type EndpointState = 'up' | 'down' | 'unknown';

export interface EndpointStatus {
  path: string;
  state: EndpointState;
  httpStatus: number | null;
  ms: number | null;
  /** /api/health/db의 code·hint, 또는 접속 실패 이유 */
  code?: string;
  hint?: string;
}

async function check(path: string, expectOkJson: boolean): Promise<EndpointStatus> {
  const started = Date.now();
  try {
    const res = await fetch(`${SITE_URL}${path}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
      signal: AbortSignal.timeout(10_000),
    });
    const ms = Date.now() - started;
    if (!expectOkJson) {
      return { path, state: res.ok ? 'up' : 'down', httpStatus: res.status, ms };
    }
    const body = (await res.json().catch(() => null)) as { ok?: unknown; code?: unknown; hint?: unknown } | null;
    const ok = res.ok && body?.ok === true;
    return {
      path,
      state: ok ? 'up' : 'down',
      httpStatus: res.status,
      ms,
      code: typeof body?.code === 'string' ? body.code : undefined,
      hint: typeof body?.hint === 'string' ? body.hint : undefined,
    };
  } catch (err) {
    // 대시보드 서버가 서비스에 닿지 못한 경우 — 서비스 장애인지 확정할 수 없으므로 '확인 불가'
    const e = toSourceError(err);
    return { path, state: 'unknown', httpStatus: null, ms: null, code: e.code, hint: e.message };
  }
}

export function getHealth() {
  return cachedSource('health', 15_000, async () => ({
    site: SITE_URL,
    endpoints: await Promise.all([check('/', false), check('/api/health/db', true)]),
  }));
}

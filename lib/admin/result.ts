// 운영 대시보드(#232) 출처별 결과 형식 — 서버 전용 모듈이 쓰지만, 테스트를 위해 import 없이 둔다

export type SourceErrorCode =
  | 'not_configured'
  | 'unauthorized'
  | 'rate_limited'
  | 'timeout'
  | 'upstream'
  | 'bad_response'
  | 'db_error';

export interface SourceError {
  code: SourceErrorCode;
  message: string;
}

export interface SourceResult<T> {
  ok: boolean;
  data: T | null;
  fetchedAt: number;
  /** 외부 호출이 실패해 마지막 정상값을 돌려준 경우 */
  stale: boolean;
  error?: SourceError;
}

export class SourceFailure extends Error {
  readonly code: SourceErrorCode;
  constructor(code: SourceErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export function errorCodeFromStatus(status: number): SourceErrorCode {
  if (status === 401 || status === 403) return 'unauthorized';
  if (status === 429) return 'rate_limited';
  return 'upstream';
}

export function toSourceError(err: unknown): SourceError {
  if (err instanceof SourceFailure) return { code: err.code, message: err.message };
  const name = (err as { name?: unknown })?.name;
  if (name === 'TimeoutError' || name === 'AbortError') return { code: 'timeout', message: '10초 안에 응답이 없어요' };
  const message = err instanceof Error ? err.message : String(err);
  return { code: 'upstream', message };
}

/** 화면에 보여줄 쉬운 설명 */
export const SOURCE_ERROR_TEXT: Record<SourceErrorCode, string> = {
  not_configured: '키가 등록되지 않았어요',
  unauthorized: '토큰이 만료됐거나 권한이 부족해요',
  rate_limited: '요청 한도에 걸렸어요. 잠시 뒤 다시 시도해요',
  timeout: '응답이 늦어요 (10초 초과)',
  upstream: '외부 서비스 응답에 문제가 있어요',
  bad_response: '응답 형식이 예상과 달라요',
  db_error: '데이터를 읽지 못했어요. 잠시 뒤 다시 시도해요',
};

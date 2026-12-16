/**
 * Sentry로 보내기 전 이벤트에서 개인정보를 제거하는 순수 함수 (#166).
 *
 * - request.cookies 전체 제거
 * - request.headers 중 Cookie / Authorization / Set-Cookie 등 민감 헤더 제거
 * - URL·query_string의 OAuth 인가 코드·토큰 쿼리 파라미터 값을 [Filtered]로 치환
 * - user 정보는 id(익명 식별자)만 남기고 email·username(카카오 닉네임)·ip_address 등 제거
 *
 * Sentry 타입에 의존하지 않도록 최소 구조 타입만 사용한다 (node:test에서 SDK 없이 검증 가능).
 */

const SENSITIVE_HEADERS = new Set([
  'cookie',
  'set-cookie',
  'authorization',
  'proxy-authorization',
  'x-forwarded-for',
  'x-real-ip',
]);

// 카카오 OAuth 콜백(?code=&state=) 등에서 URL에 실릴 수 있는 민감 쿼리 파라미터
const SENSITIVE_QUERY_KEYS = new Set([
  'code',
  'state',
  'token',
  'access_token',
  'refresh_token',
  'id_token',
]);

const FILTERED = '[Filtered]';

type HeaderMap = Record<string, unknown>;

interface ScrubbableEvent {
  request?: {
    cookies?: unknown;
    headers?: HeaderMap;
    [key: string]: unknown;
  };
  user?: {
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export function scrubHeaders(headers: HeaderMap): HeaderMap {
  const result: HeaderMap = {};
  for (const [key, value] of Object.entries(headers)) {
    if (SENSITIVE_HEADERS.has(key.toLowerCase())) continue;
    result[key] = value;
  }
  return result;
}

export function scrubQueryString(query: string): string {
  const hasPrefix = query.startsWith('?');
  const body = hasPrefix ? query.slice(1) : query;
  if (!body) return query;
  const scrubbed = body
    .split('&')
    .map((pair) => {
      const eq = pair.indexOf('=');
      const rawKey = eq === -1 ? pair : pair.slice(0, eq);
      let key = rawKey;
      try {
        key = decodeURIComponent(rawKey);
      } catch {
        // 잘못된 인코딩은 원문 키로 비교
      }
      return SENSITIVE_QUERY_KEYS.has(key.toLowerCase()) && eq !== -1 ? `${rawKey}=${FILTERED}` : pair;
    })
    .join('&');
  return hasPrefix ? `?${scrubbed}` : scrubbed;
}

export function scrubUrl(url: string): string {
  const q = url.indexOf('?');
  if (q === -1) return url;
  const hash = url.indexOf('#', q);
  const query = hash === -1 ? url.slice(q + 1) : url.slice(q + 1, hash);
  const rest = hash === -1 ? '' : url.slice(hash);
  return `${url.slice(0, q)}?${scrubQueryString(query)}${rest}`;
}

export function scrubEvent<T extends object>(input: T): T {
  const event = input as ScrubbableEvent;
  if (event.request) {
    const request = { ...event.request };
    delete request.cookies;
    if (request.headers && typeof request.headers === 'object') {
      request.headers = scrubHeaders(request.headers);
    }
    if (typeof request.url === 'string') {
      request.url = scrubUrl(request.url);
    }
    if (typeof request.query_string === 'string') {
      request.query_string = scrubQueryString(request.query_string);
    } else if (request.query_string !== undefined) {
      // 객체·배열 형태는 키 단위 판별이 번거로워 통째로 제거
      delete request.query_string;
    }
    event.request = request;
  }

  if (event.user) {
    const id = event.user.id;
    event.user = id === undefined ? {} : { id };
  }

  return input;
}

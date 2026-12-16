/**
 * Sentry로 보내기 전 이벤트에서 개인정보를 제거하는 순수 함수 (#166).
 *
 * - request.cookies 전체 제거
 * - request.headers 중 Cookie / Authorization / Set-Cookie 등 민감 헤더 제거
 * - URL·query_string의 쿼리 값은 허용 목록(utm_* 등) 외에 전부 [Filtered]로 치환
 *   (결과 페이지 ?data=에 생년월일·혼인일, 공공데이터 API ?serviceKey=, 좌표 x·y, OAuth code·state 등)
 * - request뿐 아니라 breadcrumbs·spans·contexts·transaction·extra·tags의 URL 모양 문자열도 같은 규칙으로 정리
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

// 값을 남겨도 되는 쿼리 키 (허용 목록). 나머지는 값을 [Filtered]로 바꾼다.
// 차단 목록 방식은 새 쿼리(예: ?data=, ?serviceKey=)가 생길 때마다 누출되므로 쓰지 않는다.
function isAllowedQueryKey(key: string): boolean {
  const k = key.toLowerCase();
  return k.startsWith('utm_') || k === 'page' || k === 'region';
}

// 값 전체가 쿼리 문자열인 속성 (Sentry 스팬·breadcrumb)
const QUERY_VALUE_KEYS = new Set(['query_string', 'http.query', 'query']);

// URL 모양 문자열: 절대 URL 또는 /로 시작하는 경로이면서 ?를 포함
const URL_WITH_QUERY = /^(?:[a-z][a-z0-9+.-]*:\/\/|\/)[^\s]*\?/i;

const MAX_DEPTH = 8;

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
      if (eq === -1) return pair;
      return isAllowedQueryKey(key) ? pair : `${rawKey}=${FILTERED}`;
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

function scrubString(key: string, value: string): string {
  if (QUERY_VALUE_KEYS.has(key)) return scrubQueryString(value);
  if (URL_WITH_QUERY.test(value)) return scrubUrl(value);
  // 'GET /result?data=...' 같은 트랜잭션·스팬 이름
  const space = value.indexOf(' ');
  if (space > 0 && space < 10 && URL_WITH_QUERY.test(value.slice(space + 1))) {
    return `${value.slice(0, space + 1)}${scrubUrl(value.slice(space + 1))}`;
  }
  return value;
}

/** 객체·배열 안의 URL 모양 문자열과 쿼리 문자열을 재귀적으로 정리한다 (원본을 바꾸지 않고 새 값 반환). */
export function scrubDeep(value: unknown, key = '', depth = 0): unknown {
  if (typeof value === 'string') return scrubString(key, value);
  if (depth >= MAX_DEPTH || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => scrubDeep(item, key, depth + 1));
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    result[k] = scrubDeep(v, k, depth + 1);
  }
  return result;
}

const DEEP_SCRUB_FIELDS = ['breadcrumbs', 'spans', 'contexts', 'extra', 'tags', 'transaction', 'exception', 'message'];

/** beforeBreadcrumb용: breadcrumb의 data.url·from·to·message 등을 정리 */
export function scrubBreadcrumb<T extends object>(breadcrumb: T): T {
  return scrubDeep(breadcrumb) as T;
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

  for (const field of DEEP_SCRUB_FIELDS) {
    if (event[field] !== undefined) event[field] = scrubDeep(event[field], field);
  }

  if (event.user) {
    const id = event.user.id;
    event.user = id === undefined ? {} : { id };
  }

  return input;
}

/**
 * Sentry로 보내기 전 이벤트에서 개인정보를 제거하는 순수 함수 (#166).
 *
 * - request.cookies 전체 제거
 * - request.headers 중 Cookie / Authorization / Set-Cookie 등 민감 헤더 제거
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

export function scrubEvent<T extends object>(input: T): T {
  const event = input as ScrubbableEvent;
  if (event.request) {
    const request = { ...event.request };
    delete request.cookies;
    if (request.headers && typeof request.headers === 'object') {
      request.headers = scrubHeaders(request.headers);
    }
    event.request = request;
  }

  if (event.user) {
    const id = event.user.id;
    event.user = id === undefined ? {} : { id };
  }

  return input;
}

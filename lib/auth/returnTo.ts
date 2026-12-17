// 로그인 후 원래 보던 화면으로 돌아가기 (#182)
// 이 파일은 node --test로 직접 테스트하므로 `@/` 런타임 import를 쓰지 않는다.

/** 로그인 시작 화면을 기억하는 쿠키 (httpOnly, 10분) */
export const RETURN_TO_COOKIE = 'blue_return_to';
export const RETURN_TO_MAX_AGE = 60 * 10;

/** 쿠키 크기(4KB) 안에 들어가도록 경로 길이를 제한한다 */
export const RETURN_TO_MAX_LENGTH = 2048;

const PARSE_BASE = 'http://return-to.invalid';
// 제어문자(\x00-\x1f, \x7f): URL 파서가 탭·개행을 지워 `/\t/evil.com` → `//evil.com`이 되는 우회를 막는다
const CONTROL_CHARS = /[\x00-\x1f\x7f]/;

function isBlockedPath(pathname: string): boolean {
  // `/%61pi`처럼 인코딩해도 같은 경로로 라우팅되므로 디코딩한 뒤 비교한다
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return true; // 잘못된 인코딩은 거부
  }
  // API는 화면이 아니고, /agree로 돌아가면 동의 화면이 반복된다 (`/agree;x`, `/agree/` 포함)
  return /^\/(api|agree)(?:[\/;]|$)/i.test(decoded);
}

/**
 * 같은 사이트 내부 경로만 통과시킨다. 허용되지 않으면 null.
 * - `/` 하나로 시작해야 한다 (`//evil.com`, `/\evil.com`, `https://...` 거부)
 * - 백슬래시·제어문자 거부
 * - `/api/*`, `/agree` 거부
 * - 너무 길면 쿼리를 버리고 pathname만 남긴다
 */
export function sanitizeReturnTo(value: string | null | undefined): string | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  if (!value.startsWith('/')) return null;
  if (value.startsWith('//')) return null;
  if (value.includes('\\')) return null;
  if (CONTROL_CHARS.test(value)) return null;

  let url: URL;
  try {
    url = new URL(value, PARSE_BASE);
  } catch {
    return null;
  }
  // 파싱 후 다른 origin을 가리키면 거부 (방어적 이중 확인)
  if (url.origin !== PARSE_BASE) return null;

  const pathname = url.pathname;
  // `/%2F%2Fevil.com`처럼 인코딩된 슬래시로 시작하는 경로도 거부한다
  if (pathname.startsWith('//') || /^\/%2f/i.test(pathname) || /^\/%5c/i.test(pathname)) return null;
  if (isBlockedPath(pathname)) return null;

  const path = pathname + url.search;
  if (path.length <= RETURN_TO_MAX_LENGTH) return path;
  return pathname.length <= RETURN_TO_MAX_LENGTH ? pathname : null;
}

/** 검증된 경로 또는 fallback (기본 `/`) */
export function resolveReturnTo(value: string | null | undefined, fallback = '/'): string {
  return sanitizeReturnTo(value) ?? fallback;
}

/**
 * Referer가 같은 origin이면 그 경로를 복귀 경로로 쓴다.
 * returnTo 없이 `/api/auth/kakao`로 들어온 링크(예: 결과 화면 "다시 로그인")를 위한 보조 수단.
 */
export function returnToFromReferer(referer: string | null | undefined, origin: string): string | null {
  if (!referer) return null;
  let url: URL;
  try {
    url = new URL(referer);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  return sanitizeReturnTo(url.pathname + url.search);
}

/** 약관 동의 화면 주소 — 동의 후 돌아갈 경로를 함께 넘긴다 */
export function agreeHref(returnTo?: string | null): string {
  const safe = sanitizeReturnTo(returnTo);
  return safe ? `/agree?returnTo=${encodeURIComponent(safe)}` : '/agree';
}

/** 로그인 링크 주소. 현재 경로가 유효하지 않으면 returnTo 없이 보낸다. */
export function kakaoLoginHref(returnTo?: string | null): string {
  const safe = sanitizeReturnTo(returnTo);
  if (!safe) return '/api/auth/kakao';
  return `/api/auth/kakao?returnTo=${encodeURIComponent(safe)}`;
}

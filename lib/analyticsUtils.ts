// PostHog 연동에 쓰는 순수 함수 모음 (#167)
// tests/analyticsUtils.test.ts와 next.config.ts가 직접 불러오므로 외부 의존성을 두지 않는다

export const MAX_SCORE = 84;

export type ScoreRange = `${number}-${number}`;

// 정확한 점수 대신 10점 구간만 보낸다 — 0~9, 10~19, …, 70~79, 80~84
export function toScoreRange(score: number): ScoreRange {
  const safe = Number.isFinite(score) ? Math.min(Math.max(Math.floor(score), 0), MAX_SCORE) : 0;
  const start = Math.floor(safe / 10) * 10;
  const end = Math.min(start + 9, MAX_SCORE);
  return `${start}-${end}`;
}

export interface PostHogHosts {
  api: string; // 이벤트 수집 (리버스 프록시 대상)
  assets: string; // 정적 스크립트 (리버스 프록시 대상)
  ui: string; // 대시보드 (툴바·링크용)
}

export const DEFAULT_POSTHOG_HOST = 'https://us.i.posthog.com';

// NEXT_PUBLIC_POSTHOG_HOST(수집 호스트)에서 지역(US/EU)을 판단해 나머지 호스트를 맞춘다
export function getPostHogHosts(host: string | undefined): PostHogHosts {
  const isEu = /(^|\/\/|\.)eu\./.test(host ?? '');
  return isEu
    ? { api: 'https://eu.i.posthog.com', assets: 'https://eu-assets.i.posthog.com', ui: 'https://eu.posthog.com' }
    : { api: 'https://us.i.posthog.com', assets: 'https://us-assets.i.posthog.com', ui: 'https://us.posthog.com' };
}

// URL 쿼리 중 분석에 필요한 것만 남긴다.
// 결과 화면 ?data=…에는 생년월일·혼인신고일 같은 입력값이 들어 있으므로 절대 보내지 않는다
const ALLOWED_QUERY_KEYS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'from',
  'login',
]);

export function sanitizeUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    // 절대 URL이 아니면 쿼리·해시를 통째로 버린다
    return url.split(/[?#]/)[0];
  }
  const kept = new URLSearchParams();
  parsed.searchParams.forEach((value, key) => {
    if (ALLOWED_QUERY_KEYS.has(key)) kept.append(key, value);
  });
  const query = kept.toString();
  return `${parsed.origin}${parsed.pathname}${query ? `?${query}` : ''}`;
}

// 이벤트·person 속성 중 URL이 담기는 키
export const URL_PROPERTY_KEYS = [
  '$current_url',
  '$referrer',
  '$initial_current_url',
  '$initial_referrer',
  '$session_entry_url',
  '$session_entry_referrer',
  '$prev_pageview_pathname',
] as const;

type Props = Record<string, unknown>;

// before_send에서 쓰는 속성 정리 — URL 쿼리 제거, 클라이언트가 보낼 수 있는 IP 속성 제거
export function sanitizeProperties<T extends Props | undefined>(props: T): T {
  if (!props) return props;
  const next: Props = { ...props };
  for (const key of URL_PROPERTY_KEYS) {
    const value = next[key];
    if (typeof value === 'string' && value) next[key] = sanitizeUrl(value);
  }
  delete next.$ip;
  return next as T;
}

// 카카오 회원번호 같은 외부 식별자를 그대로 보내지 않도록 해시한다
// 서비스 고유 접두사를 붙여 다른 서비스의 같은 해시와 맞춰 볼 수 없게 한다
export const DISTINCT_ID_PREFIX = 'blue-analytics:';

export async function hashUserId(userId: string, subtle: SubtleCrypto = globalThis.crypto.subtle): Promise<string> {
  const bytes = new TextEncoder().encode(`${DISTINCT_ID_PREFIX}${userId}`);
  const digest = await subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

// 로그인 콜백이 남기는 1회용 표시 쿠키 — 로그인 직후 첫 화면에서 kakao_login_completed를 한 번만 보낸다
export const LOGIN_EVENT_COOKIE = 'blue_login_event';

// 운영 대시보드(#232) — 관리자 화면 방문은 서비스 지표(UV·PV·많이 본 화면)와 세션 녹화에서 뺀다
export function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

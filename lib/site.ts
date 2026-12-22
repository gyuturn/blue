/**
 * 서비스 기준 URL — robots.txt, sitemap.xml, 루트 레이아웃 metadataBase 등 절대 주소가 필요한 곳은 모두 여기서 가져온다.
 * 도메인을 바꿀 때(#155)는 환경변수 NEXT_PUBLIC_SITE_URL 또는 아래 기본값 한 곳만 바꾸면 된다.
 */
const DEFAULT_SITE_URL = 'https://cheongyak.kro.kr';

export function normalizeSiteUrl(raw: string | undefined): string {
  const value = raw?.trim();
  if (!value) return DEFAULT_SITE_URL;
  return value.replace(/\/+$/, '');
}

export const SITE_URL = normalizeSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);

/** 검색엔진에 노출할 공개 페이지 (로그인 없이 볼 수 있는 페이지만). /announcements는 대표 주소가 /라 뺀다 (#246) */
export const PUBLIC_PATHS = ['/', '/guide', '/terms', '/privacy'] as const;

/** 크롤링에서 제외할 경로 — API, 로그인 후 개인 화면 */
export const DISALLOWED_PATHS = ['/api/', '/agree', '/withdraw', '/result', '/admin'] as const;

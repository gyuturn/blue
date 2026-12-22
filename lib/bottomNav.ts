// 하단 탭 (#246) — node --test로 직접 테스트하므로 `@/` 런타임 import를 쓰지 않는다.
export type NavTab = 'announcements' | 'calculator' | 'guide';

function isUnder(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

export function getActiveTab(pathname: string): NavTab | null {
  if (pathname === '/' || isUnder(pathname, '/announcements')) return 'announcements';
  if (isUnder(pathname, '/calculator') || isUnder(pathname, '/result')) return 'calculator';
  if (isUnder(pathname, '/guide')) return 'guide';
  return null;
}

// 한 가지 일에 집중해야 하는 화면에서는 탭을 숨긴다.
// 비로그인의 /calculator는 로그인 안내 화면이라 다른 탭으로 갈 수 있게 남겨 둔다.
export function shouldHideBottomNav(pathname: string, isLoggedIn: boolean): boolean {
  if (isUnder(pathname, '/admin') || isUnder(pathname, '/agree')) return true;
  return isLoggedIn && isUnder(pathname, '/calculator');
}

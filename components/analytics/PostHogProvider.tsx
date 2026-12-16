'use client';

import { Suspense, useEffect, useRef, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { initAnalytics, trackPageview } from '@/lib/analytics';

// 자식 컴포넌트의 첫 effect(예: calculator_started)보다 먼저 초기화되도록 모듈 로드 시점에 실행한다.
// 키가 없거나 서버 렌더링 중이면 아무것도 하지 않는다.
if (typeof window !== 'undefined') initAnalytics();

// App Router는 클라이언트 라우팅이라 자동 페이지뷰가 잡히지 않으므로 경로가 바뀔 때 직접 보낸다
function PostHogPageView() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const lastUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname) return;
    const query = searchParams.toString();
    const url = `${window.location.origin}${pathname}${query ? `?${query}` : ''}`;
    // StrictMode 이중 실행·같은 URL 리렌더로 중복 전송하지 않는다
    if (lastUrlRef.current === url) return;
    lastUrlRef.current = url;
    trackPageview(url);
  }, [pathname, searchParams]);

  return null;
}

export default function PostHogProvider({ children }: { children: ReactNode }) {
  return (
    <>
      {/* useSearchParams는 Suspense 경계가 필요하다 — 페이지 렌더링을 막지 않도록 페이지뷰 추적만 감싼다 */}
      <Suspense fallback={null}>
        <PostHogPageView />
      </Suspense>
      {children}
    </>
  );
}

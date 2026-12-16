'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { identifyUser, track } from '@/lib/analytics';
import { LOGIN_EVENT_COOKIE } from '@/lib/analyticsUtils';

// 로그인 콜백이 남긴 1회용 쿠키를 읽고 바로 지운다 — 있으면 방금 로그인한 것
function consumeLoginEventCookie(): boolean {
  const found = document.cookie.split('; ').some((c) => c.startsWith(`${LOGIN_EVENT_COOKIE}=`));
  if (found) document.cookie = `${LOGIN_EVENT_COOKIE}=; Max-Age=0; path=/; SameSite=Lax`;
  return found;
}

// 로그인 상태에서 Header가 렌더링한다. userId(카카오 회원번호)는 해시로만 PostHog에 전달된다
export default function AnalyticsIdentify({ userId }: { userId: string }) {
  const doneRef = useRef<string | null>(null);
  const pathname = usePathname();
  // 약관 동의 화면에서는 식별하지 않는다 — 동의 전 사용자를 분석 도구에 보내지 않도록.
  // 로그인 이벤트 쿠키(10분)는 남겨 두었다가 동의 후 첫 화면에서 소비한다
  const onAgreePage = pathname === '/agree' || pathname.startsWith('/agree/');

  useEffect(() => {
    if (onAgreePage) return;
    if (doneRef.current === userId) return; // StrictMode 이중 실행 방지
    doneRef.current = userId;
    const justLoggedIn = consumeLoginEventCookie();
    identifyUser(userId).then(() => {
      if (justLoggedIn) track('kakao_login_completed');
    });
  }, [userId, onAgreePage]);

  return null;
}

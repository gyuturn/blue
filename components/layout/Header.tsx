import Link from 'next/link';
import { getSession } from '@/lib/auth/session';
import KakaoLoginButton from '@/components/auth/KakaoLoginButton';
import UserProfileDropdown from '@/components/auth/UserProfileDropdown';
import AnalyticsIdentify from '@/components/analytics/AnalyticsIdentify';

export default async function Header() {
  const user = await getSession();

  return (
    <header className="sticky top-0 z-40 w-full border-b border-gray-200 bg-white/80 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-4 sm:gap-4">
        <Link href="/" className="shrink-0 whitespace-nowrap text-base font-bold text-blue-600 sm:text-lg">
          청약 메이트
        </Link>

        <nav className="flex items-center gap-2 whitespace-nowrap sm:gap-6">
          <Link href="/guide" className="text-[13px] text-gray-600 sm:text-sm hover:text-gray-900 transition-colors">
            가이드
          </Link>
          <Link href="/announcements" className="text-[13px] text-gray-600 sm:text-sm hover:text-gray-900 transition-colors">
            공고목록
          </Link>
          {/* 비로그인은 누르기 전에 카카오 로그인이 필요하다는 걸 알 수 있게 자물쇠를 붙인다 (#227) */}
          <Link
            href="/calculator"
            title={user ? undefined : '카카오 로그인 후 이용할 수 있어요'}
            className="inline-flex items-center gap-0.5 text-[13px] text-gray-600 sm:text-sm hover:text-gray-900 transition-colors"
          >
            점수 계산
            {!user && (
              <>
                <svg className="h-3 w-3 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                  />
                </svg>
                <span className="sr-only">(카카오 로그인 필요)</span>
              </>
            )}
          </Link>
        </nav>

        <div className="shrink-0">
          {user ? (
            <>
              <AnalyticsIdentify userId={user.id} />
              <UserProfileDropdown user={user} />
            </>
          ) : (
            <KakaoLoginButton />
          )}
        </div>
      </div>
    </header>
  );
}

import Link from 'next/link';
import { getSession } from '@/lib/auth/session';
import KakaoLoginButton from '@/components/auth/KakaoLoginButton';
import UserProfileDropdown from '@/components/auth/UserProfileDropdown';
import AnalyticsIdentify from '@/components/analytics/AnalyticsIdentify';

export default async function Header() {
  const user = await getSession();

  return (
    <header className="material-top sticky top-0 z-40 w-full">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-4 sm:gap-4">
        <Link href="/" className="shrink-0 whitespace-nowrap text-base font-bold text-blue-600 sm:text-lg">
          청약 메이트
        </Link>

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

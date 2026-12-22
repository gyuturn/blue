'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { getActiveTab, shouldHideBottomNav, type NavTab } from '@/lib/bottomNav';

const TABS: { id: NavTab; href: string; label: string; icon: string; needsLogin?: boolean }[] = [
  {
    id: 'announcements',
    href: '/',
    label: '공고',
    icon: 'M4 21V5a2 2 0 012-2h7a2 2 0 012 2v16M15 10h3a2 2 0 012 2v9M2.5 21h19M8 7.5h3M8 11.5h3M8 15.5h3',
  },
  {
    id: 'calculator',
    href: '/calculator',
    label: '점수 계산',
    icon: 'M7 3h10a2 2 0 012 2v14a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2zM8.5 7h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16.5h.01M12 16.5h.01M15.5 16.5h.01',
    needsLogin: true,
  },
  {
    id: 'guide',
    href: '/guide',
    label: '가이드',
    icon: 'M12 6.5C10.5 5 8 4.5 3.5 4.5v14c4.5 0 7 .5 8.5 2 1.5-1.5 4-2 8.5-2v-14c-4.5 0-7 .5-8.5 2zM12 6.5v14',
  },
];

// 화면 아래에 고정된 메뉴 (#246). 앞의 빈 칸은 본문 끝이 탭에 가리지 않게 한다.
export default function BottomNav({ isLoggedIn }: { isLoggedIn: boolean }) {
  const pathname = usePathname();
  if (shouldHideBottomNav(pathname, isLoggedIn)) return null;
  const active = getActiveTab(pathname);

  return (
    <>
      <div aria-hidden className="h-(--tab-bar-height)" />
      <nav aria-label="주요 메뉴" className="material-bottom fixed inset-x-0 bottom-0 z-30 h-(--tab-bar-height)">
        <ul className="mx-auto flex h-14 max-w-md">
          {TABS.map((tab) => {
            const isActive = tab.id === active;
            const locked = tab.needsLogin && !isLoggedIn;
            return (
              <li key={tab.id} className="flex-1">
                <Link
                  href={tab.href}
                  aria-current={isActive ? 'page' : undefined}
                  title={locked ? '카카오 로그인 후 이용할 수 있어요' : undefined}
                  className={`pressable flex h-full flex-col items-center justify-center gap-0.5 ${
                    isActive ? 'text-blue-600' : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  <span className="relative">
                    <svg
                      className="h-6 w-6"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={isActive ? 2.2 : 1.8}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      viewBox="0 0 24 24"
                      aria-hidden
                    >
                      <path d={tab.icon} />
                    </svg>
                    {/* 누르기 전에 로그인이 필요하다는 걸 알 수 있게 한다 (#227) */}
                    {locked && (
                      <svg className="absolute -right-2.5 -top-0.5 h-3 w-3" fill="currentColor" viewBox="0 0 24 24" aria-hidden>
                        <path d="M7 10V7a5 5 0 0110 0v3h1a2 2 0 012 2v8a2 2 0 01-2 2H6a2 2 0 01-2-2v-8a2 2 0 012-2h1zm2.5 0h5V7a2.5 2.5 0 00-5 0v3z" />
                      </svg>
                    )}
                  </span>
                  <span className={`whitespace-nowrap text-[11px] leading-4 ${isActive ? 'font-bold' : 'font-medium'}`}>
                    {tab.label}
                  </span>
                  {locked && <span className="sr-only">(카카오 로그인 필요)</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

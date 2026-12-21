import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound, redirect } from 'next/navigation';
import { getAdminAccess } from '@/lib/admin/session';

export const metadata: Metadata = {
  title: '운영 대시보드',
  robots: { index: false, follow: false },
};

// 운영 대시보드 (#232) — 로그인 → users.role 확인. 관리자가 아니면 페이지가 있다는 것도 숨긴다(404)
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const { access } = await getAdminAccess();
  if (access === 'login') redirect('/api/auth/kakao?returnTo=/admin');
  if (access === 'denied') notFound();

  return (
    <div className="min-h-screen bg-[#F4F5F7] px-4 pb-12 pt-6 sm:px-6">
      <div className="mx-auto flex max-w-[1280px] flex-col gap-5">{children}</div>
    </div>
  );
}

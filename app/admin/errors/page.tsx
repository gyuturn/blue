import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import AdminHeader from '@/components/admin/AdminHeader';
import LimitedNotice from '@/components/admin/LimitedNotice';
import { DeploySection, SentrySection, StatusSection, TimelineSection } from '@/components/admin/ErrorSections';
import { SkeletonRow } from '@/components/admin/ui';
import { getAdminAccess } from '@/lib/admin/session';
import { getIncidents } from '@/lib/admin/github';
import { currentTime } from '@/lib/admin/format';

export const dynamic = 'force-dynamic';

// 탭 2 · 에러·장애 (#232). DB 장애로 권한을 확인할 수 없으면 공개 정보(헬스체크·GitHub)만 보여준다
export default async function AdminErrorsPage() {
  // layout과 따로 렌더될 수 있어(탭 이동 시 layout은 다시 그리지 않는다) 페이지에서도 권한을 다시 확인한다
  const { access, dbCode, dbHint } = await getAdminAccess();
  if (access === 'login') redirect('/api/auth/kakao?returnTo=/admin/errors');
  if (access === 'denied') notFound();
  const incidents = await getIncidents();
  const now = currentTime();
  const open = (incidents.data ?? []).filter((i) => i.state === 'open').length;
  const isAdmin = access === 'admin';

  return (
    <>
      <AdminHeader active="errors" openIncidents={open} renderedAt={now} />
      {!isAdmin && <LimitedNotice dbCode={dbCode} dbHint={dbHint} />}
      <Suspense fallback={<SkeletonRow cards={3} />}>
        <StatusSection now={now} />
      </Suspense>
      <Suspense fallback={<SkeletonRow cards={1} />}>
        <TimelineSection now={now} />
      </Suspense>
      {isAdmin && (
        <Suspense fallback={<SkeletonRow cards={3} height="h-64" />}>
          <SentrySection now={now} />
        </Suspense>
      )}
      <Suspense fallback={<SkeletonRow />}>
        <DeploySection now={now} showReleases={isAdmin} />
      </Suspense>
    </>
  );
}

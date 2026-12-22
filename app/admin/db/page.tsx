import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import AdminHeader from '@/components/admin/AdminHeader';
import { MembersSection, PopularSection, ScoresSection } from '@/components/admin/DbSections';
import IncidentBanner from '@/components/admin/IncidentBanner';
import LimitedNotice from '@/components/admin/LimitedNotice';
import { SkeletonRow } from '@/components/admin/ui';
import { getAdminAccess } from '@/lib/admin/session';
import { getIncidents } from '@/lib/admin/github';
import { currentTime } from '@/lib/admin/format';

export const dynamic = 'force-dynamic';

// 탭 3 · 회원·데이터 (#240) — 우리 DB 집계
export default async function AdminDbPage() {
  // layout과 따로 렌더될 수 있어(탭 이동 시 layout은 다시 그리지 않는다) 페이지에서도 권한을 다시 확인한다
  const { access, dbCode, dbHint } = await getAdminAccess();
  if (access === 'login') redirect('/api/auth/kakao?returnTo=/admin/db');
  if (access === 'denied') notFound();
  const incidents = await getIncidents();
  const now = currentTime();
  const open = (incidents.data ?? []).filter((i) => i.state === 'open');

  return (
    <>
      <AdminHeader active="db" openIncidents={open.length} renderedAt={now} />
      <IncidentBanner incident={open[0]} now={now} />
      {access !== 'admin' ? (
        <LimitedNotice dbCode={dbCode} dbHint={dbHint} />
      ) : (
        <>
          <Suspense fallback={<SkeletonRow cards={4} height="h-32" />}>
            <MembersSection now={now} />
          </Suspense>
          <Suspense fallback={<SkeletonRow cards={3} />}>
            <ScoresSection now={now} />
          </Suspense>
          <Suspense fallback={<SkeletonRow cards={1} height="h-64" />}>
            <PopularSection now={now} />
          </Suspense>
        </>
      )}
    </>
  );
}

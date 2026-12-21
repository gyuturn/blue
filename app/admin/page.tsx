import { Suspense } from 'react';
import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import AdminHeader from '@/components/admin/AdminHeader';
import LimitedNotice from '@/components/admin/LimitedNotice';
import { FunnelSection, InterestSection, ReplaySection, SourcesSection, TrafficSection } from '@/components/admin/OpsSections';
import { SkeletonRow } from '@/components/admin/ui';
import { getAdminAccess } from '@/lib/admin/session';
import { getIncidents } from '@/lib/admin/github';
import { currentTime, formatDuration } from '@/lib/admin/format';
import { parseRange } from '@/lib/admin/shape';

export const dynamic = 'force-dynamic';

// 탭 1 · 운영 현황 (#232)
export default async function AdminOpsPage({ searchParams }: { searchParams: Promise<{ range?: string | string[] }> }) {
  // layout과 따로 렌더될 수 있어(탭 이동 시 layout은 다시 그리지 않는다) 페이지에서도 권한을 다시 확인한다
  const { access, dbCode, dbHint } = await getAdminAccess();
  if (access === 'login') redirect('/api/auth/kakao?returnTo=/admin');
  if (access === 'denied') notFound();
  const [params, incidents] = await Promise.all([searchParams, getIncidents()]);
  const range = parseRange(params.range);
  const now = currentTime();
  const open = (incidents.data ?? []).filter((i) => i.state === 'open');

  return (
    <>
      <AdminHeader active="ops" range={access === 'admin' ? range : undefined} openIncidents={open.length} renderedAt={now} />
      {open[0] && (
        <Link
          href="/admin/errors"
          className="flex items-center justify-between gap-3 rounded-xl border border-orange-300 bg-orange-50 px-4 py-3 text-sm text-gray-900"
        >
          <span>
            <b className="text-orange-800">● 장애 진행 중</b> · #{open[0].number} {formatDuration((now - Date.parse(open[0].createdAt)) / 60_000)}째 — 에러·장애
            탭에서 보기
          </span>
          <span aria-hidden="true" className="font-bold text-orange-800">
            →
          </span>
        </Link>
      )}
      {access !== 'admin' ? (
        <LimitedNotice dbCode={dbCode} dbHint={dbHint} />
      ) : (
        <>
          <Suspense fallback={<SkeletonRow cards={3} height="h-32" />}>
            <TrafficSection range={range} now={now} />
          </Suspense>
          <Suspense fallback={<SkeletonRow />}>
            <FunnelSection range={range} now={now} />
          </Suspense>
          <Suspense fallback={<SkeletonRow cards={3} />}>
            <SourcesSection range={range} now={now} />
          </Suspense>
          <Suspense fallback={<SkeletonRow />}>
            <InterestSection range={range} now={now} />
          </Suspense>
          <Suspense fallback={<SkeletonRow cards={1} />}>
            <ReplaySection now={now} />
          </Suspense>
        </>
      )}
    </>
  );
}

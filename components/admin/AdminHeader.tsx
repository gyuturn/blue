import Link from 'next/link';
import type { Range } from '@/lib/admin/shape';
import AutoRefresh from './AutoRefresh';

export default function AdminHeader({
  active,
  range,
  openIncidents,
  renderedAt,
}: {
  active: 'ops' | 'errors' | 'db';
  range?: Range;
  openIncidents: number;
  renderedAt: number;
}) {
  const tab = (on: boolean) =>
    `inline-flex min-h-11 items-center gap-2 rounded-lg px-4 text-[15px] font-bold ${
      on ? 'bg-gray-900 text-white' : 'border border-gray-300 bg-white text-gray-900 hover:bg-gray-50'
    }`;
  const toggle = (on: boolean) =>
    `inline-flex min-h-10 items-center px-3.5 text-[13px] ${on ? 'bg-gray-900 text-white' : 'bg-white text-gray-900 hover:bg-gray-50'}`;

  return (
    <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="text-[22px] font-bold text-gray-900">청약 메이트 운영</h1>
        <nav aria-label="대시보드 탭" className="flex flex-wrap gap-2">
          <Link href="/admin" className={tab(active === 'ops')} aria-current={active === 'ops' ? 'page' : undefined}>
            운영 현황
          </Link>
          <Link href="/admin/errors" className={tab(active === 'errors')} aria-current={active === 'errors' ? 'page' : undefined}>
            에러·장애
            {openIncidents > 0 && (
              <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs text-white" aria-label={`열린 장애 ${openIncidents}건`}>
                {openIncidents}
              </span>
            )}
          </Link>
          <Link href="/admin/db" className={tab(active === 'db')} aria-current={active === 'db' ? 'page' : undefined}>
            회원·데이터
          </Link>
        </nav>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        {range && (
          <div className="flex overflow-hidden rounded-lg border border-gray-300" role="group" aria-label="기간">
            <Link href="/admin?range=24h" className={toggle(range === '24h')} aria-current={range === '24h' ? 'true' : undefined}>
              24시간
            </Link>
            <Link href="/admin?range=7d" className={toggle(range === '7d')} aria-current={range === '7d' ? 'true' : undefined}>
              7일
            </Link>
          </div>
        )}
        <AutoRefresh renderedAt={renderedAt} />
      </div>
    </header>
  );
}

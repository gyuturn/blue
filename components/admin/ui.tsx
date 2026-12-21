import type { ReactNode } from 'react';
import { SOURCE_ERROR_TEXT, type SourceResult } from '@/lib/admin/result';
import { timeAgo } from '@/lib/admin/format';
import { Sparkline } from './charts';

export function Card({ children, className = '', tone }: { children: ReactNode; className?: string; tone?: 'bad' | 'warn' }) {
  const border = tone === 'bad' ? 'border-red-300' : tone === 'warn' ? 'border-orange-300' : 'border-gray-200';
  return (
    <div className={`flex min-w-0 flex-col gap-3 rounded-xl border bg-white px-5 py-4 ${border} ${className}`}>{children}</div>
  );
}

export function CardHead({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-sm font-bold text-gray-900">{title}</h3>
        {sub && <p className="text-xs text-gray-600">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function Section({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3.5">
      <div className="mt-2 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <h2 className="text-lg font-bold text-gray-900">{title}</h2>
        {sub && <span className="text-xs text-gray-600">{sub}</span>}
      </div>
      {children}
    </section>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-3.5">{children}</div>;
}

export function Note({ tone = 'warn', children }: { tone?: 'warn' | 'bad' | 'info'; children: ReactNode }) {
  const cls =
    tone === 'bad' ? 'bg-red-50 text-red-800' : tone === 'info' ? 'bg-gray-100 text-gray-700' : 'bg-orange-50 text-orange-800';
  return <p className={`rounded-md px-2.5 py-2 text-xs ${cls}`}>{children}</p>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-gray-600">{children}</p>;
}

/**
 * 출처 상태 안내. 데이터를 쓸 수 없으면(미설정·실패) 안내 카드를 돌려주고,
 * 마지막 정상값을 쓰는 중이면 위에 경고 한 줄을 붙인다.
 */
export function SourceGate<T>({
  result,
  source,
  envName,
  now,
  children,
}: {
  result: SourceResult<T>;
  source: string;
  envName?: string;
  now: number;
  children: (data: T) => ReactNode;
}) {
  if (!result.ok || result.data === null) {
    const code = result.error?.code ?? 'upstream';
    if (code === 'not_configured') {
      return (
        <div className="flex flex-col gap-1 rounded-lg border border-dashed border-gray-300 px-3 py-3">
          <p className="text-sm text-gray-800">{source} 키가 등록되지 않았어요</p>
          {envName && <p className="font-mono text-xs text-gray-600">{envName}</p>}
        </div>
      );
    }
    return (
      <Note tone="bad">
        {source}: {SOURCE_ERROR_TEXT[code]}
      </Note>
    );
  }
  return (
    <>
      {result.stale && result.error && (
        <Note>
          {source} {SOURCE_ERROR_TEXT[result.error.code]} — {timeAgo(result.fetchedAt, now)} 데이터를 보여주고 있어요
        </Note>
      )}
      <div className={result.stale ? 'opacity-60' : ''}>{children(result.data)}</div>
    </>
  );
}

export function Kpi({
  label,
  value,
  sub,
  series,
  color,
  valueClass = 'text-gray-900',
}: {
  label: string;
  value: string;
  sub?: string;
  series?: number[];
  color?: string;
  valueClass?: string;
}) {
  return (
    <Card className="flex-[1_1_180px] gap-1.5">
      <span className="text-[13px] text-gray-600">{label}</span>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className={`text-2xl font-bold tabular-nums ${valueClass}`}>{value}</p>
          {sub && <p className="mt-0.5 text-xs text-gray-600">{sub}</p>}
        </div>
        {series && <Sparkline values={series} color={color} label={`${label} 최근 7일`} />}
      </div>
    </Card>
  );
}

export function Pill({ tone, children }: { tone: 'ok' | 'bad' | 'warn' | 'gray'; children: ReactNode }) {
  const cls = {
    ok: 'bg-green-100 text-green-800',
    bad: 'bg-red-100 text-red-800',
    warn: 'bg-orange-100 text-orange-800',
    gray: 'bg-gray-100 text-gray-700',
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${cls}`}>{children}</span>;
}

export function SkeletonRow({ cards = 2, height = 'h-48' }: { cards?: number; height?: string }) {
  return (
    <Row>
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className={`flex-[1_1_300px] animate-pulse rounded-xl border border-gray-200 bg-white p-5 ${height}`}>
          <div className="mb-3 h-3 w-1/3 rounded bg-gray-200" />
          <div className="mb-2 h-3 w-3/4 rounded bg-gray-100" />
          <div className="h-3 w-1/2 rounded bg-gray-100" />
        </div>
      ))}
    </Row>
  );
}

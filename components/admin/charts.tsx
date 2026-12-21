// 운영 대시보드(#232) 그래프 — 서버에서 그리는 SVG/HTML. 값은 <title>(마우스 오버)로 보여준다.
import { REGION_TILES } from '@/lib/admin/shape';
import { formatKst } from '@/lib/admin/format';
import type { DayStatus, Interval } from '@/lib/admin/uptime';

export const C = {
  blue: '#257de0',
  orange: '#f47230',
  aqua: '#00b894',
  other: '#B8BEC6',
  grid: '#E5E7EB',
  ink: '#111827',
  ink2: '#4B5563',
  ok: '#15803D',
  okFill: '#22C55E',
  bad: '#B91C1C',
  badFill: '#DC2626',
  warn: '#C2410C',
  none: '#F3F4F6',
};

// 순차 팔레트 (적음 → 많음). 4번째부터는 흰 글씨
const SEQ = ['#EAF2FC', '#C9DDF7', '#9CC1F0', '#2F6FC4', '#1F5AA6', '#17447F'];
const HATCH = 'repeating-linear-gradient(45deg,#D1D5DB 0 3px,#F3F4F6 3px 6px)';

function seqIndex(value: number, max: number): number {
  if (max <= 0 || value <= 0) return 0;
  return Math.min(SEQ.length - 1, Math.ceil((value / max) * (SEQ.length - 1)));
}

export function Sparkline({ values, color = C.blue, label }: { values: number[]; color?: string; label: string }) {
  if (values.length < 2) return null;
  const w = 120;
  const h = 32;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [2 + (i * (w - 4)) / (values.length - 1), h - 3 - ((v - min) / span) * (h - 6)]);
  const [lx, ly] = pts[pts.length - 1];
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
      <polyline
        points={pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={lx} cy={ly} r={3} fill={color} />
    </svg>
  );
}

/** 오늘(실선) vs 어제(점선) 24시간 */
export function CompareLine({ today, yesterday, currentHour }: { today: number[]; yesterday: number[]; currentHour: number }) {
  const W = 640;
  const H = 230;
  const L = 36;
  const R = 56;
  const T = 18;
  const B = 28;
  const shown = today.slice(0, currentHour + 1);
  const max = Math.max(4, ...shown, ...yesterday);
  const step = Math.max(1, Math.ceil(max / 3));
  const top = step * 3;
  const X = (i: number) => L + (i * (W - L - R)) / 23;
  const Y = (v: number) => T + (1 - v / top) * (H - T - B);
  const line = (vals: number[]) => vals.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  const last = shown.length - 1;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="시간대별 방문자, 오늘과 어제">
      {[0, step, step * 2, top].map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke={C.grid} />
          <text x={L - 8} y={Y(v) + 4} textAnchor="end" fontSize={11} fill={C.ink2}>
            {v}
          </text>
        </g>
      ))}
      {[0, 6, 12, 18, 23].map((i) => (
        <text key={i} x={X(i)} y={H - 8} textAnchor="middle" fontSize={11} fill={C.ink2}>
          {i}시
        </text>
      ))}
      <polyline points={line(yesterday)} fill="none" stroke="#9CA3AF" strokeWidth={2} strokeDasharray="5 4" />
      {last >= 1 && (
        <polygon
          points={`${X(0)},${Y(0)} ${line(shown)} ${X(last)},${Y(0)}`}
          fill={C.blue}
          fillOpacity={0.1}
        />
      )}
      <polyline points={line(shown)} fill="none" stroke={C.blue} strokeWidth={2} strokeLinejoin="round" />
      {yesterday.map((v, i) => (
        <circle key={i} cx={X(i)} cy={Y(shown[i] ?? v)} r={8} fill="transparent">
          <title>{`${i}시 · 오늘 ${shown[i] ?? '—'}명 · 어제 ${v}명`}</title>
        </circle>
      ))}
      {last >= 0 && (
        <>
          <circle cx={X(last)} cy={Y(shown[last])} r={4} fill={C.blue} />
          <text x={X(last) + 8} y={Y(shown[last]) - 4} fontSize={12} fontWeight={700} fill={C.ink}>
            오늘
          </text>
        </>
      )}
      <text x={X(23) + 6} y={Y(yesterday[23]) + 14} fontSize={12} fill={C.ink2}>
        어제
      </text>
    </svg>
  );
}

const DAYS = ['월', '화', '수', '목', '금', '토', '일'];

export function Heatmap({ cells }: { cells: number[][] }) {
  const max = Math.max(0, ...cells.flat());
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto">
        <div className="flex min-w-[420px] flex-col gap-0.5">
          {cells.map((row, d) => (
            <div key={d} className="grid items-center gap-0.5" style={{ gridTemplateColumns: '28px repeat(24, minmax(0, 1fr))' }}>
              <span className="text-[11px] text-gray-600">{DAYS[d]}</span>
              {row.map((v, h) => (
                <div
                  key={h}
                  title={`${DAYS[d]} ${h}시 · 평균 ${v}세션`}
                  className="h-[18px] rounded-[3px]"
                  style={{ background: SEQ[seqIndex(v, max)] }}
                />
              ))}
            </div>
          ))}
          <div className="grid gap-0.5" style={{ gridTemplateColumns: '28px repeat(24, minmax(0, 1fr))' }}>
            <span />
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} className="text-[10px] text-gray-600">
                {h % 6 === 0 ? h : ''}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-1.5 text-[11px] text-gray-600">
        적음
        {SEQ.map((c) => (
          <span key={c} className="h-2.5 w-[18px] rounded-sm" style={{ background: c }} />
        ))}
        많음
      </div>
    </div>
  );
}

const DONUT_COLORS = [C.blue, C.orange, C.aqua];

export function Donut({ items, label }: { items: { name: string; value: number }[]; label: string }) {
  const total = items.reduce((s, i) => s + i.value, 0);
  const r = 52;
  const circ = 2 * Math.PI * r;
  const parts = items.map((item, idx) => {
    const color = item.name === '기타' ? C.other : DONUT_COLORS[idx] ?? C.other;
    const pct = total > 0 ? (item.value / total) * 100 : 0;
    const seg = (circ * pct) / 100;
    const before = items.slice(0, idx).reduce((s, i) => s + i.value, 0);
    const offset = total > 0 ? (circ * before) / total : 0;
    return { ...item, color, pct, seg, offset };
  });
  return (
    <div className="flex flex-wrap items-center gap-4">
      <svg width={140} height={140} viewBox="0 0 140 140" role="img" aria-label={label}>
        <circle cx={70} cy={70} r={r} fill="none" stroke={C.none} strokeWidth={18} />
        <g transform="rotate(-90 70 70)">
          {parts.map((p) => (
            <circle
              key={p.name}
              cx={70}
              cy={70}
              r={r}
              fill="none"
              stroke={p.color}
              strokeWidth={18}
              strokeDasharray={`${Math.max(p.seg - 2, 0.5).toFixed(1)} ${circ.toFixed(1)}`}
              strokeDashoffset={(-p.offset).toFixed(1)}
            >
              <title>{`${p.name} ${Math.round(p.pct)}% (${p.value})`}</title>
            </circle>
          ))}
        </g>
      </svg>
      <div className="flex min-w-[150px] flex-1 flex-col gap-2">
        {parts.map((p) => (
          <div key={p.name} className="flex items-center gap-2 text-[13px]">
            <span className="h-2.5 w-2.5 flex-none rounded-sm" style={{ background: p.color }} />
            <span className="flex-1">{p.name}</span>
            <b>{Math.round(p.pct)}%</b>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HBars({ items, mono = false, highlight }: { items: { name: string; value: number }[]; mono?: boolean; highlight?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="flex flex-col gap-2.5">
      {items.map((i) => (
        <div key={i.name} className="flex items-center gap-2.5 text-[13px]">
          <span className={`w-36 flex-none truncate ${mono ? 'font-mono text-xs' : ''}`} title={i.name}>
            {i.name}
          </span>
          <div className="h-3.5 flex-1 rounded bg-gray-100">
            <div
              title={`${i.name} ${i.value}`}
              className="h-3.5 rounded"
              style={{ width: `${(i.value / max) * 100}%`, background: i.name === highlight ? C.orange : C.blue }}
            />
          </div>
          <span className="w-12 text-right tabular-nums">{i.value.toLocaleString('ko-KR')}</span>
        </div>
      ))}
    </div>
  );
}

export function VBars({ items, highlightIndex, height = 150 }: { items: { label: string; value: number }[]; highlightIndex?: number; height?: number }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-end gap-1.5 border-b border-gray-200" style={{ height }}>
        {items.map((i, idx) => (
          <div key={i.label} title={`${i.label} · ${i.value}`} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span className="text-[11px] tabular-nums text-gray-900">{i.value}</span>
            <div
              className="w-full rounded-t"
              style={{ height: `${(i.value / max) * 85}%`, background: idx === highlightIndex ? C.orange : C.blue }}
            />
          </div>
        ))}
      </div>
      <div className="flex gap-1.5">
        {items.map((i, idx) => (
          <span
            key={i.label}
            className={`flex-1 text-center text-[11px] ${idx === highlightIndex ? 'font-bold text-orange-700' : 'text-gray-600'}`}
          >
            {i.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function TileMap({ byRegion }: { byRegion: Record<string, number> }) {
  const max = Math.max(0, ...Object.values(byRegion));
  return (
    <div className="grid w-full max-w-[300px] grid-cols-4 gap-1.5">
      {REGION_TILES.flat().map((name, i) => {
        if (!name) return <div key={`empty-${i}`} />;
        const value = byRegion[name] ?? 0;
        const idx = seqIndex(value, max);
        return (
          <div
            key={name}
            title={`${name} ${value}회`}
            className="flex aspect-square flex-col items-center justify-center gap-0.5 rounded-lg"
            style={{ background: SEQ[idx], color: idx >= 3 ? '#fff' : C.ink }}
          >
            <span className="text-xs font-bold">{name}</span>
            <span className="text-[11px] tabular-nums">{value}</span>
          </div>
        );
      })}
    </div>
  );
}

export function MiniBars({ values, label }: { values: number[]; label: string }) {
  if (values.length === 0) return <span className="text-xs text-gray-500">—</span>;
  const max = Math.max(1, ...values);
  const w = 4;
  const width = values.length * (w + 1);
  return (
    <svg width={width} height={24} viewBox={`0 0 ${width} 24`} role="img" aria-label={label}>
      {values.map((v, i) => (
        <rect key={i} x={i * (w + 1)} y={24 - (v / max) * 22} width={w} height={(v / max) * 22} rx={1} fill={C.blue}>
          <title>{`${values.length - i}시간 전 · ${v}건`}</title>
        </rect>
      ))}
    </svg>
  );
}

export function DayStrip({ days }: { days: DayStatus[] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-[3px]">
        {days.map((d) => (
          <div
            key={d.start}
            title={`${d.label} · ${d.state === 'none' ? '감시 전' : d.state === 'down' ? `장애 ${d.downMinutes}분` : '정상'}`}
            className="h-9 flex-1 rounded-[3px]"
            style={{ background: d.state === 'none' ? HATCH : d.state === 'down' ? '#EF4444' : C.okFill }}
          />
        ))}
      </div>
      <div className="flex justify-between text-[11px] text-gray-600">
        <span>{days[0]?.label}</span>
        <span>오늘</span>
      </div>
      <div className="flex flex-wrap gap-3.5 text-xs text-gray-600">
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: C.okFill }} /> 정상
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-red-500" /> 장애
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: HATCH }} /> 감시 전 (데이터 없음)
        </span>
      </div>
    </div>
  );
}

export interface TimelinePoint {
  t: number;
  ok: boolean | null;
  label: string;
}

/** 최근 7일: 장애 막대 · 감시 실행 점 · 배포 표시를 한 시간축에 */
export function Timeline({
  now,
  incidents,
  runs,
  deploys,
  monitorStart,
  maxGap,
}: {
  now: number;
  incidents: (Interval & { label: string })[];
  runs: TimelinePoint[];
  deploys: TimelinePoint[];
  monitorStart: number | null;
  maxGap: (Interval & { label: string }) | null;
}) {
  const W = 1200;
  const H = 236;
  const L = 130;
  const R = 20;
  const start = now - 7 * 86_400_000;
  const X = (t: number) => L + (Math.max(0, Math.min(t, now) - start) / (now - start)) * (W - L - R);
  const rowY = { inc: 50, mon: 112, dep: 174 };
  const dayLines: number[] = [];
  const KST = 9 * 3_600_000;
  for (let d = Math.ceil((start + KST) / 86_400_000) * 86_400_000 - KST; d < now; d += 86_400_000) dayLines.push(d);

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full min-w-[760px]" role="img" aria-label="최근 7일 장애, 감시 실행, 배포 타임라인">
        {dayLines.map((d) => (
          <g key={d}>
            <line x1={X(d)} x2={X(d)} y1={20} y2={H - 26} stroke={C.grid} />
            <text x={X(d) + 4} y={H - 8} fontSize={12} fill={C.ink2}>
              {formatKst(d).split(' ')[0]}
            </text>
          </g>
        ))}
        {(
          [
            ['inc', '장애', 'uptime-alert'],
            ['mon', '감시 실행', 'uptime.yml'],
            ['dep', '배포', 'cd.yml'],
          ] as const
        ).map(([key, label, sub]) => (
          <g key={key}>
            <text x={0} y={rowY[key] - 2} fontSize={13} fontWeight={700} fill={C.ink}>
              {label}
            </text>
            <text x={0} y={rowY[key] + 14} fontSize={11} fill={C.ink2}>
              {sub}
            </text>
          </g>
        ))}
        {monitorStart !== null && monitorStart > start && (
          <g>
            <rect x={L} y={rowY.mon - 14} width={X(monitorStart) - L} height={28} fill={C.none} />
            <text x={(L + X(monitorStart)) / 2} y={rowY.mon + 4} textAnchor="middle" fontSize={11} fill={C.ink2}>
              감시 시작 전
            </text>
          </g>
        )}
        {incidents
          .filter((i) => i.end > start)
          .map((i) => {
            const x0 = X(i.start);
            const width = Math.max(4, X(i.end) - x0);
            return (
              <g key={i.start}>
                <rect x={x0} y={rowY.inc - 14} width={width} height={28} rx={4} fill={C.badFill}>
                  <title>{i.label}</title>
                </rect>
                {width > 160 && (
                  <text x={x0 + 10} y={rowY.inc + 5} fontSize={12} fontWeight={700} fill="#fff">
                    {i.label}
                  </text>
                )}
              </g>
            );
          })}
        {maxGap && maxGap.end > start && (
          <g>
            <line x1={X(maxGap.start)} x2={X(maxGap.end)} y1={rowY.mon - 20} y2={rowY.mon - 20} stroke={C.warn} strokeWidth={2} />
            <text x={(X(maxGap.start) + X(maxGap.end)) / 2} y={rowY.mon - 26} textAnchor="middle" fontSize={11} fill={C.warn}>
              {maxGap.label}
            </text>
          </g>
        )}
        {runs
          .filter((r) => r.t >= start)
          .map((r) => (
            <circle
              key={r.t}
              cx={X(r.t)}
              cy={rowY.mon}
              r={6}
              fill={r.ok === null ? '#9CA3AF' : r.ok ? C.okFill : C.badFill}
              stroke="#fff"
              strokeWidth={2}
            >
              <title>{r.label}</title>
            </circle>
          ))}
        {deploys
          .filter((d) => d.t >= start)
          .map((d) => (
            <rect key={d.t} x={X(d.t) - 2} y={rowY.dep - 12} width={4} height={24} rx={2} fill={d.ok === false ? C.badFill : C.ok}>
              <title>{d.label}</title>
            </rect>
          ))}
        <line x1={X(now)} x2={X(now)} y1={20} y2={H - 26} stroke={C.ink} strokeDasharray="3 3" />
        <text x={X(now) - 4} y={14} textAnchor="end" fontSize={11} fill={C.ink}>
          지금 {formatKst(now).split(' ')[1]}
        </text>
      </svg>
    </div>
  );
}

/** 최근 7일 에러 수(6시간 단위) + 배포 시점 점선 */
export function ErrorTrend({ points, now, deploys }: { points: { t: number; n: number }[]; now: number; deploys: TimelinePoint[] }) {
  const W = 1200;
  const H = 230;
  const L = 40;
  const R = 20;
  const T = 24;
  const B = 30;
  const BUCKET = 6 * 3_600_000;
  const start = now - 7 * 86_400_000;
  const n = Math.ceil((now - start) / BUCKET);
  const buckets = Array<number>(n).fill(0);
  for (const p of points) {
    const i = Math.floor((p.t - start) / BUCKET);
    if (i >= 0 && i < n) buckets[i] += p.n;
  }
  const max = Math.max(4, ...buckets);
  const step = Math.ceil(max / 2);
  const top = step * 2;
  const X = (t: number) => L + ((t - start) / (now - start)) * (W - L - R);
  const Y = (v: number) => T + (1 - v / top) * (H - T - B);
  const bw = (W - L - R) / n;
  const KST = 9 * 3_600_000;
  const dayLines: number[] = [];
  for (let d = Math.ceil((start + KST) / 86_400_000) * 86_400_000 - KST; d < now; d += 86_400_000) dayLines.push(d);
  // 같은 자리에 몰린 배포는 하나만 그린다
  const marks: TimelinePoint[] = [];
  for (const d of [...deploys].filter((d) => d.t >= start).sort((a, b) => a.t - b.t)) {
    if (!marks.length || X(d.t) - X(marks[marks.length - 1].t) > 10) marks.push(d);
  }
  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full min-w-[760px]" role="img" aria-label="최근 7일 에러 발생 추이와 배포 시점">
        {[0, step, top].map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke={C.grid} />
            <text x={L - 8} y={Y(v) + 4} textAnchor="end" fontSize={11} fill={C.ink2}>
              {v}
            </text>
          </g>
        ))}
        {buckets.map((v, i) =>
          v > 0 ? (
            <rect key={i} x={L + i * bw + 2} y={Y(v)} width={Math.max(1, bw - 4)} height={Y(0) - Y(v)} rx={3} fill={C.blue}>
              <title>{`${formatKst(start + i * BUCKET)}부터 6시간 · 에러 ${v}건`}</title>
            </rect>
          ) : null,
        )}
        {marks.map((d) => (
          <g key={d.t}>
            <line x1={X(d.t)} x2={X(d.t)} y1={T - 6} y2={Y(0)} stroke={C.ok} strokeWidth={1.5} strokeDasharray="4 3">
              <title>{d.label}</title>
            </line>
            <path d={`M${X(d.t) - 5} ${T - 14} L${X(d.t) + 5} ${T - 14} L${X(d.t)} ${T - 6} Z`} fill={C.ok} />
          </g>
        ))}
        {dayLines.map((d) => (
          <text key={d} x={X(d)} y={H - 8} textAnchor="middle" fontSize={11} fill={C.ink2}>
            {formatKst(d).split(' ')[0]}
          </text>
        ))}
      </svg>
    </div>
  );
}

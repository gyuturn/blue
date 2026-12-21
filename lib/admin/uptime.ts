// 가동률 계산 (#232) — uptime-alert 이슈가 열려 있던 구간을 다운타임으로 본다.
// 재오픈 이력은 반영하지 않는 근사값이다 (docs/technical/issue-232-admin-dashboard.md).

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const KST_OFFSET = 9 * HOUR;

export interface Interval {
  start: number;
  end: number;
}

export interface IncidentTimes {
  createdAt: string;
  closedAt: string | null;
}

export function incidentIntervals(incidents: IncidentTimes[], now: number): Interval[] {
  return incidents
    .map((i) => ({ start: Date.parse(i.createdAt), end: i.closedAt ? Date.parse(i.closedAt) : now }))
    .filter((i) => Number.isFinite(i.start) && Number.isFinite(i.end) && i.end > i.start)
    .sort((a, b) => a.start - b.start);
}

export function overlapMs(a: Interval, b: Interval): number {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
}

/** 겹치는 구간을 합친다 (이슈가 동시에 둘 열려 있어도 두 번 세지 않게) */
export function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const cur of sorted) {
    const last = out[out.length - 1];
    if (last && cur.start <= last.end) last.end = Math.max(last.end, cur.end);
    else out.push({ ...cur });
  }
  return out;
}

export function downtimeMs(intervals: Interval[], window: Interval): number {
  return mergeIntervals(intervals).reduce((sum, i) => sum + overlapMs(i, window), 0);
}

/**
 * 창(windowMs) 안의 가동률(%). 감시 시작 전은 빼고 계산한다.
 * 감시한 시간이 없으면 null.
 */
export function uptimePercent(intervals: Interval[], now: number, windowMs: number, monitorStart: number | null): number | null {
  if (monitorStart === null) return null;
  const window = { start: Math.max(now - windowMs, monitorStart), end: now };
  const total = window.end - window.start;
  if (total <= 0) return null;
  return Math.max(0, 100 * (1 - downtimeMs(intervals, window) / total));
}

/** 한국 시간 기준 그 날 0시 (UTC ms) */
export function kstDayStart(t: number): number {
  return Math.floor((t + KST_OFFSET) / DAY) * DAY - KST_OFFSET;
}

export type DayState = 'none' | 'up' | 'down';

export interface DayStatus {
  start: number;
  label: string; // M/D
  state: DayState;
  downMinutes: number;
}

export function dailyStatus(intervals: Interval[], now: number, monitorStart: number | null, days = 30): DayStatus[] {
  const today = kstDayStart(now);
  const out: DayStatus[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const start = today - i * DAY;
    const end = Math.min(start + DAY, now);
    const kst = new Date(start + KST_OFFSET);
    const label = `${kst.getUTCMonth() + 1}/${kst.getUTCDate()}`;
    if (monitorStart === null || end <= monitorStart) {
      out.push({ start, label, state: 'none', downMinutes: 0 });
      continue;
    }
    const down = downtimeMs(intervals, { start: Math.max(start, monitorStart), end });
    out.push({ start, label, state: down > 0 ? 'down' : 'up', downMinutes: Math.round(down / 60_000) });
  }
  return out;
}

export interface GapStats {
  count: number;
  medianMinutes: number | null;
  maxMinutes: number | null;
  maxGap: Interval | null;
  last: number | null;
}

/** 감시 실행 시각 사이 간격 */
export function runGaps(times: number[]): GapStats {
  const sorted = times.filter(Number.isFinite).sort((a, b) => a - b);
  if (sorted.length === 0) return { count: 0, medianMinutes: null, maxMinutes: null, maxGap: null, last: null };
  const gaps: { ms: number; gap: Interval }[] = [];
  for (let i = 1; i < sorted.length; i++) {
    gaps.push({ ms: sorted[i] - sorted[i - 1], gap: { start: sorted[i - 1], end: sorted[i] } });
  }
  const last = sorted[sorted.length - 1];
  if (gaps.length === 0) return { count: 1, medianMinutes: null, maxMinutes: null, maxGap: null, last };
  const byLen = [...gaps].sort((a, b) => a.ms - b.ms);
  const median = byLen[Math.floor(byLen.length / 2)].ms;
  const max = byLen[byLen.length - 1];
  return {
    count: sorted.length,
    medianMinutes: Math.round(median / 60_000),
    maxMinutes: Math.round(max.ms / 60_000),
    maxGap: max.gap,
    last,
  };
}

/** 마지막 감시 실행이 이보다 오래되면 "감시가 멈췄을 수 있어요" */
export const MONITOR_STALE_MS = 6 * HOUR;

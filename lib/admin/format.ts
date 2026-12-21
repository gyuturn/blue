// 운영 대시보드(#232) 표시용 포맷 — 모든 시각은 한국 시간

const KST_OFFSET = 9 * 3_600_000;

function kst(t: number): Date {
  return new Date(t + KST_OFFSET);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 12/21 08:19 */
export function formatKst(t: number | string | null | undefined): string {
  const ms = typeof t === 'string' ? Date.parse(t) : t;
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  const d = kst(ms);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** 3분 전 · 2시간 전 · 3일 전 */
export function timeAgo(t: number | string | null | undefined, now: number): string {
  const ms = typeof t === 'string' ? Date.parse(t) : t;
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  const diff = Math.max(0, now - ms);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return '방금';
  if (min < 60) return `${min}분 전`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours}시간 전`;
  return `${Math.floor(hours / 24)}일 전`;
}

/** 2일 7시간 · 3시간 9분 · 12분 */
export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return '—';
  const m = Math.max(0, Math.round(minutes));
  const days = Math.floor(m / 1440);
  const hours = Math.floor((m % 1440) / 60);
  const mins = m % 60;
  if (days > 0) return `${days}일 ${hours}시간`;
  if (hours > 0) return `${hours}시간 ${mins}분`;
  return `${mins}분`;
}

/** 2분 41초 */
export function formatSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—';
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}분 ${pad(s % 60)}초` : `${s}초`;
}

export function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return Math.round(n).toLocaleString('ko-KR');
}

/** ▲ 8% / ▼ 3% / — 0% */
export function formatChange(pct: number | null): string {
  if (pct === null) return '이전 기간 데이터 없음';
  const r = Math.round(pct);
  if (r === 0) return '— 0%';
  return `${r > 0 ? '▲' : '▼'} ${Math.abs(r)}%`;
}

/** 서버 컴포넌트 렌더 기준 시각 (요청마다 한 번) */
export function currentTime(): number {
  return Date.now();
}

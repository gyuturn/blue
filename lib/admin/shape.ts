// 운영 대시보드(#232) 분석 데이터 가공 — 순수 함수만 둔다 (node --test로 직접 테스트)

export type Range = '24h' | '7d';

export function parseRange(value: string | string[] | undefined): Range {
  return value === '7d' ? '7d' : '24h';
}

export function rangeHours(range: Range): number {
  return range === '7d' ? 24 * 7 : 24;
}

/** 이전 기간 대비 변화율(%). 이전 값이 0이면 null */
export function pctChange(cur: number, prev: number): number | null {
  if (!Number.isFinite(cur) || !Number.isFinite(prev) || prev === 0) return null;
  return ((cur - prev) / prev) * 100;
}

export function toNumber(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

// ---- 경로 ----

/** 쿼리·끝 슬래시를 떼고 동적 경로는 묶는다 */
export function normalizePath(raw: unknown): string {
  let path = typeof raw === 'string' && raw ? raw : '/';
  path = path.split('?')[0].split('#')[0];
  if (path.length > 1) path = path.replace(/\/+$/, '');
  if (/^\/announcements\/[^/]+$/.test(path)) return '/announcements/[id]';
  return path || '/';
}

export interface Counted {
  name: string;
  value: number;
}

/** 같은 이름끼리 더한 뒤 큰 순서로 */
export function sumByName(items: Counted[]): Counted[] {
  const map = new Map<string, number>();
  for (const { name, value } of items) map.set(name, (map.get(name) ?? 0) + value);
  return [...map.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}

/** 상위 n개 + 나머지는 '기타' */
export function topWithOther(items: Counted[], n: number, otherName = '기타'): Counted[] {
  const sorted = sumByName(items);
  const head = sorted.filter((i) => i.name !== otherName).slice(0, n);
  const rest = sorted.filter((i) => !head.includes(i)).reduce((s, i) => s + i.value, 0);
  return rest > 0 ? [...head, { name: otherName, value: rest }] : head;
}

// ---- 유입 경로 · 기기 ----

export function referrerCategory(domain: unknown): string {
  const d = typeof domain === 'string' ? domain.toLowerCase() : '';
  if (!d || d === '$direct') return '직접 방문';
  if (d.includes('kakao')) return '카카오';
  if (/(google|naver|daum|bing|yahoo|zum)\./.test(d)) return '검색';
  if (/(instagram|facebook|threads|twitter|x\.com|youtube|t\.co)/.test(d)) return 'SNS';
  return '기타';
}

export function deviceLabel(type: unknown): string {
  if (type === 'Mobile') return '모바일';
  if (type === 'Desktop') return '데스크톱';
  if (type === 'Tablet') return '태블릿';
  return '기타';
}

// ---- 점수대 ----

export const SCORE_RANGES = ['0-9', '10-19', '20-29', '30-39', '40-49', '50-59', '60-69', '70-79', '80-84'] as const;

/** 없는 구간은 0으로 채우고 고정 순서로 */
export function fillScoreRanges(rows: { range: unknown; views: unknown; sessions: unknown }[]) {
  return SCORE_RANGES.map((range) => {
    const row = rows.find((r) => r.range === range);
    return { range, views: toNumber(row?.views), sessions: toNumber(row?.sessions) };
  });
}

// ---- 계산기 단계 ----

export const CALC_STEPS = [
  { key: 'calculator_started', label: '시작' },
  { key: 'home', label: '집' },
  { key: 'marriage', label: '결혼' },
  { key: 'family', label: '가족' },
  { key: 'subscription_account', label: '통장' },
  { key: 'region', label: '사는 곳' },
  { key: 'children', label: '자녀' },
  { key: 'result_viewed', label: '결과' },
] as const;

export interface StepCount {
  key: string;
  label: string;
  value: number;
}

/** rows: [event, step, sessions] */
export function buildCalcSteps(rows: { event: unknown; step: unknown; sessions: unknown }[]): StepCount[] {
  return CALC_STEPS.map(({ key, label }) => {
    const row = rows.find((r) =>
      key === 'calculator_started' || key === 'result_viewed'
        ? r.event === key
        : r.event === 'calculator_step_completed' && r.step === key,
    );
    return { key, label, value: toNumber(row?.sessions) };
  });
}

/** 바로 앞 단계 대비 가장 많이 줄어든 단계 (없으면 null) */
export function biggestDrop(steps: StepCount[]): { index: number; ratio: number } | null {
  let best: { index: number; ratio: number } | null = null;
  for (let i = 1; i < steps.length; i++) {
    const prev = steps[i - 1].value;
    if (prev <= 0) continue;
    const ratio = (prev - steps[i].value) / prev;
    if (ratio > 0 && (!best || ratio > best.ratio)) best = { index: i, ratio };
  }
  return best;
}

// ---- 핵심 퍼널 (PostHog 저장된 인사이트) ----

const FUNNEL_LABELS: Record<string, string> = {
  calculator_started: '계산 시작',
  result_viewed: '결과 확인',
  kakao_login_completed: '카카오 로그인',
  score_saved: '점수 저장',
};

/** 인사이트 result를 [{label, count}]로. 모양이 다르면 null */
export function parseFunnel(result: unknown): { label: string; count: number }[] | null {
  if (!Array.isArray(result) || result.length === 0) return null;
  // 분해(breakdown) 결과는 단계 배열의 배열이다 — 첫 묶음만 쓴다
  const steps = Array.isArray(result[0]) ? (result[0] as unknown[]) : result;
  const parsed = steps.map((s) => {
    const step = s as { name?: unknown; custom_name?: unknown; count?: unknown };
    const name = typeof step.name === 'string' ? step.name : '';
    const label = (typeof step.custom_name === 'string' && step.custom_name) || FUNNEL_LABELS[name] || name;
    return { label, count: toNumber(step.count) };
  });
  return parsed.every((p) => p.label) ? parsed : null;
}

// ---- 지역 ----

const REGION_SHORT: Record<string, string> = {
  서울특별시: '서울',
  경기도: '경기',
  인천광역시: '인천',
  부산광역시: '부산',
  대구광역시: '대구',
  광주광역시: '광주',
  대전광역시: '대전',
  울산광역시: '울산',
  세종특별자치시: '세종',
  강원특별자치도: '강원',
  충청북도: '충북',
  충청남도: '충남',
  전북특별자치도: '전북',
  전라남도: '전남',
  경상북도: '경북',
  경상남도: '경남',
  제주특별자치도: '제주',
};

/** 타일 지도 배치 (대략적인 위치) */
export const REGION_TILES: (string | null)[][] = [
  ['인천', '서울', '경기', '강원'],
  ['충남', '세종', '대전', '충북'],
  ['전북', '경북', '대구', '울산'],
  ['광주', '전남', '경남', '부산'],
  ['제주', null, null, null],
];

export const ALL_REGION_LABEL = '전체';

/** region 값별 조회 수 → 시·도 약칭별 합계 + '전체'(지역 미선택) 수 */
export function groupRegions(rows: { region: unknown; views: unknown }[]): { byRegion: Record<string, number>; all: number } {
  const byRegion: Record<string, number> = {};
  let all = 0;
  for (const row of rows) {
    const region = typeof row.region === 'string' ? row.region : '';
    const views = toNumber(row.views);
    if (region === ALL_REGION_LABEL || region === '') {
      all += views;
      continue;
    }
    const short = REGION_SHORT[region] ?? region;
    byRegion[short] = (byRegion[short] ?? 0) + views;
  }
  return { byRegion, all };
}

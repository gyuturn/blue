import { cachedSource } from './cache.ts';
import { fetchJson } from './http.ts';
import { SourceFailure } from './result.ts';
import {
  type Counted,
  type Range,
  buildCalcSteps,
  deviceLabel,
  fillScoreRanges,
  groupRegions,
  normalizePath,
  parseFunnel,
  rangeHours,
  referrerCategory,
  sumByName,
  toNumber,
  topWithOther,
} from './shape.ts';

// 개인 API 키 — 프로젝트 825459로 제한한 읽기 전용 키를 쓴다 (#232)
const KEY = process.env.POSTHOG_PERSONAL_API_KEY;
const PROJECT_ID = process.env.POSTHOG_PROJECT_ID || '825459';
const HOST = (process.env.POSTHOG_API_HOST || 'https://us.posthog.com').replace(/\/+$/, '');
export const FUNNEL_SHORT_ID = 'CZYc6VuG';

export const POSTHOG_PROJECT_URL = `${HOST}/project/${PROJECT_ID}`;

function authHeaders() {
  if (!KEY) throw new SourceFailure('not_configured', 'POSTHOG_PERSONAL_API_KEY');
  return { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
}

async function hogql(query: string): Promise<unknown[][]> {
  const { data } = await fetchJson<{ results?: unknown[][] }>(`${HOST}/api/projects/${PROJECT_ID}/query/`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ query: { kind: 'HogQLQuery', query } }),
  });
  if (!Array.isArray(data.results)) throw new SourceFailure('bad_response', 'HogQL results 없음');
  return data.results;
}

const KST = "'Asia/Seoul'";
const since = (hours: number) => `timestamp >= now() - INTERVAL ${hours} HOUR`;
const SESSION = 'properties.$session_id';

// ---------- 유입 ----------

export interface Overview {
  uv: number;
  pv: number;
  sessions: number;
  uvPrev: number;
  pvPrev: number;
  sessionsPrev: number;
  avgDuration: number | null;
  avgDurationPrev: number | null;
  bounceRate: number | null;
  bounceRatePrev: number | null;
}

export function getOverview(range: Range) {
  const h = rangeHours(range);
  return cachedSource(`posthog:overview:${range}`, 5 * 60_000, async (): Promise<Overview> => {
    const cur = `timestamp >= now() - INTERVAL ${h} HOUR`;
    const [events, sessions] = await Promise.all([
      hogql(`SELECT
          count(DISTINCT if(${cur}, person_id, NULL)),
          countIf(${cur}),
          count(DISTINCT if(${cur}, ${SESSION}, NULL)),
          count(DISTINCT if(NOT (${cur}), person_id, NULL)),
          countIf(NOT (${cur})),
          count(DISTINCT if(NOT (${cur}), ${SESSION}, NULL))
        FROM events WHERE event = '$pageview' AND ${since(h * 2)}`),
      // 세션 테이블: 체류 시간(초)·이탈 여부 — 실패해도 위 숫자는 살린다
      hogql(`SELECT
          avgIf($session_duration, $start_timestamp >= now() - INTERVAL ${h} HOUR),
          avgIf($is_bounce, $start_timestamp >= now() - INTERVAL ${h} HOUR),
          avgIf($session_duration, $start_timestamp < now() - INTERVAL ${h} HOUR),
          avgIf($is_bounce, $start_timestamp < now() - INTERVAL ${h} HOUR)
        FROM sessions WHERE $start_timestamp >= now() - INTERVAL ${h * 2} HOUR`).catch(() => null),
    ]);
    const e = events[0] ?? [];
    const s = sessions?.[0];
    const num = (v: unknown) => (v === null || v === undefined ? null : toNumber(v));
    return {
      uv: toNumber(e[0]),
      pv: toNumber(e[1]),
      sessions: toNumber(e[2]),
      uvPrev: toNumber(e[3]),
      pvPrev: toNumber(e[4]),
      sessionsPrev: toNumber(e[5]),
      avgDuration: s ? num(s[0]) : null,
      bounceRate: s && s[1] !== null && s[1] !== undefined ? toNumber(s[1]) * 100 : null,
      avgDurationPrev: s ? num(s[2]) : null,
      bounceRatePrev: s && s[3] !== null && s[3] !== undefined ? toNumber(s[3]) * 100 : null,
    };
  });
}

/** 최근 7일 일별 UV·PV·세션 (미니 그래프용) */
export function getDailyTraffic() {
  return cachedSource('posthog:daily', 15 * 60_000, async () => {
    const rows = await hogql(`SELECT toDate(toTimeZone(timestamp, ${KST})) AS d,
        count(DISTINCT person_id), count(), count(DISTINCT ${SESSION})
      FROM events WHERE event = '$pageview' AND ${since(24 * 7)}
      GROUP BY d ORDER BY d`);
    return rows.map((r) => ({ day: String(r[0]), uv: toNumber(r[1]), pv: toNumber(r[2]), sessions: toNumber(r[3]) }));
  });
}

/** 오늘·어제 시간별 방문자 (한국 시간) */
export function getHourlyVisitors() {
  return cachedSource('posthog:hourly', 15 * 60_000, async () => {
    const rows = await hogql(`SELECT
        dateDiff('day', toDate(toTimeZone(timestamp, ${KST})), toDate(toTimeZone(now(), ${KST}))) AS ago,
        toHour(toTimeZone(timestamp, ${KST})) AS h,
        count(DISTINCT person_id)
      FROM events WHERE event = '$pageview' AND ${since(48)}
      GROUP BY ago, h`);
    const today = Array<number>(24).fill(0);
    const yesterday = Array<number>(24).fill(0);
    for (const [ago, h, n] of rows) {
      const hour = toNumber(h);
      if (hour < 0 || hour > 23) continue;
      if (toNumber(ago) === 0) today[hour] = toNumber(n);
      else if (toNumber(ago) === 1) yesterday[hour] = toNumber(n);
    }
    return { today, yesterday };
  });
}

/** 최근 4주 요일×시간 평균 방문 세션 — cells[요일 0=월][시] */
export function getWeeklyHeatmap() {
  return cachedSource('posthog:heatmap', 60 * 60_000, async () => {
    const rows = await hogql(`SELECT toDayOfWeek(toTimeZone(timestamp, ${KST})) AS dow,
        toHour(toTimeZone(timestamp, ${KST})) AS h, count(DISTINCT ${SESSION})
      FROM events WHERE event = '$pageview' AND ${since(24 * 28)}
      GROUP BY dow, h`);
    const cells = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
    for (const [dow, h, n] of rows) {
      const d = toNumber(dow) - 1; // ClickHouse: 1=월 … 7=일
      const hour = toNumber(h);
      if (d >= 0 && d < 7 && hour >= 0 && hour < 24) cells[d][hour] = Math.round(toNumber(n) / 4);
    }
    return cells;
  });
}

// ---------- 퍼널 ----------

export function getCoreFunnel() {
  return cachedSource('posthog:funnel', 15 * 60_000, async () => {
    const { data } = await fetchJson<{ results?: { result?: unknown; last_refresh?: string | null }[] }>(
      `${HOST}/api/projects/${PROJECT_ID}/insights/?short_id=${FUNNEL_SHORT_ID}`,
      { headers: authHeaders() },
    );
    const insight = data.results?.[0];
    if (!insight) throw new SourceFailure('bad_response', `인사이트 ${FUNNEL_SHORT_ID}를 찾지 못했어요`);
    const steps = parseFunnel(insight.result);
    if (!steps) throw new SourceFailure('bad_response', '퍼널 결과 형식이 달라요');
    return { steps, lastRefresh: insight.last_refresh ?? null };
  });
}

export function getCalculatorSteps(range: Range) {
  const h = rangeHours(range);
  return cachedSource(`posthog:calc:${range}`, 15 * 60_000, async () => {
    const rows = await hogql(`SELECT event, properties.step, count(DISTINCT ${SESSION})
      FROM events
      WHERE event IN ('calculator_started', 'calculator_step_completed', 'result_viewed') AND ${since(h)}
      GROUP BY event, properties.step`);
    return buildCalcSteps(rows.map((r) => ({ event: r[0], step: r[1], sessions: r[2] })));
  });
}

// ---------- 어디서 · 무엇을 ----------

export function getSourcesAndDevices(range: Range) {
  const h = rangeHours(range);
  return cachedSource(`posthog:sources:${range}`, 15 * 60_000, async () => {
    const [refRows, devRows] = await Promise.all([
      hogql(`SELECT properties.$referring_domain, count(DISTINCT ${SESSION}) FROM events
        WHERE event = '$pageview' AND ${since(h)} GROUP BY properties.$referring_domain`),
      hogql(`SELECT properties.$device_type, count(DISTINCT ${SESSION}) FROM events
        WHERE event = '$pageview' AND ${since(h)} GROUP BY properties.$device_type`),
    ]);
    const referrers: Counted[] = refRows.map((r) => ({ name: referrerCategory(r[0]), value: toNumber(r[1]) }));
    const devices: Counted[] = devRows.map((r) => ({ name: deviceLabel(r[0]), value: toNumber(r[1]) }));
    return { referrers: topWithOther(referrers, 3), devices: topWithOther(devices, 2) };
  });
}

export function getTopPaths(range: Range) {
  const h = rangeHours(range);
  return cachedSource(`posthog:paths:${range}`, 15 * 60_000, async () => {
    const rows = await hogql(`SELECT properties.$pathname, count() FROM events
      WHERE event = '$pageview' AND ${since(h)}
      GROUP BY properties.$pathname ORDER BY count() DESC LIMIT 200`);
    return sumByName(rows.map((r) => ({ name: normalizePath(r[0]), value: toNumber(r[1]) }))).slice(0, 8);
  });
}

// ---------- 점수대 · 지역 ----------

export function getScoreRanges(range: Range) {
  const h = rangeHours(range);
  return cachedSource(`posthog:scores:${range}`, 15 * 60_000, async () => {
    const rows = await hogql(`SELECT properties.score_range, count(), count(DISTINCT ${SESSION}) FROM events
      WHERE event = 'result_viewed' AND ${since(h)} GROUP BY properties.score_range`);
    return fillScoreRanges(rows.map((r) => ({ range: r[0], views: r[1], sessions: r[2] })));
  });
}

export function getRegionInterest(range: Range) {
  const h = rangeHours(range);
  return cachedSource(`posthog:regions:${range}`, 15 * 60_000, async () => {
    const [regionRows, eventRows] = await Promise.all([
      hogql(`SELECT properties.region, count() FROM events
        WHERE event = 'announcement_viewed' AND ${since(h)} GROUP BY properties.region`),
      hogql(`SELECT event, count() FROM events
        WHERE event IN ('announcement_detail_viewed', 'favorite_added') AND ${since(h)} GROUP BY event`),
    ]);
    const { byRegion, all } = groupRegions(regionRows.map((r) => ({ region: r[0], views: r[1] })));
    const count = (name: string) => toNumber(eventRows.find((r) => r[0] === name)?.[1]);
    return { byRegion, all, details: count('announcement_detail_viewed'), favorites: count('favorite_added') };
  });
}

// ---------- 세션 리플레이 ----------

export interface Recording {
  id: string;
  startTime: string;
  durationSeconds: number;
  path: string;
  url: string;
}

export function getRecentRecordings() {
  return cachedSource('posthog:recordings', 15 * 60_000, async (): Promise<Recording[]> => {
    const { data } = await fetchJson<{
      results?: { id: string; start_time: string; recording_duration?: number; start_url?: string | null }[];
    }>(`${HOST}/api/projects/${PROJECT_ID}/session_recordings/?limit=4`, { headers: authHeaders() });
    return (data.results ?? []).map((r) => {
      let path = '/';
      try {
        path = r.start_url ? normalizePath(new URL(r.start_url).pathname) : '/';
      } catch {
        path = '/';
      }
      return {
        id: r.id,
        startTime: r.start_time,
        durationSeconds: toNumber(r.recording_duration),
        path,
        url: `${POSTHOG_PROJECT_URL}/replay/${encodeURIComponent(r.id)}`,
      };
    });
  });
}

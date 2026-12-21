import { cachedSource } from './cache.ts';
import { fetchJson } from './http.ts';
import { SourceFailure } from './result.ts';
import { toNumber } from './shape.ts';

// 조회 전용 토큰 — 소스맵 업로드용 SENTRY_AUTH_TOKEN과 별개 (#232)
const TOKEN = process.env.SENTRY_READ_TOKEN;
const ORG = process.env.SENTRY_ORG || 'gyuturn';
const PROJECT = process.env.SENTRY_PROJECT || 'javascript-nextjs';
const API = (process.env.SENTRY_API_URL || 'https://sentry.io').replace(/\/+$/, '');

export const SENTRY_ISSUES_URL = `https://${ORG}.sentry.io/issues/?query=is%3Aunresolved`;

function sentry<T>(path: string) {
  if (!TOKEN) throw new SourceFailure('not_configured', 'SENTRY_READ_TOKEN');
  return fetchJson<T>(`${API}/api/0/${path}`, { headers: { Authorization: `Bearer ${TOKEN}` } });
}

export interface SentryIssue {
  id: string;
  shortId: string;
  title: string;
  culprit: string;
  level: string;
  count: number;
  userCount: number;
  firstSeen: string;
  lastSeen: string;
  url: string;
  /** 최근 24시간 시간별 발생 수 */
  series: number[];
}

interface RawIssue {
  id: string;
  shortId: string;
  title: string;
  culprit: string;
  level: string;
  count: string | number;
  userCount: number;
  firstSeen: string;
  lastSeen: string;
  permalink: string;
  stats?: { '24h'?: [number, number][] };
}

const issuesPath = (query: string, limit: number) =>
  `projects/${ORG}/${PROJECT}/issues/?query=${encodeURIComponent(query)}&statsPeriod=24h&sort=date&limit=${limit}`;

export function getSentryIssues() {
  return cachedSource('sentry:issues', 2 * 60_000, async () => {
    const [list, fresh] = await Promise.all([
      sentry<RawIssue[]>(issuesPath('is:unresolved', 10)),
      sentry<RawIssue[]>(issuesPath('is:unresolved firstSeen:-24h', 1)),
    ]);
    const issues: SentryIssue[] = list.data.map((i) => ({
      id: i.id,
      shortId: i.shortId,
      title: i.title,
      culprit: i.culprit,
      level: i.level,
      count: toNumber(i.count),
      userCount: toNumber(i.userCount),
      firstSeen: i.firstSeen,
      lastSeen: i.lastSeen,
      url: i.permalink,
      series: (i.stats?.['24h'] ?? []).map(([, n]) => toNumber(n)),
    }));
    // X-Hits: 조건에 맞는 전체 개수 (목록은 10건만 받는다)
    const total = toNumber(list.headers.get('X-Hits') ?? issues.length);
    const new24h = toNumber(fresh.headers.get('X-Hits') ?? fresh.data.length);
    return { total, new24h, issues };
  });
}

/** 최근 7일 시간별 수신 이벤트 수 [[unix초, 개수]] */
export function getSentryEventSeries() {
  return cachedSource('sentry:series', 5 * 60_000, async () => {
    const since = Math.floor(Date.now() / 1000) - 7 * 86_400;
    const { data } = await sentry<[number, number][]>(
      `projects/${ORG}/${PROJECT}/stats/?stat=received&resolution=1h&since=${since}`,
    );
    return data.map(([t, n]) => ({ t: t * 1000, n: toNumber(n) }));
  });
}

export interface SentryRelease {
  version: string;
  dateCreated: string;
  newGroups: number;
}

export function getSentryReleases() {
  return cachedSource('sentry:releases', 5 * 60_000, async () => {
    const { data } = await sentry<{ version: string; dateCreated: string; newGroups?: number }[]>(
      `projects/${ORG}/${PROJECT}/releases/?per_page=6`,
    );
    return data.map((r) => ({ version: r.version, dateCreated: r.dateCreated, newGroups: toNumber(r.newGroups) }));
  });
}

export interface TagShare {
  name: string;
  count: number;
}

/** 이슈 하나의 브라우저·OS 분포 */
export function getSentryIssueEnv(issueId: string) {
  return cachedSource(`sentry:env:${issueId}`, 10 * 60_000, async () => {
    const tag = (key: string) =>
      sentry<{ topValues?: { name?: string; value?: string; count?: number }[] }>(
        `organizations/${ORG}/issues/${encodeURIComponent(issueId)}/tags/${key}/`,
      ).then(({ data }) =>
        (data.topValues ?? []).map((v) => ({ name: v.name || v.value || '알 수 없음', count: toNumber(v.count) })),
      );
    const [browsers, os] = await Promise.all([tag('browser.name'), tag('os.name')]);
    return { browsers, os };
  });
}

import { cachedSource } from './cache.ts';
import { fetchJson } from './http.ts';

// 공개 저장소라 토큰 없이도 읽을 수 있다 (시간당 60회). 토큰이 있으면 5,000회
const REPO = process.env.ADMIN_GITHUB_REPO || 'gyuturn/blue';
const TOKEN = process.env.ADMIN_GITHUB_TOKEN;
const TTL = TOKEN ? 2 * 60_000 : 5 * 60_000;

export const GITHUB_REPO_URL = `https://github.com/${REPO}`;

function gh<T>(path: string) {
  return fetchJson<T>(`https://api.github.com/repos/${REPO}/${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'cheongyak-admin-dashboard',
      ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
    },
  });
}

export interface Incident {
  number: number;
  title: string;
  state: 'open' | 'closed';
  createdAt: string;
  closedAt: string | null;
  comments: number;
  url: string;
}

interface RawIssue {
  number: number;
  title: string;
  state: 'open' | 'closed';
  created_at: string;
  closed_at: string | null;
  comments: number;
  html_url: string;
  pull_request?: unknown;
}

export function getIncidents() {
  return cachedSource('github:incidents', TTL, async (): Promise<Incident[]> => {
    const { data } = await gh<RawIssue[]>('issues?labels=uptime-alert&state=all&per_page=50');
    return data
      .filter((i) => !i.pull_request)
      .map((i) => ({
        number: i.number,
        title: i.title,
        state: i.state,
        createdAt: i.created_at,
        closedAt: i.closed_at,
        comments: i.comments,
        url: i.html_url,
      }));
  });
}

export interface WorkflowRun {
  id: number;
  createdAt: string;
  updatedAt: string;
  status: string;
  conclusion: string | null;
  event: string;
  sha: string;
  title: string;
  url: string;
}

interface RawRuns {
  total_count?: number;
  workflow_runs: {
    id: number;
    created_at: string;
    updated_at: string;
    status: string;
    conclusion: string | null;
    event: string;
    head_sha: string;
    display_title: string;
    html_url: string;
  }[];
}

function toRuns(raw: RawRuns): WorkflowRun[] {
  return (raw.workflow_runs ?? []).map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    status: r.status,
    conclusion: r.conclusion,
    event: r.event,
    sha: r.head_sha,
    title: r.display_title,
    url: r.html_url,
  }));
}

export interface UptimeRuns {
  /** 최근 실행 (최대 100건, 최신순) */
  runs: WorkflowRun[];
  /** 전체 실행 수 */
  total: number;
  /** 첫 실행 시각 = 감시 시작. 가동률은 각 창(24시간·7일·30일)으로 잘라 계산한다 */
  firstAt: string | null;
}

/** uptime.yml 실행 기록.
 * created 필터를 쓰면 GitHub이 1,000건까지만 주므로(10분 주기면 7일) 필터 없이 최신 100건 + 마지막 페이지(첫 실행)를 읽는다 */
export function getUptimeRuns() {
  return cachedSource('github:uptime-runs', TTL, async (): Promise<UptimeRuns> => {
    const query = 'actions/workflows/uptime.yml/runs';
    const { data } = await gh<RawRuns>(`${query}?per_page=100`);
    const runs = toRuns(data);
    const total = Math.max(data.total_count ?? runs.length, runs.length);
    let firstAt = runs.length ? runs[runs.length - 1].createdAt : null;
    if (total > runs.length) {
      const { data: last } = await gh<RawRuns>(`${query}?per_page=1&page=${total}`);
      firstAt = toRuns(last)[0]?.createdAt ?? firstAt;
    }
    return { runs, total, firstAt };
  });
}

/** cd.yml main 배포 최근 30건 */
export function getDeploys() {
  return cachedSource('github:deploys', TTL, async () => {
    const { data } = await gh<RawRuns>('actions/workflows/cd.yml/runs?branch=main&per_page=30');
    return toRuns(data);
  });
}

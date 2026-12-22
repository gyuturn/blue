// 회원·데이터 탭(#240) 집계. 테스트에서 다른 연결을 넣을 수 있게 db를 인자로 받는다.
// external_user_id·input_snapshot은 절대 읽지 않는다 — 필요한 컬럼만 하나씩 지정한다.
import { and, count, desc, gte, lte, max, sql, sum } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { favorites, subscriptionScores, users } from '../db/schema.ts';
import { kstDayStart } from './uptime.ts';

type Db = PgDatabase<PgQueryResultHKT, Record<string, unknown>>;

const DAY = 86_400_000;

/** 한국 시간 기준 오늘 0시와, 오늘을 포함한 최근 7일의 시작 */
export function kstWindows(now: number): { today: Date; week: Date } {
  const today = kstDayStart(now);
  return { today: new Date(today), week: new Date(today - 6 * DAY) };
}

// ---- 회원 · 전환 ----

export interface MemberMetrics {
  total: number;
  newToday: number;
  loginToday: number;
  loginWeek: number;
  /** 점수를 저장한 유저 수 */
  scored: number;
  /** 찜이 1개 이상인 유저 수 */
  favorited: number;
}

/** 비율(%). 분모가 0이면 null */
export function percentOf(part: number, total: number): number | null {
  return total > 0 ? (part / total) * 100 : null;
}

export async function fetchMemberMetrics(db: Db, now: number): Promise<MemberMetrics> {
  const { today, week } = kstWindows(now);
  // 한 문장으로 읽어 숫자들이 같은 시점을 가리키게 한다
  const [row] = await db
    .select({
      total: count(),
      newToday: sql`count(*) filter (where ${gte(users.createdAt, today)})`.mapWith(Number),
      loginToday: sql`count(*) filter (where ${gte(users.lastLoginAt, today)})`.mapWith(Number),
      loginWeek: sql`count(*) filter (where ${gte(users.lastLoginAt, week)})`.mapWith(Number),
      scored: sql`(select count(distinct ${subscriptionScores.userId}) from ${subscriptionScores})`.mapWith(Number),
      favorited: sql`(select count(distinct ${favorites.userId}) from ${favorites})`.mapWith(Number),
    })
    .from(users);
  return row;
}

// ---- 가점 분포 ----

export const SCORE_MAX = { total: 84, housing: 32, dependent: 35, subscription: 17 } as const;

export const SCORE_BUCKETS = [
  { label: '0~20점', max: 20 },
  { label: '21~40점', max: 40 },
  { label: '41~60점', max: 60 },
  { label: '61~84점', max: 84 },
] as const;

// lib/calculator.ts의 등급 기준
export const TIERS = [
  { tier: 'S', label: 'S (70점 이상)' },
  { tier: 'A', label: 'A (55~69점)' },
  { tier: 'B', label: 'B (40~54점)' },
  { tier: 'C', label: 'C (39점 이하)' },
] as const;

/** 총점·등급이 같은 유저끼리 묶은 행. 세부 항목은 합계 */
export interface ScoreGroup {
  total: number;
  tier: string;
  users: number;
  housingSum: number;
  dependentSum: number;
  subscriptionSum: number;
}

export interface ScoreMetrics {
  users: number;
  average: number | null;
  median: number | null;
  buckets: { label: string; value: number }[];
  averages: { housing: number; dependent: number; subscription: number } | null;
  tiers: { name: string; value: number }[];
}

export function summarizeScores(groups: ScoreGroup[]): ScoreMetrics {
  const sorted = [...groups].sort((a, b) => a.total - b.total);
  const add = (pick: (g: ScoreGroup) => number) => sorted.reduce((s, g) => s + pick(g), 0);
  const n = add((g) => g.users);

  // 0부터 센 k번째 유저의 총점
  const nth = (k: number) => {
    let seen = 0;
    for (const g of sorted) {
      seen += g.users;
      if (k < seen) return g.total;
    }
    return 0;
  };

  const buckets = SCORE_BUCKETS.map(({ label, max: hi }, i) => {
    const lo = i > 0 ? SCORE_BUCKETS[i - 1].max : -1;
    return { label, value: add((g) => (g.total > lo && g.total <= hi ? g.users : 0)) };
  });
  const tiers: { name: string; value: number }[] = TIERS.map(({ tier, label }) => ({
    name: label,
    value: add((g) => (g.tier === tier ? g.users : 0)),
  }));
  const unknown = n - tiers.reduce((s, t) => s + t.value, 0);
  if (unknown > 0) tiers.push({ name: '등급 없음', value: unknown });

  return {
    users: n,
    average: n > 0 ? add((g) => g.total * g.users) / n : null,
    median: n > 0 ? (nth(Math.floor((n - 1) / 2)) + nth(Math.floor(n / 2))) / 2 : null,
    buckets,
    averages:
      n > 0
        ? {
            housing: add((g) => g.housingSum) / n,
            dependent: add((g) => g.dependentSum) / n,
            subscription: add((g) => g.subscriptionSum) / n,
          }
        : null,
    tiers,
  };
}

export async function fetchScoreMetrics(db: Db): Promise<ScoreMetrics> {
  // 유저마다 가장 최근 1건. 점수는 클라이언트가 보낸 값이라 만점을 넘는 행은 평균을 망치지 않게 뺀다
  const latest = db
    .selectDistinctOn([subscriptionScores.userId], {
      totalScore: subscriptionScores.totalScore,
      housingScore: subscriptionScores.housingScore,
      dependentScore: subscriptionScores.dependentScore,
      subscriptionScore: subscriptionScores.subscriptionScore,
      tier: subscriptionScores.tier,
    })
    .from(subscriptionScores)
    .where(
      and(
        lte(subscriptionScores.totalScore, SCORE_MAX.total),
        lte(subscriptionScores.housingScore, SCORE_MAX.housing),
        lte(subscriptionScores.dependentScore, SCORE_MAX.dependent),
        lte(subscriptionScores.subscriptionScore, SCORE_MAX.subscription),
      ),
    )
    .orderBy(subscriptionScores.userId, desc(subscriptionScores.createdAt), desc(subscriptionScores.id))
    .as('latest');

  const groups = await db
    .select({
      total: latest.totalScore,
      tier: latest.tier,
      users: count(),
      housingSum: sum(latest.housingScore).mapWith(Number),
      dependentSum: sum(latest.dependentScore).mapWith(Number),
      subscriptionSum: sum(latest.subscriptionScore).mapWith(Number),
    })
    .from(latest)
    .groupBy(latest.totalScore, latest.tier);
  return summarizeScores(groups);
}

// ---- 인기 공고 ----

export interface PopularAnnouncement {
  houseManageNo: string;
  complexName: string;
  region: string | null;
  count: number;
}

export async function fetchPopularAnnouncements(db: Db, limit = 10): Promise<PopularAnnouncement[]> {
  // 이름·지역은 찜할 때 저장된 값이라 다를 수 있다 → 가장 최근 값
  return db
    .select({
      houseManageNo: favorites.houseManageNo,
      complexName: sql<string>`(array_agg(${favorites.complexName} order by ${favorites.createdAt} desc))[1]`,
      region: sql<string | null>`(array_agg(${favorites.region} order by ${favorites.createdAt} desc) filter (where ${favorites.region} is not null))[1]`,
      count: count(),
    })
    .from(favorites)
    .groupBy(favorites.houseManageNo)
    .orderBy(desc(count()), desc(max(favorites.createdAt)), favorites.houseManageNo)
    .limit(limit);
}

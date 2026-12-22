import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drizzle } from 'drizzle-orm/pg-proxy';
import {
  fetchMemberMetrics,
  fetchPopularAnnouncements,
  fetchScoreMetrics,
  kstWindows,
  percentOf,
  summarizeScores,
  type ScoreGroup,
} from '../lib/admin/dbMetrics.ts';

// 실제 DB 없이 나가는 SQL을 기록하고, 정해 둔 결과를 돌려준다
function fakeDb(rows: unknown[][] = []) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const db = drizzle(async (sql, params) => {
    calls.push({ sql, params });
    return { rows };
  });
  return { db: db as never, calls };
}

const group = (total: number, tier: string, users = 1, sums: [number, number, number] = [0, 0, 0]): ScoreGroup => ({
  total,
  tier,
  users,
  housingSum: sums[0],
  dependentSum: sums[1],
  subscriptionSum: sums[2],
});

test('오늘·최근 7일은 한국 시간 0시에서 바뀐다', () => {
  const before = kstWindows(Date.parse('2026-12-21T14:59:59Z')); // 12/21 23:59:59 KST
  assert.equal(before.today.toISOString(), '2026-12-20T15:00:00.000Z');
  const after = kstWindows(Date.parse('2026-12-21T15:00:00Z')); // 12/22 00:00 KST
  assert.equal(after.today.toISOString(), '2026-12-21T15:00:00.000Z');
  assert.equal(after.week.toISOString(), '2026-12-15T15:00:00.000Z'); // 12/16 00:00 KST
});

test('비율: 분모가 0이면 null', () => {
  assert.equal(percentOf(0, 0), null);
  assert.equal(percentOf(1, 4), 25);
});

test('회원 지표: KST 경계를 넘기고 문자열 count를 숫자로 바꾼다', async () => {
  const { db, calls } = fakeDb([['10', '1', '2', '5', '4', '3']]);
  assert.deepEqual(await fetchMemberMetrics(db, Date.parse('2026-12-22T03:00:00Z')), {
    total: 10,
    newToday: 1,
    loginToday: 2,
    loginWeek: 5,
    scored: 4,
    favorited: 3,
  });
  assert.deepEqual(calls[0].params, ['2026-12-21T15:00:00.000Z', '2026-12-21T15:00:00.000Z', '2026-12-15T15:00:00.000Z']);
});

test('점수 구간: 경계값이 맞는 칸에 들어간다', () => {
  const s = summarizeScores([0, 20, 21, 40, 41, 60, 61, 84].map((t) => group(t, 'C')));
  assert.deepEqual(s.buckets, [
    { label: '0~20점', value: 2 },
    { label: '21~40점', value: 2 },
    { label: '41~60점', value: 2 },
    { label: '61~84점', value: 2 },
  ]);
});

test('평균·중앙값은 묶음의 인원수를 반영한다 (정렬되지 않은 입력)', () => {
  const odd = summarizeScores([group(70, 'S', 1), group(10, 'C', 2)]);
  assert.equal(odd.users, 3);
  assert.equal(odd.average, 30);
  assert.equal(odd.median, 10);
  assert.equal(summarizeScores([group(50, 'B', 2), group(20, 'C', 2)]).median, 35);
});

test('세부 항목 평균과 등급별 인원, 모르는 등급은 따로 센다', () => {
  const s = summarizeScores([group(72, 'S', 2, [60, 50, 34]), group(30, '', 2, [20, 30, 10])]);
  assert.deepEqual(s.averages, { housing: 20, dependent: 20, subscription: 11 });
  assert.deepEqual(s.tiers.map((t) => t.value), [2, 0, 0, 0, 2]);
  assert.equal(s.tiers[4].name, '등급 없음');
});

test('가점 조회: 유저당 최신 1건만 쓴다', async () => {
  const { db, calls } = fakeDb([[72, 'S', '2', '60', '50', '34']]);
  const s = await fetchScoreMetrics(db);
  assert.equal(s.average, 72);
  assert.deepEqual(s.averages, { housing: 30, dependent: 25, subscription: 17 });
  assert.match(calls[0].sql, /select distinct on \("[^)]*user_id"\)/);
  assert.match(calls[0].sql, /order by [^)]*"user_id", [^)]*"created_at" desc/);
  // 만점(총점 84 · 무주택 32 · 부양가족 35 · 통장 17)을 넘는 행은 최신을 고르기 전에 뺀다
  assert.match(calls[0].sql, /"total_score" <= \$1 and .*"housing_score" <= \$2 and .*"dependent_score" <= \$3 and .*"subscription_score" <= \$4\) order by/);
  assert.deepEqual(calls[0].params, [84, 32, 35, 17]);
});

test('인기 공고: 찜 수 내림차순 10개', async () => {
  const { db, calls } = fakeDb([['2026000001', '가나 아파트', null, '7']]);
  assert.deepEqual(await fetchPopularAnnouncements(db), [
    { houseManageNo: '2026000001', complexName: '가나 아파트', region: null, count: 7 },
  ]);
  assert.match(calls[0].sql, /group by .*"house_manage_no" order by count\(\*\) desc/);
  assert.deepEqual(calls[0].params, [10]);
});

test('0건이어도 깨지지 않는다', async () => {
  assert.deepEqual(await fetchMemberMetrics(fakeDb([['0', '0', '0', '0', '0', '0']]).db, 0), {
    total: 0,
    newToday: 0,
    loginToday: 0,
    loginWeek: 0,
    scored: 0,
    favorited: 0,
  });
  const s = await fetchScoreMetrics(fakeDb().db);
  assert.equal(s.users, 0);
  assert.equal(s.average, null);
  assert.equal(s.median, null);
  assert.equal(s.averages, null);
  assert.ok(s.buckets.every((b) => b.value === 0) && s.tiers.every((t) => t.value === 0));
  assert.deepEqual(await fetchPopularAnnouncements(fakeDb().db), []);
});

test('민감한 컬럼은 어떤 쿼리에도 나오지 않는다', async () => {
  const { db, calls } = fakeDb([['0', '0', '0', '0', '0', '0']]);
  await fetchMemberMetrics(db, 0);
  await fetchScoreMetrics(db);
  await fetchPopularAnnouncements(db);
  assert.equal(calls.length, 3);
  for (const { sql } of calls) assert.doesNotMatch(sql, /external_user_id|input_snapshot|special_supply|\*(?!\))/);
});

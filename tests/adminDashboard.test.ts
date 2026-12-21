import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideAccess } from '../lib/admin/access.ts';
import {
  dailyStatus,
  incidentIntervals,
  kstDayStart,
  mergeIntervals,
  runGaps,
  uptimePercent,
} from '../lib/admin/uptime.ts';
import {
  biggestDrop,
  buildCalcSteps,
  fillScoreRanges,
  groupRegions,
  normalizePath,
  parseFunnel,
  parseRange,
  pctChange,
  referrerCategory,
  topWithOther,
} from '../lib/admin/shape.ts';
import { errorCodeFromStatus, toSourceError, SourceFailure } from '../lib/admin/result.ts';
import { cachedSource } from '../lib/admin/cache.ts';
import { formatDuration, formatKst, timeAgo } from '../lib/admin/format.ts';
import { isAdminPath } from '../lib/analyticsUtils.ts';

const H = 3_600_000;
const D = 24 * H;

test('관리자 판정: 비로그인 → login, 역할 admin만 통과, DB 오류는 제한 모드', () => {
  assert.equal(decideAccess(null, null), 'login');
  assert.equal(decideAccess('', { ok: true, role: 'admin' }), 'login');
  assert.equal(decideAccess('123', { ok: true, role: 'admin' }), 'admin');
  assert.equal(decideAccess('123', { ok: true, role: 'user' }), 'denied');
  assert.equal(decideAccess('123', { ok: true, role: null }), 'denied');
  assert.equal(decideAccess('123', { ok: false }), 'unavailable');
});

test('장애 이슈 구간: 열린 이슈는 지금까지, 잘못된 시각은 버린다', () => {
  const now = Date.parse('2026-12-21T00:00:00Z');
  const iv = incidentIntervals(
    [
      { createdAt: '2026-12-20T00:00:00Z', closedAt: null },
      { createdAt: '2026-12-18T00:00:00Z', closedAt: '2026-12-18T06:00:00Z' },
      { createdAt: 'not-a-date', closedAt: null },
    ],
    now,
  );
  assert.equal(iv.length, 2);
  assert.deepEqual(iv[0], { start: Date.parse('2026-12-18T00:00:00Z'), end: Date.parse('2026-12-18T06:00:00Z') });
  assert.equal(iv[1].end, now);
});

test('겹치는 장애는 한 번만 센다', () => {
  assert.deepEqual(mergeIntervals([{ start: 0, end: 10 }, { start: 5, end: 20 }, { start: 30, end: 40 }]), [
    { start: 0, end: 20 },
    { start: 30, end: 40 },
  ]);
});

test('가동률: 감시 시작 전은 빼고, 감시 기록이 없으면 null', () => {
  const now = 10 * D;
  const down = [{ start: 9 * D, end: 10 * D }]; // 마지막 하루 내내 장애
  assert.equal(uptimePercent(down, now, D, 0), 0);
  // 7일 창 중 감시는 마지막 2일만 → 2일 중 1일 장애 = 50%
  assert.equal(uptimePercent(down, now, 7 * D, 8 * D), 50);
  assert.equal(uptimePercent([], now, 7 * D, 0), 100);
  assert.equal(uptimePercent(down, now, D, null), null);
  assert.equal(uptimePercent(down, now, D, now), null);
});

test('일별 상태는 한국 시간 하루 단위이고 감시 전은 none', () => {
  const now = Date.parse('2026-12-21T08:00:00+09:00');
  const monitorStart = Date.parse('2026-12-19T12:00:00+09:00');
  const down = [{ start: Date.parse('2026-12-20T23:00:00+09:00'), end: now }];
  const days = dailyStatus(down, now, monitorStart, 4);
  assert.deepEqual(
    days.map((d) => [d.label, d.state]),
    [
      ['12/18', 'none'],
      ['12/19', 'up'],
      ['12/20', 'down'],
      ['12/21', 'down'],
    ],
  );
  assert.equal(days[2].downMinutes, 60);
  assert.equal(kstDayStart(Date.parse('2026-12-21T00:30:00+09:00')), Date.parse('2026-12-21T00:00:00+09:00'));
});

test('감시 실행 간격: 중앙값·최대값·마지막 실행', () => {
  const g = runGaps([0, 60 * 60_000, 4 * H, 10 * H]);
  assert.equal(g.count, 4);
  assert.equal(g.medianMinutes, 180);
  assert.equal(g.maxMinutes, 360);
  assert.deepEqual(g.maxGap, { start: 4 * H, end: 10 * H });
  assert.equal(g.last, 10 * H);
  assert.equal(runGaps([]).last, null);
  assert.equal(runGaps([5]).medianMinutes, null);
});

test('경로 정리: 쿼리·끝 슬래시 제거, 공고 상세는 하나로', () => {
  assert.equal(normalizePath('/announcements/2026000123?x=1'), '/announcements/[id]');
  assert.equal(normalizePath('/calculator/'), '/calculator');
  assert.equal(normalizePath('/'), '/');
  assert.equal(normalizePath(null), '/');
});

test('유입 경로 분류', () => {
  assert.equal(referrerCategory('$direct'), '직접 방문');
  assert.equal(referrerCategory(null), '직접 방문');
  assert.equal(referrerCategory('talk.kakao.com'), '카카오');
  assert.equal(referrerCategory('m.search.naver.com'), '검색');
  assert.equal(referrerCategory('www.google.com'), '검색');
  assert.equal(referrerCategory('example.org'), '기타');
});

test('상위 n개 + 기타 (같은 이름은 합친다)', () => {
  const out = topWithOther(
    [
      { name: '검색', value: 3 },
      { name: '직접 방문', value: 10 },
      { name: '검색', value: 4 },
      { name: '카카오', value: 5 },
      { name: 'SNS', value: 1 },
      { name: '기타', value: 2 },
    ],
    3,
  );
  assert.deepEqual(out, [
    { name: '직접 방문', value: 10 },
    { name: '검색', value: 7 },
    { name: '카카오', value: 5 },
    { name: '기타', value: 3 },
  ]);
});

test('점수대는 9구간 고정 순서, 빈 구간은 0', () => {
  const out = fillScoreRanges([
    { range: '40-49', views: 5, sessions: 3 },
    { range: '80-84', views: '2', sessions: '1' },
  ]);
  assert.equal(out.length, 9);
  assert.equal(out[0].range, '0-9');
  assert.deepEqual(out[4], { range: '40-49', views: 5, sessions: 3 });
  assert.deepEqual(out[8], { range: '80-84', views: 2, sessions: 1 });
  assert.equal(out[1].sessions, 0);
});

test('계산기 단계: 시작 → 6단계 → 결과 순서, 가장 큰 이탈 찾기', () => {
  const steps = buildCalcSteps([
    { event: 'calculator_started', step: null, sessions: 100 },
    { event: 'calculator_step_completed', step: 'home', sessions: 90 },
    { event: 'calculator_step_completed', step: 'marriage', sessions: 85 },
    { event: 'calculator_step_completed', step: 'family', sessions: 80 },
    { event: 'calculator_step_completed', step: 'subscription_account', sessions: 50 },
    { event: 'calculator_step_completed', step: 'region', sessions: 48 },
    { event: 'calculator_step_completed', step: 'children', sessions: 47 },
    { event: 'result_viewed', step: null, sessions: 46 },
  ]);
  assert.deepEqual(
    steps.map((s) => s.value),
    [100, 90, 85, 80, 50, 48, 47, 46],
  );
  assert.equal(steps[4].label, '통장');
  const drop = biggestDrop(steps);
  assert.equal(drop?.index, 4);
  assert.equal(biggestDrop(steps.map((s) => ({ ...s, value: 0 }))), null);
});

test('퍼널 인사이트 결과 파싱 (단순·분해 형식, 이상한 형식은 null)', () => {
  const steps = [
    { name: 'calculator_started', count: 10 },
    { name: 'result_viewed', custom_name: '결과 봄', count: 6 },
  ];
  assert.deepEqual(parseFunnel(steps), [
    { label: '계산 시작', count: 10 },
    { label: '결과 봄', count: 6 },
  ]);
  assert.deepEqual(parseFunnel([steps]), parseFunnel(steps));
  assert.equal(parseFunnel([]), null);
  assert.equal(parseFunnel({}), null);
});

test('지역: 정식 명칭을 약칭으로, 전체(미선택)는 따로', () => {
  const out = groupRegions([
    { region: '서울특별시', views: 10 },
    { region: '전체', views: 30 },
    { region: '경기도', views: '4' },
    { region: null, views: 2 },
  ]);
  assert.deepEqual(out, { byRegion: { 서울: 10, 경기: 4 }, all: 32 });
});

test('기간·변화율', () => {
  assert.equal(parseRange('7d'), '7d');
  assert.equal(parseRange('x'), '24h');
  assert.equal(parseRange(undefined), '24h');
  assert.equal(pctChange(110, 100), 10);
  assert.equal(pctChange(5, 0), null);
});

test('외부 오류 분류', () => {
  assert.equal(errorCodeFromStatus(401), 'unauthorized');
  assert.equal(errorCodeFromStatus(429), 'rate_limited');
  assert.equal(errorCodeFromStatus(502), 'upstream');
  assert.equal(toSourceError(new SourceFailure('not_configured', 'X')).code, 'not_configured');
  const timeout = new Error('t');
  timeout.name = 'TimeoutError';
  assert.equal(toSourceError(timeout).code, 'timeout');
});

test('캐시: TTL 안에서는 다시 부르지 않고, 실패하면 마지막 정상값을 stale로', async () => {
  let calls = 0;
  const key = `test-${Math.random()}`;
  const first = await cachedSource(key, 60_000, async () => ++calls);
  const second = await cachedSource(key, 60_000, async () => ++calls);
  assert.equal(first.data, 1);
  assert.equal(second.data, 1);
  assert.equal(calls, 1);

  const original = console.error;
  console.error = () => {};
  try {
    const stale = await cachedSource(key, 0, async () => {
      throw new SourceFailure('rate_limited', 'HTTP 429');
    });
    assert.equal(stale.ok, true);
    assert.equal(stale.stale, true);
    assert.equal(stale.data, 1);
    assert.equal(stale.error?.code, 'rate_limited');

    const none = await cachedSource(`${key}-x`, 0, async () => {
      throw new SourceFailure('not_configured', 'KEY');
    });
    assert.equal(none.ok, false);
    assert.equal(none.error?.code, 'not_configured');
  } finally {
    console.error = original;
  }
});

test('표시 포맷 (한국 시간)', () => {
  assert.equal(formatKst('2026-12-17T16:11:39Z'), '12/18 01:11');
  assert.equal(formatDuration(70), '1시간 10분');
  assert.equal(formatDuration(3 * 1440 + 7 * 60), '3일 7시간');
  assert.equal(timeAgo(0, 90_000), '1분 전');
});

test('캐시: 실패한 출처는 잠시 다시 부르지 않는다', async () => {
  const key = `backoff-${Math.random()}`;
  let calls = 0;
  const fail = async () => {
    calls++;
    throw new SourceFailure('rate_limited', 'HTTP 403');
  };
  const original = console.error;
  console.error = () => {};
  try {
    const a = await cachedSource(key, 60_000, fail);
    const b = await cachedSource(key, 60_000, fail);
    assert.equal(a.error?.code, 'rate_limited');
    assert.equal(b.error?.code, 'rate_limited');
    assert.equal(calls, 1);
  } finally {
    console.error = original;
  }
});

test('캐시: 동시에 부르면 외부 호출은 한 번만', async () => {
  const key = `inflight-${Math.random()}`;
  let calls = 0;
  let release: (v: number) => void = () => {};
  const load = () => {
    calls++;
    return new Promise<number>((r) => (release = r));
  };
  const a = cachedSource(key, 60_000, load);
  const b = cachedSource(key, 60_000, load);
  release(7);
  const [ra, rb] = await Promise.all([a, b]);
  assert.equal(calls, 1);
  assert.equal(ra.data, 7);
  assert.equal(rb.data, 7);
});

test('관리자 화면 경로 판별 (분석 수집 제외용)', () => {
  assert.equal(isAdminPath('/admin'), true);
  assert.equal(isAdminPath('/admin/errors'), true);
  assert.equal(isAdminPath('/administrator'), false);
  assert.equal(isAdminPath('/'), false);
});

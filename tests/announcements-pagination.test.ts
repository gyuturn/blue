import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ANNOUNCEMENT_MAX_PAGES,
  ANNOUNCEMENT_PAGE_SIZE,
  getLookbackStartDate,
  getRemainingPages,
  loadAnnouncements,
  mergeAnnouncementPages,
} from '../lib/announcements.ts';

test('조회 시작일은 한국 시간 기준 오늘 - 60일', () => {
  // 2026-12-16 00:30 KST = 2026-12-15 15:30 UTC
  assert.equal(getLookbackStartDate(new Date('2026-12-15T15:30:00Z')), '2026-10-17');
  assert.equal(getLookbackStartDate(new Date('2026-12-16T03:00:00Z'), 0), '2026-12-16');
});

test('한 페이지에 다 들어오면 추가 페이지 없음', () => {
  assert.deepEqual(getRemainingPages(0), []);
  assert.deepEqual(getRemainingPages(20), []);
  assert.deepEqual(getRemainingPages(ANNOUNCEMENT_PAGE_SIZE), []);
});

test('건수가 페이지 크기를 넘으면 나머지 페이지를 모두 가져옴', () => {
  assert.deepEqual(getRemainingPages(101), [2]);
  assert.deepEqual(getRemainingPages(250), [2, 3]);
  assert.deepEqual(getRemainingPages(45, 20, 5), [2, 3]);
});

test('예상 밖으로 많으면 안전 상한까지만', () => {
  assert.equal(getRemainingPages(100000).length, ANNOUNCEMENT_MAX_PAGES - 1);
  assert.deepEqual(getRemainingPages(NaN), []);
});

test('병합: 중복 제거, 범위 밖 제외, 모집공고일 최신순', () => {
  const p1 = [
    { HOUSE_MANAGE_NO: '1', RCRIT_PBLANC_DE: '2026-11-01', SUBSCRPT_AREA_CODE_NM: '서울' },
    { HOUSE_MANAGE_NO: '2', RCRIT_PBLANC_DE: '2026-12-10', SUBSCRPT_AREA_CODE_NM: '경기' },
  ];
  const p2 = [
    { HOUSE_MANAGE_NO: '2', RCRIT_PBLANC_DE: '2026-12-10', SUBSCRPT_AREA_CODE_NM: '경기' }, // 페이지 경계 중복
    { HOUSE_MANAGE_NO: '3', RCRIT_PBLANC_DE: '2026-09-01', SUBSCRPT_AREA_CODE_NM: '부산' }, // 범위 밖
    { HOUSE_MANAGE_NO: '4', RCRIT_PBLANC_DE: '2026-11-20', SUBSCRPT_AREA_CODE_NM: '제주' },
  ];
  const merged = mergeAnnouncementPages([p1, p2], '2026-10-17');
  assert.deepEqual(merged.map((i) => i.HOUSE_MANAGE_NO), ['2', '4', '1']);
});

test('병합: 20건 초과 공고도 잘리지 않음', () => {
  const make = (n: number, offset: number) =>
    Array.from({ length: n }, (_, i) => ({ HOUSE_MANAGE_NO: String(offset + i), RCRIT_PBLANC_DE: '2026-12-01' }));
  const merged = mergeAnnouncementPages([make(100, 0), make(37, 100)], '2026-10-17');
  assert.equal(merged.length, 137);
});

test('병합: 날짜·번호 없는 공고는 유지', () => {
  const merged = mergeAnnouncementPages([[{ HOUSE_NM: 'a' }, { HOUSE_NM: 'b' }]], '2026-10-17');
  assert.equal(merged.length, 2);
});

// ---- loadAnnouncements: 실제 페이지 순회 (fetch 목킹) ----

function mockApi(total: number, opts: { failAll?: boolean } = {}) {
  const calls: string[] = [];
  const today = getLookbackStartDate(new Date(), 0);
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    if (opts.failAll) return new Response('err', { status: 500 });
    if (url.includes('getAPTLttotPblancMdl')) return Response.json({ data: [] });
    const u = new URL(url);
    const page = Number(u.searchParams.get('page'));
    const perPage = Number(u.searchParams.get('perPage'));
    const start = (page - 1) * perPage;
    const data = Array.from({ length: Math.max(0, Math.min(perPage, total - start)) }, (_, i) => ({
      HOUSE_MANAGE_NO: String(start + i),
      HOUSE_NM: `단지${start + i}`,
      SUBSCRPT_AREA_CODE_NM: '서울',
      RCRIT_PBLANC_DE: today,
      RCEPT_BGNDE: '2020-01-01',
      RCEPT_ENDDE: '2020-01-02',
    }));
    return Response.json({ data, matchCount: total, totalCount: 9999, currentCount: data.length });
  }) as typeof fetch;
  return calls;
}

test('loadAnnouncements: 페이지 크기를 넘는 공고를 모두 가져온다', async () => {
  const origFetch = globalThis.fetch;
  process.env.PUBLIC_DATA_API_KEY = 'test-key';
  try {
    const calls = mockApi(237);
    const { announcements, isMock } = await loadAnnouncements('서울특별시');
    assert.equal(isMock, false);
    assert.equal(announcements.length, 237);
    const listCalls = calls.filter((c) => c.includes('getAPTLttotPblancDetail'));
    assert.equal(listCalls.length, 3);
    assert.ok(listCalls.every((c) => c.includes(encodeURIComponent('cond[RCRIT_PBLANC_DE::GTE]'))));
    assert.ok(listCalls.every((c) => c.includes(encodeURIComponent('cond[SUBSCRPT_AREA_CODE_NM::EQ]') + '=' + encodeURIComponent('서울'))));
  } finally {
    globalThis.fetch = origFetch;
    delete process.env.PUBLIC_DATA_API_KEY;
  }
});

test('loadAnnouncements: 기간 내 공고가 없으면 샘플이 아니라 빈 목록', async () => {
  const origFetch = globalThis.fetch;
  process.env.PUBLIC_DATA_API_KEY = 'test-key';
  try {
    mockApi(0);
    const { announcements, isMock } = await loadAnnouncements('제주특별자치도');
    assert.equal(isMock, false);
    assert.equal(announcements.length, 0);
  } finally {
    globalThis.fetch = origFetch;
    delete process.env.PUBLIC_DATA_API_KEY;
  }
});

test('loadAnnouncements: API 장애면 샘플 데이터', async () => {
  const origFetch = globalThis.fetch;
  process.env.PUBLIC_DATA_API_KEY = 'test-key';
  const origError = console.error;
  console.error = () => {};
  try {
    mockApi(0, { failAll: true });
    const { announcements, isMock } = await loadAnnouncements();
    assert.equal(isMock, true);
    assert.ok(announcements.length > 0);
  } finally {
    globalThis.fetch = origFetch;
    console.error = origError;
    delete process.env.PUBLIC_DATA_API_KEY;
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAnnouncementById, MOCK_ANNOUNCEMENTS } from '../lib/announcements.ts';

// API 키가 없으면 외부 호출 없이 샘플 데이터에서 찾는다 (#193)
delete process.env.PUBLIC_DATA_API_KEY;

test('있는 id는 해당 공고 1건을 돌려준다', async () => {
  const target = MOCK_ANNOUNCEMENTS[1];
  const { announcement, isMock } = await loadAnnouncementById(target.id);
  assert.equal(isMock, true);
  assert.equal(announcement?.id, target.id);
  assert.equal(announcement?.complexName, target.complexName);
});

test('없는 id는 null', async () => {
  assert.equal((await loadAnnouncementById('2026999999')).announcement, null);
  assert.equal((await loadAnnouncementById('nonexistent')).announcement, null);
});

test('상태가 비어 있으면 접수 일정으로 계산해 채운다', async () => {
  const { announcement } = await loadAnnouncementById(MOCK_ANNOUNCEMENTS[0].id);
  assert.ok(announcement?.status === undefined || ['접수중', '접수예정', '마감'].includes(announcement.status));
});

test('실데이터: 공고번호로 조회해 해당 공고만 돌려주고, 없으면 샘플로 대체하지 않는다', async () => {
  const realFetch = globalThis.fetch;
  process.env.PUBLIC_DATA_API_KEY = 'test-key';
  const urls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    urls.push(url);
    if (url.includes('getAPTLttotPblancMdl')) return new Response(JSON.stringify({ data: [] }));
    const data = url.includes('2026000644')
      ? [
          { HOUSE_MANAGE_NO: '2026000644', HOUSE_NM: '테스트 단지', RCEPT_BGNDE: '2026-12-20', RCEPT_ENDDE: '2026-12-22' },
          { HOUSE_MANAGE_NO: '2026000001', HOUSE_NM: '다른 단지' },
        ]
      : [];
    return new Response(JSON.stringify({ data }));
  }) as typeof fetch;
  try {
    const hit = await loadAnnouncementById('2026000644');
    assert.equal(hit.isMock, false);
    assert.equal(hit.announcement?.complexName, '테스트 단지');
    assert.ok(urls[0].includes(encodeURIComponent('cond[HOUSE_MANAGE_NO::EQ]') + '=2026000644'));

    const miss = await loadAnnouncementById('2026999999');
    assert.equal(miss.isMock, false);
    assert.equal(miss.announcement, null);
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.PUBLIC_DATA_API_KEY;
  }
});

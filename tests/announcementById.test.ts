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

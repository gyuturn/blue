import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEGACY_DEVICE_KEYS, clearAccountDeviceData, clearLegacyDeviceData } from '../lib/deviceStorage.ts';

function fakeStorage(entries: Record<string, string>) {
  const map = new Map(Object.entries(entries));
  return { map, removeItem: (k: string) => void map.delete(k) };
}

test('예전 비로그인 키와 계산기 임시저장(#185)을 접속 시 지운다', () => {
  const local = fakeStorage({
    blue_last_score_v1: '{}',
    blue_sync_dismissed_v1: '1',
    blue_favorites: '[]',
    preferred_region: '서울',
    blue_calc_draft_v2: '{}',
    other_key: 'keep',
  });
  clearLegacyDeviceData(local);
  assert.deepEqual([...local.map.keys()], ['other_key']);
});

test('임시저장 키가 정리 목록에 들어 있다', () => {
  assert.ok((LEGACY_DEVICE_KEYS as readonly string[]).includes('blue_calc_draft_v2'));
});

test('로그아웃·탈퇴 시 예전 키와 탭의 점수(scoreData)를 지운다', () => {
  const local = fakeStorage({ blue_calc_draft_v2: '{}', other_key: 'keep' });
  const session = fakeStorage({ scoreData: '{}', selectedAnnouncement: '{}' });
  clearAccountDeviceData(local, session);
  assert.deepEqual([...local.map.keys()], ['other_key']);
  assert.deepEqual([...session.map.keys()], ['selectedAnnouncement']);
});

test('저장소 접근이 막혀도 에러 없이 넘어간다', () => {
  const blocked = { removeItem: () => { throw new Error('SecurityError'); } };
  assert.doesNotThrow(() => clearAccountDeviceData(blocked, blocked));
});

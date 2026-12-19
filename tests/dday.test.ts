import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getDday, getSubscriptionStatus } from '../lib/announcements.ts';

// 한국 시간 → Date (UTC로 9시간 빼서 만든다)
const kst = (iso: string) => new Date(`${iso}+09:00`);

test('#226 제보 재현: 12-19 05:30 KST에 12-22 접수 시작은 D-3', () => {
  assert.equal(getDday('2026-12-22', '2026-12-24', kst('2026-12-19T05:30:00')), 'D-3');
  // 같은 순간을 UTC로 표현해도 결과는 같다 (UTC 12-18 20:30)
  assert.equal(getDday('2026-12-22', '2026-12-24', new Date('2026-12-18T20:30:00Z')), 'D-3');
});

test('한국 자정~오전 9시(UTC로는 전날) 내내 한국 날짜 기준으로 센다', () => {
  for (const time of ['00:00:00', '00:00:01', '03:00:00', '05:30:00', '08:59:59', '09:00:00', '12:00:00', '23:59:59']) {
    assert.equal(getDday('2026-12-22', '2026-12-24', kst(`2026-12-19T${time}`)), 'D-3', time);
    assert.equal(getSubscriptionStatus('2026-12-22', '2026-12-24', kst(`2026-12-19T${time}`)), '접수예정', time);
  }
});

test('한국 자정이 지나면 바로 하루가 줄어든다', () => {
  assert.equal(getDday('2026-12-22', '2026-12-24', kst('2026-12-18T23:59:59')), 'D-4');
  assert.equal(getDday('2026-12-22', '2026-12-24', kst('2026-12-19T00:00:00')), 'D-3');
});

test('접수 시작일 새벽에는 접수중 + 마감까지 남은 일수', () => {
  const now = kst('2026-12-22T01:00:00');
  assert.equal(getSubscriptionStatus('2026-12-22', '2026-12-24', now), '접수중');
  assert.equal(getDday('2026-12-22', '2026-12-24', now), 'D-2');
});

test('접수 기간 중 새벽에는 마감까지 남은 일수', () => {
  assert.equal(getDday('2026-12-22', '2026-12-24', kst('2026-12-23T01:00:00')), 'D-1');
  assert.equal(getSubscriptionStatus('2026-12-22', '2026-12-24', kst('2026-12-23T01:00:00')), '접수중');
});

test('마감일 새벽에는 D-day + 접수중, 다음날 새벽에는 마감', () => {
  assert.equal(getDday('2026-12-22', '2026-12-24', kst('2026-12-24T02:00:00')), 'D-day');
  assert.equal(getSubscriptionStatus('2026-12-22', '2026-12-24', kst('2026-12-24T02:00:00')), '접수중');
  assert.equal(getDday('2026-12-22', '2026-12-24', kst('2026-12-25T00:30:00')), '마감');
  assert.equal(getSubscriptionStatus('2026-12-22', '2026-12-24', kst('2026-12-25T00:30:00')), '마감');
});

test('하루짜리 접수(시작=마감) 당일은 D-day', () => {
  assert.equal(getDday('2026-12-22', '2026-12-22', kst('2026-12-22T00:10:00')), 'D-day');
  assert.equal(getDday('2026-12-22', '2026-12-22', kst('2026-12-21T08:00:00')), 'D-1');
});

test('월·연 경계도 날짜 차이로 센다', () => {
  assert.equal(getDday('2027-01-02', '2027-01-05', kst('2026-12-31T04:00:00')), 'D-2');
});

test('날짜가 없거나 형식이 다르면 빈 값/일정미정', () => {
  assert.equal(getDday('', '2026-12-24'), '');
  assert.equal(getDday('미정', '2026-12-24'), '');
  assert.equal(getSubscriptionStatus('', ''), '일정미정');
  assert.equal(getSubscriptionStatus('미정', '2026-12-24'), '일정미정');
});

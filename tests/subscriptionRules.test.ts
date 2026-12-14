import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getFirstPriorityPaymentHint, isCapitalArea } from '../lib/subscriptionRules.ts';

test('수도권 판정', () => {
  assert.equal(isCapitalArea('서울특별시'), true);
  assert.equal(isCapitalArea('인천광역시'), true);
  assert.equal(isCapitalArea('경기도'), true);
  assert.equal(isCapitalArea('부산광역시'), false);
  assert.equal(isCapitalArea('세종특별자치시'), false);
  assert.equal(isCapitalArea(''), null);
});

test('납입 횟수 안내: 미입력은 빈 문자열', () => {
  assert.equal(getFirstPriorityPaymentHint(0, '서울특별시'), '');
});

test('납입 횟수 안내: 비수도권은 6회 기준', () => {
  assert.match(getFirstPriorityPaymentHint(5, '부산광역시'), /6번 이상/);
  assert.match(getFirstPriorityPaymentHint(6, '부산광역시'), /6번\)를 채웠어요/);
  assert.match(getFirstPriorityPaymentHint(11, '전라남도'), /채웠어요/);
});

test('납입 횟수 안내: 수도권은 12회 기준', () => {
  assert.match(getFirstPriorityPaymentHint(6, '경기도'), /12번 이상/);
  assert.match(getFirstPriorityPaymentHint(11, '인천광역시'), /12번 이상/);
  assert.match(getFirstPriorityPaymentHint(12, '경기도'), /12번\)를 채웠어요/);
});

test('납입 횟수 안내: 서울은 규제지역 24번 가능성을 먼저 안내', () => {
  assert.match(getFirstPriorityPaymentHint(12, '서울특별시'), /24번이 필요할 수 있어요/);
  assert.doesNotMatch(getFirstPriorityPaymentHint(12, '서울특별시'), /채웠어요/);
});

test('납입 횟수 안내: 지역 미입력은 세 기준 모두 안내', () => {
  const hint = getFirstPriorityPaymentHint(3, '');
  assert.match(hint, /수도권 12번/);
  assert.match(hint, /6번/);
  assert.match(hint, /24번/);
});

test('납입 횟수 안내: 24회 이상은 지역과 무관하게 충족', () => {
  assert.match(getFirstPriorityPaymentHint(24, ''), /채웠어요/);
  assert.match(getFirstPriorityPaymentHint(100, '서울특별시'), /채웠어요/);
});

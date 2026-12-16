import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkDeposit,
  estimateRecognizedTotal,
  getDepositRegionGroup,
  getDepositSummary,
  getFirstPriorityPaymentHint,
  isCapitalArea,
} from '../lib/subscriptionRules.ts';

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

test('납입 횟수 안내: 경기는 투기과열지구 15곳 24번 안내 포함', () => {
  assert.match(getFirstPriorityPaymentHint(5, '경기도'), /12번 이상/);
  assert.match(getFirstPriorityPaymentHint(5, '경기도'), /과천.*24번/);
  assert.match(getFirstPriorityPaymentHint(12, '경기도'), /단, .*24번/);
  assert.doesNotMatch(getFirstPriorityPaymentHint(12, '인천광역시'), /과천/);
});

test('납입 횟수 안내: 서울은 전역 투기과열지구 24번', () => {
  assert.match(getFirstPriorityPaymentHint(12, '서울특별시'), /전역이 투기과열지구라 .*24번이 필요해요/);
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

test('예치금 지역 그룹', () => {
  assert.equal(getDepositRegionGroup('서울특별시'), 'seoulBusan');
  assert.equal(getDepositRegionGroup('부산광역시'), 'seoulBusan');
  assert.equal(getDepositRegionGroup('인천광역시'), 'metro');
  assert.equal(getDepositRegionGroup('울산광역시'), 'metro');
  assert.equal(getDepositRegionGroup('세종특별자치시'), 'other');
  assert.equal(getDepositRegionGroup('경기도'), 'other');
  assert.equal(getDepositRegionGroup(''), null);
});

test('예치금 판정: 미입력이면 null', () => {
  assert.equal(checkDeposit('', 1000), null);
  assert.equal(checkDeposit('서울특별시', 0), null);
  assert.equal(getDepositSummary('서울특별시', 0), null);
});

test('예치금 판정: 서울 경계값', () => {
  const rows = checkDeposit('서울특별시', 300)!;
  assert.deepEqual(rows.map((r) => r.required), [300, 600, 1000, 1500]);
  assert.equal(rows[0].ok, true);
  assert.equal(rows[0].shortfall, 0);
  assert.equal(rows[1].ok, false);
  assert.equal(rows[1].shortfall, 300);

  const short = checkDeposit('서울특별시', 299)!;
  assert.equal(short[0].ok, false);
  assert.equal(short[0].shortfall, 1);
});

test('예치금 판정: 지역별 기준표', () => {
  assert.deepEqual(checkDeposit('대전광역시', 1)!.map((r) => r.required), [250, 400, 700, 1000]);
  assert.deepEqual(checkDeposit('경기도', 1)!.map((r) => r.required), [200, 300, 400, 500]);
  assert.ok(checkDeposit('경기도', 500)!.every((r) => r.ok));
});

test('예치금 요약 문구', () => {
  assert.equal(getDepositSummary('서울특별시', 1500)!.tone, 'plus');
  const mid = getDepositSummary('서울특별시', 700)!;
  assert.equal(mid.tone, 'info');
  assert.match(mid.text, /102㎡ 이하까지/);
  const low = getDepositSummary('서울특별시', 100)!;
  assert.equal(low.tone, 'minus');
  assert.match(low.text, /200만 원 부족/);
});

test('인정 저축 총액: 미입력이면 null', () => {
  const now = new Date(2026, 11, 14);
  assert.equal(estimateRecognizedTotal(undefined, 10, now), null);
  assert.equal(estimateRecognizedTotal(0, 10, now), null);
  assert.equal(estimateRecognizedTotal(10, 0, now), null);
});

test('인정 저축 총액: 2024년 11월 이후는 25만, 그 전은 10만까지', () => {
  const now = new Date(2026, 11, 14); // 2026-12 → 2024-11부터 26개월
  assert.equal(estimateRecognizedTotal(25, 26, now), 26 * 25);
  assert.equal(estimateRecognizedTotal(50, 26, now), 26 * 25); // 한도 초과분 불인정
  assert.equal(estimateRecognizedTotal(25, 36, now), 26 * 25 + 10 * 10); // 개정 전 10회는 10만까지
  assert.equal(estimateRecognizedTotal(5, 36, now), 36 * 5);
});

test('인정 저축 총액: 개정 당월(2024-11) 경계', () => {
  assert.equal(estimateRecognizedTotal(25, 3, new Date(2024, 10, 1)), 25 + 2 * 10);
  assert.equal(estimateRecognizedTotal(25, 2, new Date(2024, 9, 31)), 2 * 10);
});

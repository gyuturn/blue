import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adultStartIndex,
  calculateSubscriptionScore,
  calculateTotalScore,
  getRecognizedSubscriptionMonths,
} from '../lib/calculator.ts';
import type { EligibilityInput } from '../types/index.ts';

const NOW = new Date(2026, 11, 15); // 2026-12

test('성년 시작월(보수안): 19세 생일 달 다음 달', () => {
  assert.equal(adultStartIndex('2000-03'), 2019 * 12 + 3); // 2019-04
  assert.equal(adultStartIndex(''), null);
  assert.equal(adultStartIndex('abc'), null);
});

test('미성년 가입기간 상한: 공식 조사 예시 (기준월 2026-12)', () => {
  const cases: [string, string, number, number][] = [
    ['1999-03', '2018-04', 104, 10], // 성년 후 가입
    ['2008-03', '2023-03', 45, 5], // 2023년 이전 미성년 10개월 → 보정 없음
    ['2005-03', '2008-05', 59, 6], // 2023년 이전 188개월 → 24개월
    ['1994-12', '2000-01', 179, 16], // 19세 생일 달 경계
    ['2000-03', '2015-03', 116, 11], // 2023년 이전 49개월 → 24개월
  ];
  for (const [birth, join, months, score] of cases) {
    const r = getRecognizedSubscriptionMonths(join, birth, NOW)!;
    assert.equal(r.recognized, months, `${birth}/${join} 인정 개월`);
    assert.equal(calculateSubscriptionScore(join, NOW, birth), score, `${birth}/${join} 점수`);
  }
});

test('미성년 가입기간 상한: 보정 여부 표시', () => {
  assert.equal(getRecognizedSubscriptionMonths('2018-04', '1999-03', NOW)!.capped, false);
  assert.equal(getRecognizedSubscriptionMonths('2023-03', '2008-03', NOW)!.capped, false);
  const r = getRecognizedSubscriptionMonths('2008-05', '2005-03', NOW)!;
  assert.equal(r.capped, true);
  assert.equal(r.elapsed, 18 * 12 + 7);
});

test('미성년 가입기간 상한: 2024년 이후 미성년 기간 포함 60개월 상한', () => {
  // 경과 개월은 기존 getSubscriptionMonths와 같이 월 차이로 센다 (2024-01 → 2026-12 = 35개월)
  // 2012-01생, 2020-01 가입: 2024 전 48개월 → 24, 이후 35개월 → 59
  assert.equal(getRecognizedSubscriptionMonths('2020-01', '2012-01', NOW)!.recognized, 59);
  // 기준월 2027-02이면 24 + 37 = 61 → 60개월 상한
  assert.equal(getRecognizedSubscriptionMonths('2020-01', '2012-01', new Date(2027, 1, 1))!.recognized, 60);
  // 2015-01생, 2023-01 가입: 2024 전 12개월 + 이후 35개월 = 47 (상한 미만, 보정 없음)
  const r = getRecognizedSubscriptionMonths('2023-01', '2015-01', NOW)!;
  assert.equal(r.recognized, 47);
  assert.equal(r.capped, false);
});

test('생년월 미입력·잘못된 값이면 보정 없음', () => {
  assert.equal(calculateSubscriptionScore('2008-05', NOW, ''), 17);
  assert.equal(calculateSubscriptionScore('2008-05', NOW, 'x'), 17);
  assert.equal(calculateSubscriptionScore('2008-05', NOW), 17);
});

test('총점 계산에 미성년 상한 반영', () => {
  const input: EligibilityInput = {
    isHomeless: true,
    birthDate: '2005-03',
    homelessYears: 0,
    dependentsCount: 0,
    subscriptionStartDate: '2008-05',
    subscriptionPaymentCount: 0,
    subscriptionBalance: 0,
    region: '',
    isMarried: false,
    marriageDate: '',
    childrenCount: 0,
    hasRecentChild: false,
  };
  const r = calculateTotalScore(input);
  assert.ok(r.subscriptionScore < 17, '미성년 상한으로 17점보다 낮아야 함');
});

test('엣지: 가입월이 미래이거나 출생보다 앞서도 점수가 부풀지 않음', () => {
  assert.equal(getRecognizedSubscriptionMonths('2027-05', '2010-01', NOW)!.recognized, 0);
  assert.equal(calculateSubscriptionScore('2027-05', NOW, '2010-01'), 1);
  // 출생 전 가입(잘못된 입력): 2024 전 미성년 상한 24개월 + 이후 기간
  const r = getRecognizedSubscriptionMonths('2000-01', '2010-01', NOW)!;
  assert.ok(r.recognized <= 24 + 35);
});

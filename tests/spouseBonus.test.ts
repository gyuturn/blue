import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSpouseBonus,
  calculateSubscriptionBreakdown,
  calculateTotalScore,
  spouseBonusFromMonths,
  startDateFromMonths,
} from '../lib/calculator.ts';
import type { EligibilityInput } from '../types/index.ts';

const NOW = new Date(2026, 11, 15); // 2026-12
const ago = (months: number) => startDateFromMonths(months, NOW);

test('배우자 가산점: 가입기간 50%를 점수표에 넣어 최대 3점', () => {
  assert.equal(spouseBonusFromMonths(null), 0);
  assert.equal(spouseBonusFromMonths(0), 1);
  assert.equal(spouseBonusFromMonths(6), 1); // 50% = 3개월
  assert.equal(spouseBonusFromMonths(11), 1);
  assert.equal(spouseBonusFromMonths(12), 2); // 50% = 6개월
  assert.equal(spouseBonusFromMonths(23), 2);
  assert.equal(spouseBonusFromMonths(24), 3); // 50% = 12개월
  assert.equal(spouseBonusFromMonths(120), 3);
});

test('배우자 가산점: 미입력·잘못된 값·미래 가입월은 0점', () => {
  assert.equal(calculateSpouseBonus(undefined, NOW), 0);
  assert.equal(calculateSpouseBonus('', NOW), 0);
  assert.equal(calculateSpouseBonus('abc', NOW), 0);
  assert.equal(calculateSpouseBonus('2027-03', NOW), 0);
  assert.equal(calculateSpouseBonus('2026-12', NOW), 1);
});

function breakdown(ownMonths: number, spouseMonths: number | null, isMarried = true) {
  return calculateSubscriptionBreakdown(
    {
      subscriptionStartDate: ago(ownMonths),
      birthDate: '',
      isMarried,
      spouseSubscriptionStartDate: spouseMonths === null ? undefined : ago(spouseMonths),
    },
    NOW,
  );
}

test('통장 점수 합산: 공식 조사 예시', () => {
  assert.deepEqual(breakdown(120, 72), { own: 12, spouse: 3, total: 15 });
  assert.deepEqual(breakdown(60, 60), { own: 7, spouse: 3, total: 10 });
  assert.deepEqual(breakdown(168, 72), { own: 16, spouse: 3, total: 17 });
  assert.deepEqual(breakdown(192, 60), { own: 17, spouse: 3, total: 17 });
  assert.deepEqual(breakdown(36, 12), { own: 5, spouse: 2, total: 7 });
  assert.deepEqual(breakdown(36, 6), { own: 5, spouse: 1, total: 6 });
});

test('통장 점수 합산: 미혼이면 배우자 값 무시, 기혼+배우자 필드 없음은 본인 점수 그대로', () => {
  assert.deepEqual(breakdown(36, 72, false), { own: 5, spouse: 0, total: 5 });
  assert.deepEqual(breakdown(36, null, true), { own: 5, spouse: 0, total: 5 });
});

test('총점에 배우자 가산점 반영', () => {
  const input: EligibilityInput = {
    isHomeless: true,
    birthDate: '',
    homelessYears: 0,
    dependentsCount: 0,
    subscriptionStartDate: startDateFromMonths(66), // 5년 6개월 → 7점 (월 경계에서 흔들리지 않게)
    subscriptionPaymentCount: 0,
    subscriptionBalance: 0,
    region: '',
    isMarried: true,
    marriageDate: '',
    childrenCount: 0,
    hasRecentChild: false,
    spouseSubscriptionStartDate: startDateFromMonths(78), // 3점
  };
  assert.equal(calculateTotalScore(input).subscriptionScore, 10);
  assert.equal(calculateTotalScore({ ...input, isMarried: false }).subscriptionScore, 7);
});

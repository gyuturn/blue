import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answeredFromSnapshot } from '../lib/calculatorPrefill.ts';
import { getFirstIncompleteStep, getScoreSoFar, kstMonth, type ExplicitField } from '../lib/calculatorSteps.ts';
import { calculateTotalScore } from '../lib/calculator.ts';
import type { EligibilityInput } from '../types/index.ts';

const now = new Date(2026, 11, 29);
const saved: EligibilityInput = {
  isHomeless: true,
  birthDate: '1990-01',
  homelessYears: 6,
  dependentsCount: 0,
  hasSubscriptionAccount: true,
  subscriptionStartDate: '2015-01',
  subscriptionPaymentCount: 100,
  subscriptionBalance: 500,
  region: '서울특별시',
  isMarried: false,
  marriageDate: '',
  childrenCount: 0,
  hasRecentChild: false,
};
const soFar = (step: number, input: EligibilityInput, answered: ExplicitField[]) =>
  getScoreSoFar(step, calculateTotalScore(input), input, new Set(answered), now);

test('#252 다 채운 지난 입력은 다시 묻지 않는다', () => {
  assert.equal(getFirstIncompleteStep(saved, answeredFromSnapshot(saved), now), null);
  const parent = { ...saved, childrenCount: 1 };
  assert.ok(answeredFromSnapshot(parent).has('hasRecentChild'));
  assert.equal(getFirstIncompleteStep(parent, answeredFromSnapshot(parent), now), null);
});

test('#252 저장값만으로 알 수 없는 답은 다시 묻는다', () => {
  assert.ok(!answeredFromSnapshot(saved).has('hasRecentChild'));
  const legacy = { ...saved, hasSubscriptionAccount: undefined };
  assert.equal(getFirstIncompleteStep(legacy, answeredFromSnapshot(legacy), now), 1);
  const married = { ...saved, isMarried: true, marriageDate: '2020-05' };
  assert.ok(!answeredFromSnapshot(married).has('dependentsCount'));
  assert.equal(getFirstIncompleteStep(married, answeredFromSnapshot(married), now), 3);
});

test('#252 3단계: 가족 수를 답하기 전에는 5점을 더하지 않는다', () => {
  const { homelessScore } = calculateTotalScore(saved);
  assert.equal(soFar(3, saved, []), homelessScore);
  assert.equal(soFar(3, saved, ['dependentsCount']), homelessScore + 5);
  assert.equal(soFar(2, saved, ['dependentsCount']), homelessScore);
});

test('#252 4단계: 통장 답과 올바른 가입월이 있어야 통장 점수를 더한다', () => {
  const { homelessScore, totalScore } = calculateTotalScore(saved);
  const before = homelessScore + 5;
  assert.equal(soFar(4, saved, ['dependentsCount']), before);
  for (const subscriptionStartDate of ['', '2015', '2999-01']) {
    assert.equal(soFar(4, { ...saved, subscriptionStartDate }, ['dependentsCount', 'hasSubscriptionAccount']), before);
  }
  assert.equal(soFar(4, saved, ['dependentsCount', 'hasSubscriptionAccount']), totalScore);
  assert.equal(
    soFar(4, { ...saved, hasSubscriptionAccount: false }, ['dependentsCount', 'hasSubscriptionAccount']),
    before,
  );
});

test('#252 이번 달은 한국 시간 기준이다', () => {
  assert.equal(kstMonth(new Date('2026-12-31T14:59:59Z')), '2026-12');
  assert.equal(kstMonth(new Date('2026-12-31T15:00:00Z')), '2027-01');
});

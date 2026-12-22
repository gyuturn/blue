import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getMissingField } from '../lib/calculatorSteps.ts';
import { calculateSpecialSupply, canUseScore, calculateTotalScore } from '../lib/calculator.ts';
import type { EligibilityInput } from '../types/index.ts';

const now = new Date(2026, 11, 22);
const blank: EligibilityInput = {
  isHomeless: true,
  birthDate: '',
  homelessYears: 0,
  dependentsCount: 0,
  hasSubscriptionAccount: true,
  subscriptionStartDate: '',
  subscriptionPaymentCount: 0,
  subscriptionBalance: 0,
  region: '',
  isMarried: false,
  marriageDate: '',
  childrenCount: 0,
  hasRecentChild: false,
};
const field = (step: Parameters<typeof getMissingField>[0], over: Partial<EligibilityInput> = {}) =>
  getMissingField(step, { ...blank, ...over }, now)?.fieldId ?? null;

test('집: 무주택이면 생년월 필수, 유주택이면 통과', () => {
  assert.equal(field('home'), 'birthDate');
  assert.equal(field('home', { birthDate: '1990-01' }), null);
  assert.equal(field('home', { isHomeless: false }), null);
});

test('날짜: 형식이 틀리거나 미래면 막고 이번 달은 허용', () => {
  for (const birthDate of ['1990', '1990-13', '0001-01', '2027-01']) assert.equal(field('home', { birthDate }), 'birthDate');
  assert.equal(field('marriage', { isMarried: true, marriageDate: '2026-12' }), null);
});

test('결혼: 기혼이면 혼인신고 연월 필수', () => {
  assert.equal(field('marriage'), null);
  assert.equal(field('marriage', { isMarried: true }), 'marriageDate');
});

test('청약통장: 가입기간 → 횟수 → 잔액 순으로 필수', () => {
  const step = 'subscription_account';
  assert.equal(field(step), 'subscriptionPeriodYears');
  assert.equal(field(step, { subscriptionStartDate: '2020-01' }), 'subscriptionPaymentCount');
  assert.equal(field(step, { subscriptionStartDate: '2020-01', subscriptionPaymentCount: 10 }), 'subscriptionBalance');
  assert.equal(
    field(step, { subscriptionStartDate: '2020-01', subscriptionPaymentCount: 10, subscriptionBalance: 100 }),
    null,
  );
});

test('통장이 없으면 넘어갈 수 있고 통장 점수·특별공급은 0점·해당 없음', () => {
  const input = { ...blank, hasSubscriptionAccount: false, isMarried: true, marriageDate: '2025-01', childrenCount: 3 };
  assert.equal(getMissingField('subscription_account', input, now), null);
  assert.equal(calculateTotalScore(input).subscriptionScore, 0);
  assert.deepEqual(calculateSpecialSupply(input), { newlyWed: false, firstHome: false, multiChild: false });
});

test('사는 곳은 필수, 가족·자녀는 0명도 통과', () => {
  assert.equal(field('region'), 'region-options');
  assert.equal(field('region', { region: '경기도' }), null);
  assert.equal(field('family'), null);
  assert.equal(field('children'), null);
});

test('날짜를 적었는데 형식이 틀리면 형식을 알려준다', () => {
  assert.match(getMissingField('home', { ...blank, birthDate: '199001' }, now)!.message, /1990-01처럼/);
  assert.equal(field('subscription_account', { subscriptionStartDate: '2027-01' }), 'subscriptionStartDate');
});

test('가점제 사용 가능 여부: 유주택·통장 없음은 불가, 이전 저장값(모름)은 가능', () => {
  assert.equal(canUseScore({ isHomeless: false }), false);
  assert.equal(canUseScore({ isHomeless: true, hasSubscriptionAccount: false }), false);
  assert.equal(canUseScore({ isHomeless: true }), true);
});

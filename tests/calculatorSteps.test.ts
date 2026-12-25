import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXPLICIT_FIELDS, getFirstIncompleteStep, getMissingField, type ExplicitField } from '../lib/calculatorSteps.ts';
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
  getMissingField(step, { ...blank, ...over }, undefined, now)?.fieldId ?? null;

test('집: 집이 있든 없든 생년월 필수', () => {
  assert.equal(field('home'), 'birthDate');
  assert.equal(field('home', { birthDate: '1990-01' }), null);
  assert.equal(field('home', { isHomeless: false }), 'birthDate');
  assert.equal(field('home', { isHomeless: false, birthDate: '1990-01' }), null);
});

test('날짜: 형식이 틀리거나 미래면 막고, 생년월은 이번 달도 막는다', () => {
  for (const birthDate of ['1990', '1990-13', '0001-01', '2027-01', '2026-12']) assert.equal(field('home', { birthDate }), 'birthDate');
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
  assert.equal(getMissingField('subscription_account', input, undefined, now), null);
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
  assert.match(getMissingField('home', { ...blank, birthDate: '199001' }, undefined, now)!.message, /1990-01처럼/);
  assert.equal(field('subscription_account', { subscriptionStartDate: '2027-01' }), 'subscriptionStartDate');
});

test('가점제 사용 가능 여부: 유주택·통장 없음은 불가, 이전 저장값(모름)은 가능', () => {
  assert.equal(canUseScore({ isHomeless: false }), false);
  assert.equal(canUseScore({ isHomeless: true, hasSubscriptionAccount: false }), false);
  assert.equal(canUseScore({ isHomeless: true }), true);
});

test('미리 골라 둔 기본값만으로는 어느 단계도 넘어갈 수 없다 (#250)', () => {
  const none = new Set<ExplicitField>();
  const full = {
    ...blank, birthDate: '1990-01', region: '경기도',
    subscriptionStartDate: '2020-01', subscriptionPaymentCount: 10, subscriptionBalance: 100,
  };
  const expected = {
    home: 'home-options', marriage: 'marriage-options', family: 'family-count',
    subscription_account: 'account-options', children: 'children-count',
  } as const;
  for (const [step, id] of Object.entries(expected)) {
    assert.equal(getMissingField(step as keyof typeof expected, full, none, now)?.fieldId, id);
  }
  assert.equal(getFirstIncompleteStep(full, none, now), 1);
  assert.equal(getFirstIncompleteStep(full, new Set(EXPLICIT_FIELDS), now), null);
});

test('자녀가 있으면 최근 출산 여부도 필수, 없으면 묻지 않는다', () => {
  const answered = new Set<ExplicitField>(['childrenCount']);
  assert.equal(getMissingField('children', { ...blank, childrenCount: 1 }, answered, now)?.fieldId, 'recent-child-options');
  assert.equal(getMissingField('children', blank, answered, now), null);
});

test('앞뒤가 안 맞는 값은 막는다', () => {
  assert.equal(field('family', { isMarried: true }), 'family-count');
  assert.equal(field('family', { isMarried: true, dependentsCount: 1 }), null);
  assert.equal(field('marriage', { birthDate: '1990-01', isMarried: true, marriageDate: '1995-01' }), 'marriageDate');
  const account = { birthDate: '1990-01', subscriptionPaymentCount: 10, subscriptionBalance: 100 };
  assert.equal(field('subscription_account', { ...account, subscriptionStartDate: '1980-01' }), 'subscriptionPeriodYears');
  assert.equal(
    field('subscription_account', { ...account, subscriptionStartDate: '2020-01', subscriptionPaymentCount: 1.5 }),
    'subscriptionPaymentCount',
  );
});

test('결과 링크: 필수 정보가 빠지면 몇 단계인지 알려준다', () => {
  assert.equal(getFirstIncompleteStep(blank, undefined, now), 1);
  assert.equal(getFirstIncompleteStep({ ...blank, birthDate: '1990-01' }, undefined, now), 4);
});

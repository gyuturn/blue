// QA 체크리스트 #165 'D. 가점 계산 정확도' (기준월 2026-12) 회귀 테스트 (#201)
// 운영에서는 계산기가 로그인 게이트(#175) 뒤에 있어 비로그인 QA로 검증할 수 없으므로 단위 테스트로 고정한다.
// 무주택 기간 계산은 내부에서 new Date()를 쓰므로 Date를 2026-12-16으로 고정한다.
import { test, mock, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  calcHomelessStartDate,
  calcHomelessYearsFromPolicy,
  calculateDependentsScore,
  calculateTotalScore,
  startDateFromMonths,
  subscriptionScoreFromMonths,
} from '../lib/calculator.ts';
import type { EligibilityInput } from '../types/index.ts';

before(() => {
  mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 16) });
});
after(() => {
  mock.timers.reset();
});

// 계산기 화면(app/calculator/page.tsx updateInput)과 같은 방식으로 입력을 만든다
function makeInput(p: {
  isHomeless: boolean;
  birthDate?: string;
  isMarried?: boolean;
  marriageDate?: string;
  dependentsCount?: number;
  subscriptionMonths?: number | null;
}): EligibilityInput {
  const birthDate = p.birthDate ?? '';
  const isMarried = p.isMarried ?? false;
  const marriageDate = p.marriageDate ?? '';
  return {
    isHomeless: p.isHomeless,
    birthDate,
    homelessYears: calcHomelessYearsFromPolicy(birthDate, isMarried, marriageDate),
    dependentsCount: p.dependentsCount ?? 0,
    subscriptionStartDate:
      p.subscriptionMonths == null ? '' : startDateFromMonths(p.subscriptionMonths, new Date()),
    subscriptionPaymentCount: 0,
    subscriptionBalance: 0,
    region: '서울특별시',
    isMarried,
    marriageDate,
    childrenCount: 0,
    hasRecentChild: false,
  };
}

test('Date 고정 확인: 기준월 2026-12', () => {
  const now = new Date();
  assert.equal(now.getFullYear(), 2026);
  assert.equal(now.getMonth(), 11);
});

test('D-01 유주택, 가족 0명, 통장 미입력 → 0 + 5 + 1 = 6점, C', () => {
  const r = calculateTotalScore(makeInput({ isHomeless: false, birthDate: '1990-01', subscriptionMonths: null }));
  assert.deepEqual([r.homelessScore, r.dependentsScore, r.subscriptionScore, r.totalScore, r.tier], [0, 5, 1, 6, 'C']);
});

test('D-02 무주택 1990-01생 미혼, 가족 3명, 통장 10년 → 14 + 20 + 12 = 46점, B', () => {
  const r = calculateTotalScore(
    makeInput({ isHomeless: true, birthDate: '1990-01', dependentsCount: 3, subscriptionMonths: 120 }),
  );
  assert.deepEqual([r.homelessScore, r.dependentsScore, r.subscriptionScore, r.totalScore, r.tier], [14, 20, 12, 46, 'B']);
});

test('D-03 무주택 1970-01생 미혼, 가족 6명, 통장 15년 → 32 + 35 + 17 = 84점, S', () => {
  const r = calculateTotalScore(
    makeInput({ isHomeless: true, birthDate: '1970-01', dependentsCount: 6, subscriptionMonths: 180 }),
  );
  assert.deepEqual([r.homelessScore, r.dependentsScore, r.subscriptionScore, r.totalScore, r.tier], [32, 35, 17, 84, 'S']);
});

test('D-04 무주택 1997-01생 미혼(만 30세 전) → 무주택 0점, 산정 시작일 없음', () => {
  assert.equal(calcHomelessStartDate('1997-01', false, ''), null);
  const r = calculateTotalScore(makeInput({ isHomeless: true, birthDate: '1997-01' }));
  assert.equal(r.homelessScore, 0);
});

test('D-05 무주택 1997-01생, 2020-03 혼인 → 혼인일 기준 6년 9개월 → 무주택 14점', () => {
  const start = calcHomelessStartDate('1997-01', true, '2020-03');
  assert.ok(start);
  assert.equal(start.getFullYear(), 2020);
  assert.equal(start.getMonth(), 2);
  assert.equal(calcHomelessYearsFromPolicy('1997-01', true, '2020-03'), 81 / 12);
  const r = calculateTotalScore(makeInput({ isHomeless: true, birthDate: '1997-01', isMarried: true, marriageDate: '2020-03' }));
  assert.equal(r.homelessScore, 14);
});

test('D-06 무주택 1996-06생 미혼(30세 된 지 6개월) → 무주택 2점', () => {
  assert.equal(calcHomelessYearsFromPolicy('1996-06', false, ''), 0.5);
  const r = calculateTotalScore(makeInput({ isHomeless: true, birthDate: '1996-06' }));
  assert.equal(r.homelessScore, 2);
});

test('D-07 통장 5 / 6 / 11 / 12개월 → 1 / 2 / 2 / 3점', () => {
  const scores = [5, 6, 11, 12].map(
    (m) => calculateTotalScore(makeInput({ isHomeless: false, subscriptionMonths: m })).subscriptionScore,
  );
  assert.deepEqual(scores, [1, 2, 2, 3]);
  assert.deepEqual([5, 6, 11, 12].map(subscriptionScoreFromMonths), [1, 2, 2, 3]);
});

test('D-08 통장 14년 11개월 / 15년 / 20년 → 16 / 17 / 17점', () => {
  const scores = [179, 180, 240].map(
    (m) => calculateTotalScore(makeInput({ isHomeless: false, subscriptionMonths: m })).subscriptionScore,
  );
  assert.deepEqual(scores, [16, 17, 17]);
});

test('D-09 가족 0~6명 → 5 / 10 / 15 / 20 / 25 / 30 / 35점', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(calculateDependentsScore), [5, 10, 15, 20, 25, 30, 35]);
  assert.equal(calculateDependentsScore(7), 35);
});

test('D-10 등급 경계 39 / 40 / 54 / 55 / 69 / 70점 → C / B / B / A / A / S', () => {
  // 산정 시작일이 있는 1970-01생으로 두고, 무주택 연수를 직접 지정해 경계 합계를 맞춘다
  const cases: { homelessYears: number; dependents: number; months: number; total: number; tier: string }[] = [
    { homelessYears: 10, dependents: 0, months: 120, total: 39, tier: 'C' }, // 22 + 5 + 12
    { homelessYears: 10, dependents: 0, months: 132, total: 40, tier: 'B' }, // 22 + 5 + 13
    { homelessYears: 15, dependents: 1, months: 120, total: 54, tier: 'B' }, // 32 + 10 + 12
    { homelessYears: 15, dependents: 1, months: 132, total: 55, tier: 'A' }, // 32 + 10 + 13
    { homelessYears: 15, dependents: 4, months: 120, total: 69, tier: 'A' }, // 32 + 25 + 12
    { homelessYears: 15, dependents: 4, months: 132, total: 70, tier: 'S' }, // 32 + 25 + 13
  ];
  for (const c of cases) {
    const input = makeInput({ isHomeless: true, birthDate: '1970-01', dependentsCount: c.dependents, subscriptionMonths: c.months });
    input.homelessYears = c.homelessYears;
    const r = calculateTotalScore(input);
    assert.equal(r.totalScore, c.total, `${c.total}점 합계`);
    assert.equal(r.tier, c.tier, `${c.total}점 등급`);
  }
});

test('D-11 합계 = 항목별 점수의 합', () => {
  const r = calculateTotalScore(
    makeInput({ isHomeless: true, birthDate: '1990-01', dependentsCount: 3, subscriptionMonths: 120 }),
  );
  assert.equal(r.totalScore, r.homelessScore + r.dependentsScore + r.subscriptionScore);
});

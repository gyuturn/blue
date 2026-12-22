import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getCompetitionAnalysis } from '../lib/announcements.ts';
import { calculateSpecialSupply, calculateTotalScore } from '../lib/calculator.ts';
import type { Announcement, EligibilityInput } from '../types/index.ts';

const base: Announcement = {
  id: 'g-1',
  complexName: '테스트 단지',
  builder: '테스트건설',
  region: '경기',
  announcementDate: '2026-12-01',
  subscriptionStartDate: '2026-12-28',
  subscriptionEndDate: '2026-12-30',
  houseType: 'APT',
};
const publicSale: Announcement = { ...base, supplyKind: '국민' };
const privateSale: Announcement = {
  ...base,
  supplyKind: '민영',
  regulation: { speculationOverheated: false, adjustedArea: false, priceCap: false },
};
const noAccount = { subscriptionStartDate: '', subscriptionPaymentCount: 0, subscriptionBalance: 0 };

function analyze(a: Announcement, over: Partial<EligibilityInput>) {
  const input: EligibilityInput = {
    isHomeless: true,
    birthDate: '1990-01',
    homelessYears: 6,
    dependentsCount: 0,
    subscriptionStartDate: '2015-01',
    subscriptionPaymentCount: 100,
    subscriptionBalance: 1000,
    region: '경기도',
    isMarried: false,
    marriageDate: '',
    childrenCount: 0,
    hasRecentChild: false,
    ...over,
  };
  return getCompetitionAnalysis(a, {
    input,
    result: calculateTotalScore(input),
    specialSupply: calculateSpecialSupply(input),
    savedAt: 0,
  });
}

test('공공분양: 집이 있으면 신청 불가이고 이유를 정확히 알려준다', () => {
  const r = analyze(publicSale, { isHomeless: false });
  assert.equal(r.level, 'notApplicable');
  assert.match(r.reasons[0].text, /무주택 세대만/);
});

test('공공분양: 무주택인데 통장 정보가 비어 있으면 신청 불가가 아니라 확인 필요', () => {
  assert.equal(analyze(publicSale, noAccount).level, 'needsInfo');
  assert.equal(analyze(publicSale, { subscriptionPaymentCount: 0 }).level, 'needsInfo');
});

test('민영: 집이 있어도 일반공급 신청 가능, 단 경쟁력 높음은 아님', () => {
  const r = analyze(privateSale, { isHomeless: false, dependentsCount: 6 });
  assert.equal(r.level, 'fair');
  assert.match(r.reasons[0].text, /집이 있어도/);
});

test('민영: 통장 정보가 전부 비면 확인 필요, 가입월만 있어도 판정한다', () => {
  assert.equal(analyze(privateSale, noAccount).level, 'needsInfo');
  assert.equal(analyze(privateSale, { ...noAccount, subscriptionStartDate: '2015-01' }).level, 'fair');
});

test('무주택 + 통장 입력 완료면 기존처럼 경쟁력을 판정한다', () => {
  assert.equal(analyze(publicSale, {}).level, 'fair');
  assert.equal(analyze(publicSale, { subscriptionPaymentCount: 130 }).level, 'good');
});

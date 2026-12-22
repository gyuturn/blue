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
  // 유주택자는 1순위 가점제 대상이 아니므로 가점 평가를 보여주지 않는다
  const regulated = { ...privateSale, regulation: { speculationOverheated: true, adjustedArea: false, priceCap: false } };
  const rr = analyze(regulated, { isHomeless: false, dependentsCount: 6 });
  assert.equal(rr.level, 'hard');
  assert.ok(![...r.reasons, ...rr.reasons].some((x) => /내 가점|가점이 중요/.test(x.text)));
});

test('민영: 통장 정보가 전부 비면 확인 필요, 가입월만 있어도 판정한다', () => {
  assert.equal(analyze(privateSale, noAccount).level, 'needsInfo');
  assert.equal(analyze(privateSale, { ...noAccount, subscriptionStartDate: '2015-01' }).level, 'fair');
});

test('무주택 + 통장 입력 완료면 기존처럼 경쟁력을 판정한다', () => {
  assert.equal(analyze(publicSale, {}).level, 'fair');
  assert.equal(analyze(publicSale, { subscriptionPaymentCount: 130 }).level, 'good');
});

test('민영 유주택자: 예치금 부족이 목록 카드에 보이도록 맨 앞에 온다', () => {
  const r = analyze(privateSale, { isHomeless: false, region: '서울특별시', subscriptionBalance: 100 });
  assert.match(r.reasons[0].text, /부족해요/);
});

test('주택 종류를 모르는 공고는 유주택자에게 신청 가능으로 단정하지 않는다', () => {
  assert.match(analyze(base, { isHomeless: false }).reasons[0].text, /공고문에서 주택 종류를 확인/);
});

test('통장 미입력 + 특공 해당이면 특공 이유가 먼저 보인다', () => {
  const counts = { newlyWed: 0, firstHome: 0, multiChild: 5, newborn: 0, youth: 0, oldParents: 0, institution: 0, other: 0, generalTotal: 10 };
  for (const a of [publicSale, privateSale]) {
    const r = analyze({ ...a, specialSupplyCounts: counts }, { ...noAccount, childrenCount: 3 });
    assert.equal(r.level, 'fair');
    assert.match(r.reasons[0].text, /다자녀 특별공급/);
  }
});

test('통장이 없다고 답하면 청약통장 필요, 공공분양 유주택자는 주택 사유가 우선', () => {
  const none = { ...noAccount, hasSubscriptionAccount: false };
  const town = { ...publicSale, houseType: '신혼희망타운' };
  for (const a of [publicSale, privateSale, town]) assert.equal(analyze(a, none).label, '청약통장 필요');
  assert.equal(analyze(publicSale, { ...none, isHomeless: false }).label, '무주택자만 신청 가능');
  assert.match(analyze(town, { ...none, isHomeless: false }).reasons.at(-1)!.text, /무주택 세대만/);
});

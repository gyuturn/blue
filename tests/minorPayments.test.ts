import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateRecognizedPayments, estimateRecognizedTotal } from '../lib/subscriptionRules.ts';
import { getCompetitionAnalysis } from '../lib/announcements.ts';
import { calculateSpecialSupply } from '../lib/calculator.ts';
import type { Announcement, StoredScoreData } from '../types/index.ts';

const NOW = new Date(2026, 11, 15); // 2026-12 (월 인덱스 기준: 2024-01부터 35개월 전)

test('생년월 없거나 성년 후 납입이면 보정 없음', () => {
  assert.deepEqual(estimateRecognizedPayments(100, '', NOW), { recognizedCount: 100, capped: false, total: null });
  // 1990-01생: 모든 회차가 성년 이후
  assert.equal(estimateRecognizedPayments(100, '1990-01', NOW).recognizedCount, 100);
  assert.equal(estimateRecognizedPayments(0, '2010-01', NOW).recognizedCount, 0);
});

test('2024년 전 미성년 회차는 24회까지', () => {
  // 2010-01생(성년 2029-02, 기준월에 아직 미성년): 최근 36회(2024-01~2026-12)는 2024년 이후, 그 전 회차는 24회까지
  const r = estimateRecognizedPayments(36 + 40, '2010-01', NOW);
  assert.equal(r.recognizedCount, 36 + 24);
  assert.equal(r.capped, true);
});

test('미성년 회차 전체 60회 상한', () => {
  // 기준월 2029-01(아직 미성년): 2024년 이후 61회 + 그 전 10회 → 60회
  const later = new Date(2029, 0, 15);
  const r = estimateRecognizedPayments(61 + 10, '2010-01', later);
  assert.equal(r.recognizedCount, 60);
});

test('성년 회차는 전부 인정 + 미성년 회차 상한', () => {
  // 2005-03생(성년 2024-04): 최근 33회(2024-04~2026-12) 성년, 2024-01~03 미성년 3회, 그 전 미성년은 24회까지
  const r = estimateRecognizedPayments(33 + 3 + 50, '2005-03', NOW);
  assert.equal(r.recognizedCount, 33 + 3 + 24);
});

test('저축 총액: 인정된 회차에만 월 한도 적용 (2024-11부터 25만, 그 전 10만)', () => {
  // 1990생, 기준월 2026-12, 36회: 최근 26회(2024-11~) ×25 + 10회 ×10
  assert.equal(estimateRecognizedTotal(25, 36, NOW), 26 * 25 + 10 * 10);
  // 미성년 2010-01생, 76회 중 60회 인정: 26회 ×25 + 34회 ×10
  assert.equal(estimateRecognizedTotal(25, 76, NOW, '2010-01'), 26 * 25 + 34 * 10);
  assert.equal(estimateRecognizedTotal(undefined, 76, NOW, '2010-01'), null);
});

const publicAnnouncement: Announcement = {
  id: 'p-1',
  complexName: '공공 단지',
  builder: 'LH',
  region: '서울',
  announcementDate: '2026-12-01',
  subscriptionStartDate: '2026-12-20',
  subscriptionEndDate: '2026-12-22',
  houseType: 'APT',
  supplyKind: '국민',
};

function data(birthDate: string, count: number): StoredScoreData {
  return {
    input: {
      isHomeless: true,
      birthDate,
      homelessYears: 0,
      dependentsCount: 0,
      subscriptionStartDate: '2015-01',
      subscriptionPaymentCount: count,
      subscriptionBalance: 0,
      region: '서울특별시',
      isMarried: false,
      marriageDate: '',
      childrenCount: 0,
      hasRecentChild: false,
    },
    result: { homelessScore: 0, dependentsScore: 5, subscriptionScore: 10, totalScore: 15, tier: 'C', positioning: '' },
    specialSupply: { newlyWed: false, firstHome: false, multiChild: false },
    savedAt: 0,
  };
}

test('공공분양 분석: 미성년 상한이 걸리면 인정 횟수로 판단하고 안내', () => {
  const adult = getCompetitionAnalysis(publicAnnouncement, data('1990-01', 70));
  assert.ok(adult.reasons.some((r) => r.text.startsWith('내 납입 횟수 70회')));
  assert.ok(!adult.reasons.some((r) => r.text.includes('미성년자일 때 낸 회차')));

  const minor = getCompetitionAnalysis(publicAnnouncement, data('2010-01', 70));
  assert.ok(minor.reasons.some((r) => r.text.includes('미성년자일 때 낸 회차')));
  assert.ok(minor.reasons.some((r) => /인정 납입 횟수 \d+회/.test(r.text)));
});

test('큰 입력값도 즉시 계산 (반복 없음)', () => {
  const t = Date.now();
  const r = estimateRecognizedPayments(1e9, '2010-01', NOW, 25);
  assert.ok(Date.now() - t < 50);
  assert.equal(r.recognizedCount, 60);
  assert.equal(r.total, 26 * 25 + 34 * 10);
});

test('미성년 60회 상한 + 월 한도 경계 혼합: 성년 회차와 미성년 회차의 저축 총액', () => {
  // 2005-03생(성년 2024-04), 86회, 월 30만: 성년 33회(2024-04~2026-12) 중 26회 ×25 + 7회 ×10,
  // 2024-01~03 미성년 3회 ×10, 2024년 전 미성년 24회 ×10
  assert.equal(estimateRecognizedTotal(30, 86, NOW, '2005-03'), 26 * 25 + 7 * 10 + 3 * 10 + 24 * 10);
});

test('생애최초 특별공급(12회) 판정은 미성년 상한과 무관', () => {
  const input = data('2010-01', 70).input;
  assert.equal(calculateSpecialSupply(input).firstHome, true);
});

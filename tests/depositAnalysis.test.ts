import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getCompetitionAnalysis } from '../lib/announcements.ts';
import type { Announcement, StoredScoreData } from '../types/index.ts';

const announcement: Announcement = {
  id: 't-1',
  complexName: '테스트 단지',
  builder: '테스트건설',
  region: '서울',
  announcementDate: '2026-12-01',
  subscriptionStartDate: '2026-12-20',
  subscriptionEndDate: '2026-12-22',
  houseType: 'APT',
  supplyKind: '민영',
  regulation: { speculationOverheated: true, adjustedArea: false, priceCap: false },
};

function scoreData(region: string, balance: number): StoredScoreData {
  return {
    input: {
      isHomeless: true,
      birthDate: '1990-01',
      homelessYears: 5,
      dependentsCount: 1,
      subscriptionStartDate: '2020-01',
      subscriptionPaymentCount: 60,
      subscriptionBalance: balance,
      region,
      isMarried: false,
      marriageDate: '',
      childrenCount: 0,
      hasRecentChild: false,
    },
    result: { homelessScore: 12, dependentsScore: 10, subscriptionScore: 9, totalScore: 31, tier: 'C', positioning: '' },
    specialSupply: { newlyWed: false, firstHome: false, multiChild: false },
    savedAt: 0,
  };
}

const texts = (region: string, balance: number) =>
  getCompetitionAnalysis(announcement, scoreData(region, balance)).reasons.map((r) => r.text);

test('민영 공고: 잔액·지역 미입력이면 예치금 이유 생략', () => {
  assert.ok(!texts('서울특별시', 0).some((t) => t.includes('예치금')));
  assert.ok(!texts('', 1000).some((t) => t.includes('예치금')));
});

test('민영 공고: 예치금 부족은 맨 앞에 표시 (목록 카드 2개 안)', () => {
  const t = texts('서울특별시', 100);
  assert.match(t[0], /부족해요/);
});

test('민영 공고: 예치금 충족은 규제 이유 뒤에 표시', () => {
  const t = texts('서울특별시', 1500);
  assert.match(t[1], /투기과열지구/);
  assert.match(t[t.length - 1], /예치금을 채웠어요/);
});

test('예치금 이유가 등급(level)을 바꾸지 않음', () => {
  const base = getCompetitionAnalysis(announcement, scoreData('서울특별시', 0)).level;
  assert.equal(getCompetitionAnalysis(announcement, scoreData('서울특별시', 100)).level, base);
  assert.equal(getCompetitionAnalysis(announcement, scoreData('서울특별시', 1500)).level, base);
});

const publicAnnouncement: Announcement = { ...announcement, id: 't-2', supplyKind: '국민', regulation: undefined };

test('국민 공고: 한 달 납입액이 있으면 인정 저축 총액 추정 이유 추가', () => {
  const data = scoreData('서울특별시', 1000);
  const without = getCompetitionAnalysis(publicAnnouncement, data);
  assert.ok(!without.reasons.some((r) => r.text.includes('저축 총액 약')));

  const withMonthly = { ...data, input: { ...data.input, monthlyPayment: 25 } };
  const analysis = getCompetitionAnalysis(publicAnnouncement, withMonthly);
  assert.ok(analysis.reasons.some((r) => r.text.includes('인정 저축 총액 약')));
  assert.equal(analysis.level, without.level);
});

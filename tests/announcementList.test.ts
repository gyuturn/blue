import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getLowScoreHint, searchAnnouncements, sortAnnouncements } from '../lib/announcements.ts';
import type { Announcement, StoredScoreData } from '../types/index.ts';

const make = (id: string, over: Partial<Announcement> = {}): Announcement => ({
  id,
  complexName: id,
  builder: '',
  region: '서울',
  announcementDate: '2026-12-01',
  subscriptionStartDate: '',
  subscriptionEndDate: '',
  houseType: 'APT',
  ...over,
});

test('#252 접수중(마감 임박순) → 접수예정(시작 임박순) → 일정 미정 → 마감(최근순)', () => {
  const dated = (id: string, status: Announcement['status'], start: string, end: string) =>
    make(id, { status, subscriptionStartDate: start, subscriptionEndDate: end });
  const list = [
    dated('마감-옛', '마감', '2026-12-01', '2026-12-03'),
    dated('예정-늦음', '접수예정', '2027-01-07', '2027-01-08'),
    make('미정'),
    dated('접수-늦음', '접수중', '2026-12-20', '2027-01-04'),
    dated('마감-최근', '마감', '2026-12-10', '2026-12-20'),
    dated('예정-빠름', '접수예정', '2027-01-04', '2027-01-11'),
    dated('접수-임박', '접수중', '2026-12-28', '2026-12-29'),
  ];
  const before = list.map((a) => a.id);
  assert.deepEqual(sortAnnouncements(list).map((a) => a.id), [
    '접수-임박', '접수-늦음', '예정-빠름', '예정-늦음', '미정', '마감-최근', '마감-옛',
  ]);
  assert.deepEqual(list.map((a) => a.id), before); // 원본은 바꾸지 않는다
});

test('#252 단지명 검색은 띄어쓰기·대소문자를 구분하지 않고, 빈 검색어는 전체를 돌려준다', () => {
  const list = [make('디에이치 반포124'), make('e편한세상 센텀'), make('THE SHARP 송도')];
  const names = (q: string) => searchAnnouncements(list, q).map((a) => a.complexName);
  assert.deepEqual(names('디에이치반포'), ['디에이치 반포124']);
  assert.deepEqual(names(' the sharp '), ['THE SHARP 송도']);
  assert.deepEqual(names('E편한'), ['e편한세상 센텀']);
  assert.deepEqual(names('없는단지'), []);
  assert.equal(names('  ').length, 3);
});

const counts = {
  newlyWed: 7, firstHome: 0, multiChild: 0, newborn: 0, youth: 0, oldParents: 0, institution: 0, other: 0, generalTotal: 27,
};
const score = (tier: 'B' | 'C', input: Partial<StoredScoreData['input']> = {}) =>
  ({ input: { isHomeless: true, hasSubscriptionAccount: true, ...input }, result: { tier } }) as StoredScoreData;

test('#252 낮은 가점 안내는 민영 공고의 무주택 C등급에게만 보인다', () => {
  const privateHome = make('a', { supplyKind: '민영', specialSupplyCounts: counts });
  assert.equal(getLowScoreHint(privateHome, score('C')), '추첨제·특별공급으로도 도전 가능');
  // 특별공급 물량을 모르거나 없으면 특별공급을 말하지 않는다
  assert.equal(getLowScoreHint(make('b', { supplyKind: '민영' }), score('C')), '추첨제로도 도전 가능');
  assert.equal(getLowScoreHint(make('b', { supplyKind: '민영', specialSupplyCounts: { ...counts, newlyWed: 0 } }), score('C')), '추첨제로도 도전 가능');

  assert.equal(getLowScoreHint(privateHome, score('B')), null);
  assert.equal(getLowScoreHint(privateHome, score('C', { isHomeless: false })), null);
  assert.equal(getLowScoreHint(privateHome, score('C', { hasSubscriptionAccount: false })), null);
  assert.equal(getLowScoreHint(make('c', { supplyKind: '국민', specialSupplyCounts: counts }), score('C')), null);
  assert.equal(getLowScoreHint(make('d', { supplyKind: '민영', houseType: '신혼희망타운' }), score('C')), null);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseApplyhomeDetailHtml } from '../lib/applyhomeDetail.ts';

// 청약홈 상세 페이지 구조를 본뜬 fixture.
// 공급대상 표는 첫 데이터 행에만 rowspan 주택구분(민영/국민) 셀이 붙는다 (#189).
const supplyTable = (category: string, rows: [string, string, string, string, string][]) => `
<table class="tbl_st"><caption>공급대상</caption>
<thead>
<tr><th rowspan="2">주택구분</th><th rowspan="2">주택형</th><th rowspan="2">주택공급면적<br>(주거전용+주거공용)</th><th colspan="3">공급세대수</th></tr>
<tr><th>일반</th><th>특별</th><th>계</th></tr>
</thead>
<tbody>
${rows.map((r, i) => `<tr>${i === 0 ? `<td rowspan="${rows.length}">${category}</td>` : ''}${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('\n')}
<tr><td colspan="3">계</td><td>${rows.length}</td><td>0</td><td>999</td></tr>
</tbody></table>`;

const priceTable = (rows: [string, string][]) => `
<table class="tbl_st"><caption>공급금액</caption>
<thead><tr><th>주택형</th><th>공급금액(최고가 기준)</th></tr></thead>
<tbody>${rows.map(([t, p]) => `<tr><td>${t}</td><td>${p}</td></tr>`).join('')}</tbody></table>`;

const page = (body: string) => `<html><body>
<table><tbody>
<tr><th>공급위치</th><td>경기도 시흥시 거모동 일원</td></tr>
<tr><th>공급규모</th><td>총 500세대</td></tr>
</tbody></table>
${body}
</body></html>`;

test('#189 공급대상 표의 첫 번째 주택형(rowspan 주택구분 셀이 붙은 행)도 포함한다', () => {
  const html = page(
    supplyTable('국민', [
      ['051.0000A', '72.1000', '5', '12', '17'],
      ['059.0000A', '83.2000', '30', '50', '80'],
      ['059.0000B', '83.5000', '20', '40', '60'],
    ]) + priceTable([['051.0000A', '40,534'], ['059.0000A', '46,000'], ['059.0000B', '45,500']]),
  );
  const { units } = parseApplyhomeDetailHtml(html);
  assert.deepEqual(units, [
    { type: '051.0000A', supplyArea: '72.1000', totalCount: '17', price: '40,534' },
    { type: '059.0000A', supplyArea: '83.2000', totalCount: '80', price: '46,000' },
    { type: '059.0000B', supplyArea: '83.5000', totalCount: '60', price: '45,500' },
  ]);
});

test('#189 민영 공고(e편한세상 센텀 리버루체 형태)도 첫 행이 빠지지 않는다', () => {
  const html = page(
    supplyTable('민영', [
      ['047.9837', '67.0000', '20', '26', '46'],
      ['059.9900', '84.0000', '50', '60', '110'],
    ]) + priceTable([['047.9837', '49,930'], ['059.9900', '61,000']]),
  );
  const { units } = parseApplyhomeDetailHtml(html);
  assert.equal(units.length, 2);
  assert.deepEqual(units[0], { type: '047.9837', supplyArea: '67.0000', totalCount: '46', price: '49,930' });
});

test('주택구분 열이 없는 기존 형태의 표도 그대로 파싱한다', () => {
  const html = page(`
<table><thead><tr><th>주택형</th><th>공급면적</th><th>일반</th><th>특별</th><th>계</th></tr></thead>
<tbody><tr><td>084.3514A</td><td>112.0000</td><td>60</td><td>88</td><td>148</td></tr>
<tr><td>084.9000B</td><td>113.0000</td><td>10</td><td>20</td><td>30</td></tr></tbody></table>`
    + priceTable([['084.3514A', '71,400'], ['084.9000B', '72,000']]));
  const { units } = parseApplyhomeDetailHtml(html);
  assert.deepEqual(units.map((u) => [u.type, u.totalCount, u.price]), [
    ['084.3514A', '148', '71,400'],
    ['084.9000B', '30', '72,000'],
  ]);
});

test('분양가 표에도 rowspan 주택구분 셀이 있으면 첫 행 분양가를 읽는다', () => {
  const html = page(
    supplyTable('민영', [
      ['084.3514A', '112.0000', '60', '88', '148'],
      ['084.9000B', '113.0000', '10', '20', '30'],
    ]) + `
<table><thead><tr><th>주택구분</th><th>주택형</th><th>공급금액</th></tr></thead>
<tbody><tr><td rowspan="2">민영</td><td>084.3514A</td><td>71,400</td></tr>
<tr><td>084.9000B</td><td>72,000</td></tr></tbody></table>`,
  );
  const { units } = parseApplyhomeDetailHtml(html);
  assert.deepEqual(units.map((u) => [u.type, u.price]), [['084.3514A', '71,400'], ['084.9000B', '72,000']]);
});

test('#190 특별공급이 없는 공공분양 일정 표에서도 1순위·2순위 접수 일정을 읽는다', () => {
  const html = page(`
<table><caption>청약일정</caption><tbody>
<tr><th>모집공고일</th><td>2026-12-11</td></tr>
<tr><th rowspan="3">청약접수</th><th>구분</th><th>해당지역</th><th>기타지역</th><th>접수장소</th></tr>
<tr><td>1순위</td><td>2026-12-21 ~ 2027-01-04</td><td>2026-12-21 ~ 2027-01-04</td><td>인터넷</td></tr>
<tr><td>2순위</td><td>2027-01-05</td><td>2027-01-05</td><td>인터넷</td></tr>
<tr><th>당첨자발표</th><td>2027-01-14</td></tr>
<tr><th>계약일</th><td>2027-02-01 ~ 2027-02-03</td></tr>
</tbody></table>
${supplyTable('국민', [['051.0000A', '72.1000', '5', '12', '17']])}`);
  const detail = parseApplyhomeDetailHtml(html);
  assert.equal(detail.announcementDate, '2026-12-11');
  assert.equal(detail.contractPeriod, '2027-02-01 ~ 2027-02-03');
  assert.deepEqual(detail.schedule, [
    { type: '1순위', localDate: '2026-12-21 ~ 2027-01-04', otherDate: '2026-12-21 ~ 2027-01-04', place: '인터넷' },
    { type: '2순위', localDate: '2027-01-05', otherDate: '2027-01-05', place: '인터넷' },
  ]);
});

test('#190 일정 표보다 앞에 "특별공급" 글자가 든 다른 표가 있어도 접수 일정 표를 찾는다', () => {
  const html = page(`
<table><tbody><tr><th>특별공급 안내</th><td>해당 없음</td></tr></tbody></table>
<table><tbody>
<tr><th>청약접수</th><th>1순위</th><td>2026-12-21 ~ 2027-01-04</td><td></td><td>인터넷</td></tr>
<tr><th>청약접수</th><th>2순위</th><td>2027-01-05</td><td></td><td>인터넷</td></tr>
</tbody></table>`);
  const { schedule } = parseApplyhomeDetailHtml(html);
  assert.deepEqual(schedule.map((s) => [s.type, s.localDate, s.place]), [
    ['1순위', '2026-12-21 ~ 2027-01-04', '인터넷'],
    ['2순위', '2027-01-05', '인터넷'],
  ]);
});

test('민영 공고 일정(특별공급/1순위 해당·기타지역/2순위)도 기존처럼 파싱한다', () => {
  const html = page(`
<table><tbody>
<tr><th>모집공고일</th><td>2026-12-01</td></tr>
<tr><th rowspan="4">청약접수</th><th>구분</th><th>해당지역</th><th>기타지역</th><th>접수장소</th></tr>
<tr><td>특별공급</td><td colspan="2">2026-12-08</td><td>인터넷</td></tr>
<tr><td>1순위</td><td>2026-12-09</td><td>2026-12-10</td><td>인터넷</td></tr>
<tr><td>2순위</td><td>2026-12-11</td><td>2026-12-11</td><td>인터넷</td></tr>
</tbody></table>`);
  const { schedule } = parseApplyhomeDetailHtml(html);
  assert.deepEqual(schedule, [
    { type: '특별공급', localDate: '2026-12-08', otherDate: '2026-12-08', place: '인터넷' },
    { type: '1순위', localDate: '2026-12-09', otherDate: '2026-12-10', place: '인터넷' },
    { type: '2순위', localDate: '2026-12-11', otherDate: '2026-12-11', place: '인터넷' },
  ]);
});

test('접수 일정이 아예 없으면 빈 배열 (화면에서 청약홈 확인 안내로 대체)', () => {
  const html = page('<table><tbody><tr><th>모집공고일</th><td>2026-12-11</td></tr></tbody></table>');
  assert.deepEqual(parseApplyhomeDetailHtml(html).schedule, []);
});

// 청약홈에서 받은 실제 상세 화면(디에이치 반포124, 2026-12-29)에서 스크립트·주석·빈 줄만 지운 것 (#252)
const realHtml = readFileSync(new URL('./fixtures/applyhome-2026000608.html', import.meta.url), 'utf8');

test('#252 실제 청약홈 HTML에서 기본 정보와 일정을 모두 읽는다', () => {
  const { units, schedule, ...info } = parseApplyhomeDetailHtml(realHtml);
  assert.deepEqual(info, {
    location: '서울특별시 서초구 반포동 810번지 일대',
    totalSupply: '1801세대',
    operator: '반포주공1단지주택재건축정비사업조합',
    constructor: '현대건설(주)',
    moveInDate: '2027.12',
    announcementDate: '2026-12-24',
    winnerDate: '2027-01-13',
    contractPeriod: '2027-01-30 ~ 2027-02-13',
  });
  assert.deepEqual(schedule.map((s) => [s.type, s.localDate, s.otherDate]), [
    ['특별공급', '2027-01-04', '2027-01-04'],
    ['1순위', '2027-01-05', '2027-01-06'],
    ['2순위', '2027-01-07', '2027-01-07'],
  ]);
  assert.equal(units.length, 13);
  assert.deepEqual(units[0], { type: '059.9800A', supplyArea: '81.4100', totalCount: '125', price: '244,760' });
});

test('#252 라벨이 없으면 빈 값이고 옆 머리글을 값으로 읽지 않는다', () => {
  const d = parseApplyhomeDetailHtml('<table><tr><th>시행사</th><th>시공사</th></tr></table><ul><li>안내</li></ul>');
  assert.deepEqual([d.location, d.operator, d.constructor, d.moveInDate, d.winnerDate], ['', '', '', '', '']);
});

// 청약홈 공고 상세 페이지 스크래핑 (서버 전용)
import type { AnnouncementDetail } from '@/types';

// 분양가 단위는 만원. 5천만원(5,000) ~ 500억(5,000,000) 범위만 유효한 분양가로 본다.
// 공고번호(예: 2026000453) 같은 긴 숫자가 분양가 칸으로 잘못 잡혀 "202600억"으로 표시되던 문제 방지.
const MIN_PRICE = 5_000;
const MAX_PRICE = 5_000_000;

function parsePlausiblePrice(raw: string): number | null {
  const match = raw.match(/^[\d,]+/);
  if (!match) return null;
  const num = parseInt(match[0].replace(/,/g, ''), 10);
  if (isNaN(num) || num < MIN_PRICE || num > MAX_PRICE) return null;
  return num;
}

function cleanPrice(raw: string): string {
  const num = parsePlausiblePrice(raw);
  return num === null ? '' : num.toLocaleString('ko-KR');
}

const PRICE_HEADER_RE = /분양최고가|공급금액|분양가/;

function cleanCell(raw: string): string {
  return raw.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

function spanAttr(attrs: string, name: 'rowspan' | 'colspan'): number {
  const m = attrs.match(new RegExp(`${name}\\s*=\\s*["']?(\\d+)`, 'i'));
  const n = m ? parseInt(m[1], 10) : 1;
  return Number.isFinite(n) && n > 1 ? Math.min(n, 100) : 1;
}

// 표를 rowspan/colspan을 펼친 격자로 변환한다.
// 청약홈 공급대상 표는 첫 데이터 행에만 `<td rowspan="N">민영</td>`(주택구분) 셀이 있어,
// 펼치지 않으면 첫 행만 열이 하나 밀려 첫 번째 주택형이 누락된다 (#189).
function extractRowsFromTable(table: string): string[][] {
  const rows = table.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
  // 열 위치 → 아래 행으로 이어지는 셀 (남은 행 수, 값)
  let carry = new Map<number, { left: number; text: string }>();
  const grid: string[][] = [];
  for (const row of rows) {
    const cellRe = /<t[hd]([^>]*)>([\s\S]*?)<\/t[hd]>/gi;
    const cells: string[] = [];
    const nextCarry = new Map<number, { left: number; text: string }>();
    let col = 0;
    const fillCarried = () => {
      while (carry.has(col)) {
        const c = carry.get(col)!;
        cells[col] = c.text;
        if (c.left > 1) nextCarry.set(col, { left: c.left - 1, text: c.text });
        col++;
      }
    };
    let cm;
    while ((cm = cellRe.exec(row)) !== null) {
      fillCarried();
      const text = cleanCell(cm[2]);
      const rs = spanAttr(cm[1], 'rowspan');
      const cs = spanAttr(cm[1], 'colspan');
      for (let k = 0; k < cs; k++) {
        cells[col] = text;
        if (rs > 1) nextCarry.set(col, { left: rs - 1, text });
        col++;
      }
    }
    // 행 끝에 걸쳐 있는 rowspan 셀
    fillCarried();
    for (const [c, v] of carry) {
      if (c >= col) {
        cells[c] = v.text;
        if (v.left > 1) nextCarry.set(c, { left: v.left - 1, text: v.text });
      }
    }
    carry = nextCarry;
    const filled = Array.from(cells, (c) => c ?? '');
    if (filled.length > 0) grid.push(filled);
  }
  return grid;
}

// 주택형 셀 (예: 084.3514A, 047.9837, 59A). '계'·'합계'·헤더는 제외된다.
const UNIT_TYPE_RE = /^\d/;

const isTypeHeader = (c: string) => c.replace(/\s/g, '').startsWith('주택형');

// 헤더 행의 '주택형' 열 위치. 헤더가 없으면 0 (기존 표 형태).
function findTypeColumn(rows: string[][]): { header: string[] | undefined; typeIdx: number } {
  const header = rows.find((r) => r.some(isTypeHeader));
  const typeIdx = header ? header.findIndex(isTypeHeader) : 0;
  return { header, typeIdx };
}

// 행에서 주택형 셀 위치. 헤더 기준 위치가 주택형이 아니면 바로 다음 칸을 본다
// (헤더를 못 찾았는데 앞에 주택구분 셀이 붙은 경우 대비). '계/합계' 행은 제외.
function rowTypeIndex(row: string[], typeIdx: number): number {
  if (row[typeIdx] && UNIT_TYPE_RE.test(row[typeIdx])) return typeIdx;
  const lead = row[typeIdx] ?? '';
  if (lead && !lead.includes('계') && row[typeIdx + 1] && UNIT_TYPE_RE.test(row[typeIdx + 1])) return typeIdx + 1;
  return -1;
}

// "분양최고가/공급금액" 표에서 주택형별 분양가를 추출한다. (주택형 → 분양가 만원 단위 문자열)
function extractPriceByType(html: string): Map<string, string> {
  const result = new Map<string, string>();
  const tables = html.match(/<table[\s\S]*?<\/table>/gi) ?? [];
  for (const table of tables) {
    if (!PRICE_HEADER_RE.test(table) || !table.includes('주택형')) continue;
    const rows = extractRowsFromTable(table);
    const { typeIdx } = findTypeColumn(rows);
    const header = rows.find((r) => r.some((c) => PRICE_HEADER_RE.test(c)));
    const priceIdx = header ? header.findIndex((c) => PRICE_HEADER_RE.test(c)) : -1;
    // 가격 헤더가 colspan으로 여러 열(대지비/건축비/계 등)을 덮으면 특정 열을 고를 수 없다 → 최댓값 사용
    const priceSpansColumns = !!header && priceIdx >= 0 && header[priceIdx + 1] === header[priceIdx];
    for (const row of rows) {
      const idx = rowTypeIndex(row, typeIdx);
      if (idx < 0) continue;
      const type = row[idx];
      let price: number | null = null;
      if (header && idx === typeIdx && priceIdx > typeIdx && !priceSpansColumns && row.length === header.length) {
        price = parsePlausiblePrice(row[priceIdx]);
      }
      if (price === null) {
        // 유효 범위 숫자 중 최댓값 사용 (분양가 > 계약금·중도금)
        const nums = row.slice(idx + 1).map(parsePlausiblePrice).filter((n): n is number => n !== null);
        if (nums.length > 0) price = Math.max(...nums);
      }
      if (price !== null && !result.has(type)) result.set(type, price.toLocaleString('ko-KR'));
    }
  }
  return result;
}

function findTableRows(html: string, headerKeyword: string): string[][] {
  const tables = html.match(/<table[\s\S]*?<\/table>/gi) ?? [];
  for (const table of tables) {
    if (!table.includes(headerKeyword)) continue;
    return extractRowsFromTable(table);
  }
  return [];
}

const SCHEDULE_LABELS = ['특별공급', '1순위', '2순위'];
const DATE_RE = /\d{4}[-./]\s?\d{1,2}[-./]\s?\d{1,2}/;

type ScheduleRow = AnnouncementDetail['schedule'][number];

// 청약 일정(특별공급/1순위/2순위) 추출.
// 기존에는 '특별공급' 글자가 든 첫 표만 봤기 때문에, 특별공급 일정이 없는 공공분양(LH) 공고는
// 접수 일정 표 자체를 찾지 못했다 (#190). 모든 표에서 순위 라벨 + 날짜가 있는 행을 찾는다.
function extractSchedule(html: string): ScheduleRow[] {
  const tables = html.match(/<table[\s\S]*?<\/table>/gi) ?? [];
  for (const table of tables) {
    if (!SCHEDULE_LABELS.some((l) => table.includes(l)) || !DATE_RE.test(table)) continue;
    const result: ScheduleRow[] = [];
    const seen = new Set<string>();
    for (const row of extractRowsFromTable(table)) {
      // rowspan으로 펼친 '청약접수' 셀이 앞에 올 수 있어 앞쪽 3칸 안에서 라벨을 찾는다
      const labelIdx = row.slice(0, 3).findIndex((c) => SCHEDULE_LABELS.some((l) => c.includes(l)) && !DATE_RE.test(c));
      if (labelIdx < 0) continue;
      const rest = row.slice(labelIdx + 1);
      const firstDate = rest.findIndex((c) => DATE_RE.test(c));
      if (firstDate < 0) continue;
      // 라벨과 날짜 사이의 보조 구분(예: 해당지역/기타지역)은 유형 이름에 붙인다
      const sub = rest.slice(0, firstDate).filter((c) => c && c !== row[labelIdx]).join(' ');
      const type = sub ? `${row[labelIdx]} ${sub}` : row[labelIdx];
      const after = rest.slice(firstDate);
      const entry: ScheduleRow = {
        type,
        localDate: after[0] ?? '',
        otherDate: after[1] && DATE_RE.test(after[1]) ? after[1] : '',
        place: after.slice(1).find((c) => c && !DATE_RE.test(c)) ?? '',
      };
      const key = `${entry.type}|${entry.localDate}|${entry.otherDate}`;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(entry);
    }
    if (result.length > 0) return result;
  }
  return [];
}

const normalizeLabel = (text: string) => text.replace(/\s/g, '');

// 라벨 바로 옆 칸의 값. 청약홈은 라벨 칸을 <th>로도 <td>로도 쓴다 (#252)
function valueBeside(html: string, ...labels: string[]): string {
  for (const row of html.match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
    const cells = [...row.matchAll(/<t([hd])\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)];
    for (let i = 0; i + 1 < cells.length; i++) {
      // 다음 칸이 <th>면 값이 아니라 머리글이 나란히 놓인 행이다
      if (labels.includes(normalizeLabel(cleanCell(cells[i][2]))) && cells[i + 1][1].toLowerCase() === 'd') {
        return cleanCell(cells[i + 1][2]);
      }
    }
  }
  return '';
}

// 머리글 행(<th>시행사</th><th>시공사</th>) 바로 아래 행에서 같은 열의 값 (#252)
function valueBelow(html: string, label: string): string {
  for (const table of html.match(/<table[\s\S]*?<\/table>/gi) ?? []) {
    const rows = extractRowsFromTable(table);
    for (let i = 0; i + 1 < rows.length; i++) {
      const col = rows[i].findIndex((c) => normalizeLabel(c) === label);
      if (col >= 0 && rows[i + 1][col]) return rows[i + 1][col];
    }
  }
  return '';
}

// "<li>* 입주예정월 : 2029.05</li>" 형태의 안내 목록에서 값을 찾는다 (#252)
function valueInList(html: string, label: string): string {
  for (const m of html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
    const [head, ...rest] = cleanCell(m[1]).split(/[:：]/);
    if (rest.length > 0 && normalizeLabel(head).replace(/^[*※·-]+/, '') === label) return rest.join(':').trim();
  }
  return '';
}

// 날짜 뒤 괄호 꼬리 제거: "2026-12-24 (문화일보)", "2027-01-13 ( https://단지홈페이지 )"
const stripTrailingNote = (value: string) => value.replace(/\s*\([^()]*\)\s*$/, '');

// 청약홈 상세 HTML → AnnouncementDetail (네트워크 없이 테스트 가능하도록 분리)
export function parseApplyhomeDetailHtml(html: string): AnnouncementDetail {
  const location = valueBeside(html, '공급위치');
  const totalSupply = valueBeside(html, '공급규모');
  const operator = valueBeside(html, '시행사') || valueBelow(html, '시행사');
  const constructor = valueBeside(html, '시공사') || valueBelow(html, '시공사');
  const moveInDate = valueInList(html, '입주예정월') || valueBeside(html, '입주예정월');
  const announcementDate = stripTrailingNote(valueBeside(html, '모집공고일'));
  const winnerDate = stripTrailingNote(valueBeside(html, '당첨자발표일', '당첨자발표'));
  const contractPeriod = valueBeside(html, '계약일');

  const schedule = extractSchedule(html);

  // 주택형별 공급 테이블: '주택형' 열 기준으로 데이터 행만 추출 (주택형 셀이 숫자로 시작하는 행)
  const unitRows = findTableRows(html, '주택형');
  const { typeIdx } = findTypeColumn(unitRows);
  const priceByType = extractPriceByType(html);
  const units = unitRows
    .map((row) => {
      const idx = rowTypeIndex(row, typeIdx);
      return idx < 0 ? [] : row.slice(idx);
    })
    .filter((row) => row[0] && UNIT_TYPE_RE.test(row[0]))
    .map((row) => ({
      type: row[0].trim(),
      supplyArea: row[1] ?? '',
      totalCount: row[4] ?? row[3] ?? '',
      price: priceByType.get(row[0]) ?? cleanPrice(row[5] ?? row[6] ?? ''),
    }));

  return {
    location,
    totalSupply,
    operator,
    constructor,
    moveInDate,
    announcementDate,
    winnerDate,
    contractPeriod,
    schedule,
    units,
  };
}

export class ApplyhomeFetchError extends Error {
  status: number;
  constructor(status: number) {
    super(`applyhome fetch failed: ${status}`);
    this.status = status;
  }
}

export async function fetchApplyhomeDetail(houseManageNo: string, pblancNo: string): Promise<AnnouncementDetail> {
  const url = `https://www.applyhome.co.kr/ai/aia/selectAPTLttotPblancDetail.do?houseManageNo=${houseManageNo}&pblancNo=${pblancNo}`;

  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'ko-KR,ko;q=0.9',
      'Referer': 'https://www.applyhome.co.kr/',
    },
    next: { revalidate: 3600 },
  });

  if (!res.ok) throw new ApplyhomeFetchError(res.status);

  const html = await res.text();
  return parseApplyhomeDetailHtml(html);
}

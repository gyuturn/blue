/**
 * 청약통장 자격 규칙 (주택공급에 관한 규칙 기준)
 * 정책 수치·출처: docs/technical/issue-158-162-subscription-amount.md
 * 가점 계산과는 무관하다(통장 점수는 가입기간만 본다, lib/calculator.ts).
 */

import { adultStartIndex } from './calculator.ts';

const CAPITAL_AREA = ['서울특별시', '인천광역시', '경기도'];

/** 경기 투기과열지구 안내 (2026.11 기준) */
const GYEONGGI_REGULATED_NOTE =
  '수원(장안·팔달·영통)·성남(수정·중원·분당)·안양 동안·과천·용인(수지·기흥)·광명·하남·의왕·화성 동탄구·구리는 투기과열지구라 24번이 필요해요';

/** 수도권 여부. 지역 미입력이면 null */
export function isCapitalArea(region: string): boolean | null {
  if (!region) return null;
  return CAPITAL_AREA.includes(region);
}

/**
 * 공공분양(국민주택) 1순위 납입 횟수 안내
 * - 투기과열지구·청약과열지역 24회, 그 밖의 수도권 12회(시·도지사가 24회까지), 수도권 밖 6회(12회까지)
 * - 투기과열지구 (2026.11 기준, 지정·해제 시 아래 상수와 문구를 함께 고칠 것)
 *   서울 25개 구 전역, 경기 15곳(수원 장안·팔달·영통, 성남 수정·중원·분당, 안양 동안, 과천,
 *   용인 수지·기흥, 광명, 하남, 의왕, 화성 동탄구, 구리)
 * - 입력 지역은 시·도 단위라 경기는 시·군·구별로 나눌 수 없어 안내로 처리한다
 * - 민영주택 1순위는 납입 횟수 대신 예치금을 본다
 */
export function getFirstPriorityPaymentHint(count: number, region: string): string {
  if (count <= 0) return '';
  if (count >= 24) return '공공분양 1순위 납입 횟수를 채웠어요 (규제지역 기준 24번 포함)';

  const capital = isCapitalArea(region);
  if (capital === null) {
    return '공공분양 1순위는 수도권 12번, 그 밖의 지역 6번 이상 내야 해요 (투기과열지구 등 규제지역은 24번)';
  }
  if (capital) {
    if (region === '서울특별시') {
      return '서울은 전역이 투기과열지구라 공공분양 1순위에 24번이 필요해요';
    }
    if (region === '경기도') {
      if (count >= 12) return `경기 공공분양 1순위 횟수(12번)를 채웠어요. 단, ${GYEONGGI_REGULATED_NOTE}`;
      return `경기 공공분양 1순위는 12번 이상 내야 해요. ${GYEONGGI_REGULATED_NOTE}`;
    }
    if (count >= 12) return '수도권 공공분양 1순위 횟수(12번)를 채웠어요. 투기과열지구 등 규제지역은 24번이 필요해요';
    return '수도권 공공분양 1순위는 12번 이상 내야 해요 (투기과열지구 등 규제지역은 24번)';
  }
  if (count >= 6) {
    return '수도권 밖 공공분양 1순위 횟수(6번)를 채웠어요. 지역에 따라 12번, 규제지역은 24번이 필요할 수 있어요';
  }
  return '수도권 밖 공공분양 1순위는 6번 이상 내야 해요 (지역에 따라 12번까지 늘어날 수 있어요)';
}

// ── 민영주택 예치기준금액 (주택공급에 관한 규칙 별표 2, 만원) ─────────────
// 지역은 단지 위치가 아니라 신청자 주민등록 주소지 기준

export type DepositRegionGroup = 'seoulBusan' | 'metro' | 'other';

const METRO_CITIES = ['대구광역시', '인천광역시', '광주광역시', '대전광역시', '울산광역시'];

export function getDepositRegionGroup(region: string): DepositRegionGroup | null {
  if (!region) return null;
  if (region === '서울특별시' || region === '부산광역시') return 'seoulBusan';
  if (METRO_CITIES.includes(region)) return 'metro';
  return 'other';
}

export const DEPOSIT_AREA_LABELS = ['전용 85㎡ 이하', '전용 102㎡ 이하', '전용 135㎡ 이하', '모든 면적'] as const;

export const DEPOSIT_TABLE: Record<DepositRegionGroup, readonly [number, number, number, number]> = {
  seoulBusan: [300, 600, 1000, 1500],
  metro: [250, 400, 700, 1000],
  other: [200, 300, 400, 500],
};

export interface DepositCheckRow {
  label: (typeof DEPOSIT_AREA_LABELS)[number];
  required: number; // 만원
  ok: boolean;
  shortfall: number; // 만원, 충족 시 0
}

/** 면적 구간별 예치금 충족 여부. 지역 또는 잔액 미입력이면 null */
export function checkDeposit(region: string, balance: number): DepositCheckRow[] | null {
  const group = getDepositRegionGroup(region);
  if (!group || !(balance > 0)) return null;
  return DEPOSIT_TABLE[group].map((required, i) => ({
    label: DEPOSIT_AREA_LABELS[i],
    required,
    ok: balance >= required,
    shortfall: Math.max(0, required - balance),
  }));
}

/** 공고 분석용 한 줄 요약. 판정 불가면 null */
export function getDepositSummary(
  region: string,
  balance: number,
): { tone: 'plus' | 'info' | 'minus'; text: string } | null {
  const rows = checkDeposit(region, balance);
  if (!rows) return null;
  const okRows = rows.filter((r) => r.ok);
  const money = `${balance.toLocaleString('ko-KR')}만 원`;
  if (okRows.length === rows.length) {
    return { tone: 'plus', text: `통장 잔액 ${money} — 모든 면적의 1순위 예치금을 채웠어요 (내 주소지 기준)` };
  }
  if (okRows.length > 0) {
    const best = okRows[okRows.length - 1];
    return { tone: 'info', text: `통장 잔액 ${money} — ${best.label}까지 1순위 예치금을 채웠어요 (내 주소지 기준)` };
  }
  return {
    tone: 'minus',
    text: `통장 잔액 ${money} — ${rows[0].label} 1순위 예치금(${rows[0].required.toLocaleString('ko-KR')}만 원)보다 ${rows[0].shortfall.toLocaleString('ko-KR')}만 원 부족해요`,
  };
}

// ── 국민주택(공공분양) 순차제 저축 총액 추정 ─────────────────────────────
// 회차당 인정 한도: 2024년 11월 납입분부터 25만 원, 그 전 10만 원
// 전용 40㎡ 초과는 저축 총액, 40㎡ 이하는 납입 횟수가 많은 순으로 뽑는다

export const RECOGNIZED_CAP_CHANGE = { year: 2024, month: 11 } as const;
export const RECOGNIZED_CAP_BEFORE = 10; // 만원
export const RECOGNIZED_CAP_AFTER = 25; // 만원
export const MINOR_PAYMENT_CAP_BEFORE_2024 = 24; // 회
export const MINOR_PAYMENT_CAP_TOTAL = 60; // 회
const M_2024_01 = 2024 * 12;

/**
 * 인정 납입 횟수·저축 총액 추정 (주택공급에 관한 규칙 제10조제4항·제5항)
 * 회차별 납입 시기는 입력받지 않으므로 최근 회차부터 기준월까지 매달 한 번씩 냈다고 가정한다.
 * - 미성년 회차(19세 생일이 있는 달까지, #183과 같은 보수안): 2024년 전 회차는 24회까지,
 *   미성년 회차 전체는 60회까지 인정한다(최근 회차부터 센다). 성년 회차는 전부 인정한다.
 * - 저축 총액: 인정된 회차마다 월 한도(2024년 11월부터 25만 원, 그 전 10만 원)까지 더한다.
 * 생년월이 없으면 미성년 보정을 하지 않는다. 한 달 납입액이 없으면 total은 null.
 * 주의: 회차를 최대한 최근으로 몰아 세므로 미성년·2024년 전 회차가 가장 적게 잡힌다(인정 횟수의 최대치 쪽 추정).
 * 중간에 거른 달이 있으면 실제 인정 횟수는 더 적을 수 있다.
 */
export function estimateRecognizedPayments(
  count: number,
  birthDate: string,
  now: Date = new Date(),
  monthlyPayment?: number,
): { recognizedCount: number; capped: boolean; total: number | null } {
  // 반복 없이 구간 계산 (입력이 매우 커도 화면이 멈추지 않게)
  const n = Math.max(0, Math.floor(count) || 0);
  const nowIdx = now.getFullYear() * 12 + now.getMonth();
  const lo = nowIdx - n + 1; // 가장 오래된 회차의 달
  const adultStart = adultStartIndex(birthDate) ?? -Infinity;
  const capChange = RECOGNIZED_CAP_CHANGE.year * 12 + (RECOGNIZED_CAP_CHANGE.month - 1);
  const size = (a: number, b: number) => Math.max(0, b - a + 1);

  // 회차 구간: 성년 / 2024년 이후 미성년 / 2024년 전 미성년
  const adultLo = Math.max(lo, adultStart);
  const adultCount = size(adultLo, nowIdx);
  const minorHi = Math.min(nowIdx, adultStart - 1);
  const postHi = minorHi;
  const postCount = size(Math.max(lo, M_2024_01), postHi);
  const preHi = Math.min(minorHi, M_2024_01 - 1);
  const preCount = size(lo, preHi);

  // 최근 회차부터 센다: 2024년 이후 미성년 회차가 먼저 60회를 채우고, 남은 만큼 2024년 전 회차(최대 24회)
  const postOk = Math.min(postCount, MINOR_PAYMENT_CAP_TOTAL);
  const preOk = Math.min(preCount, MINOR_PAYMENT_CAP_BEFORE_2024, MINOR_PAYMENT_CAP_TOTAL - postOk);
  const recognizedCount = adultCount + postOk + preOk;

  let total: number | null = null;
  if (typeof monthlyPayment === 'number' && monthlyPayment > 0 && n > 0) {
    const after = Math.min(monthlyPayment, RECOGNIZED_CAP_AFTER);
    const before = Math.min(monthlyPayment, RECOGNIZED_CAP_BEFORE);
    // 끝 달이 hi인 최근 k개 회차에 월 한도를 적용한 합
    const recentTotal = (hi: number, k: number) => {
      if (k <= 0) return 0;
      const afterCount = size(Math.max(hi - k + 1, capChange), hi);
      return afterCount * after + (k - afterCount) * before;
    };
    total = recentTotal(nowIdx, adultCount) + recentTotal(postHi, postOk) + recentTotal(preHi, preOk);
  }
  return { recognizedCount, capped: recognizedCount < n, total };
}

/**
 * 한 달 납입액 × 납입 횟수로 인정 저축 총액(만원)을 추정한다. 입력이 없으면 null.
 * birthDate를 주면 미성년 회차 상한(제10조제5항제2호)도 반영한다.
 */
export function estimateRecognizedTotal(
  monthlyPayment: number | undefined,
  count: number,
  now: Date = new Date(),
  birthDate = '',
): number | null {
  if (!(typeof monthlyPayment === 'number' && monthlyPayment > 0) || !(count > 0)) return null;
  return estimateRecognizedPayments(count, birthDate, now, monthlyPayment).total;
}

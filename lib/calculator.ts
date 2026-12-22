import type { EligibilityInput, ScoreResult, SpecialSupplyEligibility } from '@/types';

/**
 * 무주택기간 산정 시작일 계산 (주택공급에관한규칙)
 * - 만 30세 미만 미혼: null (산정 불가)
 * - 만 30세 이상 미혼: 만 30세 생일
 * - 기혼 + 만 30세 미만: 혼인신고일
 * - 기혼 + 만 30세 이상: 만 30세 생일 vs 혼인신고일 중 빠른 날
 */
export function calcHomelessStartDate(
  birthDate: string,
  isMarried: boolean,
  marriageDate: string,
): Date | null {
  if (!birthDate) return null;

  const [birthYear, birthMonth] = birthDate.split('-').map(Number);
  if (!birthYear || !birthMonth) return null;

  const thirtiethBirthday = new Date(birthYear + 30, birthMonth - 1, 1);
  const now = new Date();

  if (!isMarried) {
    // 미혼: 만 30세 미만이면 산정 불가
    if (now < thirtiethBirthday) return null;
    return thirtiethBirthday;
  }

  // 기혼: 혼인신고일 파싱
  const marriageStart = (() => {
    if (!marriageDate) return null;
    const [y, m] = marriageDate.split('-').map(Number);
    if (!y || !m) return null;
    return new Date(y, m - 1, 1);
  })();

  if (!marriageStart) return null;

  // 만 30세 이전에 결혼: 혼인신고일부터
  if (marriageStart < thirtiethBirthday) return marriageStart;

  // 만 30세 이후에 결혼: 만 30세 생일부터 (더 빠름)
  return thirtiethBirthday;
}

/**
 * 정책 기준으로 무주택기간(년) 계산
 */
export function calcHomelessYearsFromPolicy(
  birthDate: string,
  isMarried: boolean,
  marriageDate: string,
): number {
  const startDate = calcHomelessStartDate(birthDate, isMarried, marriageDate);
  if (!startDate) return 0;

  // 입력이 월 단위이므로 개월 수로 계산해 기념일 경계에서 소수점 오차가 나지 않게 한다
  const now = new Date();
  const months =
    (now.getFullYear() - startDate.getFullYear()) * 12 + (now.getMonth() - startDate.getMonth());
  return Math.max(0, months / 12);
}

/**
 * 무주택 기간 점수 (주택공급에 관한 규칙 별표1)
 * 1년 미만 2점, 1년 이상~2년 미만 4점, … 1년마다 2점씩, 15년 이상 32점
 */
export function calculateHomelessScore(years: number): number {
  const fullYears = Math.floor(Math.max(years, 0));
  return Math.min((fullYears + 1) * 2, 32);
}

/**
 * 부양가족 점수 계산
 * 0명=5점, 1명=10점, 2명=15점, 3명=20점, 4명=25점, 5명=30점, 6명 이상=35점
 */
export function calculateDependentsScore(count: number): number {
  const scoreMap: Record<number, number> = {
    0: 5,
    1: 10,
    2: 15,
    3: 20,
    4: 25,
    5: 30,
  };
  if (count >= 6) return 35;
  return scoreMap[count] ?? 5;
}

/**
 * 입주자저축(청약통장) 가입기간 점수 (주택공급에 관한 규칙 별표1)
 * 6개월 미만 1점, 6개월 이상~1년 미만 2점, 1년 이상~2년 미만 3점, … 1년마다 1점씩, 15년 이상 17점
 */
export function subscriptionScoreFromMonths(months: number): number {
  if (months < 6) return 1;
  if (months < 12) return 2;
  return Math.min(Math.floor(months / 12) + 2, 17);
}

/**
 * 청약통장 가입 시작월(YYYY-MM)부터 기준월까지 경과한 개월 수 (달력 월 기준)
 * 잘못된 값이면 null
 */
export function getSubscriptionMonths(startDate: string, now: Date = new Date()): number | null {
  if (!startDate) return null;
  const [year, month] = startDate.split('-').map(Number);
  if (!year || !month) return null;
  return Math.max((now.getFullYear() - year) * 12 + (now.getMonth() + 1 - month), 0);
}

/**
 * 가입기간(개월) → 가입 시작월(YYYY-MM). 은행 앱의 "N년 M개월"을 그대로 입력받기 위해 사용
 */
export function startDateFromMonths(months: number, now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth() - Math.max(Math.floor(months), 0), 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * 개월 수 → "N년 M개월"
 */
export function formatMonthsAsPeriod(months: number): string {
  const years = Math.floor(months / 12);
  const remaining = months % 12;
  if (years === 0) return `${remaining}개월`;
  if (remaining === 0) return `${years}년`;
  return `${years}년 ${remaining}개월`;
}

/** 월 인덱스: YYYY-MM → y*12 + (m-1). 잘못된 값이면 null */
export function monthIndex(ym: string): number | null {
  if (!ym) return null;
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return null; // getSubscriptionMonths와 같은 기준
  return y * 12 + (m - 1);
}

const M_2024_01 = 2024 * 12;

/**
 * 성년이 시작되는 달의 월 인덱스 (보수안)
 * 생일의 '일'을 모르므로 19세 생일이 있는 달까지 미성년으로 보고, 그다음 달부터 성년으로 본다.
 */
export function adultStartIndex(birthDate: string): number | null {
  const b = monthIndex(birthDate);
  return b === null ? null : b + 19 * 12 + 1;
}

/**
 * 가점용 청약통장 인정 가입기간 (주택공급에 관한 규칙 제10조제6항)
 * 미성년자로서 가입한 기간: 2023.12.31 이전은 최대 2년, 2024.1.1 이후와 합쳐 최대 5년만 인정.
 * 성년 이후 기간은 전부 인정. 생년월이 없으면 보정하지 않는다.
 * 한계: 자녀 양육·형제자매 부양 세대주인 미성년자(제2조제2호의2 "성년자")는 반영하지 못한다.
 */
export function getRecognizedSubscriptionMonths(
  startDate: string,
  birthDate: string,
  now: Date = new Date(),
): { elapsed: number; recognized: number; capped: boolean } | null {
  const elapsed = getSubscriptionMonths(startDate, now);
  const join = monthIndex(startDate);
  if (elapsed === null || join === null) return null;
  const adultStart = adultStartIndex(birthDate);
  if (adultStart === null || join >= adultStart) return { elapsed, recognized: elapsed, capped: false };

  const nowIdx = now.getFullYear() * 12 + now.getMonth();
  const minorEnd = Math.min(nowIdx, adultStart);
  const pre = Math.max(0, Math.min(minorEnd, M_2024_01) - join);
  const post = Math.max(0, minorEnd - Math.max(join, M_2024_01));
  const minor = Math.min(60, Math.min(pre, 24) + post);
  const adult = Math.max(0, nowIdx - adultStart);
  const recognized = Math.min(elapsed, minor + adult);
  return { elapsed, recognized, capped: recognized < elapsed };
}

export function calculateSubscriptionScore(startDate: string, now: Date = new Date(), birthDate = ''): number {
  const r = getRecognizedSubscriptionMonths(startDate, birthDate, now);
  if (r === null) return 1;
  return subscriptionScoreFromMonths(r.recognized);
}

/**
 * 배우자 청약통장 가산점 (주택공급에 관한 규칙 별표 1 비고 2, 2024.3.25 시행)
 * 배우자 가입기간의 50%를 가입기간 점수표에 넣어 산정하고 최대 3점. 본인 점수와 합친 통장 점수는 17점 상한.
 * 혼인신고한 배우자만, 배우자 통장이 공고일 현재 유지 중이고 그 통장으로 당첨된 적이 없어야 한다.
 * 민영주택 일반공급 가점제 기준(노부모부양 특별공급·국민주택 순차제 제외).
 * 배우자 통장에 미성년 상한(제10조제6항)이 적용되는지는 공식 해석 미확인이나,
 * 3점 상한 구조상 결과가 같아 배우자 생년월은 받지 않는다.
 */
export function spouseBonusFromMonths(months: number | null): number {
  if (months === null) return 0;
  const half = Math.floor(Math.max(0, months) / 2);
  if (half < 6) return 1;
  if (half < 12) return 2;
  return 3;
}

export function calculateSpouseBonus(spouseStartDate: string | undefined, now: Date = new Date()): number {
  const start = monthIndex(spouseStartDate ?? '');
  if (start === null || start > now.getFullYear() * 12 + now.getMonth()) return 0; // 미입력·잘못된 값·미래 가입월
  return spouseBonusFromMonths(getSubscriptionMonths(spouseStartDate!, now));
}

/** 통장 점수 내역: 본인 + 배우자(기혼일 때만), 합계 17점 상한 */
export function calculateSubscriptionBreakdown(
  input: Pick<
    EligibilityInput,
    'hasSubscriptionAccount' | 'subscriptionStartDate' | 'birthDate' | 'isMarried' | 'spouseSubscriptionStartDate'
  >,
  now: Date = new Date(),
): { own: number; spouse: number; total: number } {
  // 본인 통장이 없으면 청약할 수 없으므로 배우자 가산점도 없다
  if (input.hasSubscriptionAccount === false) return { own: 0, spouse: 0, total: 0 };
  const own = calculateSubscriptionScore(input.subscriptionStartDate, now, input.birthDate);
  const spouse = input.isMarried ? calculateSpouseBonus(input.spouseSubscriptionStartDate, now) : 0;
  return { own, spouse, total: Math.min(17, own + spouse) };
}

/**
 * 가점제(민영 1순위)에서 내 가점을 쓸 수 있는지
 * 유주택 세대는 1순위 가점제 대상에서 제외되고(주택공급에 관한 규칙 제28조제6항), 통장이 없으면 신청할 수 없다.
 * 통장 보유 여부를 모르는 이전 저장값은 쓸 수 있는 것으로 본다.
 */
export function canUseScore(input: Pick<EligibilityInput, 'isHomeless' | 'hasSubscriptionAccount'>): boolean {
  return input.isHomeless && input.hasSubscriptionAccount !== false;
}

/**
 * 총점 계산 및 등급/포지셔닝 결정
 * 총점 = 무주택(0~32) + 부양가족(0~35) + 청약통장(0~17) = 0~84점
 */
export function calculateTotalScore(input: EligibilityInput): ScoreResult {
  let homelessScore = 0;
  if (input.isHomeless) {
    // 만 30세 미만 미혼은 산정 불가 → 0점 (정책: 주택공급에관한규칙)
    const startDate = calcHomelessStartDate(input.birthDate, input.isMarried, input.marriageDate);
    if (startDate !== null) {
      homelessScore = calculateHomelessScore(input.homelessYears);
    }
  }
  const dependentsScore = calculateDependentsScore(input.dependentsCount);
  const subscriptionScore = calculateSubscriptionBreakdown(input).total;
  const totalScore = homelessScore + dependentsScore + subscriptionScore;

  let tier: ScoreResult['tier'];
  let positioning: string;

  if (totalScore >= 70) {
    tier = 'S';
    positioning =
      '청약 경쟁력이 매우 높습니다. 인기 단지 일반공급 도전이 가능합니다.';
  } else if (totalScore >= 55) {
    tier = 'A';
    positioning =
      '청약 경쟁력이 높습니다. 수도권 외곽 및 지방 인기 단지 도전을 권장합니다.';
  } else if (totalScore >= 40) {
    tier = 'B';
    positioning =
      '평균적인 청약 경쟁력입니다. 비인기 지역 또는 특별공급을 함께 검토하세요.';
  } else {
    tier = 'C';
    positioning =
      '현재 가점이 낮습니다. 특별공급 자격 여부를 확인하거나 가점을 적립하는 것을 권장합니다.';
  }

  return {
    homelessScore,
    dependentsScore,
    subscriptionScore,
    totalScore,
    tier,
    positioning,
  };
}

/**
 * 혼인 기간 계산 (년 단위)
 */
export function calcMarriageYears(marriageDate: string): number {
  if (!marriageDate) return Infinity;
  const [year, month] = marriageDate.split('-').map(Number);
  if (!year || !month) return Infinity;
  const start = new Date(year, month - 1, 1);
  return (new Date().getTime() - start.getTime()) / (1000 * 60 * 60 * 24 * 365.25);
}

/**
 * 특별공급 자격 판정 (세 유형 모두 무주택 세대 조건)
 * - 신혼부부: 혼인 7년 이내
 * - 생애최초: 청약통장 납입 12회 이상
 * - 다자녀: 미성년(만 19세 미만) 자녀 3명 이상
 */
export function calculateSpecialSupply(
  input: EligibilityInput,
): SpecialSupplyEligibility {
  // 세 유형 모두 청약통장이 있어야 한다. 없다고 답한 경우만 제외하고, 모름(이전 저장값)은 그대로 판정한다
  if (input.hasSubscriptionAccount === false) {
    return { newlyWed: false, firstHome: false, multiChild: false };
  }

  // 신혼부부: 무주택 + 기혼 + 혼인 7년 이내
  const newlyWed =
    input.isHomeless && input.isMarried && calcMarriageYears(input.marriageDate) <= 7;

  // 생애최초: 무주택 + 청약통장 납입 횟수 12회 이상
  const firstHome =
    input.isHomeless && input.subscriptionPaymentCount >= 12;

  // 다자녀: 무주택 + 미성년(만 19세 미만) 자녀 3명 이상
  const multiChild = input.isHomeless && (input.childrenCount ?? 0) >= 3;

  return { newlyWed, firstHome, multiChild };
}

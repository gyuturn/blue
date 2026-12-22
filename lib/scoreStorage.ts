import {
  calcHomelessYearsFromPolicy,
  calculateSpecialSupply,
  calculateTotalScore,
} from '@/lib/calculator';
import type { EligibilityInput, StoredScoreData } from '@/types';

// 계산기 작성 중 입력값은 기기에 저장하지 않는다 (#185) — 결과 URL 검증·계정 저장용 헬퍼만 둔다

const BOOLEAN_FIELDS = ['isHomeless', 'isMarried', 'hasRecentChild'] as const;
const STRING_FIELDS = ['birthDate', 'subscriptionStartDate', 'region', 'marriageDate'] as const;
const NUMBER_FIELDS = [
  'homelessYears',
  'dependentsCount',
  'subscriptionPaymentCount',
  'subscriptionBalance',
  'childrenCount',
] as const;

export function isEligibilityInput(value: unknown): value is EligibilityInput {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    BOOLEAN_FIELDS.every((k) => typeof v[k] === 'boolean') &&
    STRING_FIELDS.every((k) => typeof v[k] === 'string') &&
    NUMBER_FIELDS.every((k) => typeof v[k] === 'number' && Number.isFinite(v[k])) &&
    // 선택 필드: 없거나 유한한 숫자
    (v.monthlyPayment === undefined || (typeof v.monthlyPayment === 'number' && Number.isFinite(v.monthlyPayment))) &&
    // 선택 필드: 없거나 불리언
    (v.hasSubscriptionAccount === undefined || typeof v.hasSubscriptionAccount === 'boolean') &&
    // 선택 필드: 없거나 문자열
    (v.spouseSubscriptionStartDate === undefined || typeof v.spouseSubscriptionStartDate === 'string')
  );
}

// 무주택 기간은 입력 시점 값이 저장돼 있으므로 오늘 기준으로 다시 계산한다 (통장 기간·혼인 기간처럼)
export function refreshInput(input: EligibilityInput): EligibilityInput {
  return {
    ...input,
    homelessYears: calcHomelessYearsFromPolicy(input.birthDate, input.isMarried, input.marriageDate),
  };
}

export function toStoredScoreData(input: EligibilityInput, savedAt: number): StoredScoreData {
  const fresh = refreshInput(input);
  return {
    input: fresh,
    result: calculateTotalScore(fresh),
    specialSupply: calculateSpecialSupply(fresh),
    savedAt,
  };
}

export function scorePostBody(input: EligibilityInput): string {
  const { result, specialSupply, input: fresh } = toStoredScoreData(input, Date.now());
  return JSON.stringify({
    totalScore: result.totalScore,
    housingScore: result.homelessScore,
    dependentScore: result.dependentsScore,
    subscriptionScore: result.subscriptionScore,
    tier: result.tier,
    specialSupply,
    inputSnapshot: fresh,
  });
}

export function resultUrl(input: EligibilityInput, fromSaved = false): string {
  const params = new URLSearchParams({ data: JSON.stringify(input) });
  if (fromSaved) params.set('from', 'saved');
  return `/result?${params.toString()}`;
}

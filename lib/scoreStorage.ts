import {
  calcHomelessYearsFromPolicy,
  calculateSpecialSupply,
  calculateTotalScore,
} from '@/lib/calculator';
import type { EligibilityInput, StoredScoreData } from '@/types';

// 계산기 작성 중 임시저장 — 계산기는 로그인 사용자만 쓰므로(#175) 로그아웃·탈퇴 시 함께 지운다
// v2: 계산기가 6단계(결혼 질문을 2단계로)로 바뀌어 v1의 단계 번호와 호환되지 않는다
export const CALC_DRAFT_KEY = 'blue_calc_draft_v2';

export interface CalcDraft {
  v: 1;
  input: EligibilityInput;
  step: number;
  savedAt: number;
}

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
    (v.monthlyPayment === undefined || (typeof v.monthlyPayment === 'number' && Number.isFinite(v.monthlyPayment)))
  );
}

function parseJson(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parsed : null;
  } catch {
    return null;
  }
}

export function parseCalcDraft(raw: string | null): CalcDraft | null {
  const p = parseJson(raw);
  if (
    !p ||
    p.v !== 1 ||
    typeof p.savedAt !== 'number' ||
    typeof p.step !== 'number' ||
    !Number.isInteger(p.step) ||
    !isEligibilityInput(p.input)
  ) {
    return null;
  }
  return { v: 1, input: p.input, step: p.step, savedAt: p.savedAt };
}

export function serializeCalcDraft(input: EligibilityInput, step: number): string {
  const draft: CalcDraft = { v: 1, input, step, savedAt: Date.now() };
  return JSON.stringify(draft);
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

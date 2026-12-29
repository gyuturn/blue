import type { EligibilityInput, ScoreResult } from '@/types';
import type { CalculatorStepId } from '@/lib/analytics';

/** 필수 입력이 빠졌을 때 보여줄 안내와 초점을 옮길 입력칸 */
export interface MissingField {
  fieldId: string;
  message: string;
}

/** 기본값이 있어 값만으로는 답했는지 알 수 없는 항목 — 사용자가 직접 고른 것만 답으로 본다 (#250) */
export const EXPLICIT_FIELDS = [
  'isHomeless',
  'isMarried',
  'dependentsCount',
  'hasSubscriptionAccount',
  'childrenCount',
  'hasRecentChild',
] as const;
export type ExplicitField = (typeof EXPLICIT_FIELDS)[number];

const ALL_ANSWERED: ReadonlySet<ExplicitField> = new Set(EXPLICIT_FIELDS);
const STEP_ORDER: readonly CalculatorStepId[] = [
  'home',
  'marriage',
  'family',
  'subscription_account',
  'region',
  'children',
];

const MIN_AGE = 14; // 카카오 가입 가능 나이. 월 선택기 기본값(이번 달)을 그대로 넣은 실수를 거른다
const MIN_MARRIAGE_AGE = 16;

/** YYYY-MM → 월 인덱스. 형식이 틀리거나 아직 오지 않은 달이면 null (type="month" 미지원 브라우저는 자유 입력이다) */
function pastMonthIndex(value: string, now: Date): number | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return null;
  const [y, m] = value.split('-').map(Number);
  const index = y * 12 + m - 1;
  return y >= 1900 && index <= now.getFullYear() * 12 + now.getMonth() ? index : null;
}

// 값을 적었는데 막힌 경우 무엇이 잘못됐는지 알려준다
function monthMessage(value: string, emptyMessage: string): string {
  return value ? '1990-01처럼 입력해 주세요 (아직 오지 않은 달은 안 돼요)' : emptyMessage;
}

/**
 * 이 단계에서 아직 채우지 않은 첫 필수 항목. 다 채웠으면 null
 * answered를 생략하면 모두 직접 답한 것으로 보고 값만 확인한다 (결과 링크 검사용)
 */
export function getMissingField(
  step: CalculatorStepId,
  input: EligibilityInput,
  answered: ReadonlySet<ExplicitField> = ALL_ANSWERED,
  now: Date = new Date(),
): MissingField | null {
  const birth = pastMonthIndex(input.birthDate, now);

  switch (step) {
    case 'home':
      if (!answered.has('isHomeless')) {
        return { fieldId: 'home-options', message: '집이 있는지 골라 주세요' };
      }
      if (birth === null) {
        return { fieldId: 'birthDate', message: monthMessage(input.birthDate, '태어난 해와 달을 입력해 주세요') };
      }
      if (now.getFullYear() * 12 + now.getMonth() - birth < MIN_AGE * 12) {
        return { fieldId: 'birthDate', message: '태어난 해가 맞는지 확인해 주세요' };
      }
      return null;
    case 'marriage': {
      if (!answered.has('isMarried')) {
        return { fieldId: 'marriage-options', message: '결혼했는지 골라 주세요' };
      }
      if (!input.isMarried) return null;
      const marriage = pastMonthIndex(input.marriageDate, now);
      if (marriage === null) {
        return {
          fieldId: 'marriageDate',
          message: monthMessage(input.marriageDate, '혼인신고한 해와 달을 입력해 주세요'),
        };
      }
      if (birth !== null && marriage - birth < MIN_MARRIAGE_AGE * 12) {
        return { fieldId: 'marriageDate', message: '혼인신고한 해가 맞는지 확인해 주세요' };
      }
      return null;
    }
    case 'family':
      if (input.isMarried && input.dependentsCount < 1) {
        return { fieldId: 'family-count', message: '배우자도 가족 수에 넣어 주세요 (1명 이상)' };
      }
      if (!answered.has('dependentsCount')) {
        return { fieldId: 'family-count', message: "가족 수를 정하거나 '없어요'를 골라 주세요" };
      }
      return null;
    case 'subscription_account': {
      if (!answered.has('hasSubscriptionAccount')) {
        return { fieldId: 'account-options', message: '청약통장이 있는지 골라 주세요' };
      }
      if (input.hasSubscriptionAccount === false) return null;
      const start = pastMonthIndex(input.subscriptionStartDate, now);
      if (start === null) {
        return {
          fieldId: input.subscriptionStartDate ? 'subscriptionStartDate' : 'subscriptionPeriodYears',
          message: monthMessage(input.subscriptionStartDate, '청약통장 가입기간을 입력해 주세요'),
        };
      }
      if (birth !== null && start < birth) {
        return { fieldId: 'subscriptionPeriodYears', message: '가입기간이 나이보다 길어요. 다시 확인해 주세요' };
      }
      if (input.subscriptionPaymentCount < 1) {
        return { fieldId: 'subscriptionPaymentCount', message: '지금까지 낸 횟수를 입력해 주세요' };
      }
      if (!Number.isInteger(input.subscriptionPaymentCount) || input.subscriptionPaymentCount > 600) {
        return { fieldId: 'subscriptionPaymentCount', message: '낸 횟수가 맞는지 확인해 주세요' };
      }
      if (input.subscriptionBalance <= 0) {
        return { fieldId: 'subscriptionBalance', message: '통장에 모인 돈을 입력해 주세요' };
      }
      return null;
    }
    case 'region':
      return input.region ? null : { fieldId: 'region-options', message: '지금 사는 곳을 골라 주세요' };
    case 'children':
      if (!answered.has('childrenCount')) {
        return { fieldId: 'children-count', message: "자녀 수를 정하거나 '없어요'를 골라 주세요" };
      }
      if (input.childrenCount > 0 && !answered.has('hasRecentChild')) {
        return { fieldId: 'recent-child-options', message: '최근 2년 안에 아이를 낳았는지 골라 주세요' };
      }
      return null;
  }
}

/** 필수 항목이 빠진 첫 단계(1부터). 모두 채웠으면 null */
export function getFirstIncompleteStep(
  input: EligibilityInput,
  answered?: ReadonlySet<ExplicitField>,
  now?: Date,
): number | null {
  const index = STEP_ORDER.findIndex((step) => getMissingField(step, input, answered, now) !== null);
  return index === -1 ? null : index + 1;
}

/** 한국 시간 기준 이번 달 (YYYY-MM) — 월 선택기의 max로 쓴다 */
export function kstMonth(now: Date = new Date()): string {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 7);
}

/** 통장 점수를 보여줄 수 있는지 — 통장이 있다고 답하고 올바른 가입월을 넣은 뒤부터 (#252) */
export function canShowSubscriptionScore(
  input: EligibilityInput,
  answered: ReadonlySet<ExplicitField>,
  now: Date = new Date(),
): boolean {
  return (
    answered.has('hasSubscriptionAccount') &&
    input.hasSubscriptionAccount !== false &&
    pastMonthIndex(input.subscriptionStartDate, now) !== null
  );
}

/** 이 단계까지의 예상 점수. 아직 답하지 않은 항목의 최저점(가족 5점·통장 1점)은 더하지 않는다 (#252) */
export function getScoreSoFar(
  step: number,
  score: Pick<ScoreResult, 'homelessScore' | 'dependentsScore' | 'subscriptionScore'>,
  input: EligibilityInput,
  answered: ReadonlySet<ExplicitField>,
  now: Date = new Date(),
): number {
  let total = score.homelessScore;
  if (step >= 3 && answered.has('dependentsCount')) total += score.dependentsScore;
  if (step >= 4 && canShowSubscriptionScore(input, answered, now)) total += score.subscriptionScore;
  return total;
}

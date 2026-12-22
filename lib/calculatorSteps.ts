import type { EligibilityInput } from '@/types';
import type { CalculatorStepId } from '@/lib/analytics';

/** 필수 입력이 빠졌을 때 보여줄 안내와 초점을 옮길 입력칸 */
export interface MissingField {
  fieldId: string;
  message: string;
}

// YYYY-MM이고 이번 달 이전인지. type="month"를 지원하지 않는 브라우저는 자유 입력이라 형식도 확인한다
function isPastMonth(value: string, now: Date): boolean {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return false;
  const [y, m] = value.split('-').map(Number);
  return y >= 1900 && y * 12 + m <= now.getFullYear() * 12 + now.getMonth() + 1;
}

// 값을 적었는데 막힌 경우 무엇이 잘못됐는지 알려준다
function monthMessage(value: string, emptyMessage: string): string {
  return value ? '1990-01처럼 입력해 주세요 (아직 오지 않은 달은 안 돼요)' : emptyMessage;
}

/** 이 단계에서 아직 채우지 않은 첫 필수 항목. 다 채웠으면 null */
export function getMissingField(
  step: CalculatorStepId,
  input: EligibilityInput,
  now: Date = new Date(),
): MissingField | null {
  switch (step) {
    case 'home':
      if (input.isHomeless && !isPastMonth(input.birthDate, now)) {
        return { fieldId: 'birthDate', message: monthMessage(input.birthDate, '태어난 해와 달을 입력해 주세요') };
      }
      return null;
    case 'marriage':
      if (input.isMarried && !isPastMonth(input.marriageDate, now)) {
        return { fieldId: 'marriageDate', message: monthMessage(input.marriageDate, '혼인신고한 해와 달을 입력해 주세요') };
      }
      return null;
    case 'subscription_account':
      if (input.hasSubscriptionAccount === false) return null;
      if (!isPastMonth(input.subscriptionStartDate, now)) {
        return { fieldId: input.subscriptionStartDate ? 'subscriptionStartDate' : 'subscriptionPeriodYears', message: monthMessage(input.subscriptionStartDate, '청약통장 가입기간을 입력해 주세요') };
      }
      if (input.subscriptionPaymentCount < 1) {
        return { fieldId: 'subscriptionPaymentCount', message: '지금까지 낸 횟수를 입력해 주세요' };
      }
      if (input.subscriptionBalance <= 0) {
        return { fieldId: 'subscriptionBalance', message: '통장에 모인 돈을 입력해 주세요' };
      }
      return null;
    case 'region':
      return input.region ? null : { fieldId: 'region-options', message: '지금 사는 곳을 골라 주세요' };
    default:
      return null; // 가족·자녀는 0명이 올바른 답이라 막지 않는다
  }
}

import type { EligibilityInput } from '@/types';
import type { ExplicitField } from '@/lib/calculatorSteps';

/**
 * 지난 입력값에서 사용자가 답한 것으로 볼 항목 (#252)
 * 저장값만으로 답을 알 수 없는 항목은 빼서 계산기가 다시 묻게 한다
 */
export function answeredFromSnapshot(input: EligibilityInput): Set<ExplicitField> {
  // 통장 보유 여부가 없는 #248 이전 저장값은 고르지 않은 기본값이 섞여 있을 수 있어 모두 다시 묻는다
  if (input.hasSubscriptionAccount === undefined) return new Set();
  const answered = new Set<ExplicitField>(['isHomeless', 'isMarried', 'hasSubscriptionAccount', 'childrenCount']);
  // 기혼인데 0명이면 배우자를 빠뜨린 예전 저장값이다
  if (!input.isMarried || input.dependentsCount > 0) answered.add('dependentsCount');
  // 자녀가 없으면 최근 출산은 묻지 않는다
  if (input.childrenCount > 0) answered.add('hasRecentChild');
  return answered;
}

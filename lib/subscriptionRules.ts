/**
 * 청약통장 자격 규칙 (주택공급에 관한 규칙 기준)
 * 정책 수치·출처: docs/technical/issue-158-162-subscription-amount.md
 * 가점 계산과는 무관하다(통장 점수는 가입기간만 본다, lib/calculator.ts).
 */

const CAPITAL_AREA = ['서울특별시', '인천광역시', '경기도'];

/** 수도권 여부. 지역 미입력이면 null */
export function isCapitalArea(region: string): boolean | null {
  if (!region) return null;
  return CAPITAL_AREA.includes(region);
}

/**
 * 공공분양(국민주택) 1순위 납입 횟수 안내
 * - 투기과열지구·청약과열지역 24회, 그 밖의 수도권 12회(시·도지사가 24회까지), 수도권 밖 6회(12회까지)
 * - 서울은 2025.10 대책 이후 전역이 규제지역이라 24회가 필요할 수 있다(규제지역 목록은 수시로 바뀜)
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
      return '서울은 대부분 규제지역이라 공공분양 1순위에 24번이 필요할 수 있어요 (그 밖의 수도권은 12번)';
    }
    if (count >= 12) return '수도권 공공분양 1순위 횟수(12번)를 채웠어요. 투기과열지구 등 규제지역은 24번이 필요해요';
    return '수도권 공공분양 1순위는 12번 이상 내야 해요 (투기과열지구 등 규제지역은 24번)';
  }
  if (count >= 6) {
    return '수도권 밖 공공분양 1순위 횟수(6번)를 채웠어요. 지역에 따라 12번, 규제지역은 24번이 필요할 수 있어요';
  }
  return '수도권 밖 공공분양 1순위는 6번 이상 내야 해요 (지역에 따라 12번까지 늘어날 수 있어요)';
}

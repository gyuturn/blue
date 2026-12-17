# 미성년 가입기간 상한·배우자 통장 합산·미성년 납입 상한 (#183, #184, #216)

공식 근거: 「주택공급에 관한 규칙」(2026.11.24 시행) 제10조제4항·제5항·제6항, 별표 1 비고 2.
조사 결과(조문 인용·출처): #183, #184 이슈 댓글.

## 공통 원칙
- 서비스는 생년월·가입월을 **월 단위(YYYY-MM)**로만 받는다. 월 인덱스 `M(y,m) = y*12 + (m-1)`.
- 기준일: 공식은 입주자모집공고일. 서비스는 오늘이 속한 달을 기준월로 쓰고, "오늘 기준 참고 점수"임을 안내한다(기존과 같음).
- 성년 시작월(보수안): 생일의 '일'을 모르므로 19세 생일이 있는 달까지 미성년으로 본다.
  `adultStart = M(출생연도 + 19, 출생월) + 1`. 생일을 1일로 보는 안보다 최대 1개월 짧게 인정된다(과대 계상 방지).
- 생년월이 없거나 잘못된 값이면 미성년 보정을 하지 않는다(기존 동작).

## #183 미성년 가입기간 상한 (가점 통장 점수)
`lib/calculator.ts`
- `getRecognizedSubscriptionMonths(startDate, birthDate, now)` → `{ elapsed, recognized, capped } | null`
  - 성년 후 가입: `recognized = elapsed`
  - 그 외: `pre = 2024-01 전 미성년 개월`, `post = 2024-01 이후 미성년 개월`,
    `minor = min(60, min(pre, 24) + post)`, `adult = max(0, now - adultStart)`, `recognized = minor + adult`
- `calculateSubscriptionScore(startDate, now, birthDate = '')`: 세 번째 인자를 선택으로 추가해 기존 호출과 호환.
- 1순위 가입기간 요건 안내(`lib/subscriptionRules.ts`)에는 적용하지 않는다(제10조제6항은 가점에만 적용).
- 결과 화면: 보정됐으면 "인정 N년 M개월" + "미성년자일 때 가입한 기간은 최대 5년(2023년 이전은 2년)까지만 인정돼요".
- 한계: 자녀 양육·형제자매 부양 세대주인 미성년자(제2조제2호의2 "성년자")는 반영하지 못한다.

## #184 배우자 통장 합산 (최대 3점, 합계 17점)
- `EligibilityInput.spouseSubscriptionStartDate?: string` (YYYY-MM, 선택). 없으면 0점 → 예전 저장 데이터 호환. `isEligibilityInput`에서 있으면 문자열인지 검사.
- `spouseBonusFromMonths(months)`: `half = floor(months / 2)` → `<6` 1점, `<12` 2점, 그 외 3점. 가입월이 없으면 0점.
- `calculateTotalScore`: `subscriptionScore = min(17, own + (isMarried ? spouse : 0))`.
- 배우자 통장의 미성년 상한 적용 여부는 공식 해석 미확인. 3점 상한 구조상 결과가 같으므로 배우자 생년월은 받지 않는다.
- UI: 통장 단계에서 기혼일 때만 "배우자도 청약통장이 있나요? (선택)" 가입월 입력. 결과 화면에 "본인 X점 + 배우자 Y점" 내역.
- 안내: 혼인신고한 배우자만, 배우자 통장 유지 중·그 통장으로 당첨 이력 없음, 민간 아파트 가점제 기준.

## #216 미성년 납입 횟수·저축 총액 60회 상한 (공공분양)
- 회차별 납입 시기를 입력받지 않으므로 #162와 같이 "최근 회차부터 기준월까지 매달 냈다"고 가정한다.
  - 회차 i(0 = 이번 달)의 납입월 = `now - i`. 각 회차를 미성년(성년 시작월 전)·2024-01 전후로 나눈다.
  - 미성년 2024 전 회차는 24회까지, 미성년 전체는 60회까지 인정. 성년 회차는 전부 인정.
  - 저축 총액은 인정된 회차에만 월납입 한도(2024-11부터 25만 원, 그 전 10만 원)를 적용해 합산한다. 미성년 2024 전 회차는 최근 회차부터 24회를 인정한다(가정).
- `lib/subscriptionRules.ts`: `estimateRecognizedPayments(count, birthDate, now)` → `{ recognizedCount, capped }`, `estimateRecognizedTotal`에 `birthDate` 선택 인자 추가.
- 공공분양 분석(`lib/announcements.ts` 국민 분기)의 납입 횟수 판단을 인정 횟수로 바꾸고, 보정됐으면 안내 이유를 추가한다.
- 생애최초 특별공급(12회) 등 다른 판정에는 적용하지 않는다.

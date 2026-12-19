# #226 공고 D-day·접수 상태 한국 날짜 기준 계산

## 문제
- 2026-12-19 05:30 KST에 12/22 접수 공고가 D-3이 아닌 **D-4**로 표시됨 (테스터 제보).
- 원인: `getDday`/`getSubscriptionStatus`가 공고 날짜를 `new Date('YYYY-MM-DD')`(= **UTC 자정**)로,
  오늘을 `setHours(0,0,0,0)`(= **실행 환경 로컬 자정**)으로 만들어 서로 다른 기준을 비교했다.
  - 한국 브라우저: 오늘 = 12-18 15:00Z, 시작 = 12-22 00:00Z → 3.375일 → `ceil` → **D-4** (하루 종일 +1)
  - UTC 서버(Vercel): 한국 00:00~09:00에는 UTC 날짜가 전날이라 상태(`접수예정/접수중/마감`)가 9시간 늦게 바뀜

## 설계
- 기준: 청약 일정은 한국 날짜이므로 **"한국 시간 오늘"의 날짜**와 공고 날짜를 둘 다 **UTC 자정 타임스탬프**로 만들어 비교한다.
  - `kstTodayUtcMs(now)`: `now + 9h`의 UTC 연·월·일 → `Date.UTC(...)`
  - `dateOnlyUtcMs('YYYY-MM-DD')`: 앞 10자리 날짜만 파싱, 형식이 다르면 NaN → `''`/`'일정미정'`
  - 일수 = `Math.round((target - today) / DAY_MS)` (둘 다 자정이라 정수)
- 두 함수에 `now: Date = new Date()` 인자를 추가(기본값으로 기존 호출부 변경 없음) → 테스트에서 시각 고정.
- 기존 `KST_OFFSET_MS`/`DAY_MS` 상수를 재사용 (`getLookbackStartDate`와 같은 방식).

## 영향 범위
- `lib/announcements.ts` 단일 파일. 호출부(공고 목록·상세 클라이언트, 서버 `toAnnouncement`/`loadAnnouncements`/`loadAnnouncementById`)는 시그니처 호환.
- 서버에서 계산하는 `status`도 한국 날짜 기준으로 바뀌어 00~09시 KST 상태 지연이 함께 해소된다.

## 테스트
- `tests/dday.test.ts`: 제보 재현(05:30 KST → D-3), 00:00~09:00 KST 전 구간, 자정 경계, 접수 시작일·마감일 새벽, 하루짜리 접수, 월·연 경계, 잘못된 날짜.
- 실행 환경 시간대와 무관함을 `TZ=America/Los_Angeles`로도 확인.

## 참고 (기존 동작, 범위 밖)
- 접수 상태(`status`)는 서버에서 계산돼 응답 캐시(`s-maxage` + SWR)로 한국 자정 직후 최대 약 1시간 늦게 바뀔 수 있다. D-day 배지는 브라우저에서 즉시 계산된다.
- 날짜가 비었거나 형식이 다르면 `getDdayBadgeStyle('')`가 '마감' 배지를 주는 기존 동작은 그대로다.

# #181 로그인 게이트에 약관 동의 확인 추가

## 문제
카카오 콜백(`app/api/auth/kakao/callback/route.ts`)은 약관 동의 **전에** 세션 쿠키를 만든다.
그래서 `/agree`에서 동의하지 않고 나가도 로그인 상태로 계산기를 쓸 수 있고, 결과 화면이 점수를 계정에 저장했다.

## 설계
> #234에서 바뀜: 쿠키는 사용자별 서명 값이고, 쿠키가 없으면 DB(`user_terms_agreements`)로 판단한다.

동의 여부는 httpOnly 쿠키 `blue_terms_agreed=1`(설정: `app/api/auth/agree/route.ts`)로 판단한다.

| 위치 | 비로그인 | 로그인 + 미동의 | 로그인 + 동의 |
|------|----------|-----------------|---------------|
| `/calculator`, `/result` (서버 layout) | `LoginRequired` 화면 | `redirect('/agree')` | 그대로 |
| `POST /api/scores` | 401 | 403 `{ message: '약관 동의 후 이용할 수 있어요' }` | 201 |
| `POST /api/favorites`, `DELETE /api/favorites/[id]` | 401 | 403 (동일 메시지) | 기존 동작 |
| `GET /api/favorites` | 401 | 기존 동작 (읽기는 막지 않음) | 기존 동작 |

- 공용 헬퍼: `lib/auth/terms.ts`
  - `TERMS_AGREED_COOKIE`, `hasAgreedTerms()` (`next/headers`의 `cookies()`로 읽음)
  - `termsRequiredResponse()` — 403 JSON 응답
- 401(세션 없음)과 403(세션 있음, 동의 없음)을 구분한다. 클라이언트 `lib/scoreSync.ts`는 401을 `expired`, 그 외 4xx를 `failed`로 처리하므로 결과 화면은 403에서도 깨지지 않는다.
- 쓰기(저장·즐겨찾기 변경)만 막는다. 조회(GET)는 개인 데이터 노출 위험이 없고 동작 변화를 최소화하기 위해 유지한다.

## 한계 / 후속
- 쿠키는 브라우저 단위다. 다른 기기에서 처음 로그인하면 다시 동의해야 한다 (DB에 동의 시각 저장은 별도 이슈).
- `/agree`는 동의 후 `/`로 이동한다. 원래 가려던 화면으로 돌려보내기(`redirect` 파라미터)는 `/agree` 쪽 변경과 함께 다룬다.

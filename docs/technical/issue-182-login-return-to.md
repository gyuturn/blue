# 로그인 후 원래 화면으로 돌아가기 (returnTo) — #182

## 문제
카카오 로그인 콜백이 항상 `/`(또는 `/agree`)로 보냈다. 계산기 로그인 안내 화면에서 로그인하면 홈으로 떨어져, "내 점수 알아보기"를 다시 누르거나(점수 없음) 공고 목록으로 튕겼다(점수 있음).

또 `/api/auth/agree`가 검증 없는 `redirect` 쿼리로 리다이렉트해 오픈 리다이렉트 위험이 있었다.

## 흐름
```
로그인 링크 ── /api/auth/kakao?returnTo=/calculator
               │ sanitizeReturnTo() 통과 → 쿠키 blue_return_to (httpOnly, sameSite=lax, 10분)
               │ returnTo 없음 → 같은 origin의 Referer 경로로 대신
               ▼
           카카오 인증 → /api/auth/kakao/callback
               │ 약관 동의함   → 쿠키 경로로 이동 + 쿠키 삭제
               │ 약관 미동의   → /agree (쿠키 유지)
               ▼
           /agree → POST /api/auth/agree → { redirectTo } + 쿠키 삭제 → router.replace(redirectTo)
```

## 경로 검증 (`lib/auth/returnTo.ts`)
`sanitizeReturnTo(value)`는 같은 사이트 내부 경로만 돌려주고, 아니면 `null`을 돌려준다. 호출하는 쪽은 `resolveReturnTo()`로 `/`를 fallback으로 쓴다.

| 규칙 | 거부 예 |
|---|---|
| `/` 하나로 시작 | `https://evil.com`, `evil.com`, `//evil.com`, `///evil.com` |
| 백슬래시 금지 | `/\evil.com`, `\\evil.com` |
| 제어문자 금지 (URL 파서가 탭·개행을 지우는 우회 차단) | `/\t/evil.com` |
| 인코딩된 슬래시·백슬래시로 시작 금지 | `/%2F%2Fevil.com`, `/%5Cevil.com` |
| URL 파싱 후 origin 동일 | (이중 확인) |
| `/api/*`, `/agree` 금지 (정규화 후 판단) | `/api/auth/logout`, `/calculator/../api/x`, `/agree` |
| 2048자 초과 시 쿼리를 버리고 pathname만 | 긴 `/result?data=...` → `/result` |

쿠키에서 읽은 값도 콜백과 동의 API에서 다시 검증하고, `/agree` 페이지도 응답 값을 다시 검증한다.

## 로그인 링크별 복귀 경로
| 위치 | 복귀 경로 |
|---|---|
| `LoginRequired` (계산기·결과 게이트) | 클릭 시점의 `location.pathname + search` (레이아웃이 서버 컴포넌트라 클라이언트에서 계산) |
| `KakaoLoginButton` (헤더) | 클릭 시점의 현재 주소 |
| 홈 CTA "카카오로 로그인하고 점수 알아보기" | `/calculator` |
| 공고 목록 로그인 배너 | `/announcements` |
| 결과 화면 "다시 로그인" | 링크는 그대로 두고 Referer fallback으로 보던 결과 화면 복귀 |

## 동의 API 변경
`POST /api/auth/agree`는 리다이렉트 대신 JSON `{ redirectTo }`를 돌려준다. 경로 우선순위: `blue_return_to` 쿠키 → 검증된 `redirect` 쿼리 → `/`.

## 테스트
`tests/returnTo.test.ts` — 내부 경로 허용, 외부 URL·`//`·백슬래시·제어문자·인코딩 우회·API 경로 거부, 길이 제한, Referer origin 확인, 링크 생성.

# #175 비로그인 localStorage 기능 삭제 — 비로그인은 공고 조회만

## 결정
- 비로그인 사용자는 **공고 조회(목록·상세·지도)만** 쓴다. 가점 계산·결과·즐겨찾기는 로그인 후 이용한다.
- 비로그인 사용자를 위해 쓰던 localStorage 저장(#79 게스트 점수, #117 기기 점수 메인 이동, 게스트 즐겨찾기)을 모두 삭제한다.
- 점수의 유일한 영속 저장소는 계정(`subscription_scores`)이다. 계산 중 탭 안의 임시 상태는 기존처럼 `sessionStorage('scoreData')`를 쓴다.

## 변경 범위

| 영역 | 변경 |
|---|---|
| 로그인 게이트 | `app/calculator/layout.tsx`, `app/result/layout.tsx` (서버 컴포넌트) — `getSession()`이 없으면 `LoginRequired` 화면을 렌더 |
| 공통 컴포넌트 | `components/auth/LoginRequired.tsx` (안내 + 카카오 로그인 + 공고 보기) |
| 홈 | `LastScoreCard`, `DeviceScoreRedirect` 삭제. 비로그인 CTA는 로그인으로 |
| 레이아웃 | 기기 점수 인라인 리다이렉트 스크립트 삭제, `LegacyStorageCleanup`으로 예전 키 1회 정리 |
| 결과 | localStorage 저장·"이 기기에 저장했어요" 삭제. 계정 저장만 |
| 공고 목록/상세 | localStorage 점수 fallback 삭제. 로그인 시 `sessionStorage` → `/api/scores/latest` 순. 비로그인은 즐겨찾기 UI 숨김 |
| `useFavorites` | localStorage 분기 삭제 — 비로그인은 빈 목록, toggle 무시 |
| `lib/home.ts` | `hasDeviceScore`, `deviceScoreRedirectScript` 삭제 (서버 판정 `shouldShowAnnouncementsAsHome`만 유지) |
| `lib/scoreStorage.ts` | `LAST_SCORE_KEY`·`SYNC_DISMISSED_KEY`·`SavedScoreRecord`·`shouldOfferSync` 등 기기 기록 전용 코드 삭제 |

## 남기는 것
- **계산기 작성 중 임시저장(`blue_calc_draft_v2`)** — 이제 로그인 사용자만 계산기에 들어오므로 비로그인 저장이 아니다. 단계 중간 이탈 복구 UX를 유지한다. 로그아웃·탈퇴 시 함께 지운다.
- `hooks/useLocalStorage.ts` — draft 전용으로 계속 사용.

## 예전 데이터 정리
기존 게스트가 남긴 키(`blue_last_score_v1`, `blue_sync_dismissed_v1`, `blue_favorites`, 예전 지역 키)는 읽지 않으므로 루트 레이아웃의 클라이언트 컴포넌트가 접속 시 지운다.
로그인 사용자의 기기 점수를 계정으로 옮기는 마이그레이션은 하지 않는다 — 로그인 사용자는 이미 계산 시 계정에 저장됐다(#79 이후).

## 리스크
- 게스트로 점수를 보던 사용자는 다시 로그인 후 계산해야 한다 (의도된 변경).
- 로그인 게이트는 레이아웃에서 쿠키를 읽으므로 두 경로는 동적 렌더링이 된다 (이미 클라이언트 페이지라 영향 미미).
- 세션 만료 중 결과 화면에 있던 사용자는 기존과 같이 "로그인 만료" 저장 오류 문구를 본다.

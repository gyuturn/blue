# #185 계산기 임시저장(이어하기) 기능 삭제

## 배경
계산기는 작성 중 입력값(생년월일·혼인신고일·부양가족 수·통장 정보 등)을 localStorage `blue_calc_draft_v2`에 저장하고, 다시 들어오면 "이어서 할까요?" 배너로 복구했다. #175 이후 이 키는 로그아웃 버튼·탈퇴 때만 지웠다. 로그인이 저절로 만료되면 남아서, 공용 기기의 다음 사용자에게 이전 사용자의 입력값이 보일 수 있었다.

계산은 1분 안팎이면 끝나서 중간 저장의 가치가 작다. 그래서 기기에 개인 입력값을 남기는 기능 자체를 없앤다.

## 결정
- 계산기 입력/단계는 React state로만 관리한다. 새로고침하거나 이탈하면 처음부터 다시 입력한다.
- 이미 남아 있는 `blue_calc_draft_v2`는 `LEGACY_DEVICE_KEYS`에 넣는다. `LegacyStorageCleanup`이 접속할 때마다 지운다.
- 이제 localStorage에는 개인 데이터를 쓰지 않는다. 로그아웃·탈퇴 시 `clearAccountDeviceData`가 하는 일은 두 가지다. 예전 키를 지우고, sessionStorage `scoreData`(결과 화면 점수·입력값)를 지운다.

## 변경 파일
| 파일 | 변경 |
|---|---|
| `app/calculator/page.tsx` | draft 구독·저장 effect, `resumeDecided` 상태, 이어하기 배너, `clampStep` 제거 |
| `app/result/page.tsx` | draft 삭제 effect와 관련 import 제거 |
| `lib/scoreStorage.ts` | `CALC_DRAFT_KEY`, `CalcDraft`, `parseCalcDraft`, `serializeCalcDraft`, 이제 안 쓰는 `parseJson` 제거 |
| `lib/deviceStorage.ts` | `blue_calc_draft_v2`를 `LEGACY_DEVICE_KEYS`에 추가, `ACCOUNT_LOCAL_KEYS` 제거 |
| `hooks/useLocalStorage.ts` | 사용처가 없어 삭제 |
| `components/auth/WithdrawForm.tsx` | 탈퇴 안내 목록에서 "이 기기에 남은 계산 중 입력 기록" 제거 |
| `README.md`, `docs/architecture/c4-architecture.md` | localStorage 설명 갱신 |

## 영향
- 가점 계산 로직(`lib/calculator.ts`)은 바뀌지 않았다.
- 계산 → 결과(`/result?data=...`) → 계정 저장(`POST /api/scores`) 흐름은 그대로다.
- 이어하기 UX는 사라진다. 대신 공용 기기에 이전 사용자의 입력값이 노출될 위험이 없어진다.

# #242 iOS 수준의 터치 반응·드래그·전환

> 스프링 값·닫힘 판정·동작 줄이기는 #244에서 바뀌었다: `docs/technical/issue-244-apple-design-skill.md`

## 라이브러리 선택
| 후보 | 판단 |
|---|---|
| **`motion`** (구 framer-motion, MIT) | ✅ 채택. 놓는 순간의 속도를 이어받고 중간에 끊을 수 있는 스프링을 제공하고 유지보수가 활발하다 |
| `vaul` | ❌ 바텀시트 전용으로 유명하지만 2024-12 이후 릴리스가 없다 |
| `@base-ui/react` Drawer | ❌ 이미 있는 뒤로가기 처리(#192)를 옮겨야 하고, 시트 하나를 위해 들이기엔 크다 |
| `react-modal-sheet` | ❌ `motion` 위의 래퍼. 필요한 부분은 직접 쓰는 편이 작다 |

`motion`은 **바텀시트에만** 쓴다. 누름 반응·탭·스위치·아코디언은 CSS만으로 충분하다.

## 구조
| 파일 | 역할 |
|---|---|
| `lib/gesture.ts` | 고무줄 저항, 놓는 속도 계산, 닫힘 판정 (순수 함수, `tests/gesture.test.ts`) |
| `components/ui/BottomSheet.tsx` | 드래그·스프링·닫힘 애니메이션 + 기존 history 처리 |
| `components/ui/SegmentedControl.tsx` / `Switch.tsx` / `Collapse.tsx` | 공용 UI |
| `app/globals.css` | `pressable` / `pressable-card` 유틸리티, 스프링 곡선, `disclosure` |

## 바텀시트 설계
- 터치는 `touchmove`(passive: false)로 처리한다. Pointer 이벤트는 브라우저 스크롤이 시작되면 `pointercancel`로 끊긴다. 마우스는 상단 핸들 영역에서만 pointer 이벤트로 처리한다.
- 첫 움직임에서 한 번만 방향을 정한다: 가로 → 무시, 위로·이미 스크롤된 본문 → 브라우저 스크롤, 맨 위에서 아래로 → 시트 드래그.
- 끄는 도중 손이 닿은 요소가 사라져도(로딩 화면 → 상세) 그 요소에서 터치를 이어받아 멈추지 않는다.
- 닫기 요청(✕·배경·ESC·뒤로가기·드래그)은 모두 애니메이션이 끝난 뒤 `onClose`를 부른다. 그래서 history 정리(#192)는 기존 흐름 그대로다.
- 닫히는 중에 다시 잡으면 되살릴 수 있다. 단, 뒤로가기로 닫을 때는 history entry가 이미 소비돼 되살리지 않는다.
- 상세 정보가 로드돼 높이가 바뀌면 `ResizeObserver`로 늘어난 만큼 보정해 튀지 않고 자란다.
- 시트 코드(`motion` 포함 약 41KB gzip)는 첫 화면 번들에서 빼고, 화면이 뜬 뒤 미리 받는다. `next/dynamic`은 처음 열 때 약 0.3초 늦게 떠서 쓰지 않았다. 코드를 받지 못하면 `/announcements/[id]` 페이지로 보낸다.

## 누름 반응 쓰는 법
- 버튼·칩·선택지: `pressable`, 큰 카드: `pressable-card`
- 색·그림자 전환이 포함돼 있으므로 `transition-*`과 함께 쓰지 않는다.

## 접근성·호환
- `prefers-reduced-motion`: 이동·크기 변화를 없애고 누름은 투명도로 표시한다.
- `linear()`·`::details-content` 미지원 브라우저는 일반 곡선·즉시 펼침으로 동작한다.

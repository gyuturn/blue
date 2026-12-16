// tests/deviceStorage.test.ts가 node로 직접 불러오므로 상대 경로로 import한다
import { LEGACY_REGION_KEY } from './regions.ts';

// 더는 읽지 않는 예전 키 — 남아 있으면 접속 시 지운다
// (#175: 게스트 점수 기록 · 계정 동기화 거절 기록 · 게스트 즐겨찾기 · 예전 지역 선택)
// (#185: 계산기 작성 중 임시저장 — 공용 기기에 개인 입력값을 남기지 않도록 기능 삭제)
export const LEGACY_DEVICE_KEYS = [
  'blue_last_score_v1',
  'blue_sync_dismissed_v1',
  'blue_favorites',
  LEGACY_REGION_KEY,
  'blue_calc_draft_v2',
] as const;

// 결과 화면이 탭 단위로 남기는 점수·입력값
const ACCOUNT_SESSION_KEYS = ['scoreData'] as const;

interface StorageLike {
  removeItem(key: string): void;
}

function removeAll(storage: StorageLike, keys: readonly string[]): void {
  for (const key of keys) {
    try {
      storage.removeItem(key);
    } catch {
      // 저장소 접근이 막힌 환경(사파리 개인정보 보호 모드 등)은 무시한다
    }
  }
}

export function clearLegacyDeviceData(local: StorageLike = window.localStorage): void {
  removeAll(local, LEGACY_DEVICE_KEYS);
}

export function clearAccountDeviceData(
  local: StorageLike = window.localStorage,
  session: StorageLike = window.sessionStorage,
): void {
  // localStorage에는 더 이상 개인 데이터를 쓰지 않지만, 정리 전 남은 예전 키는 함께 지운다
  removeAll(local, LEGACY_DEVICE_KEYS);
  removeAll(session, ACCOUNT_SESSION_KEYS);
}

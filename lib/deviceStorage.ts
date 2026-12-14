import { LEGACY_REGION_KEY } from '@/lib/regions';
import { CALC_DRAFT_KEY } from '@/lib/scoreStorage';

// 비로그인 저장 기능을 없애면서(#175) 더는 읽지 않는 예전 키 — 남아 있으면 접속 시 지운다
// (게스트 점수 기록 · 계정 동기화 거절 기록 · 게스트 즐겨찾기 · 예전 지역 선택)
export const LEGACY_DEVICE_KEYS = [
  'blue_last_score_v1',
  'blue_sync_dismissed_v1',
  'blue_favorites',
  LEGACY_REGION_KEY,
] as const;

// 로그인 사용자가 이 기기에 남기는 개인 데이터 — 로그아웃·탈퇴 시 지운다
const ACCOUNT_LOCAL_KEYS = [CALC_DRAFT_KEY] as const;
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
  removeAll(local, [...LEGACY_DEVICE_KEYS, ...ACCOUNT_LOCAL_KEYS]);
  removeAll(session, ACCOUNT_SESSION_KEYS);
}

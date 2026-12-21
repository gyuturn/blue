// 운영 대시보드(#232) 접근 판정 — 순수 함수 (node --test로 직접 테스트)

export const ADMIN_ROLE = 'admin';

/**
 * - login: 로그인 필요
 * - admin: 전체 화면
 * - denied: 관리자가 아님 → 404
 * - unavailable: DB 오류로 역할을 확인하지 못함 → 공개 정보만 보이는 제한 모드
 */
export type AdminAccess = 'login' | 'admin' | 'denied' | 'unavailable';

export type RoleLookup = { ok: true; role: string | null } | { ok: false };

export function decideAccess(userId: string | null | undefined, lookup: RoleLookup | null): AdminAccess {
  if (!userId) return 'login';
  if (!lookup || !lookup.ok) return 'unavailable';
  return lookup.role === ADMIN_ROLE ? 'admin' : 'denied';
}

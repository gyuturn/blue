// 약관 동의 쿠키 형식과 판정 규칙 (#234). node --test로 직접 테스트하므로 next/*·`@/` 런타임 import를 쓰지 않는다.
import { signPayload, verifyPayload } from './sessionToken.ts';

/** 약관·처리방침 중 하나라도 시행일이 바뀌면 함께 올린다 (tests/termsConsent.test.ts가 확인한다). 재동의를 강제하지는 않는다 */
export const TERMS_VERSION = '2026-12-22';

export interface Consent {
  version: string;
  agreedAt: Date;
}

/**
 * - valid: 이 사용자가 동의했다고 서명된 쿠키. pending이면 아직 DB에 저장하지 못한 동의다
 * - legacy: 예전 값 `1`. 누가 언제 동의했는지 알 수 없다
 */
export type ConsentCookie =
  | { kind: 'valid'; consent: Consent; pending: boolean }
  | { kind: 'legacy' }
  | { kind: 'none' };

export type ConsentLookup = { ok: true; consent: Consent | null } | { ok: false };

// 사용자 id는 쿠키에 담지 않고 서명에만 섞는다 — 다른 계정으로 로그인하면 검증에 실패한다
const context = (userId: string) => `blue_terms:${userId}:`;

export function signConsent(userId: string, consent: Consent, pending: boolean, key: CryptoKey): Promise<string> {
  return signPayload(
    { version: consent.version, agreedAt: consent.agreedAt.toISOString(), pending },
    key,
    context(userId),
  );
}

export async function readConsentCookie(
  value: string | undefined,
  userId: string,
  key: CryptoKey | null,
): Promise<ConsentCookie> {
  if (value === '1') return { kind: 'legacy' };
  if (!value || !key) return { kind: 'none' };
  const p = await verifyPayload(value, key, context(userId));
  if (!p || typeof p.version !== 'string' || !p.version || typeof p.agreedAt !== 'string') return { kind: 'none' };
  const agreedAt = new Date(p.agreedAt);
  if (Number.isNaN(agreedAt.getTime())) return { kind: 'none' };
  return { kind: 'valid', consent: { version: p.version, agreedAt }, pending: p.pending === true };
}

/** 화면·API 게이트. 유효한 쿠키면 DB를 읽지 않는다. 예전 쿠키는 다음 로그인 전까지만 인정한다 */
export async function isConsented(cookie: ConsentCookie, lookup: () => Promise<ConsentLookup>): Promise<boolean> {
  if (cookie.kind !== 'none') return true;
  const found = await lookup();
  return found.ok && found.consent !== null;
}

/** 로그인 직후 판정. cookie: 'keep'은 그대로 두기, 'clear'는 지우기, Consent는 DB 기준으로 새로 발급 */
export interface LoginDecision {
  agreed: boolean;
  cookie: 'keep' | 'clear' | Consent;
}

// 저장 대기 동의를 인정하는 기간. 길게 두면 다른 기기에서 탈퇴한 뒤에도 옛 동의가 되살아난다
const PENDING_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** DB 장애 때 받아 쿠키에만 있는 동의 중, 로그인할 때 DB로 옮길 것 */
export function consentToBackfill(cookie: ConsentCookie, now = Date.now()): Consent | null {
  if (cookie.kind !== 'valid' || !cookie.pending) return null;
  return now - cookie.consent.agreedAt.getTime() <= PENDING_MAX_AGE_MS ? cookie.consent : null;
}

export function decideLogin(cookie: ConsentCookie, lookup: ConsentLookup): LoginDecision {
  if (lookup.ok && lookup.consent) return { agreed: true, cookie: lookup.consent };
  // DB를 읽지 못하면 이 사용자의 서명 쿠키로만 판단한다 — 로그인은 DB 장애와 무관해야 한다
  if (!lookup.ok && cookie.kind === 'valid') return { agreed: true, cookie: 'keep' };
  // 동의한 근거가 없으면(예전 쿠키, 다른 계정의 쿠키, 다른 기기에서 탈퇴) 새로 동의받는다.
  // 쿠키를 지우지 않으면 동의 화면을 건너뛰어도 게이트를 통과한다
  return { agreed: false, cookie: 'clear' };
}

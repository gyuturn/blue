// 약관 동의 쿠키. DB 조회를 줄이는 캐시이고 기준은 user_terms_agreements다.
// node --test로 직접 테스트하므로 next/*·`@/` 런타임 import를 쓰지 않는다.
import { signPayload, verifyPayload } from './sessionToken.ts';

// 사용자 id를 서명에 섞는다 — 같은 브라우저에서 다른 계정으로 로그인하면 검증에 실패한다
const context = (userId: string) => `blue_terms:${userId}:`;

export function signTermsCookie(userId: string, key: CryptoKey): Promise<string> {
  return signPayload({ agreed: true }, key, context(userId));
}

export async function verifyTermsCookie(
  value: string | undefined,
  userId: string,
  key: CryptoKey | null,
): Promise<boolean> {
  if (!value || !key) return false;
  return (await verifyPayload(value, key, context(userId)))?.agreed === true;
}

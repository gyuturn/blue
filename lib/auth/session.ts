import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import type { SessionUser, TokenData } from '@/types/auth';
import { verifyKakaoId } from '@/lib/auth/kakao';
import { db, describeDbError } from '@/lib/db';
import { findExternalUserId } from '@/lib/db/accounts';
import { withDbTimeout } from '@/lib/db/timeout';
import {
  SESSION_MAX_AGE,
  checkSessionOwner,
  describeSecretProblem,
  importSigningKey,
  resolveSessionSecret,
  signSessionToken,
  verifySessionToken,
  type OwnerCheck,
} from '@/lib/auth/sessionToken';

const SESSION_COOKIE = 'blue_session';
const ACCESS_TOKEN_COOKIE = 'blue_access_token';
const REFRESH_TOKEN_COOKIE = 'blue_refresh_token';
const EXPIRES_AT_COOKIE = 'blue_token_expires_at';

let warnedAbout: string | null = null;

// 서명 키 — 매 요청 env를 읽되(키 교체 반영), 문제 로그는 같은 내용이면 한 번만 남긴다
export async function getSigningKey(): Promise<CryptoKey | null> {
  const resolved = resolveSessionSecret(process.env);
  const problem = describeSecretProblem(resolved);
  if (problem && problem !== warnedAbout) {
    warnedAbout = problem;
    if (resolved) console.warn(`[session] ${problem}`);
    else console.error(`[session] ${problem}`);
  }
  return resolved ? importSigningKey(resolved) : null;
}

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
};

export async function setSession(user: SessionUser, tokens: TokenData): Promise<void> {
  const key = await getSigningKey();
  // 키가 없으면(운영 설정 누락) 세션을 만들지 않는다 — 콜백이 잡아 로그인 실패로 안내한다
  if (!key) throw new Error('세션 서명 키 없음 (SESSION_SECRET)');
  const token = await signSessionToken(user, key);

  const cookieStore = await cookies();

  cookieStore.set(SESSION_COOKIE, token, {
    ...BASE_COOKIE_OPTIONS,
    maxAge: SESSION_MAX_AGE,
  });

  cookieStore.set(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    ...BASE_COOKIE_OPTIONS,
    maxAge: Math.max(0, tokens.expiresAt - Math.floor(Date.now() / 1000)),
  });

  cookieStore.set(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
    ...BASE_COOKIE_OPTIONS,
    sameSite: 'strict',
    maxAge: SESSION_MAX_AGE,
  });

  cookieStore.set(EXPIRES_AT_COOKIE, String(tokens.expiresAt), {
    ...BASE_COOKIE_OPTIONS,
    maxAge: SESSION_MAX_AGE,
  });
}

export async function getSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  // 서명·만료를 확인한다 — 변조되었거나 예전(서명 없는) 형식이면 비로그인으로 본다 (#176)
  const key = await getSigningKey();
  if (!key) return null;
  return verifySessionToken(raw, key);
}

// 쓰기 API 전용: 서명된 세션이 아직 카카오에서 유효한 회원인지 확인한다 (#139 — 탈퇴 후 다른 기기 세션)
// access token은 middleware가 갱신했다면 cookies()에 새 값이 반영되어 있다
export async function verifySessionOwner(userId: string): Promise<OwnerCheck | 'unavailable'> {
  let externalUserId: string | null;
  try {
    externalUserId = await withDbTimeout(findExternalUserId(db, userId));
  } catch (err) {
    console.error('[session] 사용자 조회 실패:', describeDbError(err));
    return 'unavailable';
  }
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_TOKEN_COOKIE)?.value || undefined;
  return checkSessionOwner(externalUserId, accessToken, verifyKakaoId);
}

export async function clearSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete({ name: SESSION_COOKIE, path: '/' });
  cookieStore.delete({ name: ACCESS_TOKEN_COOKIE, path: '/' });
  cookieStore.delete({ name: REFRESH_TOKEN_COOKIE, path: '/' });
  cookieStore.delete({ name: EXPIRES_AT_COOKIE, path: '/' });
}

// verifySessionOwner 결과가 'ok'가 아닐 때의 응답 — 401이면 클라이언트는 "로그인 만료"로 안내한다 (lib/scoreSync.ts)
export function ownerRejectedResponse(result: Exclude<OwnerCheck, 'ok'> | 'unavailable') {
  if (result === 'unavailable') return NextResponse.json({ error: 'db_unavailable' }, { status: 503 });
  return result === 'mismatch'
    ? NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    : NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}

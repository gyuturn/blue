import { cache } from 'react';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getSigningKey } from '@/lib/auth/session';
import {
  TERMS_VERSION,
  consentToBackfill,
  decideLogin,
  isConsented,
  readConsentCookie,
  signConsent,
  type Consent,
  type ConsentCookie,
  type ConsentLookup,
} from '@/lib/auth/termsConsent';
import { db, describeDbError } from '@/lib/db';
import { findConsent, recordConsent, upsertLogin } from '@/lib/db/accounts';

// 약관 동의 쿠키 — 서명된 동의 정보. 예전 값은 `1` (#234)
export const TERMS_AGREED_COOKIE = 'blue_terms_agreed';

const ONE_YEAR = 60 * 60 * 24 * 365;
// DB가 느려도 로그인·화면이 오래 멈추지 않게 한다
const DB_TIMEOUT_MS = 3000;

async function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`DB 응답 없음 (${DB_TIMEOUT_MS}ms)`)), DB_TIMEOUT_MS);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function readCookie(userId: string): Promise<ConsentCookie> {
  const cookieStore = await cookies();
  return readConsentCookie(cookieStore.get(TERMS_AGREED_COOKIE)?.value, userId, await getSigningKey());
}

async function setConsentCookie(
  response: NextResponse,
  userId: string,
  consent: Consent,
  pending: boolean,
): Promise<void> {
  const key = await getSigningKey();
  if (!key) return; // 키가 없으면 세션도 만들 수 없으므로 여기까지 오지 않는다
  response.cookies.set(TERMS_AGREED_COOKIE, await signConsent(userId, consent, pending, key), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: ONE_YEAR,
  });
}

// 카카오 콜백은 동의 전에 세션을 먼저 만들므로, 세션만으로는 "이용 가능"을 보장하지 못한다 (#181)
export const hasAgreedTerms = cache(async (userId: string): Promise<boolean> =>
  isConsented(await readCookie(userId), async () => {
    try {
      return { ok: true, consent: await withTimeout(findConsent(db, userId)) };
    } catch (err) {
      console.error('[terms] 동의 조회 실패:', describeDbError(err));
      return { ok: false };
    }
  }),
);

/** 로그인 직후: users 적재 + 동의 여부 확인. DB 오류여도 예외를 던지지 않는다 */
export async function syncLogin(
  userId: string,
): Promise<{ agreed: boolean; applyCookie: (response: NextResponse) => Promise<void> }> {
  const cookie = await readCookie(userId);
  let lookup: ConsentLookup;
  try {
    lookup = await withTimeout(
      (async (): Promise<ConsentLookup> => {
        await upsertLogin(db, userId);
        // DB 장애 때 받은 동의를 실제 동의 시각으로 옮긴다
        const backfill = consentToBackfill(cookie);
        if (backfill) await recordConsent(db, userId, backfill);
        return { ok: true, consent: await findConsent(db, userId) };
      })(),
    );
  } catch (err) {
    console.error('[login] users 저장 실패 — 로그인은 계속합니다:', describeDbError(err));
    lookup = { ok: false };
  }

  const decision = decideLogin(cookie, lookup);
  return {
    agreed: decision.agreed,
    applyCookie: async (response) => {
      if (decision.cookie === 'keep') return;
      if (decision.cookie === 'clear') response.cookies.delete({ name: TERMS_AGREED_COOKIE, path: '/' });
      else await setConsentCookie(response, userId, decision.cookie, false);
    },
  };
}

/** 동의 화면에서 동의했을 때: DB와 쿠키에 함께 남긴다. DB 저장에 실패하면 다음 로그인 때 다시 저장한다 */
export async function saveConsent(response: NextResponse, userId: string): Promise<void> {
  const consent: Consent = { version: TERMS_VERSION, agreedAt: new Date() };
  let pending = false;
  try {
    await withTimeout(recordConsent(db, userId, consent));
  } catch (err) {
    console.error('[terms] 동의 저장 실패 — 다음 로그인 때 다시 저장합니다:', describeDbError(err));
    pending = true;
  }
  await setConsentCookie(response, userId, consent, pending);
}

export const TERMS_REQUIRED_MESSAGE = '약관 동의 후 이용할 수 있어요';

// 로그인했지만 동의하지 않은 사용자의 쓰기 요청을 막을 때 쓰는 403 응답
export function termsRequiredResponse() {
  return NextResponse.json({ message: TERMS_REQUIRED_MESSAGE }, { status: 403 });
}

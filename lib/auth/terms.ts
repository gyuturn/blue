import { cache } from 'react';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getSigningKey } from '@/lib/auth/session';
import { signTermsCookie, verifyTermsCookie } from '@/lib/auth/termsCookie';
import { db, describeDbError } from '@/lib/db';
import { hasRequiredAgreements } from '@/lib/db/accounts';
import { withDbTimeout } from '@/lib/db/timeout';

export const TERMS_AGREED_COOKIE = 'blue_terms_agreed';

const ONE_YEAR = 60 * 60 * 24 * 365;

export async function setTermsCookie(response: NextResponse, userId: string): Promise<void> {
  const key = await getSigningKey();
  if (!key) return; // 키가 없으면 세션도 만들 수 없으므로 여기까지 오지 않는다
  response.cookies.set(TERMS_AGREED_COOKIE, await signTermsCookie(userId, key), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: ONE_YEAR,
  });
}

// 카카오 콜백은 동의 전에 세션을 먼저 만들므로, 세션만으로는 "이용 가능"을 보장하지 못한다 (#181)
// 이 사용자의 쿠키가 있으면 DB를 읽지 않는다. 쿠키가 없고 DB도 읽지 못하면 미동의로 본다
export const hasAgreedTerms = cache(async (userId: string): Promise<boolean> => {
  const cookieStore = await cookies();
  const value = cookieStore.get(TERMS_AGREED_COOKIE)?.value;
  if (await verifyTermsCookie(value, userId, await getSigningKey())) return true;
  try {
    return await withDbTimeout(hasRequiredAgreements(db, userId));
  } catch (err) {
    console.error('[terms] 동의 조회 실패:', describeDbError(err));
    return false;
  }
});

export const TERMS_REQUIRED_MESSAGE = '약관 동의 후 이용할 수 있어요';

// 로그인했지만 동의하지 않은 사용자의 쓰기 요청을 막을 때 쓰는 403 응답
export function termsRequiredResponse() {
  return NextResponse.json({ message: TERMS_REQUIRED_MESSAGE }, { status: 403 });
}

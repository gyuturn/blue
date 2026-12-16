import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

// 약관 동의 여부 쿠키 (app/api/auth/agree/route.ts가 설정한다)
export const TERMS_AGREED_COOKIE = 'blue_terms_agreed';

// 카카오 콜백은 동의 전에 세션을 먼저 만들므로, 세션만으로는 "이용 가능"을 보장하지 못한다 (#181)
export async function hasAgreedTerms(): Promise<boolean> {
  const cookieStore = await cookies();
  return cookieStore.get(TERMS_AGREED_COOKIE)?.value === '1';
}

export const TERMS_REQUIRED_MESSAGE = '약관 동의 후 이용할 수 있어요';

// 로그인했지만 동의하지 않은 사용자의 쓰기 요청을 막을 때 쓰는 403 응답
export function termsRequiredResponse() {
  return NextResponse.json({ message: TERMS_REQUIRED_MESSAGE }, { status: 403 });
}

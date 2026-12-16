import { NextRequest, NextResponse } from 'next/server';
import { RETURN_TO_COOKIE, resolveReturnTo, sanitizeReturnTo } from '@/lib/auth/returnTo';

const TERMS_AGREED_COOKIE = 'blue_terms_agreed';
const ONE_YEAR = 60 * 60 * 24 * 365;

// 약관 동의 저장 후 돌아갈 내부 경로를 JSON으로 돌려준다 (#182)
// 예전에는 검증 없는 `redirect` 파라미터로 리다이렉트해 오픈 리다이렉트 위험이 있었다.
export async function POST(request: NextRequest) {
  const redirectTo = resolveReturnTo(
    sanitizeReturnTo(request.cookies.get(RETURN_TO_COOKIE)?.value) ??
      request.nextUrl.searchParams.get('redirect'),
  );

  const response = NextResponse.json({ redirectTo });
  response.cookies.set(TERMS_AGREED_COOKIE, '1', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: ONE_YEAR,
  });
  response.cookies.delete({ name: RETURN_TO_COOKIE, path: '/' });

  return response;
}

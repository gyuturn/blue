import { NextRequest, NextResponse } from 'next/server';
import { RETURN_TO_COOKIE, resolveReturnTo, sanitizeReturnTo } from '@/lib/auth/returnTo';
import { TERMS_AGREED_COOKIE } from '@/lib/auth/terms';

const ONE_YEAR = 60 * 60 * 24 * 365;

// 약관 동의 저장 후 돌아갈 내부 경로를 JSON으로 돌려준다 (#182)
// 예전에는 검증 없는 `redirect` 파라미터로 리다이렉트해 오픈 리다이렉트 위험이 있었다.
export async function POST(request: NextRequest) {
  // 동의 화면이 명시적으로 넘긴 경로(게이트에서 온 경우)가 남아 있을 수 있는 예전 로그인 쿠키보다 우선한다
  const redirectTo = resolveReturnTo(
    sanitizeReturnTo(request.nextUrl.searchParams.get('redirect')) ??
      request.cookies.get(RETURN_TO_COOKIE)?.value,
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

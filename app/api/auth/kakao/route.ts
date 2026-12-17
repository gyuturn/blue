import { NextRequest, NextResponse } from 'next/server';
import { getKakaoAuthUrl } from '@/lib/auth/kakao';
import {
  RETURN_TO_COOKIE,
  RETURN_TO_MAX_AGE,
  returnToFromReferer,
  sanitizeReturnTo,
} from '@/lib/auth/returnTo';

export async function GET(request: NextRequest) {
  const response = NextResponse.redirect(getKakaoAuthUrl());

  // 로그인 후 돌아갈 화면 (#182) — 검증된 내부 경로만, 없으면 같은 사이트 Referer
  const returnTo =
    sanitizeReturnTo(request.nextUrl.searchParams.get('returnTo')) ??
    returnToFromReferer(request.headers.get('referer'), request.nextUrl.origin);

  if (returnTo) {
    response.cookies.set(RETURN_TO_COOKIE, returnTo, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: RETURN_TO_MAX_AGE,
    });
  } else {
    // 예전 로그인 시도에서 남은 경로로 엉뚱하게 이동하지 않도록 지운다
    response.cookies.delete({ name: RETURN_TO_COOKIE, path: '/' });
  }

  return response;
}

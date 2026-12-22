import { NextRequest, NextResponse } from 'next/server';
import { exchangeCodeForToken, getKakaoUser } from '@/lib/auth/kakao';
import { setSession } from '@/lib/auth/session';
import { RETURN_TO_COOKIE, resolveReturnTo } from '@/lib/auth/returnTo';
import { syncLogin } from '@/lib/auth/terms';
import { LOGIN_EVENT_COOKIE } from '@/lib/analyticsUtils';
import type { TokenData } from '@/types/auth';

// 로그인 직후 첫 화면에서 kakao_login_completed를 한 번 보내도록 표시한다 (#167). 값에 개인정보는 없다
function markLoginEvent(response: NextResponse): NextResponse {
  response.cookies.set(LOGIN_EVENT_COOKIE, '1', {
    httpOnly: false, // 클라이언트가 읽고 바로 지운다
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 10,
  });
  return response;
}

// 로그인 실패 시 복귀 경로 쿠키도 지워, 나중에 동의 화면에서 오래된 경로로 가지 않게 한다
function loginFailed(request: NextRequest): NextResponse {
  const response = NextResponse.redirect(new URL('/?login=failed', request.url));
  response.cookies.delete({ name: RETURN_TO_COOKIE, path: '/' });
  return response;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code');
  const error = searchParams.get('error');

  if (error || !code) {
    return loginFailed(request);
  }

  try {
    const tokenResponse = await exchangeCodeForToken(code);
    const user = await getKakaoUser(tokenResponse.access_token);

    // 초기 authorization_code 교환에서 카카오는 항상 refresh_token을 반환한다.
    // 없다면 비정상 응답이므로 명시적으로 실패 처리한다.
    if (!tokenResponse.refresh_token) {
      throw new Error('카카오 초기 토큰에 refresh_token 없음');
    }

    const tokens: TokenData = {
      accessToken: tokenResponse.access_token,
      refreshToken: tokenResponse.refresh_token,
      expiresAt: Math.floor(Date.now() / 1000) + tokenResponse.expires_in,
    };

    await setSession(user, tokens);

    // users 적재 + 약관 동의 확인 (#234) — DB 장애여도 로그인은 계속된다
    const terms = await syncLogin(user.id);

    // 미동의 시 동의 화면으로 (복귀 경로 쿠키는 동의 후에 쓰도록 남겨 둔다)
    if (!terms.agreed) {
      const agreeResponse = NextResponse.redirect(new URL('/agree', request.url));
      await terms.applyCookie(agreeResponse);
      return markLoginEvent(agreeResponse);
    }

    // 로그인을 시작한 화면으로 돌아간다 (#182) — 쿠키 값도 다시 검증한다
    const returnTo = resolveReturnTo(request.cookies.get(RETURN_TO_COOKIE)?.value);
    const response = NextResponse.redirect(new URL(returnTo, request.url));
    await terms.applyCookie(response);
    response.cookies.delete({ name: RETURN_TO_COOKIE, path: '/' });
    return markLoginEvent(response);
  } catch (err) {
    console.error('[Kakao callback error]', err);
    return loginFailed(request);
  }
}

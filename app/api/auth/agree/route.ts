import { NextRequest, NextResponse } from 'next/server';
import { RETURN_TO_COOKIE, resolveReturnTo, sanitizeReturnTo } from '@/lib/auth/returnTo';
import { getSession, ownerRejectedResponse, verifySessionOwner } from '@/lib/auth/session';
import { setTermsCookie } from '@/lib/auth/terms';
import { db, describeDbError } from '@/lib/db';
import { agreeToCurrentTerms } from '@/lib/db/accounts';
import { withDbTimeout } from '@/lib/db/timeout';

// 약관 동의 저장 후 돌아갈 내부 경로를 JSON으로 돌려준다 (#182)
// 예전에는 검증 없는 `redirect` 파라미터로 리다이렉트해 오픈 리다이렉트 위험이 있었다.
export async function POST(request: NextRequest) {
  // 누구의 동의인지 알아야 기록할 수 있다 (#234)
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  // 다른 기기에서 탈퇴한 세션이면 기록하지 않는다 (#139)
  const owner = await verifySessionOwner(session.id);
  if (owner !== 'ok') {
    return ownerRejectedResponse(owner);
  }
  try {
    await withDbTimeout(agreeToCurrentTerms(db, session.id));
  } catch (err) {
    console.error('[terms] 동의 저장 실패:', describeDbError(err));
    return NextResponse.json({ error: 'db_unavailable' }, { status: 503 });
  }

  // 동의 화면이 명시적으로 넘긴 경로(게이트에서 온 경우)가 남아 있을 수 있는 예전 로그인 쿠키보다 우선한다
  const redirectTo = resolveReturnTo(
    sanitizeReturnTo(request.nextUrl.searchParams.get('redirect')) ??
      request.cookies.get(RETURN_TO_COOKIE)?.value,
  );

  const response = NextResponse.json({ redirectTo });
  await setTermsCookie(response, session.id);
  response.cookies.delete({ name: RETURN_TO_COOKIE, path: '/' });

  return response;
}

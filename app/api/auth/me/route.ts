import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';

// 비로그인은 오류가 아니라 정상 상태다 — 401 대신 200 + null로 응답해
// 비로그인 방문마다 브라우저 콘솔에 빨간 에러가 찍히지 않게 한다 (#197).
// 호출부(app/result, app/announcements)는 `res.ok ? res.json() : null`이라 null 본문을 그대로 비로그인으로 처리한다.
export async function GET() {
  const user = await getSession();
  return NextResponse.json(user ?? null, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

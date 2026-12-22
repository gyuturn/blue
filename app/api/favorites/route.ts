import { NextRequest, NextResponse } from 'next/server';
import { getSession, ownerRejectedResponse, verifySessionOwner } from '@/lib/auth/session';
import { hasAgreedTerms, termsRequiredResponse } from '@/lib/auth/terms';
import { db } from '@/lib/db';
import { ensureUser } from '@/lib/db/accounts';
import { favorites } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const rows = await db
    .select()
    .from(favorites)
    .where(eq(favorites.userId, session.id))
    .orderBy(favorites.createdAt);

  return NextResponse.json({ data: rows });
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!(await hasAgreedTerms(session.id))) {
    return termsRequiredResponse();
  }

  const body = await request.json();
  const { houseManageNo, complexName, region } = body;

  if (!houseManageNo || !complexName) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
  }

  // 탈퇴로 카카오 연결이 끊긴 다른 기기의 세션이면 저장하지 않는다 (#139)
  const owner = await verifySessionOwner(session.id);
  if (owner !== 'ok') {
    return ownerRejectedResponse(owner);
  }

  await ensureUser(db, session.id);
  const [row] = await db
    .insert(favorites)
    .values({ userId: session.id, houseManageNo, complexName, region })
    .onConflictDoNothing()
    .returning();

  return NextResponse.json({ data: row }, { status: 201 });
}

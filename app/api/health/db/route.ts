import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { db, describeDbError } from '@/lib/db';
import { REQUIRED_TERMS } from '@/lib/db/accounts';
import { dbErrorCode, dbHealthHint } from '@/lib/dbHealth';

export const dynamic = 'force-dynamic';

// 가동 모니터링(.github/workflows/uptime.yml)이 캐시된 응답을 보지 않도록 (#168)
const NO_STORE = { 'Cache-Control': 'no-store' };

// 운영 DB 진단: 오류 코드와 조치 안내만 돌려주고, 메시지(호스트 등)는 로그에만 남긴다
export async function GET() {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ ok: false, code: 'missing_url', hint: dbHealthHint('missing_url') }, { status: 503, headers: NO_STORE });
  }
  try {
    // 로그인·동의에 필요한 스키마와 약관 본문까지 확인한다 (#236)
    await db.execute(sql`select external_user_id from users limit 1`);
    const [row] = await db.execute<{ n: number }>(sql`select count(distinct type)::int as n from terms_documents`);
    if (row.n < REQUIRED_TERMS.length) {
      const code = 'missing_terms';
      return NextResponse.json({ ok: false, code, hint: dbHealthHint(code) }, { status: 503, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch (err) {
    console.error('[db] GET /api/health/db failed:', describeDbError(err));
    const code = dbErrorCode(err);
    return NextResponse.json({ ok: false, code, hint: dbHealthHint(code) }, { status: 503, headers: NO_STORE });
  }
}

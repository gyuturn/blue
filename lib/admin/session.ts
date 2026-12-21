import { cache } from 'react';
import { eq } from 'drizzle-orm';
import { getSession } from '@/lib/auth/session';
import { db, describeDbError } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { dbErrorCode, dbHealthHint } from '@/lib/dbHealth';
import { type AdminAccess, type RoleLookup, decideAccess } from './access.ts';

export interface AdminAccessResult {
  access: AdminAccess;
  /** unavailable일 때 이유 (예: 42P01 테이블 없음) */
  dbCode?: string;
  dbHint?: string;
}

// 한 요청 안에서 layout과 page가 함께 불러도 DB는 한 번만 읽는다
export const getAdminAccess = cache(async (): Promise<AdminAccessResult> => {
  const user = await getSession();
  if (!user) return { access: 'login' };

  let lookup: RoleLookup;
  let dbCode: string | undefined;
  try {
    const rows = await db.select({ role: users.role }).from(users).where(eq(users.kakaoId, user.id)).limit(1);
    lookup = { ok: true, role: rows[0]?.role ?? null };
  } catch (err) {
    console.error('[admin] role lookup failed:', describeDbError(err));
    dbCode = dbErrorCode(err);
    lookup = { ok: false };
  }

  const access = decideAccess(user.id, lookup);
  return access === 'unavailable' && dbCode ? { access, dbCode, dbHint: dbHealthHint(dbCode) } : { access };
});

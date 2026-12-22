// 사용자·약관 쿼리. 테스트에서 다른 연결을 넣을 수 있게 db를 인자로 받는다.
import { and, desc, eq, lte } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { termsDocuments, userTermsAgreements, users, type TermsDocument } from './schema.ts';

type Db = PgDatabase<PgQueryResultHKT, Record<string, unknown>>;

export type TermsType = TermsDocument['type'];
/** 서비스를 쓰려면 모두 동의해야 하는 문서 */
export const REQUIRED_TERMS: readonly TermsType[] = ['terms', 'privacy'];

/**
 * 카카오 로그인. 내부 식별자(ULID)를 돌려준다.
 * 이미 있는 행은 last_login_at만 바꾼다 — role을 덮어쓰면 관리자 권한이 사라진다
 */
export async function loginUser(db: Db, externalUserId: string, now = new Date()): Promise<string> {
  const [row] = await db
    .insert(users)
    .values({ externalUserId, lastLoginAt: now })
    .onConflictDoUpdate({ target: users.externalUserId, set: { lastLoginAt: now } })
    .returning({ id: users.id });
  return row.id;
}

/** 카카오 회원번호. 탈퇴했으면 null */
export async function findExternalUserId(db: Db, userId: string): Promise<string | null> {
  const [row] = await db
    .select({ externalUserId: users.externalUserId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return row?.externalUserId ?? null;
}

/** 탈퇴. 점수·찜·동의 이력은 FK cascade로 함께 지워진다 */
export async function deleteUser(db: Db, userId: string): Promise<void> {
  await db.delete(users).where(eq(users.id, userId));
}

// 시행일은 한국 날짜 기준이다
export function kstToday(now = new Date()): string {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** 지금 시행 중인 문서 (시행일이 오지 않은 문서는 제외) */
export async function findCurrentDocument(
  db: Db,
  type: TermsType,
  today = kstToday(),
): Promise<TermsDocument | null> {
  const [row] = await db
    .select()
    .from(termsDocuments)
    .where(and(eq(termsDocuments.type, type), lte(termsDocuments.effectiveDate, today)))
    .orderBy(desc(termsDocuments.effectiveDate))
    .limit(1);
  return row ?? null;
}

/** 필수 문서마다 한 번이라도 동의했는지. 문서가 개정돼도 다시 동의받지는 않는다 */
export async function hasRequiredAgreements(db: Db, userId: string): Promise<boolean> {
  const rows = await db
    .selectDistinct({ type: termsDocuments.type })
    .from(userTermsAgreements)
    .innerJoin(termsDocuments, eq(userTermsAgreements.termsDocumentId, termsDocuments.id))
    .where(eq(userTermsAgreements.userId, userId));
  const agreed = new Set(rows.map((r) => r.type));
  return REQUIRED_TERMS.every((type) => agreed.has(type));
}

/** 지금 시행 중인 필수 문서에 동의한다. 이미 동의한 문서는 처음 시각을 유지한다 */
export async function agreeToCurrentTerms(db: Db, userId: string): Promise<void> {
  const documents = [];
  for (const type of REQUIRED_TERMS) {
    const document = await findCurrentDocument(db, type);
    if (!document) throw new Error(`시행 중인 약관 문서가 없습니다: ${type}`);
    documents.push(document);
  }
  await db
    .insert(userTermsAgreements)
    .values(documents.map((d) => ({ userId, termsDocumentId: d.id })))
    .onConflictDoNothing();
}

import { unstable_cache } from 'next/cache';
import { db, describeDbError } from '@/lib/db';
import { findCurrentDocument, kstToday, type TermsType } from '@/lib/db/accounts';
import { withDbTimeout } from '@/lib/db/timeout';
import { DEFAULT_DOCUMENTS, type LegalDocument } from '@/lib/legal/defaultDocuments';

const loadCurrent = unstable_cache(
  async (type: TermsType, today: string): Promise<LegalDocument> => {
    const row = await withDbTimeout(findCurrentDocument(db, type, today));
    if (!row) throw new Error(`시행 중인 약관 문서가 없습니다: ${type}`); // 빈 결과는 캐시하지 않는다
    return { title: row.title, content: row.content, effectiveDate: row.effectiveDate };
  },
  ['terms-documents'],
  { revalidate: 300 },
);

/** 화면에 보여 줄 약관. 처리방침은 항상 볼 수 있어야 하므로 DB를 읽지 못하면 코드에 든 기본본을 쓴다 */
export async function getLegalDocument(type: TermsType): Promise<LegalDocument> {
  try {
    return await loadCurrent(type, kstToday()); // 날짜가 캐시 키에 들어가 시행일이 되면 바로 바뀐다;
  } catch (err) {
    console.error('[terms] 약관 조회 실패 — 기본본을 보여줍니다:', describeDbError(err));
    return DEFAULT_DOCUMENTS[type];
  }
}

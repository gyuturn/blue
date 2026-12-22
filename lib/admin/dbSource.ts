import { db, describeDbError } from '@/lib/db';
import { withDbTimeout } from '@/lib/db/timeout';
import { cachedSource } from './cache.ts';
import { fetchMemberMetrics, fetchPopularAnnouncements, fetchScoreMetrics } from './dbMetrics.ts';
import { SourceFailure } from './result.ts';

const TTL_MS = 30_000;

// 회원·데이터 탭(#240)의 실제 DB 연결
function dbSource<T>(key: string, load: () => Promise<T>) {
  return cachedSource(key, TTL_MS, async () => {
    try {
      return await withDbTimeout(load());
    } catch (err) {
      throw new SourceFailure('db_error', describeDbError(err));
    }
  });
}

export const getMemberMetrics = () => dbSource('db:members', () => fetchMemberMetrics(db, Date.now()));
export const getScoreMetrics = () => dbSource('db:scores', () => fetchScoreMetrics(db));
export const getPopularAnnouncements = () => dbSource('db:popular', () => fetchPopularAnnouncements(db));

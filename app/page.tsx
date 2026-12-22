import AnnouncementsScreen from '@/components/announcements/AnnouncementsScreen';
import { getSession } from '@/lib/auth/session';

// 메인은 누구에게나 공고 목록이다 (#246). 점수 계산 소개는 /calculator의 로그인 안내에 있다.
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ login?: string | string[] }>;
}) {
  const { login } = await searchParams;
  const loginFailed = login === 'failed' && !(await getSession());

  return <AnnouncementsScreen loginFailed={loginFailed} />;
}

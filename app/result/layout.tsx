import LoginRequired from '@/components/auth/LoginRequired';
import { getSession } from '@/lib/auth/session';

// 비로그인 사용자는 공고 조회만 가능하다 (#175)
export default async function LoginGateLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) return <LoginRequired />;
  return children;
}

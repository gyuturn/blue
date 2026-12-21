import { redirect } from 'next/navigation';
import LoginRequired from '@/components/auth/LoginRequired';
import { getSession } from '@/lib/auth/session';
import { hasAgreedTerms } from '@/lib/auth/terms';
import { agreeHref } from '@/lib/auth/returnTo';

// 비로그인 사용자는 공고 조회만 가능하다 (#175)
// 로그인했어도 약관에 동의하지 않았으면 동의 화면으로 보낸다 (#181)
export default async function LoginGateLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) return <LoginRequired />;
  // 레이아웃은 결과 쿼리(?data=)를 모르므로, 동의 후에는 계산기로 돌아가 다시 계산한다
  if (!(await hasAgreedTerms(session.id))) redirect(agreeHref('/calculator'));
  return children;
}

'use client';

import { kakaoLoginHref } from '@/lib/auth/returnTo';

// 공고는 로그인 없이 볼 수 있고, 점수 계산·즐겨찾기는 로그인 후 이용한다 (#175)
export default function KakaoLoginButton() {
  const handleLogin = () => {
    // 로그인 후 지금 보던 화면으로 돌아온다 (#182)
    window.location.href = kakaoLoginHref(window.location.pathname + window.location.search);
  };

  return (
    <button
      onClick={handleLogin}
      title="카카오로 로그인하면 점수 계산과 즐겨찾기를 쓸 수 있어요"
      className="whitespace-nowrap px-3 py-1.5 rounded-lg text-sm text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-colors"
    >
      로그인
    </button>
  );
}

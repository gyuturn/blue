import Link from 'next/link';

// 비로그인 사용자는 공고 조회만 할 수 있다 (#175) — 계산기·결과 화면 대신 보여주는 안내
export default function LoginRequired() {
  return (
    <main className="min-h-[calc(100vh-3.5rem)] bg-white">
      <div className="max-w-md mx-auto px-5 pt-16 pb-10 text-center">
        <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50">
          <svg className="h-7 w-7 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
            />
          </svg>
        </div>
        <h1 className="text-[22px] font-bold leading-snug text-gray-900">
          점수 계산은 로그인 후
          <br />
          이용할 수 있어요
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-gray-500">
          계산한 점수는 내 계정에 저장돼서
          <br />
          어느 기기에서든 다시 볼 수 있어요.
        </p>

        {/* API 라우트로 이동해야 카카오 인증 페이지로 리다이렉트되므로 Link 대신 a를 쓴다 */}
        <a
          href="/api/auth/kakao"
          className="mt-8 block w-full rounded-2xl bg-[#FEE500] py-4 text-base font-semibold text-gray-900 transition-all hover:brightness-95 active:scale-[0.99]"
        >
          카카오로 로그인
        </a>
        <Link
          href="/announcements"
          className="mt-3 block w-full py-3 text-sm font-semibold text-gray-500 hover:text-gray-700"
        >
          공고 먼저 둘러보기
        </Link>
      </div>
    </main>
  );
}

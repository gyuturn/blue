'use client';

import Link from 'next/link';
import type { MouseEvent } from 'react';
import { kakaoLoginHref } from '@/lib/auth/returnTo';

const STEPS = [
  { title: '집이 있는지', max: 32, description: '집 없이 지낸 기간이 길수록 점수가 올라요' },
  { title: '함께 사는 가족', max: 35, description: '가족이 많을수록 점수가 올라요' },
  { title: '청약통장', max: 17, description: '통장을 오래 가지고 있을수록 점수가 올라요' },
];

// 로그인 후 지금 보고 있는 화면(예: /calculator)으로 돌아오도록 클릭 시점의 주소를 넘긴다 (#182)
// 레이아웃(서버 컴포넌트)에서 렌더되므로 경로를 prop 대신 브라우저 주소에서 읽는다.
function handleLoginClick(e: MouseEvent<HTMLAnchorElement>) {
  e.preventDefault();
  window.location.href = kakaoLoginHref(window.location.pathname + window.location.search);
}

// 비로그인 사용자는 공고 조회만 할 수 있다 (#175) — 계산기·결과 화면 대신 보여주는 안내
export default function LoginRequired() {
  return (
    <main className="min-h-[calc(100vh-3.5rem)] bg-white">
      <div className="max-w-md mx-auto px-5 pt-10 pb-10 text-center">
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
        <h1 className="text-[22px] font-bold leading-snug tracking-[-0.015em] text-gray-900">
          내 청약 점수,
          <br />
          1분이면 알 수 있어요
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-gray-500">
          점수 계산은 로그인 후 이용할 수 있어요.
          <br />
          계산한 점수는 내 계정에 저장돼요.
        </p>

        {/* API 라우트로 이동해야 카카오 인증 페이지로 리다이렉트되므로 Link 대신 a를 쓴다 */}
        <a
          href="/api/auth/kakao"
          onClick={handleLoginClick}
          className="mt-8 block w-full rounded-2xl bg-[#FEE500] py-4 text-base font-semibold text-gray-900 pressable hover:brightness-95"
        >
          카카오로 로그인하고 점수 알아보기
        </a>
        <Link
          href="/"
          className="mt-3 block w-full py-3 text-sm font-semibold text-gray-500 hover:text-gray-700"
        >
          공고 먼저 둘러보기
        </Link>

        <section className="mt-8 rounded-3xl bg-gray-50 p-6 text-left">
          <h2 className="text-base font-bold text-gray-900">이렇게 계산해요</h2>
          <ol className="mt-5 space-y-5">
            {STEPS.map((item, i) => (
              <li key={item.title} className="flex gap-4">
                <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">
                  {i + 1}
                </span>
                <div>
                  <p className="text-[15px] font-semibold text-gray-900">
                    {item.title}
                    <span className="ml-1.5 text-sm font-normal text-gray-500">최대 {item.max}점</span>
                  </p>
                  <p className="mt-0.5 text-sm text-gray-500">{item.description}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-6 border-t border-gray-200 pt-4 text-sm text-gray-600">
            세 가지를 더하면 <strong className="text-gray-900">84점 만점</strong>이에요. 점수가 높을수록 당첨에 유리해요.
          </p>
        </section>
      </div>
    </main>
  );
}

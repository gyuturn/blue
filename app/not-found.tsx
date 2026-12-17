import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: '페이지를 찾을 수 없어요',
  robots: { index: false },
};

export default function NotFound() {
  return (
    <main className="min-h-screen bg-white">
      <div className="max-w-md mx-auto px-5 pt-16 pb-10 text-center">
        <p className="text-5xl font-bold text-blue-600">404</p>
        <h1 className="mt-4 text-xl font-bold text-gray-900">페이지를 찾을 수 없어요</h1>
        <p className="mt-2 text-sm leading-relaxed text-gray-500">
          주소가 바뀌었거나 없어진 페이지예요.
          <br />
          아래 버튼으로 다시 시작해 주세요.
        </p>

        <div className="mt-8 space-y-3">
          <Link
            href="/"
            className="block w-full rounded-2xl bg-blue-600 py-4 text-center text-base font-semibold text-white transition-all hover:bg-blue-700 active:scale-[0.99]"
          >
            홈으로 가기
          </Link>
          <Link
            href="/announcements"
            className="block w-full rounded-2xl border border-gray-200 bg-white py-4 text-center text-base font-semibold text-gray-700 transition-all hover:bg-gray-50 active:scale-[0.99]"
          >
            청약 공고 보기
          </Link>
        </div>
      </div>
    </main>
  );
}

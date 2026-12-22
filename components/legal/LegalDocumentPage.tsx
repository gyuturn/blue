import Link from 'next/link';
import Markdown, { type Components } from 'react-markdown';
import AnalyticsOptOut from '@/components/analytics/AnalyticsOptOut';
import type { LegalDocument } from '@/lib/legal/defaultDocuments';

// 본문에서 이 줄만 있는 문단은 '이용 기록 수집 끄기' 버튼으로 바뀐다
const OPT_OUT_MARKER = '[[analytics-opt-out]]';

// react-markdown은 본문 속 HTML을 그리지 않으므로 DB 내용이 스크립트로 실행되지 않는다
const components: Components = {
  h2: ({ children }) => <h2 className="text-base font-bold text-gray-900 pt-5">{children}</h2>,
  h3: ({ children }) => <h3 className="font-semibold text-gray-800 pt-2">{children}</h3>,
  p: ({ children }) => (children === OPT_OUT_MARKER ? <AnalyticsOptOut /> : <p>{children}</p>),
  ul: ({ children }) => <ul className="list-disc pl-5 space-y-1 text-gray-600">{children}</ul>,
  strong: ({ children }) => <strong className="font-medium text-gray-800">{children}</strong>,
  blockquote: ({ children }) => <div className="text-xs text-gray-500">{children}</div>,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline">
      {children}
    </a>
  ),
};

export default function LegalDocumentPage({
  document,
  otherHref,
  otherLabel,
}: {
  document: LegalDocument;
  otherHref: string;
  otherLabel: string;
}) {
  const [year, month, day] = document.effectiveDate.split('-').map(Number);
  return (
    <main className="min-h-screen bg-gray-50">
      <div className="max-w-2xl mx-auto px-4 py-10">
        <div className="mb-6">
          <Link href="/" className="text-sm text-gray-500 hover:text-gray-700">
            ← 홈으로
          </Link>
        </div>

        <h1 className="text-2xl font-bold text-gray-900 mb-2">{document.title}</h1>
        <p className="text-sm text-gray-400 mb-3">
          시행일: {year}년 {month}월 {day}일
        </p>

        <div className="space-y-3 text-sm text-gray-700 leading-relaxed">
          <Markdown components={components}>{document.content}</Markdown>
        </div>

        <div className="mt-10 pt-6 border-t border-gray-200">
          <div className="flex gap-4 text-xs text-gray-400">
            <Link href={otherHref} className="hover:text-gray-600">{otherLabel}</Link>
            <Link href="/" className="hover:text-gray-600">홈으로</Link>
          </div>
        </div>
      </div>
    </main>
  );
}

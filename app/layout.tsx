import type { Metadata } from "next";
// 한글 전체를 담은 2MB 파일 대신, 페이지에 쓰인 글자 범위의 조각 파일만 받는 동적 서브셋
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";
import Header from "@/components/layout/Header";
import BottomNav from "@/components/layout/BottomNav";
import ServiceWorkerRegister from "@/components/layout/ServiceWorkerRegister";
import LegacyStorageCleanup from "@/components/layout/LegacyStorageCleanup";
import PostHogProvider from "@/components/analytics/PostHogProvider";
import { getSession } from "@/lib/auth/session";
import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  // OG 이미지·canonical 등 상대 경로 메타데이터를 절대 주소로 바꿀 기준 (#155)
  metadataBase: new URL(SITE_URL),
  title: {
    default: '청약 메이트',
    template: '%s | 청약 메이트',
  },
  description: '복잡한 청약 가점을 자동으로 계산하고, 내 상황에 맞는 청약 공고를 추천해 드립니다.',
  keywords: ['청약', '청약 가점', '청약 계산기', '특별공급', '청약 공고', '무주택'],
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: '청약 메이트',
    startupImage: '/apple-touch-icon.png',
  },
  formatDetection: {
    telephone: false,
  },
  other: {
    'mobile-web-app-capable': 'yes',
  },
  icons: {
    icon: [
      { url: '/icons/icon-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const isLoggedIn = !!(await getSession());

  return (
    <html lang="ko">
      <body
        className="font-sans antialiased"
      >
        <PostHogProvider>
          <ServiceWorkerRegister />
          <LegacyStorageCleanup />
          <Header />
          {children}
          <BottomNav isLoggedIn={isLoggedIn} />
        </PostHogProvider>
      </body>
    </html>
  );
}

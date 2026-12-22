import type { Metadata } from 'next';
import AnnouncementsScreen from '@/components/announcements/AnnouncementsScreen';

// 메인(/)과 같은 화면이라 검색엔진에는 메인을 대표 주소로 알린다 (#246)
export const metadata: Metadata = { title: '청약 공고', alternates: { canonical: '/' } };

export default function AnnouncementsPage() {
  return <AnnouncementsScreen />;
}

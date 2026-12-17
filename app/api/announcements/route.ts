import { NextResponse } from 'next/server';
import { getAnnouncementsCacheControl, loadAnnouncementById, loadAnnouncements } from '@/lib/announcements';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const region = searchParams.get('region') ?? undefined;
  const statusFilter = searchParams.get('status') ?? undefined;
  const id = searchParams.get('id');

  // 단건 조회 (#193): /announcements/[id] 직접 진입·공유 링크용
  if (id) {
    const { announcement, isMock } = await loadAnnouncementById(id);
    return NextResponse.json(
      { data: announcement ? [announcement] : [], total: announcement ? 1 : 0, isMock },
      { headers: { 'Cache-Control': getAnnouncementsCacheControl(isMock) } },
    );
  }

  const { announcements: all, isMock } = await loadAnnouncements(region);

  // status 쿼리 필터 적용
  const announcements = statusFilter ? all.filter((a) => a.status === statusFilter) : all;

  return NextResponse.json(
    {
      data: announcements,
      total: announcements.length,
      isMock,
    },
    { headers: { 'Cache-Control': getAnnouncementsCacheControl(isMock) } },
  );
}

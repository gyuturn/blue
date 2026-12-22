import Link from 'next/link';
import { formatDuration } from '@/lib/admin/format';

/** 열린 장애가 있을 때 에러·장애 탭으로 안내한다 */
export default function IncidentBanner({ incident, now }: { incident?: { number: number; createdAt: string }; now: number }) {
  if (!incident) return null;
  return (
    <Link
      href="/admin/errors"
      className="flex items-center justify-between gap-3 rounded-xl border border-orange-300 bg-orange-50 px-4 py-3 text-sm text-gray-900"
    >
      <span>
        <b className="text-orange-800">● 장애 진행 중</b> · #{incident.number} {formatDuration((now - Date.parse(incident.createdAt)) / 60_000)}째 — 에러·장애
        탭에서 보기
      </span>
      <span aria-hidden="true" className="font-bold text-orange-800">
        →
      </span>
    </Link>
  );
}

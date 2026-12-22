'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import type { SessionUser } from '@/types/auth';
import { clearAccountDeviceData } from '@/lib/deviceStorage';
import { resetAnalytics } from '@/lib/analytics';

interface Props {
  user: SessionUser;
}

export default function UserProfileDropdown({ user }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    // 공용 기기에 점수·입력값(sessionStorage)과 예전 저장 키가 남지 않게 한다 (#175, #185)
    try {
      clearAccountDeviceData();
    } catch {}
    // 분석 익명 id를 새로 발급해 같은 기기의 다음 사용자와 섞이지 않게 한다 (#167)
    resetAnalytics();
    window.location.reload();
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        // ph-no-capture: 닉네임·프로필 이미지를 세션 녹화에서 제외 (#169)
        className="ph-no-capture flex items-center gap-1.5 whitespace-nowrap px-2 py-1.5 sm:gap-2 sm:px-3 rounded-lg pressable hover:bg-gray-100"
      >
        {user.profileImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={user.profileImage}
            alt={user.nickname}
            className="w-7 h-7 shrink-0 rounded-full object-cover"
          />
        ) : (
          <div className="w-7 h-7 shrink-0 rounded-full bg-yellow-400 flex items-center justify-center text-xs font-bold text-yellow-900">
            {user.nickname[0]}
          </div>
        )}
        <span className="hidden text-sm font-medium text-gray-700 sm:inline">{user.nickname}</span>
        <svg
          className={`w-3 h-3 text-gray-500 transition-transform ${open ? 'rotate-180' : ''}`}
          viewBox="0 0 12 12"
          fill="none"
        >
          <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {/* 버튼 쪽에서 나타나 같은 자리로 사라진다. 닫힌 동안은 inert로 초점·클릭에서 제외한다 (#244) */}
      <div
        inert={!open}
        data-open={open}
        className="menu-materialize origin-top-right absolute right-0 mt-1 w-36 bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-50"
      >
          <button
            onClick={handleLogout}
            className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
          >
            로그아웃
          </button>
          <div className="my-1 border-t border-gray-100" />
          <Link
            href="/withdraw"
            onClick={() => setOpen(false)}
            className="block w-full px-4 py-2 text-left text-xs text-gray-400 hover:bg-gray-50 transition-colors"
          >
            회원탈퇴
          </Link>
      </div>
    </div>
  );
}

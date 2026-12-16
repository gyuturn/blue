'use client';

import { useEffect, useRef } from 'react';

interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

// 시트가 열려 있는 동안 추가한 history entry 표시 (#192)
const HISTORY_KEY = '__blueBottomSheet';
// 닫힐 때 예약한 history.back() — 곧바로 다시 열리면(StrictMode 재마운트 등) 취소하고 entry를 재사용한다
let pendingBackTimer: ReturnType<typeof setTimeout> | null = null;
// 정리용 history.back()이 진행 중인지 (back은 비동기라 끝나기 전에 다시 열릴 수 있다)
let backInFlight = false;
// back 진행 중에 시트가 다시 열려, back이 끝나면 entry를 새로 추가해야 하는지
let entryWanted = false;

function pushSheetEntry() {
  if (!isSheetEntry(window.history.state)) {
    window.history.pushState({ [HISTORY_KEY]: true }, '');
  }
}

function cleanupSheetEntry() {
  pendingBackTimer = null;
  // 이미 정리 중이면 back을 또 부르지 않는다 (중복 back → 페이지 이탈 방지)
  if (backInFlight || !isSheetEntry(window.history.state)) return;
  backInFlight = true;
  // 우리가 일으킨 popstate는 시트 핸들러가 '사용자 뒤로가기'로 오인하지 않도록 여기서 소비한다
  // (Next.js 라우터 리스너는 먼저 등록돼 있어 영향 없음)
  window.addEventListener('popstate', (e) => {
    backInFlight = false;
    e.stopImmediatePropagation();
    if (entryWanted) {
      entryWanted = false;
      pushSheetEntry();
    }
  }, { once: true });
  window.history.back();
}

function isSheetEntry(state: unknown): boolean {
  return !!(state && typeof state === 'object' && (state as Record<string, unknown>)[HISTORY_KEY]);
}

export function BottomSheet({ isOpen, onClose, children }: BottomSheetProps) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [isOpen]);

  // 뒤로가기(브라우저/안드로이드)로 페이지 대신 시트만 닫히게 한다 (#192)
  // - 열릴 때 같은 URL로 history entry를 하나 추가
  // - 뒤로가기(popstate) → 시트만 닫음 (entry는 브라우저가 이미 소비)
  // - ✕/배경/ESC로 닫으면 추가했던 entry를 history.back()으로 정리 (현재 entry가 시트 entry일 때만 → 중복 back으로 페이지 이탈 방지)
  useEffect(() => {
    if (!isOpen) return;
    if (pendingBackTimer !== null) {
      clearTimeout(pendingBackTimer);
      pendingBackTimer = null;
    }
    if (backInFlight) entryWanted = true;
    else pushSheetEntry();

    let closedByPop = false;
    const handlePopState = () => {
      if (isSheetEntry(window.history.state)) return;
      closedByPop = true;
      onCloseRef.current();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDown);
      entryWanted = false;
      if (closedByPop) return;
      pendingBackTimer = setTimeout(cleanupSheetEntry, 0);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end" role="dialog" aria-modal="true">
      {/* 딤 배경 */}
      <div
        className="absolute inset-0 bg-black/40"
        onClick={onClose}
      />
      {/* 시트 */}
      <div className="relative w-full max-h-[85vh] bg-white rounded-t-2xl overflow-y-auto animate-slide-up">
        {/* 드래그 핸들 + 닫기 버튼 (스크롤해도 상단에 고정) */}
        <div className="sticky top-0 z-10 flex h-11 justify-center bg-white pt-3">
          <div className="w-10 h-1 bg-gray-300 rounded-full" />
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="absolute right-2 top-1 flex h-9 w-9 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-700"
          >
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

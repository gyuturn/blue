'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { animate, motionValue } from 'motion';
import { addSample, appleSpring, releaseVelocity, rubberBand, shouldDismiss, type GestureSample } from '@/lib/gesture';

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

// 스프링은 apple-design 스킬 기준 (#244): 기본은 튀지 않고, 손으로 끌다 놓았을 때만 살짝 튄다
const REST = { restDelta: 0.5, restSpeed: 10 };
const OPEN_SPRING = { ...appleSpring(1, 0.4), ...REST };
const CLOSE_SPRING = { ...appleSpring(1, 0.3), ...REST };
const RELEASE_SPRING = { ...appleSpring(0.8, 0.3), ...REST };
// 동작 줄이기 설정에서는 움직이는 대신 이 시간 동안 서서히 나타나고 사라진다 (초)
const FADE_SECONDS = 0.2;
// 이만큼 움직이면 가로·세로 중 어느 쪽인지 정한다 (px)
// 본문은 브라우저 스크롤이 먼저 시작되면 끌 수 없으므로 작게 잡는다
const AXIS_LOCK_PX = 3;
// 상단 핸들과 버튼·링크 위에서는 손떨림이 드래그로 바뀌어 탭이 취소되지 않도록 더 크게 잡는다
const STEADY_AXIS_LOCK_PX = 10;
// 닫을 때 화면 밖 이만큼 더 먼 곳을 목표로 한다. 스프링이 느려지는 끝부분이 화면 밖에 놓여 빨리 닫힌다 (px)
const CLOSE_OVERSHOOT_PX = 80;

// 손가락이 닿은 곳부터 시트까지, 위로 더 스크롤할 내용이 남은 영역이 있는지
function canScrollUp(target: EventTarget | null, panel: HTMLElement): boolean {
  let el = target instanceof Element ? target : null;
  while (el && el !== panel) {
    if (el.scrollTop > 0) return true;
    el = el.parentElement;
  }
  return false;
}

interface Drag {
  // pending: 방향을 아직 모름, dragging: 시트를 끄는 중
  phase: 'pending' | 'dragging';
  touchId: number | null;
  startX: number;
  startY: number;
  // 끌기 시작할 때의 시트 위치
  base: number;
  samples: GestureSample[];
}

export function BottomSheet({ isOpen, onClose, children }: BottomSheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const dimRef = useRef<HTMLDivElement>(null);
  // 닫힘 애니메이션을 시작한다. 끝나면 onClose를 부른다.
  const requestCloseRef = useRef<(byHistory?: boolean) => void>(() => {});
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

  // 드래그·스프링 (#242) — 매 프레임 바뀌는 값이라 React 상태 대신 DOM에 직접 쓴다
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const header = headerRef.current;
    const dim = dimRef.current;
    if (!isOpen || !panel || !header || !dim) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // 열린 자리에서 내려온 거리(px). 0 = 다 열림, height = 다 닫힘
    const y = motionValue(0);
    let height = panel.offsetHeight;
    let animation: { stop: () => void } | null = null;
    // 동작 줄이기 전용 투명도 (평소에는 항상 1)
    let opacity = reduceMotion ? 0 : 1;
    let fade: { stop: () => void } | null = null;
    let closing: 'user' | 'history' | null = null;
    let finished = false;
    let drag: Drag | null = null;

    const finish = () => {
      if (finished) return;
      finished = true;
      animation?.stop();
      fade?.stop();
      onCloseRef.current();
    };

    // 화면 밖으로 나갔으면 닫힘을 마무리한다. 끄는 중일 때만 미룬다.
    const finishIfClosed = () => {
      if (closing && drag?.phase !== 'dragging' && y.get() >= height - 1) finish();
    };

    const render = (value: number) => {
      panel.style.transform = `translate3d(0, ${value}px, 0)`;
      panel.style.opacity = String(opacity);
      dim.style.opacity = String(opacity * Math.min(1, Math.max(0, 1 - value / Math.max(height, 1))));
      finishIfClosed();
    };
    const unsubscribe = y.on('change', render);

    const fadeTo = (target: number, onComplete?: () => void) => {
      fade?.stop();
      fade = animate(opacity, target, {
        duration: FADE_SECONDS,
        ease: 'easeOut',
        onUpdate: (value) => {
          opacity = value;
          render(y.get());
        },
        onComplete,
      });
    };

    const springTo = (target: number, spring: typeof OPEN_SPRING, velocity = 0) => {
      animation?.stop();
      if (reduceMotion) {
        // 닫힐 때는 있던 자리에서 사라지고, 그 밖에는 자리를 바로 옮긴다
        if (closing) return;
        y.jump(target);
        render(target);
        return;
      }
      animation = animate(y, target, { ...spring, velocity, onComplete: finishIfClosed });
    };

    const close = (by: 'user' | 'history', velocity = 0) => {
      if (closing) {
        // 닫히는 중에 뒤로가기까지 누르면 더는 되살릴 수 없다
        if (by === 'history') {
          closing = 'history';
          drag = null;
        }
        return;
      }
      drag = null;
      closing = by;
      if (reduceMotion) fadeTo(0, finish);
      else springTo(height + CLOSE_OVERSHOOT_PX, CLOSE_SPRING, Math.max(velocity, 0));
    };
    requestCloseRef.current = (byHistory) => close(byHistory ? 'history' : 'user', y.getVelocity());

    const startDragging = (d: Drag, pointerY: number, t: number) => {
      animation?.stop();
      if (closing && reduceMotion) fadeTo(1);
      closing = null;
      d.phase = 'dragging';
      d.startY = pointerY;
      d.base = y.get();
      d.samples = [{ y: pointerY, t }];
    };

    const moveDrag = (d: Drag, pointerY: number, t: number) => {
      d.samples = addSample(d.samples, { y: pointerY, t });
      const raw = d.base + pointerY - d.startY;
      y.set(raw < 0 ? rubberBand(raw, height) : raw);
    };

    const endDrag = (t: number) => {
      const d = drag;
      drag = null;
      if (!d || d.phase !== 'dragging') return;
      const velocity = releaseVelocity(d.samples, t);
      if (shouldDismiss(y.get(), velocity, height)) close('user', velocity);
      else springTo(0, RELEASE_SPRING, velocity);
    };

    // 끄는 도중 손가락이 닿은 요소가 사라지면(로딩 화면 → 상세) 이벤트가 panel까지 올라오지 않는다.
    // 그 요소에서 직접 이어받는다. panel의 touchmove도 필요하다 — iOS는 터치가 시작된 뒤 붙인 리스너로는 스크롤을 막지 못한다.
    let releaseTarget: (() => void) | null = null;
    const followTarget = (target: EventTarget | null) => {
      releaseTarget?.();
      if (!(target instanceof Element)) return;
      const onMove = (e: Event) => {
        if (!panel.contains(target)) onTouchMove(e as TouchEvent);
      };
      const onEnd = (e: Event) => {
        if (!panel.contains(target)) onTouchEnd(e as TouchEvent);
      };
      target.addEventListener('touchmove', onMove, { passive: false });
      target.addEventListener('touchend', onEnd);
      target.addEventListener('touchcancel', onEnd);
      releaseTarget = () => {
        target.removeEventListener('touchmove', onMove);
        target.removeEventListener('touchend', onEnd);
        target.removeEventListener('touchcancel', onEnd);
        releaseTarget = null;
      };
    };

    const onTouchStart = (e: TouchEvent) => {
      if (closing === 'history') return;
      if (drag) {
        // 이미 화면에서 떨어진 손가락의 기록이면 버리고, 아니면 두 번째 손가락이므로 무시한다
        const id = drag.touchId;
        const stillDown = Array.from(e.touches).some((item) => item.identifier === id);
        const reused = Array.from(e.changedTouches).some((item) => item.identifier === id);
        if (id === null || (stillDown && !reused)) return;
        drag = null;
      }
      const touch = e.changedTouches[0];
      const next: Drag = {
        phase: 'pending',
        touchId: touch.identifier,
        startX: touch.clientX,
        startY: touch.clientY,
        base: 0,
        samples: [],
      };
      // 움직이는 중이면 그 자리에서 바로 잡는다
      if (Math.abs(y.get()) > 2) startDragging(next, touch.clientY, e.timeStamp);
      drag = next;
      followTarget(e.target);
    };

    const onTouchMove = (e: TouchEvent) => {
      const d = drag;
      if (!d) return;
      const touch = Array.from(e.changedTouches).find((item) => item.identifier === d.touchId);
      if (!touch) return;
      if (d.phase === 'pending') {
        const dx = touch.clientX - d.startX;
        const dy = touch.clientY - d.startY;
        const onHeader = header.contains(e.target as Node);
        const steady = onHeader || (e.target instanceof Element && e.target.closest('button, a, [tabindex]'));
        if (Math.max(Math.abs(dx), Math.abs(dy)) < (steady ? STEADY_AXIS_LOCK_PX : AXIS_LOCK_PX)) return;
        const wantsDrag = Math.abs(dy) > Math.abs(dx) && (onHeader || (dy > 0 && !canScrollUp(e.target, panel)));
        // 가로로 밀거나 본문을 스크롤하는 손짓은 브라우저에 맡긴다
        if (!wantsDrag || !e.cancelable) {
          drag = null;
          return;
        }
        startDragging(d, touch.clientY, e.timeStamp);
      }
      if (e.cancelable) e.preventDefault();
      moveDrag(d, touch.clientY, e.timeStamp);
    };

    const onTouchEnd = (e: TouchEvent) => {
      const d = drag;
      if (d && Array.from(e.changedTouches).some((item) => item.identifier === d.touchId)) {
        releaseTarget?.();
        endDrag(e.timeStamp);
      }
    };

    // 마우스는 상단 핸들 영역에서만 끈다 (본문은 글자 선택을 위해 비워 둔다)
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || drag || closing === 'history') return;
      if ((e.target as Element).closest('button')) return;
      const next: Drag = { phase: 'pending', touchId: null, startX: e.clientX, startY: e.clientY, base: 0, samples: [] };
      startDragging(next, e.clientY, e.timeStamp);
      drag = next;
      header.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && drag?.touchId === null) moveDrag(drag, e.clientY, e.timeStamp);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && drag?.touchId === null) endDrag(e.timeStamp);
    };

    // 상세 정보가 로드돼 높이가 바뀌면, 윗변을 그대로 둔 채 새 높이까지 부드럽게 자란다
    const resizeObserver = new ResizeObserver(() => {
      const delta = panel.offsetHeight - height;
      if (delta === 0) return;
      height += delta;
      const velocity = y.getVelocity();
      const wasDragging = drag?.phase === 'dragging';
      animation?.stop();
      if (!reduceMotion || closing) y.jump(y.get() + delta);
      render(y.get());
      if (finished) return;
      if (drag && wasDragging) drag.base += reduceMotion ? 0 : delta;
      else springTo(closing ? height + CLOSE_OVERSHOOT_PX : 0, closing ? CLOSE_SPRING : OPEN_SPRING, velocity);
    });

    y.jump(height);
    render(height);
    springTo(0, OPEN_SPRING);
    if (reduceMotion) fadeTo(1);
    resizeObserver.observe(panel);
    panel.addEventListener('touchstart', onTouchStart, { passive: true });
    panel.addEventListener('touchmove', onTouchMove, { passive: false });
    panel.addEventListener('touchend', onTouchEnd);
    panel.addEventListener('touchcancel', onTouchEnd);
    header.addEventListener('pointerdown', onPointerDown);
    header.addEventListener('pointermove', onPointerMove);
    header.addEventListener('pointerup', onPointerUp);
    header.addEventListener('pointercancel', onPointerUp);

    return () => {
      finished = true;
      animation?.stop();
      fade?.stop();
      releaseTarget?.();
      unsubscribe();
      resizeObserver.disconnect();
      requestCloseRef.current = () => {};
      panel.removeEventListener('touchstart', onTouchStart);
      panel.removeEventListener('touchmove', onTouchMove);
      panel.removeEventListener('touchend', onTouchEnd);
      panel.removeEventListener('touchcancel', onTouchEnd);
      header.removeEventListener('pointerdown', onPointerDown);
      header.removeEventListener('pointermove', onPointerMove);
      header.removeEventListener('pointerup', onPointerUp);
      header.removeEventListener('pointercancel', onPointerUp);
    };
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
      requestCloseRef.current(true);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestCloseRef.current();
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
        ref={dimRef}
        className="absolute inset-0 touch-none bg-black/40"
        style={{ opacity: 0 }}
        onClick={() => requestCloseRef.current()}
      />
      {/* 시트 — after: 위로 당겼을 때 아래에 생기는 틈을 메운다 */}
      <div
        ref={panelRef}
        className="relative flex max-h-[85vh] w-full flex-col rounded-t-2xl bg-white will-change-transform after:absolute after:inset-x-0 after:top-full after:h-screen after:bg-white"
        style={{ transform: 'translate3d(0, 100%, 0)' }}
      >
        {/* 드래그 핸들 + 닫기 버튼 — 본문이 반투명한 머리 아래로 스크롤된다 */}
        <div
          ref={headerRef}
          className="material-top absolute inset-x-0 top-0 z-10 flex h-11 cursor-grab touch-none select-none justify-center pt-3 before:rounded-t-2xl active:cursor-grabbing"
        >
          <div className="h-1 w-10 rounded-full bg-gray-300" />
          <button
            type="button"
            onClick={() => requestCloseRef.current()}
            aria-label="닫기"
            className="pressable absolute right-2 top-1 flex h-9 w-9 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-700"
          >
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-t-2xl pt-11 scroll-pt-14">{children}</div>
      </div>
    </div>
  );
}

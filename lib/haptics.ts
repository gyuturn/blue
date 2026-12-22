// 짧은 진동 (#244) — 켜고 끄는 순간처럼 결과가 확정될 때만 쓴다.
// iOS Safari는 Vibration API가 없어 아무 일도 일어나지 않는다.
export function hapticTick(): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  navigator.vibrate(10);
}

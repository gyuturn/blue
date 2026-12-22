// 바텀시트 드래그 계산 (#242) — DOM에 의존하지 않는 순수 함수만 둔다

export interface GestureSample {
  /** 손가락 위치 (px) */
  y: number;
  /** 시각 (ms) */
  t: number;
}

// 이 시간 안의 움직임만 놓는 속도로 친다. 손을 멈췄다가 떼면 속도는 0이 된다.
const VELOCITY_WINDOW_MS = 100;
// 거리와 상관없이 튕긴 것으로 보는 속도 (px/s)
const FLICK_VELOCITY = 500;
// 놓은 뒤 관성으로 더 갈 거리 = 속도 × 이 값(초)
const MOMENTUM_SECONDS = 0.15;
const DISMISS_RATIO = 0.4;

/** 끝을 넘겨 당길수록 뻑뻑해지는 이동량. dimension을 넘지 않는다. */
export function rubberBand(overshoot: number, dimension: number): number {
  if (dimension <= 0) return 0;
  const distance = Math.abs(overshoot);
  const eased = (1 - 1 / ((distance * 0.55) / dimension + 1)) * dimension;
  return Math.sign(overshoot) * eased;
}

/** 새 위치를 더하고 오래된 기록을 버린다. */
export function addSample(samples: GestureSample[], sample: GestureSample): GestureSample[] {
  return [...samples.filter((s) => sample.t - s.t <= VELOCITY_WINDOW_MS), sample];
}

/** 손을 뗀 시각 기준 속도 (px/s, 아래쪽이 +) */
export function releaseVelocity(samples: GestureSample[], releasedAt: number): number {
  const recent = samples.filter((s) => releasedAt - s.t <= VELOCITY_WINDOW_MS);
  if (recent.length < 2) return 0;
  const first = recent[0];
  const last = recent[recent.length - 1];
  const dt = last.t - first.t;
  return dt > 0 ? ((last.y - first.y) / dt) * 1000 : 0;
}

/** 놓았을 때 시트를 닫을지. offset은 열린 자리에서 내려온 거리(px). */
export function shouldDismiss(offset: number, velocity: number, height: number): boolean {
  if (offset <= 0 || height <= 0) return false;
  if (velocity >= FLICK_VELOCITY) return true;
  if (velocity <= -FLICK_VELOCITY) return false;
  return offset + velocity * MOMENTUM_SECONDS > height * DISMISS_RATIO;
}

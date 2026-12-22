// 바텀시트 드래그 계산 (#242) — DOM에 의존하지 않는 순수 함수만 둔다

export interface GestureSample {
  /** 손가락 위치 (px) */
  y: number;
  /** 시각 (ms) */
  t: number;
}

// 이 시간 안의 움직임만 놓는 속도로 친다. 손을 멈췄다가 떼면 속도는 0이 된다.
const VELOCITY_WINDOW_MS = 100;
// 스크롤이 서서히 멈추는 감속률 (iOS 기본 스크롤과 같은 값)
const DECELERATION_RATE = 0.998;

/** 애플식 스프링 값(감쇠비·반응 시간)을 물리 값으로 바꾼다. damping 1 = 튀지 않음, response = 초 */
export function appleSpring(damping: number, response: number) {
  const stiffness = (2 * Math.PI / response) ** 2;
  return { type: 'spring' as const, mass: 1, stiffness, damping: 2 * damping * Math.sqrt(stiffness) };
}

/** 놓은 뒤 관성으로 더 나아갈 거리(px). velocity는 px/s */
export function projectMomentum(velocity: number, decelerationRate = DECELERATION_RATE): number {
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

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

/** 놓았을 때 시트를 닫을지: 관성으로 도착할 곳이 열린 자리와 닫힌 자리 중 어디에 가까운지로 정한다. */
export function shouldDismiss(offset: number, velocity: number, height: number): boolean {
  if (offset <= 0 || height <= 0) return false;
  return offset + projectMomentum(velocity) > height / 2;
}

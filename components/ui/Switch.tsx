'use client';

import { hapticTick } from '@/lib/haptics';

interface SwitchProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

// iOS식 스위치 (#242) — 라벨까지 눌러서 켜고 끌 수 있다. 누르는 동안 손잡이가 살짝 늘어난다.
export function Switch({ label, checked, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => {
        hapticTick();
        onChange(!checked);
      }}
      className="group -my-1.5 flex touch-manipulation items-center gap-2 py-1.5"
    >
      <span className="text-xs text-gray-500">{label}</span>
      <span
        className={`relative h-[26px] w-11 rounded-full transition-colors duration-200 ${
          checked ? 'bg-blue-500' : 'bg-gray-300'
        }`}
      >
        <span
          className={`spring-move absolute left-0.5 top-0.5 h-[22px] w-[22px] rounded-full bg-white shadow group-active:w-[26px] ${
            checked ? 'translate-x-[18px] group-active:translate-x-[14px]' : ''
          }`}
        />
      </span>
    </button>
  );
}

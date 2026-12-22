'use client';

import type { ReactNode } from 'react';

interface SegmentedControlProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
}

// 선택 표시가 미끄러져 이동하는 세그먼트 컨트롤 (#242)
export function SegmentedControl<T extends string>({ label, value, options, onChange }: SegmentedControlProps<T>) {
  const index = options.findIndex((o) => o.value === value);

  return (
    <div role="group" aria-label={label} className="relative flex rounded-xl bg-gray-200/70 p-1">
      {index >= 0 && (
        <span
          aria-hidden
          className="spring-move absolute inset-y-1 left-1 rounded-lg bg-white shadow-sm"
          style={{
            width: `calc((100% - 0.5rem) / ${options.length})`,
            transform: `translateX(${index * 100}%)`,
          }}
        />
      )}
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={`pressable relative flex min-w-0 flex-1 basis-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg py-2 text-sm font-semibold ${
              active ? 'text-gray-900' : 'text-gray-500'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

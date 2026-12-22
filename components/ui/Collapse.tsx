import type { ReactNode } from 'react';

// 높이를 부드럽게 바꾸며 펼치고 접는다 (#242). 접힌 내용은 inert로 초점·스크린리더에서 제외한다.
export function Collapse({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div
      inert={!open}
      className={`spring-collapse grid ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

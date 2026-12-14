'use client';

import { useEffect } from 'react';
import { clearLegacyDeviceData } from '@/lib/deviceStorage';

// 예전 비로그인 저장 키를 접속 시 한 번 정리한다 (#175)
export default function LegacyStorageCleanup() {
  useEffect(() => {
    try {
      clearLegacyDeviceData();
    } catch {
      // window.localStorage 접근 자체가 막힌 환경은 무시한다
    }
  }, []);
  return null;
}

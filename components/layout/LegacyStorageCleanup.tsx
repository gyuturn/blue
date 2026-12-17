'use client';

import { useEffect } from 'react';
import { clearLegacyDeviceData } from '@/lib/deviceStorage';

// 더는 쓰지 않는 예전 저장 키(비로그인 저장 #175, 계산기 임시저장 #185)를 접속 시 한 번 정리한다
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

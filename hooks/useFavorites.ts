'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Announcement } from '@/types';
import { agreeHref } from '@/lib/auth/returnTo';
import { track } from '@/lib/analytics';

// 즐겨찾기는 로그인 사용자만 쓴다 — 비로그인은 빈 목록, 토글은 무시한다 (#175)
// 4xx·5xx도 실패로 보고 낙관적 변경을 되돌린다. 약관 미동의(403, #181)면 동의 화면으로 보낸다
function checkResponse(r: Response): Response {
  if (r.status === 403) window.location.assign(agreeHref(window.location.pathname + window.location.search));
  if (!r.ok) throw new Error(`favorites ${r.status}`);
  return r;
}

// isLoggedIn: true = 로그인, false = 비로그인, null = 아직 확인 중
export function useFavorites(isLoggedIn: boolean | null) {
  const [serverFavoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [favoriteMap, setFavoriteMap] = useState<Record<string, string>>({}); // houseManageNo → rowId

  const favoriteIds = useMemo(() => (isLoggedIn ? serverFavoriteIds : []), [isLoggedIn, serverFavoriteIds]);

  useEffect(() => {
    if (!isLoggedIn) return; // 확인 중이거나 비로그인이면 불러오지 않는다

    fetch('/api/favorites')
      .then((r) => r.json())
      .then((json) => {
        const rows: { id: string; houseManageNo: string }[] = json.data ?? [];
        setFavoriteIds(rows.map((r) => r.houseManageNo));
        const map: Record<string, string> = {};
        rows.forEach((r) => { map[r.houseManageNo] = r.id; });
        setFavoriteMap(map);
      })
      .catch(() => {});
  }, [isLoggedIn]);

  const toggle = useCallback(
    async (announcement: Announcement) => {
      if (!isLoggedIn) return; // auth 확인 전이거나 비로그인이면 무시

      const { id: houseManageNo, complexName, region } = announcement;
      const isFav = favoriteIds.includes(houseManageNo);

      if (isFav) {
        const favId = favoriteMap[houseManageNo];
        // 추가 요청이 아직 끝나지 않아 rowId가 없으면 무시한다 (연속 탭 시 DELETE /undefined 방지)
        if (!favId) return;
        // optimistic remove
        setFavoriteIds((prev) => prev.filter((x) => x !== houseManageNo));
        setFavoriteMap((prev) => { const n = { ...prev }; delete n[houseManageNo]; return n; });
        fetch(`/api/favorites/${favId}`, { method: 'DELETE' })
          .then(checkResponse)
          .catch(() => {
            // rollback
            setFavoriteIds((prev) => [...prev, houseManageNo]);
            setFavoriteMap((prev) => ({ ...prev, [houseManageNo]: favId }));
          });
      } else {
        // optimistic add
        setFavoriteIds((prev) => [...prev, houseManageNo]);
        fetch('/api/favorites', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ houseManageNo, complexName, region }),
        })
          .then(checkResponse)
          .then((r) => {
            track('favorite_added'); // 서버 저장이 성공했을 때만 (#167)
            return r.json();
          })
          .then((json) => {
            if (json.data?.id) {
              setFavoriteMap((prev) => ({ ...prev, [houseManageNo]: json.data.id }));
            }
          })
          .catch(() => {
            setFavoriteIds((prev) => prev.filter((x) => x !== houseManageNo));
          });
      }
    },
    [favoriteIds, favoriteMap, isLoggedIn]
  );

  return { favoriteIds, toggle };
}

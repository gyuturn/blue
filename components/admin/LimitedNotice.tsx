// DB 오류로 관리자 역할을 확인하지 못했을 때 (#232)
export default function LimitedNotice({ dbCode, dbHint }: { dbCode?: string; dbHint?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-orange-300 bg-orange-50 px-5 py-4 text-sm text-orange-900" role="status">
      <p>
        <b>제한 모드</b> — DB에 연결하지 못해 관리자 권한을 확인할 수 없어요. 공개된 정보(헬스체크, GitHub 장애 이슈·배포)만 보여줘요.
      </p>
      {dbCode && (
        <p className="text-xs">
          DB 오류 {dbCode}
          {dbHint ? ` · ${dbHint}` : ''}
        </p>
      )}
    </div>
  );
}

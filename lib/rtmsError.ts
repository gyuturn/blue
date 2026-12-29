// 실거래가 API 호출 보조 함수 (#252). node --test로 직접 테스트하므로 next/*·`@/` import를 쓰지 않는다.

/** 응답 본문의 첫 줄. XML 선언만 있는 줄은 건너뛰고 나머지를 한 줄로 이어 오류 코드가 남게 한다. 로그용이라 길이를 줄이고 인증키를 가린다 */
export function firstBodyLine(body: string, key: string): string {
  let line = body.replace(/<\?xml[^>]*\?>/i, '').replace(/\s+/g, ' ').trim() || '(빈 응답)';
  const trimmed = key.trim();
  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    // 디코딩할 수 없는 키는 그대로 비교한다
  }
  for (const secret of new Set([trimmed, decoded, encodeURIComponent(decoded)])) {
    if (secret) line = line.replaceAll(secret, '***');
  }
  return line.slice(0, 300);
}

/** URL에 넣을 인증키. 공공데이터포털은 인코딩·디코딩 키를 모두 주므로 어느 쪽을 등록해도 한 번만 인코딩되게 한다 */
export function toServiceKeyParam(raw: string): string {
  const key = raw.trim();
  return /%[0-9a-f]{2}/i.test(key) ? key : encodeURIComponent(key);
}

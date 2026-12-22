// vercel pull은 sensitive 환경변수의 값 대신 이 문자열을 쓴다 (빌드 때만 보인다. 배포된 서버에는 실제 값이 들어온다)
const VERCEL_SENSITIVE_PLACEHOLDER = '[SENSITIVE]';

/** 접속 주소로 쓸 수 없는 자리표시자는 미설정으로 본다 — 그대로 넘기면 postgres()가 Invalid URL로 빌드를 멈춘다 */
export function resolveDatabaseUrl(value: string | undefined): string | undefined {
  return value === VERCEL_SENSITIVE_PLACEHOLDER ? undefined : value;
}

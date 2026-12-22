// DB가 느려도 로그인·화면이 오래 멈추지 않게 한다
const DB_TIMEOUT_MS = 3000;

export async function withDbTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`DB 응답 없음 (${DB_TIMEOUT_MS}ms)`)), DB_TIMEOUT_MS);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

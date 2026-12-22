// blue_session 쿠키 서명·검증 (#176, #139)
// 형식: base64url(JSON 페이로드) + "." + base64url(HMAC-SHA256(키, 페이로드 부분))
// Web Crypto(crypto.subtle)만 써서 Node·Edge 어느 런타임에서도 같은 코드로 동작한다.
// 이 파일은 next/* 를 가져오지 않는다 — 단위 테스트(node --test)에서 바로 불러 쓴다.
import type { SessionUser } from '@/types/auth';

export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7일 (쿠키 maxAge와 페이로드 exp가 같은 값을 쓴다)

// 2: id가 카카오 회원번호에서 ULID로 바뀌었다 (#236). 버전 1 쿠키는 거부해 다시 로그인하게 한다
const PAYLOAD_VERSION = 2;
const MIN_SECRET_LENGTH = 32;
// 대체 키 파생용 라벨 — 카카오 client secret 원문을 그대로 서명 키로 쓰지 않도록 용도를 분리한다
const FALLBACK_LABEL = 'blue_session:signing-key:v1';
// 개발 환경 전용 기본값. 운영(NODE_ENV=production)에서는 절대 쓰지 않는다
const DEV_ONLY_SECRET = 'blue-dev-only-session-secret-do-not-use-in-production';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// ---------- base64url (Buffer 없이 — Edge 호환) ----------

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

function base64UrlToBytes(value: string): Uint8Array | null {
  if (!BASE64URL_RE.test(value)) return null;
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

// ---------- 서명 키 ----------

export type SessionSecretSource = 'SESSION_SECRET' | 'KAKAO_CLIENT_SECRET' | 'dev-default';

export interface SessionSecret {
  // HMAC 키 재료. source가 KAKAO_CLIENT_SECRET이면 아래 importSigningKey가 라벨로 한 번 더 파생한다
  secret: string;
  source: SessionSecretSource;
}

type Env = Record<string, string | undefined>;

/**
 * 서명 키를 고른다.
 * 1. SESSION_SECRET — 정식 키 (cd.yml이 GitHub Secret → Vercel env로 동기화)
 * 2. KAKAO_CLIENT_SECRET — SESSION_SECRET이 아직 등록되지 않은 운영 배포에서 로그인이 깨지지 않게 하는 대체 키.
 *    서버 전용 비밀값이고 로그인 자체가 이 값 없이는 동작하지 않으므로 운영에 항상 있다. 원문 대신 라벨로 파생한 키를 쓴다.
 * 3. 개발 환경(NODE_ENV !== 'production') 전용 고정값
 * 운영에서 1·2가 모두 없으면 null — 세션을 발급·인정하지 않는다(fail closed).
 */
export function resolveSessionSecret(env: Env): SessionSecret | null {
  const primary = env.SESSION_SECRET?.trim();
  if (primary) return { secret: primary, source: 'SESSION_SECRET' };

  const kakao = env.KAKAO_CLIENT_SECRET?.trim();
  if (kakao) return { secret: kakao, source: 'KAKAO_CLIENT_SECRET' };

  if (env.NODE_ENV !== 'production') return { secret: DEV_ONLY_SECRET, source: 'dev-default' };
  return null;
}

export function describeSecretProblem(resolved: SessionSecret | null): string | null {
  if (!resolved) {
    return 'SESSION_SECRET·KAKAO_CLIENT_SECRET이 모두 없어 로그인 세션을 발급·검증할 수 없습니다.';
  }
  if (resolved.source === 'KAKAO_CLIENT_SECRET') {
    return 'SESSION_SECRET이 없어 KAKAO_CLIENT_SECRET에서 파생한 키로 세션을 서명합니다. SESSION_SECRET을 등록하세요 (#176).';
  }
  if (resolved.source === 'dev-default') {
    return 'SESSION_SECRET이 없어 개발 전용 기본 키로 세션을 서명합니다.';
  }
  if (resolved.secret.length < MIN_SECRET_LENGTH) {
    return `SESSION_SECRET이 ${MIN_SECRET_LENGTH}자보다 짧습니다. openssl rand -base64 32 로 다시 만드세요.`;
  }
  return null;
}

async function hmacKey(raw: Uint8Array, usages: KeyUsage[]): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, usages);
}

const keyCache = new Map<string, Promise<CryptoKey>>();

export function importSigningKey(resolved: SessionSecret): Promise<CryptoKey> {
  const cacheKey = `${resolved.source}:${resolved.secret}`;
  let cached = keyCache.get(cacheKey);
  if (!cached) {
    cached = (async () => {
      if (resolved.source !== 'KAKAO_CLIENT_SECRET') {
        return hmacKey(encoder.encode(resolved.secret), ['sign', 'verify']);
      }
      // 파생 키 = HMAC-SHA256(KAKAO_CLIENT_SECRET, 라벨)
      const base = await hmacKey(encoder.encode(resolved.secret), ['sign']);
      const derived = new Uint8Array(await crypto.subtle.sign('HMAC', base, encoder.encode(FALLBACK_LABEL)));
      return hmacKey(derived, ['sign', 'verify']);
    })();
    cached.catch(() => keyCache.delete(cacheKey));
    keyCache.set(cacheKey, cached);
  }
  return cached;
}

// ---------- 공용 서명 (세션·약관 동의 쿠키) ----------

/** `base64url(JSON).서명`. context는 서명에만 들어가므로 용도·사용자가 다르면 검증에 실패한다 */
export async function signPayload(payload: unknown, key: CryptoKey, context = ''): Promise<string> {
  const body = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(context + body)));
  return `${body}.${bytesToBase64Url(signature)}`;
}

/**
 * 서명과 형식이 맞을 때만 JSON 객체를 돌려준다.
 * 서명 비교는 crypto.subtle.verify에 맡긴다 — 구현(Node: OpenSSL CRYPTO_memcmp)이 상수 시간 비교를 한다.
 */
export async function verifyPayload(
  token: string | undefined | null,
  key: CryptoKey,
  context = '',
): Promise<Record<string, unknown> | null> {
  if (typeof token !== 'string' || token.length === 0 || token.length > 4096) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;

  const signature = base64UrlToBytes(sig);
  if (!signature || signature.length !== 32) return null;
  const bytes = base64UrlToBytes(body);
  if (!bytes) return null;

  try {
    const valid = await crypto.subtle.verify('HMAC', key, signature as BufferSource, encoder.encode(context + body));
    if (!valid) return null;
    const payload: unknown = JSON.parse(decoder.decode(bytes));
    return typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// ---------- 발급·검증 ----------

interface SessionPayload {
  v: number;
  id: string;
  nickname: string;
  profileImage: string;
  exp: number; // Unix 초
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

export async function signSessionToken(
  user: SessionUser,
  key: CryptoKey,
  now: number = nowSeconds(),
): Promise<string> {
  const payload: SessionPayload = {
    v: PAYLOAD_VERSION,
    id: user.id,
    nickname: user.nickname,
    profileImage: user.profileImage,
    exp: now + SESSION_MAX_AGE,
  };
  return signPayload(payload, key);
}

/**
 * 서명·형식·만료를 모두 확인하고 통과한 경우에만 사용자 정보를 돌려준다.
 * 예전 형식(서명 없는 JSON)은 "."으로 나눈 조각이 2개가 아니거나 base64url이 아니라서 거부된다.
 */
export async function verifySessionToken(
  token: string | undefined | null,
  key: CryptoKey,
  now: number = nowSeconds(),
): Promise<SessionUser | null> {
  const p: Partial<SessionPayload> | null = await verifyPayload(token, key);
  if (!p) return null;
  if (p.v !== PAYLOAD_VERSION) return null;
  if (typeof p.id !== 'string' || p.id.length === 0) return null;
  if (typeof p.nickname !== 'string' || typeof p.profileImage !== 'string') return null;
  if (typeof p.exp !== 'number' || !Number.isFinite(p.exp)) return null;
  if (p.exp <= now) return null;

  return { id: p.id, nickname: p.nickname, profileImage: p.profileImage };
}

// ---------- 쓰기 요청 본인 재확인 (#139) ----------

export type OwnerCheck = 'ok' | 'reauth' | 'mismatch';
type VerifyKakaoId = (accessToken: string) => Promise<
  { ok: true; id: string } | { ok: false; kind: 'network' | 'api' }
>;

/**
 * 서명된 세션이라도 탈퇴(카카오 연결 끊기)로 토큰이 폐기된 다른 기기의 세션일 수 있다.
 * 쓰기 요청 직전에 access token으로 카카오 회원번호를 확인한다.
 * - 사용자 행 없음(탈퇴) / 토큰 없음 / 카카오가 토큰 거부 → 'reauth' (다시 로그인)
 * - 다른 회원 → 'mismatch'
 * - 카카오 네트워크 장애 → 'ok' — 서명으로 본인임은 이미 확인됐으므로 가용성을 우선한다
 */
export async function checkSessionOwner(
  externalUserId: string | null,
  accessToken: string | undefined,
  verify: VerifyKakaoId,
): Promise<OwnerCheck> {
  if (!externalUserId || !accessToken) return 'reauth';
  const result = await verify(accessToken);
  if (!result.ok) return result.kind === 'network' ? 'ok' : 'reauth';
  return result.id === externalUserId ? 'ok' : 'mismatch';
}

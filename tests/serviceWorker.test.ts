import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// public/sw.js를 가짜 서비스 워커 환경에서 실행해 오프라인 폴백 동작을 확인한다 (#194)
const SW_SOURCE = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

type Listener = (event: Record<string, unknown>) => void;

function loadServiceWorker({ online, existingCaches = [] }: { online: boolean; existingCaches?: string[] }) {
  const listeners: Record<string, Listener> = {};
  const stores = new Map<string, Map<string, string>>(existingCaches.map((name) => [name, new Map()]));
  const fetched: string[] = [];

  const fakeFetch = async (input: { url: string } | string) => {
    const url = typeof input === 'string' ? input : input.url;
    fetched.push(url);
    if (!online) throw new TypeError('Failed to fetch');
    return { body: `network:${url}` };
  };

  const caches = {
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name)!;
      return {
        add: async (req: { url: string }) => {
          store.set(req.url, `cached:${req.url}`);
        },
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (url: string) => {
      for (const store of stores.values()) if (store.has(url)) return { body: store.get(url) };
      return undefined;
    },
  };

  const self = {
    addEventListener: (type: string, fn: Listener) => {
      listeners[type] = fn;
    },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
    registration: { navigationPreload: { enable: async () => {} } },
  };

  class FakeRequest {
    url: string;
    constructor(url: string) {
      this.url = url;
    }
  }

  vm.runInNewContext(SW_SOURCE, {
    self,
    caches,
    fetch: (input: { url: string } | string) => fakeFetch(input),
    Request: FakeRequest,
    Response: { error: () => ({ body: 'error' }) },
    Promise,
  });

  const dispatch = async (type: string, extra: Record<string, unknown> = {}) => {
    let waited: Promise<unknown> | undefined;
    let responded: Promise<unknown> | undefined;
    listeners[type]({
      ...extra,
      waitUntil: (p: Promise<unknown>) => {
        waited = p;
      },
      respondWith: (p: Promise<unknown>) => {
        responded = p;
      },
    });
    if (waited) await waited;
    return responded ? await responded : undefined;
  };

  return { dispatch, stores, fetched, setOnline: (v: boolean) => (online = v) };
}

test('설치 시 오프라인 안내 화면만 미리 저장한다', async () => {
  const sw = loadServiceWorker({ online: true });
  await sw.dispatch('install');
  const names = [...sw.stores.keys()];
  assert.equal(names.length, 1);
  assert.deepEqual([...sw.stores.get(names[0])!.keys()], ['/offline.html']);
});

test('활성화 시 이전 버전 오프라인 캐시만 지우고 다른 캐시는 남긴다', async () => {
  const sw = loadServiceWorker({ online: true, existingCaches: ['blue-offline-v0', 'other-cache'] });
  await sw.dispatch('install');
  await sw.dispatch('activate');
  const names = [...sw.stores.keys()].sort();
  assert.ok(!names.includes('blue-offline-v0'));
  assert.ok(names.includes('other-cache'));
  assert.equal(names.filter((n) => n.startsWith('blue-offline-')).length, 1);
});

test('온라인 페이지 이동은 네트워크 응답을 그대로 쓴다', async () => {
  const sw = loadServiceWorker({ online: true });
  await sw.dispatch('install');
  const res = await sw.dispatch('fetch', {
    request: { mode: 'navigate', url: '/announcements' },
    preloadResponse: Promise.resolve(undefined),
  });
  assert.deepEqual(res, { body: 'network:/announcements' });
});

test('오프라인 페이지 이동은 저장해 둔 안내 화면으로 대체한다', async () => {
  const sw = loadServiceWorker({ online: true });
  await sw.dispatch('install');
  sw.setOnline(false);
  const res = await sw.dispatch('fetch', {
    request: { mode: 'navigate', url: '/announcements' },
    preloadResponse: Promise.reject(new TypeError('Failed to fetch')),
  });
  assert.deepEqual(res, { body: 'cached:/offline.html' });
});

test('API·정적 파일 요청은 가로채지 않는다', async () => {
  const sw = loadServiceWorker({ online: false });
  const res = await sw.dispatch('fetch', { request: { mode: 'cors', url: '/api/announcements' } });
  assert.equal(res, undefined);
  assert.deepEqual(sw.fetched, []);
});

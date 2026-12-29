import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import * as Sentry from '@sentry/nextjs';
import { sentryBaseOptions, sentryServerOptions } from '../lib/sentryOptions.ts';

// Sentry로는 아무것도 보내지 않고(가짜 transport), 로컬 서버가 실제로 받은 요청 헤더만 확인한다
async function receivedHeaders(options: Parameters<typeof Sentry.init>[0]): Promise<IncomingHttpHeaders> {
  let headers: IncomingHttpHeaders = {};
  const server = createServer((req, res) => {
    headers = req.headers;
    res.end('ok');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    Sentry.init({
      ...options,
      dsn: 'https://public@o0.ingest.sentry.io/1',
      enabled: true,
      transport: (transportOptions) => Sentry.createTransport(transportOptions, async () => ({ statusCode: 200 })),
    });
    await Sentry.startSpan({ name: 'test' }, async () => {
      const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
      await res.text();
    });
    return headers;
  } finally {
    await Sentry.close(1000);
    server.closeAllConnections();
    server.close();
  }
}

test('서버 옵션은 외부 fetch에 sentry-trace·baggage 헤더를 붙이지 않는다 (#255)', async () => {
  // 대조군: 옵션이 없으면 헤더가 붙는다 (SDK 계측이 실제로 동작하는지 확인)
  const base = await receivedHeaders(sentryBaseOptions);
  assert.ok(base['sentry-trace']);
  assert.ok(base.baggage);

  const server = await receivedHeaders(sentryServerOptions);
  assert.equal(server['sentry-trace'], undefined);
  assert.equal(server.baggage, undefined);
});

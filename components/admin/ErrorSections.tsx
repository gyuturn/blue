// 탭 2 · 에러·장애 섹션 (#232). 각 섹션은 <Suspense>로 감싸 따로 불러온다.
import { getHealth, type EndpointStatus } from '@/lib/admin/health';
import { getDeploys, getIncidents, getUptimeRuns, GITHUB_REPO_URL, type UptimeRuns, type WorkflowRun } from '@/lib/admin/github';
import { getSentryEventSeries, getSentryIssueEnv, getSentryIssues, getSentryReleases, SENTRY_ISSUES_URL } from '@/lib/admin/sentry';
import { formatDuration, formatKst, formatNumber, timeAgo } from '@/lib/admin/format';
import { SOURCE_ERROR_TEXT } from '@/lib/admin/result';
import {
  dailyStatus,
  incidentIntervals,
  kstDayStart,
  MONITOR_STALE_MS,
  runGaps,
  uptimePercent,
} from '@/lib/admin/uptime';
import { Card, CardHead, Empty, Kpi, Note, Pill, Row, Section, SourceGate } from './ui';
import { C, DayStrip, Donut, ErrorTrend, HBars, MiniBars, Timeline, type TimelinePoint } from './charts';

const DAY = 86_400_000;

function firstRunAt(data: UptimeRuns | null): number | null {
  const t = data?.firstAt ? Date.parse(data.firstAt) : NaN;
  return Number.isFinite(t) ? t : null;
}

function scheduledRuns(runs: WorkflowRun[]) {
  return runs.filter((r) => r.event === 'schedule' || r.event === 'workflow_dispatch');
}

function runOk(r: WorkflowRun): boolean | null {
  if (r.status !== 'completed') return null;
  return r.conclusion === 'success';
}

function deployPoints(deploys: WorkflowRun[]): TimelinePoint[] {
  return deploys.map((d) => ({
    t: Date.parse(d.createdAt),
    ok: runOk(d),
    label: `${formatKst(d.createdAt)} 배포 ${d.conclusion === 'success' ? '성공' : d.conclusion ?? '진행 중'} · ${(d.sha ?? '').slice(0, 7)}`,
  }));
}

// ---------------- 상태판 ----------------

function overall(endpoints: EndpointStatus[] | null, openIncidents: number) {
  const root = endpoints?.find((e) => e.path === '/');
  const db = endpoints?.find((e) => e.path === '/api/health/db');
  if (root?.state === 'down') return { tone: 'bad' as const, label: '장애', text: '메인 화면이 응답하지 않아요' };
  if (db?.state === 'down') return { tone: 'bad' as const, label: '부분 장애', text: '메인 화면은 정상, DB 연결 실패' };
  if (!endpoints || root?.state === 'unknown' || db?.state === 'unknown')
    return { tone: 'warn' as const, label: '확인 불가', text: '대시보드가 서비스 상태를 확인하지 못했어요' };
  if (openIncidents > 0)
    return { tone: 'warn' as const, label: '복구 확인 중', text: '지금은 정상이에요. 다음 감시 실행에서 장애 이슈가 자동으로 닫혀요' };
  return { tone: 'ok' as const, label: '정상', text: '메인 화면과 DB 모두 정상이에요' };
}

function EndpointCard({ e }: { e: EndpointStatus }) {
  const tone = e.state === 'up' ? 'ok' : e.state === 'down' ? 'bad' : 'gray';
  const text = e.state === 'up' ? '정상' : e.state === 'down' ? '장애' : '확인 불가';
  return (
    <Card className="flex-[1_1_260px]" tone={e.state === 'down' ? 'bad' : undefined}>
      <span className="font-mono text-xs text-gray-800">GET {e.path}</span>
      <div className="flex flex-wrap items-baseline gap-2.5">
        <Pill tone={tone}>
          ● {text} {e.httpStatus ?? ''}
          {e.code && e.state === 'down' ? ` · ${e.code}` : ''}
        </Pill>
        {e.ms !== null && (
          <span className="text-2xl font-bold tabular-nums">
            {e.ms}
            <span className="text-[13px] font-normal text-gray-600"> ms</span>
          </span>
        )}
      </div>
      {e.hint && e.state !== 'up' && <p className="text-xs leading-relaxed text-gray-800">{e.hint}</p>}
      {e.path === '/api/health/db' && e.state === 'down' && (
        <a className="text-xs text-blue-700 underline" href={`${GITHUB_REPO_URL}/blob/main/docs/technical/issue-168-uptime-runbook.md`}>
          장애 대응 런북 열기
        </a>
      )}
    </Card>
  );
}

export async function StatusSection({ now }: { now: number }) {
  const [health, incidents, runs] = await Promise.all([getHealth(), getIncidents(), getUptimeRuns()]);
  const openIncidents = (incidents.data ?? []).filter((i) => i.state === 'open');
  const status = overall(health.data?.endpoints ?? null, openIncidents.length);
  const bannerCls = {
    ok: 'border-green-300 bg-green-50',
    warn: 'border-orange-300 bg-orange-50',
    bad: 'border-red-300 bg-red-50',
  }[status.tone];
  const labelCls = { ok: 'text-green-800', warn: 'text-orange-800', bad: 'text-red-700' }[status.tone];

  const monitorStart = firstRunAt(runs.data);
  const intervals = incidentIntervals(incidents.data ?? [], now);
  const up24 = uptimePercent(intervals, now, DAY, monitorStart);
  const up7 = uptimePercent(intervals, now, 7 * DAY, monitorStart);
  const up30 = uptimePercent(intervals, now, 30 * DAY, monitorStart);
  const monitoredDays = monitorStart ? (now - monitorStart) / DAY : 0;
  const pctCls = (v: number | null) => (v === null ? 'text-gray-500' : v >= 99 ? 'text-green-700' : v >= 95 ? 'text-orange-700' : 'text-red-700');
  const longest = openIncidents[0];

  return (
    <>
      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-5 py-4 ${bannerCls}`} role="status">
        <p className="text-base">
          <b className={labelCls}>{status.label}</b> — {status.text}
          {longest && (
            <>
              {' '}
              · 장애 이슈{' '}
              <a className="underline" href={longest.url}>
                #{longest.number}
              </a>{' '}
              {formatDuration((now - Date.parse(longest.createdAt)) / 60_000)}째
            </>
          )}
        </p>
      </div>
      <Section title="가동 상태" sub={`대시보드 서버가 ${health.data?.site ?? '서비스'}를 직접 확인 · GitHub uptime-alert 이슈`}>
        <Row>
          {health.data ? (
            health.data.endpoints.map((e) => <EndpointCard key={e.path} e={e} />)
          ) : (
            <Card className="flex-[1_1_260px]">
              <Note tone="bad">헬스체크를 하지 못했어요</Note>
            </Card>
          )}
          <Card className="flex-[2_1_460px]">
            <CardHead title="가동률 (DB 포함)" sub="장애 이슈가 열려 있던 시간을 뺀 비율" />
            <SourceGate result={incidents} source="GitHub" now={now}>
              {() => (
                <>
                  <div className="flex flex-wrap gap-7">
                    {(
                      [
                        ['24시간', up24],
                        ['7일', up7],
                        ['30일', up30],
                      ] as const
                    ).map(([label, v]) => (
                      <div key={label}>
                        <p className="text-xs text-gray-600">{label}</p>
                        <p className={`text-2xl font-bold tabular-nums ${pctCls(v)}`}>{v === null ? '—' : `${v.toFixed(v >= 99.95 || v < 10 ? 0 : 1)}%`}</p>
                      </div>
                    ))}
                    {monitoredDays > 0 && monitoredDays < 30 && (
                      <p className="self-end text-xs text-gray-600">감시 {monitoredDays.toFixed(1)}일치 기준</p>
                    )}
                  </div>
                  <DayStrip days={dailyStatus(intervals, now, monitorStart, 30)} />
                </>
              )}
            </SourceGate>
          </Card>
        </Row>
      </Section>
    </>
  );
}

// ---------------- 타임라인 ----------------

export async function TimelineSection({ now }: { now: number }) {
  const [incidents, runs, deploys] = await Promise.all([getIncidents(), getUptimeRuns(), getDeploys()]);
  const fetchedRuns = runs.data?.runs ?? [];
  const monitorRuns = scheduledRuns(fetchedRuns);
  const schedTimes = fetchedRuns.filter((r) => r.event === 'schedule').map((r) => Date.parse(r.createdAt));
  const gaps = runGaps(schedTimes.filter((t) => t >= now - 7 * DAY));
  // 최근 100건만 가져오므로, 그보다 많으면 간격 통계는 가져온 범위 기준이다
  const truncated = (runs.data?.total ?? 0) > fetchedRuns.length;
  const monitorStart = firstRunAt(runs.data);
  const intervals = (incidents.data ?? []).flatMap((i) =>
    incidentIntervals([i], now).map((iv) => ({
      ...iv,
      label: `#${i.number} ${i.state === 'open' ? '진행 중' : '해결'} · ${formatKst(i.createdAt)} 시작 · ${formatDuration(
        (iv.end - iv.start) / 60_000,
      )}`,
    })),
  );
  const stale = gaps.last !== null && now - gaps.last > MONITOR_STALE_MS;

  return (
    <Card>
      <CardHead title="최근 7일 타임라인 — 장애 · 감시 실행 · 배포" sub="한 시간축에 겹쳐 보기 · 점이나 막대에 마우스를 올리면 시각이 보여요" />
      {!incidents.ok && !runs.ok && !deploys.ok ? (
        <Note tone="bad">GitHub에서 데이터를 가져오지 못했어요</Note>
      ) : (
        <Timeline
          now={now}
          incidents={intervals}
          runs={monitorRuns.map((r) => ({
            t: Date.parse(r.createdAt),
            ok: runOk(r),
            label: `${formatKst(r.createdAt)} · ${r.status !== 'completed' ? '실행 중' : r.conclusion === 'success' ? '정상' : '실패 감지'}`,
          }))}
          deploys={deployPoints(deploys.data ?? [])}
          monitorStart={monitorStart}
          maxGap={gaps.maxGap ? { ...gaps.maxGap, label: `최대 ${formatDuration(gaps.maxMinutes)} 공백` } : null}
        />
      )}
      {(incidents.ok && runs.ok && deploys.ok) || (!incidents.ok && !runs.ok && !deploys.ok) ? null : (
        <Note tone="bad">
          일부 줄은 비어 보일 수 있어요 — 못 가져온 항목:{' '}
          {[
            !incidents.ok && '장애',
            !runs.ok && '감시 실행',
            !deploys.ok && '배포',
          ]
            .filter(Boolean)
            .join(', ')}{' '}
          ({SOURCE_ERROR_TEXT[(incidents.error ?? runs.error ?? deploys.error)?.code ?? 'upstream']})
        </Note>
      )}
      {gaps.count > 0 && (
        <Note tone={stale ? 'bad' : 'warn'}>
          감시는 10분마다로 설정돼 있지만 {truncated ? '가져온 최근 100건 중 7일 안의' : '최근 7일'} 실제 실행은 {gaps.count}번이에요 (간격 중앙값 {formatDuration(gaps.medianMinutes)}, 최대{' '}
          {formatDuration(gaps.maxMinutes)}). 마지막 실행 {timeAgo(gaps.last, now)}
          {stale ? ' — 감시가 멈췄을 수 있어요.' : '.'}
        </Note>
      )}
      <p className="text-xs text-gray-600">
        초록 점 = 정상, 빨간 점 = 장애 감지 (이 변경 이전 실행은 장애 중에도 초록으로 기록됐어요)
      </p>
    </Card>
  );
}

// ---------------- Sentry ----------------

async function EnvDonuts({ issueId, now }: { issueId: string; now: number }) {
  const env = await getSentryIssueEnv(issueId);
  return (
    <SourceGate result={env} source="Sentry" now={now}>
      {(data) =>
        data.browsers.length === 0 && data.os.length === 0 ? (
          <Empty>환경 정보가 없어요</Empty>
        ) : (
          <div className="flex flex-col gap-4">
            <Donut items={topN(data.browsers)} label="브라우저 비율" />
            <Donut items={topN(data.os)} label="OS 비율" />
          </div>
        )
      }
    </SourceGate>
  );
}

function topN(items: { name: string; count: number }[]) {
  const sorted = [...items].sort((a, b) => b.count - a.count);
  const head = sorted.slice(0, 3).map((i) => ({ name: i.name, value: i.count }));
  const rest = sorted.slice(3).reduce((s, i) => s + i.count, 0);
  return rest > 0 ? [...head, { name: '기타', value: rest }] : head;
}

export async function SentrySection({ now }: { now: number }) {
  const [issues, series, deploys] = await Promise.all([getSentryIssues(), getSentryEventSeries(), getDeploys()]);
  const hourly = series.data ?? [];
  const last24 = hourly.filter((p) => p.t >= now - DAY).reduce((s, p) => s + p.n, 0);
  const prev24 = hourly.filter((p) => p.t >= now - 2 * DAY && p.t < now - DAY).reduce((s, p) => s + p.n, 0);
  const daily = Array.from({ length: 7 }, (_, i) => {
    const start = kstDayStart(now) - (6 - i) * DAY;
    return hourly.filter((p) => p.t >= start && p.t < start + DAY).reduce((s, p) => s + p.n, 0);
  });
  const top = issues.data?.issues[0];

  return (
    <Section title="에러 (Sentry)" sub="미해결 이슈 · 이벤트 추이 · 배포와 겹쳐 보기">
      <SourceGate result={issues} source="Sentry" envName="SENTRY_READ_TOKEN" now={now}>
        {(data) => (
          <div className="flex flex-col gap-3.5">
            <Row>
              <Kpi label="미해결 이슈" value={formatNumber(data.total)} />
              <Kpi label="24시간 신규 이슈" value={formatNumber(data.new24h)} valueClass={data.new24h > 0 ? 'text-orange-700' : 'text-gray-900'} />
              <Kpi
                label="24시간 이벤트"
                value={series.ok ? formatNumber(last24) : '—'}
                sub={series.ok ? `전날 ${formatNumber(prev24)}건` : undefined}
                series={series.ok ? daily : undefined}
                color={C.orange}
              />
            </Row>
            <Card>
              <CardHead title="에러 발생 추이 · 6시간 단위" sub="초록 점선 = 배포 시각 · 배포 직후 늘었는지 한눈에" />
              <SourceGate result={series} source="Sentry" now={now}>
                {(points) => <ErrorTrend points={points} now={now} deploys={deployPoints(deploys.data ?? [])} />}
              </SourceGate>
            </Card>
            <Row>
              <Card className="flex-[3_1_640px]">
                <CardHead
                  title="미해결 이슈"
                  sub="마지막 발생순 10건"
                  right={
                    <a className="text-xs text-blue-700 underline" href={SENTRY_ISSUES_URL}>
                      Sentry에서 전체 보기
                    </a>
                  }
                />
                {data.issues.length === 0 ? (
                  <Empty>미해결 에러가 없어요</Empty>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="admin-table min-w-[640px]">
                      <thead>
                        <tr>
                          <th scope="col" style={{ width: '42%' }}>에러 · 위치</th>
                          <th scope="col" style={{ width: '10%' }}>수준</th>
                          <th scope="col" style={{ width: '18%' }}>24시간 추이</th>
                          <th scope="col" style={{ width: '8%' }}>횟수</th>
                          <th scope="col" style={{ width: '8%' }}>사용자</th>
                          <th scope="col" style={{ width: '14%' }}>마지막</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.issues.map((i) => (
                          <tr key={i.id}>
                            <td>
                              <a href={i.url} className="flex flex-col gap-0.5 hover:underline">
                                <b className="break-all">{i.title}</b>
                                <span className="font-mono text-xs text-gray-600">{i.culprit}</span>
                              </a>
                            </td>
                            <td>
                              <Pill tone={i.level === 'error' || i.level === 'fatal' ? 'bad' : 'warn'}>{i.level}</Pill>
                            </td>
                            <td>
                              <MiniBars values={i.series} label={`${i.shortId} 24시간 추이`} />
                            </td>
                            <td className="font-bold tabular-nums">{formatNumber(i.count)}</td>
                            <td className="tabular-nums text-gray-600">{i.userCount > 0 ? formatNumber(i.userCount) : '—'}</td>
                            <td>{timeAgo(i.lastSeen, now)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
              <Card className="flex-[2_1_340px]">
                <CardHead title="에러 난 환경" sub={top ? `가장 최근 이슈 기준 · ${top.shortId}` : undefined} />
                {top ? <EnvDonuts issueId={top.id} now={now} /> : <Empty>이슈가 없어요</Empty>}
              </Card>
            </Row>
          </div>
        )}
      </SourceGate>
    </Section>
  );
}

// ---------------- 배포 · 릴리스 ----------------

export async function DeploySection({ now, showReleases }: { now: number; showReleases: boolean }) {
  const [deploys, releases] = await Promise.all([getDeploys(), showReleases ? getSentryReleases() : Promise.resolve(null)]);
  const current = (deploys.data ?? []).find((d) => d.conclusion === 'success');
  return (
    <Section title="배포 · 릴리스" sub="GitHub Actions cd.yml · Sentry 릴리스">
      <Row>
        {releases && (
          <Card className="flex-[1_1_420px]">
            <CardHead title="릴리스별 신규 이슈" sub="릴리스 = 배포 커밋 SHA · 직전 릴리스의 2배 이상이면 주황" />
            <SourceGate result={releases} source="Sentry" envName="SENTRY_READ_TOKEN" now={now}>
              {(list) => {
                if (list.length === 0) return <Empty>Sentry에 기록된 릴리스가 없어요 — 빌드의 release 값을 확인하세요</Empty>;
                const items = list.map((r) => ({ name: String(r.version ?? '').slice(0, 12), value: r.newGroups }));
                const spike = list[0] && list[1] && list[0].newGroups >= 2 * Math.max(1, list[1].newGroups) ? items[0].name : undefined;
                return (
                  <>
                    <HBars items={items} mono highlight={spike} />
                    {spike && <Note>최근 릴리스 {spike}의 신규 이슈가 직전 릴리스의 2배 이상이에요</Note>}
                  </>
                );
              }}
            </SourceGate>
          </Card>
        )}
        <Card className="flex-[1_1_520px]">
          <CardHead title="최근 배포" sub={current ? `현재 운영 버전 ${(current.sha ?? '').slice(0, 7)}` : undefined} />
          <SourceGate result={deploys} source="GitHub" now={now}>
            {(list) =>
              list.length === 0 ? (
                <Empty>배포 기록이 없어요</Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="admin-table min-w-[460px]">
                    <thead>
                      <tr>
                        <th scope="col" style={{ width: '14%' }}>커밋</th>
                        <th scope="col" style={{ width: '52%' }}>내용</th>
                        <th scope="col" style={{ width: '20%' }}>시각</th>
                        <th scope="col" style={{ width: '14%' }}>결과</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.slice(0, 8).map((d) => (
                        <tr key={d.id}>
                          <td className="font-mono text-xs">{(d.sha ?? '').slice(0, 7)}</td>
                          <td>
                            <a href={d.url} className="hover:underline">
                              {d.event === 'workflow_dispatch' ? '수동 재배포' : d.title}
                            </a>
                          </td>
                          <td className="tabular-nums">{formatKst(d.createdAt)}</td>
                          <td>
                            {d.status !== 'completed' ? (
                              <Pill tone="gray">진행 중</Pill>
                            ) : d.conclusion === 'success' ? (
                              <Pill tone="ok">성공</Pill>
                            ) : (
                              <Pill tone="bad">실패</Pill>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            }
          </SourceGate>
        </Card>
      </Row>
    </Section>
  );
}

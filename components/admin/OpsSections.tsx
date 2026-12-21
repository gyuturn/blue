// 탭 1 · 운영 현황 섹션 (#232) — PostHog. 각 섹션은 <Suspense>로 감싸 따로 불러온다.
import {
  getCalculatorSteps,
  getCoreFunnel,
  getDailyTraffic,
  getHourlyVisitors,
  getOverview,
  getRecentRecordings,
  getRegionInterest,
  getScoreRanges,
  getSourcesAndDevices,
  getTopPaths,
  getWeeklyHeatmap,
  POSTHOG_PROJECT_URL,
  FUNNEL_SHORT_ID,
} from '@/lib/admin/posthog';
import { biggestDrop, pctChange, type Range } from '@/lib/admin/shape';
import { formatChange, formatKst, formatNumber, formatSeconds } from '@/lib/admin/format';
import { Card, CardHead, Empty, Kpi, Note, Row, Section, SourceGate } from './ui';
import { C, CompareLine, Donut, HBars, Heatmap, TileMap, VBars } from './charts';

const ENV = 'POSTHOG_PERSONAL_API_KEY';
const RANGE_TEXT: Record<Range, string> = { '24h': '최근 24시간', '7d': '최근 7일' };

function kstHour(now: number): number {
  return new Date(now + 9 * 3_600_000).getUTCHours();
}

export async function TrafficSection({ range, now }: { range: Range; now: number }) {
  const [overview, daily, hourly, heatmap] = await Promise.all([
    getOverview(range),
    getDailyTraffic(),
    getHourlyVisitors(),
    getWeeklyHeatmap(),
  ]);
  const series = daily.data ?? [];
  const cmp = range === '24h' ? '전날' : '지난주';
  return (
    <Section title="유입" sub={`PostHog 웹 분석 · ${RANGE_TEXT[range]} (${cmp} 대비)`}>
      <SourceGate result={overview} source="PostHog" envName={ENV} now={now}>
        {(o) => {
          const bounceDiff = o.bounceRate !== null && o.bounceRatePrev !== null ? o.bounceRate - o.bounceRatePrev : null;
          const durDiff = o.avgDuration !== null && o.avgDurationPrev !== null ? o.avgDuration - o.avgDurationPrev : null;
          return (
            <Row>
              <Kpi label="방문자 UV" value={formatNumber(o.uv)} sub={formatChange(pctChange(o.uv, o.uvPrev))} series={series.map((d) => d.uv)} />
              <Kpi label="페이지뷰 PV" value={formatNumber(o.pv)} sub={formatChange(pctChange(o.pv, o.pvPrev))} series={series.map((d) => d.pv)} />
              <Kpi
                label="세션"
                value={formatNumber(o.sessions)}
                sub={formatChange(pctChange(o.sessions, o.sessionsPrev))}
                series={series.map((d) => d.sessions)}
              />
              <Kpi
                label="평균 체류"
                value={formatSeconds(o.avgDuration)}
                sub={durDiff === null ? undefined : `${durDiff >= 0 ? '▲' : '▼'} ${formatSeconds(Math.abs(durDiff))}`}
              />
              <Kpi
                label="이탈률"
                value={o.bounceRate === null ? '—' : `${Math.round(o.bounceRate)}%`}
                sub={bounceDiff === null ? undefined : `${bounceDiff >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(bounceDiff))}%p`}
              />
            </Row>
          );
        }}
      </SourceGate>
      <Row>
        <Card className="flex-[3_1_560px]">
          <CardHead title="시간대별 방문자" sub="오늘(파랑) vs 어제(회색 점선) · 한국 시간" />
          <SourceGate result={hourly} source="PostHog" envName={ENV} now={now}>
            {(h) =>
              h.today.every((v) => v === 0) && h.yesterday.every((v) => v === 0) ? (
                <Empty>최근 이틀 방문 기록이 없어요</Empty>
              ) : (
                <CompareLine today={h.today} yesterday={h.yesterday} currentHour={kstHour(now)} />
              )
            }
          </SourceGate>
        </Card>
        <Card className="flex-[2_1_400px]">
          <CardHead title="요일 × 시간 방문 히트맵" sub="최근 4주 평균 세션 · 칸이 진할수록 많음" />
          <SourceGate result={heatmap} source="PostHog" envName={ENV} now={now}>
            {(cells) => (cells.flat().every((v) => v === 0) ? <Empty>최근 4주 방문 기록이 없어요</Empty> : <Heatmap cells={cells} />)}
          </SourceGate>
        </Card>
      </Row>
    </Section>
  );
}

export async function FunnelSection({ range, now }: { range: Range; now: number }) {
  const [funnel, steps] = await Promise.all([getCoreFunnel(), getCalculatorSteps(range)]);
  return (
    <Section title="핵심 퍼널" sub={`PostHog 인사이트 ${FUNNEL_SHORT_ID} · 계산기 단계 이벤트`}>
      <Row>
        <Card className="flex-[1_1_440px]">
          <CardHead
            title="핵심 퍼널 4단계"
            sub="계산 시작 → 결과 확인 → 카카오 로그인 → 점수 저장 (인사이트 설정 기간)"
            right={
              <a className="text-xs text-blue-700 underline" href={`${POSTHOG_PROJECT_URL}/insights/${FUNNEL_SHORT_ID}`}>
                PostHog에서 열기
              </a>
            }
          />
          <SourceGate result={funnel} source="PostHog" envName={ENV} now={now}>
            {(f) => {
              const first = f.steps[0]?.count ?? 0;
              if (first === 0) return <Empty>퍼널에 들어온 사람이 없어요</Empty>;
              return (
                <div className="flex flex-col gap-3">
                  {f.steps.map((s, i) => {
                    const prev = i > 0 ? f.steps[i - 1].count : s.count;
                    const conv = i > 0 && prev > 0 ? Math.round((s.count / prev) * 100) : 100;
                    return (
                      <div key={s.label} className="flex flex-col gap-1">
                        <div className="flex justify-between gap-2 text-[13px]">
                          <span>{s.label}</span>
                          <span>
                            <b className="tabular-nums">{formatNumber(s.count)}</b> · {i > 0 ? `이전 대비 ${conv}%` : '100%'}
                            {i > 0 && prev - s.count > 0 && <span className="text-orange-700"> (-{formatNumber(prev - s.count)})</span>}
                          </span>
                        </div>
                        <div className="h-6 rounded bg-gray-100">
                          <div className="h-6 rounded" style={{ width: `${(s.count / first) * 100}%`, background: C.blue }} />
                        </div>
                      </div>
                    );
                  })}
                  <p className="text-xs text-gray-600">
                    전체 전환 {Math.round(((f.steps[f.steps.length - 1]?.count ?? 0) / first) * 100)}%
                    {f.lastRefresh ? ` · ${formatKst(f.lastRefresh)} 계산` : ''}
                  </p>
                </div>
              );
            }}
          </SourceGate>
        </Card>
        <Card className="flex-[1_1_440px]">
          <CardHead title="계산기 6단계 이탈" sub={`단계별 도달 세션 수 · ${RANGE_TEXT[range]}`} />
          <SourceGate result={steps} source="PostHog" envName={ENV} now={now}>
            {(list) => {
              if (list[0].value === 0) return <Empty>계산 시작 기록이 없어요</Empty>;
              const drop = biggestDrop(list);
              return (
                <>
                  <VBars items={list} highlightIndex={drop?.index} />
                  {drop && (
                    <Note>
                      가장 많이 빠지는 단계: <b>{list[drop.index].label}</b> ({list[drop.index - 1].label} → {list[drop.index].label} -
                      {Math.round(drop.ratio * 100)}%)
                    </Note>
                  )}
                </>
              );
            }}
          </SourceGate>
        </Card>
      </Row>
    </Section>
  );
}

export async function SourcesSection({ range, now }: { range: Range; now: number }) {
  const [sources, paths] = await Promise.all([getSourcesAndDevices(range), getTopPaths(range)]);
  return (
    <Section title="어디서 · 무엇을 보나" sub={`PostHog 웹 분석 · ${RANGE_TEXT[range]}`}>
      <Row>
        <Card className="flex-[1_1_300px]">
          <CardHead title="유입 경로" sub="세션 기준" />
          <SourceGate result={sources} source="PostHog" envName={ENV} now={now}>
            {(s) => (s.referrers.length === 0 ? <Empty>기록이 없어요</Empty> : <Donut items={s.referrers} label="유입 경로 비율" />)}
          </SourceGate>
        </Card>
        <Card className="flex-[1_1_300px]">
          <CardHead title="기기" sub="세션 기준" />
          <SourceGate result={sources} source="PostHog" envName={ENV} now={now}>
            {(s) => (s.devices.length === 0 ? <Empty>기록이 없어요</Empty> : <Donut items={s.devices} label="기기 비율" />)}
          </SourceGate>
        </Card>
        <Card className="flex-[1_1_380px]">
          <CardHead title="많이 본 화면" sub="조회 수 · 공고 상세는 하나로 묶음" />
          <SourceGate result={paths} source="PostHog" envName={ENV} now={now}>
            {(p) => (p.length === 0 ? <Empty>조회 기록이 없어요</Empty> : <HBars items={p} mono />)}
          </SourceGate>
        </Card>
      </Row>
    </Section>
  );
}

export async function InterestSection({ range, now }: { range: Range; now: number }) {
  const [scores, regions] = await Promise.all([getScoreRanges(range), getRegionInterest(range)]);
  return (
    <Section title="점수대 · 지역 관심도" sub={`커스텀 이벤트 result_viewed · announcement_viewed · ${RANGE_TEXT[range]}`}>
      <Row>
        <Card className="flex-[1_1_440px]">
          <CardHead title="점수대 분포" sub="결과 화면에서 본 점수 (10점 구간 · 고유 세션)" />
          <SourceGate result={scores} source="PostHog" envName={ENV} now={now}>
            {(list) =>
              list.every((s) => s.sessions === 0) ? (
                <Empty>결과 조회 기록이 없어요</Empty>
              ) : (
                <>
                  <VBars items={list.map((s) => ({ label: s.range, value: s.sessions }))} height={170} />
                  <p className="text-xs text-gray-600">
                    결과 조회 {formatNumber(list.reduce((n, s) => n + s.views, 0))}회 (같은 세션의 다시 보기 포함)
                  </p>
                </>
              )
            }
          </SourceGate>
        </Card>
        <Card className="flex-[1_1_440px]">
          <CardHead title="지역별 공고 관심도" sub="지역을 골라 공고 목록을 본 횟수 · 타일 지도" />
          <SourceGate result={regions} source="PostHog" envName={ENV} now={now}>
            {(r) => {
              const ranked = Object.entries(r.byRegion).sort((a, b) => b[1] - a[1]);
              return (
                <div className="flex flex-wrap items-start gap-4">
                  <TileMap byRegion={r.byRegion} />
                  <div className="flex min-w-[150px] flex-1 flex-col gap-2.5">
                    {[
                      ['1위 지역', ranked[0] ? `${ranked[0][0]} ${formatNumber(ranked[0][1])}` : '—'],
                      ['전체(지역 미선택)', formatNumber(r.all)],
                      ['공고 상세 조회', formatNumber(r.details)],
                      ['즐겨찾기 추가', formatNumber(r.favorites)],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-lg bg-gray-100 px-3 py-2.5">
                        <p className="text-xs text-gray-600">{label}</p>
                        <p className="mt-0.5 text-lg font-bold tabular-nums">{value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              );
            }}
          </SourceGate>
        </Card>
      </Row>
    </Section>
  );
}

function PageThumb({ path }: { path: string }) {
  // 시작 화면 종류를 단순한 그림으로 보여준다 (실제 화면 캡처 아님)
  const bar = (w: string, c = '#E0E1E6') => <div className="h-1.5 rounded-sm" style={{ width: w, background: c }} />;
  let body;
  if (path.startsWith('/calculator')) {
    body = (
      <>
        {bar('60%', '#CDCED6')}
        <div className="h-1 rounded-sm bg-gray-200">
          <div className="h-1 w-2/3 rounded-sm" style={{ background: C.blue }} />
        </div>
        <div className="h-5 rounded border border-gray-300" />
        <div className="h-5 rounded border border-gray-300" />
      </>
    );
  } else if (path.startsWith('/result')) {
    body = (
      <>
        {bar('40%', '#CDCED6')}
        <p className="text-lg font-bold leading-none" style={{ color: C.blue }}>
          점수
        </p>
        {bar('90%')}
        {bar('70%')}
      </>
    );
  } else if (path.startsWith('/announcements')) {
    body = Array.from({ length: 4 }, (_, i) => (
      <div key={i} className="flex flex-col gap-0.5 rounded border border-gray-200 p-0.5">
        {bar('80%', '#CDCED6')}
        {bar('50%')}
      </div>
    ));
  } else {
    body = (
      <>
        <div className="h-7 rounded" style={{ background: '#C9DDF7' }} />
        {bar('70%', '#CDCED6')}
        {bar('90%')}
      </>
    );
  }
  return (
    <div className="relative flex h-[150px] items-center justify-center rounded-lg bg-gray-100" aria-hidden="true">
      <div className="flex h-32 w-[72px] flex-col gap-1.5 rounded-[10px] border-2 border-gray-300 bg-white px-1.5 py-2">
        {body}
        <div className="mt-auto h-3.5 rounded" style={{ background: C.blue }} />
      </div>
      <svg width={36} height={36} viewBox="0 0 36 36" className="absolute bottom-2.5 right-2.5">
        <circle cx={18} cy={18} r={17} fill={C.ink} fillOpacity={0.85} />
        <path d="M14 11 L26 18 L14 25 Z" fill="#fff" />
      </svg>
    </div>
  );
}

export async function ReplaySection({ now }: { now: number }) {
  const recordings = await getRecentRecordings();
  return (
    <Section title="세션 리플레이" sub="PostHog · 20% 샘플링 · 누르면 PostHog에서 재생 (PostHog 로그인 필요)">
      <Card>
        <SourceGate result={recordings} source="PostHog" envName={ENV} now={now}>
          {(list) =>
            list.length === 0 ? (
              <Empty>녹화가 없어요 — 20%만 녹화하므로 방문이 적으면 없을 수 있어요</Empty>
            ) : (
              <div className="flex flex-wrap gap-4">
                {list.map((r) => (
                  <a key={r.id} href={r.url} className="flex min-w-0 flex-[1_1_180px] flex-col gap-2 text-gray-900 hover:opacity-90">
                    <PageThumb path={r.path} />
                    <span className="flex justify-between gap-1.5 text-[13px]">
                      <b>{formatKst(r.startTime)}</b>
                      <span className="text-gray-600">{formatSeconds(r.durationSeconds)}</span>
                    </span>
                    <span className="truncate font-mono text-xs text-gray-600">{r.path}</span>
                  </a>
                ))}
              </div>
            )
          }
        </SourceGate>
      </Card>
    </Section>
  );
}

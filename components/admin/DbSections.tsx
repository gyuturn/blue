// 탭 3 · 회원·데이터 섹션 (#240) — 우리 DB. 각 섹션은 <Suspense>로 감싸 따로 불러온다.
import { percentOf, SCORE_MAX } from '@/lib/admin/dbMetrics';
import { getMemberMetrics, getPopularAnnouncements, getScoreMetrics } from '@/lib/admin/dbSource';
import { formatNumber } from '@/lib/admin/format';
import { Card, CardHead, Empty, Kpi, Row, Section, SourceGate } from './ui';
import { C, HBars, VBars } from './charts';

const score = (n: number | null) => (n === null ? '—' : `${n.toFixed(1)}점`);

export async function MembersSection({ now }: { now: number }) {
  const members = await getMemberMetrics();
  return (
    <Section title="회원 · 전환" sub="DB users · subscription_scores · favorites · 한국 시간 기준">
      <SourceGate result={members} source="DB" now={now}>
        {(m) => {
          const steps = [
            { label: '가입', value: m.total },
            { label: '점수 저장', value: m.scored },
            { label: '찜 1개 이상', value: m.favorited },
          ];
          return (
            <div className="flex flex-col gap-3.5">
              <Row>
                <Kpi label="총 가입자" value={formatNumber(m.total)} sub="탈퇴한 회원 제외" />
                <Kpi label="오늘 신규 가입" value={formatNumber(m.newToday)} sub="오늘 0시부터" />
                <Kpi label="오늘 로그인" value={formatNumber(m.loginToday)} sub="마지막 로그인이 오늘" />
                <Kpi label="최근 7일 로그인" value={formatNumber(m.loginWeek)} sub="오늘 포함 7일" />
              </Row>
              <Card>
                <CardHead title="가입 → 점수 저장 → 찜" sub="전체 기간 유저 수 · 비율은 모두 가입자 대비" />
                {m.total === 0 ? (
                  <Empty>아직 가입한 회원이 없어요</Empty>
                ) : (
                  steps.map((s) => {
                    const pct = percentOf(s.value, m.total) ?? 0;
                    return (
                      <div key={s.label} className="flex flex-col gap-1">
                        <div className="flex justify-between gap-2 text-[13px]">
                          <span>{s.label}</span>
                          <span>
                            <b className="tabular-nums">{formatNumber(s.value)}</b>명 · {Math.round(pct)}%
                          </span>
                        </div>
                        <div className="h-6 rounded bg-gray-100">
                          <div className="h-6 rounded" style={{ width: `${pct}%`, background: C.blue }} />
                        </div>
                      </div>
                    );
                  })
                )}
              </Card>
            </div>
          );
        }}
      </SourceGate>
    </Section>
  );
}

export async function ScoresSection({ now }: { now: number }) {
  const scores = await getScoreMetrics();
  return (
    <Section title="청약 가점 분포" sub="DB subscription_scores · 유저마다 가장 최근에 저장한 점수 1건 기준 (만점을 넘는 비정상 값 제외)">
      <SourceGate result={scores} source="DB" now={now}>
        {(s) => {
          if (!s.averages) {
            return (
              <Card>
                <Empty>아직 저장된 점수가 없어요</Empty>
              </Card>
            );
          }
          const parts = [
            { label: '무주택 기간', value: s.averages.housing, max: SCORE_MAX.housing },
            { label: '부양가족', value: s.averages.dependent, max: SCORE_MAX.dependent },
            { label: '청약통장', value: s.averages.subscription, max: SCORE_MAX.subscription },
          ];
          return (
            <Row>
              <Card className="flex-[1_1_360px]">
                <CardHead title="총점 구간별 인원" sub={`${formatNumber(s.users)}명 · 평균 ${score(s.average)} · 중앙값 ${score(s.median)}`} />
                <VBars items={s.buckets} />
              </Card>
              <Card className="flex-[1_1_300px]">
                <CardHead title="세부 항목 평균" sub="막대는 항목별 만점 대비" />
                {parts.map((p) => (
                  <div key={p.label} className="flex flex-col gap-1">
                    <div className="flex justify-between gap-2 text-[13px]">
                      <span>{p.label}</span>
                      <span>
                        <b className="tabular-nums">{score(p.value)}</b> / {p.max}점
                      </span>
                    </div>
                    <div className="h-3.5 rounded bg-gray-100">
                      <div className="h-3.5 rounded" style={{ width: `${(p.value / p.max) * 100}%`, background: C.blue }} />
                    </div>
                  </div>
                ))}
              </Card>
              <Card className="flex-[1_1_300px]">
                <CardHead title="등급별 인원" sub="점수를 저장할 때 매겨진 등급" />
                <HBars items={s.tiers} />
              </Card>
            </Row>
          );
        }}
      </SourceGate>
    </Section>
  );
}

export async function PopularSection({ now }: { now: number }) {
  const popular = await getPopularAnnouncements();
  return (
    <Section title="인기 공고 TOP 10" sub="DB favorites · 찜 많은 순 (전체 기간)">
      <Card>
        <SourceGate result={popular} source="DB" now={now}>
          {(list) =>
            list.length === 0 ? (
              <Empty>아직 찜한 공고가 없어요</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th scope="col" style={{ width: '16%' }}>순위</th>
                      <th scope="col" style={{ width: '46%' }}>공고</th>
                      <th scope="col" style={{ width: '20%' }}>지역</th>
                      <th scope="col" style={{ width: '18%' }}>찜 수</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((a, i) => (
                      <tr key={a.houseManageNo}>
                        <td className="tabular-nums text-gray-600">{i + 1}</td>
                        <td>
                          <b>{a.complexName}</b>
                          <span className="block font-mono text-xs text-gray-600">{a.houseManageNo}</span>
                        </td>
                        <td>{a.region || '—'}</td>
                        <td className="font-bold tabular-nums">{formatNumber(a.count)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          }
        </SourceGate>
      </Card>
    </Section>
  );
}

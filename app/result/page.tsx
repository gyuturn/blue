'use client';

import { getFirstIncompleteStep } from '@/lib/calculatorSteps';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Suspense } from 'react';
import Disclaimer from '@/components/Disclaimer';
import { calcHomelessStartDate, calculateTotalScore, calculateSpecialSupply, formatMonthsAsPeriod, getRecognizedSubscriptionMonths, calculateSubscriptionBreakdown } from '@/lib/calculator';
import { useCountUp } from '@/hooks/useCountUp';
import Tooltip from '@/components/Tooltip';
import { TERM_MAP } from '@/lib/terms';
import {
  isEligibilityInput,
  refreshInput,
  scorePostBody,
} from '@/lib/scoreStorage';
import { saveScoreToAccount } from '@/lib/scoreSync';
import { checkDeposit } from '@/lib/subscriptionRules';
import { track, trackResultViewed } from '@/lib/analytics';
import type { EligibilityInput, ScoreResult, SpecialSupplyEligibility, StoredScoreData } from '@/types';
import type { SessionUser } from '@/types/auth';

function ResultContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [sessionUser, setSessionUser] = useState<SessionUser | null | undefined>(undefined);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'expired' | 'failed'>('idle');
  // "다시 시도"를 누를 때마다 올려 저장 effect를 다시 실행한다
  const [saveAttempt, setSaveAttempt] = useState(0);
  // 홈의 "결과 다시 보기"로 들어온 경우 새 계산이 아니므로 다시 저장하지 않는다
  const fromSaved = searchParams.get('from') === 'saved';

  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((user: SessionUser | null) => setSessionUser(user))
      .catch(() => setSessionUser(null));
  }, []);

  const data = useMemo(() => {
    const dataParam = searchParams.get('data');
    if (!dataParam) return null;
    try {
      const parsed: EligibilityInput = refreshInput(JSON.parse(dataParam));
      // 필수 정보가 빠졌거나 어긋난 결과는 안내만 하고 저장하지 않는다 (#250)
      const complete = isEligibilityInput(parsed) && getFirstIncompleteStep(parsed) === null;
      return {
        input: parsed,
        complete,
        scoreResult: calculateTotalScore(parsed),
        specialSupply: calculateSpecialSupply(parsed),
      };
    } catch {
      return null;
    }
  }, [searchParams]);

  useEffect(() => {
    if (!data) {
      router.push('/calculator');
      return;
    }
    // 공고 화면이 계정에 저장된 점수보다 이 값을 먼저 쓰므로, 불완전한 결과로 덮어쓰지 않는다
    if (!data.complete) return;
    const scoreData: StoredScoreData = {
      input: data.input,
      result: data.scoreResult,
      specialSupply: data.specialSupply,
      savedAt: Date.now(),
    };
    try {
      sessionStorage.setItem('scoreData', JSON.stringify(scoreData));
    } catch {}
  }, [data, router]);

  // 결과 확인 (#167) — 같은 결과(data 파라미터)에 대해 한 번만, 점수는 10점 구간으로만 보낸다
  const viewedDataRef = useRef<string | null>(null);
  useEffect(() => {
    if (!data) return;
    const key = searchParams.get('data');
    if (viewedDataRef.current === key) return;
    viewedDataRef.current = key;
    trackResultViewed(data.scoreResult.totalScore);
  }, [data, searchParams]);

  // 화면에 들어온 뒤 로그인이 만료됐으면 저장하지 못했다고 알려 다시 로그인하게 한다
  const sessionExpired = sessionUser === null && !!data && !fromSaved && data.complete;

  useEffect(() => {
    if (!data || fromSaved || !data.complete || sessionUser === undefined || sessionUser === null) return;
    let cancelled = false;
    saveScoreToAccount(scorePostBody(data.input)).then((outcome) => {
      if (cancelled) return;
      setSaveStatus(outcome);
      if (outcome === 'saved') track('score_saved');
    });
    return () => {
      cancelled = true;
    };
  }, [data, fromSaved, sessionUser, saveAttempt]);

  if (!data) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-gray-500 text-sm">계산 중...</p>
        </div>
      </div>
    );
  }

  return (
    <ResultView
      data={data}
      showAccountSaved={!!sessionUser && saveStatus === 'saved'}
      saveError={
        sessionExpired
          ? 'expired'
          : !sessionUser
            ? null
            : saveStatus === 'expired' || saveStatus === 'failed'
              ? saveStatus
              : null
      }
      retrying={!!sessionUser && saveStatus === 'saving' && saveAttempt > 0}
      onRetrySave={() => {
        setSaveStatus('saving');
        setSaveAttempt((n) => n + 1);
      }}
      onRecalculate={() => router.push('/calculator')}
      onAnnouncements={() => router.push('/announcements')}
    />
  );
}

const TIER_LABEL: Record<ScoreResult['tier'], string> = {
  S: 'S등급 · 최상위',
  A: 'A등급 · 높은 편',
  B: 'B등급 · 보통',
  C: 'C등급 · 쌓아가는 중',
};

function homelessReason(input: EligibilityInput): string {
  if (!input.isHomeless) return '집이 있어서 0점이에요';
  if (!input.birthDate) return '태어난 해와 달을 입력하지 않았어요';
  if (!calcHomelessStartDate(input.birthDate, input.isMarried, input.marriageDate)) {
    return input.isMarried && !input.marriageDate
      ? '혼인신고 날짜가 없어 기간을 셀 수 없었어요'
      : '만 30세 전이고 결혼 전이라 아직 기간이 쌓이지 않았어요';
  }
  return `집 없이 지낸 기간 약 ${Math.floor(input.homelessYears)}년`;
}

function subscriptionReason(input: EligibilityInput): string {
  const b = calculateSubscriptionBreakdown(input);
  const spouseNote = b.spouse > 0 ? ` · 배우자 통장 ${b.spouse}점 포함` : '';
  if (input.hasSubscriptionAccount === false) return '청약통장이 없어서 0점이에요';
  if (!input.subscriptionStartDate) return `가입일을 입력하지 않았어요${spouseNote}`;
  const [y, m] = input.subscriptionStartDate.split('-').map(Number);
  const r = getRecognizedSubscriptionMonths(input.subscriptionStartDate, input.birthDate);
  if (!y || !m || r === null) return `가입일을 확인하지 못했어요${spouseNote}`;
  const base = `${y}년 ${m}월에 가입 (가입 ${formatMonthsAsPeriod(r.elapsed)})`;
  const own = r.capped ? `${base} → 점수에는 ${formatMonthsAsPeriod(r.recognized)}만 인정` : base;
  return b.spouse > 0 ? `${own} · 본인 ${b.own}점 + 배우자 통장 ${b.spouse}점 = ${b.total}점 (최대 17점)` : own;
}

const SPOUSE_NOTE =
  '배우자 통장 점수는 민간 아파트 가점제 기준이에요. 혼인신고한 배우자의 통장이 유지 중이고 그 통장으로 당첨된 적이 없어야 해요';

const MINOR_CAP_NOTE =
  '미성년자일 때 가입한 기간은 최대 5년(2024년 전 기간은 최대 2년)까지만 점수에 인정돼요. 19세 생일이 있는 달까지 미성년으로 계산했어요';

const OWNER_NOTE = '집이 없는 세대만 신청할 수 있어요';
const NO_ACCOUNT_NOTE = '청약통장이 있어야 신청할 수 있어요';

function marriageDescription(input: EligibilityInput, eligible: boolean): string {
  if (!input.isHomeless) return OWNER_NOTE;
  if (input.hasSubscriptionAccount === false) return NO_ACCOUNT_NOTE;
  if (!input.isMarried) return '결혼 7년 이내 부부가 대상이에요';
  if (!input.marriageDate) return '혼인신고 날짜를 입력하지 않았어요';
  const [y, m] = input.marriageDate.split('-').map(Number);
  const diffMs = new Date().getTime() - new Date(y, m - 1, 1).getTime();
  const totalMonths = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24 * 30.44)));
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  const label = years > 0 ? `결혼 ${years}년${months > 0 ? ` ${months}개월` : ''}` : `결혼 ${months}개월`;
  return eligible ? `${label} · 7년 이내예요` : `${label} · 7년이 지났어요`;
}

function ResultView({
  data,
  showAccountSaved,
  saveError,
  retrying,
  onRetrySave,
  onRecalculate,
  onAnnouncements,
}: {
  data: { complete: boolean; input: EligibilityInput; scoreResult: ScoreResult; specialSupply: SpecialSupplyEligibility };
  showAccountSaved: boolean;
  saveError: 'expired' | 'failed' | null;
  retrying: boolean;
  onRetrySave: () => void;
  onRecalculate: () => void;
  onAnnouncements: () => void;
}) {
  const { scoreResult, specialSupply, input } = data;
  const displayScore = useCountUp(scoreResult.totalScore);

  const spouseBonus = calculateSubscriptionBreakdown(input).spouse;
  const subscriptionCapped = !!getRecognizedSubscriptionMonths(input.subscriptionStartDate, input.birthDate)?.capped;

  const scoreItems = [
    {
      key: 'homeless',
      label: <Tooltip term={TERM_MAP.mujiutaekGigan.term} definition={TERM_MAP.mujiutaekGigan.shortDef}>무주택 기간</Tooltip>,
      score: scoreResult.homelessScore,
      maxScore: 32,
      reason: homelessReason(input),
      tip: '집 없이 지낸 기간이 1년 늘 때마다 2점씩 올라요',
    },
    {
      key: 'dependents',
      label: <Tooltip term={TERM_MAP.buyangGajok.term} definition={TERM_MAP.buyangGajok.shortDef}>부양가족</Tooltip>,
      score: scoreResult.dependentsScore,
      maxScore: 35,
      reason: `함께 사는 가족 ${input.dependentsCount}명${input.dependentsCount >= 6 ? ' 이상' : ''}`,
      tip: '가족 1명마다 5점이에요 (6명 이상이면 만점)',
    },
    {
      key: 'subscription',
      label: <Tooltip term={TERM_MAP.tongjanG.term} definition={TERM_MAP.tongjanG.shortDef}>청약통장 가입 기간</Tooltip>,
      score: scoreResult.subscriptionScore,
      maxScore: 17,
      reason: subscriptionReason(input),
      tip: [
        subscriptionCapped
          ? MINOR_CAP_NOTE
          : input.hasSubscriptionAccount === false
          ? '통장을 만들면 그날부터 가입 기간이 쌓여요'
          : '통장을 오래 유지할수록 점수가 올라요',
        spouseBonus > 0 ? SPOUSE_NOTE : '',
      ]
        .filter(Boolean)
        .join(' · '),
      forceTip: spouseBonus > 0,
    },
  ];

  const specialItems = [
    {
      key: 'newlyWed',
      label: <Tooltip term={TERM_MAP.sinholBubu.term} definition={TERM_MAP.sinholBubu.shortDef}>신혼부부 특별공급</Tooltip>,
      eligible: specialSupply.newlyWed,
      description: marriageDescription(input, specialSupply.newlyWed),
    },
    {
      key: 'firstHome',
      label: <Tooltip term={TERM_MAP.saengaeCheot.term} definition={TERM_MAP.saengaeCheot.shortDef}>생애최초 특별공급</Tooltip>,
      eligible: specialSupply.firstHome,
      description: !input.isHomeless
        ? OWNER_NOTE
        : input.hasSubscriptionAccount === false
        ? NO_ACCOUNT_NOTE
        : '집을 가져본 적이 없고 청약통장에 12번 이상 냈다면 확인해 볼 수 있어요 (소득 등 다른 조건도 있어요)',
    },
    {
      key: 'multiChild',
      label: <Tooltip term={TERM_MAP.daJanyeo.term} definition={TERM_MAP.daJanyeo.shortDef}>다자녀 특별공급</Tooltip>,
      eligible: specialSupply.multiChild,
      description: !input.isHomeless
        ? OWNER_NOTE
        : input.hasSubscriptionAccount === false
        ? NO_ACCOUNT_NOTE
        : `만 19세 미만 자녀 ${input.childrenCount ?? 0}명 · 3명 이상이 대상이에요`,
    },
  ];

  return (
    // ph-no-capture: 세션 녹화에서 결과 화면 전체를 제외한다 (정확한 점수·생년·혼인 기간 텍스트 보호, #167)
    <main className="ph-no-capture min-h-screen bg-white">
      <div className="max-w-md mx-auto px-5 pt-4">
        <button
          onClick={onRecalculate}
          className="pressable -ml-2 flex items-center gap-1 rounded-full px-2 py-2 text-sm text-gray-500 hover:bg-gray-100"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          다시 계산하기
        </button>

        <section className="pt-6 pb-8">
          <p className="text-lg font-semibold text-gray-700">내 청약 가점은</p>
          <p className="mt-1 flex items-baseline gap-1 text-gray-900" aria-label={`${scoreResult.totalScore}점, 84점 만점`}>
            <span className="text-7xl font-bold tracking-tight tabular-nums text-blue-600">{displayScore}</span>
            <span className="text-2xl font-bold">점</span>
            <span className="ml-2 text-base text-gray-400">/ 84점</span>
          </p>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-gray-100">
            <div
              className="h-full rounded-full bg-blue-600 transition-[width] duration-700 ease-out"
              style={{ width: `${(displayScore / 84) * 100}%` }}
            />
          </div>
          <p className="mt-4">
            <span className="inline-block rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-700">
              {TIER_LABEL[scoreResult.tier]}
            </span>
          </p>
          <p className="mt-3 text-[15px] leading-relaxed text-gray-600">{scoreResult.positioning}</p>
        </section>

        {!data.complete && (
          <div className="mb-6 rounded-2xl bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-800">
            빠졌거나 확인이 필요한 정보가 있어서 점수가 정확하지 않을 수 있어요.{' '}
            <button onClick={onRecalculate} className="font-semibold underline">
              다시 계산하기
            </button>
          </div>
        )}
        {showAccountSaved && (
          <div className="mb-6 flex items-center gap-2 rounded-2xl bg-gray-50 px-4 py-3">
            <svg className="w-4 h-4 flex-shrink-0 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            <span className="text-sm text-gray-700">내 계정에 저장했어요</span>
          </div>
        )}
        {(saveError || retrying) && (
          <div className="mb-6 flex items-center gap-3 rounded-2xl bg-gray-50 px-4 py-3">
            <span className="text-sm text-gray-700">
              {saveError === 'expired'
                ? '로그인이 만료돼 계정에 저장하지 못했어요.'
                : '계정에 저장하지 못했어요.'}
            </span>
            {saveError === 'expired' ? (
              <a
                href="/api/auth/kakao"
                className="ml-auto whitespace-nowrap text-sm font-semibold text-blue-600 hover:underline"
              >
                다시 로그인
              </a>
            ) : (
              <button
                onClick={onRetrySave}
                disabled={retrying}
                className="ml-auto whitespace-nowrap text-sm font-semibold text-blue-600 hover:underline disabled:text-gray-400 disabled:no-underline"
              >
                {retrying ? '저장 중…' : '다시 시도'}
              </button>
            )}
          </div>
        )}

        <section className="border-t border-gray-100 py-8">
          <h2 className="text-lg font-bold text-gray-900">이렇게 계산됐어요</h2>
          <ul className="mt-5 space-y-6">
            {scoreItems.map((item) => (
              <li key={item.key}>
                <div className="flex items-baseline justify-between">
                  <span className="text-[15px] font-semibold text-gray-800">{item.label}</span>
                  <span className="text-[15px] font-bold text-gray-900 tabular-nums">
                    {item.score}
                    <span className="font-normal text-gray-400">/{item.maxScore}</span>
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-[width] duration-700"
                    style={{ width: `${(item.score / item.maxScore) * 100}%` }}
                  />
                </div>
                <p className="mt-2 text-sm text-gray-600">{item.reason}</p>
                {(item.score < item.maxScore || ('forceTip' in item && item.forceTip)) && <p className="mt-0.5 text-xs text-gray-400">{item.tip}</p>}
              </li>
            ))}
          </ul>
        </section>

        {input.hasSubscriptionAccount !== false && <DepositSection region={input.region} balance={input.subscriptionBalance} />}

        <section className="border-t border-gray-100 py-8">
          <h2 className="text-lg font-bold text-gray-900">특별공급도 확인해 보세요</h2>
          <p className="mt-1 text-sm text-gray-500">
            <Tooltip term={TERM_MAP.teukbyeol.term} definition={TERM_MAP.teukbyeol.shortDef}>특별공급</Tooltip>은
            일반 청약과 따로 정해진 물량이에요.
          </p>
          <ul className="mt-5 space-y-3">
            {specialItems.map((item) => (
              <li
                key={item.key}
                className={`flex items-start justify-between gap-3 rounded-2xl px-4 py-4 ${
                  item.eligible ? 'bg-blue-50' : 'bg-gray-50'
                }`}
              >
                <div>
                  <p className={`text-[15px] font-semibold ${item.eligible ? 'text-gray-900' : 'text-gray-600'}`}>
                    {item.label}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500">{item.description}</p>
                </div>
                <span
                  className={`flex-shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                    item.eligible ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-500'
                  }`}
                >
                  {item.eligible ? '가능해 보여요' : '해당 안 돼요'}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-gray-400">정확한 자격은 공고문과 청약홈에서 꼭 확인하세요.</p>
        </section>

        <Disclaimer />
        <div className="h-44" />
      </div>

      <div className="material-bottom fixed inset-x-0 bottom-(--tab-bar-height) z-20 pt-3">
        <div className="max-w-md mx-auto px-5 pb-3">
          <button
            onClick={onAnnouncements}
            className="w-full rounded-2xl bg-blue-600 py-4 text-base font-semibold text-white pressable hover:bg-blue-700"
          >
            내 점수로 청약 공고 보기
          </button>
        </div>
      </div>
    </main>
  );
}

function DepositSection({ region, balance }: { region: string; balance: number }) {
  const rows = checkDeposit(region, balance);
  return (
    <section className="border-t border-gray-100 py-8">
      <h2 className="text-lg font-bold text-gray-900">민간 아파트 1순위 예치금</h2>
      <p className="mt-1 text-sm text-gray-500">
        점수와는 별개예요. 민간 아파트 1순위가 되려면 통장에 이 금액 이상이 있어야 해요. 아파트 위치가 아니라 내
        주소지 기준이에요.
      </p>
      {rows ? (
        <>
          <ul className="mt-5 space-y-2">
            {rows.map((row) => (
              <li
                key={row.label}
                className={`flex items-center justify-between gap-3 rounded-2xl px-4 py-3.5 ${
                  row.ok ? 'bg-blue-50' : 'bg-gray-50'
                }`}
              >
                <div>
                  <p className={`text-[15px] font-semibold ${row.ok ? 'text-gray-900' : 'text-gray-600'}`}>{row.label}</p>
                  <p className="mt-0.5 text-xs text-gray-500">{row.required.toLocaleString('ko-KR')}만 원 이상</p>
                </div>
                <span
                  className={`flex-shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                    row.ok ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-500'
                  }`}
                >
                  {row.ok ? '채웠어요' : `${row.shortfall.toLocaleString('ko-KR')}만 원 부족`}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-gray-400">
            내 통장 {balance.toLocaleString('ko-KR')}만 원 기준 · 가입기간 등 다른 1순위 조건과 정확한 기준은 공고문과
            청약홈에서 확인하세요.
          </p>
        </>
      ) : (
        <p className="mt-5 rounded-2xl bg-gray-50 px-4 py-4 text-sm text-gray-600">
          {!region && !(balance > 0) ? '사는 곳과 통장에 모인 돈을' : !region ? '사는 곳을' : '통장에 모인 돈을'} 입력하면 면적별로 1순위가 되는지 알려드려요.
        </p>
      )}
    </section>
  );
}

export default function ResultPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-screen">
          <div className="text-center">
            <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-gray-500 text-sm">로딩 중...</p>
          </div>
        </div>
      }
    >
      <ResultContent />
    </Suspense>
  );
}

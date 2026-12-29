'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import StepIndicator from '@/components/StepIndicator';
import Disclaimer from '@/components/Disclaimer';
import {
  calcHomelessStartDate,
  calcHomelessYearsFromPolicy,
  calculateTotalScore,
  formatMonthsAsPeriod,
  calculateSpouseBonus,
  getRecognizedSubscriptionMonths,
  getSubscriptionMonths,
  startDateFromMonths,
} from '@/lib/calculator';
import {
  EXPLICIT_FIELDS,
  canShowSubscriptionScore,
  getFirstIncompleteStep,
  getMissingField,
  getScoreSoFar,
  kstMonth,
  type ExplicitField,
} from '@/lib/calculatorSteps';
import { answeredFromSnapshot } from '@/lib/calculatorPrefill';
import { isEligibilityInput, refreshInput, resultUrl } from '@/lib/scoreStorage';
import { getFirstPriorityPaymentHint } from '@/lib/subscriptionRules';
import type { EligibilityInput } from '@/types';
import { CALCULATOR_STEP_IDS, track } from '@/lib/analytics';

const REGIONS = [
  '서울특별시',
  '부산광역시',
  '대구광역시',
  '인천광역시',
  '광주광역시',
  '대전광역시',
  '울산광역시',
  '세종특별자치시',
  '경기도',
  '강원특별자치도',
  '충청북도',
  '충청남도',
  '전북특별자치도',
  '전라남도',
  '경상북도',
  '경상남도',
  '제주특별자치도',
];

const STEP_LABELS = ['집', '결혼', '가족', '청약통장', '사는 곳', '자녀'];

const TOTAL_STEPS = STEP_LABELS.length;
// 분석 이벤트용 단계 식별자 — STEP_LABELS와 같은 순서 (#167)
const STEP_IDS = CALCULATOR_STEP_IDS;

const defaultInput: EligibilityInput = {
  isHomeless: true,
  birthDate: '',
  homelessYears: 0,
  dependentsCount: 0,
  hasSubscriptionAccount: true,
  subscriptionStartDate: '',
  subscriptionPaymentCount: 0,
  subscriptionBalance: 0,
  region: '',
  isMarried: false,
  marriageDate: '',
  childrenCount: 0,
  hasRecentChild: false,
};

// 지난 입력값 — 이 탭에서 방금 계산한 값 먼저, 없으면 계정의 최근 기록 (#252)
async function loadSavedInput(): Promise<EligibilityInput | null> {
  try {
    const stored = JSON.parse(sessionStorage.getItem('scoreData') ?? 'null');
    if (isEligibilityInput(stored?.input)) return refreshInput(stored.input);
  } catch {}
  try {
    const res = await fetch('/api/scores/latest');
    if (res.status !== 200) return null;
    const latest = await res.json();
    return isEligibilityInput(latest?.inputSnapshot) ? refreshInput(latest.inputSnapshot) : null;
  } catch {
    return null; // 못 불러오면 빈 계산기로 시작한다
  }
}

type OnChange = <K extends keyof EligibilityInput>(key: K, value: EligibilityInput[K]) => void;

export default function CalculatorPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  // 단계 전환 방향 — 이전으로 갈 때는 반대쪽에서 들어온다 (#242)
  const [goingBack, setGoingBack] = useState(false);
  const [input, setInput] = useState<EligibilityInput>(defaultInput);
  // 기본값이 있는 항목은 사용자가 직접 골라야 답한 것으로 본다 (#250)
  const [answered, setAnswered] = useState<ReadonlySet<ExplicitField>>(new Set());
  // 필수 항목을 비운 채 '다음'을 누른 단계 — 채우면 안내가 바로 사라진다 (#248)
  const [attemptedStep, setAttemptedStep] = useState<number | null>(null);
  // 입력값은 화면 상태에만 둔다 — 공용 기기에 개인 입력값을 남기지 않는다 (#185)

  const missing = getMissingField(STEP_IDS[step - 1], input, answered);
  const showMissing = missing !== null && attemptedStep === step;
  const score = useMemo(() => calculateTotalScore(input), [input]);

  // 계산기 진입 1회 (#167) — StrictMode 이중 실행에도 한 번만
  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    track('calculator_started');
  }, []);

  // 지난 답을 불러와 채운다. 불러오는 사이 답을 시작했으면 덮어쓰지 않는다 (#252)
  const touchedRef = useRef(false);
  const [prefilled, setPrefilled] = useState(false);
  useEffect(() => {
    let cancelled = false;
    loadSavedInput().then((saved) => {
      if (cancelled || touchedRef.current || !saved) return;
      setInput(saved);
      setAnswered(answeredFromSnapshot(saved));
      setAttemptedStep(null);
      setPrefilled(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleStartOver = () => {
    touchedRef.current = true;
    setInput(defaultInput);
    setAnswered(new Set());
    setAttemptedStep(null);
    setPrefilled(false);
    setGoingBack(false);
    setStep(1);
    window.scrollTo({ top: 0 });
    // 누른 버튼이 사라지므로 초점을 질문으로 옮긴다
    document.getElementById('question-title')?.focus({ preventScroll: true });
  };

  // 단계가 바뀌면 새 질문으로 초점을 옮겨 스크린리더가 질문을 읽게 한다 (첫 진입은 제외)
  const stepChangedRef = useRef(false);
  useEffect(() => {
    if (!stepChangedRef.current) {
      stepChangedRef.current = true;
      return;
    }
    document.getElementById('question-title')?.focus({ preventScroll: true });
  }, [step]);

  const updateInput: OnChange = (key, value) => {
    touchedRef.current = true;
    const explicit = EXPLICIT_FIELDS.find((f) => f === key);
    if (explicit) {
      setAnswered((prev) => {
        const next = new Set(prev).add(explicit);
        // 자녀가 없으면 최근 출산은 묻지 않으므로 앞서 고른 답도 지운다
        if (key === 'childrenCount' && value === 0) next.delete('hasRecentChild');
        // 결혼 답이 바뀌면 배우자 때문에 가족 수가 달라지므로 다시 묻는다
        if (key === 'isMarried' && value !== input.isMarried) next.delete('dependentsCount');
        return next;
      });
    }
    setInput((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'childrenCount' && value === 0) next.hasRecentChild = false;
      if (key === 'isMarried' && value !== prev.isMarried) next.dependentsCount = 0;
      if (key === 'birthDate' || key === 'isMarried' || key === 'marriageDate') {
        next.homelessYears = calcHomelessYearsFromPolicy(
          next.birthDate,
          next.isMarried,
          next.marriageDate,
        );
      }
      return next;
    });
  };

  const handleNext = () => {
    if (missing) {
      setAttemptedStep(step);
      const field = document.getElementById(missing.fieldId);
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: 'center' });
      return;
    }
    // 앞 단계 답이 바뀌어 뒤늦게 어긋난 값이 있으면 그 단계로 돌려보낸다
    const incompleteStep = step === TOTAL_STEPS ? getFirstIncompleteStep(input, answered) : null;
    if (incompleteStep !== null) {
      setAttemptedStep(incompleteStep);
      setGoingBack(true);
      setStep(incompleteStep);
      window.scrollTo({ top: 0 });
      return;
    }
    setAttemptedStep(null);
    const stepId = STEP_IDS[step - 1];
    if (stepId) track('calculator_step_completed', { step: stepId });
    if (step < TOTAL_STEPS) {
      setGoingBack(false);
      setStep(step + 1); // 빠르게 두 번 눌러도 한 단계만 넘어간다
      window.scrollTo({ top: 0 });
    } else {
      router.push(resultUrl(input));
    }
  };

  const handleBack = () => {
    if (step > 1) {
      setGoingBack(true);
      setStep((s) => s - 1);
      window.scrollTo({ top: 0 });
    } else {
      router.push('/');
    }
  };

  // 점수에 들어가는 항목만 단계별로 더해 "지금까지"를 보여준다
  const scoreSoFar = getScoreSoFar(step, score, input, answered);

  return (
    <main className="min-h-screen bg-white">
      <div className="max-w-md mx-auto px-5">
        <div className="edge-fade sticky top-14 z-10 bg-white pt-3 pb-4">
          <div className="flex items-center gap-3">
            <button
              onClick={handleBack}
              aria-label={step > 1 ? '이전 질문' : '홈으로'}
              className="-ml-2 p-2 rounded-full pressable text-gray-600 hover:bg-gray-100"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <StepIndicator currentStep={step} totalSteps={TOTAL_STEPS} />
          </div>
        </div>

        <div
          key={step}
          className="animate-fade-slide-in pb-6"
          style={{ '--slide-from': goingBack ? '-20px' : '20px' } as CSSProperties}
        >
          {step === 1 && prefilled && (
            <div className="mb-6 flex items-center justify-between gap-3 rounded-2xl bg-blue-50 px-4 py-3">
              <p role="status" className="text-sm leading-relaxed text-blue-800">
                지난번에 입력한 답을 불러왔어요. 바뀐 것만 고치면 돼요.
              </p>
              <button
                type="button"
                onClick={handleStartOver}
                className="pressable flex-shrink-0 rounded-full bg-white px-3.5 py-2 text-sm font-semibold text-blue-700"
              >
                새로 입력
              </button>
            </div>
          )}
          {step === 1 && (
            <HomeStep
              answered={answered.has('isHomeless')}
              isHomeless={input.isHomeless}
              birthDate={input.birthDate}
              isMarried={input.isMarried}
              marriageDate={input.marriageDate}
              homelessYears={input.homelessYears}
              homelessScore={score.homelessScore}
              onChange={updateInput}
            />
          )}
          {step === 2 && (
            <MarriageStep
              answered={answered.has('isMarried')}
              isHomeless={input.isHomeless}
              isMarried={input.isMarried}
              marriageDate={input.marriageDate}
              onChange={updateInput}
            />
          )}
          {step === 3 && (
            <FamilyStep
              answered={answered.has('dependentsCount')}
              isMarried={input.isMarried}
              dependentsCount={input.dependentsCount}
              dependentsScore={score.dependentsScore}
              onChange={updateInput}
            />
          )}
          {step === 4 && (
            <AccountStep
              hasAccount={answered.has('hasSubscriptionAccount') ? input.hasSubscriptionAccount !== false : null}
              subscriptionStartDate={input.subscriptionStartDate}
              subscriptionPaymentCount={input.subscriptionPaymentCount}
              subscriptionBalance={input.subscriptionBalance}
              monthlyPayment={input.monthlyPayment ?? 0}
              subscriptionScore={canShowSubscriptionScore(input, answered) ? score.subscriptionScore : null}
              region={input.region}
              birthDate={input.birthDate}
              isMarried={input.isMarried}
              spouseSubscriptionStartDate={input.spouseSubscriptionStartDate ?? ''}
              onChange={updateInput}
            />
          )}
          {step === 5 && <RegionStep region={input.region} onChange={updateInput} />}
          {step === 6 && (
            <ChildrenStep
              answered={answered.has('childrenCount')}
              recentAnswered={answered.has('hasRecentChild')}
              childrenCount={input.childrenCount}
              hasRecentChild={input.hasRecentChild}
              onChange={updateInput}
            />
          )}
        </div>

        <Disclaimer />
        <div className="h-44" />
      </div>

      <div className="material-bottom fixed inset-x-0 bottom-0 z-20 pt-3">
        <div className="max-w-md mx-auto px-5 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <p className="text-center text-sm font-medium text-gray-600 mb-2" aria-live="polite">
            {step <= 4 ? (
              <>
                지금까지 예상 <span className="font-bold text-blue-700 tabular-nums">{scoreSoFar}점</span>
                <span> / 84점</span>
              </>
            ) : step === 5 ? (
              '점수에는 안 들어가요 · 1순위 예치금·특별공급 확인용'
            ) : (
              '이 질문은 점수와 상관없어요 · 특별공급 확인용'
            )}
          </p>
          <p role="alert" className={showMissing ? 'text-center text-sm font-semibold text-amber-800 mb-2' : 'sr-only'}>
            {showMissing ? missing.message : ''}
          </p>
          <button
            onClick={handleNext}
            className={`w-full py-4 rounded-2xl pressable text-base font-semibold ${
              missing ? 'bg-gray-200 text-gray-600' : 'bg-blue-600 hover:bg-blue-700 text-white'
            }`}
          >
            {step === TOTAL_STEPS ? '내 점수 보기' : '다음'}
          </button>
        </div>
      </div>
    </main>
  );
}

function Question({ title, description }: { title: ReactNode; description?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1
        id="question-title"
        tabIndex={-1}
        className="text-[26px] leading-snug tracking-[-0.02em] font-bold text-gray-900 whitespace-pre-line focus:outline-none"
      >
        {title}
      </h1>
      {description && <p className="text-[15px] text-gray-500 mt-2 leading-relaxed">{description}</p>}
    </div>
  );
}

function WhyAsk({ children }: { children: ReactNode }) {
  return (
    <details className="disclosure group mt-6 rounded-2xl bg-gray-50 px-4 py-3 text-sm text-gray-600">
      <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-gray-700 [&::-webkit-details-marker]:hidden">
        왜 물어보나요?
        <svg
          className="w-4 h-4 text-gray-400 transition-transform group-open:rotate-180"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </summary>
      <div className="mt-2 space-y-1.5 leading-relaxed">{children}</div>
    </details>
  );
}

function ResidentRegistrationHelp({ context }: { context: 'home' | 'family' }) {
  return (
    <details className="disclosure group mt-6 rounded-2xl bg-gray-50 px-4 py-3 text-sm text-gray-600">
      <summary className="flex cursor-pointer list-none items-center justify-between font-medium text-gray-700 [&::-webkit-details-marker]:hidden">
        주민등록등본이 같다는 게 뭐예요?
        <svg
          className="w-4 h-4 text-gray-400 transition-transform group-open:rotate-180"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </summary>
      <div className="mt-2 space-y-1.5 leading-relaxed">
        <p>
          실제로 같이 사는지가 아니라, <strong className="text-gray-800">전입신고한 주소가 같은지</strong>로 봐요.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>부모님과 따로 살고, 이사하면서 전입신고를 했다면 → 등본이 달라요</li>
          <li>따로 살아도 주소를 옮기지 않았다면 → 아직 같은 등본이에요</li>
          <li>같은 집에 살아도 세대분리를 했다면 → 등본이 달라요</li>
          <li>배우자는 등본이 달라도 같은 가족으로 봐요</li>
        </ul>
        {context === 'home' ? (
          <p>부모님과 등본이 다르면, 부모님 집은 내가 집이 있는지 따질 때 들어가지 않아요.</p>
        ) : (
          <p>부모님·조부모님은 3년 이상 계속 나와 같은 등본에 있어야 가족으로 인정돼요.</p>
        )}
        <p className="text-gray-500">
          잘 모르겠다면 정부24에서 주민등록등본을 무료로 뽑아 보세요. 나와 함께 이름이 나오는 사람이 같은 등본이에요.
        </p>
      </div>
    </details>
  );
}

// 답을 고르지 않고 '다음'을 누르면 이 묶음으로 초점을 옮긴다
const choiceGroup = (id: string, label: string) => ({ id, role: 'group', 'aria-label': label, tabIndex: -1 });

function ChoiceCard({
  selected,
  onClick,
  title,
  description,
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  description?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`w-full flex items-center justify-between gap-3 rounded-2xl pressable px-5 py-4 text-left ${
        selected ? 'bg-blue-50 ring-2 ring-blue-600' : 'bg-gray-50 hover:bg-gray-100'
      }`}
    >
      <span>
        <span className={`block text-base font-semibold ${selected ? 'text-blue-700' : 'text-gray-900'}`}>
          {title}
        </span>
        {description && <span className="block text-sm text-gray-500 mt-0.5">{description}</span>}
      </span>
      <span
        className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full ${
          selected ? 'bg-blue-600' : 'bg-gray-200'
        }`}
      >
        <svg className="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
        </svg>
      </span>
    </button>
  );
}

function FieldLabel({ children, htmlFor }: { children: ReactNode; htmlFor: string }) {
  return (
    <label htmlFor={htmlFor} className="block text-sm font-semibold text-gray-700 mb-2">
      {children}
    </label>
  );
}

const inputClass =
  'w-full rounded-2xl bg-gray-50 px-4 py-3.5 text-base text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-600';

function Note({ tone = 'info', children }: { tone?: 'info' | 'warn'; children: ReactNode }) {
  return (
    <div
      className={`mt-3 rounded-2xl px-4 py-3 text-sm leading-relaxed ${
        tone === 'warn' ? 'bg-amber-50 text-amber-800' : 'bg-blue-50 text-blue-800'
      }`}
    >
      {children}
    </div>
  );
}

function HomeStep({
  answered,
  isHomeless,
  birthDate,
  isMarried,
  marriageDate,
  homelessYears,
  homelessScore,
  onChange,
}: {
  answered: boolean;
  isHomeless: boolean;
  birthDate: string;
  isMarried: boolean;
  marriageDate: string;
  homelessYears: number;
  homelessScore: number;
  onChange: OnChange;
}) {
  const startDate = calcHomelessStartDate(birthDate, isMarried, marriageDate);
  const notCountedYet = isHomeless && birthDate && startDate === null;

  return (
    <div>
      <Question
        title="지금 내 집이 있나요?"
        description="나, 배우자, 그리고 나와 주민등록등본이 같은 가족 중 한 명이라도 집이 있으면 '있어요'를 골라 주세요."
      />
      <div {...choiceGroup('home-options', '집이 있는지')} className="space-y-3 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
        <ChoiceCard
          selected={answered && isHomeless}
          onClick={() => onChange('isHomeless', true)}
          title="없어요"
          description="나도, 등본이 같은 가족도 집이 없어요"
        />
        <ChoiceCard
          selected={answered && !isHomeless}
          onClick={() => onChange('isHomeless', false)}
          title="있어요"
          description="나나 등본이 같은 가족 중 누군가 집이 있어요"
        />
      </div>

      {answered && (
        <div className="mt-8">
          <FieldLabel htmlFor="birthDate">태어난 해와 달을 알려주세요</FieldLabel>
          <input
            id="birthDate"
            type="month"
            placeholder="예: 1990-01"
            value={birthDate}
            onChange={(e) => onChange('birthDate', e.target.value)}
            className={inputClass}
          />
          {notCountedYet && (
            <Note tone="warn">
              만 30세 전이고 결혼하지 않았다면 아직 기간이 쌓이지 않아요. 만 30세 생일부터 세기 시작해요.
              <br />
              결혼했다면 다음 질문에서 알려주세요. 결혼한 날부터 셀 수 있어요.
            </Note>
          )}
          {isHomeless && startDate && (
            <Note>
              {startDate.getFullYear()}년 {startDate.getMonth() + 1}월부터 약{' '}
              <strong>{Math.floor(homelessYears)}년</strong> 동안 집 없이 지냈어요 →{' '}
              <strong>{homelessScore}점</strong>
              <span className="text-blue-600"> / 32점</span>
            </Note>
          )}
        </div>
      )}

      {answered && !isHomeless && (
        <Note tone="warn">
          집이 있으면 무주택 점수는 0점이에요. 나머지 항목은 계속 계산해 드릴게요.
        </Note>
      )}

      <ResidentRegistrationHelp context="home" />

      <WhyAsk>
        <p>집이 없는 기간이 길수록 청약 점수가 올라가요. 최대 32점이에요.</p>
        <p className="text-gray-500">
          기간은 만 30세 생일부터 세요. 그전에 결혼했다면 결혼한 날부터 세요.
        </p>
      </WhyAsk>
    </div>
  );
}

function MarriageStep({
  answered,
  isHomeless,
  isMarried,
  marriageDate,
  onChange,
}: {
  answered: boolean;
  isHomeless: boolean;
  isMarried: boolean;
  marriageDate: string;
  onChange: OnChange;
}) {
  const thisMonth = kstMonth();

  return (
    <div>
      <Question
        title="결혼했나요?"
        description="혼인신고를 했는지 기준으로 골라 주세요."
      />
      <div {...choiceGroup('marriage-options', '결혼했는지')} className="space-y-3 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600">
        <ChoiceCard selected={isMarried} onClick={() => onChange('isMarried', true)} title="네, 했어요" />
        <ChoiceCard
          selected={answered && !isMarried}
          onClick={() => {
            onChange('isMarried', false);
            onChange('marriageDate', '');
          }}
          title="아니요"
        />
      </div>

      {isMarried && (
        <div className="mt-8">
          <FieldLabel htmlFor="marriageDate">혼인신고한 해와 달</FieldLabel>
          <input
            id="marriageDate"
            type="month"
            placeholder="예: 2022-05"
            max={thisMonth}
            value={marriageDate}
            onChange={(e) => onChange('marriageDate', e.target.value)}
            className={inputClass}
          />
        </div>
      )}

      <WhyAsk>
        {isHomeless && <p>만 30세 전에 결혼했다면 무주택 기간을 결혼한 날부터 셀 수 있어요.</p>}
        {isHomeless && <p>결혼한 지 7년이 안 됐다면 신혼부부 특별공급을 받을 수 있는지도 확인해 드려요.</p>}
        {!isHomeless && <p>결혼 여부는 특별공급 자격을 확인하는 데 써요.</p>}
      </WhyAsk>
    </div>
  );
}

function FamilyStep({
  answered,
  isMarried,
  dependentsCount,
  dependentsScore,
  onChange,
}: {
  answered: boolean;
  isMarried: boolean;
  dependentsCount: number;
  dependentsScore: number;
  onChange: OnChange;
}) {
  return (
    <div>
      <Question
        title="나와 등본이 같은 가족은 몇 명인가요?"
        description="나는 빼고 세어 주세요. 배우자(등본이 달라도 돼요)와, 나와 주민등록등본이 같은 부모님·조부모님, 자녀가 해당돼요."
      />

      <div
        {...choiceGroup('family-count', '가족 수')}
        className="flex items-center justify-center gap-8 py-4 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
      >
        <button
          type="button"
          aria-label="한 명 줄이기"
          onClick={() => onChange('dependentsCount', Math.max(0, dependentsCount - 1))}
          className="h-14 w-14 rounded-full bg-gray-100 text-2xl font-bold pressable text-gray-700 hover:bg-gray-200"
        >
          −
        </button>
        <p className="text-center">
          <span className="text-6xl font-bold text-gray-900 tabular-nums" aria-live="polite">{answered ? dependentsCount : '–'}</span>
          <span className="text-xl text-gray-500 ml-1">명{dependentsCount >= 6 ? ' 이상' : ''}</span>
        </p>
        <button
          type="button"
          aria-label="한 명 늘리기"
          onClick={() => onChange('dependentsCount', Math.min(6, dependentsCount + 1))}
          className="h-14 w-14 rounded-full bg-gray-100 text-2xl font-bold pressable text-gray-700 hover:bg-gray-200"
        >
          +
        </button>
      </div>

      {isMarried ? (
        <p className="text-center text-sm text-gray-500">배우자를 포함해 1명 이상이에요</p>
      ) : (
        <ChoiceCard
          selected={answered && dependentsCount === 0}
          onClick={() => onChange('dependentsCount', 0)}
          title="없어요"
          description="등본이 같은 가족이 없어요 (0명)"
        />
      )}

      {answered && <Note>
        가족 {dependentsCount}명{dependentsCount >= 6 ? ' 이상' : ''} → <strong>{dependentsScore}점</strong>
        <span className="text-blue-600"> / 35점</span>
      </Note>}

      <ResidentRegistrationHelp context="family" />

      <WhyAsk>
        <p>등본이 같은 가족이 많을수록 점수가 올라가요. 0명이면 5점, 1명마다 5점씩 더해서 6명 이상이면 35점이에요.</p>
        <p className="text-gray-500">
          배우자는 등본이 달라도 인정돼요. 부모님·조부모님은 3년 이상 같은 등본에 있고 집이 없어야 인정되고, 손주는 그
          부모가 없을 때만 인정돼요.
        </p>
      </WhyAsk>
    </div>
  );
}

function formatWithComma(value: number): string {
  if (value <= 0) return '';
  return value.toLocaleString('ko-KR');
}

function AccountStep({
  hasAccount,
  subscriptionStartDate,
  subscriptionPaymentCount,
  subscriptionBalance,
  monthlyPayment,
  subscriptionScore,
  region,
  birthDate,
  isMarried,
  spouseSubscriptionStartDate,
  onChange,
}: {
  hasAccount: boolean | null; // null: 아직 고르지 않음
  subscriptionStartDate: string;
  subscriptionPaymentCount: number;
  subscriptionBalance: number;
  monthlyPayment: number;
  subscriptionScore: number | null; // null: 가입기간을 아직 입력하지 않음
  region: string;
  birthDate: string;
  isMarried: boolean;
  spouseSubscriptionStartDate: string;
  onChange: OnChange;
}) {
  const recognized = getRecognizedSubscriptionMonths(subscriptionStartDate, birthDate);
  const spouseBonus = isMarried ? calculateSpouseBonus(spouseSubscriptionStartDate) : 0;
  const [displayBalance, setDisplayBalance] = useState(formatWithComma(subscriptionBalance));
  const paymentHint = getFirstPriorityPaymentHint(subscriptionPaymentCount, region);
  const initialMonths = getSubscriptionMonths(subscriptionStartDate);
  const [periodYears, setPeriodYears] = useState(
    initialMonths === null ? '' : String(Math.floor(initialMonths / 12)),
  );
  const [periodMonths, setPeriodMonths] = useState(
    initialMonths === null ? '' : String(initialMonths % 12),
  );
  const elapsedMonths = getSubscriptionMonths(subscriptionStartDate);

  const handlePeriodChange = (yearsInput: string, monthsInput: string) => {
    // 음수는 0개월로 바뀌어 통과되므로 입력 단계에서 부호를 뗀다
    const yearsRaw = yearsInput.replace('-', '');
    const monthsRaw = monthsInput.replace('-', '');
    setPeriodYears(yearsRaw);
    setPeriodMonths(monthsRaw);
    if (yearsRaw === '' && monthsRaw === '') {
      onChange('subscriptionStartDate', '');
      return;
    }
    const total = (Number(yearsRaw) || 0) * 12 + (Number(monthsRaw) || 0);
    onChange('subscriptionStartDate', startDateFromMonths(total));
  };

  // 통장이 없다고 답하면 앞서 적은 통장 정보를 비워 판정에 섞이지 않게 한다
  const handleNoAccount = () => {
    onChange('hasSubscriptionAccount', false);
    onChange('subscriptionStartDate', '');
    onChange('subscriptionPaymentCount', 0);
    onChange('subscriptionBalance', 0);
    onChange('monthlyPayment', undefined);
    onChange('spouseSubscriptionStartDate', undefined);
    setPeriodYears('');
    setPeriodMonths('');
    setDisplayBalance('');
  };

  const handleStartDateChange = (value: string) => {
    onChange('subscriptionStartDate', value);
    const months = getSubscriptionMonths(value);
    setPeriodYears(months === null ? '' : String(Math.floor(months / 12)));
    setPeriodMonths(months === null ? '' : String(months % 12));
  };

  return (
    <div>
      <Question
        title="청약통장이 있나요?"
        description="은행·토스 앱의 '주택청약종합저축'에서 가입기간, 낸 횟수, 모인 돈을 확인할 수 있어요."
      />
      <div
        {...choiceGroup('account-options', '청약통장이 있는지')}
        className="grid grid-cols-2 gap-3 mb-8 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
      >
        <ChoiceCard selected={hasAccount === true} onClick={() => onChange('hasSubscriptionAccount', true)} title="있어요" />
        <ChoiceCard selected={hasAccount === false} onClick={handleNoAccount} title="없어요" />
      </div>

      {hasAccount === false && (
        <Note tone="warn">
          청약통장이 없으면 통장 점수는 0점이고, 대부분의 청약을 신청할 수 없어요. 은행에서 만들면 그날부터 가입기간이
          쌓여요.
        </Note>
      )}

      {hasAccount && (
      <>

      <FieldLabel htmlFor="subscriptionPeriodYears">가입기간 (앱에 보이는 그대로)</FieldLabel>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <input
            id="subscriptionPeriodYears"
            type="number"
            inputMode="numeric"
            min={0}
            max={60}
            value={periodYears}
            onChange={(e) => handlePeriodChange(e.target.value, periodMonths)}
            className={`${inputClass} pr-10`}
            placeholder="예: 10"
            aria-label="가입기간 년"
          />
          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500">년</span>
        </div>
        <div className="relative flex-1">
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={11}
            value={periodMonths}
            onChange={(e) => handlePeriodChange(periodYears, e.target.value)}
            className={`${inputClass} pr-14`}
            placeholder="예: 1"
            aria-label="가입기간 개월"
          />
          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500">개월</span>
        </div>
      </div>

      <div className="mt-4">
        <FieldLabel htmlFor="subscriptionStartDate">또는 가입한 해와 달</FieldLabel>
        <input
          id="subscriptionStartDate"
          type="month"
          value={subscriptionStartDate}
          onChange={(e) => handleStartDateChange(e.target.value)}
          className={inputClass}
        />
      </div>
      <Note>
        {elapsedMonths !== null && subscriptionScore !== null ? (
          <>
            가입 {formatMonthsAsPeriod(elapsedMonths)} → <strong>{subscriptionScore}점</strong>
            <span className="text-blue-600"> / 17점</span>
            {spouseBonus > 0 && <span className="text-blue-600"> (배우자 통장 +{spouseBonus}점 포함)</span>}
          </>
        ) : (
          '가입기간을 입력하면 점수를 계산해 드려요'
        )}
      </Note>
      {recognized?.capped && (
        <p className="mt-2 text-xs text-gray-500">
          미성년자일 때 가입한 기간은 최대 5년(2024년 전 기간은 최대 2년)까지만 인정돼서, 점수에는{' '}
          {formatMonthsAsPeriod(recognized.recognized)}만 들어가요. 생일 날짜를 몰라 19세 생일이 있는 달까지
          미성년으로 계산했어요.
        </p>
      )}
      {isMarried && (
        <div className="mt-6">
          <FieldLabel htmlFor="spouseSubscriptionStartDate">배우자도 청약통장이 있나요? (선택) 가입한 해와 달</FieldLabel>
          <input
            id="spouseSubscriptionStartDate"
            type="month"
            value={spouseSubscriptionStartDate}
            onChange={(e) => onChange('spouseSubscriptionStartDate', e.target.value)}
            className={inputClass}
          />
          <p className="mt-1.5 text-xs text-gray-500">
            {spouseSubscriptionStartDate && spouseBonus > 0
              ? `배우자 통장으로 ${spouseBonus}점이 더해져요 (최대 3점, 통장 점수는 최대 17점). `
              : spouseSubscriptionStartDate
              ? '아직 오지 않은 달이라 계산하지 않았어요. '
              : '배우자 통장 기간의 절반만큼 최대 3점이 더해져요. '}
            혼인신고한 배우자만 해당하고, 배우자 통장이 유지 중이며 그 통장으로 당첨된 적이 없어야 해요. 민간 아파트
            가점제 기준이에요.
          </p>
        </div>
      )}
      <p className="mt-2 text-xs text-gray-500">점수는 가입기간으로만 계산해요(기혼이면 배우자 통장 기간도 일부 더해져요). 넣은 금액은 점수가 아니라 1순위 자격과 공공분양 당첨 순서에 쓰여요.</p>

      <div className="mt-8 space-y-6">
        <p className="text-sm text-gray-500">
          아래 항목은 점수에 들어가지 않아요. 민간 아파트 1순위 예치금, 공공분양 1순위와 당첨 순서, 특별공급 자격을 확인하는 데 써요.
        </p>
        <div>
          <FieldLabel htmlFor="subscriptionPaymentCount">지금까지 몇 번 냈나요?</FieldLabel>
          <div className="relative">
            <input
              id="subscriptionPaymentCount"
              type="number"
              inputMode="numeric"
              min={0}
              max={600}
              value={subscriptionPaymentCount === 0 ? '' : subscriptionPaymentCount}
              onChange={(e) => onChange('subscriptionPaymentCount', Number(e.target.value) || 0)}
              className={`${inputClass} pr-12`}
              placeholder="예: 60"
            />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500">회</span>
          </div>
          <p className="text-xs text-gray-500 mt-1.5">
            {paymentHint || '생애최초 특별공급은 12번 이상 내야 해요'}
          </p>
        </div>

        <div>
          <FieldLabel htmlFor="subscriptionBalance">통장에 모인 돈은 얼마인가요?</FieldLabel>
          <div className="relative">
            <input
              id="subscriptionBalance"
              type="text"
              inputMode="numeric"
              value={displayBalance}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^0-9]/g, '');
                const num = Number(raw) || 0;
                setDisplayBalance(raw === '' ? '' : num.toLocaleString('ko-KR'));
                onChange('subscriptionBalance', num);
              }}
              className={`${inputClass} pr-14`}
              placeholder="예: 1,500"
            />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500">만원</span>
          </div>
          <p className="text-xs text-gray-500 mt-1.5">
            {subscriptionBalance > 0
              ? `${(subscriptionBalance * 10000).toLocaleString('ko-KR')}원`
              : '민간 아파트는 지역·면적마다 필요한 금액이 달라요 (서울은 전용 85㎡ 이하 300만원, 모든 면적 1,500만원)'}
          </p>
        </div>

        <div>
          <FieldLabel htmlFor="monthlyPayment">한 달에 보통 얼마씩 넣나요? (선택)</FieldLabel>
          <div className="relative">
            <input
              id="monthlyPayment"
              type="number"
              inputMode="numeric"
              min={0}
              max={50}
              value={monthlyPayment === 0 ? '' : monthlyPayment}
              onChange={(e) => onChange('monthlyPayment', Math.max(0, Number(e.target.value) || 0))}
              className={`${inputClass} pr-14`}
              placeholder="예: 25"
            />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500">만원</span>
          </div>
          <p className="text-xs text-gray-500 mt-1.5">
            {monthlyPayment > 25
              ? '한 달에 25만원까지만 인정돼요 (2024년 11월 전에 낸 회차는 10만원까지). 공공분양 저축 총액은 이 기준으로 추정해요'
              : '공공분양(전용 40㎡ 초과)은 모은 금액 순으로 뽑아요. 입력하면 인정 저축 총액을 추정해 드려요 (한 달 25만원까지, 2024년 11월 전 회차는 10만원까지 인정)'}
          </p>
        </div>
      </div>
      </>
      )}

      <WhyAsk>
        <p>청약통장을 오래 가지고 있을수록 점수가 올라가요. 낸 횟수가 아니라 처음 가입한 날부터의 기간으로 계산하고, 15년 이상이면 최대 17점이에요.</p>
        <p className="mt-2">
          매달 얼마씩 넣는지는 점수와 상관없어요. 대신 금액은 자격에 쓰여요. 민간 아파트는 통장에 모인 돈(예치금)이
          지역·면적별 기준 이상이어야 1순위가 되고, 공공분양은 면적에 따라 넣은 횟수나 모은 금액(한 달 25만원까지 인정)이
          많은 순서로 뽑아요.
        </p>
      </WhyAsk>
    </div>
  );
}

function RegionStep({ region, onChange }: { region: string; onChange: OnChange }) {
  return (
    <div>
      <Question
        title="지금 어디에 살고 있나요?"
        description="지역마다 청약할 수 있는 곳과 필요한 예치금이 달라요."
      />
      <div
        id="region-options"
        role="group"
        aria-label="사는 곳"
        tabIndex={-1}
        className="grid grid-cols-2 gap-2 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
      >
        {REGIONS.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => onChange('region', r)}
            aria-pressed={region === r}
            className={`rounded-2xl px-4 py-3.5 pressable text-left text-[15px] font-medium ${
              region === r ? 'bg-blue-50 text-blue-700 ring-2 ring-blue-600' : 'bg-gray-50 text-gray-800 hover:bg-gray-100'
            }`}
          >
            {r}
          </button>
        ))}
      </div>
    </div>
  );
}

function ChildrenStep({
  answered,
  recentAnswered,
  childrenCount,
  hasRecentChild,
  onChange,
}: {
  answered: boolean;
  recentAnswered: boolean;
  childrenCount: number;
  hasRecentChild: boolean;
  onChange: OnChange;
}) {
  const setCount = (count: number) => onChange('childrenCount', count);

  return (
    <div>
      <Question
        title="자녀가 있나요?"
        description="만 19세가 안 된 자녀 수를 알려주세요. 없으면 '없어요'를 골라 주세요."
      />

      <div
        {...choiceGroup('children-count', '자녀 수')}
        className="flex items-center justify-center gap-8 py-4 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
      >
        <button
          type="button"
          aria-label="한 명 줄이기"
          onClick={() => setCount(Math.max(0, childrenCount - 1))}
          className="h-14 w-14 rounded-full bg-gray-100 text-2xl font-bold pressable text-gray-700 hover:bg-gray-200"
        >
          −
        </button>
        <p className="text-center">
          <span className="text-6xl font-bold text-gray-900 tabular-nums" aria-live="polite">{answered ? childrenCount : '–'}</span>
          <span className="text-xl text-gray-500 ml-1">명</span>
        </p>
        <button
          type="button"
          aria-label="한 명 늘리기"
          onClick={() => setCount(childrenCount + 1)}
          className="h-14 w-14 rounded-full bg-gray-100 text-2xl font-bold pressable text-gray-700 hover:bg-gray-200"
        >
          +
        </button>
      </div>
      <div className="mb-4">
        <ChoiceCard
          selected={answered && childrenCount === 0}
          onClick={() => setCount(0)}
          title="없어요"
          description="만 19세가 안 된 자녀가 없어요 (0명)"
        />
      </div>
      {childrenCount >= 3 ? (
        <Note>자녀가 3명 이상이라 다자녀 특별공급을 확인해 볼 수 있어요.</Note>
      ) : (
        <p className="text-center text-sm text-gray-500">
          자녀가 3명 이상이면 다자녀 특별공급을 확인해 볼 수 있어요
        </p>
      )}

      {childrenCount > 0 && <div className="mt-8">
        <p className="text-sm font-semibold text-gray-700 mb-2">최근 2년 안에 아이를 낳았나요?</p>
        <div
          {...choiceGroup('recent-child-options', '최근 2년 안에 아이를 낳았는지')}
          className="grid grid-cols-2 gap-3 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <ChoiceCard selected={recentAnswered && hasRecentChild} onClick={() => onChange('hasRecentChild', true)} title="네" />
          <ChoiceCard selected={recentAnswered && !hasRecentChild} onClick={() => onChange('hasRecentChild', false)} title="아니요" />
        </div>
      </div>}

      <WhyAsk>
        <p>
          신혼부부·다자녀 같은 특별공급은 일반 청약과 따로 정해진 물량을 먼저 배정해요. 받을 수 있는지 확인하는 데 써요.
        </p>
        <p className="text-gray-500">정확한 특별공급 자격은 공고문에서 꼭 확인하세요.</p>
      </WhyAsk>
    </div>
  );
}

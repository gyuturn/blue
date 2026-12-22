import Link from 'next/link';
import type { Metadata } from 'next';
import AnalyticsOptOut from '@/components/analytics/AnalyticsOptOut';

export const metadata: Metadata = {
  title: '개인정보 처리방침',
};

export default function PrivacyPage() {
  const effectiveDate = '2026년 12월 22일';
  const lastUpdated = '2026년 12월 22일';

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="max-w-2xl mx-auto px-4 py-10">
        <div className="mb-6">
          <Link href="/" className="text-sm text-gray-500 hover:text-gray-700">
            ← 홈으로
          </Link>
        </div>

        <h1 className="text-2xl font-bold text-gray-900 mb-2">개인정보 처리방침</h1>
        <p className="text-sm text-gray-400 mb-8">
          시행일: {effectiveDate} · 최종 수정일: {lastUpdated}
        </p>

        <div className="space-y-8 text-sm text-gray-700 leading-relaxed">

          <section>
            <h2 className="text-base font-bold text-gray-900 mb-3">1. 개요</h2>
            <p>
              청약 메이트(이하 &quot;서비스&quot;)는 이용자의 개인정보를 소중히 여기며,
              「개인정보 보호법」 등 관련 법령을 준수합니다. 본 처리방침은 서비스가
              수집하는 개인정보의 항목, 수집 목적, 보유 기간 및 이용자의 권리에 대해
              안내합니다.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-gray-900 mb-3">2. 수집하는 개인정보 항목</h2>
            <div className="space-y-4">
              <div className="bg-white rounded-xl border border-gray-100 p-4">
                <p className="font-semibold text-gray-800 mb-2">카카오 로그인 시 수집</p>
                <ul className="list-disc list-inside space-y-1 text-gray-600">
                  <li>카카오 계정 고유 ID</li>
                  <li>닉네임</li>
                  <li>프로필 이미지 URL</li>
                  <li>처음 로그인한 시각, 마지막 로그인 시각</li>
                  <li>약관·처리방침에 동의한 시각과 동의한 문서 버전</li>
                </ul>
                <p className="text-xs text-gray-400 mt-2">
                  * 닉네임과 프로필 이미지 주소는 이 기기의 로그인 쿠키에만 있고, 서버에는 저장하지 않습니다.
                </p>
                <p className="text-xs text-gray-400 mt-2">
                  * 청약 공고 조회는 로그인 없이 이용할 수 있습니다. 가점 계산과 즐겨찾기는 카카오 로그인과
                  약관 동의 후 이용할 수 있습니다.
                </p>
              </div>

              <div className="bg-white rounded-xl border border-gray-100 p-4">
                <p className="font-semibold text-gray-800 mb-2">청약 가점 계산 시 수집 (로그인 이용자)</p>
                <ul className="list-disc list-inside space-y-1 text-gray-600">
                  <li>생년월일 (연·월)</li>
                  <li>혼인 여부 및 혼인 연월</li>
                  <li>무주택 기간, 부양가족 수, 미성년 자녀 수</li>
                  <li>청약통장 가입 시작일 및 납입 횟수</li>
                  <li>거주 지역</li>
                </ul>
                <p className="text-xs text-gray-400 mt-2">
                  * 입력값과 계산 결과는 계정의 가점 계산 이력으로 저장됩니다. 작성 중인 입력값을 기기에 따로
                  저장하지 않습니다.
                </p>
              </div>

              <div className="bg-white rounded-xl border border-gray-100 p-4">
                <p className="font-semibold text-gray-800 mb-2">즐겨찾기 이용 시 수집 (선택, 로그인 이용자만)</p>
                <ul className="list-disc list-inside space-y-1 text-gray-600">
                  <li>즐겨찾기한 청약 공고 정보 (단지명, 지역, 공고 번호)</li>
                </ul>
              </div>

              <div className="bg-white rounded-xl border border-gray-100 p-4">
                <p className="font-semibold text-gray-800 mb-2">내 위치 사용 시 (선택, 위치 권한을 허용한 경우만)</p>
                <ul className="list-disc list-inside space-y-1 text-gray-600">
                  <li>기기의 현재 위치(위도·경도)</li>
                </ul>
                <p className="text-xs text-gray-400 mt-2">
                  * 공고 화면에서 내 지역 공고를 보여 주고 지도에 내 위치를 표시하는 데만 씁니다. 지역을 찾을
                  때는 좌표를 약 1km 단위로 줄여 시·도 이름으로 바꾸며, 위치는 서버에 저장하지 않습니다.
                </p>
              </div>

              <div className="bg-white rounded-xl border border-gray-100 p-4">
                <p className="font-semibold text-gray-800 mb-2">이용 중 브라우저(이 기기)에 저장되는 정보</p>
                <ul className="list-disc list-inside space-y-1 text-gray-600">
                  <li>쿠키: 로그인 정보(카카오 회원번호, 닉네임, 프로필 이미지 주소)와 로그인 유지용 인증 토큰</li>
                  <li>쿠키: 약관 동의 여부, 동의한 시각과 문서 버전</li>
                  <li>쿠키: 로그인 후 돌아갈 화면 주소</li>
                  <li>쿠키: 방금 로그인했는지 표시하는 값 (이용 통계용, 최대 10분)</li>
                  <li>세션 저장소: 이 탭에서 방금 계산한 점수와 입력값, 위치 안내 닫음 여부</li>
                  <li>로컬 저장소: 이용 기록을 묶는 임의의 식별값, 이용 기록 수집 거부 여부 (아래 7번)</li>
                </ul>
                <p className="text-xs text-gray-400 mt-2">
                  * 세션 저장소의 정보는 브라우저 탭을 닫으면 자동으로 지워지고, 점수와 입력값은 로그아웃·회원탈퇴 시에도
                  지워집니다. 로컬 저장소의 식별값은 로그아웃·회원탈퇴 시 새 값으로 바뀝니다.
                </p>
              </div>

              <div className="bg-white rounded-xl border border-gray-100 p-4">
                <p className="font-semibold text-gray-800 mb-2">서비스 이용 중 자동 수집</p>
                <ul className="list-disc list-inside space-y-1 text-gray-600">
                  <li>이용 기록: 방문한 화면, 계산 단계 진행 여부, 공고 조회·즐겨찾기 같은 이용 행동</li>
                  <li>가점 구간: 계산 결과 점수 그 자체가 아니라 &quot;40~49점&quot; 같은 10점 단위 구간</li>
                  <li>기기 정보: 기기·운영체제·브라우저 종류, 화면 크기 (IP 주소는 저장하지 않습니다)</li>
                  <li>이용 기록을 묶기 위해 브라우저 로컬 저장소에 저장하는 임의의 식별값</li>
                  <li>화면 이용 기록: 화면을 어떻게 눌렀는지 재생할 수 있는 기록. 입력한 내용은 가려서 저장하지만, 화면에 보이는 점수 같은 글자는 기록될 수 있습니다</li>
                  <li>오류 정보: 오류가 난 화면, 오류 내용, 브라우저 정보</li>
                </ul>
                <p className="text-xs text-gray-400 mt-2">
                  * 이름·닉네임·이메일은 이용 기록에 담지 않고, 닉네임과 결과 화면은 화면 이용 기록에서도 제외합니다. 로그인한 경우에는 카카오 회원번호를
                  그대로 보내지 않고 다른 값으로 바꾼(가명 처리한) 값으로만 이용 기록을 연결합니다.
                </p>
              </div>
            </div>
          </section>

          <section>
            <h2 className="text-base font-bold text-gray-900 mb-3">3. 수집 목적</h2>
            <ul className="list-disc list-inside space-y-2 text-gray-600">
              <li>회원 식별 및 약관 동의 사실 확인</li>
              <li>청약 가점 계산 결과 저장 및 이력 관리</li>
              <li>맞춤 청약 공고 추천</li>
              <li>즐겨찾기 공고 저장</li>
              <li>서비스 이용 통계 분석 및 화면 개선 (어느 단계에서 어려워하는지 파악)</li>
              <li>오류 확인 및 장애 대응</li>
            </ul>
          </section>

          <section>
            <h2 className="text-base font-bold text-gray-900 mb-3">4. 보유 및 이용 기간</h2>
            <div className="bg-white rounded-xl border border-gray-100 p-4 space-y-2">
              <div className="flex gap-4 text-xs">
                <span className="text-gray-400 w-28 flex-shrink-0">계정 정보</span>
                <span className="text-gray-700">회원 탈퇴 시까지</span>
              </div>
              <div className="flex gap-4 text-xs">
                <span className="text-gray-400 w-28 flex-shrink-0">약관 동의 기록</span>
                <span className="text-gray-700">회원 탈퇴 시까지</span>
              </div>
              <div className="flex gap-4 text-xs">
                <span className="text-gray-400 w-28 flex-shrink-0">가점 계산 이력</span>
                <span className="text-gray-700">로그인 상태에서 저장된 경우, 회원 탈퇴 시까지</span>
              </div>
              <div className="flex gap-4 text-xs">
                <span className="text-gray-400 w-28 flex-shrink-0">즐겨찾기</span>
                <span className="text-gray-700">회원 탈퇴 또는 직접 삭제 시까지</span>
              </div>
              <div className="flex gap-4 text-xs">
                <span className="text-gray-400 w-28 flex-shrink-0">로그인 정보 쿠키</span>
                <span className="text-gray-700">최대 7일 (로그아웃·회원탈퇴 시 즉시 삭제)</span>
              </div>
              <div className="flex gap-4 text-xs">
                <span className="text-gray-400 w-28 flex-shrink-0">약관 동의 쿠키</span>
                <span className="text-gray-700">최대 1년 (회원탈퇴 시 즉시 삭제)</span>
              </div>
              <div className="flex gap-4 text-xs">
                <span className="text-gray-400 w-28 flex-shrink-0">돌아갈 화면 쿠키</span>
                <span className="text-gray-700">최대 10분 (로그인을 마치면 삭제)</span>
              </div>
              <div className="flex gap-4 text-xs">
                <span className="text-gray-400 w-28 flex-shrink-0">세션 저장소</span>
                <span className="text-gray-700">브라우저 탭을 닫을 때까지 (로그아웃·회원탈퇴 시 삭제)</span>
              </div>
              <div className="flex gap-4 text-xs">
                <span className="text-gray-400 w-28 flex-shrink-0">로컬 저장소 식별값</span>
                <span className="text-gray-700">브라우저 데이터를 지울 때까지 (로그아웃·회원탈퇴 시 새 값으로 바뀜)</span>
              </div>
              <div className="flex gap-4 text-xs">
                <span className="text-gray-400 w-28 flex-shrink-0">위치 정보</span>
                <span className="text-gray-700">저장하지 않음</span>
              </div>
              <div className="flex gap-4 text-xs">
                <span className="text-gray-400 w-28 flex-shrink-0">이용 기록</span>
                <span className="text-gray-700">수집일로부터 1년 후 자동 삭제</span>
              </div>
              <div className="flex gap-4 text-xs">
                <span className="text-gray-400 w-28 flex-shrink-0">화면 이용 기록</span>
                <span className="text-gray-700">수집일로부터 30일 후 자동 삭제</span>
              </div>
              <div className="flex gap-4 text-xs">
                <span className="text-gray-400 w-28 flex-shrink-0">오류 정보</span>
                <span className="text-gray-700">수집일로부터 30일 후 자동 삭제</span>
              </div>
            </div>
          </section>

          <section>
            <h2 className="text-base font-bold text-gray-900 mb-3">5. 제3자 제공 및 위탁</h2>
            <p className="text-gray-600 mb-3">
              서비스는 이용자의 개인정보를 원칙적으로 제3자에게 제공하지 않습니다.
              단, 아래 서비스에 처리를 위탁합니다.
            </p>
            <div className="bg-white rounded-xl border border-gray-100 p-4 space-y-3">
              <div>
                <p className="font-medium text-gray-800 text-xs">Supabase (데이터베이스 저장)</p>
                <p className="text-gray-500 text-xs mt-0.5">가점 계산 이력 및 즐겨찾기 저장 · 미국 소재 서버</p>
              </div>
              <div>
                <p className="font-medium text-gray-800 text-xs">Kakao (인증)</p>
                <p className="text-gray-500 text-xs mt-0.5">카카오 계정으로 로그인 시 인증 정보 처리</p>
              </div>
              <div>
                <p className="font-medium text-gray-800 text-xs">Kakao (지도·지역 변환)</p>
                <p className="text-gray-500 text-xs mt-0.5">
                  내 위치 사용 시 지도 표시, 약 1km 단위로 줄인 좌표를 시·도 이름으로 변환
                </p>
              </div>
              <div>
                <p className="font-medium text-gray-800 text-xs">PostHog (이용 통계 분석)</p>
                <p className="text-gray-500 text-xs mt-0.5">이용 기록·화면 이용 기록 분석 · 미국 소재 서버</p>
              </div>
              <div>
                <p className="font-medium text-gray-800 text-xs">Sentry (오류 수집)</p>
                <p className="text-gray-500 text-xs mt-0.5">오류 정보 수집 및 알림 · 미국 소재 서버</p>
              </div>
            </div>
          </section>

          <section>
            <h2 className="text-base font-bold text-gray-900 mb-3">6. 개인정보의 국외 이전</h2>
            <p className="text-gray-600 mb-3">
              서비스는 위 위탁 업무를 위해 아래와 같이 개인정보를 국외로 옮깁니다.
              서비스를 이용하는 동안 인터넷(암호화된 통신)으로 수시로 전송됩니다.
            </p>
            <div className="bg-white rounded-xl border border-gray-100 p-4 space-y-4 text-xs">
              <div>
                <p className="font-medium text-gray-800">PostHog, Inc. (미국)</p>
                <p className="text-gray-500 mt-0.5">항목: 이용 기록, 가점 구간, 기기 정보, 임의 식별값, 화면 이용 기록</p>
                <p className="text-gray-500">보유 기간: 이용 기록 1년, 화면 이용 기록 30일</p>
                <p className="text-gray-500">연락처: posthog.com/privacy</p>
              </div>
              <div>
                <p className="font-medium text-gray-800">Functional Software, Inc. (Sentry, 미국)</p>
                <p className="text-gray-500 mt-0.5">항목: 오류 정보, 기기 정보</p>
                <p className="text-gray-500">보유 기간: 30일</p>
                <p className="text-gray-500">연락처: sentry.io/privacy</p>
              </div>
              <div>
                <p className="font-medium text-gray-800">Supabase, Inc. (미국)</p>
                <p className="text-gray-500 mt-0.5">항목: 계정 정보(카카오 회원번호, 로그인 시각), 약관 동의 기록, 가점 계산 이력, 즐겨찾기</p>
                <p className="text-gray-500">보유 기간: 회원 탈퇴 시까지</p>
                <p className="text-gray-500">연락처: supabase.com/privacy</p>
                <p className="text-gray-500">거부 방법: 로그인하지 않거나 회원 탈퇴. 거부하면 가점 계산 결과 저장·즐겨찾기를 쓸 수 없습니다</p>
              </div>
            </div>
            <p className="text-gray-500 text-xs mt-2">
              이용 기록은 가명 처리되어 회원 정보와 바로 연결되지 않으므로 회원 탈퇴 시 함께 지우지 않고, 위 보유
              기간이 지나면 자동으로 삭제됩니다. 탈퇴하면 이 기기와 이용 기록의 연결도 끊깁니다.
              이용 기록은 아래 7번의 방법으로 언제든 거부할 수 있습니다. 오류 정보는 서비스를 안정적으로
              운영하는 데 꼭 필요해 거부할 수 없지만, 이름·연락처는 담지 않습니다.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-gray-900 mb-3">7. 이용 기록 수집을 거부하는 방법</h2>
            <p className="text-gray-600 mb-2">
              이용 기록은 서비스를 더 쉽게 고치기 위해서만 씁니다. 원하지 않으면 언제든 거부할 수 있고,
              거부해도 서비스 이용에는 아무 제한이 없습니다.
            </p>
            <div className="mb-3">
              <AnalyticsOptOut />
            </div>
            <p className="text-gray-600 mb-1">브라우저 설정으로도 거부할 수 있습니다.</p>
            <ul className="list-disc list-inside space-y-1 text-gray-600">
              <li>
                브라우저 설정에서 <span className="font-medium text-gray-800">&apos;추적 안 함(Do Not Track)&apos;</span>을
                켜면 이용 기록과 화면 이용 기록을 수집하지 않습니다.
              </li>
              <li>크롬(PC): 설정 → 개인정보 보호 및 보안 → 서드 파티 쿠키 → &apos;인터넷 사용 기록과 함께 &quot;추적 안함&quot; 요청 보내기&apos; 켜기</li>
              <li>크롬(안드로이드): 설정 → 개인 정보 보호 및 보안 → &apos;추적 안함&apos; 켜기</li>
            </ul>
          </section>

          <section>
            <h2 className="text-base font-bold text-gray-900 mb-3">8. 이용자의 권리</h2>
            <p className="text-gray-600 mb-2">
              이용자는 언제든지 다음 권리를 행사할 수 있습니다.
            </p>
            <ul className="list-disc list-inside space-y-1 text-gray-600">
              <li>개인정보 열람 요청</li>
              <li>개인정보 수정·삭제 요청</li>
              <li>개인정보 처리 정지 요청</li>
            </ul>
            <p className="text-gray-500 text-xs mt-3">
              로그인 후 오른쪽 위 프로필 메뉴 → <span className="font-medium text-gray-700">회원탈퇴</span>에서
              직접 탈퇴할 수 있으며, 그 밖의 요청은 아래 문의처로 연락해 주세요.
            </p>
            <p className="text-gray-500 text-xs mt-2">
              탈퇴하면 서버에 저장된 계정 정보·약관 동의 기록·가점 계산 이력·즐겨찾기가 지체 없이 삭제되고, 탈퇴한 기기의
              로그인 정보·약관 동의 쿠키·저장된 점수도 함께 삭제되며, 카카오 계정과의 연결 해제를 요청합니다.
              다시 로그인하면 약관 동의를 새로 받습니다. 삭제된 정보는 복구할 수 없습니다.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-gray-900 mb-3">9. 데이터 출처</h2>
            <p className="text-gray-600">
              청약 공고 정보는{' '}
              <a
                href="https://www.data.go.kr"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 underline"
              >
                공공데이터포털
              </a>
              {' '}및 한국부동산원의 공공데이터를 기반으로 제공됩니다.
              데이터의 정확성은 원본 출처에 따르며, 서비스는 이를 보증하지 않습니다.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-gray-900 mb-3">10. 문의</h2>
            <p className="text-gray-600">
              개인정보 관련 문의·열람·정정·삭제 요청은 아래 GitHub 이슈로 접수해 주세요.
            </p>
            <a
              href="https://github.com/gyuturn/blue/issues"
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-600 text-sm underline"
            >
              github.com/gyuturn/blue/issues
            </a>
            <p className="text-gray-500 text-xs mt-3">
              GitHub 이슈는 누구나 볼 수 있는 공개 게시판이니 이름·연락처 같은 개인정보는 적지 말아 주세요.
              개인정보 보호책임자와 이메일 문의처는 정해지는 대로 이 처리방침에 추가하고 알려 드립니다.
            </p>
          </section>

          <section>
            <h2 className="text-base font-bold text-gray-900 mb-3">11. 시행일</h2>
            <p className="text-gray-600">
              본 처리방침은 {effectiveDate}부터 시행합니다. 내용이 바뀌면 시행일과 함께 이 페이지에 알립니다.
            </p>
          </section>

        </div>

        <div className="mt-10 pt-6 border-t border-gray-200">
          <div className="flex gap-4 text-xs text-gray-400">
            <Link href="/terms" className="hover:text-gray-600">이용약관</Link>
            <Link href="/" className="hover:text-gray-600">홈으로</Link>
          </div>
        </div>
      </div>
    </main>
  );
}

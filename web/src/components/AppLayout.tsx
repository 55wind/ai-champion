import { SiteHeader } from "./SiteHeader";
import { Outlet } from "react-router-dom";
import { useAuth } from "../auth/context";
import { env } from "../lib/env";
import { EmailVerificationBanner } from "./EmailVerificationBanner";
import { Callout } from "./seed/callout";
import { IconInfoCircleFill } from "./seed/icons";

export const CONTENT_MAX_WIDTH = "940px";

export function AppLayout() {
  const { user, mode, demo } = useAuth();
  const developmentMock = mode === "dev" && env.useMock;

  return (
    <>
      <SiteHeader />
      {(demo || developmentMock || (mode === "firebase" && user && !user.emailVerified)) && (
        <div className="bp-notices">
          {demo && (
            <Callout
              tone="informative"
              prefixIcon={<IconInfoCircleFill />}
              description="로그인 없이 모든 기능을 둘러보는 공개 체험 모드입니다. 표시되는 문헌·링크와 분석 결과는 예시이며, 입력 내용은 새로고침하면 초기화됩니다."
            />
          )}
          {developmentMock && (
            <Callout
              tone="informative"
              prefixIcon={<IconInfoCircleFill />}
              description="개발용 목(mock) 데이터로 실행 중입니다. 표시되는 문헌·링크는 예시입니다."
            />
          )}
          <EmailVerificationBanner />
        </div>
      )}
      <main className="bp-main">
        <Outlet />
      </main>
      <footer className="bp-footer">
        본 결과는 아이디어 단계의 유사 사례 탐색과 중복 위험 스크리닝이며, 특허의 신규성·진보성·침해 여부에 관한 법률
        의견이나 실제 공모전 결과를 보장하지 않습니다.
      </footer>
    </>
  );
}

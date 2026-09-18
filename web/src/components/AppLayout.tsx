import { SiteHeader } from "./SiteHeader";
import { Outlet } from "react-router-dom";
import { useAuth } from "../auth/context";
import { env } from "../lib/env";
import { EmailVerificationBanner } from "./EmailVerificationBanner";
import { Callout } from "./seed/callout";
import { IconInfoCircleFill } from "./seed/icons";

export const CONTENT_MAX_WIDTH = "940px";

export function AppLayout() {
  const { user, mode } = useAuth();

  return (
    <>
      <SiteHeader />
      {(env.useMock || (mode === "firebase" && user && !user.emailVerified)) && (
        <div className="bp-notices">
          {env.useMock && (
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

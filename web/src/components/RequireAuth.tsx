import { VStack } from "@seed-design/react";
import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { Landing } from "../landing/Landing";
import { useAuth } from "../auth/context";
import { SignInPage } from "../pages/SignInPage";
import { ProgressCircle } from "./seed/progress-circle";

export function RequireAuth({ children }: { children: ReactNode }) {
  const { loading, user } = useAuth();
  const { pathname } = useLocation();
  if (loading) {
    return (
      <VStack align="center" justify="center" minHeight="100dvh">
        <ProgressCircle tone="brand" aria-label="로그인 상태 확인 중" />
      </VStack>
    );
  }
  // 로그인하지 않은 첫 방문은 소개 페이지, 그 밖의 경로는 로그인 화면
  if (!user) return pathname === "/" ? <Landing /> : <SignInPage />;
  return <>{children}</>;
}

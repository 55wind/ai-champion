import { VStack } from "@seed-design/react";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "../auth/context";
import { env } from "../lib/env";
import { SignInPage } from "../pages/SignInPage";
import { ProgressCircle } from "./seed/progress-circle";

export function RequireAuth({ children }: { children: ReactNode }) {
  const { demo, loading, user, startDemo } = useAuth();

  useEffect(() => {
    if (!env.loginEnabled && !demo) startDemo();
  }, [demo, startDemo]);

  if (demo) return <>{children}</>;
  if (!env.loginEnabled) {
    return (
      <VStack align="center" justify="center" minHeight="100dvh">
        <ProgressCircle tone="brand" aria-label="공개 체험 시작 중" />
      </VStack>
    );
  }
  if (loading) {
    return (
      <VStack align="center" justify="center" minHeight="100dvh">
        <ProgressCircle tone="brand" aria-label="로그인 상태 확인 중" />
      </VStack>
    );
  }
  if (!user) return <SignInPage />;
  return <>{children}</>;
}

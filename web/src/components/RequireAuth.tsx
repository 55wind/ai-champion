import { VStack } from "@seed-design/react";
import type { ReactNode } from "react";
import { useAuth } from "../auth/context";
import { SignInPage } from "../pages/SignInPage";
import { ProgressCircle } from "./seed/progress-circle";

export function RequireAuth({ children }: { children: ReactNode }) {
  const { loading, user } = useAuth();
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

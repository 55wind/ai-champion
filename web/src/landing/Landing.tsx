import { lazy, Suspense } from "react";

// 소개 페이지는 애니메이션 라이브러리·글꼴이 커서 따로 불러온다.
const LandingPage = lazy(() => import("./LandingPage"));

export function Landing() {
  return (
    <Suspense fallback={<div aria-hidden style={{ minHeight: "100dvh", background: "#FAFAF7" }} />}>
      <LandingPage />
    </Suspense>
  );
}

import { useEffect } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

/**
 * 라우트가 바뀌면 화면 맨 위로 올린다.
 * SPA 는 화면을 갈아 끼워도 스크롤 위치가 그대로라, 목록 중간에서 항목을 열면
 * 상세 화면이 제목·상태를 지나친 지점에서 시작한다.
 *
 * - 뒤로/앞으로(POP)는 브라우저가 이전 위치를 복원하므로 건드리지 않는다.
 * - 같은 화면에서 탭만 바꾸는 경우는 search 만 달라지므로 pathname 만 본다.
 */
export function useScrollToTop() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();

  useEffect(() => {
    if (navigationType === "POP") return;
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [pathname, navigationType]);
}

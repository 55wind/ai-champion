import { env } from "./env";

const DEMO_SESSION_KEY = "bp-demo-session";

export function isDemoSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(DEMO_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function beginDemoSession(): void {
  try {
    window.sessionStorage.setItem(DEMO_SESSION_KEY, "1");
  } catch {
    // 저장이 막혀도 현재 React 상태에서는 체험을 계속할 수 있다.
  }
}

export function endDemoSession(): void {
  try {
    window.sessionStorage.removeItem(DEMO_SESSION_KEY);
  } catch {
    // 저장소 접근 실패는 로그인 자체를 막지 않는다.
  }
}

/**
 * 목 API는 로컬 목 개발 환경이거나 사용자가 공개 체험을 시작한 경우에만 쓴다.
 * VITE_USE_MOCK만으로 Firebase 인증을 우회하지 않도록 인증과 데이터 모드를 분리한다.
 */
export function isMockApiActive(): boolean {
  if (!env.loginEnabled) return true;
  if (env.authMode === "dev") return env.useMock;
  return isDemoSession();
}

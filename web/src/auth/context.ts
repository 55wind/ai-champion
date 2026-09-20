import { createContext, useContext } from "react";

export interface AuthUser {
  uid: string;
  displayName: string | null;
  email: string | null;
  /** 이메일 인증 여부. 미인증 계정은 업로드·검증 요청이 거부된다(서버 BP_REQUIRE_VERIFIED_EMAIL). */
  emailVerified: boolean;
}

export interface AuthState {
  mode: "dev" | "firebase";
  /** 로그인 없이 예시 데이터로 기능을 확인하는 현재 탭의 공개 체험 세션 */
  demo: boolean;
  loading: boolean;
  user: AuthUser | null;
  startDemo: () => void;
  signIn: () => Promise<void>;
  signInWithEmail: (email: string, password: string, createAccount: boolean) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  /** 인증 메일을 확인한 뒤 사용자 정보와 토큰을 새로 받아 인증 상태를 반영한다. */
  refreshUser: () => Promise<boolean>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

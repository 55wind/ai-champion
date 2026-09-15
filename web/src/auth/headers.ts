import { env } from "../lib/env";
import { getFirebaseIdToken } from "./firebase";

/** 모든 API 요청에 붙는 인증 헤더. dev 모드는 X-Dev-User, firebase 모드는 Bearer ID 토큰. */
export async function getAuthHeaders(): Promise<Record<string, string>> {
  if (env.authMode === "dev" || env.useMock) {
    return { "X-Dev-User": env.devUser };
  }
  const token = await getFirebaseIdToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

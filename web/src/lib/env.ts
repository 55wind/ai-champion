const raw = import.meta.env;

export type AuthMode = "dev" | "firebase";

function resolveAuthMode(): AuthMode {
  const explicit = (raw.VITE_AUTH_MODE as string | undefined)?.trim();
  if (explicit === "dev" || explicit === "firebase") return explicit;
  return raw.VITE_FIREBASE_API_KEY ? "firebase" : "dev";
}

export const env = {
  apiBaseUrl: ((raw.VITE_API_BASE_URL as string | undefined) || "http://localhost:8080").replace(
    /\/+$/,
    "",
  ),
  authMode: resolveAuthMode(),
  devUser: (raw.VITE_DEV_USER as string | undefined) || "dev-user",
  useMock: raw.VITE_USE_MOCK === "true",
  // 임시 공개 운영 중에는 false. 다시 인증을 열 때만 명시적으로 true로 설정한다.
  loginEnabled: raw.VITE_ENABLE_LOGIN === "true",
  // Google 로그인은 Firebase 콘솔에서 제공업체를 켠 뒤에만 노출한다.
  googleSignIn: raw.VITE_ENABLE_GOOGLE_SIGNIN === "true",
  firebase: {
    apiKey: raw.VITE_FIREBASE_API_KEY as string | undefined,
    authDomain: raw.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
    projectId: raw.VITE_FIREBASE_PROJECT_ID as string | undefined,
    appId: raw.VITE_FIREBASE_APP_ID as string | undefined,
  },
} as const;

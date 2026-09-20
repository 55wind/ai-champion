import type { User } from "firebase/auth";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { env } from "../lib/env";
import { beginDemoSession, endDemoSession, isDemoSession } from "../lib/demoSession";
import { AuthContext, type AuthState, type AuthUser } from "./context";
import {
  reloadCurrentUser,
  resendVerificationEmail,
  sendResetEmail,
  signInWithEmailPassword,
  signInWithGoogle,
  signOutFirebase,
  subscribeFirebaseUser,
} from "./firebase";

const isDev = env.authMode === "dev";
const firebaseEnabled = !isDev && env.loginEnabled;

const DEV_USER: AuthUser = { uid: env.devUser, displayName: "개발 사용자", email: null, emailVerified: true };

function toAuthUser(fbUser: User | null): AuthUser | null {
  return fbUser
    ? { uid: fbUser.uid, displayName: fbUser.displayName, email: fbUser.email, emailVerified: fbUser.emailVerified }
    : null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(isDev ? DEV_USER : null);
  const [loading, setLoading] = useState(firebaseEnabled);
  const [demo, setDemo] = useState(() => !isDev && isDemoSession());

  const leaveDemo = useCallback(() => {
    endDemoSession();
    setDemo(false);
  }, []);

  useEffect(() => {
    if (!firebaseEnabled) return;
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    subscribeFirebaseUser((fbUser) => {
      if (fbUser) leaveDemo();
      setUser(toAuthUser(fbUser));
      setLoading(false);
    })
      .then((unsub) => {
        if (cancelled) unsub();
        else unsubscribe = unsub;
      })
      .catch(() => setLoading(false));
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [leaveDemo]);

  // 인증 메일을 누르고 앱으로 돌아오면(다른 탭/창 포함) 자동으로 토큰을 새로 받아 배너가 사라지게 한다.
  useEffect(() => {
    if (isDev || !user || user.emailVerified) return;
    let done = false;
    const refresh = () => {
      if (done || document.visibilityState === "hidden") return;
      void reloadCurrentUser()
        .then((fbUser) => {
          const next = toAuthUser(fbUser);
          if (next?.emailVerified) {
            done = true;
            setUser(next);
          }
        })
        .catch(() => undefined);
    };
    if (new URLSearchParams(window.location.search).get("verified") === "1") {
      const url = new URL(window.location.href);
      url.searchParams.delete("verified");
      window.history.replaceState(null, "", url.toString());
      refresh();
    }
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [user]);

  const value = useMemo<AuthState>(
    () => ({
      mode: isDev ? "dev" : "firebase",
      demo,
      loading,
      user,
      startDemo: () => {
        beginDemoSession();
        setDemo(true);
      },
      signIn: async () => {
        if (!firebaseEnabled) return;
        leaveDemo();
        await signInWithGoogle();
      },
      signInWithEmail: async (email, password, createAccount) => {
        if (!firebaseEnabled) return;
        leaveDemo();
        await signInWithEmailPassword(email, password, createAccount);
      },
      resetPassword: async (email) => {
        if (!firebaseEnabled) return;
        leaveDemo();
        await sendResetEmail(email);
      },
      resendVerification: async () => {
        if (!firebaseEnabled) return;
        await resendVerificationEmail();
      },
      refreshUser: async () => {
        if (!firebaseEnabled) return true;
        const next = toAuthUser(await reloadCurrentUser());
        setUser(next);
        return !!next?.emailVerified;
      },
      signOut: async () => {
        if (!firebaseEnabled) return;
        await signOutFirebase();
      },
    }),
    [demo, leaveDemo, loading, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

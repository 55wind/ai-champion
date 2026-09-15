import type { User } from "firebase/auth";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { env } from "../lib/env";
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

const isDev = env.authMode === "dev" || env.useMock;

const DEV_USER: AuthUser = { uid: env.devUser, displayName: "개발 사용자", email: null, emailVerified: true };

function toAuthUser(fbUser: User | null): AuthUser | null {
  return fbUser
    ? { uid: fbUser.uid, displayName: fbUser.displayName, email: fbUser.email, emailVerified: fbUser.emailVerified }
    : null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(isDev ? DEV_USER : null);
  const [loading, setLoading] = useState(!isDev);

  useEffect(() => {
    if (isDev) return;
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    subscribeFirebaseUser((fbUser) => {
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
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      mode: isDev ? "dev" : "firebase",
      loading,
      user,
      signIn: async () => {
        if (isDev) return;
        await signInWithGoogle();
      },
      signInWithEmail: async (email, password, createAccount) => {
        if (isDev) return;
        await signInWithEmailPassword(email, password, createAccount);
      },
      resetPassword: async (email) => {
        if (isDev) return;
        await sendResetEmail(email);
      },
      resendVerification: async () => {
        if (isDev) return;
        await resendVerificationEmail();
      },
      refreshUser: async () => {
        if (isDev) return true;
        const next = toAuthUser(await reloadCurrentUser());
        setUser(next);
        return !!next?.emailVerified;
      },
      signOut: async () => {
        if (isDev) return;
        await signOutFirebase();
      },
    }),
    [loading, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

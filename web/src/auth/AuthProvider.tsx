import { useEffect, useMemo, useState, type ReactNode } from "react";
import { env } from "../lib/env";
import { AuthContext, type AuthState, type AuthUser } from "./context";
import {
  signInWithEmailPassword,
  signInWithGoogle,
  signOutFirebase,
  subscribeFirebaseUser,
} from "./firebase";

const isDev = env.authMode === "dev" || env.useMock;

const DEV_USER: AuthUser = { uid: env.devUser, displayName: "개발 사용자", email: null };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(isDev ? DEV_USER : null);
  const [loading, setLoading] = useState(!isDev);

  useEffect(() => {
    if (isDev) return;
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    subscribeFirebaseUser((fbUser) => {
      setUser(
        fbUser
          ? { uid: fbUser.uid, displayName: fbUser.displayName, email: fbUser.email }
          : null,
      );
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
      signOut: async () => {
        if (isDev) return;
        await signOutFirebase();
      },
    }),
    [loading, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

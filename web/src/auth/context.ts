import { createContext, useContext } from "react";

export interface AuthUser {
  uid: string;
  displayName: string | null;
  email: string | null;
}

export interface AuthState {
  mode: "dev" | "firebase";
  loading: boolean;
  user: AuthUser | null;
  signIn: () => Promise<void>;
  signInWithEmail: (email: string, password: string, createAccount: boolean) => Promise<void>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

import type { Auth, User } from "firebase/auth";
import { env } from "../lib/env";

// Firebase SDK 는 firebase 모드에서만 동적으로 불러와 dev 번들을 가볍게 유지한다.
let authPromise: Promise<Auth> | null = null;

export function getFirebaseAuth(): Promise<Auth> {
  if (!authPromise) {
    authPromise = (async () => {
      const [{ initializeApp }, { getAuth }] = await Promise.all([
        import("firebase/app"),
        import("firebase/auth"),
      ]);
      const app = initializeApp({
        apiKey: env.firebase.apiKey,
        authDomain: env.firebase.authDomain,
        projectId: env.firebase.projectId,
        appId: env.firebase.appId,
      });
      return getAuth(app);
    })();
  }
  return authPromise;
}

export async function signInWithGoogle(): Promise<void> {
  const auth = await getFirebaseAuth();
  const { GoogleAuthProvider, signInWithPopup } = await import("firebase/auth");
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  await signInWithPopup(auth, provider);
}

export async function signInWithEmailPassword(
  email: string,
  password: string,
  createAccount: boolean,
): Promise<void> {
  const auth = await getFirebaseAuth();
  const { createUserWithEmailAndPassword, sendEmailVerification, signInWithEmailAndPassword } = await import(
    "firebase/auth"
  );
  if (createAccount) {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await sendEmailVerification(cred.user, verificationSettings());
  } else {
    await signInWithEmailAndPassword(auth, email, password);
  }
}

export async function sendResetEmail(email: string): Promise<void> {
  const auth = await getFirebaseAuth();
  const { sendPasswordResetEmail } = await import("firebase/auth");
  await sendPasswordResetEmail(auth, email);
}

/** 인증을 마치면 앱으로 돌아오게 한다. 돌아온 화면에서 토큰을 새로 받아 인증 상태를 반영한다. */
function verificationSettings() {
  return { url: `${window.location.origin}/checks?verified=1`, handleCodeInApp: false };
}

export async function resendVerificationEmail(): Promise<void> {
  const auth = await getFirebaseAuth();
  const { sendEmailVerification } = await import("firebase/auth");
  if (auth.currentUser) await sendEmailVerification(auth.currentUser, verificationSettings());
}

export async function reloadCurrentUser(): Promise<User | null> {
  const auth = await getFirebaseAuth();
  const user = auth.currentUser;
  if (!user) return null;
  await user.reload();
  await user.getIdToken(true); // email_verified 클레임을 새 토큰에 반영
  return auth.currentUser;
}

export async function signOutFirebase(): Promise<void> {
  const auth = await getFirebaseAuth();
  const { signOut } = await import("firebase/auth");
  await signOut(auth);
}

export async function subscribeFirebaseUser(cb: (user: User | null) => void): Promise<() => void> {
  const auth = await getFirebaseAuth();
  const { onAuthStateChanged } = await import("firebase/auth");
  return onAuthStateChanged(auth, cb);
}

export async function getFirebaseIdToken(): Promise<string | null> {
  const auth = await getFirebaseAuth();
  const user = auth.currentUser;
  return user ? user.getIdToken() : null;
}

/** 토큰을 새로 받는다. 갱신했으면 true. (이메일 인증 직후 403 복구용) */
export async function refreshIdToken(): Promise<boolean> {
  if (!env.firebase.apiKey) return false;
  try {
    const user = await reloadCurrentUser();
    return !!user;
  } catch {
    return false;
  }
}

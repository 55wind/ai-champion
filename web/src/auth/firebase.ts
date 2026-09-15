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
  const { createUserWithEmailAndPassword, signInWithEmailAndPassword } = await import("firebase/auth");
  if (createAccount) await createUserWithEmailAndPassword(auth, email, password);
  else await signInWithEmailAndPassword(auth, email, password);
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

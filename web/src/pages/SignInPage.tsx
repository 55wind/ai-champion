import { ActionButton, Box, Divider, Text, VisuallyHidden, VStack } from "@seed-design/react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/context";
import { BrandLogo } from "../components/BrandLogo";
import { Card } from "../components/common";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { Callout } from "../components/seed/callout";
import { IconCheckmarkCircleFill, IconExclamationmarkCircleFill } from "../components/seed/icons";
import { TextField, TextFieldInput } from "../components/seed/text-field";
import { env } from "../lib/env";
import { PASSWORD_RULE, passwordProblem } from "../lib/password";

type Mode = "signin" | "signup" | "reset";

const AUTH_ERRORS: Record<string, string> = {
  // 계정 존재 여부를 드러내지 않는 문구를 쓴다.
  "auth/invalid-credential": "이메일 또는 비밀번호가 올바르지 않습니다.",
  "auth/wrong-password": "이메일 또는 비밀번호가 올바르지 않습니다.",
  "auth/user-not-found": "이메일 또는 비밀번호가 올바르지 않습니다.",
  "auth/invalid-email": "이메일 형식이 올바르지 않습니다.",
  "auth/email-already-in-use": "가입할 수 없는 이메일입니다. 이미 계정이 있다면 로그인해 주세요.",
  "auth/weak-password": "비밀번호 규칙을 확인해 주세요.",
  "auth/password-does-not-meet-requirements": "비밀번호 규칙을 확인해 주세요.",
  "auth/too-many-requests": "시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.",
  "auth/operation-not-allowed": "이 로그인 방식은 아직 활성화되지 않았습니다.",
};

function messageOf(e: unknown): string | null {
  const code = (e as { code?: string })?.code ?? "";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return null;
  return AUTH_ERRORS[code] ?? "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.";
}

const TITLES: Record<Mode, string> = {
  signin: "내 아이디어, 근거로 판단해요",
  signup: "계정 만들기",
  reset: "비밀번호 재설정",
};

export function SignInPage() {
  useDocumentTitle("로그인");
  const { signIn, signInWithEmail, resetPassword } = useAuth();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [touched, setTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const switchMode = (next: Mode) => {
    // 화면을 바꿀 때 이전 화면의 오류·안내를 지운다(QA L8).
    setMode(next);
    setError(null);
    setNotice(null);
    setTouched(false);
    setPassword("");
    setConfirm("");
  };

  const pwProblem = mode === "signup" ? passwordProblem(password) : null;
  const confirmProblem = mode === "signup" && confirm !== password ? "비밀번호가 서로 달라요." : null;
  const emailProblem = email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? "이메일 형식이 올바르지 않아요." : null;

  const run = async (fn: () => Promise<void>) => {
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setPending(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (emailProblem || !email) return;
    if (mode === "reset") {
      void run(async () => {
        await resetPassword(email.trim());
        // 계정 존재 여부를 드러내지 않도록 항상 같은 안내를 보여준다.
        setNotice("입력한 이메일로 가입된 계정이 있다면 비밀번호 재설정 메일을 보냈어요. 받은편지함을 확인해 주세요.");
      });
      return;
    }
    if (mode === "signup" && (pwProblem || confirmProblem)) return;
    if (mode === "signin" && !password) return;
    void run(() => signInWithEmail(email.trim(), password, mode === "signup"));
  };

  const showPwError = touched && !!pwProblem;
  const showConfirmError = touched && !!confirmProblem;
  const showEmailError = touched && (!!emailProblem || !email);

  return (
    <VStack as="main" minHeight="100dvh" justify="center" align="center" paddingX="x4" paddingY="x10">
      <Box width="full" maxWidth="420px">
        <Box mb="x3">
          <Link to="/intro" className="bp-link">
            ← 서비스 소개 보기
          </Link>
        </Box>
        <Card padding="x8">
          <VStack gap="x6">
            <VStack gap="x3">
              <BrandLogo size={36} />
              <Text as="h1" textStyle="t7Bold" color="fg.neutral">
                {TITLES[mode]}
              </Text>
              {mode === "signin" && (
                <Text as="p" textStyle="t4Regular" color="fg.neutralMuted">
                  특허·논문·제품·과거 수상작에서 유사 사례를 찾고, 공모전 공식 심사 기준으로 모의 평가합니다. 아이디어를
                  대신 만들어 주지 않아요.
                </Text>
              )}
              {mode === "reset" && (
                <Text as="p" textStyle="t4Regular" color="fg.neutralMuted">
                  가입한 이메일을 입력하면 비밀번호를 다시 설정할 수 있는 링크를 보내드려요.
                </Text>
              )}
            </VStack>

            {/* 로그인 실패·안내는 화면 낭독기에 즉시 전달한다(QA M5).
                라이브 영역은 항상 존재해야 하지만, 비어 있을 때 줄 간격을 차지하지 않도록 레이아웃에서 뺀다. */}
            <VisuallyHidden role="alert" aria-live="assertive">
              {error ?? ""}
            </VisuallyHidden>
            <VisuallyHidden role="status" aria-live="polite">
              {notice ?? ""}
            </VisuallyHidden>
            {error && (
              <Callout tone="critical" prefixIcon={<IconExclamationmarkCircleFill />} description={error} aria-hidden />
            )}
            {notice && (
              <Callout tone="positive" prefixIcon={<IconCheckmarkCircleFill />} description={notice} aria-hidden />
            )}

            <form onSubmit={submit} noValidate>
              <VStack gap="x4">
                <TextField
                  label="이메일"
                  required
                  value={email}
                  onValueChange={({ value }) => setEmail(value)}
                  invalid={showEmailError || (!!error && mode === "signin")}
                  errorMessage={showEmailError ? (emailProblem ?? "이메일을 입력해 주세요.") : undefined}
                >
                  <TextFieldInput type="email" autoComplete="email" placeholder="name@example.com" />
                </TextField>

                {mode !== "reset" && (
                  <TextField
                    label="비밀번호"
                    required
                    value={password}
                    onValueChange={({ value }) => setPassword(value)}
                    description={mode === "signup" ? PASSWORD_RULE : undefined}
                    invalid={showPwError || (!!error && mode === "signin")}
                    errorMessage={showPwError ? pwProblem : undefined}
                  >
                    <TextFieldInput
                      type="password"
                      autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    />
                  </TextField>
                )}

                {mode === "signup" && (
                  <TextField
                    label="비밀번호 확인"
                    required
                    value={confirm}
                    onValueChange={({ value }) => setConfirm(value)}
                    invalid={showConfirmError}
                    errorMessage={showConfirmError ? confirmProblem : undefined}
                  >
                    <TextFieldInput type="password" autoComplete="new-password" />
                  </TextField>
                )}

                <ActionButton type="submit" variant="brandSolid" size="large" loading={pending}>
                  {mode === "signup" ? "가입하고 인증 메일 받기" : mode === "reset" ? "재설정 메일 보내기" : "로그인"}
                </ActionButton>

                <VStack gap="x1">
                  {mode === "signin" && (
                    <>
                      <ActionButton type="button" variant="ghost" size="medium" onClick={() => switchMode("signup")}>
                        처음이신가요? 이메일로 가입하기
                      </ActionButton>
                      <ActionButton type="button" variant="ghost" size="medium" onClick={() => switchMode("reset")}>
                        비밀번호를 잊으셨나요?
                      </ActionButton>
                    </>
                  )}
                  {mode !== "signin" && (
                    <ActionButton type="button" variant="ghost" size="medium" onClick={() => switchMode("signin")}>
                      로그인으로 돌아가기
                    </ActionButton>
                  )}
                </VStack>
              </VStack>
            </form>

            {env.googleSignIn && mode === "signin" && (
              <>
                <Divider />
                <ActionButton variant="neutralWeak" size="large" loading={pending} onClick={() => void run(signIn)}>
                  Google 계정으로 계속하기
                </ActionButton>
              </>
            )}
          </VStack>
        </Card>
      </Box>
    </VStack>
  );
}

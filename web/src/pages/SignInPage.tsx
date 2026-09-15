import { ActionButton, Box, Divider, Text, VStack } from "@seed-design/react";
import { useState, type FormEvent } from "react";
import { useAuth } from "../auth/context";
import { Card } from "../components/common";
import { Callout } from "../components/seed/callout";
import { IconExclamationmarkCircleFill } from "../components/seed/icons";
import { TextField, TextFieldInput } from "../components/seed/text-field";
import { env } from "../lib/env";

const AUTH_ERRORS: Record<string, string> = {
  "auth/invalid-credential": "이메일 또는 비밀번호가 올바르지 않습니다.",
  "auth/invalid-email": "이메일 형식이 올바르지 않습니다.",
  "auth/email-already-in-use": "이미 가입된 이메일입니다. 로그인해 주세요.",
  "auth/weak-password": "비밀번호는 6자 이상이어야 합니다.",
  "auth/too-many-requests": "시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.",
  "auth/operation-not-allowed": "이 로그인 방식은 아직 활성화되지 않았습니다.",
};

function messageOf(e: unknown): string | null {
  const code = (e as { code?: string })?.code ?? "";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return null;
  return AUTH_ERRORS[code] ?? "로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.";
}

export function SignInPage() {
  const { signIn, signInWithEmail } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setPending(true);
    setError(null);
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
    void run(() => signInWithEmail(email.trim(), password, mode === "signup"));
  };

  return (
    <VStack minHeight="100dvh" justify="center" align="center" paddingX="x4" paddingY="x10">
      <Box width="full" maxWidth="420px">
        <Card padding="x8">
          <VStack gap="x6">
            <VStack gap="x2">
              <Text textStyle="t2Bold" color="fg.brand">
                브레인파트너
              </Text>
              <Text as="h1" textStyle="t8Bold" color="fg.neutral">
                내 아이디어, 근거로 판단해요
              </Text>
              <Text as="p" textStyle="t4Regular" color="fg.neutralMuted">
                특허·논문·제품·과거 수상작에서 유사 사례를 찾고, 공모전 공식 심사 기준으로 모의 평가합니다.
                아이디어를 대신 만들어 주지 않아요.
              </Text>
            </VStack>
            {error && (
              <Callout tone="critical" prefixIcon={<IconExclamationmarkCircleFill />} description={error} />
            )}
            <form onSubmit={submit}>
              <VStack gap="x4">
                <TextField label="이메일" required value={email} onValueChange={({ value }) => setEmail(value)}>
                  <TextFieldInput type="email" autoComplete="email" placeholder="name@example.com" />
                </TextField>
                <TextField
                  label="비밀번호"
                  required
                  value={password}
                  onValueChange={({ value }) => setPassword(value)}
                  description={mode === "signup" ? "6자 이상 입력해 주세요." : undefined}
                >
                  <TextFieldInput
                    type="password"
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  />
                </TextField>
                <ActionButton
                  type="submit"
                  variant="brandSolid"
                  size="large"
                  loading={pending}
                  disabled={!email || password.length < 6}
                >
                  {mode === "signup" ? "가입하고 시작하기" : "로그인"}
                </ActionButton>
                <ActionButton
                  type="button"
                  variant="ghost"
                  size="medium"
                  onClick={() => setMode(mode === "signup" ? "signin" : "signup")}
                >
                  {mode === "signup" ? "이미 계정이 있어요" : "처음이신가요? 이메일로 가입하기"}
                </ActionButton>
              </VStack>
            </form>
            {env.googleSignIn && (
              <>
                <Divider />
                <ActionButton
                  variant="neutralWeak"
                  size="large"
                  loading={pending}
                  onClick={() => void run(signIn)}
                >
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

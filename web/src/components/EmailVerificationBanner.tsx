import { ActionButton, Box, HStack, Text, VStack } from "@seed-design/react";
import { useState } from "react";
import { useAuth } from "../auth/context";
import { Card } from "./common";

/** 이메일 미인증 계정 안내. 미공개 아이디어 보호를 위해 인증 후에만 업로드·검증을 요청할 수 있다(QA M6). */
export function EmailVerificationBanner() {
  const { mode, user, resendVerification, refreshUser } = useAuth();
  const [pending, setPending] = useState<"resend" | "check" | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (mode !== "firebase" || !user || user.emailVerified) return null;

  const run = async (kind: "resend" | "check") => {
    setPending(kind);
    setMessage(null);
    try {
      if (kind === "resend") {
        await resendVerification();
        setMessage(`${user.email ?? "가입한 이메일"}로 인증 메일을 다시 보냈어요.`);
      } else {
        const ok = await refreshUser();
        setMessage(ok ? "인증이 확인됐어요." : "아직 인증이 확인되지 않았어요. 메일의 링크를 누른 뒤 다시 확인해 주세요.");
      }
    } catch (e) {
      const code = (e as { code?: string })?.code ?? "";
      setMessage(
        code === "auth/too-many-requests"
          ? "인증 메일을 너무 자주 보냈어요. 잠시 후 다시 시도해 주세요. 이미 받은 메일의 링크도 그대로 쓸 수 있어요."
          : "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.",
      );
    } finally {
      setPending(null);
    }
  };

  return (
    <Box mb="x4">
      <Card padding="x4" borderColor="stroke.warningWeak">
        <VStack gap="x3">
          <VStack gap="x1">
            <Text as="h2" textStyle="t4Bold" color="fg.neutral">
              이메일 인증이 필요해요
            </Text>
            <Text as="p" textStyle="t3Regular" color="fg.neutralMuted">
              미공개 아이디어를 보호하기 위해 인증을 마친 계정만 파일 업로드와 새 검증을 할 수 있어요. 받은편지함의 인증
              메일에서 링크를 누르면 이 화면으로 돌아와 자동으로 확인돼요.
            </Text>
          </VStack>
          <HStack gap="x2" wrap>
            <ActionButton size="small" variant="neutralWeak" loading={pending === "resend"} onClick={() => void run("resend")}>
              인증 메일 다시 보내기
            </ActionButton>
            <ActionButton size="small" variant="brandSolid" loading={pending === "check"} onClick={() => void run("check")}>
              인증 완료 확인
            </ActionButton>
          </HStack>
          <Text as="p" textStyle="t3Regular" color="fg.neutral" role="status" aria-live="polite">
            {message ?? ""}
          </Text>
        </VStack>
      </Card>
    </Box>
  );
}

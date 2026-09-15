import { ActionButton, Box, Text, VStack } from "@seed-design/react";
import { useState } from "react";
import { useAuth } from "../auth/context";
import { Card } from "../components/common";
import { Callout } from "../components/seed/callout";
import { IconExclamationmarkCircleFill } from "../components/seed/icons";

export function SignInPage() {
  const { signIn } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handle = async () => {
    setPending(true);
    setError(null);
    try {
      await signIn();
    } catch (e) {
      const code = (e as { code?: string })?.code;
      if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
        setError("로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.");
      }
    } finally {
      setPending(false);
    }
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
            <ActionButton variant="brandSolid" size="large" loading={pending} onClick={() => void handle()}>
              Google 계정으로 계속하기
            </ActionButton>
          </VStack>
        </Card>
      </Box>
    </VStack>
  );
}

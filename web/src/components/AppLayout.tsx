import { ActionButton, Box, HStack, Text } from "@seed-design/react";
import { Link, Outlet } from "react-router-dom";
import { useAuth } from "../auth/context";
import { env } from "../lib/env";
import { BrandLogo } from "./BrandLogo";
import { EmailVerificationBanner } from "./EmailVerificationBanner";
import { Callout } from "./seed/callout";
import { IconInfoCircleFill } from "./seed/icons";

export const CONTENT_MAX_WIDTH = "960px";

export function AppLayout() {
  const { user, mode, signOut } = useAuth();

  return (
    <>
      <header className="bp-header">
        <HStack
          maxWidth={CONTENT_MAX_WIDTH}
          marginX="auto"
          paddingX={{ base: "x4", md: "x6" }}
          height="56px"
          align="center"
          justify="space-between"
          gap="x3"
        >
          <Link to="/" className="bp-card-link" aria-label="브레인파트너 홈">
            <BrandLogo />
          </Link>
          <HStack gap="x2" align="center">
            {user && (
              <Box display={{ base: "none", sm: "block" }}>
                <Text textStyle="t3Regular" color="fg.neutralMuted" maxLines={1}>
                  {user.displayName ?? user.email ?? user.uid}
                </Text>
              </Box>
            )}
            {mode === "firebase" && user && (
              <ActionButton variant="neutralWeak" size="small" onClick={() => void signOut()}>
                로그아웃
              </ActionButton>
            )}
          </HStack>
        </HStack>
      </header>
      <Box
        as="main"
        maxWidth={CONTENT_MAX_WIDTH}
        marginX="auto"
        paddingX={{ base: "x4", md: "x6" }}
        paddingTop={{ base: "x5", md: "x8" }}
        paddingBottom="x16"
      >
        {env.useMock && (
          <Box mb="x4">
            <Callout
              tone="informative"
              prefixIcon={<IconInfoCircleFill />}
              description="개발용 목(mock) 데이터로 실행 중입니다. 표시되는 문헌·링크는 예시입니다."
            />
          </Box>
        )}
        <EmailVerificationBanner />
        <Outlet />
      </Box>
    </>
  );
}

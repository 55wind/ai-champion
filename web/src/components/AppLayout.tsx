import { ActionButton, Box, HStack, Text } from "@seed-design/react";
import { Link, Outlet } from "react-router-dom";
import { useAuth } from "../auth/context";
import { env } from "../lib/env";
import { Callout } from "./seed/callout";
import { IconInfoCircleFill } from "./seed/icons";

export const CONTENT_MAX_WIDTH = "960px";

function BrandMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden>
      <rect width="28" height="28" rx="8" fill="var(--seed-color-bg-brand-solid)" />
      <text
        x="14"
        y="19.5"
        textAnchor="middle"
        fontSize="16"
        fontWeight="800"
        fontFamily="var(--seed-font-family)"
        fill="var(--seed-color-palette-static-white)"
      >
        B
      </text>
    </svg>
  );
}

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
            <HStack gap="x2" align="center">
              <BrandMark />
              <Text textStyle="t5Bold" color="fg.neutral">
                브레인파트너
              </Text>
            </HStack>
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
        <Outlet />
      </Box>
    </>
  );
}

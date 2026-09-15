import { HStack, Text } from "@seed-design/react";

/** 브레인파트너 로고. 파비콘(public/favicon.svg)과 같은 이미지를 쓴다. */
export function BrandLogo({ size = 28, showName = true }: { size?: number; showName?: boolean }) {
  return (
    <HStack gap="x2" align="center">
      <img src="/favicon.svg" width={size} height={size} alt={showName ? "" : "브레인파트너"} style={{ display: "block" }} />
      {showName && (
        <Text textStyle={size >= 36 ? "t6Bold" : "t5Bold"} color="fg.neutral">
          브레인파트너
        </Text>
      )}
    </HStack>
  );
}

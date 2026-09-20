import { useEffect } from "react";

export const SITE_NAME = "브레인파트너";

/**
 * 화면마다 문서 제목을 바꾼다.
 * SPA 라 라우트가 바뀌어도 제목이 그대로면 탭 목록·방문 기록·스크린리더에서 화면을 구분할 수 없다.
 * title 이 비어 있으면(자료 로딩 중 등) 서비스 이름만 남긴다.
 */
export function useDocumentTitle(title?: string | null) {
  useEffect(() => {
    document.title = title ? `${title} | ${SITE_NAME}` : SITE_NAME;
  }, [title]);
}

import { ActionButton } from "@seed-design/react";
import { useNavigate } from "react-router-dom";
import { EmptyState } from "../components/common";

export function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <EmptyState
      title="페이지를 찾을 수 없어요"
      description="주소가 바뀌었거나 삭제된 페이지입니다."
      action={
        <ActionButton variant="neutralWeak" onClick={() => navigate("/")}>
          홈으로
        </ActionButton>
      }
    />
  );
}

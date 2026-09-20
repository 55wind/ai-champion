import { useNavigate } from "react-router-dom";
import { GrayBand, PageHero } from "../components/SubPage";
import { useDocumentTitle } from "../lib/useDocumentTitle";

export function NotFoundPage() {
  useDocumentTitle("페이지를 찾을 수 없어요");
  const navigate = useNavigate();
  return (
    <>
      <PageHero en="404" ko="페이지를 찾을 수 없어요" lead="주소가 바뀌었거나 삭제된 페이지입니다." />
      <GrayBand>
        <div className="bp-center">
          <button type="button" className="bp-pill bp-pill-point bp-pill-lg" onClick={() => navigate("/checks")}>
            홈으로
          </button>
        </div>
      </GrayBand>
    </>
  );
}

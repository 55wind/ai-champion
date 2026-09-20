import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/context";
import { env } from "../lib/env";

export function SiteHeader() {
  const { user, mode, demo, startDemo, signOut } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const intro = pathname === "/" || pathname === "/intro";
  const publicAccess = !env.loginEnabled || (demo && !user);
  const canUseApp = !!user || publicAccess;

  const beginPublicSession = () => {
    if (!user && !demo) startDemo();
  };

  const enterDemo = () => {
    startDemo();
    navigate("/checks");
  };

  const handleSignOut = async () => {
    await signOut();
    navigate("/", { replace: true });
  };

  return (
    <header className="bp-header">
      <div className="bp-header-in">
        <Link to="/" className="bp-logo" aria-label="브레인파트너 서비스 소개">
          <img src="/favicon.svg" alt="" width={34} height={34} />
          <span>브레인파트너</span>
        </Link>
        <nav className="bp-nav" aria-label="주요 메뉴">
          <Link to="/" className={`bp-nav-link${intro ? " active" : ""}`} aria-current={intro ? "page" : undefined}>
            서비스 소개
          </Link>
          {canUseApp ? (
            <>
              <Link
                to="/checks"
                onClick={beginPublicSession}
                className={`bp-nav-link${pathname === "/checks" || pathname.startsWith("/assessments/") ? " active" : ""}`}
                aria-current={pathname === "/checks" || pathname.startsWith("/assessments/") ? "page" : undefined}
              >
                {publicAccess ? "기능 둘러보기" : "내 검증"}
              </Link>
              <NavLink to="/new" className="bp-pill bp-pill-point" onClick={beginPublicSession}>
                + 새 검증
              </NavLink>
            </>
          ) : (
            <button type="button" className="bp-nav-link bp-nav-button" onClick={enterDemo}>
              기능 둘러보기
            </button>
          )}
        </nav>
        <div className="bp-header-actions">
          {user && <span className="bp-user">{user.displayName ?? user.email ?? user.uid}</span>}
          {publicAccess && !user && <span className="bp-user">체험 사용자</span>}
          {env.loginEnabled && mode === "firebase" && user ? (
            <button type="button" className="bp-pill bp-pill-line" onClick={() => void handleSignOut()}>
              로그아웃
            </button>
          ) : env.loginEnabled && !user ? (
            <Link to="/login" className="bp-pill bp-pill-line">
              로그인
            </Link>
          ) : null}
        </div>
      </div>
    </header>
  );
}

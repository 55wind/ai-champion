import { Link, NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../auth/context";

export function SiteHeader() {
  const { user, mode, signOut } = useAuth();
  const { pathname } = useLocation();
  const intro = pathname === "/intro" || (pathname === "/" && !user);
  return (
    <header className="bp-header">
      <div className="bp-header-in">
        <Link to="/intro" className="bp-logo" aria-label="브레인파트너 서비스 소개">
          <img src="/favicon.svg" alt="" width={34} height={34} />
          <span>브레인파트너</span>
        </Link>
        <nav className="bp-nav" aria-label="주요 메뉴">
          <Link to="/intro" className={`bp-nav-link${intro ? " active" : ""}`} aria-current={intro ? "page" : undefined}>서비스 소개</Link>
          <Link to="/" className={`bp-nav-link${!intro && pathname !== "/new" && pathname !== "/login" ? " active" : ""}`} aria-current={!intro && (pathname === "/" || pathname.startsWith("/assessments/")) ? "page" : undefined}>내 검증</Link>
          <NavLink to="/new" className="bp-pill bp-pill-point">+ 새 검증</NavLink>
        </nav>
        <div className="bp-header-actions">
          {user && <span className="bp-user">{user.displayName ?? user.email ?? user.uid}</span>}
          {mode === "firebase" && user ? (
            <button type="button" className="bp-pill bp-pill-line" onClick={() => void signOut()}>로그아웃</button>
          ) : !user ? <Link to="/login" className="bp-pill bp-pill-line">로그인</Link> : null}
        </div>
      </div>
    </header>
  );
}

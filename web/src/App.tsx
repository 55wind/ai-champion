import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/context";
import { AuthProvider } from "./auth/AuthProvider";
import { AppLayout } from "./components/AppLayout";
import { RequireAuth } from "./components/RequireAuth";
import { SnackbarProvider } from "./components/seed/snackbar";
import { AssessmentDetailRoute } from "./pages/AssessmentDetailPage";
import { HomePage } from "./pages/HomePage";
import { NewAssessmentPage } from "./pages/NewAssessmentPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { SignInPage } from "./pages/SignInPage";
import { Landing } from "./landing/Landing";
import { useScrollToTop } from "./lib/useScrollToTop";
import { env } from "./lib/env";

function ScrollToTop() {
  useScrollToTop();
  return null;
}

function LoginRoute() {
  const { loading, user } = useAuth();
  if (!env.loginEnabled) return <Navigate to="/" replace />;
  if (loading) return null;
  return user ? <Navigate to="/checks" replace /> : <SignInPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <SnackbarProvider>
        <BrowserRouter>
          <ScrollToTop />
          <Routes>
            <Route index element={<Landing />} />
            <Route path="intro" element={<Navigate to="/" replace />} />
            <Route path="login" element={<LoginRoute />} />
            <Route
              element={
                <RequireAuth>
                  <AppLayout />
                </RequireAuth>
              }
            >
              <Route path="checks" element={<HomePage />} />
              <Route path="new" element={<NewAssessmentPage />} />
              <Route path="assessments/:id" element={<AssessmentDetailRoute />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </SnackbarProvider>
    </AuthProvider>
  );
}

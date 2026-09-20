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

function ScrollToTop() {
  useScrollToTop();
  return null;
}

function LoginRoute() {
  const { loading, user } = useAuth();
  if (loading) return null;
  return user ? <Navigate to="/" replace /> : <SignInPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <SnackbarProvider>
        <BrowserRouter>
          <ScrollToTop />
          <Routes>
            <Route path="intro" element={<Landing />} />
            <Route path="login" element={<LoginRoute />} />
            <Route
              element={
                <RequireAuth>
                  <AppLayout />
                </RequireAuth>
              }
            >
              <Route index element={<HomePage />} />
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

import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./auth/AuthProvider";
import { AppLayout } from "./components/AppLayout";
import { RequireAuth } from "./components/RequireAuth";
import { SnackbarProvider } from "./components/seed/snackbar";
import { AssessmentDetailRoute } from "./pages/AssessmentDetailPage";
import { HomePage } from "./pages/HomePage";
import { NewAssessmentPage } from "./pages/NewAssessmentPage";
import { NotFoundPage } from "./pages/NotFoundPage";

export default function App() {
  return (
    <AuthProvider>
      <SnackbarProvider>
        <BrowserRouter>
          <Routes>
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

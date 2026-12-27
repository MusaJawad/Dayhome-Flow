import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import AppShell from "./components/AppShell";
import PageEffects from "./components/PageEffects";
import { ToastProvider } from "./components/Toast";
import AttendancePage from "./pages/AttendancePage";
import AuthPage from "./pages/AuthPage";
import ChildrenPage from "./pages/ChildrenPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import InvoicePage from "./pages/InvoicePage";
import LandingPage from "./pages/LandingPage";
import PrivacyPage from "./pages/PrivacyPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import ScanPage from "./pages/ScanPage";
import SheetPage from "./pages/SheetPage";
import SettingsPage from "./pages/SettingsPage";
import TermsPage from "./pages/TermsPage";
import TodayPage from "./pages/TodayPage";
import VerifyEmailPage from "./pages/VerifyEmailPage";

function App() {
  return (
    <BrowserRouter>
      <PageEffects />
      <ToastProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<AuthPage key="login" mode="login" />} />
          <Route path="/signup" element={<AuthPage key="signup" mode="signup" />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/auth" element={<Navigate to="/login" replace />} />

          <Route element={<AppShell />}>
            <Route path="/today" element={<TodayPage />} />
            <Route path="/attendance" element={<AttendancePage />} />
            <Route path="/scan" element={<ScanPage />} />
            <Route path="/sheet" element={<SheetPage />} />
            <Route path="/children" element={<ChildrenPage />} />
            <Route path="/invoices" element={<InvoicePage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>

          <Route path="/dashboard" element={<Navigate to="/today" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;

import { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { HomeWaveCanvas } from './components/HomeWaveCanvas';
import { Sidebar } from './components/Sidebar';
import { ToastViewport } from './components/ToastViewport';
import { Topbar } from './components/Topbar';
import { AppDataProvider } from './context/AppDataContext';
import { AuthProvider } from './context/AuthContext';
import { I18nProvider } from './context/I18nContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AiFailedPage } from './pages/AiFailedPage';
import { AiReportDetailPage } from './pages/AiReportDetailPage';
import { AiReportsPage } from './pages/AiReportsPage';
import { AiVerifyingPage } from './pages/AiVerifyingPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { ReportDetailPage } from './pages/ReportDetailPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { SandboxListPage } from './pages/SandboxListPage';
import { SchedulerPage } from './pages/SchedulerPage';
import { SettingsPage } from './pages/SettingsPage';
import { SignupPage } from './pages/SignupPage';

function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
  const pageStageRef = useRef<HTMLDivElement | null>(null);
  const pageBodyRef = useRef<HTMLElement | null>(null);
  const location = useLocation();
  const navigate = useNavigate();

  const isLoginPage = /^\/login\/?$/.test(location.pathname);
  const isSignupPage = /^\/signup\/?$/.test(location.pathname);
  const isResetPasswordPage = /^\/reset-password\/?$/.test(location.pathname);
  const isAuthPage = isLoginPage || isSignupPage || isResetPasswordPage;
  const isHome = location.pathname === '/';

  useEffect(() => {
    if (pageBodyRef.current) {
      pageBodyRef.current.scrollLeft = 0;
    }
  }, [location.pathname]);

  // Legacy query/hash report deep-link support (?sandbox_uuid=... or #report=...)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const fromQuery = params.get('sandbox_uuid')?.trim();
    if (fromQuery) {
      navigate(`/reports/${encodeURIComponent(fromQuery)}`, { replace: true });
      return;
    }
    const hashMatch = (location.hash || '').match(/^#report=([^&]+)/);
    if (hashMatch) {
      const id = decodeURIComponent(hashMatch[1]).trim();
      if (id) navigate(`/reports/${encodeURIComponent(id)}`, { replace: true });
    }
  }, [location.search, location.hash, navigate]);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    if (isAuthPage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        navigate('/', { state: { focusSearch: Date.now() } });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAuthPage, navigate]);

  if (isAuthPage) {
    return (
      <>
        {isSignupPage ? <SignupPage /> : isResetPasswordPage ? <ResetPasswordPage /> : <LoginPage />}
        <ToastViewport />
      </>
    );
  }

  return (
    <div className={`cf-app-grid${collapsed ? ' collapsed' : ''}`} id="appGrid">
      <Sidebar collapsed={collapsed} onToggleCollapse={() => setCollapsed((prev) => !prev)} />

      <div className="cf-main-column" id="top">
        <Topbar />

        <div ref={pageStageRef} className={`cf-page-stage${isHome ? ' is-home' : ''}`}>
          <HomeWaveCanvas active={isHome} hostRef={pageStageRef} />

          <main
            ref={pageBodyRef}
            className={`cf-page-body${isHome ? ' is-home' : ''}`}
            id="pageBody"
          >
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/scheduler" element={<SchedulerPage />} />
              <Route path="/running" element={<SandboxListPage filter="running" />} />
              <Route path="/reports" element={<SandboxListPage filter="completed" />} />
              <Route path="/reports/:uuid" element={<ReportDetailPage />} />
              <Route path="/failed" element={<SandboxListPage filter="failed" />} />
              <Route path="/ai-verifying" element={<AiVerifyingPage />} />
              <Route path="/ai-reports" element={<AiReportsPage />} />
              <Route path="/ai-reports/:uuid" element={<AiReportDetailPage />} />
              <Route path="/ai-failed" element={<AiFailedPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>
      </div>

      <ToastViewport />
    </div>
  );
}

export function App() {
  return (
    <I18nProvider>
      <BrowserRouter>
        <ToastProvider>
          <ThemeProvider>
            <AuthProvider>
              <AppDataProvider>
                <AppShell />
              </AppDataProvider>
            </AuthProvider>
          </ThemeProvider>
        </ToastProvider>
      </BrowserRouter>
    </I18nProvider>
  );
}

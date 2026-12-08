import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, useLocation, Navigate } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { HomePage } from './pages/HomePage';
import { ServicesPage } from './pages/ServicesPage';
import { ResourcesPage } from './pages/ResourcesPage';
import { ArticlesPage } from './pages/ArticlesPage';
import { ContactPage } from './pages/ContactPage';
import { AboutPage } from './pages/AboutPage';
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage';
import { TermsOfUsePage } from './pages/TermsOfUsePage';
import { DisclaimerPage } from './pages/DisclaimerPage';
import { PsychologistDashboard } from './pages/PsychologistDashboard';
import { AdminDashboard } from './pages/AdminDashboard';
import { PatientPortal } from './pages/PatientPortal';
import { PinUnlockModal } from './components/PinUnlockModal';
import { BookingModal } from './components/BookingModal';
import { InterventionPlayerModal } from './components/InterventionPlayerModal';
import { ArticleModal } from './components/ArticleModal';
import { AuthModal } from './components/AuthModal';
import { ProtectedRoute } from './components/ProtectedRoute';
import { RealtimeToast } from './components/RealtimeToast';
import { ConfirmDialog } from './components/ConfirmDialog';

// Dynamic role-based router for generic /portal or /dashboard paths
const RolePortalRedirect: React.FC = () => {
  const { currentUser, isAdmin } = useApp();
  if (!currentUser) {
    return <Navigate to="/" replace />;
  }
  return <Navigate to={isAdmin ? '/admin' : '/patient-portal'} replace />;
};

// Auto-scroll to top on route change
const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

export const AppContent: React.FC = () => {
  const { confirmDialog, closeConfirmDialog } = useApp();

  return (
    <div className="flex flex-col min-h-screen bg-[#fafafa] text-[#121212] selection:bg-neutral-900 selection:text-white">
      <ScrollToTop />
      <Navbar />

      <main className="flex-1">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/services" element={<ServicesPage />} />
          <Route path="/resources" element={<ResourcesPage />} />
          <Route path="/interventions" element={<ResourcesPage />} />
          <Route path="/articles" element={<ArticlesPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/privacy" element={<PrivacyPolicyPage />} />
          <Route path="/terms" element={<TermsOfUsePage />} />
          <Route path="/disclaimer" element={<DisclaimerPage />} />
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['admin', 'psychologist']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/psychologist-dashboard"
            element={
              <ProtectedRoute allowedRoles={['admin', 'psychologist']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/patient-portal"
            element={
              <ProtectedRoute allowedRoles={['patient']}>
                <PatientPortal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/patient-dashboard"
            element={
              <ProtectedRoute allowedRoles={['patient']}>
                <PatientPortal />
              </ProtectedRoute>
            }
          />
          <Route path="/portal" element={<RolePortalRedirect />} />
          <Route path="/dashboard" element={<RolePortalRedirect />} />
          {/* Catch-all fallback */}
          <Route path="*" element={<HomePage />} />
        </Routes>
      </main>

      <Footer />

      {/* Global Clinical Interactive Modals & Real-Time Alerts */}
      <PinUnlockModal />
      <BookingModal />
      <InterventionPlayerModal />
      <ArticleModal />
      <AuthModal />
      <RealtimeToast />
      <ConfirmDialog dialog={confirmDialog} onClose={closeConfirmDialog} />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <AppProvider>
      <BrowserRouter>
        <AppContent />
      </BrowserRouter>
    </AppProvider>
  );
};

export default App;

import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { LoginPage, RegisterPage } from './pages/AuthPages';
import { FeedbackDetailPage } from './pages/FeedbackDetailPage';
import { InboxPage } from './pages/InboxPage';
import { LandingPage } from './pages/LandingPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { InstallPage, ProjectSettingsPage } from './pages/ProjectPages';
import { PublicItemPage, PublicRoadmapPage } from './pages/PublicPages';
import { WorkspacePage } from './pages/WorkspacePage';
import { WorkspacesPage } from './pages/WorkspacesPage';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      {/* Public pages: customers see these, no login */}
      <Route path="/roadmap/:publicKey" element={<PublicRoadmapPage />} />
      <Route path="/roadmap/:publicKey/items/:itemId" element={<PublicItemPage />} />

      {/* Everything below needs a logged-in user */}
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/app" element={<WorkspacesPage />} />
          <Route path="/app/workspaces/:workspaceId" element={<WorkspacePage />} />
          <Route path="/app/projects/:projectId/feedback" element={<InboxPage />} />
          <Route path="/app/projects/:projectId/analytics" element={<AnalyticsPage />} />
          <Route path="/app/projects/:projectId/settings" element={<ProjectSettingsPage />} />
          <Route path="/app/projects/:projectId/install" element={<InstallPage />} />
          <Route path="/app/feedback/:feedbackId" element={<FeedbackDetailPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

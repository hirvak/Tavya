import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import AdminShell from '../components/admin/AdminShell';
import AppShell from '../components/layout/AppShell';
import Skeleton from '../components/ui/Skeleton';
import AdminAuditLogs from '../pages/admin/AdminAuditLogs';
import AdminDashboard from '../pages/admin/AdminDashboard';
import AdminProfile from '../pages/admin/AdminProfile';
import AdminUsers from '../pages/admin/AdminUsers';
import AiWorkspace from '../pages/AiWorkspace';
import AudioLibrary from '../pages/AudioLibrary';
import AudioRecorder from '../pages/AudioRecorder';
import Dashboard from '../pages/Dashboard';
import Login from '../pages/Login';
import NoteCreate from '../pages/NoteCreate';
import NoteDetail from '../pages/NoteDetail';
import NoteEdit from '../pages/NoteEdit';
import Notes from '../pages/Notes';
import NotFound from '../pages/NotFound';
import RecordingDetail from '../pages/RecordingDetail';
import Register from '../pages/Register';
import { SettingsPlaceholder } from '../pages/Stage2WorkspacePages';
import TextToSpeech from '../pages/TextToSpeech';
import AdminRoute from './AdminRoute';
import ProtectedRoute from './ProtectedRoute';
import PublicOnlyRoute from './PublicOnlyRoute';

const DevThemeShowcase = import.meta.env.DEV
  ? lazy(() => import('../pages/DesignSystemPreview'))
  : null;

const DevTypographySpecimen = import.meta.env.DEV
  ? lazy(() => import('../pages/TypographySpecimen'))
  : null;

export default function AppRoutes() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public-only auth pages */}
        <Route element={<PublicOnlyRoute />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
        </Route>

        {/* Protected application routes */}
        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/notes" element={<Notes />} />
            <Route path="/notes/new" element={<NoteCreate />} />
            <Route path="/notes/:id" element={<NoteDetail />} />
            <Route path="/notes/:id/edit" element={<NoteEdit />} />
            <Route path="/record" element={<AudioRecorder />} />
            <Route path="/library" element={<AudioLibrary />} />
            <Route path="/text-to-speech" element={<TextToSpeech />} />
            <Route path="/ai-workspace" element={<AiWorkspace />} />
            <Route path="/recordings/:id" element={<RecordingDetail />} />
            <Route path="/settings" element={<SettingsPlaceholder />} />
          </Route>
        </Route>

        {/* Protected administrator console routes */}
        <Route element={<AdminRoute />}>
          <Route element={<AdminShell />}>
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/admin/users" element={<AdminUsers />} />
            <Route path="/admin/audit-logs" element={<AdminAuditLogs />} />
            <Route path="/admin/profile" element={<AdminProfile />} />
          </Route>
        </Route>

        {/* Dev-only design system & typography routes */}
        {import.meta.env.DEV && DevThemeShowcase ? (
          <Route
            path="/dev/theme"
            element={
              <AppShell>
                <Suspense
                  fallback={
                    <div className="space-y-4">
                      <Skeleton className="h-10 w-64" />
                      <Skeleton className="h-40 w-full" />
                    </div>
                  }
                >
                  <DevThemeShowcase />
                </Suspense>
              </AppShell>
            }
          />
        ) : null}

        {import.meta.env.DEV && DevTypographySpecimen ? (
          <Route
            path="/dev/typography"
            element={
              <AppShell>
                <Suspense
                  fallback={
                    <div className="space-y-4">
                      <Skeleton className="h-10 w-64" />
                      <Skeleton className="h-40 w-full" />
                    </div>
                  }
                >
                  <DevTypographySpecimen />
                </Suspense>
              </AppShell>
            }
          />
        ) : null}

        <Route
          path="*"
          element={
            <div className="min-h-screen bg-paper text-ink px-4">
              <div className="max-w-3xl mx-auto">
                <NotFound />
              </div>
            </div>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}

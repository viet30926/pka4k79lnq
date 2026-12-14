import { lazy, type ComponentType } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '@/lib/auth';
import { AppShell } from '@/components/AppShell';
import { Skeleton } from '@/components/ui';
import { AccountPage, LoginPage, SetupPage } from '@/pages/Auth';
const lazyNamed = <T extends Record<string, ComponentType<any>>>(load: () => Promise<T>, name: keyof T) =>
  lazy(async () => ({ default: (await load())[name] as ComponentType }));
const StudentDashboard = lazyNamed(() => import('@/pages/student'), 'StudentDashboard');
const RegisterPage = lazyNamed(() => import('@/pages/student'), 'RegisterPage');
const MyRequestsPage = lazyNamed(() => import('@/pages/student'), 'MyRequestsPage');
const StaffDashboard = lazyNamed(() => import('@/pages/staff-requests'), 'StaffDashboard');
const RequestsPage = lazyNamed(() => import('@/pages/staff-requests'), 'RequestsPage');
const ExportPage = lazyNamed(() => import('@/pages/staff-requests'), 'ExportPage');
const PeriodsPage = lazyNamed(() => import('@/pages/staff-periods'), 'PeriodsPage');
const SubjectsPage = lazyNamed(() => import('@/pages/staff-periods'), 'SubjectsPage');
const StudentsPage = lazyNamed(() => import('@/pages/staff-students'), 'StudentsPage');
const UsersPage = lazyNamed(() => import('@/pages/admin'), 'UsersPage');
const SystemTestPage = lazyNamed(() => import('@/pages/system-test'), 'SystemTestPage');
const AuditPage = lazyNamed(() => import('@/pages/admin'), 'AuditPage');

function Protected({ roles, children }: { roles?: Array<'ADMIN' | 'TEACHER' | 'STUDENT'>; children: React.ReactNode }) {
  const { user } = useAuth();
  if (roles && !roles.includes(user!.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="mx-auto max-w-md space-y-4 p-8" role="status" aria-label="Đang tải"><Skeleton className="h-10" /><Skeleton className="h-40" /></div>;
  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/setup" element={<SetupPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }
  if (user.mustChangePassword) {
    return <Routes><Route element={<AppShell />}><Route path="*" element={<AccountPage />} /></Route></Routes>;
  }
  const staff = ['TEACHER', 'ADMIN'] as const;
  const isStudent = user.role === 'STUDENT';
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={isStudent ? <StudentDashboard /> : <StaffDashboard />} />
        <Route path="register" element={<Protected roles={['STUDENT']}><RegisterPage /></Protected>} />
        <Route path="my-requests" element={<Protected roles={['STUDENT']}><MyRequestsPage /></Protected>} />
        <Route path="requests" element={<Protected roles={[...staff]}><RequestsPage /></Protected>} />
        <Route path="periods" element={<Protected roles={[...staff]}><PeriodsPage /></Protected>} />
        <Route path="students" element={<Protected roles={[...staff]}><StudentsPage /></Protected>} />
        <Route path="subjects" element={<Protected roles={[...staff]}><SubjectsPage /></Protected>} />
        <Route path="export" element={<Protected roles={[...staff]}><ExportPage /></Protected>} />
        <Route path="users" element={<Protected roles={['ADMIN']}><UsersPage /></Protected>} />
        <Route path="system-test" element={<Protected roles={['ADMIN']}><SystemTestPage /></Protected>} />
        <Route path="audit" element={<Protected roles={['ADMIN']}><AuditPage /></Protected>} />
        <Route path="account" element={<AccountPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

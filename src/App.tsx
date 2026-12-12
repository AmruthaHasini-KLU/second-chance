import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { PlatformProvider } from './context/PlatformContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { LandingPage } from './pages/LandingPage';
import { SecondChanceAppHome } from './pages/SecondChanceAppHome';
import { AppointmentBookingPage } from './pages/AppointmentBookingPage';
import { RecoveryPage } from './pages/RecoveryPage';
import { SupportServicesPage } from './pages/SupportServicesPage';
import { AboutPage } from './pages/AboutPage';
import { LoginPage } from './pages/LoginPage';
import { StudentDashboard } from './pages/StudentDashboard';
import { StaffDashboard } from './pages/StaffDashboard';
import { CoordinatorDashboard } from './pages/CoordinatorDashboard';
import { AdminDashboard } from './pages/AdminDashboard';

export function App() {
  return (
    <PlatformProvider>
      <BrowserRouter>
        <Routes>
          {/* Public Landing & Application Overview */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/app" element={<SecondChanceAppHome />} />
          <Route path="/app/appointments" element={<AppointmentBookingPage />} />
          <Route path="/app/services" element={<SupportServicesPage />} />
          <Route path="/app/about" element={<AboutPage />} />

          {/* Student Recovery Workspace (Role-Protected) */}
          <Route
            path="/app/recovery"
            element={
              <ProtectedRoute allowedRoles={['student']}>
                <RecoveryPage />
              </ProtectedRoute>
            }
          />

          {/* Authentication */}
          <Route path="/login" element={<LoginPage />} />

          {/* Role-Based Protected Dashboards */}
          <Route
            path="/dashboard/student"
            element={
              <ProtectedRoute allowedRoles={['student']}>
                <StudentDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/staff"
            element={
              <ProtectedRoute allowedRoles={['staff']}>
                <StaffDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/coordinator"
            element={
              <ProtectedRoute allowedRoles={['coordinator']}>
                <CoordinatorDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/admin"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </PlatformProvider>
  );
}

export default App;

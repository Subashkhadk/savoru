import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import AuthPage from './features/auth/AuthPage';
import MainLayout from './layouts/MainLayout';
import HomePage from './pages/HomePage';
import UploadPage from './pages/UploadPage';
import ExplorePage from './pages/ExplorePage';
import AIAssistantPage from './pages/AIAssistantPage';
import ProfilePage from './pages/ProfilePage';
import SearchPage from './pages/SearchPage';
import KujiPage from './pages/KujiPage';
import MealPlannerPage from './pages/MealPlannerPage';
import PublicProfilePage from './pages/PublicProfilePage';
import PostDetailPage from './pages/PostDetailPage';
import FoodDetailPage from './pages/FoodDetailPage';
import PlaceDetailPage from './pages/PlaceDetailPage';
import NotificationsPage from './pages/NotificationsPage';
import DailyQuizPage from './pages/DailyQuizPage';

// Auth & Admin Infrastructure
import { AuthProvider } from './context/AuthContext';
import { AdminAuthProvider } from './context/AdminAuthContext';
import { LocationProvider } from './context/LocationContext';
import { LanguageProvider } from './context/LanguageContext';
import AdminRoute from './components/admin/AdminRoute';
import AdminLoginPage from './pages/admin/AdminLoginPage';
import AdminDashboardPage from './pages/admin/AdminDashboardPage';

export default function App() {
  return (
    <HashRouter>
      <AuthProvider>
        <AdminAuthProvider>
          <LocationProvider>
            <LanguageProvider>
              <Routes>
                {/* Public Consumer Routes */}
                <Route path="/auth" element={<AuthPage />} />
                <Route path="/login" element={<AuthPage initialMode="login" />} />
                <Route path="/register" element={<AuthPage initialMode="register" />} />
                <Route path="/" element={<MainLayout><HomePage /></MainLayout>} />
                <Route path="/explore" element={<MainLayout><ExplorePage /></MainLayout>} />
                <Route path="/discover/food" element={<MainLayout><FoodDetailPage /></MainLayout>} />
                <Route path="/places/:placeId" element={<MainLayout><PlaceDetailPage /></MainLayout>} />
                <Route path="/ai" element={<MainLayout><AIAssistantPage /></MainLayout>} />
                <Route path="/planner" element={<MainLayout><MealPlannerPage /></MainLayout>} />
                <Route path="/search" element={<MainLayout><SearchPage /></MainLayout>} />
                <Route path="/kuji" element={<MainLayout><KujiPage /></MainLayout>} />
                <Route path="/quiz" element={<MainLayout><DailyQuizPage /></MainLayout>} />
                <Route path="/profile" element={<MainLayout><ProfilePage /></MainLayout>} />
                <Route path="/notifications" element={<MainLayout><NotificationsPage /></MainLayout>} />
                <Route path="/users/:userId" element={<MainLayout><PublicProfilePage /></MainLayout>} />
                <Route path="/posts/:postId" element={<MainLayout><PostDetailPage /></MainLayout>} />

                {/* Clean Redirects for removed community and direct upload routes */}
                <Route path="/community" element={<Navigate to="/" replace />} />
                <Route path="/upload" element={<Navigate to="/profile?action=create" replace />} />

                {/* Secure Admin Portal Routes */}
                <Route path="/admin/login" element={<AdminLoginPage />} />
                <Route
                  path="/admin"
                  element={
                    <AdminRoute>
                      <AdminDashboardPage />
                    </AdminRoute>
                  }
                />
                <Route
                  path="/admin/*"
                  element={
                    <AdminRoute>
                      <AdminDashboardPage />
                    </AdminRoute>
                  }
                />

                {/* Catch-all fallback */}
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </LanguageProvider>
          </LocationProvider>
        </AdminAuthProvider>
      </AuthProvider>
    </HashRouter>
  );
}

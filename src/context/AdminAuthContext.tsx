import React, { createContext, useContext, useState, useEffect } from 'react';
import { adminApi } from '../services/adminApi';

export interface AdminUser {
  id: string;
  username: string;
  email: string;
  role: 'admin' | 'super_admin';
  status: 'approved' | 'active' | 'suspended' | 'pending' | 'rejected' | 'deactivated';
  avatar: string;
  bio?: string;
  createdAt: string;
  lastLoginAt: string | null;
}

interface AdminAuthContextType {
  admin: AdminUser | null;
  token: string | null;
  isLoading: boolean;
  login: (credentials: { emailOrUsername: string; password: string }) => Promise<void>;
  logout: () => void;
  refreshAdmin: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextType | undefined>(undefined);

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [admin, setAdmin] = useState<AdminUser | null>(() => {
    try {
      const stored = localStorage.getItem('savoru_admin_profile');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  const [token, setToken] = useState<string | null>(() => {
    return localStorage.getItem('savoru_admin_token');
  });

  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Validate existing token or HTTP-only cookie with server on initial load
  useEffect(() => {
    const verifyExistingSession = async () => {
      try {
        const res = await adminApi.getMe();
        if (res.data?.admin) {
          setAdmin(res.data.admin);
          localStorage.setItem('savoru_admin_profile', JSON.stringify(res.data.admin));
        } else {
          setToken(null);
          setAdmin(null);
          localStorage.removeItem('savoru_admin_token');
          localStorage.removeItem('savoru_admin_profile');
        }
      } catch {
        setToken(null);
        setAdmin(null);
        localStorage.removeItem('savoru_admin_token');
        localStorage.removeItem('savoru_admin_profile');
      } finally {
        setIsLoading(false);
      }
    };

    verifyExistingSession();
  }, []);

  const login = async (credentials: { emailOrUsername: string; password: string }) => {
    const res = await adminApi.login(credentials);
    const { token: receivedToken, admin: receivedAdmin } = res.data;

    setToken(receivedToken || 'cookie-session');
    setAdmin(receivedAdmin);
    if (receivedToken) {
      localStorage.setItem('savoru_admin_token', receivedToken);
    }
    localStorage.setItem('savoru_admin_profile', JSON.stringify(receivedAdmin));
  };

  const logout = () => {
    void adminApi.logout().catch(() => {});
    setToken(null);
    setAdmin(null);
    localStorage.removeItem('savoru_admin_token');
    localStorage.removeItem('savoru_admin_profile');
  };

  const refreshAdmin = async () => {
    try {
      const res = await adminApi.getMe();
      if (res.data?.admin) {
        setAdmin(res.data.admin);
        localStorage.setItem('savoru_admin_profile', JSON.stringify(res.data.admin));
      }
    } catch (err) {
      console.error('Error refreshing admin profile:', err);
    }
  };

  return (
    <AdminAuthContext.Provider
      value={{
        admin,
        token,
        isLoading,
        login,
        logout,
        refreshAdmin,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const context = useContext(AdminAuthContext);
  if (!context) {
    throw new Error('useAdminAuth must be used within an AdminAuthProvider');
  }
  return context;
}

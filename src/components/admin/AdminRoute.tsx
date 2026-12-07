import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { ShieldAlert } from 'lucide-react';

export default function AdminRoute({ children }: { children: React.ReactNode }) {
  const { admin, isLoading } = useAdminAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-dvh w-full bg-[#0d1117] flex flex-col items-center justify-center p-4 text-white text-center overflow-x-clip">
        <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 mb-4 animate-pulse">
          <ShieldAlert size={32} />
        </div>
        <div className="flex items-center justify-center gap-2 mb-2">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping" />
          <h2 className="text-lg font-bold tracking-wide">Verifying Administrator Privileges</h2>
        </div>
        <p className="text-xs text-gray-400">Authenticating cryptographic token with SAVORU security core...</p>
      </div>
    );
  }

  if (!admin || (admin.role !== 'admin' && admin.role !== 'super_admin')) {
    return <Navigate to="/admin/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

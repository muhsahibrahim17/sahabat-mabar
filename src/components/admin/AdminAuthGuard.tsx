import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { loadAdminAuth } from '../../lib/mabarStore';

interface AdminAuthGuardProps {
  children: ReactNode;
}

export function AdminAuthGuard({ children }: AdminAuthGuardProps) {
  const auth = loadAdminAuth();
  if (!auth) {
    return <Navigate to="/admin/login" replace />;
  }
  return <>{children}</>;
}
'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { Permission, Role } from '@/lib/rbac';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: Role;
  sector: string | null;
  phone: string | null;
  company_id: number | null;
  company_code: string | null;
  company_name: string | null;
  job_title: string | null;
  is_technician: boolean;
  is_seller: boolean;
  active: boolean;
  mfa_enabled?: boolean;
  must_change_password?: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string | null;
}

export interface AuthCompany {
  id: number;
  code: string;
  trade_name: string;
  legal_name: string;
  cnpj: string;
  ie: string | null;
  tagline: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  email: string | null;
  support_hours: string | null;
  is_default: boolean;
  active: boolean;
  created_at: string;
  updated_at: string | null;
}

export interface AuthContextValue {
  user: AuthUser | null;
  company: AuthCompany | null;
  companies: AuthCompany[];
  permissions: Permission[];
  loading: boolean;
  can: (perm: Permission) => boolean;
  canAny: (perms: readonly Permission[]) => boolean;
  hasRole: (...roles: Role[]) => boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const PUBLIC_PREFIXES = ['/login', '/rastreio'];

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [company, setCompany] = useState<AuthCompany | null>(null);
  const [companies, setCompanies] = useState<AuthCompany[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [loading, setLoading] = useState(true);

  const isPublicTrace = pathname?.startsWith('/rastreio') ?? false;

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store', credentials: 'same-origin' });
      if (!res.ok) {
        setUser(null);
        setCompany(null);
        setCompanies([]);
        setPermissions([]);
        return;
      }
      const data = await res.json();
      setUser(data.user || null);
      setCompany(data.company || null);
      setCompanies(Array.isArray(data.companies) ? data.companies : []);
      setPermissions(Array.isArray(data.permissions) ? data.permissions : []);
    } catch {
      setUser(null);
      setPermissions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isPublicTrace) {
      setLoading(false);
      return;
    }
    refresh();
    // Recarrega a sessão ao trocar de rota principal (ex.: após login)
  }, [refresh, isPublicTrace, pathname === '/login']); // eslint-disable-line react-hooks/exhaustive-deps

  // Interceptador leve: sessão expirada em páginas privadas leva ao login
  useEffect(() => {
    if (loading || user) return;
    if (!pathname || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p)) || pathname.startsWith('/acesso-negado')) return;
    router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [loading, user, pathname, router]);

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
    } finally {
      setUser(null);
      setCompany(null);
      setCompanies([]);
      setPermissions([]);
      router.replace('/login');
      router.refresh();
    }
  }, [router]);

  const value = useMemo<AuthContextValue>(() => {
    const permSet = new Set(permissions);
    return {
      user,
      company,
      companies,
      permissions,
      loading,
      can: (perm) => permSet.has(perm),
      canAny: (perms) => perms.some((p) => permSet.has(p)),
      hasRole: (...roles) => (user ? roles.includes(user.role) : false),
      refresh,
      logout,
    };
  }, [user, company, companies, permissions, loading, refresh, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser usado dentro de <AuthProvider>.');
  }
  return ctx;
}

export function getInitials(name: string | null | undefined): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

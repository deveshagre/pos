'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { adminApi, ApiError } from './api';
import type { AuthUser } from './types';

const TOKEN_STORAGE_KEY = 'pos_admin_access_token';
const ORG_STORAGE_KEY = 'pos_admin_organization_id';

interface AuthContextValue {
  isReady: boolean;
  isAuthenticated: boolean;
  accessToken: string | null;
  organizationId: string | null;
  user: AuthUser | null;
  signIn: (token: string, orgId: string) => Promise<void>;
  signOut: () => void;
  setOrganizationId: (orgId: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isReady, setIsReady] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [organizationId, setOrgIdState] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setOrgIdState(null);
    setUser(null);
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      window.sessionStorage.removeItem(ORG_STORAGE_KEY);
    }
  }, []);

  useEffect(() => {
    const savedToken = window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
    const savedOrg = window.sessionStorage.getItem(ORG_STORAGE_KEY);

    if (!savedToken) {
      setIsReady(true);
      return;
    }

    let cancelled = false;
    adminApi
      .getMe(savedToken)
      .then((me) => {
        if (cancelled) return;
        setAccessToken(savedToken);
        setOrgIdState(savedOrg);
        setUser(me);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          clearSession();
        }
      })
      .finally(() => {
        if (!cancelled) setIsReady(true);
      });

    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  const signIn = useCallback(async (token: string, orgId: string) => {
    const trimmedToken = token.trim();
    const trimmedOrg = orgId.trim();
    const me = await adminApi.getMe(trimmedToken);
    window.sessionStorage.setItem(TOKEN_STORAGE_KEY, trimmedToken);
    if (trimmedOrg) {
      window.sessionStorage.setItem(ORG_STORAGE_KEY, trimmedOrg);
    } else {
      window.sessionStorage.removeItem(ORG_STORAGE_KEY);
    }
    setAccessToken(trimmedToken);
    setOrgIdState(trimmedOrg || null);
    setUser(me);
  }, []);

  const signOut = useCallback(() => {
    clearSession();
  }, [clearSession]);

  const setOrganizationId = useCallback((orgId: string) => {
    const trimmed = orgId.trim();
    setOrgIdState(trimmed || null);
    if (trimmed) {
      window.sessionStorage.setItem(ORG_STORAGE_KEY, trimmed);
    } else {
      window.sessionStorage.removeItem(ORG_STORAGE_KEY);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      isReady,
      isAuthenticated: Boolean(accessToken && user),
      accessToken,
      organizationId,
      user,
      signIn,
      signOut,
      setOrganizationId,
    }),
    [accessToken, isReady, organizationId, setOrganizationId, signIn, signOut, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}

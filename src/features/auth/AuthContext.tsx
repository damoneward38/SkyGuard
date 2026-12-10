import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { UserProfile, UserRole, UserSession } from '../../types';
import {
  setAuthToken,
  clearAuthToken,
  setSessionAuthenticated,
  isSessionAuthenticated,
  authFetch,
  skyguardApi,
} from '../../services/skyguardApi';

export interface BootstrapStatus {
  needsBootstrap: boolean;
  primaryAdminEmail: string | null;
}

interface AuthContextType {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  sessions: UserSession[];
  bootstrapStatus: BootstrapStatus | null;
  refreshBootstrapStatus: () => Promise<void>;
  login: (email: string, password?: string, role?: UserRole) => Promise<boolean>;
  signup: (data: {
    name: string;
    email: string;
    company: string;
    password?: string;
    plan?: 'basic' | 'pro' | 'enterprise' | 'whitelabel';
    role?: UserRole;
  }) => Promise<boolean>;
  claimAdmin: (data: { name?: string; email: string; password: string }) => Promise<boolean>;
  loginWithGoogleSso: (googleAccessToken: string) => Promise<boolean>;
  launchSandboxDemo: (role?: UserRole) => Promise<boolean>;
  logout: () => void;
  switchRole: (role: UserRole) => void;
  updatePlan: (plan: 'basic' | 'pro' | 'enterprise' | 'whitelabel') => void;
  verifyEmail: (code: string) => Promise<boolean>;
  requestPasswordReset: (email: string) => Promise<boolean>;
  completePasswordReset: (token: string, newPassword: string, currentPassword?: string) => Promise<boolean>;
  toggleMfa: (enabled: boolean) => Promise<boolean>;
  revokeSession: (sessionId: string) => void;
  terminateOtherSessions: () => void;
  canAccessModule: (module: 'security_config' | 'alerts_incidents' | 'privacy_governance' | 'full_admin' | 'read_only') => boolean;
  canPerformWriteAction: () => boolean;
}

const INITIAL_SESSIONS: UserSession[] = [
  {
    id: 'ses_curr_99182',
    device: 'Apple MacBook Pro (M3 Max / ARM64)',
    browser: 'Chrome 128.0.6613.85 (Zero-Trust Enclave)',
    ipAddress: '194.26.29.110 (Frankfurt DC-01, DE)',
    location: 'Frankfurt, Germany',
    lastActive: 'Just now (Active Session)',
    isCurrent: true,
    trustedStatus: 'Hardware Enclave',
  },
  {
    id: 'ses_mob_44102',
    device: 'Apple iPhone 15 Pro (iOS 18.0)',
    browser: 'SkyGuard Mobile SecEnclave v4.2',
    ipAddress: '82.112.44.89 (Rome, IT)',
    location: 'Rome, Italy',
    lastActive: '24 minutes ago',
    isCurrent: false,
    trustedStatus: 'WebAuthn Bound',
  },
  {
    id: 'ses_desk_11209',
    device: 'Dell Precision Tower (Ubuntu 24.04 LTS)',
    browser: 'Firefox Developer Edition 129.0',
    ipAddress: '212.58.244.70 (London, UK)',
    location: 'London, United Kingdom',
    lastActive: '3 hours ago',
    isCurrent: false,
    trustedStatus: 'Hardware Enclave',
  },
];

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const USER_SCOPED_LOCAL_KEYS = [
  'skyguard_auth_user',
  'skyguard_auth_token',
  'skyguard_revoked_sessions',
  'skyguard_workspaces',
  'skyguard_active_workspace_id',
  'skyguard_audit_logs',
  'skyguard_whitelabel_settings',
  'skyguard_operations_console',
  'skyguard_identity_center',
  'skyguard_reports_period',
  'skyguard_platform_center',
  'skyguard_automation_center',
  'skyguard_compliance_center',
];

function clearUserScopedLocalCaches(): void {
  if (typeof window === 'undefined') return;
  try {
    for (const key of USER_SCOPED_LOCAL_KEYS) {
      localStorage.removeItem(key);
    }
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('skyguard_intel_')) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      localStorage.removeItem(k);
    }
  } catch {
    // ignore storage errors
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [sessions, setSessions] = useState<UserSession[]>(INITIAL_SESSIONS);
  const [revokedSessionIds, setRevokedSessionIds] = useState<string[]>([]);
  const [bootstrapStatus, setBootstrapStatus] = useState<BootstrapStatus | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const activeUserIdRef = useRef<string | null>(null);

  const applyAuthenticatedSession = useCallback((nextUser: UserProfile, token?: string, nextRevokedIds: string[] = []) => {
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('skyguard_logged_out');
    }
    if (activeUserIdRef.current && activeUserIdRef.current !== nextUser.id) {
      clearUserScopedLocalCaches();
    }
    activeUserIdRef.current = nextUser.id;
    if (token) {
      setAuthToken(token);
    } else {
      setSessionAuthenticated(true);
    }
    const revokedSet = new Set(nextRevokedIds);
    const activeList = INITIAL_SESSIONS.filter((s) => !revokedSet.has(s.id));
    setRevokedSessionIds(nextRevokedIds);
    setSessions(activeList);
    setUser({ ...nextUser, activeSessions: activeList });
  }, []);

  const refreshBootstrapStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/bootstrap-status', {
        credentials: 'include',
        headers: { 'X-Requested-With': 'SkyGuard-Client' },
      });
      if (res.ok) {
        const data = await res.json();
        setBootstrapStatus({
          needsBootstrap: Boolean(data?.needsBootstrap),
          primaryAdminEmail: typeof data?.primaryAdminEmail === 'string' ? data.primaryAdminEmail : null,
        });
      }
    } catch {
      // ignore bootstrap status fetch hiccups
    }
  }, []);

  // Validate HttpOnly cookie session & purge any legacy localStorage PII on boot
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('skyguard_auth_user');
        localStorage.removeItem('skyguard_auth_token');
        localStorage.removeItem('skyguard_revoked_sessions');
        sessionStorage.removeItem('skyguard_auth_token');
      } catch {
        // ignore storage errors
      }
    }

    let active = true;
    void refreshBootstrapStatus();

    if (typeof window !== 'undefined' && sessionStorage.getItem('skyguard_logged_out') === 'true') {
      clearAuthToken();
      setIsLoading(false);
      return () => {
        active = false;
      };
    }

    authFetch('/api/auth/session')
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) {
          clearAuthToken();
          setUser(null);
          return;
        }
        const data = await res.json();
        if (data?.authenticated && data?.user) {
          setSessionAuthenticated(true);
          let serverRevoked: string[] = [];
          try {
            const wsUi = await skyguardApi.getWorkspaceUiState();
            if (Array.isArray(wsUi?.workspaceUiState?.revokedSessionIds)) {
              serverRevoked = wsUi.workspaceUiState.revokedSessionIds;
            }
          } catch {
            // ignore workspace UI state load error
          }
          if (!active) return;
          applyAuthenticatedSession(data.user, undefined, serverRevoked);
        } else {
          clearAuthToken();
          setUser(null);
        }
      })
      .catch(() => {
        if (active) {
          clearAuthToken();
          setUser(null);
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [applyAuthenticatedSession, refreshBootstrapStatus]);

  const login = async (email: string, password?: string, role: UserRole = 'owner'): Promise<boolean> => {
    setIsLoading(true);
    sessionStorage.removeItem('skyguard_logged_out');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'SkyGuard-Client',
        },
        body: JSON.stringify({ email, password, role }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.token || !data.user) {
        throw new Error(data.error || `Authentication failed (${res.status})`);
      }
      applyAuthenticatedSession(data.user, data.token, []);
      return true;
    } finally {
      setIsLoading(false);
    }
  };

  const signup = async (data: {
    name: string;
    email: string;
    company: string;
    password?: string;
    plan?: 'basic' | 'pro' | 'enterprise' | 'whitelabel';
    role?: UserRole;
  }): Promise<boolean> => {
    setIsLoading(true);
    sessionStorage.removeItem('skyguard_logged_out');
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'SkyGuard-Client',
        },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (res.ok && json.success && json.user) {
        applyAuthenticatedSession(json.user, json.token, []);
        return true;
      }
      throw new Error(json.error || 'Failed to provision tenant enclave.');
    } finally {
      setIsLoading(false);
    }
  };

  const claimAdmin = async (data: { name?: string; email: string; password: string }): Promise<boolean> => {
    setIsLoading(true);
    sessionStorage.removeItem('skyguard_logged_out');
    try {
      const res = await fetch('/api/auth/claim-admin', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'SkyGuard-Client',
        },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.user) {
        throw new Error(json.error || 'Failed to initialize primary administrator.');
      }
      applyAuthenticatedSession(json.user, json.token, []);
      setBootstrapStatus({ needsBootstrap: false, primaryAdminEmail: json.user.email });
      return true;
    } finally {
      setIsLoading(false);
    }
  };

  const loginWithGoogleSso = async (googleAccessToken: string): Promise<boolean> => {
    setIsLoading(true);
    sessionStorage.removeItem('skyguard_logged_out');
    try {
      const res = await fetch('/api/auth/sso-google', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'SkyGuard-Client',
        },
        body: JSON.stringify({ googleAccessToken }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.user) {
        throw new Error(json.error || 'Google SSO authentication failed.');
      }
      applyAuthenticatedSession(json.user, json.token, []);
      void refreshBootstrapStatus();
      return true;
    } finally {
      setIsLoading(false);
    }
  };

  const launchSandboxDemo = async (role: UserRole = 'owner'): Promise<boolean> => {
    setIsLoading(true);
    sessionStorage.removeItem('skyguard_logged_out');
    try {
      const res = await fetch('/api/auth/demo-sandbox', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'SkyGuard-Client',
        },
        body: JSON.stringify({ role }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.user) {
        throw new Error(json.error || 'Failed to launch isolated evaluation sandbox.');
      }
      applyAuthenticatedSession(json.user, json.token, []);
      return true;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = () => {
    authFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    clearAuthToken();
    clearUserScopedLocalCaches();
    activeUserIdRef.current = null;
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('skyguard_logged_out', 'true');
    }
    setSessions(INITIAL_SESSIONS);
    setRevokedSessionIds([]);
    setUser(null);
  };

  const switchRole = (role: UserRole) => {
    if (!user) return;
    authFetch('/api/auth/role', {
      method: 'POST',
      body: JSON.stringify({ role }),
    })
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        if (data?.success && data?.user?.role) {
          setUser((prev) => (prev ? { ...prev, role: data.user.role } : prev));
        }
      })
      .catch(() => {});
  };

  const updatePlan = (plan: 'basic' | 'pro' | 'enterprise' | 'whitelabel') => {
    if (user) {
      setUser({ ...user, plan });
    }
  };

  const verifyEmail = async (code: string): Promise<boolean> => {
    setIsLoading(true);
    try {
      const res = await authFetch('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (user) {
          setUser({ ...user, emailVerified: true });
        }
        return true;
      }
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const requestPasswordReset = async (email: string): Promise<boolean> => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'SkyGuard-Client',
        },
        body: JSON.stringify({ email }),
      });
      return res.ok;
    } finally {
      setIsLoading(false);
    }
  };

  const completePasswordReset = async (
    token: string,
    newPassword: string,
    currentPassword?: string
  ): Promise<boolean> => {
    setIsLoading(true);
    try {
      const res = await authFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword, currentPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Password rotation rejected (${res.status})`);
      }
      return true;
    } finally {
      setIsLoading(false);
    }
  };

  const toggleMfa = async (enabled: boolean): Promise<boolean> => {
    setIsLoading(true);
    try {
      const res = await authFetch('/api/auth/mfa', {
        method: 'POST',
        body: JSON.stringify({ enabled }),
      });
      if (res.ok && user) {
        setUser({ ...user, mfaEnabled: enabled });
      }
      return res.ok;
    } finally {
      setIsLoading(false);
    }
  };

  const persistRevokedSessions = (ids: string[]) => {
    setRevokedSessionIds(ids);
    if (isSessionAuthenticated()) {
      skyguardApi.saveWorkspaceUiState({ revokedSessionIds: ids }).catch(() => {});
    }
  };

  const revokeSession = (sessionId: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    const nextRevoked = Array.from(new Set([...revokedSessionIds, sessionId]));
    persistRevokedSessions(nextRevoked);
    if (isSessionAuthenticated()) {
      skyguardApi
        .postAuditRecord({
          action: 'SESSION_REVOKED',
          entity: 'auth_session',
          entityId: sessionId,
          metadata: { sessionId },
        })
        .catch(() => {});
    }
  };

  const terminateOtherSessions = () => {
    const otherIds = INITIAL_SESSIONS.filter((s) => !s.isCurrent).map((s) => s.id);
    setSessions((prev) => prev.filter((s) => s.isCurrent));
    const nextRevoked = Array.from(new Set([...revokedSessionIds, ...otherIds]));
    persistRevokedSessions(nextRevoked);
    if (isSessionAuthenticated()) {
      skyguardApi
        .postAuditRecord({
          action: 'ALL_REMOTE_SESSIONS_TERMINATED',
          entity: 'auth_session',
          entityId: 'bulk_revocation',
          metadata: { revokedIds: otherIds },
        })
        .catch(() => {});
    }
  };

  const canAccessModule = (module: 'security_config' | 'alerts_incidents' | 'privacy_governance' | 'full_admin' | 'read_only'): boolean => {
    if (!user) return false;
    const role = user.role;

    if (role === 'owner') return true;

    switch (module) {
      case 'full_admin':
        return false;
      case 'security_config':
        return role === 'admin';
      case 'alerts_incidents':
        return role === 'admin' || role === 'security_analyst' || role === 'security_officer' || role === 'analyst';
      case 'privacy_governance':
        return role === 'admin' || role === 'privacy_officer' || role === 'compliance_auditor';
      case 'read_only':
        return true;
      default:
        return false;
    }
  };

  const canPerformWriteAction = (): boolean => {
    if (!user) return false;
    return user.role !== 'viewer';
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        sessions,
        bootstrapStatus,
        refreshBootstrapStatus,
        login,
        signup,
        claimAdmin,
        loginWithGoogleSso,
        launchSandboxDemo,
        logout,
        switchRole,
        updatePlan,
        verifyEmail,
        requestPasswordReset,
        completePasswordReset,
        toggleMfa,
        revokeSession,
        terminateOtherSessions,
        canAccessModule,
        canPerformWriteAction,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

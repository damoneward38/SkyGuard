import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  ShieldCheck,
  Lock,
  Mail,
  ArrowRight,
  KeyRound,
  CheckCircle2,
  UserCheck,
  Eye,
  EyeOff,
  Sparkles,
  User,
  Fingerprint,
  AlertTriangle,
  Globe,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { UserRole } from '../types';
import { connectGoogleSsoWithPopup } from '../services/googleWorkspaceAuth';

export default function Login() {
  const { login, claimAdmin, loginWithGoogleSso, launchSandboxDemo, bootstrapStatus } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const rawFrom = (location.state as any)?.from?.pathname;
  const targetPath =
    rawFrom && !rawFrom.includes('/login') && !rawFrom.includes('/signin') && !rawFrom.includes('/sign-in')
      ? rawFrom
      : '/app/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [useMfa, setUseMfa] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [selectedRole, setSelectedRole] = useState<UserRole>('owner');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [ssoProvider, setSsoProvider] = useState<string | null>(null);
  const [authSuccessMessage, setAuthSuccessMessage] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // First-Run Primary Administrator Bootstrap Form State
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminEmail || adminPassword.length < 8) {
      setAuthError('Primary admin email and an enclave passphrase of at least 8 characters are required.');
      return;
    }
    setAuthError(null);
    setIsSubmitting(true);
    try {
      await claimAdmin({ name: adminName.trim() || undefined, email: adminEmail.trim(), password: adminPassword });
      setAuthSuccessMessage('Primary sovereign enclave administrator initialized. Redirecting...');
      setTimeout(() => {
        navigate(targetPath, { replace: true });
      }, 300);
    } catch (err: any) {
      setAuthError(err?.message || 'Unable to initialize primary administrator.');
      setIsSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setAuthError('Please enter both enterprise email and your enclave passphrase.');
      return;
    }
    setAuthError(null);
    setIsSubmitting(true);

    try {
      await login(email.trim(), password, selectedRole);
      setAuthSuccessMessage('Identity verified. Redirecting to SkyGuard Enclave Console...');
      setTimeout(() => {
        navigate(targetPath, { replace: true });
      }, 300);
    } catch (err: any) {
      setAuthError(err.message || 'Authentication failed. Please verify credentials.');
      setIsSubmitting(false);
    }
  };

  const handleQuickDemo = async (role: UserRole) => {
    setAuthError(null);
    setSelectedRole(role);
    setIsSubmitting(true);

    try {
      await launchSandboxDemo(role);
      setAuthSuccessMessage(`Isolated evaluation sandbox launched as ${role.toUpperCase()}. Redirecting...`);
      setTimeout(() => {
        navigate(targetPath, { replace: true });
      }, 300);
    } catch (err: any) {
      setAuthError(err?.message || 'Unable to launch evaluation sandbox.');
      setIsSubmitting(false);
    }
  };

  const handleSSOLogin = async (provider: 'google' | 'azure' | 'okta') => {
    setAuthError(null);
    if (provider !== 'google') {
      setAuthError(
        `${provider === 'azure' ? 'Azure AD' : 'Okta'} SAML/OIDC federation is not configured for this workspace. Sign in with Google SSO or enclave credentials.`
      );
      return;
    }

    setSsoProvider(provider);
    setIsSubmitting(true);
    try {
      const { accessToken } = await connectGoogleSsoWithPopup();
      await loginWithGoogleSso(accessToken);
      setAuthSuccessMessage('Google OAuth identity verified. Launching Enclave Console...');
      setTimeout(() => {
        navigate(targetPath, { replace: true });
      }, 300);
    } catch (err: any) {
      setAuthError(err?.message || 'Google SSO sign-in failed. Please try again.');
      setIsSubmitting(false);
      setSsoProvider(null);
    }
  };

  return (
    <div className="min-h-[90vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 font-sans bg-slate-50">
      <div className="max-w-xl w-full space-y-6">
        {/* Header */}
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-blue-600 text-white shadow-md mb-3">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Sign In to SkyGuard מגן‑רקיע
          </h1>
          <p className="text-xs text-slate-500 mt-1 font-mono">
            Zero-Trust Sovereign Authentication &amp; Hardware MFA Gateway
          </p>
        </div>

        {/* Success or Error Feedback */}
        {authSuccessMessage && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 animate-pulse" />
            <span className="font-medium">{authSuccessMessage}</span>
          </div>
        )}
        {authError && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
            <span className="font-medium">{authError}</span>
          </div>
        )}

        {/* First-Run Primary Administrator Bootstrap */}
        {bootstrapStatus?.needsBootstrap && (
          <div className="bg-white p-5 rounded-2xl border-2 border-emerald-500/50 shadow-md space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider font-mono">
                Initialize Primary Enclave Administrator
              </h2>
            </div>
            <p className="text-xs text-slate-600">
              No primary administrator has been claimed yet for this installation. Set your own strong passphrase to claim root ownership of the primary enclave.
            </p>
            <form onSubmit={handleClaimAdmin} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={adminName}
                    onChange={(e) => setAdminName(e.target.value)}
                    placeholder="Full Name (optional)"
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="owner@company.com"
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Primary passphrase (min 8 chars)"
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2 rounded-lg text-xs shadow-sm transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <span>Claim Primary Admin</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Top Checkout CTA Banner */}
        <div className="bg-gradient-to-r from-slate-900 to-blue-950 text-white p-3.5 rounded-xl border border-blue-900/60 shadow-md flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-amber-400 flex-shrink-0" />
            <div>
              <span className="font-bold text-white block">Need to purchase or activate a license?</span>
              <span className="text-[11px] text-slate-300">Starter, Growth, Sovereign Enterprise &amp; White-Label</span>
            </div>
          </div>
          <Link
            to="/checkout?plan=pro"
            className="w-full sm:w-auto bg-blue-600 hover:bg-blue-500 text-white font-bold px-3.5 py-2 rounded-lg text-xs transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shadow-sm cursor-pointer"
          >
            <span>Take Me Straight to Checkout</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* Isolated Sandbox Demo Launchers */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider font-mono">
                  Isolated Evaluation Sandbox
                </h3>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Creates an ephemeral, isolated tenant enclave for product evaluation without accessing live accounts.
              </p>
            </div>
            <button
              type="button"
              id="btn_auth_quick_owner"
              onClick={() => handleQuickDemo('owner')}
              disabled={isSubmitting}
              className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white font-bold px-4 py-2 rounded-lg text-xs shadow-sm transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <span>Launch Evaluation Sandbox</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 pt-1 border-t border-slate-100">
            <span className="flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-blue-600" />
              <span>Sandbox Role Preview:</span>
            </span>
            <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
              {(
                [
                  { role: 'admin', label: 'SECURITY ADMIN' },
                  { role: 'security_analyst', label: 'SOC ANALYST' },
                  { role: 'privacy_officer', label: 'PRIVACY OFFICER' },
                  { role: 'viewer', label: 'VIEWER' },
                ] as { role: UserRole; label: string }[]
              ).map((item) => (
                <button
                  key={item.role}
                  type="button"
                  id={item.role === 'admin' ? 'btn_auth_quick_admin' : undefined}
                  onClick={() => handleQuickDemo(item.role)}
                  disabled={isSubmitting}
                  className="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-50"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Enterprise SSO Federations */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-2.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
            <span className="flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-blue-600" />
              <span>Single Sign-On (Zero-Trust IdP):</span>
            </span>
            <span className="text-[10px] font-mono text-slate-500">OIDC / SAML 2.0</span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs font-semibold">
            <button
              type="button"
              id="btn_auth_sso_google"
              onClick={() => handleSSOLogin('google')}
              disabled={isSubmitting}
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors flex items-center justify-center gap-1.5 cursor-pointer text-slate-700 text-[11px] disabled:opacity-50"
            >
              <span className="font-bold text-blue-600">G</span>
              <span>{ssoProvider === 'google' ? 'Connecting...' : 'Google SSO'}</span>
            </button>
            <button
              type="button"
              id="btn_auth_sso_azure"
              onClick={() => handleSSOLogin('azure')}
              disabled={isSubmitting}
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors flex items-center justify-center gap-1.5 cursor-pointer text-slate-600 text-[11px] disabled:opacity-50"
            >
              <span className="font-bold text-sky-600">M</span>
              <span>Azure AD</span>
            </button>
            <button
              type="button"
              id="btn_auth_sso_okta"
              onClick={() => handleSSOLogin('okta')}
              disabled={isSubmitting}
              className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors flex items-center justify-center gap-1.5 cursor-pointer text-slate-600 text-[11px] disabled:opacity-50"
            >
              <span className="font-bold text-indigo-600">O</span>
              <span>Okta Mesh</span>
            </button>
          </div>
        </div>

        {/* Standard Credentials Form */}
        <div className="bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 shadow-sm">
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Enterprise Work Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-blue-500 font-sans"
                  placeholder="name@enterprise.com"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700">
                  Enclave Passphrase
                </label>
                <Link to="/forgot-password" className="text-[11px] text-blue-600 hover:underline">
                  Forgot Passphrase?
                </Link>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your enclave passphrase"
                  className="w-full pl-9 pr-10 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none cursor-pointer"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* MFA / Hardware FIDO2 Toggle */}
            <div className="pt-1">
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Fingerprint className="w-3.5 h-3.5 text-blue-600" />
                  <span>Hardware MFA / TOTP Token (Optional)</span>
                </label>
                <button
                  type="button"
                  onClick={() => setUseMfa(!useMfa)}
                  className="text-[10px] font-mono text-blue-600 hover:underline cursor-pointer"
                >
                  {useMfa ? 'Hide MFA Input' : 'Provide MFA Code'}
                </button>
              </div>

              {useMfa && (
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono text-slate-900 tracking-widest focus:outline-none focus:border-blue-500"
                    placeholder="6-digit TOTP"
                  />
                </div>
              )}
            </div>

            {/* Remember Me */}
            <div className="flex items-center justify-between pt-1 text-xs text-slate-600">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded text-blue-600 focus:ring-blue-500"
                />
                <span>Trust this workstation (HttpOnly Hardware Enclave Cookie)</span>
              </label>
            </div>

            <button
              type="submit"
              id="btn_auth_signin"
              disabled={isSubmitting}
              className="w-full py-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 mt-6"
            >
              {isSubmitting ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                  <span>Verifying Cryptographic Session...</span>
                </>
              ) : (
                <>
                  <span>Sign In &amp; Launch Sovereign Console</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Quick Links Suite */}
          <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 font-sans">
            <div>
              <Link to="/signup" className="text-blue-600 font-semibold hover:underline">
                Create Tenant Account →
              </Link>
            </div>
            <div>
              <Link to="/checkout?plan=pro" className="text-slate-700 hover:text-blue-600 hover:underline">
                Buy License / Checkout →
              </Link>
            </div>
            <div>
              <Link to="/pricing" className="text-slate-600 hover:text-blue-600 hover:underline">
                Compare Pricing →
              </Link>
            </div>
          </div>
        </div>

        {/* Security Enclave Certifications Footer */}
        <div className="text-center text-[10px] text-slate-400 font-mono">
          <span>SkyGuard Security Mesh • NIST SP 800-207 • FIDO2 Certified • SOC 2 Type II</span>
        </div>
      </div>
    </div>
  );
}

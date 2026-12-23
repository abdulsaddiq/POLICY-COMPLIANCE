import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import { BrandMark } from './BrandMark';
import { ThemeSwitch, type ResolvedTheme } from './ThemeSwitch';
import type { AuthUser } from '../types';

type AuthMode = 'login' | 'signup';

function passwordStrength(password: string): { score: number; label: string; color: string } {
  if (!password) return { score: 0, label: '', color: 'var(--pg-border-strong)' };
  let score = 0;
  if (password.length >= 8) score++;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score++;

  if (score <= 1) return { score: 1, label: 'Needs a bit more strength', color: 'var(--pg-non-compliant)' };
  if (score === 2) return { score: 2, label: 'Fair — add a number or symbol', color: 'var(--pg-approval)' };
  if (score === 3) return { score: 3, label: 'Good password', color: 'var(--pg-primary)' };
  return { score: 4, label: 'Strong password', color: 'var(--pg-compliant)' };
}

function detectInputKind(raw: string): 'email' | 'phone' | 'idle' {
  const trimmed = raw.trim();
  if (!trimmed) return 'idle';
  if (trimmed.includes('@') || /[a-zA-Z]/.test(trimmed)) return 'email';
  return 'phone';
}

export function AuthPage({
  hasUsers,
  theme,
  onToggleTheme,
  onAuthenticated,
}: {
  hasUsers: boolean;
  theme: ResolvedTheme;
  onToggleTheme: () => void;
  onAuthenticated: (user: AuthUser, isNewAccount: boolean) => void;
}) {
  const [mode, setMode] = useState<AuthMode>(() => (hasUsers ? 'login' : 'signup'));
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Signup fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [signupPassword, setSignupPassword] = useState('');

  const inputKind = useMemo(() => detectInputKind(identifier), [identifier]);
  const strength = useMemo(() => passwordStrength(signupPassword), [signupPassword]);

  function switchMode(next: AuthMode) {
    setMode(next);
    setError(null);
    setShowPassword(false);
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (!identifier.trim()) {
      setError('Enter your email address or phone number.');
      return;
    }
    if (!loginPassword) {
      setError('Enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.login({
        identifier: identifier.trim(),
        password: loginPassword,
        rememberMe,
      });
      onAuthenticated(res.user, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't sign you in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignupSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!email.trim() && !phone.trim()) {
      setError('Add an email address, a phone number, or both.');
      return;
    }
    if (signupPassword.length < 8) {
      setError('Choose a password with at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.signup({
        fullName: fullName.trim(),
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        organization: organization.trim() || undefined,
        password: signupPassword,
        rememberMe,
      });
      onAuthenticated(res.user, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create your account right now.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative min-h-dvh w-full flex flex-col text-[var(--pg-text-primary)] overflow-x-clip">
      <div className="pg-paper-canvas" aria-hidden="true" />

      {/* Minimal Floating Top Bar */}
      <header className="relative z-20 px-4 sm:px-8 pt-4 sm:pt-6 flex items-center justify-between max-w-[1220px] w-full mx-auto">
        <div className="flex items-center gap-2.5">
          <BrandMark size={30} className="text-[var(--pg-text-primary)]" />
          <span className="font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--pg-text-primary)]">
            PolicyGuard
          </span>
        </div>

        <ThemeSwitch theme={theme} onToggle={onToggleTheme} />
      </header>

      {/* Main Split Editorial Auth Layout */}
      <main className="relative z-10 flex-1 w-full max-w-[1160px] mx-auto px-4 sm:px-8 py-8 sm:py-12 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
        {/* Left Editorial Column (Desktop hero + floating real-life verdict previews) */}
        <section className="hidden lg:flex lg:col-span-6 flex-col gap-8 pr-4">
          <div className="space-y-4 pg-animate-hero">
            <h1 className="font-display text-[50px] xl:text-[56px] font-semibold leading-[1.06] tracking-[-0.03em] text-[var(--pg-text-primary)]">
              Policies without the PDF hunt.
            </h1>
            <p className="text-[17px] leading-[1.6] text-[var(--pg-text-secondary)] max-w-[460px]">
              Sign in once to check work travel, hiring rules, or college guidelines — with exact page quotes saved to your personal history.
            </p>
          </div>

          {/* Layered Translucent Glass Verdict Preview Cards */}
          <div className="relative space-y-3.5 max-w-[460px] pt-1" aria-hidden="true">
            <div className="pg-glass pg-float-slow rounded-2xl p-4 flex items-center gap-3.5 transition-transform duration-300 hover:translate-x-1.5">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl shrink-0"
                style={{ backgroundColor: 'var(--pg-compliant-bg)', color: 'var(--pg-compliant)' }}
              >
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[12.5px] font-semibold"
                    style={{ color: 'var(--pg-compliant)' }}
                  >
                    Compliant
                  </span>
                  <span className="font-mono text-[11px] text-[var(--pg-text-muted)]">
                    Travel · p. 2
                  </span>
                </div>
                <p className="text-[14px] font-medium text-[var(--pg-text-primary)] truncate">
                  Chicago hotel at $205/night is within standard tier.
                </p>
              </div>
            </div>

            <div className="pg-glass pg-float-slow-alt rounded-2xl p-4 flex items-center gap-3.5 ml-6 transition-transform duration-300 hover:translate-x-1.5">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl shrink-0"
                style={{ backgroundColor: 'var(--pg-approval-bg)', color: 'var(--pg-approval)' }}
              >
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[12.5px] font-semibold"
                    style={{ color: 'var(--pg-approval)' }}
                  >
                    Requires Approval
                  </span>
                  <span className="font-mono text-[11px] text-[var(--pg-text-muted)]">
                    Attendance · p. 1
                  </span>
                </div>
                <p className="text-[14px] font-medium text-[var(--pg-text-primary)] truncate">
                  Medical condonation at 68% needs Dean sign-off.
                </p>
              </div>
            </div>

            <div className="pg-glass rounded-2xl p-4 flex items-center gap-3.5 ml-2 transition-transform duration-300 hover:translate-x-1.5">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl shrink-0"
                style={{ backgroundColor: 'var(--pg-non-compliant-bg)', color: 'var(--pg-non-compliant)' }}
              >
                <XCircle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[12.5px] font-semibold"
                    style={{ color: 'var(--pg-non-compliant)' }}
                  >
                    Non-Compliant
                  </span>
                  <span className="font-mono text-[11px] text-[var(--pg-text-muted)]">
                    Internships · p. 1
                  </span>
                </div>
                <p className="text-[14px] font-medium text-[var(--pg-text-primary)] truncate">
                  Full-time unpaid student internships aren&apos;t permitted.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-[13.5px] text-[var(--pg-text-secondary)]">
            <ShieldCheck className="h-4.5 w-4.5 text-[var(--pg-accent)] shrink-0" aria-hidden="true" />
            <span>10 company, job &amp; college policy PDFs ready the moment you sign in.</span>
          </div>
        </section>

        {/* Right Frosted-Glass Auth Card */}
        <section className="lg:col-span-6 w-full max-w-[468px] mx-auto lg:ml-auto lg:mr-0">
          {/* Compact mobile headline */}
          <div className="lg:hidden text-center space-y-2 mb-6 px-2">
            <h1 className="font-display text-[34px] sm:text-[38px] font-semibold leading-[1.08] tracking-[-0.025em]">
              Policies without the PDF hunt.
            </h1>
            <p className="text-[15px] text-[var(--pg-text-secondary)]">
              Sign in with your email or phone number.
            </p>
          </div>

          <div className="pg-glass-panel pg-animate-result rounded-[28px] p-6 sm:p-8 space-y-6">
            {/* Header Copy */}
            <div className="space-y-1.5">
              <h2 className="font-display text-[26px] sm:text-[28px] font-semibold tracking-[-0.02em] text-[var(--pg-text-primary)]">
                {mode === 'login' ? 'Welcome back' : 'Create your account'}
              </h2>
              <p className="text-[14.5px] text-[var(--pg-text-secondary)]">
                {mode === 'login'
                  ? 'Use your email address or phone number to step right in.'
                  : !hasUsers
                    ? "You're the first person here — we'll set you up as workspace admin."
                    : 'Sign up once with your email or phone and return anytime.'}
              </p>
            </div>

            {/* Segmented Spring Tabs */}
            <div
              role="tablist"
              aria-label="Sign in or create account"
              className="relative grid grid-cols-2 rounded-xl p-1 bg-[var(--pg-bg-secondary)]/80 border border-[var(--pg-border-subtle)]"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-lg bg-[var(--pg-surface-elevated)] border border-[var(--pg-border-strong)] shadow-xs transition-transform duration-300"
                style={{
                  transform: mode === 'login' ? 'translate3d(4px, 0, 0)' : 'translate3d(calc(100% + 4px), 0, 0)',
                  transitionTimingFunction: 'var(--ease-spring)',
                }}
              />
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => switchMode('login')}
                className={`relative z-10 rounded-lg py-2 text-[14px] font-semibold cursor-pointer transition-colors ${
                  mode === 'login'
                    ? 'text-[var(--pg-text-primary)]'
                    : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                onClick={() => switchMode('signup')}
                className={`relative z-10 rounded-lg py-2 text-[14px] font-semibold cursor-pointer transition-colors ${
                  mode === 'signup'
                    ? 'text-[var(--pg-text-primary)]'
                    : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
                }`}
              >
                Create account
              </button>
            </div>

            {/* Inline Error Alert */}
            {error && (
              <div
                role="alert"
                style={{
                  borderColor: 'var(--pg-non-compliant-border)',
                  backgroundColor: 'var(--pg-non-compliant-bg)',
                }}
                className="rounded-xl border px-3.5 py-2.5 flex items-start gap-2.5 text-[13.5px] text-[var(--pg-text-primary)] pg-animate-dropdown"
              >
                <AlertCircle
                  className="h-4.5 w-4.5 shrink-0 mt-0.5"
                  style={{ color: 'var(--pg-non-compliant)' }}
                  aria-hidden="true"
                />
                <span>{error}</span>
              </div>
            )}

            {/* SIGN IN FORM */}
            {mode === 'login' ? (
              <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-identifier"
                    className="block text-[13.5px] font-semibold text-[var(--pg-text-primary)]"
                  >
                    Email or phone number
                  </label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pg-text-muted)]">
                      {inputKind === 'phone' ? (
                        <Phone className="h-4 w-4 text-[var(--pg-accent)]" aria-hidden="true" />
                      ) : (
                        <Mail className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <input
                      id="login-identifier"
                      name="identifier"
                      type="text"
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => {
                        setIdentifier(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="you@company.com or +91 98765 43210"
                      className="w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-10 pr-4 py-3 text-[15px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] focus:outline-none focus:border-[var(--pg-accent)] transition-colors"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-[13.5px] font-semibold text-[var(--pg-text-primary)]"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--pg-text-muted)]"
                      aria-hidden="true"
                    />
                    <input
                      id="login-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => {
                        setLoginPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="Enter your password"
                      className="w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-10 pr-11 py-3 text-[15px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] focus:outline-none focus:border-[var(--pg-accent)] transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <label className="flex items-center gap-2.5 text-[13.5px] text-[var(--pg-text-secondary)] cursor-pointer select-none pt-0.5">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--pg-accent)] cursor-pointer"
                  />
                  <span>Keep me signed in for 30 days</span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="pg-btn pg-btn-accent pg-tap-ring w-full inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3.5 min-h-[48px] text-[15px] font-semibold cursor-pointer disabled:opacity-70"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
                      <span>Signing in…</span>
                    </>
                  ) : (
                    <>
                      <span>Sign in</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </button>
              </form>
            ) : (
              /* CREATE ACCOUNT FORM */
              <form onSubmit={(e) => void handleSignupSubmit(e)} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <label
                    htmlFor="signup-name"
                    className="block text-[13.5px] font-semibold text-[var(--pg-text-primary)]"
                  >
                    Full name
                  </label>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--pg-text-muted)]"
                      aria-hidden="true"
                    />
                    <input
                      id="signup-name"
                      name="fullName"
                      type="text"
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="e.g. Maya Sharma"
                      className="w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-10 pr-4 py-2.5 text-[15px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] focus:outline-none focus:border-[var(--pg-accent)] transition-colors"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-email"
                      className="block text-[13px] font-semibold text-[var(--pg-text-primary)]"
                    >
                      Email address
                    </label>
                    <div className="relative">
                      <Mail
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--pg-text-muted)]"
                        aria-hidden="true"
                      />
                      <input
                        id="signup-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="you@work.com"
                        className="w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-9 pr-3 py-2.5 text-[14.5px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] focus:outline-none focus:border-[var(--pg-accent)] transition-colors"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-phone"
                      className="block text-[13px] font-semibold text-[var(--pg-text-primary)]"
                    >
                      Phone number
                    </label>
                    <div className="relative">
                      <Phone
                        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--pg-text-muted)]"
                        aria-hidden="true"
                      />
                      <input
                        id="signup-phone"
                        name="phone"
                        type="tel"
                        autoComplete="tel"
                        value={phone}
                        onChange={(e) => {
                          setPhone(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="+91 98765 43210"
                        className="w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-9 pr-3 py-2.5 text-[14.5px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] focus:outline-none focus:border-[var(--pg-accent)] transition-colors"
                      />
                    </div>
                  </div>
                </div>
                <p className="text-[12px] text-[var(--pg-text-muted)] -mt-2">
                  Provide an email, a phone number, or both — you can sign in with either one.
                </p>

                <div className="space-y-1.5">
                  <label
                    htmlFor="signup-org"
                    className="block text-[13px] font-semibold text-[var(--pg-text-primary)]"
                  >
                    Team or college <span className="font-normal text-[var(--pg-text-muted)]">(optional)</span>
                  </label>
                  <div className="relative">
                    <Building2
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--pg-text-muted)]"
                      aria-hidden="true"
                    />
                    <input
                      id="signup-org"
                      name="organization"
                      type="text"
                      autoComplete="organization"
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      placeholder="e.g. Product Team or CS Department"
                      className="w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-10 pr-4 py-2.5 text-[14.5px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] focus:outline-none focus:border-[var(--pg-accent)] transition-colors"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="signup-password"
                    className="block text-[13.5px] font-semibold text-[var(--pg-text-primary)]"
                  >
                    Create password
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--pg-text-muted)]"
                      aria-hidden="true"
                    />
                    <input
                      id="signup-password"
                      name="new-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={signupPassword}
                      onChange={(e) => {
                        setSignupPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="At least 8 characters"
                      className="w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-10 pr-11 py-2.5 text-[15px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] focus:outline-none focus:border-[var(--pg-accent)] transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--pg-text-muted)] hover:text-[var(--pg-text-primary)] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>

                  {signupPassword.length > 0 && (
                    <div className="space-y-1 pt-1">
                      <div className="grid grid-cols-4 gap-1.5">
                        {[1, 2, 3, 4].map((step) => (
                          <div
                            key={step}
                            className="h-1 rounded-full transition-colors duration-200"
                            style={{
                              backgroundColor:
                                step <= strength.score ? strength.color : 'var(--pg-border-subtle)',
                            }}
                          />
                        ))}
                      </div>
                      <p className="text-[11.5px] font-medium" style={{ color: strength.color }}>
                        {strength.label}
                      </p>
                    </div>
                  )}
                </div>

                <label className="flex items-center gap-2.5 text-[13.5px] text-[var(--pg-text-secondary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--pg-accent)] cursor-pointer"
                  />
                  <span>Keep me signed in on this device</span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="pg-btn pg-btn-accent pg-tap-ring w-full inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3.5 min-h-[48px] text-[15px] font-semibold cursor-pointer disabled:opacity-70"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
                      <span>Creating account…</span>
                    </>
                  ) : (
                    <>
                      <span>Create account &amp; continue</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </button>
              </form>
            )}

            <p className="text-center text-[12.5px] text-[var(--pg-text-muted)] pt-1 border-t border-[var(--pg-divider)]">
              {mode === 'login' ? (
                <>
                  New here?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className="font-semibold text-[var(--pg-accent-dark)] hover:underline cursor-pointer"
                  >
                    Create an account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="font-semibold text-[var(--pg-accent-dark)] hover:underline cursor-pointer"
                  >
                    Sign in
                  </button>
                </>
              )}
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}

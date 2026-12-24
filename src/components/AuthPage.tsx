import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  RotateCcw,
  ShieldCheck,
  User,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import { BrandMark } from './BrandMark';
import { SilverMistBackdrop } from './SilverMistBackdrop';
import { ThemeStudio } from './ThemeSwitch';
import type { ThemePreferences } from '../lib/themePreferences';
import type { AuthUser, OtpChannel, OtpChallengeResponse } from '../types';

type AuthMode = 'login' | 'signup' | 'forgot';
type SignupStep = 'details' | 'otp';
type ForgotStep = 'request' | 'verify' | 'reset';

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

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isValidEmail(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.length > 0 && trimmed.length <= 254 && EMAIL_RE.test(trimmed);
}

function isValidPhone(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /[a-zA-Z]/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

function validateIdentifier(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'Enter your email address or phone number.';
  if (trimmed.includes('@')) {
    return isValidEmail(trimmed) ? null : 'Enter a valid email address (for example, you@company.com).';
  }
  if (/[a-zA-Z]/.test(trimmed)) {
    return 'Enter a valid email address (with @) or a 7–15 digit phone number.';
  }
  return isValidPhone(trimmed)
    ? null
    : 'Enter a valid phone number (7 to 15 digits).';
}

function detectInputKind(raw: string): 'email' | 'phone' | 'idle' {
  const trimmed = raw.trim();
  if (!trimmed) return 'idle';
  if (trimmed.includes('@') || /[a-zA-Z]/.test(trimmed)) return 'email';
  return 'phone';
}

function getApiErrorCode(err: unknown): string | null {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  return null;
}

function focusField(id: string) {
  window.requestAnimationFrame(() => {
    const el = document.getElementById(id);
    if (el instanceof HTMLElement) el.focus();
  });
}

interface StatusPreviewItem {
  id: 'compliant' | 'approval' | 'non_compliant';
  label: string;
  source: string;
  summary: string;
  clause: string;
  quote: string;
  note: string;
  color: string;
  bg: string;
  borderHover: string;
  glow: string;
  floatClass?: string;
  indentClass?: string;
}

const STATUS_PREVIEWS: StatusPreviewItem[] = [
  {
    id: 'compliant',
    label: 'Compliant',
    source: 'Travel · p. 2',
    summary: 'Chicago hotel at $205/night is within standard tier.',
    clause: 'Section 3.2 · Lodging Caps',
    quote: '“Standard-tier lodging in Tier-1 US cities is covered up to $220/night before local taxes.”',
    note: 'No sign-off needed — proceed with standard booking.',
    color: 'var(--pg-compliant)',
    bg: 'var(--pg-compliant-bg)',
    borderHover: 'var(--pg-compliant-border)',
    glow: 'var(--pg-compliant-bg)',
    floatClass: 'pg-float-slow',
    indentClass: '',
  },
  {
    id: 'approval',
    label: 'Requires Approval',
    source: 'Attendance · p. 1',
    summary: 'Medical condonation at 68% needs Dean sign-off.',
    clause: 'Section 2.4 · Medical Exemptions',
    quote: '“Attendance between 65% and 74% with hospital documentation may be condoned by the Dean.”',
    note: 'Submit medical certificate to the Dean of Academics.',
    color: 'var(--pg-approval)',
    bg: 'var(--pg-approval-bg)',
    borderHover: 'var(--pg-approval-border)',
    glow: 'var(--pg-approval-bg)',
    floatClass: 'pg-float-slow-alt',
    indentClass: 'ml-6',
  },
  {
    id: 'non_compliant',
    label: 'Non-Compliant',
    source: 'Internships · p. 1',
    summary: "Full-time unpaid student internships aren't permitted.",
    clause: 'Section 1.3 · Minimum Stipend',
    quote: '“Full-time student internships exceeding 30 days must provide a stipend above the policy floor.”',
    note: 'Update compensation terms or reduce to credit-only part-time.',
    color: 'var(--pg-non-compliant)',
    bg: 'var(--pg-non-compliant-bg)',
    borderHover: 'var(--pg-non-compliant-border)',
    glow: 'var(--pg-non-compliant-bg)',
    floatClass: '',
    indentClass: 'ml-2',
  },
];

function StatusPreviewCard({
  item,
  expanded,
  onToggle,
}: {
  item: StatusPreviewItem;
  expanded: boolean;
  onToggle: () => void;
}) {
  const cardRef = useRef<HTMLButtonElement | null>(null);
  const [pulsing, setPulsing] = useState(false);

  const Icon =
    item.id === 'compliant'
      ? CheckCircle2
      : item.id === 'approval'
        ? AlertTriangle
        : XCircle;

  function handlePointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    if (e.pointerType !== 'mouse') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const nx = (x / rect.width) * 2 - 1;
    const ny = (y / rect.height) * 2 - 1;
    el.style.setProperty('--mx', `${x.toFixed(1)}px`);
    el.style.setProperty('--my', `${y.toFixed(1)}px`);
    el.style.transform = `perspective(900px) rotateX(${(-ny * 2.4).toFixed(2)}deg) rotateY(${(nx * 2.8).toFixed(2)}deg) translate3d(0, -3px, 0)`;
  }

  function handlePointerLeave() {
    const el = cardRef.current;
    if (!el) return;
    el.style.transform = '';
  }

  function handleClick() {
    setPulsing(true);
    window.setTimeout(() => setPulsing(false), 260);
    onToggle();
  }

  return (
    <button
      ref={cardRef}
      type="button"
      data-cursor="card"
      data-expanded={expanded ? 'true' : 'false'}
      aria-expanded={expanded}
      onClick={handleClick}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={
        {
          '--status-border-hover': item.borderHover,
          '--status-glow': item.glow,
        } as React.CSSProperties
      }
      className={`pg-glass pg-status-card ${expanded ? '' : item.floatClass || ''} ${pulsing ? 'pg-status-card-pulse' : ''} ${item.indentClass || ''} w-full text-left rounded-2xl p-4 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2`}
    >
      <div className="relative z-10 flex items-center gap-3.5">
        <div
          className="flex h-10 w-10 items-center justify-center rounded-xl shrink-0 transition-transform duration-200"
          style={{
            backgroundColor: item.bg,
            color: item.color,
            transform: expanded ? 'scale(1.04)' : undefined,
          }}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[12.5px] font-semibold tracking-[0.01em]"
              style={{ color: item.color }}
            >
              {item.label}
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--pg-text-muted)] shrink-0">
              <span>{item.source}</span>
              <ChevronDown
                className="h-3.5 w-3.5 transition-transform duration-200"
                style={{ transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)' }}
                aria-hidden="true"
              />
            </span>
          </div>
          <p className="text-[14px] font-medium text-[var(--pg-text-primary)] truncate">
            {item.summary}
          </p>
        </div>
      </div>

      <div className="pg-accordion relative z-10" data-open={expanded ? 'true' : 'false'}>
        <div className="pg-accordion-inner">
          <div className="mt-3 pt-3 border-t border-[var(--pg-divider)] space-y-1.5 pl-[54px] pr-1">
            <p className="text-[12.5px] italic text-[var(--pg-text-secondary)] leading-relaxed">
              {item.quote}
            </p>
            <p className="text-[11.5px] text-[var(--pg-text-muted)] flex items-center justify-between gap-2 pt-0.5">
              <span>{item.note}</span>
              <span className="font-mono text-[10.5px] shrink-0 text-[var(--pg-champagne)]/80">
                {item.clause}
              </span>
            </p>
          </div>
        </div>
      </div>
    </button>
  );
}

function MagneticButton({
  children,
  className = '',
  disabled,
  type = 'submit',
}: {
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
}) {
  const btnRef = useRef<HTMLButtonElement | null>(null);

  function handlePointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    if (disabled || e.pointerType !== 'mouse') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const el = btnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
    const dy = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
    el.style.transform = `translate3d(${(dx * 3.2).toFixed(2)}px, ${(dy * 2.2 - 1).toFixed(2)}px, 0)`;
  }

  function handlePointerLeave() {
    const el = btnRef.current;
    if (!el) return;
    el.style.transform = '';
  }

  function handlePointerDown() {
    if (disabled) return;
    const el = btnRef.current;
    if (!el) return;
    el.style.transform = 'translate3d(0, 0.5px, 0) scale(0.984)';
  }

  function handlePointerUp(e: React.PointerEvent<HTMLButtonElement>) {
    handlePointerMove(e);
  }

  return (
    <button
      ref={btnRef}
      type={type}
      disabled={disabled}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className={`pg-btn pg-btn-accent pg-btn-sheen pg-tap-ring ${className}`}
    >
      <span className="relative z-10 inline-flex items-center justify-center gap-2">
        {children}
      </span>
    </button>
  );
}

function PasswordEyeToggle({
  visible,
  onToggle,
}: {
  visible: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={visible ? 'Hide password' : 'Show password'}
      aria-pressed={visible}
      className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--pg-text-muted)] hover:text-[var(--pg-champagne)] hover:bg-[var(--pg-glass)] transition-colors cursor-pointer"
    >
      <span className="pg-eye-slot" aria-hidden="true">
        <EyeOff className="pg-eye-glyph h-4 w-4" data-visible={visible ? 'true' : 'false'} />
        <Eye className="pg-eye-glyph h-4 w-4" data-visible={visible ? 'false' : 'true'} />
      </span>
    </button>
  );
}

function TactileCheckbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <label className="inline-flex items-center gap-2.5 text-[13.5px] text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)] cursor-pointer select-none pt-0.5 transition-colors">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only"
      />
      <span
        aria-hidden="true"
        className="pg-checkbox-box relative flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border border-[var(--pg-border-strong)] bg-[var(--pg-surface-input)] shrink-0"
      >
        <svg viewBox="0 0 14 14" className="h-3 w-3" fill="none">
          <path
            d="M2.8 7.3L5.6 10.1L11.2 4.1"
            stroke="var(--pg-primary-fg)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="pg-checkbox-mark"
          />
        </svg>
      </span>
      <span>{label}</span>
    </label>
  );
}

function OtpInput({
  value,
  onChange,
  disabled,
  autoFocus,
  idPrefix,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  idPrefix: string;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = useMemo(() => {
    const clean = value.replace(/\D/g, '').slice(0, 6);
    return Array.from({ length: 6 }, (_, i) => clean[i] || '');
  }, [value]);

  useEffect(() => {
    if (autoFocus) {
      const idx = Math.min(value.replace(/\D/g, '').length, 5);
      refs.current[idx]?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocus]);

  function updateAt(index: number, raw: string) {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = [...digits];
      next[index] = '';
      onChange(next.join(''));
      return;
    }

    if (cleaned.length > 1) {
      const merged = cleaned.slice(0, 6);
      onChange(merged);
      const focusIdx = Math.min(merged.length, 5);
      refs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    onChange(next.join(''));
    if (index < 5) {
      refs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const next = [...digits];
        next[index] = '';
        onChange(next.join(''));
        e.preventDefault();
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = '';
        onChange(next.join(''));
        refs.current[index - 1]?.focus();
        e.preventDefault();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      refs.current[index - 1]?.focus();
      e.preventDefault();
    } else if (e.key === 'ArrowRight' && index < 5) {
      refs.current[index + 1]?.focus();
      e.preventDefault();
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    refs.current[Math.min(pasted.length, 5)]?.focus();
  }

  return (
    <div className="grid grid-cols-6 gap-2 sm:gap-2.5" role="group" aria-label="6-digit verification code">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            refs.current[index] = el;
          }}
          id={`${idPrefix}-${index}`}
          type="text"
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          maxLength={6}
          disabled={disabled}
          value={digit}
          aria-label={`Digit ${index + 1}`}
          onChange={(e) => updateAt(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.currentTarget.select()}
          className="pg-auth-input h-12 sm:h-13 w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] text-center font-mono text-[20px] font-semibold text-[var(--pg-text-primary)] disabled:opacity-60"
        />
      ))}
    </div>
  );
}

function PreviewCodeNotice({
  code,
  channel,
  onFill,
}: {
  code: string;
  channel?: OtpChannel;
  onFill: () => void;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onFill();
    }
  }

  return (
    <div
      style={{
        borderColor: 'var(--pg-approval-border)',
        backgroundColor: 'var(--pg-approval-bg)',
      }}
      className="rounded-xl border px-3.5 py-3 space-y-2 pg-animate-dropdown"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <p className="text-[12.5px] font-semibold text-[var(--pg-text-primary)]">
            Preview verification code
          </p>
          <p className="text-[12px] text-[var(--pg-text-secondary)] leading-snug">
            {channel === 'phone'
              ? 'SMS delivery is not connected yet — use this code to verify.'
              : 'Email delivery is not connected yet — use this code to verify.'}
          </p>
        </div>
        <span className="font-mono text-[16px] font-bold tracking-[0.14em] text-[var(--pg-text-primary)] bg-[var(--pg-surface-elevated)] border border-[var(--pg-border-subtle)] rounded-lg px-2.5 py-1 shrink-0">
          {code}
        </span>
      </div>
      <div className="flex items-center gap-2 pt-0.5">
        <button
          type="button"
          onClick={onFill}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pg-surface-elevated)] border border-[var(--pg-border-strong)] px-2.5 py-1 text-[12px] font-semibold text-[var(--pg-text-primary)] hover:border-[var(--pg-accent)] transition-colors cursor-pointer"
        >
          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--pg-accent)]" aria-hidden="true" />
          <span>Fill code</span>
        </button>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] font-medium text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)] transition-colors cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[var(--pg-compliant)]" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}

export function AuthPage({
  hasUsers,
  themePrefs,
  onUpdateThemePrefs,
  onAuthenticated,
}: {
  hasUsers: boolean;
  themePrefs: ThemePreferences;
  onUpdateThemePrefs: (patch: Partial<ThemePreferences>, origin?: { x: number; y: number }) => void;
  onAuthenticated: (user: AuthUser, isNewAccount: boolean) => void;
}) {
  const [mode, setMode] = useState<AuthMode>(() => (hasUsers ? 'login' : 'signup'));
  const [signupStep, setSignupStep] = useState<SignupStep>('details');
  const [forgotStep, setForgotStep] = useState<ForgotStep>('request');

  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [expandedPreviewId, setExpandedPreviewId] = useState<StatusPreviewItem['id'] | null>(null);
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = mq.matches;
    const onChange = (event: MediaQueryListEvent) => {
      reducedMotionRef.current = event.matches;
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Signup fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupChannelChoice, setSignupChannelChoice] = useState<OtpChannel>('email');
  const [signupOtp, setSignupOtp] = useState('');
  const [signupChallenge, setSignupChallenge] = useState<OtpChallengeResponse | null>(null);
  const [signupChallengeKey, setSignupChallengeKey] = useState<string | null>(null);
  const [signupCooldown, setSignupCooldown] = useState(0);

  // Forgot password fields
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotChallenge, setForgotChallenge] = useState<OtpChallengeResponse | null>(null);
  const [forgotCooldown, setForgotCooldown] = useState(0);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const inputKind = useMemo(() => detectInputKind(identifier), [identifier]);
  const forgotInputKind = useMemo(() => detectInputKind(forgotIdentifier), [forgotIdentifier]);
  const strength = useMemo(() => passwordStrength(signupPassword), [signupPassword]);
  const resetStrength = useMemo(() => passwordStrength(newPassword), [newPassword]);
  const hasBothSignupContacts = Boolean(email.trim() && phone.trim());

  // Tick resend countdown timers
  useEffect(() => {
    if (signupCooldown <= 0 && forgotCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setSignupCooldown((prev) => (prev > 0 ? prev - 1 : 0));
      setForgotCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [signupCooldown, forgotCooldown]);

  function clearFeedback() {
    setError(null);
    setErrorCode(null);
    setFieldErrors({});
    setNotice(null);
  }

  function clearFieldError(field: string) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
    if (error) {
      setError(null);
      setErrorCode(null);
    }
  }

  function handleCardPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== 'mouse' || reducedMotionRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const px = ((e.clientX - rect.left) / rect.width) * 100;
    const py = ((e.clientY - rect.top) / rect.height) * 100;
    e.currentTarget.style.setProperty('--px', `${px.toFixed(1)}%`);
    e.currentTarget.style.setProperty('--py', `${py.toFixed(1)}%`);
  }

  function switchMode(next: AuthMode) {
    setMode(next);
    clearFeedback();
    setShowPassword(false);
    setShowConfirmPassword(false);
    if (next === 'signup') {
      setSignupStep('details');
      setSignupOtp('');
      if (identifier.trim() && !email.trim() && !phone.trim()) {
        if (identifier.includes('@') && isValidEmail(identifier)) {
          setEmail(identifier.trim());
        } else if (isValidPhone(identifier)) {
          setPhone(identifier.trim());
        }
      }
    }
    if (next === 'forgot') {
      setForgotStep('request');
      setForgotOtp('');
      setResetToken('');
      setNewPassword('');
      setConfirmNewPassword('');
      setForgotChallenge(null);
      if (identifier.trim() && !forgotIdentifier.trim()) {
        setForgotIdentifier(identifier.trim());
      }
    }
  }

  function openForgotPassword() {
    setForgotIdentifier(identifier.trim());
    setForgotStep('request');
    setForgotOtp('');
    setForgotChallenge(null);
    setResetToken('');
    setNewPassword('');
    setConfirmNewPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    clearFeedback();
    setMode('forgot');
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    clearFeedback();

    const nextFieldErrors: Record<string, string> = {};
    const idError = validateIdentifier(identifier);
    if (idError) nextFieldErrors.loginIdentifier = idError;
    if (!loginPassword) {
      nextFieldErrors.loginPassword = 'Enter your password.';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      focusField(nextFieldErrors.loginIdentifier ? 'login-identifier' : 'login-password');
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
      setErrorCode(getApiErrorCode(err));
      setError(err instanceof Error ? err.message : "Couldn't sign you in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  function selectedSignupChannel(): OtpChannel {
    if (email.trim() && phone.trim()) return signupChannelChoice;
    return email.trim() ? 'email' : 'phone';
  }

  function currentSignupChallengeKey(channel: OtpChannel): string {
    const destination = channel === 'email' ? email.trim().toLowerCase() : phone.replace(/\D/g, '');
    return `${channel}:${destination}`;
  }

  async function sendSignupOtp(isResend = false) {
    if (isResend) setResending(true);
    else setSubmitting(true);
    clearFeedback();

    try {
      const channel = selectedSignupChannel();
      const challengeKey = currentSignupChallengeKey(channel);
      const res = await api.requestSignupOtp({
        fullName: fullName.trim(),
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        password: signupPassword,
        channel,
      });
      setSignupChallenge(res);
      setSignupChallengeKey(challengeKey);
      setSignupCooldown(res.resendAfterSeconds ?? 30);
      setSignupOtp('');
      setSignupStep('otp');
      if (isResend) {
        setNotice(`A new 6-digit code was sent to ${res.maskedDestination}.`);
      }
    } catch (err) {
      setErrorCode(getApiErrorCode(err));
      setError(err instanceof Error ? err.message : "Couldn't send a verification code. Please try again.");
    } finally {
      setSubmitting(false);
      setResending(false);
    }
  }

  async function handleSignupDetailsSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    clearFeedback();

    const nextFieldErrors: Record<string, string> = {};
    if (fullName.trim().length < 2) {
      nextFieldErrors.signupName = 'Please enter your full name (at least 2 characters).';
    }
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();
    if (!trimmedEmail && !trimmedPhone) {
      nextFieldErrors.signupEmail = 'Add an email address or phone number.';
      nextFieldErrors.signupPhone = 'Add a phone number or email address.';
    } else {
      if (trimmedEmail && !isValidEmail(trimmedEmail)) {
        nextFieldErrors.signupEmail = 'Enter a valid email address.';
      }
      if (trimmedPhone && !isValidPhone(trimmedPhone)) {
        nextFieldErrors.signupPhone = 'Enter 7 to 15 digits.';
      }
    }
    if (signupPassword.length < 8) {
      nextFieldErrors.signupPassword = 'Use at least 8 characters.';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      if (nextFieldErrors.signupName) focusField('signup-name');
      else if (nextFieldErrors.signupEmail) focusField('signup-email');
      else if (nextFieldErrors.signupPhone) focusField('signup-phone');
      else if (nextFieldErrors.signupPassword) focusField('signup-password');
      return;
    }

    const channel = selectedSignupChannel();
    const nextKey = currentSignupChallengeKey(channel);
    if (signupChallenge && signupChallengeKey === nextKey && signupCooldown > 0) {
      setSignupStep('otp');
      setNotice(`Enter the 6-digit code already sent to ${signupChallenge.maskedDestination}.`);
      return;
    }

    await sendSignupOtp(false);
  }

  async function handleSignupVerifySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    clearFeedback();

    const cleanCode = signupOtp.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setFieldErrors({ signupOtp: 'Enter all 6 digits of your verification code.' });
      focusField('signup-otp-0');
      return;
    }
    if (!signupChallenge?.challengeId) {
      setError('Please request a new verification code.');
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
        otpChallengeId: signupChallenge.challengeId,
        otpCode: cleanCode,
        verificationChannel: signupChallenge.channel,
      });
      onAuthenticated(res.user, true);
    } catch (err) {
      setErrorCode(getApiErrorCode(err));
      setError(err instanceof Error ? err.message : "Couldn't verify that code. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function sendForgotOtp(isResend = false) {
    if (isResend) setResending(true);
    else setSubmitting(true);
    clearFeedback();

    try {
      const res = await api.forgotPasswordRequest({
        identifier: forgotIdentifier.trim(),
      });
      setForgotChallenge(res);
      setForgotCooldown(res.resendAfterSeconds ?? 30);
      setForgotOtp('');
      if (res.challengeId) {
        setForgotStep('verify');
        if (isResend) {
          setNotice(`A new 6-digit code was sent to ${res.maskedDestination}.`);
        }
      } else {
        setNotice(
          res.message ||
            "If an account matches that email or phone number, we've sent a 6-digit reset code."
        );
      }
    } catch (err) {
      setErrorCode(getApiErrorCode(err));
      setError(err instanceof Error ? err.message : "Couldn't send a reset code. Please try again.");
    } finally {
      setSubmitting(false);
      setResending(false);
    }
  }

  async function handleForgotRequestSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    clearFeedback();

    const idError = validateIdentifier(forgotIdentifier);
    if (idError) {
      setFieldErrors({ forgotIdentifier: idError });
      focusField('forgot-identifier');
      return;
    }
    await sendForgotOtp(false);
  }

  async function handleForgotVerifySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    clearFeedback();

    const cleanCode = forgotOtp.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setFieldErrors({ forgotOtp: 'Enter all 6 digits of your reset code.' });
      focusField('forgot-otp-0');
      return;
    }
    if (!forgotChallenge?.challengeId) {
      setError('Please request a new reset code.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.forgotPasswordVerify({
        challengeId: forgotChallenge.challengeId,
        code: cleanCode,
      });
      setResetToken(res.resetToken);
      setShowPassword(false);
      setShowConfirmPassword(false);
      setForgotStep('reset');
    } catch (err) {
      setErrorCode(getApiErrorCode(err));
      setError(err instanceof Error ? err.message : "Couldn't verify that code. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleForgotResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    clearFeedback();

    const nextFieldErrors: Record<string, string> = {};
    if (newPassword.length < 8) {
      nextFieldErrors.resetPassword = 'Choose a new password with at least 8 characters.';
    }
    if (!confirmNewPassword || newPassword !== confirmNewPassword) {
      nextFieldErrors.confirmNewPassword = 'Your passwords do not match. Please re-enter them.';
    }
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      focusField(nextFieldErrors.resetPassword ? 'reset-password' : 'reset-password-confirm');
      return;
    }
    if (!resetToken) {
      setError('Your reset session has expired. Please start over.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.forgotPasswordReset({
        resetToken,
        newPassword,
      });
      setIdentifier(forgotIdentifier.trim());
      setLoginPassword('');
      setResetToken('');
      setNewPassword('');
      setConfirmNewPassword('');
      setForgotChallenge(null);
      setForgotStep('request');
      setShowPassword(false);
      setMode('login');
      setNotice(res.message || 'Your password has been updated. Sign in with your new password.');
    } catch (err) {
      setErrorCode(getApiErrorCode(err));
      setError(err instanceof Error ? err.message : "Couldn't reset your password. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const cardHeading =
    mode === 'login'
      ? 'Welcome back'
      : mode === 'signup'
        ? signupStep === 'details'
          ? 'Create your account'
          : 'Verify your account'
        : forgotStep === 'request'
          ? 'Reset your password'
          : forgotStep === 'verify'
            ? 'Enter reset code'
            : 'Choose a new password';

  const cardSubtitle =
    mode === 'login'
      ? 'Use your email address or phone number to step right in.'
      : mode === 'signup'
        ? signupStep === 'details'
          ? !hasUsers
            ? "You're the first person here — we'll set you up as workspace admin."
            : 'Sign up once with your email or phone and verify with a 6-digit code.'
          : `We sent a 6-digit code to ${signupChallenge?.maskedDestination || 'your contact'}.`
        : forgotStep === 'request'
          ? "Enter your email or phone number and we'll send a 6-digit code to verify it's you."
          : forgotStep === 'verify'
            ? `Enter the 6-digit code sent to ${forgotChallenge?.maskedDestination || 'your contact'}.`
            : 'Create a strong new password. Other signed-in sessions will be signed out.';

  return (
    <div className="relative min-h-dvh w-full flex flex-col text-[var(--pg-text-primary)] overflow-x-clip">
      <div className="pg-google-bar fixed top-0 inset-x-0 z-50 pointer-events-none" aria-hidden="true" />
      <SilverMistBackdrop />

      {/* Minimal Floating Top Bar */}
      <header className="relative z-20 px-4 sm:px-8 pt-5 sm:pt-7 flex items-center justify-between max-w-[1220px] w-full mx-auto">
        <div className="flex items-center gap-2.5">
          <BrandMark size={30} className="text-[var(--pg-text-primary)]" />
          <span className="font-display text-[20px] font-semibold tracking-[-0.02em] text-[var(--pg-text-primary)]">
            PolicyGuard
          </span>
        </div>
        <ThemeStudio prefs={themePrefs} onUpdate={onUpdateThemePrefs} />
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

          {/* Layered Interactive Glass Verdict Preview Cards */}
          <div className="relative space-y-3.5 max-w-[468px] pt-1" role="group" aria-label="Example policy verdicts">
            {STATUS_PREVIEWS.map((item) => (
              <StatusPreviewCard
                key={item.id}
                item={item}
                expanded={expandedPreviewId === item.id}
                onToggle={() =>
                  setExpandedPreviewId((prev) => (prev === item.id ? null : item.id))
                }
              />
            ))}
          </div>

          <div className="flex items-center gap-2.5 text-[13.5px] text-[var(--pg-text-secondary)]">
            <ShieldCheck className="h-4.5 w-4.5 text-[var(--pg-champagne)] shrink-0" aria-hidden="true" />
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

          <div
            onPointerMove={handleCardPointerMove}
            className="pg-glass-panel pg-auth-panel-glow pg-animate-result rounded-[28px] p-6 sm:p-8 space-y-6"
          >
            {/* Header Copy */}
            <div className="space-y-1.5">
              {mode === 'forgot' && (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)] mb-1 cursor-pointer transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back to sign in</span>
                </button>
              )}
              <h2 className="font-display text-[26px] sm:text-[28px] font-semibold tracking-[-0.02em] text-[var(--pg-text-primary)]">
                {cardHeading}
              </h2>
              <p className="text-[14.5px] text-[var(--pg-text-secondary)]">{cardSubtitle}</p>
            </div>

            {/* Segmented Spring Tabs (Sign in / Create account) */}
            {mode !== 'forgot' && signupStep === 'details' && (
              <div
                role="tablist"
                aria-label="Sign in or create account"
                className="relative grid grid-cols-2 rounded-xl p-1 bg-[var(--pg-bg-secondary)]/80 border border-[var(--pg-border-subtle)]"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-lg bg-[var(--pg-surface-elevated)] border border-[var(--pg-border-strong)] shadow-xs transition-transform duration-300"
                  style={{
                    transform:
                      mode === 'login'
                        ? 'translate3d(4px, 0, 0)'
                        : 'translate3d(calc(100% + 4px), 0, 0)',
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
            )}

            {/* Inline Success / Info Notice */}
            {notice && (
              <div
                role="status"
                style={{
                  borderColor: 'var(--pg-compliant-border)',
                  backgroundColor: 'var(--pg-compliant-bg)',
                }}
                className="rounded-xl border px-3.5 py-2.5 flex items-start gap-2.5 text-[13.5px] text-[var(--pg-text-primary)] pg-animate-dropdown"
              >
                <CheckCircle2
                  className="h-4.5 w-4.5 shrink-0 mt-0.5"
                  style={{ color: 'var(--pg-compliant)' }}
                  aria-hidden="true"
                />
                <span>{notice}</span>
              </div>
            )}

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
                <div className="space-y-1.5 min-w-0">
                  <p className="leading-[1.45]">{error}</p>
                  {errorCode === 'NO_USERS' && mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--pg-champagne)] hover:underline cursor-pointer"
                    >
                      <span>Create account</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* SIGN IN FORM */}
            {mode === 'login' && (
              <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-identifier"
                    className="block text-[13.5px] font-semibold text-[var(--pg-text-primary)]"
                  >
                    Email or phone number
                  </label>
                  <div className="group relative">
                    <span className="pg-input-icon pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pg-text-muted)]">
                      {inputKind === 'phone' ? (
                        <Phone className="h-4 w-4 text-[var(--pg-champagne)]" aria-hidden="true" />
                      ) : (
                        <Mail className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <input
                      id="login-identifier"
                      name="identifier"
                      type="text"
                      autoComplete="username"
                      data-invalid={fieldErrors.loginIdentifier ? 'true' : undefined}
                      aria-invalid={Boolean(fieldErrors.loginIdentifier)}
                      aria-describedby={fieldErrors.loginIdentifier ? 'login-identifier-error' : undefined}
                      value={identifier}
                      onChange={(e) => {
                        setIdentifier(e.target.value);
                        clearFieldError('loginIdentifier');
                      }}
                      placeholder="you@company.com or +91 98765 43210"
                      className={`pg-auth-input w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-10 py-3 text-[15px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] ${
                        inputKind !== 'idle' ? 'pr-16' : 'pr-4'
                      }`}
                    />
                    {inputKind !== 'idle' && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[11px] font-medium tracking-[0.02em] text-[var(--pg-champagne)]/80"
                      >
                        {inputKind === 'phone' ? 'Phone' : 'Email'}
                      </span>
                    )}
                  </div>
                  {fieldErrors.loginIdentifier && (
                    <p
                      id="login-identifier-error"
                      className="pg-field-error text-[12px] font-medium text-[var(--pg-non-compliant)]"
                    >
                      {fieldErrors.loginIdentifier}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="login-password"
                      className="block text-[13.5px] font-semibold text-[var(--pg-text-primary)]"
                    >
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={openForgotPassword}
                      className="text-[12.5px] font-semibold text-[var(--pg-accent-dark)] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="group relative">
                    <Lock
                      className="pg-input-icon pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--pg-text-muted)]"
                      aria-hidden="true"
                    />
                    <input
                      id="login-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      data-invalid={fieldErrors.loginPassword ? 'true' : undefined}
                      aria-invalid={Boolean(fieldErrors.loginPassword)}
                      aria-describedby={fieldErrors.loginPassword ? 'login-password-error' : undefined}
                      value={loginPassword}
                      onChange={(e) => {
                        setLoginPassword(e.target.value);
                        clearFieldError('loginPassword');
                      }}
                      placeholder="Enter your password"
                      className="pg-auth-input w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-10 pr-11 py-3 text-[15px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)]"
                    />
                    <PasswordEyeToggle
                      visible={showPassword}
                      onToggle={() => setShowPassword((v) => !v)}
                    />
                  </div>
                  {fieldErrors.loginPassword && (
                    <p
                      id="login-password-error"
                      className="pg-field-error text-[12px] font-medium text-[var(--pg-non-compliant)]"
                    >
                      {fieldErrors.loginPassword}
                    </p>
                  )}
                </div>

                <TactileCheckbox
                  checked={rememberMe}
                  onChange={setRememberMe}
                  label="Keep me signed in for 30 days"
                />

                <MagneticButton
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center rounded-xl px-5 py-3.5 min-h-[48px] text-[15px] font-semibold cursor-pointer disabled:opacity-70"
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
                </MagneticButton>
              </form>
            )}

            {/* SIGN UP — STEP 1: DETAILS */}
            {mode === 'signup' && signupStep === 'details' && (
              <form onSubmit={(e) => void handleSignupDetailsSubmit(e)} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <label
                    htmlFor="signup-name"
                    className="block text-[13.5px] font-semibold text-[var(--pg-text-primary)]"
                  >
                    Full name
                  </label>
                  <div className="group relative">
                    <User
                      className="pg-input-icon pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--pg-text-muted)]"
                      aria-hidden="true"
                    />
                    <input
                      id="signup-name"
                      name="fullName"
                      type="text"
                      autoComplete="name"
                      data-invalid={fieldErrors.signupName ? 'true' : undefined}
                      aria-invalid={Boolean(fieldErrors.signupName)}
                      aria-describedby={fieldErrors.signupName ? 'signup-name-error' : undefined}
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        clearFieldError('signupName');
                      }}
                      placeholder="e.g. Maya Sharma"
                      className="pg-auth-input w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-10 pr-4 py-2.5 text-[15px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)]"
                    />
                  </div>
                  {fieldErrors.signupName && (
                    <p
                      id="signup-name-error"
                      className="pg-field-error text-[12px] font-medium text-[var(--pg-non-compliant)]"
                    >
                      {fieldErrors.signupName}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-email"
                      className="block text-[13px] font-semibold text-[var(--pg-text-primary)]"
                    >
                      Email address
                    </label>
                    <div className="group relative">
                      <Mail
                        className="pg-input-icon pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--pg-text-muted)]"
                        aria-hidden="true"
                      />
                      <input
                        id="signup-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        data-invalid={fieldErrors.signupEmail ? 'true' : undefined}
                        aria-invalid={Boolean(fieldErrors.signupEmail)}
                        aria-describedby={fieldErrors.signupEmail ? 'signup-email-error' : undefined}
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          clearFieldError('signupEmail');
                          clearFieldError('signupPhone');
                        }}
                        placeholder="you@work.com"
                        className="pg-auth-input w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-9 pr-3 py-2.5 text-[14.5px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)]"
                      />
                    </div>
                    {fieldErrors.signupEmail && (
                      <p
                        id="signup-email-error"
                        className="pg-field-error text-[12px] font-medium text-[var(--pg-non-compliant)]"
                      >
                        {fieldErrors.signupEmail}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-phone"
                      className="block text-[13px] font-semibold text-[var(--pg-text-primary)]"
                    >
                      Phone number
                    </label>
                    <div className="group relative">
                      <Phone
                        className="pg-input-icon pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--pg-text-muted)]"
                        aria-hidden="true"
                      />
                      <input
                        id="signup-phone"
                        name="phone"
                        type="tel"
                        autoComplete="tel"
                        data-invalid={fieldErrors.signupPhone ? 'true' : undefined}
                        aria-invalid={Boolean(fieldErrors.signupPhone)}
                        aria-describedby={fieldErrors.signupPhone ? 'signup-phone-error' : undefined}
                        value={phone}
                        onChange={(e) => {
                          setPhone(e.target.value);
                          clearFieldError('signupPhone');
                          clearFieldError('signupEmail');
                        }}
                        placeholder="+91 98765 43210"
                        className="pg-auth-input w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-9 pr-3 py-2.5 text-[14.5px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)]"
                      />
                    </div>
                    {fieldErrors.signupPhone && (
                      <p
                        id="signup-phone-error"
                        className="pg-field-error text-[12px] font-medium text-[var(--pg-non-compliant)]"
                      >
                        {fieldErrors.signupPhone}
                      </p>
                    )}
                  </div>
                </div>
                <p className="text-[12px] text-[var(--pg-text-muted)] -mt-2">
                  Provide an email, a phone number, or both — you can sign in with either one.
                </p>

                {hasBothSignupContacts && (
                  <div className="space-y-1.5 pg-animate-dropdown">
                    <span className="block text-[12.5px] font-semibold text-[var(--pg-text-primary)]">
                      Send verification code via
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setSignupChannelChoice('email')}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[13px] font-semibold cursor-pointer transition-colors ${
                          signupChannelChoice === 'email'
                            ? 'border-[var(--pg-accent)] bg-[var(--pg-accent-soft)] text-[var(--pg-text-primary)]'
                            : 'border-[var(--pg-border-subtle)] bg-[var(--pg-surface-input)] text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
                        }`}
                      >
                        <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Email</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSignupChannelChoice('phone')}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[13px] font-semibold cursor-pointer transition-colors ${
                          signupChannelChoice === 'phone'
                            ? 'border-[var(--pg-accent)] bg-[var(--pg-accent-soft)] text-[var(--pg-text-primary)]'
                            : 'border-[var(--pg-border-subtle)] bg-[var(--pg-surface-input)] text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
                        }`}
                      >
                        <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Phone SMS</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="signup-org"
                    className="block text-[13px] font-semibold text-[var(--pg-text-primary)]"
                  >
                    Team or college <span className="font-normal text-[var(--pg-text-muted)]">(optional)</span>
                  </label>
                  <div className="group relative">
                    <Building2
                      className="pg-input-icon pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--pg-text-muted)]"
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
                      className="pg-auth-input w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-10 pr-4 py-2.5 text-[14.5px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)]"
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
                  <div className="group relative">
                    <Lock
                      className="pg-input-icon pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--pg-text-muted)]"
                      aria-hidden="true"
                    />
                    <input
                      id="signup-password"
                      name="new-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      data-invalid={fieldErrors.signupPassword ? 'true' : undefined}
                      aria-invalid={Boolean(fieldErrors.signupPassword)}
                      aria-describedby={fieldErrors.signupPassword ? 'signup-password-error' : undefined}
                      value={signupPassword}
                      onChange={(e) => {
                        setSignupPassword(e.target.value);
                        clearFieldError('signupPassword');
                      }}
                      placeholder="At least 8 characters"
                      className="pg-auth-input w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-10 pr-11 py-2.5 text-[15px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)]"
                    />
                    <PasswordEyeToggle
                      visible={showPassword}
                      onToggle={() => setShowPassword((v) => !v)}
                    />
                  </div>
                  {fieldErrors.signupPassword && (
                    <p
                      id="signup-password-error"
                      className="pg-field-error text-[12px] font-medium text-[var(--pg-non-compliant)]"
                    >
                      {fieldErrors.signupPassword}
                    </p>
                  )}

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

                <TactileCheckbox
                  checked={rememberMe}
                  onChange={setRememberMe}
                  label="Keep me signed in on this device"
                />

                <MagneticButton
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center rounded-xl px-5 py-3.5 min-h-[48px] text-[15px] font-semibold cursor-pointer disabled:opacity-70"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
                      <span>Sending code…</span>
                    </>
                  ) : (
                    <>
                      <span>Send verification code</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </MagneticButton>
              </form>
            )}

            {/* SIGN UP — STEP 2: OTP VERIFICATION */}
            {mode === 'signup' && signupStep === 'otp' && (
              <form onSubmit={(e) => void handleSignupVerifySubmit(e)} className="space-y-4" noValidate>
                <div className="rounded-xl border border-[var(--pg-border-subtle)] bg-[var(--pg-bg-secondary)]/55 px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--pg-accent-soft)] text-[var(--pg-accent)] shrink-0">
                      {signupChallenge?.channel === 'phone' ? (
                        <Phone className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Mail className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11.5px] text-[var(--pg-text-muted)]">Code sent to</p>
                      <p className="text-[13.5px] font-semibold text-[var(--pg-text-primary)] truncate">
                        {signupChallenge?.maskedDestination}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      clearFeedback();
                      setSignupStep('details');
                      setSignupOtp('');
                    }}
                    className="text-[12.5px] font-semibold text-[var(--pg-accent-dark)] hover:underline cursor-pointer shrink-0"
                  >
                    Edit details
                  </button>
                </div>

                {signupChallenge?.deliveryMode === 'preview' && signupChallenge.previewCode && (
                  <PreviewCodeNotice
                    code={signupChallenge.previewCode}
                    channel={signupChallenge.channel}
                    onFill={() => {
                      setSignupOtp(signupChallenge.previewCode || '');
                      if (error) setError(null);
                    }}
                  />
                )}

                <div className="space-y-2">
                  <label
                    htmlFor="signup-otp-0"
                    className="block text-[13.5px] font-semibold text-[var(--pg-text-primary)]"
                  >
                    6-digit verification code
                  </label>
                  <OtpInput
                    idPrefix="signup-otp"
                    value={signupOtp}
                    disabled={submitting}
                    autoFocus
                    onChange={(next) => {
                      setSignupOtp(next);
                      clearFieldError('signupOtp');
                    }}
                  />
                  {fieldErrors.signupOtp && (
                    <p className="pg-field-error text-[12px] font-medium text-[var(--pg-non-compliant)]">
                      {fieldErrors.signupOtp}
                    </p>
                  )}
                  <p className="text-[12px] text-[var(--pg-text-muted)]">
                    Code expires in 10 minutes.
                  </p>
                </div>

                <MagneticButton
                  type="submit"
                  disabled={submitting || signupOtp.replace(/\D/g, '').length !== 6}
                  className="w-full inline-flex items-center justify-center rounded-xl px-5 py-3.5 min-h-[48px] text-[15px] font-semibold cursor-pointer disabled:opacity-70"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
                      <span>Verifying &amp; creating account…</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      <span>Verify &amp; create account</span>
                    </>
                  )}
                </MagneticButton>

                <div className="flex items-center justify-between gap-2 text-[13px] pt-0.5">
                  <span className="text-[var(--pg-text-muted)]">Didn&apos;t receive it?</span>
                  <button
                    type="button"
                    disabled={signupCooldown > 0 || resending}
                    onClick={() => void sendSignupOtp(true)}
                    className="inline-flex items-center gap-1.5 font-semibold text-[var(--pg-accent-dark)] hover:underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed cursor-pointer"
                  >
                    {resending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {signupCooldown > 0 ? `Resend in ${signupCooldown}s` : 'Resend code'}
                    </span>
                  </button>
                </div>
              </form>
            )}

            {/* FORGOT PASSWORD — STEP 1: REQUEST OTP */}
            {mode === 'forgot' && forgotStep === 'request' && (
              <form onSubmit={(e) => void handleForgotRequestSubmit(e)} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <label
                    htmlFor="forgot-identifier"
                    className="block text-[13.5px] font-semibold text-[var(--pg-text-primary)]"
                  >
                    Email or phone number
                  </label>
                  <div className="group relative">
                    <span className="pg-input-icon pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pg-text-muted)]">
                      {forgotInputKind === 'phone' ? (
                        <Phone className="h-4 w-4 text-[var(--pg-champagne)]" aria-hidden="true" />
                      ) : (
                        <Mail className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <input
                      id="forgot-identifier"
                      name="forgotIdentifier"
                      type="text"
                      autoComplete="username"
                      autoFocus
                      data-invalid={fieldErrors.forgotIdentifier ? 'true' : undefined}
                      aria-invalid={Boolean(fieldErrors.forgotIdentifier)}
                      aria-describedby={fieldErrors.forgotIdentifier ? 'forgot-identifier-error' : undefined}
                      value={forgotIdentifier}
                      onChange={(e) => {
                        setForgotIdentifier(e.target.value);
                        clearFieldError('forgotIdentifier');
                      }}
                      placeholder="you@company.com or +91 98765 43210"
                      className={`pg-auth-input w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-10 py-3 text-[15px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] ${
                        forgotInputKind !== 'idle' ? 'pr-16' : 'pr-4'
                      }`}
                    />
                    {forgotInputKind !== 'idle' && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[11px] font-medium tracking-[0.02em] text-[var(--pg-champagne)]/80"
                      >
                        {forgotInputKind === 'phone' ? 'Phone' : 'Email'}
                      </span>
                    )}
                  </div>
                  {fieldErrors.forgotIdentifier && (
                    <p
                      id="forgot-identifier-error"
                      className="pg-field-error text-[12px] font-medium text-[var(--pg-non-compliant)]"
                    >
                      {fieldErrors.forgotIdentifier}
                    </p>
                  )}
                </div>

                <MagneticButton
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center rounded-xl px-5 py-3.5 min-h-[48px] text-[15px] font-semibold cursor-pointer disabled:opacity-70"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
                      <span>Sending reset code…</span>
                    </>
                  ) : (
                    <>
                      <KeyRound className="h-4 w-4" aria-hidden="true" />
                      <span>Send reset code</span>
                    </>
                  )}
                </MagneticButton>
              </form>
            )}

            {/* FORGOT PASSWORD — STEP 2: VERIFY OTP */}
            {mode === 'forgot' && forgotStep === 'verify' && (
              <form onSubmit={(e) => void handleForgotVerifySubmit(e)} className="space-y-4" noValidate>
                <div className="rounded-xl border border-[var(--pg-border-subtle)] bg-[var(--pg-bg-secondary)]/55 px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--pg-accent-soft)] text-[var(--pg-accent)] shrink-0">
                      {forgotChallenge?.channel === 'phone' ? (
                        <Phone className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Mail className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11.5px] text-[var(--pg-text-muted)]">Reset code sent to</p>
                      <p className="text-[13.5px] font-semibold text-[var(--pg-text-primary)] truncate">
                        {forgotChallenge?.maskedDestination}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      clearFeedback();
                      setForgotStep('request');
                      setForgotOtp('');
                    }}
                    className="text-[12.5px] font-semibold text-[var(--pg-accent-dark)] hover:underline cursor-pointer shrink-0"
                  >
                    Change
                  </button>
                </div>

                {forgotChallenge?.deliveryMode === 'preview' && forgotChallenge.previewCode && (
                  <PreviewCodeNotice
                    code={forgotChallenge.previewCode}
                    channel={forgotChallenge.channel}
                    onFill={() => {
                      setForgotOtp(forgotChallenge.previewCode || '');
                      if (error) setError(null);
                    }}
                  />
                )}

                <div className="space-y-2">
                  <label
                    htmlFor="forgot-otp-0"
                    className="block text-[13.5px] font-semibold text-[var(--pg-text-primary)]"
                  >
                    6-digit reset code
                  </label>
                  <OtpInput
                    idPrefix="forgot-otp"
                    value={forgotOtp}
                    disabled={submitting}
                    autoFocus
                    onChange={(next) => {
                      setForgotOtp(next);
                      clearFieldError('forgotOtp');
                    }}
                  />
                  {fieldErrors.forgotOtp && (
                    <p className="pg-field-error text-[12px] font-medium text-[var(--pg-non-compliant)]">
                      {fieldErrors.forgotOtp}
                    </p>
                  )}
                  <p className="text-[12px] text-[var(--pg-text-muted)]">
                    Code expires in 10 minutes.
                  </p>
                </div>

                <MagneticButton
                  type="submit"
                  disabled={submitting || forgotOtp.replace(/\D/g, '').length !== 6}
                  className="w-full inline-flex items-center justify-center rounded-xl px-5 py-3.5 min-h-[48px] text-[15px] font-semibold cursor-pointer disabled:opacity-70"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
                      <span>Verifying code…</span>
                    </>
                  ) : (
                    <>
                      <span>Verify code</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </MagneticButton>

                <div className="flex items-center justify-between gap-2 text-[13px] pt-0.5">
                  <span className="text-[var(--pg-text-muted)]">Didn&apos;t receive it?</span>
                  <button
                    type="button"
                    disabled={forgotCooldown > 0 || resending}
                    onClick={() => void sendForgotOtp(true)}
                    className="inline-flex items-center gap-1.5 font-semibold text-[var(--pg-accent-dark)] hover:underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed cursor-pointer"
                  >
                    {resending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {forgotCooldown > 0 ? `Resend in ${forgotCooldown}s` : 'Resend code'}
                    </span>
                  </button>
                </div>
              </form>
            )}

            {/* FORGOT PASSWORD — STEP 3: NEW PASSWORD */}
            {mode === 'forgot' && forgotStep === 'reset' && (
              <form onSubmit={(e) => void handleForgotResetSubmit(e)} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-password"
                    className="block text-[13.5px] font-semibold text-[var(--pg-text-primary)]"
                  >
                    New password
                  </label>
                  <div className="group relative">
                    <Lock
                      className="pg-input-icon pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--pg-text-muted)]"
                      aria-hidden="true"
                    />
                    <input
                      id="reset-password"
                      name="newPassword"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      autoFocus
                      data-invalid={fieldErrors.resetPassword ? 'true' : undefined}
                      aria-invalid={Boolean(fieldErrors.resetPassword)}
                      aria-describedby={fieldErrors.resetPassword ? 'reset-password-error' : undefined}
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        clearFieldError('resetPassword');
                      }}
                      placeholder="At least 8 characters"
                      className="pg-auth-input w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-10 pr-11 py-3 text-[15px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)]"
                    />
                    <PasswordEyeToggle
                      visible={showPassword}
                      onToggle={() => setShowPassword((v) => !v)}
                    />
                  </div>
                  {fieldErrors.resetPassword && (
                    <p
                      id="reset-password-error"
                      className="pg-field-error text-[12px] font-medium text-[var(--pg-non-compliant)]"
                    >
                      {fieldErrors.resetPassword}
                    </p>
                  )}

                  {newPassword.length > 0 && (
                    <div className="space-y-1 pt-1">
                      <div className="grid grid-cols-4 gap-1.5">
                        {[1, 2, 3, 4].map((step) => (
                          <div
                            key={step}
                            className="h-1 rounded-full transition-colors duration-200"
                            style={{
                              backgroundColor:
                                step <= resetStrength.score
                                  ? resetStrength.color
                                  : 'var(--pg-border-subtle)',
                            }}
                          />
                        ))}
                      </div>
                      <p className="text-[11.5px] font-medium" style={{ color: resetStrength.color }}>
                        {resetStrength.label}
                      </p>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reset-password-confirm"
                    className="block text-[13.5px] font-semibold text-[var(--pg-text-primary)]"
                  >
                    Confirm new password
                  </label>
                  <div className="group relative">
                    <Lock
                      className="pg-input-icon pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--pg-text-muted)]"
                      aria-hidden="true"
                    />
                    <input
                      id="reset-password-confirm"
                      name="confirmNewPassword"
                      type={showConfirmPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      data-invalid={fieldErrors.confirmNewPassword ? 'true' : undefined}
                      aria-invalid={Boolean(fieldErrors.confirmNewPassword)}
                      aria-describedby={fieldErrors.confirmNewPassword ? 'reset-password-confirm-error' : undefined}
                      value={confirmNewPassword}
                      onChange={(e) => {
                        setConfirmNewPassword(e.target.value);
                        clearFieldError('confirmNewPassword');
                      }}
                      placeholder="Re-enter your new password"
                      className="pg-auth-input w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-10 pr-11 py-3 text-[15px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)]"
                    />
                    <PasswordEyeToggle
                      visible={showConfirmPassword}
                      onToggle={() => setShowConfirmPassword((v) => !v)}
                    />
                  </div>
                  {fieldErrors.confirmNewPassword && (
                    <p
                      id="reset-password-confirm-error"
                      className="pg-field-error text-[12px] font-medium text-[var(--pg-non-compliant)]"
                    >
                      {fieldErrors.confirmNewPassword}
                    </p>
                  )}
                </div>

                <MagneticButton
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center rounded-xl px-5 py-3.5 min-h-[48px] text-[15px] font-semibold cursor-pointer disabled:opacity-70"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
                      <span>Updating password…</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>Reset password</span>
                    </>
                  )}
                </MagneticButton>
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

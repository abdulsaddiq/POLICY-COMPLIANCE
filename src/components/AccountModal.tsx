import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Check,
  KeyRound,
  Loader2,
  Mail,
  Phone,
  User,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import type { AuthUser } from '../types';

export function AccountModal({
  user,
  onClose,
  onUserUpdated,
  onToast,
}: {
  user: AuthUser;
  onClose: () => void;
  onUserUpdated: (user: AuthUser) => void;
  onToast: (tone: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [tab, setTab] = useState<'profile' | 'security'>('profile');
  const [fullName, setFullName] = useState(user.fullName);
  const [email, setEmail] = useState(user.email ?? '');
  const [phone, setPhone] = useState(user.phone ?? '');
  const [organization, setOrganization] = useState(user.organization ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const initials = user.fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileError(null);
    if (!email.trim() && !phone.trim()) {
      setProfileError('Keep at least an email address or a phone number.');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await api.updateProfile({
        fullName: fullName.trim(),
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        organization: organization.trim() || undefined,
      });
      onUserUpdated(res.user);
      onToast('success', 'Account details updated.');
      onClose();
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : "Couldn't save your details.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    if (!currentPassword) {
      setPasswordError('Enter your current password.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      await api.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onToast('success', 'Password changed. Other devices have been signed out.');
      onClose();
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : "Couldn't update your password.");
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-[var(--pg-modal-scrim)] backdrop-blur-xs p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="pg-glass-modal pg-animate-modal w-full max-w-[490px] rounded-[20px] overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="h-1 w-full"
          style={{
            background: 'linear-gradient(90deg, var(--pg-primary) 0%, var(--pg-accent) 100%)',
          }}
        />

        <div className="p-6 sm:p-7 space-y-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className="flex h-12 w-12 items-center justify-center rounded-2xl text-[16px] font-semibold text-[var(--pg-avatar-fg)] shrink-0 border border-[var(--pg-avatar-border)]"
                style={{
                  background: 'var(--pg-avatar-bg)',
                }}
              >
                {initials || 'PG'}
              </div>
              <div className="min-w-0">
                <h2
                  id="account-modal-title"
                  className="font-display text-[21px] font-semibold text-[var(--pg-text-primary)] truncate"
                >
                  {user.fullName}
                </h2>
                <p className="text-[13px] text-[var(--pg-text-secondary)] truncate">
                  {user.role === 'admin' ? 'Workspace admin' : 'Member'}
                  {user.organization ? ` · ${user.organization}` : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close account settings"
              className="pg-btn inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--pg-border-subtle)] bg-[var(--pg-bg-secondary)]/70 text-[var(--pg-text-primary)] cursor-pointer shrink-0"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>

          {/* Tabs */}
          <div
            role="tablist"
            className="inline-flex w-full rounded-xl p-1 bg-[var(--pg-bg-secondary)]/80 border border-[var(--pg-border-subtle)]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'profile'}
              onClick={() => setTab('profile')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-[13.5px] font-semibold cursor-pointer transition-colors ${
                tab === 'profile'
                  ? 'bg-[var(--pg-surface-elevated)] text-[var(--pg-text-primary)] shadow-xs border border-[var(--pg-border-strong)]'
                  : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
              }`}
            >
              <User className="h-4 w-4" aria-hidden="true" />
              <span>Profile</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'security'}
              onClick={() => setTab('security')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-[13.5px] font-semibold cursor-pointer transition-colors ${
                tab === 'security'
                  ? 'bg-[var(--pg-surface-elevated)] text-[var(--pg-text-primary)] shadow-xs border border-[var(--pg-border-strong)]'
                  : 'text-[var(--pg-text-secondary)] hover:text-[var(--pg-text-primary)]'
              }`}
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>Password</span>
            </button>
          </div>

          {tab === 'profile' ? (
            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
              {profileError && (
                <div
                  role="alert"
                  style={{
                    borderColor: 'var(--pg-non-compliant-border)',
                    backgroundColor: 'var(--pg-non-compliant-bg)',
                  }}
                  className="rounded-xl border px-3.5 py-2.5 flex items-start gap-2 text-[13px]"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--pg-non-compliant)' }} />
                  <span>{profileError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-[var(--pg-text-primary)]">Full name</label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--pg-text-muted)]" />
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-9 pr-3 py-2.5 text-[14.5px] text-[var(--pg-text-primary)] focus:outline-none focus:border-[var(--pg-accent)]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-[var(--pg-text-primary)]">Email address</label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--pg-text-muted)]" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-9 pr-3 py-2.5 text-[14.5px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] focus:outline-none focus:border-[var(--pg-accent)]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-[var(--pg-text-primary)]">Phone number</label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--pg-text-muted)]" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-9 pr-3 py-2.5 text-[14.5px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] focus:outline-none focus:border-[var(--pg-accent)]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-[var(--pg-text-primary)]">
                  Team or college <span className="font-normal text-[var(--pg-text-muted)]">(optional)</span>
                </label>
                <div className="relative">
                  <Building2 className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--pg-text-muted)]" />
                  <input
                    type="text"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="Product, HR, or CS Dept"
                    className="w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] pl-9 pr-3 py-2.5 text-[14.5px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] focus:outline-none focus:border-[var(--pg-accent)]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="pg-btn rounded-xl border border-[var(--pg-border-strong)] bg-[var(--pg-surface-elevated)] px-4 py-2.5 text-[14px] font-semibold text-[var(--pg-text-primary)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="pg-btn pg-btn-accent inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-[14px] font-semibold cursor-pointer disabled:opacity-70"
                >
                  {savingProfile ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  <span>Save changes</span>
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-4">
              {passwordError && (
                <div
                  role="alert"
                  style={{
                    borderColor: 'var(--pg-non-compliant-border)',
                    backgroundColor: 'var(--pg-non-compliant-bg)',
                  }}
                  className="rounded-xl border px-3.5 py-2.5 flex items-start gap-2 text-[13px]"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--pg-non-compliant)' }} />
                  <span>{passwordError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-[var(--pg-text-primary)]">
                  Current password
                </label>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] px-3.5 py-2.5 text-[14.5px] text-[var(--pg-text-primary)] focus:outline-none focus:border-[var(--pg-accent)]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-[var(--pg-text-primary)]">
                  New password
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] px-3.5 py-2.5 text-[14.5px] text-[var(--pg-text-primary)] placeholder:text-[var(--pg-text-muted)] focus:outline-none focus:border-[var(--pg-accent)]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[13px] font-semibold text-[var(--pg-text-primary)]">
                  Confirm new password
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-xl bg-[var(--pg-surface-input)] border border-[var(--pg-border-subtle)] px-3.5 py-2.5 text-[14.5px] text-[var(--pg-text-primary)] focus:outline-none focus:border-[var(--pg-accent)]"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="pg-btn rounded-xl border border-[var(--pg-border-strong)] bg-[var(--pg-surface-elevated)] px-4 py-2.5 text-[14px] font-semibold text-[var(--pg-text-primary)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="pg-btn pg-btn-primary inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-[14px] font-semibold cursor-pointer disabled:opacity-70"
                >
                  {savingPassword ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                  <span>Update password</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

import React from 'react';
import { AlertCircle, CheckCircle2, ShieldAlert } from 'lucide-react';
import type { Verdict } from '../types';

export function verdictTokens(verdict: Verdict): {
  label: string;
  fg: string;
  bg: string;
  border: string;
  Icon: typeof CheckCircle2;
  stampLabel: string;
} {
  if (verdict === 'Compliant') {
    return {
      label: 'Compliant',
      fg: 'var(--pg-compliant)',
      bg: 'var(--pg-compliant-bg)',
      border: 'var(--pg-compliant-border)',
      Icon: CheckCircle2,
      stampLabel: 'Policy Aligned',
    };
  }
  if (verdict === 'Non-Compliant') {
    return {
      label: 'Non-Compliant',
      fg: 'var(--pg-non-compliant)',
      bg: 'var(--pg-non-compliant-bg)',
      border: 'var(--pg-non-compliant-border)',
      Icon: ShieldAlert,
      stampLabel: 'Restriction Identified',
    };
  }
  return {
    label: 'Requires Approval',
    fg: 'var(--pg-approval)',
    bg: 'var(--pg-approval-bg)',
    border: 'var(--pg-approval-border)',
    Icon: AlertCircle,
    stampLabel: 'Escalation Required',
  };
}

export function VerdictIndicator({
  verdict,
  size = 'md',
}: {
  verdict: Verdict;
  size?: 'sm' | 'md' | 'lg';
}) {
  const { fg, bg, border, Icon } = verdictTokens(verdict);
  const sizeClass =
    size === 'lg'
      ? 'px-3.5 py-1.5 text-sm font-semibold gap-2'
      : size === 'sm'
        ? 'px-2 py-0.5 text-[11px] font-semibold gap-1.5'
        : 'px-2.5 py-1 text-xs font-semibold gap-1.5';
  const iconSize = size === 'lg' ? 'h-4 w-4' : size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5';

  return (
    <span
      style={{ color: fg, backgroundColor: bg, borderColor: border }}
      className={`inline-flex items-center rounded border whitespace-nowrap shrink-0 tracking-[0.01em] ${sizeClass}`}
    >
      <Icon className={`${iconSize} shrink-0`} aria-hidden="true" />
      <span>{verdict}</span>
    </span>
  );
}

/**
 * Refined governance stamp displayed on compliance results (no neon/confetti).
 */
export function VerdictSeal({ verdict }: { verdict: Verdict }) {
  const { fg, bg, border, Icon } = verdictTokens(verdict);
  return (
    <div
      style={{ color: fg, backgroundColor: bg, borderColor: border }}
      className="pg-animate-seal flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-xl border shrink-0 shadow-xs"
      aria-hidden="true"
    >
      <div
        style={{ borderColor: border }}
        className="flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-lg border border-dashed"
      >
        <Icon className="h-6 w-6 sm:h-7 sm:w-7 stroke-[1.9]" />
      </div>
    </div>
  );
}

/**
 * Safely highlights an exact quote substring inside chunk text using React nodes (no HTML injection).
 */
export function HighlightedQuoteText({ text, quote }: { text: string; quote?: string }) {
  if (!quote || quote.trim().length < 6) {
    return (
      <span className="whitespace-pre-wrap text-[var(--pg-text-primary)] leading-relaxed">
        {text}
      </span>
    );
  }

  const words = quote
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (words.length === 0) {
    return (
      <span className="whitespace-pre-wrap text-[var(--pg-text-primary)] leading-relaxed">
        {text}
      </span>
    );
  }

  const pattern = new RegExp(words.join('\\s+'), 'i');
  const match = pattern.exec(text);

  if (!match || match.index === undefined) {
    return (
      <span className="whitespace-pre-wrap text-[var(--pg-text-primary)] leading-relaxed">
        {text}
      </span>
    );
  }

  const before = text.slice(0, match.index);
  const found = text.slice(match.index, match.index + match[0].length);
  const after = text.slice(match.index + match[0].length);

  return (
    <span className="whitespace-pre-wrap text-[var(--pg-text-primary)] leading-relaxed">
      {before}
      <mark className="bg-[#EFE2C4] text-[#202224] dark:bg-[#D2B582]/28 dark:text-[#F6ECDA] rounded-[2px] px-1 py-0.5 font-medium">
        {found}
      </mark>
      {after}
    </span>
  );
}

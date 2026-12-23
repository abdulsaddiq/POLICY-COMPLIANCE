import React from 'react';
import { AlertCircle, CheckCircle2, ShieldAlert } from 'lucide-react';
import type { Verdict } from '../types';

export function verdictTokens(verdict: Verdict): {
  label: string;
  fg: string;
  bg: string;
  glass: string;
  border: string;
  Icon: typeof CheckCircle2;
} {
  if (verdict === 'Compliant') {
    return {
      label: 'Compliant',
      fg: 'var(--pg-compliant)',
      bg: 'var(--pg-compliant-bg)',
      glass: 'var(--pg-compliant-glass)',
      border: 'var(--pg-compliant-border)',
      Icon: CheckCircle2,
    };
  }
  if (verdict === 'Non-Compliant') {
    return {
      label: 'Non-Compliant',
      fg: 'var(--pg-non-compliant)',
      bg: 'var(--pg-non-compliant-bg)',
      glass: 'var(--pg-non-compliant-glass)',
      border: 'var(--pg-non-compliant-border)',
      Icon: ShieldAlert,
    };
  }
  return {
    label: 'Requires Approval',
    fg: 'var(--pg-approval)',
    bg: 'var(--pg-approval-bg)',
    glass: 'var(--pg-approval-glass)',
    border: 'var(--pg-approval-border)',
    Icon: AlertCircle,
  };
}

/**
 * Clean semantic verdict indicator pairing icon + explicit text label (no hue-only state).
 */
export function VerdictIndicator({
  verdict,
  size = 'md',
}: {
  verdict: Verdict;
  size?: 'sm' | 'md' | 'lg';
}) {
  const { fg, Icon } = verdictTokens(verdict);
  const textClass =
    size === 'lg'
      ? 'text-[15px] font-semibold gap-2'
      : size === 'sm'
        ? 'text-[12.5px] font-semibold gap-1.5'
        : 'text-[13.5px] font-semibold gap-1.5';
  const iconSize = size === 'lg' ? 'h-4.5 w-4.5' : size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4';

  return (
    <span
      style={{ color: fg }}
      className={`inline-flex items-center whitespace-nowrap shrink-0 ${textClass}`}
    >
      <Icon className={`${iconSize} shrink-0`} aria-hidden="true" />
      <span>{verdict}</span>
    </span>
  );
}

/**
 * Signature animated SVG seal for compliance verdicts (~420–520ms ring & glyph draw).
 */
export function VerdictSeal({
  verdict,
  size = 64,
}: {
  verdict: Verdict;
  size?: number;
}) {
  const { fg, bg, border } = verdictTokens(verdict);

  return (
    <div
      style={{
        backgroundColor: bg,
        borderColor: border,
        width: size,
        height: size,
      }}
      className="pg-animate-seal rounded-2xl border flex items-center justify-center shrink-0"
      aria-hidden="true"
    >
      <svg
        width={Math.round(size * 0.68)}
        height={Math.round(size * 0.68)}
        viewBox="0 0 60 60"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Outer animated verification ring */}
        <circle
          cx="30"
          cy="30"
          r="25"
          stroke={fg}
          strokeWidth="2.5"
          strokeOpacity="0.22"
        />
        <circle
          cx="30"
          cy="30"
          r="25"
          stroke={fg}
          strokeWidth="2.5"
          strokeLinecap="round"
          transform="rotate(-90 30 30)"
          className="pg-seal-ring"
        />

        {verdict === 'Compliant' && (
          <path
            d="M19.5 30.8L26.8 38.2L41 22.5"
            stroke={fg}
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="pg-seal-glyph"
          />
        )}

        {verdict === 'Non-Compliant' && (
          <>
            <path
              d="M22 22L38 38"
              stroke={fg}
              strokeWidth="3.2"
              strokeLinecap="round"
              className="pg-seal-glyph"
            />
            <path
              d="M38 22L22 38"
              stroke={fg}
              strokeWidth="3.2"
              strokeLinecap="round"
              className="pg-seal-glyph"
            />
          </>
        )}

        {verdict === 'Requires Approval' && (
          <>
            <path
              d="M30 19V33"
              stroke={fg}
              strokeWidth="3.4"
              strokeLinecap="round"
              className="pg-seal-glyph"
            />
            <circle
              cx="30"
              cy="40.5"
              r="2.2"
              fill={fg}
            />
          </>
        )}
      </svg>
    </div>
  );
}

/**
 * Safely highlights an exact quote substring inside policy text using React nodes (no HTML injection).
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
      <mark
        style={{ backgroundColor: 'var(--pg-mark-bg)', color: 'var(--pg-mark-fg)' }}
        className="rounded px-1 py-0.5 font-medium"
      >
        {found}
      </mark>
      {after}
    </span>
  );
}

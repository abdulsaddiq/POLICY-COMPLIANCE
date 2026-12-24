import React from 'react';

/**
 * PolicyGuard emblem: folded document framed inside a refined shield
 * using the active Google Material You primary color and warm fold accent.
 */
export function BrandMark({
  size = 28,
  animated = false,
  className = '',
}: {
  size?: number;
  animated?: boolean;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      {/* Folded document + shield silhouette */}
      <path
        d="M7.5 5.25H19.5L24.5 10.25V20.5C24.5 23.8 20.9 26.2 16 27.6C11.1 26.2 7.5 23.8 7.5 20.5V5.25Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        className={animated ? 'pg-draw-stroke' : undefined}
      />
      {/* Corner fold */}
      <path
        d="M19.5 5.25V10.25H24.5"
        stroke="var(--pg-primary)"
        strokeWidth="1.75"
        strokeLinejoin="round"
        className={animated ? 'pg-draw-stroke' : undefined}
      />
      {/* Verification check */}
      <path
        d="M11.75 16.9L14.75 19.9L20.5 13.75"
        stroke="var(--pg-primary)"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={animated ? 'pg-draw-check' : undefined}
      />
    </svg>
  );
}

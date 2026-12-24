import React, { useEffect } from 'react';

const RIPPLE_TARGET_SELECTOR =
  'button:not(:disabled), [role="tab"]:not([aria-disabled="true"]), [data-ripple="true"]';

/**
 * Lightweight Material 3 pointer ripple overlay.
 * Spawns a single GPU-accelerated radial ink wave clipped to the clicked control's bounds.
 * Automatically disabled when prefers-reduced-motion is active.
 */
export function MaterialRipple() {
  useEffect(() => {
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    function handlePointerDown(e: PointerEvent) {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const target = e.target;
      if (!(target instanceof Element)) return;

      const host = target.closest(RIPPLE_TARGET_SELECTOR);
      if (!(host instanceof HTMLElement)) return;
      if (host.dataset.noRipple === 'true') return;

      // Avoid nesting ripple host overflow issues on tiny icon wrappers or popovers
      const rect = host.getBoundingClientRect();
      if (rect.width < 18 || rect.height < 18 || rect.width > 980 || rect.height > 420) return;

      const computed = window.getComputedStyle(host);
      if (computed.overflow === 'visible') {
        host.style.overflow = 'hidden';
      }
      if (computed.position === 'static') {
        host.style.position = 'relative';
      }

      const size = Math.max(rect.width, rect.height) * 2.1;
      const x = e.clientX - rect.left - size / 2;
      const y = e.clientY - rect.top - size / 2;

      const wave = document.createElement('span');
      wave.className = 'pg-ripple-wave';
      wave.setAttribute('aria-hidden', 'true');
      wave.style.width = `${size}px`;
      wave.style.height = `${size}px`;
      wave.style.left = `${x}px`;
      wave.style.top = `${y}px`;

      // Use subtle light wave on filled primary/destructive buttons, theme-tinted wave on light/tonal surfaces
      const isFilledPrimary =
        host.classList.contains('pg-btn-primary') ||
        host.classList.contains('pg-btn-accent') ||
        host.dataset.rippleTone === 'light';
      if (isFilledPrimary) {
        wave.dataset.tone = 'light';
      }

      host.appendChild(wave);
      const cleanup = () => {
        wave.remove();
      };
      wave.addEventListener('animationend', cleanup, { once: true });
      window.setTimeout(cleanup, 650);
    }

    document.addEventListener('pointerdown', handlePointerDown, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, []);

  return null;
}

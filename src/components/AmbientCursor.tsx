import React, { useEffect, useRef } from 'react';

/**
 * Subtle desktop-only radial spotlight and whisper-thin follower ring.
 * Driven purely by requestAnimationFrame spring easing with GPU transform/opacity only.
 * Automatically disables on touch devices and when prefers-reduced-motion is enabled.
 * Smoothly fades the custom follower out inside text inputs so the native I-beam cursor stays crisp.
 */
export function AmbientCursor({ enabled = true }: { enabled?: boolean }) {
  const spotlightRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const dotRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!canHover || prefersReduced) return;

    const spotlight = spotlightRef.current;
    const ring = ringRef.current;
    const dot = dotRef.current;
    if (!spotlight || !ring || !dot) return;

    let rafId = 0;
    let active = false;
    let inside = false;
    let hoveringInteractive = false;
    let overTextInput = false;
    let pressing = false;

    const target = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.42 };
    const spot = { x: target.x, y: target.y };
    const ringPos = { x: target.x, y: target.y };
    const dotPos = { x: target.x, y: target.y };

    const TEXT_INPUT_SELECTOR =
      'input:not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"]):not([type="range"]), textarea, [contenteditable="true"]';
    const INTERACTIVE_SELECTOR =
      'a, button, [role="tab"], [role="button"], label, input[type="checkbox"], [data-cursor="interactive"], [data-cursor="card"]';

    function classifyTarget(el: EventTarget | null) {
      if (!(el instanceof Element)) {
        hoveringInteractive = false;
        overTextInput = false;
        return;
      }
      overTextInput = Boolean(el.closest(TEXT_INPUT_SELECTOR));
      hoveringInteractive = !overTextInput && Boolean(el.closest(INTERACTIVE_SELECTOR));
    }

    function onPointerMove(e: PointerEvent) {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      target.x = e.clientX;
      target.y = e.clientY;
      if (!inside) {
        inside = true;
        if (!active) {
          active = true;
          spot.x = target.x;
          spot.y = target.y;
          ringPos.x = target.x;
          ringPos.y = target.y;
          dotPos.x = target.x;
          dotPos.y = target.y;
        }
      }
      classifyTarget(e.target);
    }

    function onPointerDown(e: PointerEvent) {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      pressing = true;
    }

    function onPointerUp() {
      pressing = false;
    }

    function onMouseLeave() {
      inside = false;
      pressing = false;
    }

    function onFocusIn(e: FocusEvent) {
      if (e.target instanceof Element && e.target.closest(TEXT_INPUT_SELECTOR)) {
        overTextInput = true;
      }
    }

    function onFocusOut() {
      overTextInput = false;
    }

    let prevRingScale = 1;
    let prevDotScale = 1;
    let prevMode: 'idle' | 'interactive' | 'input' = 'idle';

    function tick() {
      // Smooth spring-like exponential easing (faster for dot, medium for ring, silky for spotlight)
      spot.x += (target.x - spot.x) * 0.085;
      spot.y += (target.y - spot.y) * 0.085;
      ringPos.x += (target.x - ringPos.x) * 0.19;
      ringPos.y += (target.y - ringPos.y) * 0.19;
      dotPos.x += (target.x - dotPos.x) * 0.44;
      dotPos.y += (target.y - dotPos.y) * 0.44;

      const targetRingScale = overTextInput ? 0.55 : pressing ? 0.82 : hoveringInteractive ? 1.46 : 1;
      const targetDotScale = overTextInput ? 0.2 : pressing ? 0.72 : hoveringInteractive ? 0.55 : 1;

      prevRingScale += (targetRingScale - prevRingScale) * 0.22;
      prevDotScale += (targetDotScale - prevDotScale) * 0.28;

      if (spotlight) {
        spotlight.style.transform = `translate3d(${(spot.x - 320).toFixed(2)}px, ${(spot.y - 320).toFixed(2)}px, 0)`;
        spotlight.style.opacity = inside ? '1' : '0';
      }

      if (ring) {
        ring.style.transform = `translate3d(${(ringPos.x - 16).toFixed(2)}px, ${(ringPos.y - 16).toFixed(2)}px, 0) scale(${prevRingScale.toFixed(3)})`;
        ring.style.opacity = !inside || overTextInput ? '0' : '1';
      }

      if (dot) {
        dot.style.transform = `translate3d(${(dotPos.x - 2.5).toFixed(2)}px, ${(dotPos.y - 2.5).toFixed(2)}px, 0) scale(${prevDotScale.toFixed(3)})`;
        dot.style.opacity = !inside || overTextInput ? '0' : '1';
      }

      const mode: 'idle' | 'interactive' | 'input' = overTextInput
        ? 'input'
        : hoveringInteractive
          ? 'interactive'
          : 'idle';
      if (mode !== prevMode && ring && dot) {
        prevMode = mode;
        ring.dataset.state = mode;
        dot.dataset.state = mode;
      }

      rafId = window.requestAnimationFrame(tick);
    }

    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerdown', onPointerDown, { passive: true });
    document.addEventListener('pointerup', onPointerUp, { passive: true });
    document.documentElement.addEventListener('mouseleave', onMouseLeave);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('pointerup', onPointerUp);
      document.documentElement.removeEventListener('mouseleave', onMouseLeave);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <>
      <div
        ref={spotlightRef}
        aria-hidden="true"
        className="pg-cursor-spotlight"
      />
      <div
        ref={ringRef}
        aria-hidden="true"
        data-state="idle"
        className="pg-cursor-ring"
      />
      <div
        ref={dotRef}
        aria-hidden="true"
        data-state="idle"
        className="pg-cursor-dot"
      />
    </>
  );
}

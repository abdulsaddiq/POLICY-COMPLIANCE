import React from 'react';
import silvermistBackdrop from '../assets/images/silvermist_backdrop_1798053846051.jpg';

/**
 * Shared tonal backdrop adapting cleanly across all 5 Google Material You
 * palettes in both light and dark modes with a subtle dot grid.
 */
export function SilverMistBackdrop() {
  return (
    <div className="pg-paper-canvas" aria-hidden="true">
      <img
        src={silvermistBackdrop}
        alt=""
        referrerPolicy="no-referrer"
        className="pg-paper-canvas-img"
      />
      <div className="pg-paper-canvas-scrim" />
    </div>
  );
}

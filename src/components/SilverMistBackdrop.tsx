import React from 'react';
import silvermistBackdrop from '../assets/images/silvermist_backdrop_1798053846051.jpg';

/**
 * Shared midnight-navy / slate-teal atmospheric backdrop with soft silk texture
 * and restrained warm champagne-gold ambient depth.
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

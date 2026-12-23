import React from 'react';
import silvermistBackdrop from '../assets/images/silvermist_backdrop_1798053846051.jpg';

/**
 * Shared SilverMist ambient backdrop combining charcoal slate #343943
 * with a restrained liquid-silver silk wave image and soft contrast scrim.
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

import React from 'react';

/**
 * Original procedural SVG recreation of Disco Elysium's vintage Feld Playback
 * reel-to-reel / celluloid tape dialogue column rails and vertical wire guide.
 * 100% original procedural vectors (no copyrighted game assets).
 */
export const DiscoTapeChrome: React.FC = () => {
  return (
    <>
      {/* Left translucent silver-olive filmstrip edge + registration marks */}
      <div className="disco-rail disco-rail-left" aria-hidden="true">
        <svg className="disco-rail-svg" viewBox="0 0 28 760" preserveAspectRatio="none">
          {/* Outer frosted silver edge */}
          <rect x="0" y="0" width="11" height="760" fill="rgba(164, 166, 154, 0.30)" />
          <line x1="11" y1="0" x2="11" y2="760" stroke="rgba(220, 218, 204, 0.24)" strokeWidth="0.7" />
          {/* Subtle ruler ticks on outer edge */}
          <g stroke="rgba(42, 43, 38, 0.38)" strokeWidth="0.8">
            <line x1="0" y1="48" x2="6" y2="48" />
            <line x1="0" y1="96" x2="4" y2="96" />
            <line x1="0" y1="144" x2="6" y2="144" />
            <line x1="0" y1="192" x2="4" y2="192" />
            <line x1="0" y1="240" x2="6" y2="240" />
            <line x1="0" y1="312" x2="6" y2="312" />
            <line x1="0" y1="384" x2="4" y2="384" />
            <line x1="0" y1="456" x2="6" y2="456" />
            <line x1="0" y1="540" x2="6" y2="540" />
            <line x1="0" y1="624" x2="4" y2="624" />
            <line x1="0" y1="700" x2="6" y2="700" />
          </g>
          {/* Tapered vertical splice needle */}
          <polygon points="18,182 20.4,242 20.4,322 16.2,322 16.2,242" fill="rgba(210, 206, 192, 0.44)" />
          {/* Ghostly vertical tape legend */}
          <text
            x="21"
            y="450"
            fill="rgba(182, 180, 168, 0.22)"
            fontSize="7.5"
            fontFamily="Consolas, monospace"
            letterSpacing="1.6"
            transform="rotate(-90 21 450)"
          >
            FELD PLAYBACK
          </text>
          {/* Timecode splice dashes near bottom */}
          <rect x="16" y="616" width="5.5" height="17" fill="rgba(218, 215, 202, 0.50)" />
          <rect x="16" y="641" width="5.5" height="6" fill="rgba(218, 215, 202, 0.42)" />
          <rect x="16" y="655" width="5.5" height="84" fill="rgba(218, 215, 202, 0.46)" />
        </svg>
      </div>

      {/* Right inner hairline wire guide with curved caps + outer silver-olive filmstrip edge */}
      <div className="disco-rail disco-rail-right" aria-hidden="true">
        <svg className="disco-rail-svg" viewBox="0 0 34 760" preserveAspectRatio="none">
          {/* Iconic thin scroll guide wire with top arch and bottom cup */}
          <path
            d="M 4 50 C 4 44, 11 44, 11 50"
            fill="none"
            stroke="rgba(212, 208, 194, 0.40)"
            strokeWidth="0.9"
          />
          <line x1="7.5" y1="47" x2="7.5" y2="660" stroke="rgba(212, 208, 194, 0.34)" strokeWidth="0.85" />
          <path
            d="M 4 658 C 4 664, 11 664, 11 658"
            fill="none"
            stroke="rgba(212, 208, 194, 0.40)"
            strokeWidth="0.9"
          />
          {/* Top splice mark */}
          <rect x="15" y="10" width="5" height="32" fill="rgba(218, 215, 202, 0.42)" />
          {/* Tapered vertical needle */}
          <polygon points="17.5,470 20,528 20,618 15,618 15,528" fill="rgba(210, 206, 192, 0.42)" />
          {/* Ghostly mirrored tape legend */}
          <text
            x="18.5"
            y="716"
            fill="rgba(182, 180, 168, 0.24)"
            fontSize="7.2"
            fontFamily="Consolas, monospace"
            letterSpacing="1.4"
            transform="rotate(-90 18.5 716)"
          >
            FELD PLAYBACK
          </text>
          {/* Outer frosted silver-olive edge */}
          <rect x="23" y="0" width="11" height="760" fill="rgba(164, 166, 154, 0.30)" />
          <line x1="23" y1="0" x2="23" y2="760" stroke="rgba(220, 218, 204, 0.24)" strokeWidth="0.7" />
          <text
            x="29.5"
            y="84"
            fill="rgba(240, 238, 228, 0.42)"
            fontSize="7"
            fontFamily="Consolas, monospace"
            letterSpacing="0.8"
            transform="rotate(90 29.5 84)"
          >
            21A10
          </text>
          <text
            x="29.5"
            y="296"
            fill="rgba(240, 238, 228, 0.38)"
            fontSize="7"
            fontFamily="Consolas, monospace"
            letterSpacing="0.8"
            transform="rotate(90 29.5 296)"
          >
            A1A10
          </text>
          <text
            x="29.5"
            y="534"
            fill="rgba(240, 238, 228, 0.40)"
            fontSize="7"
            fontFamily="Consolas, monospace"
            letterSpacing="0.8"
            transform="rotate(90 29.5 534)"
          >
            E1A10
          </text>
        </svg>
      </div>

      {/* Bottom filmstrip leader bar with subtle 01A10 micro-stamp */}
      <div className="disco-footer-leader" aria-hidden="true">
        <span className="disco-leader-code">01A10</span>
      </div>
    </>
  );
};

import React, { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Timing constants for the ~3.0s OLDEST DREAM 08 Zero-Portal opening intro:
 *   - Beat 1 (0.00s – 1.25s): Left-to-center studio reveal on opaque #010205 curtain
 *   - Beat 2 (1.25s – 1.58s): "0" locks dead-center, aperture opens onto live black hole, photon rim ignites
 *   - Beat 3 (1.58s – 2.85s): GPU-composited scale(1 -> 54) zoom through the "0" synced with camera pullback
 *   - Fade   (2.85s – 3.10s): 250ms residual fade -> complete DOM unmount
 */
export const INTRO_TIMING = {
  BEAT1_MS: 1250,
  MAX_READY_WAIT_MS: 1400,
  BEAT2_LOCK_MS: 330,
  BEAT3_ZOOM_MS: 1270,
  FADE_OUT_MS: 250,
} as const;

type IntroPhase = 'reveal' | 'lock' | 'zoom' | 'fade' | 'skipping';

interface IntroSequenceProps {
  engineReady: boolean;
  onPortalZoomStart: () => void;
  onSkip: () => void;
  onComplete: () => void;
}

export const IntroSequence: React.FC<IntroSequenceProps> = ({
  engineReady,
  onPortalZoomStart,
  onSkip,
  onComplete,
}) => {
  const [phase, setPhase] = useState<IntroPhase>('reveal');
  const [beat1Elapsed, setBeat1Elapsed] = useState(false);
  const [readyCapHit, setReadyCapHit] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1440,
    h: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));

  const phaseRef = useRef<IntroPhase>('reveal');
  const zoomCallbackFiredRef = useRef(false);
  const finishedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const clearAllTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  // Keep SVG viewBox 1:1 with CSS pixels so (cx, cy) = (50vw, 50vh) with zero font-metric drift
  useEffect(() => {
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Beat 1 timer + max readiness safety cap (1.40s) so intro never stalls
  useEffect(() => {
    schedule(() => setBeat1Elapsed(true), INTRO_TIMING.BEAT1_MS);
    schedule(() => setReadyCapHit(true), INTRO_TIMING.MAX_READY_WAIT_MS);
    return () => clearAllTimers();
  }, [clearAllTimers, schedule]);

  // Trigger Beat 2 -> Beat 3 -> Unmount once Beat 1 completes and WebGL2 first frame is ready (or safety cap hit)
  useEffect(() => {
    if (phaseRef.current !== 'reveal') return;
    if (!beat1Elapsed) return;
    if (!engineReady && !readyCapHit) return;

    phaseRef.current = 'lock';
    setPhase('lock');

    // Beat 3: Zoom directly through the inner "0" into the Schwarzschild core & galaxy
    schedule(() => {
      if (phaseRef.current !== 'lock') return;
      phaseRef.current = 'zoom';
      setPhase('zoom');
      if (!zoomCallbackFiredRef.current) {
        zoomCallbackFiredRef.current = true;
        onPortalZoomStart();
      }

      // Residual fade out right as the "0" clears viewport edges
      schedule(() => {
        if (phaseRef.current !== 'zoom') return;
        phaseRef.current = 'fade';
        setPhase('fade');

        schedule(() => {
          if (finishedRef.current) return;
          finishedRef.current = true;
          onComplete();
        }, INTRO_TIMING.FADE_OUT_MS);
      }, INTRO_TIMING.BEAT3_ZOOM_MS);
    }, INTRO_TIMING.BEAT2_LOCK_MS);
  }, [beat1Elapsed, engineReady, onComplete, onPortalZoomStart, readyCapHit, schedule]);

  const handleSkip = useCallback(() => {
    if (finishedRef.current || phaseRef.current === 'skipping') return;
    clearAllTimers();
    phaseRef.current = 'skipping';
    setPhase('skipping');
    onSkip();
    schedule(() => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      onComplete();
    }, INTRO_TIMING.FADE_OUT_MS);
  }, [clearAllTimers, onComplete, onSkip, schedule]);

  // Allow Space or Escape to skip cleanly at any moment during the intro
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleSkip();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleSkip]);

  // Exact mathematical SVG layout: guaranteed sub-pixel concentric alignment across 4K, 1080p, & 390px mobile
  const W = Math.max(viewport.w, 320);
  const H = Math.max(viewport.h, 320);
  const cx = W * 0.5;
  const cy = H * 0.5;

  // Responsive cap height S so "OLDEST DREAM 08" fits cleanly inside 390px mobile without overflow
  const S = Math.max(24, Math.min(90, Math.min(W * 0.088, H * 0.135)));
  const zeroW = S * 0.66;
  const zeroH = S * 0.94;
  const strokeW = S * 0.132;
  const ringW = zeroW - strokeW;
  const ringH = zeroH - strokeW;
  const ringRx = ringW * 0.5;

  // Exact inner aperture matching the hollow interior of the "0" glyph
  const holeW = Math.max(4, zeroW - strokeW * 1.94);
  const holeH = Math.max(6, zeroH - strokeW * 1.94);
  const holeRx = holeW * 0.5;

  // Horizontal offset so "OLDEST DREAM 08" sits visually centered in Beat 1, then locks "0" to (cx, cy) in Beat 2
  const gapLeft = S * 0.24;
  const gapRight = S * 0.09;
  const lockDeltaX = S * 2.95;

  // Ensure scale factor pushes the inner aperture completely past all edges on both portrait mobile & 4K desktop
  const minApertureDim = Math.max(Math.min(holeW, holeH), 8);
  const zoomScale = Math.max(48, Math.ceil((Math.max(W, H) * 1.45) / minApertureDim));

  const isLockedOrBeyond = phase === 'lock' || phase === 'zoom' || phase === 'fade';
  const isZooming = phase === 'zoom' || phase === 'fade';
  const isFading = phase === 'fade' || phase === 'skipping';

  return (
    <div
      className={`intro-root ${isFading ? 'is-fading' : ''} ${phase === 'skipping' ? 'is-skipping' : ''}`}
      role="presentation"
      aria-label="Vortexia opening title sequence"
    >
      {/* Zoomable GPU-composited curtain + pixel-locked SVG "0" portal */}
      <div
        className={`intro-portal-layer ${isZooming ? 'is-zooming' : ''}`}
        style={
          {
            '--intro-zoom-scale': zoomScale,
            '--intro-lock-dx': `${lockDeltaX.toFixed(2)}px`,
          } as React.CSSProperties
        }
      >
        <svg
          className="intro-svg"
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            {/* Luxury brushed titanium-to-champagne metallic gradient matching AboutOverlay */}
            <linearGradient id="intro-metallic-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="52%" stopColor="#efe7d8" />
              <stop offset="100%" stopColor="#b89f7d" />
            </linearGradient>

            {/* Warm champagne-gold photon ring rim gradient */}
            <linearGradient id="intro-photon-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fff8eb" />
              <stop offset="48%" stopColor="#f0c78a" />
              <stop offset="100%" stopColor="#d99f5e" />
            </linearGradient>

            <filter id="intro-rim-glow" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="3.4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            {/* True concentric portal cutout concentric with the "0" at exact (cx, cy) */}
            <mask id="vortexia-zero-portal">
              <rect x={0} y={0} width={W} height={H} fill="#ffffff" />
              <g
                className={`intro-aperture-group ${isLockedOrBeyond ? 'is-open' : ''}`}
                style={{ transformOrigin: `${cx}px ${cy}px` }}
              >
                <rect
                  x={cx - holeW * 0.5}
                  y={cy - holeH * 0.5}
                  width={holeW}
                  height={holeH}
                  rx={holeRx}
                  ry={holeRx}
                  fill="#000000"
                />
              </g>
            </mask>

            {/* Luxury directional left-to-right alpha-mask sweep for Beat 1 studio reveal */}
            <linearGradient id="intro-alpha-sweep" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
              <stop offset="78%" stopColor="#ffffff" stopOpacity="1" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
            </linearGradient>
            <mask id="vortexia-wordmark-reveal">
              <rect
                x={0}
                y={0}
                width={W * 1.45}
                height={H}
                fill="url(#intro-alpha-sweep)"
                className="intro-alpha-mask-rect"
              />
            </mask>
          </defs>

          {/* Full-viewport opaque obsidian curtain punched open by the exact inner "0" aperture */}
          <rect
            x={0}
            y={0}
            width={W}
            height={H}
            fill="#010205"
            mask="url(#vortexia-zero-portal)"
          />

          {/* Outer group: pure CSS transition locking "0" dead-center at (cx, cy) in Beat 2 */}
          <g className={`intro-wordmark-lock ${isLockedOrBeyond ? 'is-locked' : ''}`}>
            {/* Inner group: Beat 1 left-to-center glide + directional alpha-mask reveal */}
            <g className="intro-wordmark-reveal" mask="url(#vortexia-wordmark-reveal)">
              {/* Left flanking words: OLDEST DREAM */}
              <text
                x={cx - zeroW * 0.5 - gapLeft}
                y={cy + S * 0.03}
                textAnchor="end"
                dominantBaseline="central"
                fill="url(#intro-metallic-grad)"
                className={`intro-flank-text ${isLockedOrBeyond ? 'is-dimmed' : ''}`}
                style={{
                  fontSize: `${S * 0.96}px`,
                }}
              >
                OLDEST DREAM
              </text>

              {/* Mathematical SVG "0" glyph centered precisely at (cx, cy) */}
              <rect
                x={cx - ringW * 0.5}
                y={cy - ringH * 0.5}
                width={ringW}
                height={ringH}
                rx={ringRx}
                ry={ringRx}
                fill="none"
                stroke="url(#intro-metallic-grad)"
                strokeWidth={strokeW}
                className="intro-zero-stroke"
              />

              {/* Razor-thin warm champagne-gold photon ring rim igniting right before zoom */}
              <rect
                x={cx - holeW * 0.5 - strokeW * 0.14}
                y={cy - holeH * 0.5 - strokeW * 0.14}
                width={holeW + strokeW * 0.28}
                height={holeH + strokeW * 0.28}
                rx={holeRx + strokeW * 0.14}
                ry={holeRx + strokeW * 0.14}
                fill="none"
                stroke="url(#intro-photon-grad)"
                strokeWidth={Math.max(1.5, strokeW * 0.22)}
                filter="url(#intro-rim-glow)"
                className={`intro-zero-rim ${isLockedOrBeyond ? 'is-lit' : ''}`}
              />

              {/* Right flanking glyph: 8 */}
              <text
                x={cx + zeroW * 0.5 + gapRight}
                y={cy + S * 0.03}
                textAnchor="start"
                dominantBaseline="central"
                fill="url(#intro-metallic-grad)"
                className={`intro-flank-text ${isLockedOrBeyond ? 'is-dimmed' : ''}`}
                style={{
                  fontSize: `${S * 0.96}px`,
                }}
              >
                8
              </text>
            </g>
          </g>
        </svg>
      </div>

      {/* Whisper-quiet tracked monospace presenter tag */}
      <div
        className={`intro-subtitle ${isLockedOrBeyond ? 'is-dimmed' : ''}`}
        style={{ top: `calc(50% + ${(zeroH * 0.5 + Math.max(20, S * 0.34)).toFixed(0)}px)` }}
        aria-hidden="true"
      >
        PRESENTS &nbsp;&middot;&nbsp; VORTEXIA
      </div>

      {/* Whisper-quiet Skip trigger in bottom-right */}
      {!isFading && (
        <button
          type="button"
          className="intro-skip-btn"
          onClick={handleSkip}
          title="Skip intro (Space / Esc)"
        >
          SKIP
        </button>
      )}
    </div>
  );
};

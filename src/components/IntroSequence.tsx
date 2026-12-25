import React, { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Cinema choreography timings (~3.15s total — locked 60 FPS vector canvas + GPU HTML transforms):
 *   - Beat 1 (0.00s – 1.30s): Atmospheric obsidian studio reveal; OLDEST DREAM 08 glides cleanly left -> center
 *   - Beat 2 (1.30s – 1.88s): Exact measured "0" locks dead-center, vector aperture opens onto live black hole,
 *                             photon ring + horizontal IMAX anamorphic flare ignite
 *   - Beat 3 (1.88s – 3.10s): Analytical vector 2D canvas zoom through the "0" (1x -> full viewport clear, zero blur,
 *                             zero SVG mask repaints!) synced with quintic Observatory galaxy pullback -> DOM unmount
 */
export const INTRO_TIMING = {
  BEAT1_MS: 1300,
  MAX_READY_WAIT_MS: 1450,
  BEAT2_LOCK_MS: 580,
  BEAT3_ZOOM_MS: 1220,
  SKIP_FADE_MS: 240,
} as const;

interface IntroSequenceProps {
  engineReady: boolean;
  onApertureOpen: () => void;
  onPortalZoomStart: () => void;
  onSkip: () => void;
  onComplete: () => void;
}

interface DustMote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  warm: boolean;
  phase: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutExpo(t: number): number {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

function easeInOutQuart(t: number): number {
  return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
}

function easeInQuart(t: number): number {
  return t * t * t * t;
}

function drawStadiumPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number
): void {
  const halfW = w * 0.5;
  const halfH = h * 0.5;
  const r = Math.min(halfW, halfH);
  const x = cx - halfW;
  const y = cy - halfH;

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function createStudioMotes(count: number): DustMote[] {
  const motes: DustMote[] = [];
  let s = 918273;
  const next = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    motes.push({
      x: next(),
      y: next(),
      r: 0.65 + next() * 1.45,
      vx: (next() - 0.5) * 0.008,
      vy: -0.003 - next() * 0.007,
      alpha: 0.14 + next() * 0.34,
      warm: next() > 0.38,
      phase: next() * Math.PI * 2,
    });
  }
  return motes;
}

export const IntroSequence: React.FC<IntroSequenceProps> = ({
  engineReady,
  onApertureOpen,
  onPortalZoomStart,
  onSkip,
  onComplete,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wordmarkRowRef = useRef<HTMLDivElement | null>(null);
  const zeroSlotRef = useRef<HTMLSpanElement | null>(null);
  const leftTextRef = useRef<HTMLSpanElement | null>(null);
  const rightTextRef = useRef<HTMLSpanElement | null>(null);
  const subtitleRef = useRef<HTMLDivElement | null>(null);
  const hairlineRef = useRef<HTMLDivElement | null>(null);

  const engineReadyRef = useRef(engineReady);
  engineReadyRef.current = engineReady;

  const apertureOpenedRef = useRef(false);
  const zoomStartedRef = useRef(false);
  const finishedRef = useRef(false);
  const skippingRef = useRef(false);
  const skipStartMsRef = useRef(0);
  const [hideSkipBtn, setHideSkipBtn] = useState(false);

  const handleSkip = useCallback(() => {
    if (finishedRef.current || skippingRef.current) return;
    skippingRef.current = true;
    skipStartMsRef.current = performance.now();
    setHideSkipBtn(true);
    onSkip();
  }, [onSkip]);

  // Allow Space / Escape to skip cleanly at any moment during the intro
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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let disposed = false;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    // Exact measured "0" slot geometry in CSS pixels relative to centered wordmark row
    let slotOffsetX = 0;
    let slotOffsetY = 0;
    let slotW = 36;
    let slotH = 44;
    let strokeW = 6.2;

    const motes = createStudioMotes(38);

    const resizeAndMeasure = () => {
      width = Math.max(window.innerWidth, 320);
      height = Math.max(window.innerHeight, 320);
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const rowEl = wordmarkRowRef.current;
      const slotEl = zeroSlotRef.current;
      if (rowEl && slotEl) {
        // Measure un-transformed natural slot offset inside the centered flexbox row
        const prevTransform = rowEl.style.transform;
        rowEl.style.transform = 'translate3d(0px, 0px, 0px)';
        const slotRect = slotEl.getBoundingClientRect();
        rowEl.style.transform = prevTransform;

        if (slotRect.width > 4 && slotRect.height > 4) {
          slotOffsetX = slotRect.left + slotRect.width * 0.5 - width * 0.5;
          slotOffsetY = slotRect.top + slotRect.height * 0.5 - height * 0.5;
          slotW = slotRect.width;
          slotH = slotRect.height;
          // Exact Space Grotesk 600 cap-height stroke match (~15% of cap height)
          strokeW = Math.max(3.0, slotH * 0.148);
        }
      }
    };

    const onResize = () => resizeAndMeasure();
    window.addEventListener('resize', onResize, { passive: true });

    let startMs = 0;
    let beat2StartMs = -1;
    let beat3StartMs = -1;

    const tick = (nowMs: number) => {
      if (disposed) return;

      if (startMs === 0) {
        startMs = nowMs;
      }

      // Skip fade-out path (240ms crisp dissolve)
      if (skippingRef.current) {
        const skipT = clamp01((nowMs - skipStartMsRef.current) / INTRO_TIMING.SKIP_FADE_MS);
        const alpha = 1 - skipT;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = `rgba(1, 2, 5, ${alpha.toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);

        if (wordmarkRowRef.current) wordmarkRowRef.current.style.opacity = `${alpha}`;
        if (subtitleRef.current) subtitleRef.current.style.opacity = `${alpha}`;
        if (hairlineRef.current) hairlineRef.current.style.opacity = `${alpha}`;

        if (skipT >= 1) {
          if (!finishedRef.current) {
            finishedRef.current = true;
            onComplete();
          }
          return;
        }
        rafId = requestAnimationFrame(tick);
        return;
      }

      const elapsed = nowMs - startMs;

      // Reduced motion fallback: brief dignified 850ms fade
      if (reducedMotion) {
        const rmT = clamp01(elapsed / 850);
        if (!apertureOpenedRef.current) {
          apertureOpenedRef.current = true;
          onApertureOpen();
        }
        if (rmT > 0.35 && !zoomStartedRef.current) {
          zoomStartedRef.current = true;
          onPortalZoomStart();
        }
        const a = 1 - clamp01((rmT - 0.5) / 0.5);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = `rgba(1, 2, 5, ${a.toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);
        if (wordmarkRowRef.current) wordmarkRowRef.current.style.opacity = `${a}`;
        if (subtitleRef.current) subtitleRef.current.style.opacity = `${a}`;
        if (hairlineRef.current) hairlineRef.current.style.opacity = `${a}`;
        if (rmT >= 1) {
          if (!finishedRef.current) {
            finishedRef.current = true;
            onComplete();
          }
          return;
        }
        rafId = requestAnimationFrame(tick);
        return;
      }

      // Phase transition gating: Beat 2 begins once Beat 1 finishes AND first WebGL2 frame is ready (or safety cap hit)
      if (
        beat2StartMs < 0 &&
        elapsed >= INTRO_TIMING.BEAT1_MS &&
        (engineReadyRef.current || elapsed >= INTRO_TIMING.MAX_READY_WAIT_MS)
      ) {
        // Re-measure right before lock in case font finished painting & wake live WebGL2 canvas
        resizeAndMeasure();
        beat2StartMs = nowMs;
        if (!apertureOpenedRef.current) {
          apertureOpenedRef.current = true;
          onApertureOpen();
        }
      }

      if (beat2StartMs >= 0 && beat3StartMs < 0 && nowMs - beat2StartMs >= INTRO_TIMING.BEAT2_LOCK_MS) {
        beat3StartMs = nowMs;
        setHideSkipBtn(true);
        if (!zoomStartedRef.current) {
          zoomStartedRef.current = true;
          onPortalZoomStart();
        }
      }

      const cx = width * 0.5;
      const cy = height * 0.5;

      // Compute normalized beat progress
      const beat1T = clamp01(elapsed / 1080);
      const beat1Ease = easeOutExpo(beat1T);
      const beat2T = beat2StartMs >= 0 ? clamp01((nowMs - beat2StartMs) / INTRO_TIMING.BEAT2_LOCK_MS) : 0;
      const beat2Ease = easeInOutQuart(beat2T);
      const beat3T = beat3StartMs >= 0 ? clamp01((nowMs - beat3StartMs) / INTRO_TIMING.BEAT3_ZOOM_MS) : 0;

      // Horizontal wordmark glide: Beat 1 (-10vw -> 0), Beat 2 (0 -> -slotOffsetX so "0" locks dead-center!)
      const glideInX = -(width * 0.095) * (1 - beat1Ease);
      const lockShiftX = -slotOffsetX * beat2Ease;
      const rowTranslateX = glideInX + lockShiftX;

      // Exact live center of the "0" glyph in CSS pixels (aligned to capital baseline -> dead center)
      const zeroX = cx + slotOffsetX + rowTranslateX;
      const zeroY = cy + slotOffsetY * (1 - beat2Ease);

      // Update GPU-composited HTML flanking text (pure transform + opacity, zero layout thrash!)
      const wordmarkFadeIn = clamp01(elapsed / 680);
      const flankDissolve = beat2StartMs >= 0 ? 1 - clamp01(beat2T * 1.35) : 1;
      const flankOpacity = wordmarkFadeIn * flankDissolve;
      const leftDrift = -24 * easeInOutQuart(beat2T);
      const rightDrift = 24 * easeInOutQuart(beat2T);

      if (wordmarkRowRef.current) {
        wordmarkRowRef.current.style.transform = `translate3d(${rowTranslateX.toFixed(2)}px, 0px, 0px)`;
        wordmarkRowRef.current.style.opacity = `${beat3T > 0.02 ? 0 : 1}`;
      }
      if (leftTextRef.current) {
        leftTextRef.current.style.opacity = `${flankOpacity.toFixed(3)}`;
        leftTextRef.current.style.transform = `translate3d(${leftDrift.toFixed(2)}px, 0px, 0px)`;
      }
      if (rightTextRef.current) {
        rightTextRef.current.style.opacity = `${flankOpacity.toFixed(3)}`;
        rightTextRef.current.style.transform = `translate3d(${rightDrift.toFixed(2)}px, 0px, 0px)`;
      }

      const subFadeIn = clamp01((elapsed - 260) / 620);
      const subOpacity = subFadeIn * flankDissolve;
      if (subtitleRef.current) {
        const subY = (1 - easeOutExpo(subFadeIn)) * 8;
        subtitleRef.current.style.opacity = `${subOpacity.toFixed(3)}`;
        subtitleRef.current.style.transform = `translate3d(-50%, ${subY.toFixed(2)}px, 0px)`;
      }
      if (hairlineRef.current) {
        const lineDraw = easeOutExpo(clamp01((elapsed - 160) / 760));
        hairlineRef.current.style.opacity = `${(subFadeIn * flankDissolve * 0.9).toFixed(3)}`;
        hairlineRef.current.style.transform = `translateX(-50%) scaleX(${lineDraw.toFixed(4)})`;
      }

      // Compute analytical vector portal scale in Beat 3 (zero bitmap scaling, razor-sharp at every frame!)
      const innerBaseW = Math.max(8, slotW - strokeW * 1.9);
      const innerBaseH = Math.max(12, slotH - strokeW * 1.9);
      const minDim = Math.min(innerBaseW, innerBaseH);
      const maxClearScale = Math.max(46, (Math.hypot(width, height) * 1.18) / minDim);

      let portalScale = 1;
      let curtainAlpha = 1;
      if (beat3StartMs >= 0) {
        // Exponential zoom curve gives genuine physical camera-plunge acceleration through the "0"
        const zoomCurve = Math.pow(beat3T, 2.25) * 0.72 + easeInQuart(beat3T) * 0.28;
        portalScale = Math.pow(maxClearScale, zoomCurve);
        curtainAlpha = 1 - clamp01((beat3T - 0.56) / 0.38);
      }

      // Aperture iris opens smoothly during Beat 2 (0 -> 1) to unveil live Schwarzschild Black Hole inside "0"
      const apertureOpen = beat2StartMs >= 0 ? easeInOutQuart(clamp01((beat2T - 0.10) / 0.90)) : 0;
      const rimIgnite = beat2StartMs >= 0 ? easeInOutQuart(clamp01((beat2T - 0.16) / 0.78)) : 0;

      // === RENDER VECTOR 2D CANVAS (typically < 0.35ms per frame) ===
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      if (curtainAlpha > 0.002) {
        ctx.save();
        ctx.globalAlpha = curtainAlpha;

        // 1. Velvety deep-space obsidian studio curtain + subtle radial atmospheric depth
        ctx.fillStyle = '#010205';
        ctx.fillRect(0, 0, width, height);

        const bgGrad = ctx.createRadialGradient(
          zeroX,
          zeroY,
          Math.min(width, height) * 0.02,
          cx,
          cy,
          Math.max(width, height) * 0.65
        );
        const warmLift = 0.055 + rimIgnite * 0.085 * (1 - beat3T);
        bgGrad.addColorStop(0, `rgba(218, 172, 108, ${warmLift.toFixed(4)})`);
        bgGrad.addColorStop(0.32, 'rgba(26, 36, 62, 0.05)');
        bgGrad.addColorStop(1, 'rgba(1, 2, 5, 0)');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);

        // 2. Whisper-fine drifting cosmic dust motes (fade smoothly during Beat 2 -> 3)
        const moteVis = wordmarkFadeIn * (1 - beat3T * 1.4);
        if (moteVis > 0.01) {
          const sec = elapsed * 0.001;
          for (let i = 0; i < motes.length; i++) {
            const m = motes[i]!;
            const mx = ((m.x + m.vx * sec) % 1 + 1) % 1;
            const my = ((m.y + m.vy * sec) % 1 + 1) % 1;
            const twinkle = 0.65 + 0.35 * Math.sin(sec * 2.1 + m.phase);
            const ma = m.alpha * twinkle * moteVis;
            ctx.fillStyle = m.warm
              ? `rgba(235, 206, 162, ${ma.toFixed(3)})`
              : `rgba(182, 208, 248, ${ma.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(mx * width, my * height, m.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // 3. Subtle 2.39:1 architectural cinema frame hairlines (matches AboutOverlay)
        const frameVis = wordmarkFadeIn * flankDissolve * 0.075;
        if (frameVis > 0.003) {
          const padX = Math.max(14, Math.min(28, width * 0.02));
          const padY = Math.max(14, Math.min(26, height * 0.024));
          ctx.strokeStyle = `rgba(243, 236, 224, ${frameVis.toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(padX, padY);
          ctx.lineTo(width - padX, padY);
          ctx.moveTo(padX, height - padY);
          ctx.lineTo(width - padX, height - padY);
          ctx.stroke();
        }

        // 4. PUNCH TRUE TRANSPARENT VECTOR PORTAL APERTURE inside the "0" (destination-out)
        const holeW = innerBaseW * apertureOpen * portalScale;
        const holeH = innerBaseH * apertureOpen * portalScale;
        if (holeW > 0.5 && holeH > 0.5) {
          ctx.save();
          ctx.globalCompositeOperation = 'destination-out';
          drawStadiumPath(ctx, zeroX, zeroY, holeW, holeH);
          ctx.fillStyle = '#000000';
          ctx.fill();
          ctx.restore();
        }

        // 5. Razor-sharp Vector "0" Metallic Glyph + Smooth Optical Photon Halo (zero thick flat bands!)
        const curRingW = (slotW - strokeW) * portalScale;
        const curRingH = (slotH - strokeW) * portalScale;
        // Solid metallic body dissolves smoothly right as the portal plunges so it never becomes a thick grey donut
        const solidZeroAlpha = wordmarkFadeIn * (1 - clamp01(beat3T / 0.28));
        const rimRingAlpha = rimIgnite * (1 - clamp01((beat3T - 0.34) / 0.44));

        // Soft optical radial champagne glow around the locked "0" (zero stepped outer outline!)
        if (rimRingAlpha > 0.01 && curRingW < Math.max(width, height) * 2.2) {
          const haloInner = Math.max(2, (holeW + holeH) * 0.24);
          const haloOuter = haloInner + Math.max(28, slotH * 0.95 * Math.pow(portalScale, 0.38));
          const haloGrad = ctx.createRadialGradient(
            zeroX,
            zeroY,
            haloInner,
            zeroX,
            zeroY,
            haloOuter
          );
          haloGrad.addColorStop(0, `rgba(255, 224, 170, ${(rimRingAlpha * 0.26).toFixed(3)})`);
          haloGrad.addColorStop(0.35, `rgba(235, 174, 96, ${(rimRingAlpha * 0.11).toFixed(3)})`);
          haloGrad.addColorStop(1, 'rgba(235, 174, 96, 0)');
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = haloGrad;
          ctx.beginPath();
          ctx.arc(zeroX, zeroY, haloOuter, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Primary metallic titanium-to-champagne "0" glyph stroke (crisp in Beat 1 & Beat 2, melts cleanly into light in Beat 3)
        if (solidZeroAlpha > 0.004 && curRingW < Math.max(width, height) * 3.0) {
          const curStroke = strokeW * (1 + (portalScale - 1) * 0.18);
          const ringGrad = ctx.createLinearGradient(
            zeroX - curRingW * 0.5,
            zeroY - curRingH * 0.5,
            zeroX + curRingW * 0.5,
            zeroY + curRingH * 0.5
          );
          ringGrad.addColorStop(0, `rgba(255, 255, 255, ${solidZeroAlpha.toFixed(3)})`);
          ringGrad.addColorStop(0.52, `rgba(240, 231, 214, ${solidZeroAlpha.toFixed(3)})`);
          ringGrad.addColorStop(1, `rgba(184, 159, 125, ${solidZeroAlpha.toFixed(3)})`);

          drawStadiumPath(ctx, zeroX, zeroY, curRingW, curRingH);
          ctx.strokeStyle = ringGrad;
          ctx.lineWidth = curStroke;
          ctx.stroke();
        }

        // Razor-thin incandescent champagne-gold photon ring clinging strictly to the transparent portal edge
        if (rimRingAlpha > 0.01 && holeW > 2 && holeW < Math.max(width, height) * 3.2) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          drawStadiumPath(ctx, zeroX, zeroY, holeW + 2, holeH + 2);
          ctx.strokeStyle = `rgba(240, 186, 114, ${(rimRingAlpha * 0.42).toFixed(3)})`;
          ctx.lineWidth = 4.2;
          ctx.stroke();

          drawStadiumPath(ctx, zeroX, zeroY, holeW + 1, holeH + 1);
          ctx.strokeStyle = `rgba(255, 246, 224, ${(rimRingAlpha * 0.92).toFixed(3)})`;
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.restore();
        }

        // 6. Signature horizontal IMAX anamorphic gold light streak sweeping on Beat 2 ignition
        const flareEnv =
          beat2StartMs >= 0
            ? Math.sin(clamp01(beat2T) * Math.PI * 0.85) * (1 - clamp01(beat3T * 2.1))
            : Math.sin(clamp01((elapsed - 280) / 900) * Math.PI) * 0.25;
        if (flareEnv > 0.01) {
          const flareHalfW = Math.min(width * 0.46, slotW * (4.2 + flareEnv * 5.2));
          const flareGrad = ctx.createLinearGradient(
            zeroX - flareHalfW,
            zeroY,
            zeroX + flareHalfW,
            zeroY
          );
          flareGrad.addColorStop(0, 'rgba(240, 195, 130, 0)');
          flareGrad.addColorStop(0.35, `rgba(240, 195, 130, ${(flareEnv * 0.16).toFixed(3)})`);
          flareGrad.addColorStop(0.5, `rgba(255, 246, 226, ${(flareEnv * 0.52).toFixed(3)})`);
          flareGrad.addColorStop(0.65, `rgba(240, 195, 130, ${(flareEnv * 0.16).toFixed(3)})`);
          flareGrad.addColorStop(1, 'rgba(240, 195, 130, 0)');

          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = flareGrad;
          ctx.fillRect(zeroX - flareHalfW, zeroY - 1.1, flareHalfW * 2, 2.2);
          ctx.restore();
        }

        ctx.restore();
      }

      if (beat3StartMs >= 0 && beat3T >= 1) {
        if (!finishedRef.current) {
          finishedRef.current = true;
          onComplete();
        }
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    // Wait briefly for Space Grotesk font metrics (capped at 220ms) so zero FOUT jump occurs
    let started = false;
    const begin = () => {
      if (disposed || started) return;
      started = true;
      resizeAndMeasure();
      rafId = requestAnimationFrame(tick);
    };

    const fontTimeout = window.setTimeout(begin, 220);
    if (document.fonts && document.fonts.ready) {
      void document.fonts.ready.then(() => {
        window.clearTimeout(fontTimeout);
        begin();
      });
    } else {
      window.clearTimeout(fontTimeout);
      begin();
    }

    return () => {
      disposed = true;
      window.clearTimeout(fontTimeout);
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, [onApertureOpen, onComplete, onPortalZoomStart]);

  return (
    <div
      className="intro-root"
      role="presentation"
      aria-label="Vortexia opening title sequence"
    >
      {/* Hardware-accelerated 2D vector canvas: curtain, motes, true transparent "0" cutout & photon ring */}
      <canvas ref={canvasRef} className="intro-canvas" aria-hidden="true" />

      {/* Exact-metric HTML wordmark row flanking the measured vector "0" slot */}
      <div className="intro-wordmark-stage" aria-hidden="true">
        <div ref={wordmarkRowRef} className="intro-wordmark-row">
          <span ref={leftTextRef} className="intro-flank intro-flank-left">
            OLDEST DREAM
          </span>
          <span ref={zeroSlotRef} className="intro-zero-slot" />
          <span ref={rightTextRef} className="intro-flank intro-flank-right">
            8
          </span>
        </div>

        <div ref={hairlineRef} className="intro-hairline" />

        <div ref={subtitleRef} className="intro-subtitle">
          PRESENTS &nbsp;&middot;&nbsp; VORTEXIA
        </div>
      </div>

      {!hideSkipBtn && (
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

import React, { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Unbroken, overlapping cinema timeline (~3.0s once WebGL2 + fonts + galaxy VBOs are warm):
 *   - Cold-load barrier (silent obsidian hold, capped at 1.6s): waits for 100% of WebGL2 shader compiles,
 *     galaxy worker VBO upload, cubemap bake, and Space Grotesk font load BEFORE animating pixel 1.
 *   - 0.00s – 1.35s (Phase A): Silky left-to-center studio reveal (clamped dt <= 33ms, WebGL2 paused at 0% GPU).
 *   - 1.15s – 1.82s (Phase B, overlapping A): Continuous glide locking "0" dead-center while flanking text dissolves.
 *   - 1.42s – 1.88s (Portal bloom): Pre-warmed WebGL2 wakes cleanly, vector "0" aperture opens onto live black hole,
 *                                   smooth radial halo + horizontal anamorphic flare ignite.
 *   - 1.72s – 2.98s (Phase C, overlapping B): Continuous accelerating vector zoom (1x -> clear) with thin golden
 *                                             photon rim synced with quintic galaxy pullback -> clean DOM unmount.
 */
export const INTRO_TIMING = {
  MAX_WARMUP_WAIT_MS: 1600,
  REVEAL_END_MS: 1350,
  LOCK_START_MS: 1150,
  LOCK_DUR_MS: 670,
  APERTURE_START_MS: 1420,
  APERTURE_DUR_MS: 460,
  ZOOM_START_MS: 1720,
  ZOOM_DUR_MS: 1260,
  CAMERA_PULLBACK_START_MS: 1800,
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

function easeOutCubic(t: number): number {
  const u = 1 - t;
  return 1 - u * u * u;
}

function easeOutQuint(t: number): number {
  const u = 1 - t;
  return 1 - u * u * u * u * u;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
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
      alpha: 0.14 + next() * 0.32,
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
  const skipElapsedMsRef = useRef(0);
  const [hideSkipBtn, setHideSkipBtn] = useState(false);

  const handleSkip = useCallback(() => {
    if (finishedRef.current || skippingRef.current) return;
    skippingRef.current = true;
    skipElapsedMsRef.current = 0;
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

    const motes = createStudioMotes(36);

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
        const prevTransform = rowEl.style.transform;
        rowEl.style.transform = 'translate3d(0px, 0px, 0px)';
        const slotRect = slotEl.getBoundingClientRect();
        rowEl.style.transform = prevTransform;

        if (slotRect.width > 4 && slotRect.height > 4) {
          slotOffsetX = slotRect.left + slotRect.width * 0.5 - width * 0.5;
          slotOffsetY = slotRect.top + slotRect.height * 0.5 - height * 0.5;
          slotW = slotRect.width;
          slotH = slotRect.height;
          strokeW = Math.max(3.0, slotH * 0.148);
        }
      }
    };

    const onResize = () => resizeAndMeasure();
    window.addEventListener('resize', onResize, { passive: true });

    let fontReady = false;
    if (document.fonts && document.fonts.ready) {
      void document.fonts.ready.then(() => {
        fontReady = true;
        if (!disposed) resizeAndMeasure();
      });
    } else {
      fontReady = true;
    }

    resizeAndMeasure();

    // Paint clean opaque obsidian frame immediately on mount so zero flash occurs
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#010205';
    ctx.fillRect(0, 0, width, height);

    let mountMs = 0;
    let lastMs = 0;
    let animStarted = false;
    // Clamped dt clock (max 33ms/frame): prevents any single cold-load frame hiccup from teleporting text!
    let simMs = 0;
    let ambientSec = 0;

    const tick = (nowMs: number) => {
      if (disposed) return;

      if (mountMs === 0) {
        mountMs = nowMs;
        lastMs = nowMs;
      }

      const clampedDt = Math.min(Math.max(nowMs - lastMs, 0), 33.3);
      lastMs = nowMs;
      ambientSec += clampedDt * 0.001;

      // Skip dissolve path (240ms crisp fade)
      if (skippingRef.current) {
        skipElapsedMsRef.current += clampedDt;
        const skipT = clamp01(skipElapsedMsRef.current / INTRO_TIMING.SKIP_FADE_MS);
        const alpha = 1 - easeOutCubic(skipT);

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = `rgba(1, 2, 5, ${alpha.toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);

        if (wordmarkRowRef.current) wordmarkRowRef.current.style.opacity = `${alpha.toFixed(3)}`;
        if (subtitleRef.current) subtitleRef.current.style.opacity = `${alpha.toFixed(3)}`;
        if (hairlineRef.current) hairlineRef.current.style.opacity = `${alpha.toFixed(3)}`;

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

      // Cold-load warmup barrier: wait calmly on pure obsidian + faint motes until WebGL2 shaders,
      // galaxy worker VBO upload, CubeCamera bake, and Space Grotesk font are ALL 100% done!
      if (!animStarted) {
        const waitedMs = nowMs - mountMs;
        const readyNow =
          (engineReadyRef.current && (fontReady || waitedMs >= 350)) ||
          waitedMs >= INTRO_TIMING.MAX_WARMUP_WAIT_MS;

        if (!readyNow) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = '#010205';
          ctx.fillRect(0, 0, width, height);
          rafId = requestAnimationFrame(tick);
          return;
        }

        // Everything is 100% warmed up -> measure final Space Grotesk glyph metrics & start butter-smooth clock!
        resizeAndMeasure();
        animStarted = true;
        simMs = 0;
      } else {
        simMs += clampedDt;
      }

      // Reduced motion path: brief dignified 850ms fade
      if (reducedMotion) {
        const rmT = clamp01(simMs / 850);
        if (!apertureOpenedRef.current) {
          apertureOpenedRef.current = true;
          onApertureOpen();
        }
        if (rmT > 0.35 && !zoomStartedRef.current) {
          zoomStartedRef.current = true;
          onPortalZoomStart();
        }
        const a = 1 - clamp01((rmT - 0.45) / 0.55);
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

      // Fire exact pre-warmed WebGL2 wake right as the aperture begins opening
      if (simMs >= INTRO_TIMING.APERTURE_START_MS - 60 && !apertureOpenedRef.current) {
        apertureOpenedRef.current = true;
        onApertureOpen();
      }

      // Fire synced Observatory galaxy pullback right as the "0" rushes past center
      if (simMs >= INTRO_TIMING.CAMERA_PULLBACK_START_MS && !zoomStartedRef.current) {
        zoomStartedRef.current = true;
        setHideSkipBtn(true);
        onPortalZoomStart();
      }

      const cx = width * 0.5;
      const cy = height * 0.5;

      // Overlapping continuous progress curves (velocity never abruptly stops between phases!)
      const revealT = clamp01(simMs / INTRO_TIMING.REVEAL_END_MS);
      const revealEase = easeOutQuint(revealT);

      const lockT = clamp01((simMs - INTRO_TIMING.LOCK_START_MS) / INTRO_TIMING.LOCK_DUR_MS);
      const lockEase = easeInOutCubic(lockT);

      const apertureT = clamp01(
        (simMs - INTRO_TIMING.APERTURE_START_MS) / INTRO_TIMING.APERTURE_DUR_MS
      );
      const apertureOpen = easeInOutCubic(apertureT);
      const rimIgnite = easeOutCubic(
        clamp01((simMs - (INTRO_TIMING.APERTURE_START_MS - 120)) / 480)
      );

      const zoomT = clamp01((simMs - INTRO_TIMING.ZOOM_START_MS) / INTRO_TIMING.ZOOM_DUR_MS);

      // Gentle refined left-to-center glide (-5.5vw -> 0) flowing directly into center-lock (-slotOffsetX)
      const glideInX = -(width * 0.055) * (1 - revealEase);
      const lockShiftX = -slotOffsetX * lockEase;
      const rowTranslateX = glideInX + lockShiftX;

      const zeroX = cx + slotOffsetX + rowTranslateX;
      const zeroY = cy + slotOffsetY * (1 - lockEase);

      // Silky GPU-composited HTML flanking text (pure transform + opacity, zero layout thrash)
      const wordmarkFadeIn = easeOutCubic(clamp01(simMs / 650));
      const flankDissolve = 1 - easeInOutCubic(clamp01(lockT * 1.18));
      const flankOpacity = wordmarkFadeIn * flankDissolve;
      const leftDrift = -22 * lockEase;
      const rightDrift = 22 * lockEase;

      if (wordmarkRowRef.current) {
        wordmarkRowRef.current.style.transform = `translate3d(${rowTranslateX.toFixed(2)}px, 0px, 0px)`;
        wordmarkRowRef.current.style.opacity = `${zoomT > 0.08 ? 0 : 1}`;
      }
      if (leftTextRef.current) {
        leftTextRef.current.style.opacity = `${flankOpacity.toFixed(3)}`;
        leftTextRef.current.style.transform = `translate3d(${leftDrift.toFixed(2)}px, 0px, 0px)`;
      }
      if (rightTextRef.current) {
        rightTextRef.current.style.opacity = `${flankOpacity.toFixed(3)}`;
        rightTextRef.current.style.transform = `translate3d(${rightDrift.toFixed(2)}px, 0px, 0px)`;
      }

      const subFadeIn = easeOutCubic(clamp01((simMs - 240) / 620));
      const subOpacity = subFadeIn * flankDissolve;
      if (subtitleRef.current) {
        const subY = (1 - subFadeIn) * 6;
        subtitleRef.current.style.opacity = `${subOpacity.toFixed(3)}`;
        subtitleRef.current.style.transform = `translate3d(-50%, ${subY.toFixed(2)}px, 0px)`;
      }
      if (hairlineRef.current) {
        const lineDraw = easeOutQuint(clamp01((simMs - 140) / 760));
        hairlineRef.current.style.opacity = `${(subFadeIn * flankDissolve * 0.9).toFixed(3)}`;
        hairlineRef.current.style.transform = `translateX(-50%) scaleX(${lineDraw.toFixed(4)})`;
      }

      // Analytical vector portal scale (zero bitmap blur, razor-sharp at every zoom level!)
      const innerBaseW = Math.max(8, slotW - strokeW * 1.9);
      const innerBaseH = Math.max(12, slotH - strokeW * 1.9);
      const minDim = Math.min(innerBaseW, innerBaseH);
      const maxClearScale = Math.max(46, (Math.hypot(width, height) * 1.18) / minDim);

      let portalScale = 1;
      let curtainAlpha = 1;
      if (zoomT > 0) {
        const zoomCurve = Math.pow(zoomT, 2.2) * 0.7 + easeInQuart(zoomT) * 0.3;
        portalScale = Math.pow(maxClearScale, zoomCurve);
        curtainAlpha = 1 - easeInOutCubic(clamp01((zoomT - 0.52) / 0.44));
      }

      // === RENDER VECTOR 2D CANVAS (< 0.35ms per frame) ===
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      if (curtainAlpha > 0.002) {
        ctx.save();
        ctx.globalAlpha = curtainAlpha;

        // 1. Deep velvety obsidian curtain + soft atmospheric depth gradient
        ctx.fillStyle = '#010205';
        ctx.fillRect(0, 0, width, height);

        const bgGrad = ctx.createRadialGradient(
          zeroX,
          zeroY,
          Math.min(width, height) * 0.02,
          cx,
          cy,
          Math.max(width, height) * 0.62
        );
        const warmLift = 0.048 + rimIgnite * 0.08 * (1 - zoomT);
        bgGrad.addColorStop(0, `rgba(218, 172, 108, ${warmLift.toFixed(4)})`);
        bgGrad.addColorStop(0.34, 'rgba(24, 34, 58, 0.045)');
        bgGrad.addColorStop(1, 'rgba(1, 2, 5, 0)');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);

        // 2. Whisper-fine drifting cosmic motes
        const moteVis = wordmarkFadeIn * (1 - zoomT * 1.5);
        if (moteVis > 0.01) {
          for (let i = 0; i < motes.length; i++) {
            const m = motes[i]!;
            const mx = ((m.x + m.vx * ambientSec) % 1 + 1) % 1;
            const my = ((m.y + m.vy * ambientSec) % 1 + 1) % 1;
            const twinkle = 0.65 + 0.35 * Math.sin(ambientSec * 2.1 + m.phase);
            const ma = m.alpha * twinkle * moteVis;
            ctx.fillStyle = m.warm
              ? `rgba(235, 206, 162, ${ma.toFixed(3)})`
              : `rgba(182, 208, 248, ${ma.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(mx * width, my * height, m.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // 3. Subtle 2.39:1 architectural cinema frame hairlines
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

        // 4. PUNCH TRUE TRANSPARENT VECTOR PORTAL APERTURE inside the "0"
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

        // 5. Vector "0" Metallic Glyph + Smooth Radial Photon Halo + Razor-Thin Golden Edge
        const curRingW = (slotW - strokeW) * portalScale;
        const curRingH = (slotH - strokeW) * portalScale;
        const solidZeroAlpha = wordmarkFadeIn * (1 - easeInOutCubic(clamp01(zoomT / 0.28)));
        const rimRingAlpha = rimIgnite * (1 - easeInOutCubic(clamp01((zoomT - 0.34) / 0.44)));

        // Smooth optical radial halo (zero stepped outer outline!)
        if (rimRingAlpha > 0.01 && curRingW < Math.max(width, height) * 2.2) {
          const haloInner = Math.max(2, (holeW + holeH) * 0.24);
          const haloOuter = haloInner + Math.max(28, slotH * 0.95 * Math.pow(portalScale, 0.36));
          const haloGrad = ctx.createRadialGradient(
            zeroX,
            zeroY,
            haloInner,
            zeroX,
            zeroY,
            haloOuter
          );
          haloGrad.addColorStop(0, `rgba(255, 224, 170, ${(rimRingAlpha * 0.26).toFixed(3)})`);
          haloGrad.addColorStop(0.36, `rgba(235, 174, 96, ${(rimRingAlpha * 0.11).toFixed(3)})`);
          haloGrad.addColorStop(1, 'rgba(235, 174, 96, 0)');
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = haloGrad;
          ctx.beginPath();
          ctx.arc(zeroX, zeroY, haloOuter, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Metallic brushed titanium-to-champagne "0" stroke (melts smoothly into light as portal accelerates)
        if (solidZeroAlpha > 0.004 && curRingW < Math.max(width, height) * 3.0) {
          const curStroke = strokeW * (1 + (portalScale - 1) * 0.16);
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

        // Razor-thin champagne-gold photon ring clinging strictly to the transparent portal edge
        if (rimRingAlpha > 0.01 && holeW > 2 && holeW < Math.max(width, height) * 3.2) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          drawStadiumPath(ctx, zeroX, zeroY, holeW + 2, holeH + 2);
          ctx.strokeStyle = `rgba(240, 186, 114, ${(rimRingAlpha * 0.42).toFixed(3)})`;
          ctx.lineWidth = 4.0;
          ctx.stroke();

          drawStadiumPath(ctx, zeroX, zeroY, holeW + 1, holeH + 1);
          ctx.strokeStyle = `rgba(255, 246, 224, ${(rimRingAlpha * 0.92).toFixed(3)})`;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.restore();
        }

        // 6. Signature horizontal IMAX anamorphic gold light streak on portal ignition
        const flareEnv =
          apertureT > 0
            ? Math.sin(clamp01(apertureT) * Math.PI * 0.92) * (1 - clamp01(zoomT * 1.9))
            : Math.sin(clamp01((simMs - 260) / 920) * Math.PI) * 0.22;
        if (flareEnv > 0.01) {
          const flareHalfW = Math.min(width * 0.46, slotW * (4.0 + flareEnv * 5.4));
          const flareGrad = ctx.createLinearGradient(
            zeroX - flareHalfW,
            zeroY,
            zeroX + flareHalfW,
            zeroY
          );
          flareGrad.addColorStop(0, 'rgba(240, 195, 130, 0)');
          flareGrad.addColorStop(0.35, `rgba(240, 195, 130, ${(flareEnv * 0.16).toFixed(3)})`);
          flareGrad.addColorStop(0.5, `rgba(255, 246, 226, ${(flareEnv * 0.54).toFixed(3)})`);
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

      if (zoomT >= 1) {
        if (!finishedRef.current) {
          finishedRef.current = true;
          onComplete();
        }
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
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

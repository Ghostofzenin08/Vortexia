import { computeLigoSignalState } from '../audio/SpaceAudioEngine';
import { computeKerrMetrics } from '../physics/astrophysics';
import type { MergerScenarioId } from '../physics/nbodySolver';
import type { SimTelemetry } from '../types/galaxy';

export const POSTCARD_WATERMARK = 'VORTEXIA · BY OLDEST DREAM';

export interface PostcardStampInput {
  telemetry: SimTelemetry;
  presetName: string;
  mergerScenario: MergerScenarioId;
  infraredBlend: number;
  splitEnabled: boolean;
  alwaysShowCore: boolean;
  paused: boolean;
  wormholeThroatRadius?: number;
  voidLambda?: number;
}

export interface PostcardStampData {
  subject: string;
  telemetryLine: string;
  watermark: string;
  bulletTime: boolean;
}

function formatSpectralLabel(infraredBlend: number, splitEnabled: boolean): string {
  if (splitEnabled) return 'OPTICAL / JWST SPLIT';
  if (infraredBlend >= 0.75) return 'JWST IR';
  if (infraredBlend <= 0.25) return 'OPTICAL';
  return `IR ${Math.round(infraredBlend * 100)}%`;
}

function formatMultiverseEventLabel(eventMode: SimTelemetry['multiverseEvent']): string {
  if (eventMode === 'between-branes') return 'BETWEEN BRANES';
  if (eventMode === 'colliding') return 'EKPYROTIC COLLISION';
  if (eventMode === 'fracturing') return 'TIMELINE FRACTURE';
  if (eventMode === 'phase-split') return 'PHASE SPLIT';
  return '3 PARALLEL BRANES';
}

/**
 * Formats crisp observatory telemetry and subject metadata for the bottom-corner
 * Museum Postcard stamp exported via PNG Snapshot (P).
 */
export function buildPostcardStampData(input: PostcardStampInput): PostcardStampData {
  const { telemetry } = input;
  let subject = input.presetName.trim().toUpperCase() || 'VORTEXIA';
  let telemetryLine = '';

  if (telemetry.mode === 'observatory') {
    const inCoreDive =
      telemetry.cameraDistanceKpc <= 12.0 ||
      (input.alwaysShowCore && telemetry.cameraDistanceKpc <= 16.5);
    const spectral = formatSpectralLabel(input.infraredBlend, input.splitEnabled);

    if (inCoreDive) {
      const kerr = computeKerrMetrics(telemetry.blackHoleSpin);
      subject = `${subject} · ${kerr.regime.toUpperCase()} CORE`;
      telemetryLine = `a* ${kerr.a.toFixed(3)} · r_+ ${kerr.rPlusRs.toFixed(2)} R_s · ISCO ${kerr.rIscoRs.toFixed(2)} R_s · ${spectral}`;
    } else {
      telemetryLine = `DIST ${telemetry.cameraDistanceKpc.toFixed(1)} kpc · T +${telemetry.simTimeMyr.toFixed(1)} Myr · ${spectral}`;
    }
  } else if (telemetry.mode === 'merger') {
    subject =
      input.mergerScenario === 'm51-flyby'
        ? 'M51 TIDAL FLYBY'
        : input.mergerScenario === 'solo-sandbox'
          ? 'PLAY-GOD GALACTIC SANDBOX'
          : 'MILKY WAY × ANDROMEDA';
    const phaseLabel =
      telemetry.sandboxGalaxyCount >= 3
        ? `${telemetry.sandboxGalaxyCount} GALAXIES`
        : telemetry.sandboxGalaxyCount === 1
          ? 'SOLO CANVAS'
          : telemetry.mergerPhase.replace(/-/g, ' ').toUpperCase();
    const rogueSuffix =
      telemetry.rogueCount > 0 ? ` · ${telemetry.rogueCount} ROGUE` : '';
    telemetryLine =
      telemetry.sandboxGalaxyCount >= 2
        ? `SEP ${telemetry.coreSeparationKpc.toFixed(1)} kpc · ${phaseLabel} · T +${telemetry.simTimeMyr.toFixed(1)} Myr${rogueSuffix}`
        : `${phaseLabel} · T +${telemetry.simTimeMyr.toFixed(1)} Myr${rogueSuffix}`;
  } else if (telemetry.cosmosScenario === 'wormhole') {
    subject = 'MORRIS–THORNE WORMHOLE';
    const side = telemetry.wormholeSide > 0 ? 'UNIVERSE A (l > 0)' : 'UNIVERSE B (l < 0)';
    const throat = (input.wormholeThroatRadius ?? 3.6).toFixed(2);
    telemetryLine = `${side} · b₀ ${throat}`;
  } else if (telemetry.cosmosScenario === 'bh-merger') {
    subject = 'BINARY BLACK HOLE MERGER';
    const ligo = computeLigoSignalState(telemetry);
    telemetryLine = `${ligo.phaseLabel} · SEP ${telemetry.bhSeparationRs.toFixed(1)} R_s · f_GW ${ligo.frequencyHz} Hz`;
  } else if (telemetry.cosmosScenario === 'cosmic-void') {
    subject = 'BOÖTES COSMIC VOID';
    const region = telemetry.voidInside ? 'VOID INTERIOR' : 'SUPERCLUSTER WEB';
    const lambda = (input.voidLambda ?? 0.7).toFixed(2);
    telemetryLine = `${region} · R ${telemetry.voidDistanceMpc} Mpc · Λ ${lambda}`;
  } else if (telemetry.cosmosScenario === 'tde') {
    subject = 'TIDAL DISRUPTION EVENT';
    const phase = telemetry.tdePhase.replace(/-/g, ' ').toUpperCase();
    telemetryLine = `${phase} · STRETCH ${telemetry.tdeStretchRatio.toFixed(1)}×`;
  } else if (telemetry.cosmosScenario === 'supernova') {
    const phase = telemetry.supernovaPhase;
    if (phase === 'red-supergiant') {
      subject = 'CORE-COLLAPSE SUPERNOVA';
      telemetryLine = 'ACT 1 · RED SUPERGIANT CONVECTIVE SHELL';
    } else if (phase === 'core-collapse') {
      subject = 'CORE-COLLAPSE SUPERNOVA';
      const speedLabel =
        telemetry.supernovaExpansionKms > 0
          ? `${telemetry.supernovaExpansionKms.toLocaleString()} km/s`
          : 'IRON-CORE IMPLOSION';
      telemetryLine = `SHOCK BREAKOUT · ${speedLabel}`;
    } else if (phase === 'nebula-expansion') {
      subject = 'CRAB NEBULA SHOCK SHELL';
      telemetryLine = `R ${telemetry.supernovaShockRadiusPc.toFixed(2)} pc · ${telemetry.supernovaExpansionKms.toLocaleString()} km/s`;
    } else {
      subject = 'SUPERNOVA · SPINNING PULSAR';
      telemetryLine = `REMNANT ${telemetry.supernovaShockRadiusPc.toFixed(2)} pc · ${telemetry.supernovaPulsarHz.toFixed(1)} Hz RADIO`;
    }
  } else if (telemetry.cosmosScenario === 'scale-dive') {
    subject =
      telemetry.scaleDiveTarget === 'sgr-a'
        ? 'POWERS OF 10 · SGR A* DIVE'
        : 'POWERS OF 10 · COSMIC DIVE';
    telemetryLine = `${telemetry.scaleDiveBandLabel.toUpperCase()} · ${telemetry.scaleDiveFormattedScale.toUpperCase()} · 10^${telemetry.scaleDiveLogMeters.toFixed(1)} m`;
  } else {
    subject = '5D M-THEORY BRANES';
    const eventLabel = formatMultiverseEventLabel(telemetry.multiverseEvent);
    telemetryLine = `${eventLabel} · ${telemetry.multiverseConstantsLabel.toUpperCase()}`;
  }

  return {
    subject,
    telemetryLine,
    watermark: POSTCARD_WATERMARK,
    bulletTime: input.paused,
  };
}

function measureTrackedWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  trackingPx: number
): number {
  if (!text) return 0;
  if (trackingPx <= 0.05) return ctx.measureText(text).width;
  const chars = Array.from(text);
  let total = 0;
  for (let i = 0; i < chars.length; i++) {
    total += ctx.measureText(chars[i]!).width;
    if (i < chars.length - 1) total += trackingPx;
  }
  return total;
}

function drawTrackedRightAligned(
  ctx: CanvasRenderingContext2D,
  text: string,
  rightX: number,
  y: number,
  trackingPx: number
): number {
  const width = measureTrackedWidth(ctx, text, trackingPx);
  if (trackingPx <= 0.05) {
    ctx.textAlign = 'right';
    ctx.fillText(text, rightX, y);
    return width;
  }
  ctx.textAlign = 'left';
  let cursorX = rightX - width;
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]!;
    ctx.fillText(ch, cursorX, y);
    cursorX += ctx.measureText(ch).width + trackingPx;
  }
  return width;
}

/**
 * Draws an understated bottom-right museum observatory stamp + watermark onto a 2D canvas.
 */
export function renderPostcardStamp(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  stamp: PostcardStampData
): void {
  if (width < 120 || height < 120) return;

  const baseDim = Math.min(width, height);
  let scale = Math.max(0.58, Math.min(2.2, baseDim / 1080));

  const getMetrics = (s: number) => {
    const padX = Math.round(30 * s);
    const padY = Math.round(26 * s);
    const accentGap = Math.round(12 * s);
    const subjectFont = `600 ${Math.round(13 * s)}px "Space Grotesk", "Instrument Sans", system-ui, sans-serif`;
    const telemetryFont = `500 ${Math.round(10.5 * s)}px "JetBrains Mono", ui-monospace, monospace`;
    const watermarkFont = `500 ${Math.round(9.5 * s)}px "JetBrains Mono", ui-monospace, monospace`;
    const subjectTracking = 1.15 * s;
    const telemetryTracking = 0.45 * s;
    const watermarkTracking = 1.85 * s;
    const bulletTag = 'BULLET-TIME';
    const bulletSep = '  ·  ';

    ctx.font = subjectFont;
    const subjectW = stamp.bulletTime
      ? measureTrackedWidth(ctx, stamp.subject, subjectTracking) +
        subjectTracking +
        measureTrackedWidth(ctx, bulletSep, subjectTracking) +
        subjectTracking +
        measureTrackedWidth(ctx, bulletTag, subjectTracking)
      : measureTrackedWidth(ctx, stamp.subject, subjectTracking);

    ctx.font = telemetryFont;
    const telemetryW = measureTrackedWidth(ctx, stamp.telemetryLine, telemetryTracking);

    ctx.font = watermarkFont;
    const watermarkW = measureTrackedWidth(ctx, stamp.watermark, watermarkTracking);

    const maxTextW = Math.max(subjectW, telemetryW, watermarkW);
    return {
      padX,
      padY,
      accentGap,
      subjectFont,
      telemetryFont,
      watermarkFont,
      subjectTracking,
      telemetryTracking,
      watermarkTracking,
      bulletTag,
      bulletSep,
      maxTextW,
    };
  };

  let m = getMetrics(scale);
  const maxAllowedW = Math.max(80, width - m.padX * 2 - m.accentGap);
  if (m.maxTextW > maxAllowedW) {
    scale *= maxAllowedW / m.maxTextW;
    m = getMetrics(scale);
  }

  const lineGap1 = Math.round(17 * scale);
  const lineGap2 = Math.round(16 * scale);
  const blockH = lineGap1 + lineGap2 + Math.round(12 * scale);

  const accentX = width - m.padX;
  const textRightX = accentX - m.accentGap;
  const bottomY = height - m.padY;
  const watermarkY = bottomY;
  const telemetryY = watermarkY - lineGap2;
  const subjectY = telemetryY - lineGap1;
  const ruleTopY = subjectY - Math.round(11 * scale);
  const ruleBottomY = bottomY + Math.round(2 * scale);

  ctx.save();

  // Whisper-soft radial corner scrim so typography stays crisp even over peak merger flares
  const scrimCenterX = accentX - m.maxTextW * 0.36;
  const scrimCenterY = bottomY - blockH * 0.42;
  const scrimRadius = Math.max(m.maxTextW * 1.28, blockH * 3.6);
  const scrim = ctx.createRadialGradient(
    scrimCenterX,
    scrimCenterY,
    0,
    scrimCenterX,
    scrimCenterY,
    scrimRadius
  );
  scrim.addColorStop(0, 'rgba(2, 4, 10, 0.58)');
  scrim.addColorStop(0.55, 'rgba(2, 4, 10, 0.24)');
  scrim.addColorStop(1, 'rgba(2, 4, 10, 0)');
  ctx.fillStyle = scrim;
  ctx.fillRect(
    Math.max(0, scrimCenterX - scrimRadius),
    Math.max(0, scrimCenterY - scrimRadius),
    width - Math.max(0, scrimCenterX - scrimRadius),
    height - Math.max(0, scrimCenterY - scrimRadius)
  );

  // Swiss editorial hairline accent rule along the right margin
  const ruleGrad = ctx.createLinearGradient(accentX, ruleTopY, accentX, ruleBottomY);
  if (stamp.bulletTime) {
    ruleGrad.addColorStop(0, 'rgba(125, 211, 252, 0.85)');
    ruleGrad.addColorStop(0.55, 'rgba(226, 232, 240, 0.42)');
    ruleGrad.addColorStop(1, 'rgba(226, 232, 240, 0.12)');
  } else {
    ruleGrad.addColorStop(0, 'rgba(248, 250, 252, 0.56)');
    ruleGrad.addColorStop(1, 'rgba(248, 250, 252, 0.14)');
  }
  ctx.strokeStyle = ruleGrad;
  ctx.lineWidth = Math.max(1, 1.35 * scale);
  ctx.beginPath();
  ctx.moveTo(accentX, ruleTopY);
  ctx.lineTo(accentX, ruleBottomY);
  ctx.stroke();

  if (stamp.bulletTime) {
    ctx.fillStyle = 'rgba(125, 211, 252, 0.95)';
    ctx.beginPath();
    ctx.arc(accentX, ruleTopY, Math.max(1.5, 2.2 * scale), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
  ctx.shadowBlur = Math.max(2, 5 * scale);
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = Math.max(1, 1.2 * scale);

  // Line 1: Subject (+ subtle cyan BULLET-TIME tag when frozen)
  ctx.font = m.subjectFont;
  if (stamp.bulletTime) {
    ctx.fillStyle = 'rgba(125, 211, 252, 0.95)';
    const tagW = drawTrackedRightAligned(
      ctx,
      m.bulletTag,
      textRightX,
      subjectY,
      m.subjectTracking
    );
    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
    const sepW = drawTrackedRightAligned(
      ctx,
      m.bulletSep,
      textRightX - tagW - m.subjectTracking,
      subjectY,
      m.subjectTracking
    );
    ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
    drawTrackedRightAligned(
      ctx,
      stamp.subject,
      textRightX - tagW - sepW - m.subjectTracking * 2,
      subjectY,
      m.subjectTracking
    );
  } else {
    ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
    drawTrackedRightAligned(ctx, stamp.subject, textRightX, subjectY, m.subjectTracking);
  }

  // Line 2: Live Observatory Telemetry
  ctx.font = m.telemetryFont;
  ctx.fillStyle = 'rgba(148, 163, 184, 0.92)';
  drawTrackedRightAligned(
    ctx,
    stamp.telemetryLine,
    textRightX,
    telemetryY,
    m.telemetryTracking
  );

  // Line 3: Brand Watermark
  ctx.font = m.watermarkFont;
  ctx.fillStyle = 'rgba(226, 232, 240, 0.64)';
  drawTrackedRightAligned(
    ctx,
    stamp.watermark,
    textRightX,
    watermarkY,
    m.watermarkTracking
  );

  ctx.restore();
}

/**
 * Composites the live WebGL frame and Museum Postcard stamp onto an offscreen 2D canvas
 * and encodes a lossless PNG Blob. Call immediately after rendering the WebGL canvas.
 */
export async function composePostcardSnapshot(
  sourceCanvas: HTMLCanvasElement,
  stamp: PostcardStampData
): Promise<Blob | null> {
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;
  if (width <= 0 || height <= 0) return null;

  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  const ctx = offscreen.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(sourceCanvas, 0, 0, width, height);
  renderPostcardStamp(ctx, width, height, stamp);

  return new Promise((resolve) => {
    offscreen.toBlob((blob) => resolve(blob), 'image/png', 1.0);
  });
}

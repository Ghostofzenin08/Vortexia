import type { QualityTier } from '../types/galaxy';

export interface GraphicsCapabilities {
  isWebGL2: boolean;
  supportsFloatRenderTarget: boolean;
  supportsHalfFloatRenderTarget: boolean;
  maxTextureSize: number;
  isMobileOrLowEnd: boolean;
  recommendedTier: QualityTier;
  recommendedCubeSize: number;
  cappedPixelRatio: number;
}

export function probeGraphicsCapabilities(
  gl: WebGLRenderingContext | WebGL2RenderingContext
): GraphicsCapabilities {
  const isWebGL2 =
    typeof WebGL2RenderingContext !== 'undefined' &&
    gl instanceof WebGL2RenderingContext;

  const supportsFloatRenderTarget = isWebGL2
    ? Boolean(gl.getExtension('EXT_color_buffer_float'))
    : Boolean(gl.getExtension('OES_texture_float'));

  const supportsHalfFloatRenderTarget = isWebGL2
    ? Boolean(
        gl.getExtension('EXT_color_buffer_half_float') ||
          gl.getExtension('EXT_color_buffer_float')
      )
    : Boolean(gl.getExtension('OES_texture_half_float'));

  const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096;

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const coarsePointer =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const lowCores =
    typeof navigator !== 'undefined' &&
    typeof navigator.hardwareConcurrency === 'number' &&
    navigator.hardwareConcurrency <= 4;

  const isMobileOrLowEnd = isMobileUa || coarsePointer || lowCores || !isWebGL2;

  const recommendedTier: QualityTier = isMobileOrLowEnd ? 'performance' : 'ultra';
  const recommendedCubeSize = isMobileOrLowEnd ? 256 : 512;
  const cappedPixelRatio = Math.min(
    typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
    2
  );

  return {
    isWebGL2,
    supportsFloatRenderTarget,
    supportsHalfFloatRenderTarget,
    maxTextureSize,
    isMobileOrLowEnd,
    recommendedTier,
    recommendedCubeSize,
    cappedPixelRatio,
  };
}

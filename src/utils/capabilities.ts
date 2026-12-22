import type { QualityTier } from '../types/galaxy';

export interface GraphicsCapabilities {
  isWebGL2: boolean;
  supportsFloatRenderTarget: boolean;
  supportsHalfFloatRenderTarget: boolean;
  supportsVertexTextures: boolean;
  maxTextureSize: number;
  isMobileDevice: boolean;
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
  const maxVertexTextures = Number(gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS)) || 0;
  const supportsVertexTextures = maxVertexTextures > 0;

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

  const debugRendererExt = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererStr = debugRendererExt
    ? String(gl.getParameter(debugRendererExt.UNMASKED_RENDERER_WEBGL) || '')
    : '';
  const isDiscreteGpu = /NVIDIA|RTX|GTX|Radeon RX|Radeon Pro|Quadro|Arc A/i.test(rendererStr);
  const isIntegratedOrSoftware =
    /Intel|UHD|Iris|HD Graphics|Vega|Radeon\(TM\)|SwiftShader|llvmpipe|Software|Microsoft Basic|Adreno|Mali|PowerVR/i.test(
      rendererStr
    );

  const isMobileDevice = isMobileUa || coarsePointer;
  const isMobileOrLowEnd =
    isMobileDevice ||
    lowCores ||
    !isWebGL2 ||
    (isIntegratedOrSoftware && !isDiscreteGpu);

  const recommendedTier: QualityTier = isMobileDevice
    ? 'eco'
    : isMobileOrLowEnd
      ? 'balanced'
      : 'ultra';
  const recommendedCubeSize = isMobileDevice ? 192 : isMobileOrLowEnd ? 256 : 512;
  // Cap DPR at 1.55 (desktop) / 1.35 (low-end) / 1.2 (mobile) to cut fragment fill while keeping stars crisp
  const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const cappedPixelRatio = Math.min(
    rawDpr,
    isMobileDevice ? 1.2 : isMobileOrLowEnd ? 1.35 : 1.55
  );

  return {
    isWebGL2,
    supportsFloatRenderTarget,
    supportsHalfFloatRenderTarget,
    supportsVertexTextures,
    maxTextureSize,
    isMobileDevice,
    isMobileOrLowEnd,
    recommendedTier,
    recommendedCubeSize,
    cappedPixelRatio,
  };
}

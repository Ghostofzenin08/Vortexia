import {
  computeAllCoreAccelerations,
  computeAllStarAccelerations,
  type GalaxyCoreState,
  type NBodySandboxState,
  type RogueBlackHole,
} from './nbodySolver';

interface VisualTopologyBuffers {
  starCount: number;
  colors: Float32Array;
  sizes: Float32Array;
  brightness: Float32Array;
  galaxyIndex: Uint8Array;
  particleKind: Float32Array;
}

interface QuantizedHistoryFrame {
  simTime: number;
  starCount: number;
  posScale: number;
  posQ: Int16Array;
  velScale: number;
  velQ: Int16Array;
  shockQ: Uint8Array;
  cores: GalaxyCoreState[];
  rogues: RogueBlackHole[];
  topology: VisualTopologyBuffers;
}

const INT16_MAX = 32767;

function quantizeFloat32(src: Float32Array): { data: Int16Array; scale: number } {
  let maxAbs = 0;
  for (let i = 0; i < src.length; i++) {
    const a = Math.abs(src[i]!);
    if (a > maxAbs) maxAbs = a;
  }
  const scale = maxAbs > 1e-6 ? maxAbs / INT16_MAX : 1.0;
  const invScale = 1.0 / scale;
  const out = new Int16Array(src.length);
  for (let i = 0; i < src.length; i++) {
    const q = Math.round(src[i]! * invScale);
    out[i] = q > INT16_MAX ? INT16_MAX : q < -INT16_MAX ? -INT16_MAX : q;
  }
  return { data: out, scale };
}

function quantizeUnitFloat(src: Float32Array): Uint8Array {
  const out = new Uint8Array(src.length);
  for (let i = 0; i < src.length; i++) {
    const v = src[i]!;
    out[i] = v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
  }
  return out;
}

function cloneCores(cores: GalaxyCoreState[]): GalaxyCoreState[] {
  return cores.map((c) => ({
    ...c,
    potential: { ...c.potential },
  }));
}

function cloneRogues(rogues: RogueBlackHole[]): RogueBlackHole[] {
  return rogues.map((r) => ({ ...r }));
}

function captureTopology(state: NBodySandboxState): VisualTopologyBuffers {
  return {
    starCount: state.starCount,
    colors: new Float32Array(state.colors),
    sizes: new Float32Array(state.sizes),
    brightness: new Float32Array(state.brightness),
    galaxyIndex: new Uint8Array(state.galaxyIndex),
    particleKind: new Float32Array(state.particleKind),
  };
}

/**
 * Bounded quantized checkpoint ring buffer for smooth, artifact-free N-body time
 * reversal (-2x .. 0x) and interactive timeline scrubbing even with non-reversible
 * Chandrasekhar dynamical friction, rogue black holes, and dynamically dropped galaxies.
 */
export class SandboxHistoryBuffer {
  private readonly maxFrames: number;
  private frames: QuantizedHistoryFrame[] = [];
  private activeTopology: VisualTopologyBuffers | null = null;
  private needsAccelerationSync = false;

  constructor(maxFrames = 140) {
    this.maxFrames = Math.max(16, maxFrames);
  }

  public reset(state: NBodySandboxState): void {
    this.frames = [];
    this.activeTopology = captureTopology(state);
    this.needsAccelerationSync = false;
    this.record(state, true);
  }

  public markTopologyChanged(state: NBodySandboxState): void {
    this.activeTopology = captureTopology(state);
    this.record(state, true);
  }

  public record(state: NBodySandboxState, force = false): void {
    const last = this.frames[this.frames.length - 1];
    if (!force && last && Math.abs(state.simTime - last.simTime) < 1e-4) {
      return;
    }

    if (!this.activeTopology || this.activeTopology.starCount !== state.starCount) {
      this.activeTopology = captureTopology(state);
    }

    const pos = quantizeFloat32(state.positions);
    const vel = quantizeFloat32(state.velocities);
    const shockQ = quantizeUnitFloat(state.shock);

    this.frames.push({
      simTime: state.simTime,
      starCount: state.starCount,
      posScale: pos.scale,
      posQ: pos.data,
      velScale: vel.scale,
      velQ: vel.data,
      shockQ,
      cores: cloneCores(state.cores),
      rogues: cloneRogues(state.rogues),
      topology: this.activeTopology,
    });

    if (this.frames.length > this.maxFrames) {
      this.frames.shift();
    }
  }

  public getTimeRange(): { minTime: number; maxTime: number; frameCount: number } {
    if (this.frames.length === 0) {
      return { minTime: 0, maxTime: 0, frameCount: 0 };
    }
    return {
      minTime: this.frames[0]!.simTime,
      maxTime: this.frames[this.frames.length - 1]!.simTime,
      frameCount: this.frames.length,
    };
  }

  /**
   * Truncates future timeline frames and resynchronizes Velocity-Verlet accelerations
   * when resuming forward simulation or injecting a new object after rewinding.
   */
  public prepareForwardResume(state: NBodySandboxState): void {
    if (!this.needsAccelerationSync) return;
    // Drop future checkpoints strictly ahead of the current playhead time
    while (
      this.frames.length > 1 &&
      this.frames[this.frames.length - 1]!.simTime > state.simTime + 1e-4
    ) {
      this.frames.pop();
    }
    computeAllCoreAccelerations(state.cores, state.dynamicalFriction);
    computeAllStarAccelerations(state);
    this.needsAccelerationSync = false;
    this.record(state, true);
  }

  /**
   * Smoothly interpolates or restores the simulation state to `targetTime` from
   * recorded checkpoints. Returns `topologyChanged = true` whenever scrubbing
   * crosses a dynamic galaxy-drop boundary (so GPU buffers can be remounted cleanly).
   */
  public restoreAtTime(
    targetTime: number,
    state: NBodySandboxState
  ): { topologyChanged: boolean; clampedTime: number } {
    if (this.frames.length === 0) {
      return { topologyChanged: false, clampedTime: state.simTime };
    }

    const first = this.frames[0]!;
    const last = this.frames[this.frames.length - 1]!;
    const clamped = Math.max(first.simTime, Math.min(last.simTime, targetTime));

    // Binary search for largest index lo such that frames[lo].simTime <= clamped
    let lo = 0;
    let hi = this.frames.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.frames[mid]!.simTime <= clamped) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }

    const a = this.frames[lo]!;
    const b = this.frames[Math.min(lo + 1, this.frames.length - 1)]!;
    const span = b.simTime - a.simTime;
    const canInterpolate =
      a !== b &&
      span > 1e-5 &&
      a.starCount === b.starCount &&
      a.cores.length === b.cores.length;
    const alpha = canInterpolate ? Math.max(0, Math.min(1, (clamped - a.simTime) / span)) : 0;

    const topologyChanged = state.starCount !== a.starCount || state.cores.length !== a.cores.length;
    if (topologyChanged) {
      state.starCount = a.starCount;
      state.positions = new Float32Array(a.starCount * 3);
      state.velocities = new Float32Array(a.starCount * 3);
      state.accelerations = new Float32Array(a.starCount * 3);
      state.colors = new Float32Array(a.topology.colors);
      state.sizes = new Float32Array(a.topology.sizes);
      state.brightness = new Float32Array(a.topology.brightness);
      state.galaxyIndex = new Uint8Array(a.topology.galaxyIndex);
      state.particleKind = new Float32Array(a.topology.particleKind);
      state.shock = new Float32Array(a.starCount);
      this.activeTopology = a.topology;
    }

    const posOut = state.positions;
    const velOut = state.velocities;
    const shockOut = state.shock;
    const len = a.starCount * 3;
    if (alpha > 0 && canInterpolate) {
      const omA = 1 - alpha;
      const pSa = a.posScale * omA;
      const pSb = b.posScale * alpha;
      const vSa = a.velScale * omA;
      const vSb = b.velScale * alpha;
      for (let i = 0; i < len; i++) {
        posOut[i] = a.posQ[i]! * pSa + b.posQ[i]! * pSb;
        velOut[i] = a.velQ[i]! * vSa + b.velQ[i]! * vSb;
      }
      const sA = omA / 255;
      const sB = alpha / 255;
      for (let i = 0; i < a.starCount; i++) {
        shockOut[i] = a.shockQ[i]! * sA + b.shockQ[i]! * sB;
      }

      state.cores = a.cores.map((ca, idx) => {
        const cb = b.cores[idx]!;
        return {
          ...ca,
          x: ca.x * omA + cb.x * alpha,
          y: ca.y * omA + cb.y * alpha,
          z: ca.z * omA + cb.z * alpha,
          vx: ca.vx * omA + cb.vx * alpha,
          vy: ca.vy * omA + cb.vy * alpha,
          vz: ca.vz * omA + cb.vz * alpha,
          potential: { ...ca.potential },
        };
      });

      const bById = new Map<number, RogueBlackHole>();
      for (const rb of b.rogues) bById.set(rb.id, rb);
      state.rogues = a.rogues.map((ra) => {
        const rb = bById.get(ra.id);
        if (!rb) return { ...ra };
        return {
          ...ra,
          x: ra.x * omA + rb.x * alpha,
          y: ra.y * omA + rb.y * alpha,
          z: ra.z * omA + rb.z * alpha,
          vx: ra.vx * omA + rb.vx * alpha,
          vy: ra.vy * omA + rb.vy * alpha,
          vz: ra.vz * omA + rb.vz * alpha,
        };
      });
    } else {
      const pSa = a.posScale;
      const vSa = a.velScale;
      for (let i = 0; i < len; i++) {
        posOut[i] = a.posQ[i]! * pSa;
        velOut[i] = a.velQ[i]! * vSa;
      }
      for (let i = 0; i < a.starCount; i++) {
        shockOut[i] = a.shockQ[i]! / 255;
      }
      state.cores = cloneCores(a.cores);
      state.rogues = cloneRogues(a.rogues);
    }

    state.simTime = clamped;
    this.needsAccelerationSync = true;
    return { topologyChanged, clampedTime: clamped };
  }
}

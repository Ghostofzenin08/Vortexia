/// <reference lib="webworker" />

import {
  createMergerSandbox,
  getBarycenter,
  spawnCustomGalaxy,
  spawnRogueBody,
  stepVelocityVerlet,
  updateSandboxDarkMatter,
  type MergerScenarioId,
  type NBodySandboxState,
} from '../physics/nbodySolver';
import { SandboxHistoryBuffer } from '../physics/sandboxHistory';
import type { RogueBodyKind } from '../types/galaxy';

export interface SandboxCoreRenderSnapshot {
  id: number;
  x: number;
  y: number;
  z: number;
  massScale: number;
  tiltX: number;
  tiltZ: number;
}

export interface SandboxRogueRenderSnapshot {
  x: number;
  y: number;
  z: number;
  mass: number;
  kind: RogueBodyKind;
}

export type WorkerInboundMessage =
  | {
      type: 'init';
      scenario: MergerScenarioId;
      starCount: number;
      darkMatterHalo: number;
      blackHoleMass: number;
      seed: number;
      maxHistoryFrames?: number;
    }
  | {
      type: 'step';
      steps: number;
      dt: number;
      buffer?: Float32Array;
    }
  | {
      type: 'rewind';
      targetTime: number;
      buffer?: Float32Array;
    }
  | {
      type: 'setParams';
      darkMatterHalo: number;
      blackHoleMass: number;
    }
  | {
      type: 'spawnRogue';
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      vz: number;
      mass: number;
      kind: RogueBodyKind;
    }
  | {
      type: 'spawnGalaxy';
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      vz: number;
      blackHoleMass: number;
      seed: number;
    };

export type WorkerOutboundMessage =
  | {
      type: 'initialized';
      starCount: number;
      /** Packed interleaved [x, y, z, shock] buffer (4 floats/particle, single transfer) */
      posShock: Float32Array;
      colors: Float32Array;
      sizes: Float32Array;
      brightness: Float32Array;
      particleKind: Float32Array;
      cores: SandboxCoreRenderSnapshot[];
      rogues: SandboxRogueRenderSnapshot[];
      barycenter: [number, number, number];
      simTime: number;
      historyMinTime: number;
      historyMaxTime: number;
    }
  | {
      type: 'rebuild';
      starCount: number;
      posShock: Float32Array;
      colors: Float32Array;
      sizes: Float32Array;
      brightness: Float32Array;
      particleKind: Float32Array;
      cores: SandboxCoreRenderSnapshot[];
      rogues: SandboxRogueRenderSnapshot[];
      barycenter: [number, number, number];
      simTime: number;
      historyMinTime: number;
      historyMaxTime: number;
      galaxySpawned?: boolean;
    }
  | {
      type: 'frame';
      posShock: Float32Array;
      cores: SandboxCoreRenderSnapshot[];
      rogues: SandboxRogueRenderSnapshot[];
      barycenter: [number, number, number];
      simTime: number;
      historyMinTime: number;
      historyMaxTime: number;
    };

let state: NBodySandboxState | null = null;
let history: SandboxHistoryBuffer | null = null;
let sparePosShockBuffer: Float32Array | null = null;
let stepsSinceRecord = 0;

const RECORD_EVERY_STEPS = 4;

function packPosShock(s: NBodySandboxState, dst: Float32Array): void {
  const pos = s.positions;
  const shock = s.shock;
  const count = s.starCount;
  for (let i = 0; i < count; i++) {
    const o3 = i * 3;
    const o4 = i * 4;
    dst[o4] = pos[o3]!;
    dst[o4 + 1] = pos[o3 + 1]!;
    dst[o4 + 2] = pos[o3 + 2]!;
    dst[o4 + 3] = shock[i]!;
  }
}

function serializeCores(s: NBodySandboxState): SandboxCoreRenderSnapshot[] {
  return s.cores.map((c) => ({
    id: c.id,
    x: c.x,
    y: c.y,
    z: c.z,
    massScale: c.massScale,
    tiltX: c.tiltX,
    tiltZ: c.tiltZ,
  }));
}

function serializeRogues(s: NBodySandboxState): SandboxRogueRenderSnapshot[] {
  return s.rogues.map((r) => ({
    x: r.x,
    y: r.y,
    z: r.z,
    mass: r.mass,
    kind: r.kind,
  }));
}

function postFullBuffers(
  type: 'initialized' | 'rebuild',
  s: NBodySandboxState,
  galaxySpawned?: boolean
): void {
  const posShockCopy = new Float32Array(s.starCount * 4);
  packPosShock(s, posShockCopy);
  const colCopy = new Float32Array(s.colors);
  const sizeCopy = new Float32Array(s.sizes);
  const brightCopy = new Float32Array(s.brightness);
  const kindCopy = new Float32Array(s.particleKind);
  sparePosShockBuffer = new Float32Array(s.starCount * 4);

  const range = history?.getTimeRange() ?? { minTime: s.simTime, maxTime: s.simTime };
  const out: WorkerOutboundMessage =
    type === 'initialized'
      ? {
          type: 'initialized',
          starCount: s.starCount,
          posShock: posShockCopy,
          colors: colCopy,
          sizes: sizeCopy,
          brightness: brightCopy,
          particleKind: kindCopy,
          cores: serializeCores(s),
          rogues: serializeRogues(s),
          barycenter: getBarycenter(s),
          simTime: s.simTime,
          historyMinTime: range.minTime,
          historyMaxTime: range.maxTime,
        }
      : {
          type: 'rebuild',
          starCount: s.starCount,
          posShock: posShockCopy,
          colors: colCopy,
          sizes: sizeCopy,
          brightness: brightCopy,
          particleKind: kindCopy,
          cores: serializeCores(s),
          rogues: serializeRogues(s),
          barycenter: getBarycenter(s),
          simTime: s.simTime,
          historyMinTime: range.minTime,
          historyMaxTime: range.maxTime,
          galaxySpawned,
        };

  self.postMessage(out, [
    posShockCopy.buffer,
    colCopy.buffer,
    sizeCopy.buffer,
    brightCopy.buffer,
    kindCopy.buffer,
  ]);
}

function postFrame(s: NBodySandboxState, incomingBuffer?: Float32Array): void {
  const expectedLen = s.starCount * 4;
  const outPosShock =
    incomingBuffer && incomingBuffer.length === expectedLen
      ? incomingBuffer
      : sparePosShockBuffer && sparePosShockBuffer.length === expectedLen
        ? sparePosShockBuffer
        : new Float32Array(expectedLen);

  if (outPosShock === sparePosShockBuffer) {
    sparePosShockBuffer = null;
  }

  packPosShock(s, outPosShock);
  const range = history?.getTimeRange() ?? { minTime: s.simTime, maxTime: s.simTime };

  const out: WorkerOutboundMessage = {
    type: 'frame',
    posShock: outPosShock,
    cores: serializeCores(s),
    rogues: serializeRogues(s),
    barycenter: getBarycenter(s),
    simTime: s.simTime,
    historyMinTime: range.minTime,
    historyMaxTime: range.maxTime,
  };

  self.postMessage(out, [outPosShock.buffer]);
}

self.onmessage = (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data;

  if (msg.type === 'init') {
    state = createMergerSandbox({
      scenario: msg.scenario,
      starCount: msg.starCount,
      darkMatterHalo: msg.darkMatterHalo,
      blackHoleMass: msg.blackHoleMass,
      seed: msg.seed,
    });
    history = new SandboxHistoryBuffer(msg.maxHistoryFrames ?? 140);
    history.reset(state);
    stepsSinceRecord = 0;

    postFullBuffers('initialized', state);
    return;
  }

  if (!state || !history) return;

  if (msg.type === 'setParams') {
    updateSandboxDarkMatter(state, msg.darkMatterHalo, msg.blackHoleMass);
    return;
  }

  if (msg.type === 'spawnRogue') {
    history.prepareForwardResume(state);
    spawnRogueBody(state, {
      x: msg.x,
      y: msg.y,
      z: msg.z,
      vx: msg.vx,
      vy: msg.vy,
      vz: msg.vz,
      mass: msg.mass,
      kind: msg.kind,
    });
    history.record(state, true);
    postFrame(state);
    return;
  }

  if (msg.type === 'spawnGalaxy') {
    history.prepareForwardResume(state);
    const added = spawnCustomGalaxy(state, {
      x: msg.x,
      y: msg.y,
      z: msg.z,
      vx: msg.vx,
      vy: msg.vy,
      vz: msg.vz,
      blackHoleMass: msg.blackHoleMass,
      seed: msg.seed,
    });
    if (!added) {
      postFrame(state);
      return;
    }
    history.markTopologyChanged(state);
    postFullBuffers('rebuild', state, true);
    return;
  }

  if (msg.type === 'rewind') {
    const res = history.restoreAtTime(msg.targetTime, state);
    if (res.topologyChanged) {
      postFullBuffers('rebuild', state, false);
    } else {
      postFrame(state, msg.buffer);
    }
    return;
  }

  if (msg.type === 'step') {
    history.prepareForwardResume(state);
    const steps = Math.max(1, Math.min(msg.steps, 10));
    for (let i = 0; i < steps; i++) {
      stepVelocityVerlet(state, msg.dt);
      stepsSinceRecord++;
      if (stepsSinceRecord >= RECORD_EVERY_STEPS) {
        stepsSinceRecord = 0;
        history.record(state);
      }
    }
    postFrame(state, msg.buffer);
  }
};

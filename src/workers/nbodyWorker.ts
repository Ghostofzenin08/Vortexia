/// <reference lib="webworker" />

import {
  createMergerSandbox,
  getBarycenter,
  spawnRogueBlackHole,
  stepVelocityVerlet,
  updateSandboxDarkMatter,
  type MergerScenarioId,
  type NBodySandboxState,
} from '../physics/nbodySolver';

export type WorkerInboundMessage =
  | {
      type: 'init';
      scenario: MergerScenarioId;
      starCount: number;
      darkMatterHalo: number;
      blackHoleMass: number;
      seed: number;
    }
  | {
      type: 'step';
      steps: number;
      dt: number;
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
    };

export type WorkerOutboundMessage =
  | {
      type: 'initialized';
      starCount: number;
      positions: Float32Array;
      colors: Float32Array;
      sizes: Float32Array;
      brightness: Float32Array;
      particleKind: Float32Array;
      cores: [number, number, number, number, number, number];
      barycenter: [number, number, number];
      simTime: number;
    }
  | {
      type: 'frame';
      positions: Float32Array;
      cores: [number, number, number, number, number, number];
      barycenter: [number, number, number];
      rogues: Array<{ x: number; y: number; z: number; mass: number }>;
      simTime: number;
    };

let state: NBodySandboxState | null = null;
let sparePosBuffer: Float32Array | null = null;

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

    const posCopy = new Float32Array(state.positions);
    const colCopy = new Float32Array(state.colors);
    const sizeCopy = new Float32Array(state.sizes);
    const brightCopy = new Float32Array(state.brightness);
    const kindCopy = new Float32Array(state.particleKind);
    sparePosBuffer = new Float32Array(state.positions.length);

    const c0 = state.cores[0];
    const c1 = state.cores[1];
    const out: WorkerOutboundMessage = {
      type: 'initialized',
      starCount: state.starCount,
      positions: posCopy,
      colors: colCopy,
      sizes: sizeCopy,
      brightness: brightCopy,
      particleKind: kindCopy,
      cores: [c0.x, c0.y, c0.z, c1.x, c1.y, c1.z],
      barycenter: getBarycenter(state),
      simTime: state.simTime,
    };

    self.postMessage(out, [
      posCopy.buffer,
      colCopy.buffer,
      sizeCopy.buffer,
      brightCopy.buffer,
      kindCopy.buffer,
    ]);
    return;
  }

  if (!state) return;

  if (msg.type === 'setParams') {
    updateSandboxDarkMatter(state, msg.darkMatterHalo, msg.blackHoleMass);
    return;
  }

  if (msg.type === 'spawnRogue') {
    spawnRogueBlackHole(
      state,
      msg.x,
      msg.y,
      msg.z,
      msg.vx,
      msg.vy,
      msg.vz,
      msg.mass
    );
    return;
  }

  if (msg.type === 'step') {
    const steps = Math.max(1, Math.min(msg.steps, 6));
    for (let i = 0; i < steps; i++) {
      stepVelocityVerlet(state, msg.dt);
    }

    const outPos =
      msg.buffer && msg.buffer.length === state.positions.length
        ? msg.buffer
        : sparePosBuffer && sparePosBuffer.length === state.positions.length
          ? sparePosBuffer
          : new Float32Array(state.positions.length);

    if (outPos === sparePosBuffer) {
      sparePosBuffer = null;
    }

    outPos.set(state.positions);
    const c0 = state.cores[0];
    const c1 = state.cores[1];

    const out: WorkerOutboundMessage = {
      type: 'frame',
      positions: outPos,
      cores: [c0.x, c0.y, c0.z, c1.x, c1.y, c1.z],
      barycenter: getBarycenter(state),
      rogues: state.rogues.map((r) => ({ x: r.x, y: r.y, z: r.z, mass: r.mass })),
      simTime: state.simTime,
    };

    self.postMessage(out, [outPos.buffer]);
  }
};

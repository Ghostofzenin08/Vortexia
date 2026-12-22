/// <reference lib="webworker" />

import {
  generateGalaxyData,
  type GeneratedGalaxyData,
} from '../physics/galaxyGenerator';
import type { GalaxyConfig } from '../types/galaxy';

export interface GalaxyWorkerRequest {
  type: 'generate';
  requestId: number;
  config: GalaxyConfig;
}

export interface GalaxyWorkerResponse {
  type: 'generated';
  requestId: number;
  data: GeneratedGalaxyData;
}

function collectTransferBuffers(data: GeneratedGalaxyData): ArrayBuffer[] {
  const seen = new Set<ArrayBuffer>();
  const addGroup = (obj: Record<string, unknown>) => {
    for (const val of Object.values(obj)) {
      if (
        val instanceof Float32Array &&
        val.buffer instanceof ArrayBuffer &&
        val.buffer.byteLength > 0
      ) {
        seen.add(val.buffer);
      }
    }
  };
  addGroup(data.stars as unknown as Record<string, unknown>);
  addGroup(data.nebulae as unknown as Record<string, unknown>);
  addGroup(data.dust as unknown as Record<string, unknown>);
  addGroup(data.background as unknown as Record<string, unknown>);
  addGroup(data.distantGalaxies as unknown as Record<string, unknown>);
  return Array.from(seen);
}

self.onmessage = (event: MessageEvent<GalaxyWorkerRequest>) => {
  const msg = event.data;
  if (msg.type !== 'generate') return;

  const data = generateGalaxyData(msg.config);
  const transferables = collectTransferBuffers(data);
  const out: GalaxyWorkerResponse = {
    type: 'generated',
    requestId: msg.requestId,
    data,
  };
  self.postMessage(out, transferables);
};

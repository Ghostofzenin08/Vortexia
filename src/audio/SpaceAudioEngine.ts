import type { SimTelemetry } from '../types/galaxy';

export interface LigoSignalMetrics {
  frequencyHz: number;
  strainNormalized: number; // [0..1]
  phaseLabel: string;
}

/**
 * Maps current Binary Black Hole telemetry into audible & visual LIGO chirp parameters:
 *   f_GW(t) = 2 * f_orb(t) ~ sep(t)^(-3/2) sweeping 45 Hz -> 310 Hz at horizon contact,
 *   followed by an exponentially damped quasi-normal mode ringdown.
 */
export function computeLigoSignalState(telemetry: SimTelemetry): LigoSignalMetrics {
  const chirp = Math.max(1.0, telemetry.gwChirpFactor || 1.0);
  const phase = telemetry.bhMergerPhase;

  if (phase === 'coalescence') {
    const t = Math.min(1, Math.max(0, (chirp - 5.0) / 1.8));
    return {
      frequencyHz: Math.round(215 + t * 95), // 215 Hz -> 310 Hz peak chirp
      strainNormalized: 0.78 + 0.22 * t,
      phaseLabel: 'CHIRP PEAK',
    };
  }

  if (phase === 'ringdown') {
    const env = Math.min(1, Math.max(0, (chirp - 1.0) / 5.8));
    return {
      frequencyHz: Math.round(62 + 195 * Math.pow(env, 0.75)),
      strainNormalized: 0.14 + 0.82 * env,
      phaseLabel: env > 0.25 ? 'QNM RINGDOWN' : 'REMNANT HUM',
    };
  }

  // Inspiral: sweep smoothly 45 Hz -> 215 Hz as separation decays
  const sep = Math.max(0.95, telemetry.bhSeparationRs || 4.5);
  const inspiralT = Math.min(1, Math.max(0, (4.5 - sep) / 3.2));
  const keplerScale = Math.pow(4.5 / sep, 1.32);
  const frequencyHz = Math.min(215, Math.max(45, Math.round(45 * keplerScale)));
  const strainNormalized = Math.min(0.78, 0.16 + 0.60 * Math.pow(inspiralT, 1.35));
  return {
    frequencyHz,
    strainNormalized,
    phaseLabel: 'INSPIRAL',
  };
}

/**
 * Procedural Web Audio API synthesizer generating:
 *   - Real-time LIGO gravitational-wave chirp synced to Binary BH coalescence
 *   - Sub-bass spacetime drone near Vortexia A*, tidal tension in TDE,
 *     void silence/wind, and resonant traversal sweep for Morris–Thorne portals.
 */
export class SpaceAudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = false;
  private paused = false;

  private masterGain: GainNode | null = null;
  private droneOsc: OscillatorNode | null = null;
  private fifthOsc: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;
  private fifthGain: GainNode | null = null;

  private chirpOsc: OscillatorNode | null = null;
  private chirpHarmOsc: OscillatorNode | null = null;
  private chirpSubOsc: OscillatorNode | null = null;
  private chirpGain: GainNode | null = null;
  private chirpHarmGain: GainNode | null = null;
  private chirpSubGain: GainNode | null = null;
  private chirpSubFilter: BiquadFilterNode | null = null;

  private noiseFilter: BiquadFilterNode | null = null;
  private noiseGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Synthesized radio-pulsar voice (lookahead ticks <= 38 Hz + continuous AM buzz > 38 Hz)
  private nextPulsarTickTime = 0;
  private pulsarTickCounter = 0;
  private pulsarBuzzGain: GainNode | null = null;
  private pulsarLfoOsc: OscillatorNode | null = null;
  private pulsarLfoGain: GainNode | null = null;
  private pulsarBuzzFilter: BiquadFilterNode | null = null;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return Boolean(
      window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
    );
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.nextPulsarTickTime = 0;
    }
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = this.enabled && !paused ? 0.55 : 0.0;
    this.masterGain.gain.setTargetAtTime(target, now, 0.08);
    if (paused) {
      this.pulsarBuzzGain?.gain.setTargetAtTime(0.0, now, 0.03);
      this.pulsarLfoGain?.gain.setTargetAtTime(0.0, now, 0.03);
    }
  }

  public async setEnabled(enable: boolean): Promise<boolean> {
    if (!this.isSupported()) {
      this.enabled = false;
      return false;
    }

    if (enable) {
      this.ensureGraph();
      if (!this.ctx || !this.masterGain) return false;
      if (this.ctx.state === 'suspended') {
        try {
          await this.ctx.resume();
        } catch {
          this.enabled = false;
          return false;
        }
      }
      this.enabled = true;
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(this.paused ? 0.0 : 0.55, now, 0.12);
      return true;
    }

    this.enabled = false;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.06);
    }
    return false;
  }

  public update(telemetry: SimTelemetry): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const active = !this.paused;
    this.masterGain.gain.setTargetAtTime(active ? 0.55 : 0.0, now, 0.08);
    if (!active) return;

    const isReversing = (telemetry.timeScale ?? 1) < 0;

    // Default silence on chirp channels unless in Binary BH
    let chirpAmp = 0.0;
    let chirpFreq = 55;
    let chirpSubFreq = 52;
    let chirpSubAmp = 0.0;
    let droneFreq = 52;
    let droneAmp = 0.08;
    let fifthFreq = 78;
    let fifthAmp = 0.02;
    let windFreq = 260;
    let windAmp = 0.015;
    let pulsarActive = false;
    let pulsarHz = 11.2;
    let pulsarPower = 0.0;

    if (telemetry.mode === 'cosmos') {
      if (telemetry.cosmosScenario === 'bh-merger') {
        const ligo = computeLigoSignalState(telemetry);
        chirpFreq = ligo.frequencyHz;
        chirpAmp = 0.08 + 0.24 * ligo.strainNormalized;

        // Couple quadrupole strain h_+ directly to 40-90 Hz low-pass sub-bass, settling to ~69 Hz hum at ringdown
        if (telemetry.bhMergerPhase === 'ringdown') {
          const ringNorm = Math.min(1, Math.max(0, (ligo.strainNormalized - 0.14) / 0.82));
          chirpSubFreq = 69 + ringNorm * 21;
          chirpSubAmp = 0.08 + 0.28 * ringNorm;
        } else {
          chirpSubFreq = 40 + ligo.strainNormalized * 50;
          chirpSubAmp = 0.06 + 0.34 * ligo.strainNormalized;
        }

        droneFreq = Math.max(38, chirpSubFreq * 0.78);
        droneAmp = 0.09;
        fifthAmp = 0.01;
        windFreq = 180 + chirpFreq * 0.9;
        windAmp = 0.02 + 0.04 * ligo.strainNormalized;
      } else if (telemetry.cosmosScenario === 'tde') {
        const stretch = Math.min(1, Math.max(0, (telemetry.tdeStretchRatio - 1) / 36));
        const isFlare = telemetry.tdePhase === 'accretion-flare';
        droneFreq = 54 + stretch * 68;
        droneAmp = 0.11 + (isFlare ? 0.07 : 0.03 * stretch);
        fifthFreq = droneFreq * 1.5;
        fifthAmp = isFlare ? 0.065 : 0.025 * stretch;
        windFreq = 320 + stretch * 640;
        windAmp = 0.025 + 0.04 * stretch;
      } else if (telemetry.cosmosScenario === 'wormhole') {
        const isB = telemetry.wormholeSide < 0;
        droneFreq = isB ? 73.4 : 65.4;
        fifthFreq = isB ? 110.0 : 98.0;
        droneAmp = 0.095;
        fifthAmp = 0.055;
        windFreq = isB ? 480 : 340;
        windAmp = 0.028;
      } else if (telemetry.cosmosScenario === 'cosmic-void') {
        droneFreq = 44;
        fifthFreq = 66;
        droneAmp = telemetry.voidInside ? 0.045 : 0.08;
        fifthAmp = telemetry.voidInside ? 0.012 : 0.024;
        windFreq = telemetry.voidInside ? 170 : 250;
        windAmp = telemetry.voidInside ? 0.008 : 0.018;
      } else if (telemetry.cosmosScenario === 'supernova') {
        const phase = telemetry.supernovaPhase;
        pulsarPower = Math.min(1, Math.max(0, telemetry.supernovaPulsarPower || 0));
        pulsarHz = Math.min(120, Math.max(0.5, telemetry.supernovaPulsarHz || 11.2));

        if (phase === 'red-supergiant') {
          // Deep simmering convective plasma sub-rumble
          droneFreq = 46;
          fifthFreq = 69;
          droneAmp = 0.115;
          fifthAmp = 0.024;
          windFreq = 290;
          windAmp = 0.038;
        } else if (phase === 'core-collapse') {
          droneFreq = 64;
          fifthFreq = 96;
          droneAmp = 0.14;
          fifthAmp = 0.045;
          windFreq = 780;
          windAmp = 0.055;
        } else {
          // Glowing Crab Nebula synchrotron hum + real synthesized radio-pulsar signal
          droneFreq = 54;
          fifthFreq = 81;
          droneAmp = 0.075;
          fifthAmp = 0.038 + pulsarPower * 0.022;
          windFreq = 420 + pulsarPower * 220;
          windAmp = 0.022 + pulsarPower * 0.016;
          pulsarActive = pulsarPower > 0.05;
        }
      } else if (telemetry.cosmosScenario === 'scale-dive') {
        // Continuous harmonic pitch sweep across 19.5 orders of magnitude (100 Mpc -> 100 km / Sgr A*)
        const p = Math.min(1, Math.max(0, telemetry.scaleDiveProgress || 0));
        if (telemetry.scaleDiveTarget === 'sgr-a' && p > 0.65) {
          const plunge = (p - 0.65) / 0.35;
          droneFreq = 56 - plunge * 16; // Deepening gravitational sub-bass near Sgr A* horizon
          fifthFreq = droneFreq * 1.498;
          droneAmp = 0.09 + plunge * 0.10;
          fifthAmp = 0.03 + plunge * 0.025;
          windFreq = 260 + plunge * 380;
          windAmp = 0.02 + plunge * 0.038;
        } else {
          droneFreq = 40 + p * 44; // Vast 40 Hz Cosmic Web -> warm 84 Hz Earth orbital shimmer
          fifthFreq = droneFreq * 1.5;
          droneAmp = 0.075 + Math.sin(p * Math.PI) * 0.035;
          fifthAmp = 0.024 + p * 0.038;
          windFreq = 190 + p * 360;
          windAmp = 0.016 + Math.sin(p * Math.PI) * 0.022;
        }
      } else if (telemetry.cosmosScenario === 'multiverse') {
        // Serene 5D M-Theory hyperspace hum + subtle crystalline fifths
        const between = telemetry.multiverseEvent === 'between-branes';
        const colliding = telemetry.multiverseEvent === 'colliding';
        const basePitch = colliding ? 46.0 : between ? 54.0 : 58.3;
        droneFreq = basePitch;
        fifthFreq = basePitch * 1.498;
        droneAmp = colliding ? 0.14 : between ? 0.082 : 0.062;
        fifthAmp = between ? 0.056 : 0.038;
        windFreq = colliding ? 210 : between ? 360 : 290;
        windAmp = colliding ? 0.045 : 0.016;
      }
    } else if (telemetry.mode === 'merger') {
      const sepKpc = Math.max(1.5, telemetry.coreSeparationKpc || 20);
      const proximity = Math.min(1, Math.max(0, (24 - sepKpc) / 22));
      droneFreq = 48 + proximity * 24;
      droneAmp = 0.08 + proximity * 0.09;
      fifthFreq = droneFreq * 1.498;
      fifthAmp = 0.02 + proximity * 0.035;
      windFreq = 220 + proximity * 320;
      windAmp = 0.015 + proximity * 0.03;
    } else {
      // Observatory: deep gravitational sub-bass near Vortexia A*
      const distKpc = Math.max(2.0, telemetry.cameraDistanceKpc || 40);
      const coreNear = Math.min(1, Math.max(0, (18 - distKpc) / 14));
      droneFreq = 46 + coreNear * 22;
      droneAmp = 0.065 + coreNear * 0.14;
      fifthFreq = droneFreq * 1.5;
      fifthAmp = 0.018 + coreNear * 0.03;
      windFreq = 200 + coreNear * 460;
      windAmp = 0.012 + coreNear * 0.045;
    }

    if (isReversing) {
      // Softly pitch-drop ambient drone and mute forward-only ticks/chirp peaks while rewinding
      droneFreq *= 0.84;
      fifthFreq *= 0.84;
      chirpAmp *= 0.35;
      pulsarActive = false;
    }

    this.chirpOsc?.frequency.setTargetAtTime(chirpFreq, now, 0.04);
    this.chirpHarmOsc?.frequency.setTargetAtTime(chirpFreq * 2.0, now, 0.04);
    this.chirpSubOsc?.frequency.setTargetAtTime(chirpSubFreq, now, 0.04);
    this.chirpSubFilter?.frequency.setTargetAtTime(85 + chirpSubFreq * 0.75, now, 0.05);

    this.chirpGain?.gain.setTargetAtTime(chirpAmp, now, 0.05);
    this.chirpHarmGain?.gain.setTargetAtTime(chirpAmp * 0.28, now, 0.05);
    this.chirpSubGain?.gain.setTargetAtTime(chirpSubAmp, now, 0.05);

    this.droneOsc?.frequency.setTargetAtTime(droneFreq, now, 0.08);
    this.fifthOsc?.frequency.setTargetAtTime(fifthFreq, now, 0.08);
    this.droneGain?.gain.setTargetAtTime(droneAmp, now, 0.08);
    this.fifthGain?.gain.setTargetAtTime(fifthAmp, now, 0.08);

    this.noiseFilter?.frequency.setTargetAtTime(windFreq, now, 0.1);
    this.noiseGain?.gain.setTargetAtTime(windAmp, now, 0.1);

    this.updatePulsarRadioAudio(now, pulsarActive, pulsarHz, pulsarPower);
  }

  private updatePulsarRadioAudio(
    now: number,
    active: boolean,
    pulsarHz: number,
    power: number
  ): void {
    if (!this.ctx || !this.masterGain || !active || this.paused) {
      this.nextPulsarTickTime = 0;
      this.pulsarBuzzGain?.gain.setTargetAtTime(0.0, now, 0.05);
      this.pulsarLfoGain?.gain.setTargetAtTime(0.0, now, 0.04);
      return;
    }

    // Above 38 Hz (millisecond pulsar regime), crossfade smoothly to continuous AM radio buzz
    if (pulsarHz > 38) {
      this.nextPulsarTickTime = 0;
      const buzzAmp = 0.095 * power;
      this.pulsarLfoOsc?.frequency.setTargetAtTime(pulsarHz, now, 0.03);
      this.pulsarLfoGain?.gain.setTargetAtTime(buzzAmp * 0.72, now, 0.04);
      this.pulsarBuzzFilter?.frequency.setTargetAtTime(
        Math.min(1800, 680 + pulsarHz * 7.5),
        now,
        0.06
      );
      this.pulsarBuzzGain?.gain.setTargetAtTime(buzzAmp, now, 0.05);
      return;
    }

    this.pulsarBuzzGain?.gain.setTargetAtTime(0.0, now, 0.04);
    this.pulsarLfoGain?.gain.setTargetAtTime(0.0, now, 0.04);

    // Authentic Vela / Crab radio-telescope pulse train (0.5 Hz Magnetar -> 11.2 Hz Vela -> 30.2 Hz Crab)
    const periodSec = 1.0 / Math.max(0.4, pulsarHz);
    const lookaheadSec = 0.12;
    if (this.nextPulsarTickTime < now - 0.02 || this.nextPulsarTickTime > now + periodSec + 0.5) {
      this.nextPulsarTickTime = now + 0.012;
    }

    let scheduled = 0;
    while (this.nextPulsarTickTime < now + lookaheadSec && scheduled < 8) {
      this.scheduleRadioPulsarTick(this.nextPulsarTickTime, periodSec, power);
      this.nextPulsarTickTime += periodSec;
      scheduled++;
    }
  }

  private scheduleRadioPulsarTick(atTime: number, periodSec: number, power: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;

    const ctx = this.ctx;
    this.pulsarTickCounter = (this.pulsarTickCounter + 1) % 1024;
    // Realistic interstellar scintillation: subtle pulse-to-pulse amplitude variation
    const scint = 0.82 + 0.30 * Math.abs(Math.sin(this.pulsarTickCounter * 1.73 + 0.4));
    const pulseDur = Math.min(0.028, Math.max(0.011, periodSec * 0.22));
    const amp = Math.min(0.24, 0.17 * power * scint);

    // Band-limited cosmic radio static burst (Parkes / Jodrell Bank pulsar signature)
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const offset = ((this.pulsarTickCounter * 0.173) % 1.6);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1020 + (scint - 0.95) * 260, atTime);
    bp.Q.setValueAtTime(1.85, atTime);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0005, atTime);
    env.gain.linearRampToValueAtTime(amp, atTime + pulseDur * 0.22);
    env.gain.exponentialRampToValueAtTime(0.0005, atTime + pulseDur);

    src.connect(bp);
    bp.connect(env);
    env.connect(this.masterGain);
    src.start(atTime, offset, pulseDur + 0.008);

    // Subtle low-end magnetic kick for Magnetar / Vela rates (< 18 Hz)
    if (periodSec >= 0.055) {
      const thump = ctx.createOscillator();
      const thumpGain = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(165, atTime);
      thump.frequency.exponentialRampToValueAtTime(62, atTime + pulseDur * 1.15);
      thumpGain.gain.setValueAtTime(0.0005, atTime);
      thumpGain.gain.linearRampToValueAtTime(amp * 0.42, atTime + 0.003);
      thumpGain.gain.exponentialRampToValueAtTime(0.0005, atTime + pulseDur * 1.25);
      thump.connect(thumpGain);
      thumpGain.connect(this.masterGain);
      thump.start(atTime);
      thump.stop(atTime + pulseDur * 1.3 + 0.01);
    }
  }

  public playSupernovaImplosion(): void {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Gravitational vacuum collapse suck-in right ahead of core bounce
    const osc = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.28);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.43);

    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(260, now);
    filt.frequency.exponentialRampToValueAtTime(1650, now + 0.42);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.20, now + 0.36);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    osc.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  public playSupernovaDetonation(): void {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Monumental iron-core bounce sub-bass shockwave boom
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(132, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 2.2);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.42, now + 0.018);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 2.55);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 2.65);

    // Broadband incandescent plasma shock blast
    if (this.noiseBuffer) {
      const blast = this.ctx.createBufferSource();
      blast.buffer = this.noiseBuffer;
      blast.loop = true;
      const blastFilt = this.ctx.createBiquadFilter();
      blastFilt.type = 'lowpass';
      blastFilt.frequency.setValueAtTime(3400, now);
      blastFilt.frequency.exponentialRampToValueAtTime(210, now + 2.7);
      const blastGain = this.ctx.createGain();
      blastGain.gain.setValueAtTime(0.001, now);
      blastGain.gain.linearRampToValueAtTime(0.32, now + 0.025);
      blastGain.gain.exponentialRampToValueAtTime(0.001, now + 2.95);
      blast.connect(blastFilt);
      blastFilt.connect(blastGain);
      blastGain.connect(this.masterGain);
      blast.start(now);
      blast.stop(now + 3.05);
    }

    // Synchrotron crystalline shock overtone ring
    const harmonics = [293.66, 440.0, 587.33];
    for (const f of harmonics) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * 1.12, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.94, now + 2.4);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.045, now + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + 2.65);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 2.75);
    }
  }

  public playPortalSweep(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(88, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 1.55);
    osc.frequency.exponentialRampToValueAtTime(110, now + 3.25);

    osc2.frequency.setValueAtTime(132, now);
    osc2.frequency.exponentialRampToValueAtTime(630, now + 1.55);
    osc2.frequency.exponentialRampToValueAtTime(165, now + 3.25);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 1.45);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 3.35);

    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + 3.4);
    osc2.stop(now + 3.4);
  }

  public playBraneCollisionApproach(): void {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Rising deep 40-90 Hz sub-bass gravitational rumble ahead of Ekpyrotic contact
    const rumble = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    rumble.type = 'sawtooth';
    rumble.frequency.setValueAtTime(40, now);
    rumble.frequency.exponentialRampToValueAtTime(90, now + 3.45);
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(95, now);
    filt.frequency.exponentialRampToValueAtTime(220, now + 3.45);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 3.2);
    g.gain.exponentialRampToValueAtTime(0.001, now + 3.6);
    rumble.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    rumble.start(now);
    rumble.stop(now + 3.65);
  }

  public playBraneCollisionImpact(): void {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Massive crystalline bass boom at Ekpyrotic Big Bang contact
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(104, now);
    sub.frequency.exponentialRampToValueAtTime(30, now + 1.85);
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.36, now + 0.03);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 2.2);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 2.3);

    // Shimmering harmonic star-birth swell
    const freqs = [261.63, 392.0, 523.25, 783.99];
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * 0.96, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.08, now + 2.1);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.048, now + 0.16);
      g.gain.exponentialRampToValueAtTime(0.001, now + 2.6);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 2.7);
    }
  }

  public playBetweenBranesSwoop(entering: boolean): void {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(entering ? 110 : 164, now);
    osc.frequency.exponentialRampToValueAtTime(entering ? 82 : 110, now + 1.15);
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(entering ? 620 : 280, now);
    filt.frequency.exponentialRampToValueAtTime(entering ? 240 : 520, now + 1.15);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.085, now + 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    osc.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.3);
  }

  public playPhaseSplitSweep(): void {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const oscB = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    oscB.type = 'sine';
    osc.frequency.setValueAtTime(146.8, now);
    osc.frequency.exponentialRampToValueAtTime(293.66, now + 1.2);
    oscB.frequency.setValueAtTime(220.0, now);
    oscB.frequency.exponentialRampToValueAtTime(440.0, now + 1.2);
    filt.type = 'bandpass';
    filt.Q.setValueAtTime(3.2, now);
    filt.frequency.setValueAtTime(280, now);
    filt.frequency.exponentialRampToValueAtTime(1800, now + 0.9);
    filt.frequency.exponentialRampToValueAtTime(460, now + 1.8);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.28);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.95);
    osc.connect(filt);
    oscB.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    oscB.start(now);
    osc.stop(now + 2.0);
    oscB.stop(now + 2.0);
  }

  public playTimelineFracture(): void {
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Shimmering rising harmonic chord splitting into rich detuned stereo fifths
    const oscL = this.ctx.createOscillator();
    const oscR = this.ctx.createOscillator();
    const gainL = this.ctx.createGain();
    const gainR = this.ctx.createGain();
    oscL.type = 'sine';
    oscR.type = 'triangle';

    oscL.frequency.setValueAtTime(261.63, now);
    oscL.frequency.exponentialRampToValueAtTime(392.0, now + 1.6);
    oscL.frequency.exponentialRampToValueAtTime(523.25, now + 3.5);

    oscR.frequency.setValueAtTime(261.63, now);
    oscR.frequency.exponentialRampToValueAtTime(398.5, now + 1.6);
    oscR.frequency.exponentialRampToValueAtTime(783.99, now + 3.5);

    for (const g of [gainL, gainR]) {
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.08, now + 1.1);
      g.gain.linearRampToValueAtTime(0.095, now + 2.8);
      g.gain.exponentialRampToValueAtTime(0.001, now + 3.9);
    }

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panL = this.ctx.createStereoPanner();
      const panR = this.ctx.createStereoPanner();
      panL.pan.setValueAtTime(0, now);
      panL.pan.linearRampToValueAtTime(-0.82, now + 3.2);
      panR.pan.setValueAtTime(0, now);
      panR.pan.linearRampToValueAtTime(0.82, now + 3.2);
      oscL.connect(gainL);
      gainL.connect(panL);
      panL.connect(this.masterGain);
      oscR.connect(gainR);
      gainR.connect(panR);
      panR.connect(this.masterGain);
    } else {
      oscL.connect(gainL);
      gainL.connect(this.masterGain);
      oscR.connect(gainR);
      gainR.connect(this.masterGain);
    }

    oscL.start(now);
    oscR.start(now);
    oscL.stop(now + 4.0);
    oscR.stop(now + 4.0);
  }

  public playIntroPortalSwell(): void {
    // Strictly never attempts unauthorized autoplay — fires only when user already enabled audio
    if (!this.enabled || !this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Deep Interstellar-style sub-bass swell + warm muted fifth as camera passes through the "0"
    const sub = this.ctx.createOscillator();
    const fifth = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    sub.type = 'sine';
    fifth.type = 'triangle';
    sub.frequency.setValueAtTime(38, now);
    sub.frequency.exponentialRampToValueAtTime(64, now + 0.85);
    sub.frequency.exponentialRampToValueAtTime(44, now + 2.4);

    fifth.frequency.setValueAtTime(57, now);
    fifth.frequency.exponentialRampToValueAtTime(96, now + 0.85);
    fifth.frequency.exponentialRampToValueAtTime(66, now + 2.4);

    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(140, now);
    filt.frequency.exponentialRampToValueAtTime(420, now + 0.9);
    filt.frequency.exponentialRampToValueAtTime(160, now + 2.4);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.72);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.55);

    sub.connect(filt);
    fifth.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);

    sub.start(now);
    fifth.start(now);
    sub.stop(now + 2.65);
    fifth.stop(now + 2.65);
  }

  public dispose(): void {
    if (this.ctx) {
      try {
        void this.ctx.close();
      } catch {
        // ignore close failures during teardown
      }
      this.ctx = null;
    }
    this.enabled = false;
  }

  private ensureGraph(): void {
    if (this.ctx) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, ctx.currentTime);
    compressor.knee.setValueAtTime(18, ctx.currentTime);
    compressor.ratio.setValueAtTime(4, ctx.currentTime);
    compressor.attack.setValueAtTime(0.005, ctx.currentTime);
    compressor.release.setValueAtTime(0.18, ctx.currentTime);
    compressor.connect(ctx.destination);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0, ctx.currentTime);
    masterGain.connect(compressor);
    this.masterGain = masterGain;

    // Ambient gravitational drone + harmonic fifth
    const droneOsc = ctx.createOscillator();
    droneOsc.type = 'sine';
    droneOsc.frequency.setValueAtTime(52, ctx.currentTime);
    const droneGain = ctx.createGain();
    droneGain.gain.setValueAtTime(0.0, ctx.currentTime);
    droneOsc.connect(droneGain);
    droneGain.connect(masterGain);
    droneOsc.start();
    this.droneOsc = droneOsc;
    this.droneGain = droneGain;

    const fifthOsc = ctx.createOscillator();
    fifthOsc.type = 'triangle';
    fifthOsc.frequency.setValueAtTime(78, ctx.currentTime);
    const fifthFilter = ctx.createBiquadFilter();
    fifthFilter.type = 'lowpass';
    fifthFilter.frequency.setValueAtTime(340, ctx.currentTime);
    const fifthGain = ctx.createGain();
    fifthGain.gain.setValueAtTime(0.0, ctx.currentTime);
    fifthOsc.connect(fifthFilter);
    fifthFilter.connect(fifthGain);
    fifthGain.connect(masterGain);
    fifthOsc.start();
    this.fifthOsc = fifthOsc;
    this.fifthGain = fifthGain;

    // LIGO GW chirp oscillator stack
    const chirpOsc = ctx.createOscillator();
    chirpOsc.type = 'sine';
    const chirpGain = ctx.createGain();
    chirpGain.gain.setValueAtTime(0.0, ctx.currentTime);
    chirpOsc.connect(chirpGain);
    chirpGain.connect(masterGain);
    chirpOsc.start();
    this.chirpOsc = chirpOsc;
    this.chirpGain = chirpGain;

    const chirpHarmOsc = ctx.createOscillator();
    chirpHarmOsc.type = 'sine';
    const chirpHarmGain = ctx.createGain();
    chirpHarmGain.gain.setValueAtTime(0.0, ctx.currentTime);
    chirpHarmOsc.connect(chirpHarmGain);
    chirpHarmGain.connect(masterGain);
    chirpHarmOsc.start();
    this.chirpHarmOsc = chirpHarmOsc;
    this.chirpHarmGain = chirpHarmGain;

    const chirpSubOsc = ctx.createOscillator();
    chirpSubOsc.type = 'sine';
    chirpSubOsc.frequency.setValueAtTime(52, ctx.currentTime);
    const chirpSubFilter = ctx.createBiquadFilter();
    chirpSubFilter.type = 'lowpass';
    chirpSubFilter.frequency.setValueAtTime(125, ctx.currentTime);
    chirpSubFilter.Q.setValueAtTime(1.1, ctx.currentTime);
    const chirpSubGain = ctx.createGain();
    chirpSubGain.gain.setValueAtTime(0.0, ctx.currentTime);
    chirpSubOsc.connect(chirpSubFilter);
    chirpSubFilter.connect(chirpSubGain);
    chirpSubGain.connect(masterGain);
    chirpSubOsc.start();
    this.chirpSubOsc = chirpSubOsc;
    this.chirpSubFilter = chirpSubFilter;
    this.chirpSubGain = chirpSubGain;

    // Filtered pink-noise cosmic wind
    const bufLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.04) * 0.28;
    }
    this.noiseBuffer = noiseBuf;
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.setValueAtTime(260, ctx.currentTime);
    noiseFilter.Q.setValueAtTime(1.4, ctx.currentTime);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0, ctx.currentTime);
    noiseSrc.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(masterGain);
    noiseSrc.start();
    this.noiseFilter = noiseFilter;
    this.noiseGain = noiseGain;

    // Continuous AM radio-noise voice for high-rate millisecond pulsars (> 38 Hz)
    const buzzSrc = ctx.createBufferSource();
    buzzSrc.buffer = noiseBuf;
    buzzSrc.loop = true;
    const pulsarBuzzFilter = ctx.createBiquadFilter();
    pulsarBuzzFilter.type = 'bandpass';
    pulsarBuzzFilter.frequency.setValueAtTime(980, ctx.currentTime);
    pulsarBuzzFilter.Q.setValueAtTime(1.6, ctx.currentTime);
    const pulsarBuzzGain = ctx.createGain();
    pulsarBuzzGain.gain.setValueAtTime(0.0, ctx.currentTime);

    const pulsarLfoOsc = ctx.createOscillator();
    pulsarLfoOsc.type = 'sawtooth';
    pulsarLfoOsc.frequency.setValueAtTime(60, ctx.currentTime);
    const pulsarLfoGain = ctx.createGain();
    pulsarLfoGain.gain.setValueAtTime(0.0, ctx.currentTime);
    pulsarLfoOsc.connect(pulsarLfoGain);
    pulsarLfoGain.connect(pulsarBuzzGain.gain);
    pulsarLfoOsc.start();

    buzzSrc.connect(pulsarBuzzFilter);
    pulsarBuzzFilter.connect(pulsarBuzzGain);
    pulsarBuzzGain.connect(masterGain);
    buzzSrc.start();

    this.pulsarBuzzFilter = pulsarBuzzFilter;
    this.pulsarBuzzGain = pulsarBuzzGain;
    this.pulsarLfoOsc = pulsarLfoOsc;
    this.pulsarLfoGain = pulsarLfoGain;
  }
}

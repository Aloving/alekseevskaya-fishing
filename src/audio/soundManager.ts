/**
 * Web Audio API sound effects (plop, authentic RR 1.6 feeder bell, float bite, drag click, snap, trophy).
 * Automatically supports an optional drop-in custom bell file at `./assets/sounds/ring.wav`
 * and seamlessly falls back to high-fidelity metallic bell synthesis when absent.
 */
import {
  synthFeederBell,
  synthFloatBite,
  type FeederBellIntensity,
} from './feederBellSynth';

const CUSTOM_BELL_URL = './assets/sounds/ring.wav';

export class SoundManager {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastDragClickMs = 0;
  private customBellBuffer: AudioBuffer | null = null;
  private customBellProbeStarted = false;

  isMuted(): boolean {
    return this.muted;
  }

  hasCustomBellAudio(): boolean {
    return this.customBellBuffer !== null;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtor = window.AudioContext;
      if (AudioCtor) {
        this.ctx = new AudioCtor();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.ctx && !this.customBellProbeStarted) {
      this.customBellProbeStarted = true;
      void this.tryLoadCustomBell(this.ctx);
    }
  }

  private async tryLoadCustomBell(ctx: AudioContext): Promise<void> {
    if (typeof fetch !== 'function') return;
    try {
      const res = await fetch(CUSTOM_BELL_URL);
      if (!res.ok) return;
      const contentType = res.headers.get('content-type') ?? '';
      if (contentType.includes('text/html')) return;
      const arr = await res.arrayBuffer();
      if (arr.byteLength < 64) return;
      this.customBellBuffer = await ctx.decodeAudioData(arr.slice(0));
    } catch {
      // Silently stay on procedural brass bell synth when no custom ring.wav is placed
    }
  }

  playPlop(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.08);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playFeederBell(intensity: FeederBellIntensity = 'strike'): void {
    if (this.muted || !this.ctx) return;
    if (this.customBellBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.customBellBuffer;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(
        intensity === 'nibble' ? 0.38 : intensity === 'followUp' ? 0.65 : 0.92,
        this.ctx.currentTime,
      );
      src.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(this.ctx.currentTime);
      if (intensity === 'nibble') {
        src.stop(this.ctx.currentTime + Math.min(0.32, this.customBellBuffer.duration));
      }
      return;
    }
    synthFeederBell(this.ctx, intensity);
  }

  playBell(): void {
    this.playFeederBell('strike');
  }

  playElectronicAlarm(intensity: FeederBellIntensity = 'strike'): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const beeps = intensity === 'nibble' ? 2 : intensity === 'followUp' ? 3 : 4;
    for (let i = 0; i < beeps; i++) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const t = now + i * 0.095;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(intensity === 'nibble' ? 1680 : 2150 + (i % 2) * 240, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(intensity === 'nibble' ? 0.07 : 0.12, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.08);
    }
  }

  playFloatBite(): void {
    if (this.muted || !this.ctx) return;
    synthFloatBite(this.ctx);
  }

  playDragClick(loadRatio: number, nowMs: number, dragSmoothness = 0.78): void {
    if (this.muted || !this.ctx) return;
    const interval = Math.max(38, (165 - dragSmoothness * 30) - loadRatio * 105);
    if (nowMs - this.lastDragClickMs < interval) return;
    this.lastDragClickMs = nowMs;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = dragSmoothness < 0.65 ? 'sawtooth' : 'triangle';
    const baseFreq = dragSmoothness < 0.65 ? 420 : 680 + dragSmoothness * 260;
    osc.frequency.setValueAtTime(baseFreq + loadRatio * 520, now);
    gain.gain.setValueAtTime(dragSmoothness < 0.65 ? 0.05 : 0.036, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.024);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.028);
  }

  playCatch(trophy: boolean): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = trophy ? [523, 659, 784, 1046] : [523, 659, 784];
    notes.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.085;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.34);
    });
  }

  playSnap(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.16);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }
}

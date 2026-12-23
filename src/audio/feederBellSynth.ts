/**
 * Acoustic Web Audio synthesis for the iconic Russian Fishing 1.6 twin brass fishing bell
 * (колокольчик-бубенчик на прищепке) using inharmonic metallic partials, steel clapper
 * impact transients, and mechanical quiver-tip rattle bursts — plus aquatic float bite FX.
 */

export type FeederBellIntensity = 'nibble' | 'strike' | 'followUp';

// Inharmonic modal partial ratios of a small hollow brass fishing bell (~18 mm cone/jingle)
const BELL_PARTIALS: readonly { readonly ratio: number; readonly amp: number; readonly decaySec: number }[] = [
  { ratio: 1.0, amp: 0.44, decaySec: 0.36 },
  { ratio: 1.48, amp: 0.31, decaySec: 0.25 },
  { ratio: 2.13, amp: 0.22, decaySec: 0.17 },
  { ratio: 2.78, amp: 0.14, decaySec: 0.11 },
  { ratio: 3.62, amp: 0.07, decaySec: 0.065 },
];

const RATTLE_PATTERNS: Readonly<
  Record<FeederBellIntensity, readonly { readonly offsetSec: number; readonly vel: number; readonly bell: 0 | 1 }[]>
> = {
  nibble: [
    { offsetSec: 0.0, vel: 0.44, bell: 0 },
    { offsetSec: 0.095, vel: 0.32, bell: 1 },
  ],
  strike: [
    { offsetSec: 0.0, vel: 0.96, bell: 0 },
    { offsetSec: 0.064, vel: 0.74, bell: 1 },
    { offsetSec: 0.124, vel: 0.9, bell: 0 },
    { offsetSec: 0.194, vel: 0.66, bell: 1 },
    { offsetSec: 0.33, vel: 1.0, bell: 0 },
    { offsetSec: 0.398, vel: 0.82, bell: 1 },
    { offsetSec: 0.476, vel: 0.62, bell: 0 },
  ],
  followUp: [
    { offsetSec: 0.0, vel: 0.78, bell: 1 },
    { offsetSec: 0.072, vel: 0.64, bell: 0 },
    { offsetSec: 0.148, vel: 0.72, bell: 1 },
    { offsetSec: 0.232, vel: 0.48, bell: 0 },
  ],
};

function createClapperNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const len = Math.max(64, Math.floor(sampleRate * 0.012));
  const buffer = ctx.createBuffer(1, len, sampleRate);
  const data = buffer.getChannelData(0);
  // Deterministic PRNG for crisp metallic click noise
  let seed = 0x51a7b3c9;
  for (let i = 0; i < len; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const env = Math.pow(1 - i / len, 2.4);
    data[i] = ((seed / 0xffffffff) * 2 - 1) * env;
  }
  return buffer;
}

const noiseCache = new WeakMap<AudioContext, AudioBuffer>();

function getClapperNoise(ctx: AudioContext): AudioBuffer {
  let buf = noiseCache.get(ctx);
  if (!buf) {
    buf = createClapperNoiseBuffer(ctx);
    noiseCache.set(ctx, buf);
  }
  return buf;
}

function scheduleSingleBellHit(
  ctx: AudioContext,
  dest: AudioNode,
  startSec: number,
  baseFreqHz: number,
  velocity: number,
): void {
  // 1. Metallic inharmonic partials
  for (const p of BELL_PARTIALS) {
    const freq = baseFreqHz * p.ratio;
    if (freq > ctx.sampleRate * 0.45) continue;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startSec);
    // Tiny initial pitch droop from clapper shock
    osc.frequency.exponentialRampToValueAtTime(freq * 0.996, startSec + 0.03);

    const peak = Math.max(0.0008, velocity * p.amp * 0.17);
    gain.gain.setValueAtTime(0.0001, startSec);
    gain.gain.linearRampToValueAtTime(peak, startSec + 0.0025);
    gain.gain.exponentialRampToValueAtTime(0.0001, startSec + p.decaySec);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(startSec);
    osc.stop(startSec + p.decaySec + 0.02);
  }

  // 2. Crisp steel-on-brass clapper click transient
  const noiseSrc = ctx.createBufferSource();
  noiseSrc.buffer = getClapperNoise(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(5600, startSec);
  bp.Q.setValueAtTime(2.6, startSec);

  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(Math.max(0.001, velocity * 0.14), startSec);
  nGain.gain.exponentialRampToValueAtTime(0.0001, startSec + 0.011);

  noiseSrc.connect(bp);
  bp.connect(nGain);
  nGain.connect(dest);
  noiseSrc.start(startSec);
}

/**
 * Plays a realistic twin-bell fishing rattle burst through a brass high-pass & presence stage.
 */
export function synthFeederBell(ctx: AudioContext, intensity: FeederBellIntensity): void {
  const now = ctx.currentTime;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(1550, now);

  const presence = ctx.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.setValueAtTime(3450, now);
  presence.Q.setValueAtTime(1.4, now);
  presence.gain.setValueAtTime(4.5, now);

  const master = ctx.createGain();
  master.gain.setValueAtTime(intensity === 'nibble' ? 0.65 : 0.92, now);

  hp.connect(presence);
  presence.connect(master);
  master.connect(ctx.destination);

  // Two slightly detuned small brass bells create authentic metallic shimmering beat
  const bellBaseHz = [2780, 3040] as const;
  const pattern = RATTLE_PATTERNS[intensity];
  pattern.forEach((hit, idx) => {
    const jitterFreq = 1 + ((idx % 3) - 1) * 0.009;
    scheduleSingleBellHit(
      ctx,
      hp,
      now + hit.offsetSec,
      bellBaseHz[hit.bell] * jitterFreq,
      hit.vel,
    );
  });
}

/**
 * Subtle aquatic water-tug / float-dip sound for float & spin strikes (no metal bell).
 */
export function synthFloatBite(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(310, now);
  osc.frequency.exponentialRampToValueAtTime(145, now + 0.075);
  osc.frequency.exponentialRampToValueAtTime(420, now + 0.14);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.11, now + 0.014);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.19);
}

/**
 * Pure helpers for user depth pins (deterministic, no DOM / RNG / time).
 */
import type { UserMapPin } from './types';

/** Hit radius in normalised water coordinates (x across the width, y across the depth). */
export const PIN_HIT_RADIUS = 0.055;

/** Nearest pin of the given waterbody within `radius` of (nx, ny), or null. */
export function findPinNear(
  pins: readonly UserMapPin[],
  waterbodyId: string,
  nx: number,
  ny: number,
  radius: number = PIN_HIT_RADIUS,
): UserMapPin | null {
  let best: UserMapPin | null = null;
  let bestD2 = radius * radius;
  for (const pin of pins) {
    if (pin.waterbodyId !== waterbodyId) continue;
    const d2 = (pin.x - nx) ** 2 + (pin.y - ny) ** 2;
    if (d2 <= bestD2) {
      best = pin;
      bestD2 = d2;
    }
  }
  return best;
}

/** Removes the nearest pin in range in place; returns the removed pin (or null if none was hit). */
export function removePinNear(
  pins: UserMapPin[],
  waterbodyId: string,
  nx: number,
  ny: number,
  radius: number = PIN_HIT_RADIUS,
): UserMapPin | null {
  const hit = findPinNear(pins, waterbodyId, nx, ny, radius);
  if (!hit) return null;
  pins.splice(pins.indexOf(hit), 1);
  return hit;
}

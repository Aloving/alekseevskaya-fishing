import { describe, expect, it } from 'vitest';
import { findPinNear, removePinNear } from '../src/core/pins';
import type { UserMapPin } from '../src/core/types';

const pin = (id: number, wb: string, x: number, y: number): UserMapPin => ({
  id, waterbodyId: wb, x, y, label: `${id}`, note: '',
});

describe('user pins removal', () => {
  it('removes only the nearest pin of the same waterbody in range', () => {
    const pins = [pin(1, 'a', 0.30, 0.40), pin(2, 'a', 0.32, 0.41), pin(3, 'b', 0.30, 0.40)];
    const removed = removePinNear(pins, 'a', 0.31, 0.40);
    expect(removed?.id).toBe(1);
    expect(pins.map((p) => p.id)).toEqual([2, 3]);
  });

  it('picks the closest pin, not the first', () => {
    const pins = [pin(1, 'a', 0.30, 0.40), pin(2, 'a', 0.33, 0.40)];
    expect(findPinNear(pins, 'a', 0.325, 0.40)?.id).toBe(2);
  });

  it('does nothing when no pin is in range', () => {
    const pins = [pin(1, 'a', 0.1, 0.1)];
    expect(removePinNear(pins, 'a', 0.8, 0.8)).toBeNull();
    expect(pins).toHaveLength(1);
  });

  it('ignores pins of other waterbodies', () => {
    const pins = [pin(1, 'b', 0.5, 0.5)];
    expect(removePinNear(pins, 'a', 0.5, 0.5)).toBeNull();
    expect(pins).toHaveLength(1);
  });
});

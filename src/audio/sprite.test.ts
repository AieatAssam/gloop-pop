import { describe, expect, it } from 'vitest';
import { findSpriteOffset } from './sprite';

describe('findSpriteOffset', () => {
  it.each([-0.05, 0, 0.04])('finds a click delayed by %s seconds', (delay) => {
    const rate = 48_000;
    const data = new Float32Array(rate);
    const index = Math.round((0.1 + delay) * rate);
    data[index] = 0.9;
    data[index + 1] = -0.9;
    expect(findSpriteOffset(data, rate)).toBeCloseTo(delay, 5);
  });

  it('returns zero for a silent buffer', () => {
    expect(findSpriteOffset(new Float32Array(100), 48_000)).toBe(0);
  });
});

describe('findSpriteOffset with real decoder output', () => {
  // Levels measured from the shipped sprite (CoreAudio MP3): the codec shrinks the click below the first pop.
  it('ignores a first segment louder than the codec-smeared click', () => {
    const rate = 48_000;
    const data = new Float32Array(rate);
    const click = Math.round(0.113 * rate);
    data[click] = 0.37;
    data[click + 1] = -0.3;
    data[Math.round(0.225 * rate)] = 0.83;
    expect(findSpriteOffset(data, rate)).toBeCloseTo(0.013, 3);
  });
});

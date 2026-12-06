import { describe, expect, it } from 'vitest';

function getIntensityLevel(percentage, completedCount) {
  if (!completedCount || percentage <= 0) return 0;
  if (percentage >= 100) return 5;
  if (percentage >= 76) return 4;
  if (percentage >= 51) return 3;
  if (percentage >= 26) return 2;
  return 1;
}

describe('Elvory Client Helpers', () => {
  it('computes contribution heatmap intensity levels accurately', () => {
    expect(getIntensityLevel(0, 0)).toBe(0);
    expect(getIntensityLevel(10, 1)).toBe(1);
    expect(getIntensityLevel(40, 2)).toBe(2);
    expect(getIntensityLevel(70, 3)).toBe(3);
    expect(getIntensityLevel(90, 4)).toBe(4);
    expect(getIntensityLevel(100, 5)).toBe(5);
  });
});

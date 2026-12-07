export const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const low = sorted[mid - 1] ?? 0;
  const high = sorted[mid] ?? 0;
  return sorted.length % 2 === 0 ? (low + high) / 2 : high;
};

export interface Spread {
  median: number;
  min: number;
  max: number;
}

/** Median and min-max of one number over several runs. */
export const spread = (values: number[]): Spread => ({
  median: median(values),
  min: Math.min(...values),
  max: Math.max(...values),
});

export const fixed = (value: number, digits = 1): string => value.toFixed(digits);

/** reviewed ÷ raised. null = no data (both zero); Infinity = reviewed with nothing raised. */
export function computeRatio(reviewed: number, raised: number): number | null {
  if (raised === 0) return reviewed === 0 ? null : Infinity
  return reviewed / raised
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/** Log-scale position 0..1 where 0.5 → 0.25, 1 → 0.5, 2 → 0.75. */
export function sliderPosition(ratio: number | null): number {
  if (ratio === null) return 0.5
  if (ratio === Infinity) return 1
  if (ratio <= 0) return 0
  return clamp(0.5 + Math.log2(ratio) / 4, 0, 1)
}

export const NEUTRAL_COLOUR = '#9aa0a6'

/** Hue: green (140) at 1, orange (30) at 0.5/2, red (0) at ≤0.25/≥4. Linear in log2 within each half. */
export function ratioHue(ratio: number): number {
  if (ratio <= 0 || ratio === Infinity) return 0
  const t = Math.min(Math.abs(Math.log2(ratio)) / 2, 1)
  return t <= 0.5 ? 140 - 220 * t : 60 * (1 - t)
}

/** Inverse of sliderPosition: the ratio at position 0..1 on the slider. */
export function ratioAtPosition(position: number): number {
  return 2 ** ((position - 0.5) * 4)
}

export function ratioColour(ratio: number | null): string {
  if (ratio === null) return NEUTRAL_COLOUR
  return `hsl(${ratioHue(ratio).toFixed(0)} 80% 60%)`
}

export function formatRatio(ratio: number | null): string {
  if (ratio === null) return '–'
  if (ratio === Infinity) return '∞'
  return String(Math.round(ratio * 100) / 100)
}

export function columnSplit(ratio: number | null, [lo, hi]: [number, number]): number {
  return clamp(sliderPosition(ratio), lo, hi)
}

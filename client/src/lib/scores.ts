// Royal Plum violet ramp: every step reads at 5.4:1 or more as text on the
// surface, and dark text on a picked score reads at 6.3:1 or more.
const SCORE_RAMP: Record<number, string> = {
  1: '#9F86F5',
  2: '#A68FF6',
  3: '#AD98F7',
  4: '#B5A1F8',
  5: '#BCAAF9',
  6: '#C3B3FA',
  7: '#CBBDFB',
  8: '#D3C7FC',
  9: '#DCD2FD',
  10: '#E6DEFF',
};

function clampScore(score: number): number {
  return Math.min(10, Math.max(1, Math.round(score)));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function scoreColor(score: number): string {
  return SCORE_RAMP[clampScore(score)];
}

// Dark text on every picked score (Royal Plum ramp is light enough for it).
export function scoreTextColor(_score: number): string {
  return '#160F2A';
}

export function scoreColorBg(score: number): string {
  const { r, g, b } = hexToRgb(scoreColor(score));
  return `rgba(${r},${g},${b},0.15)`;
}

export function scoreGlow(score: number): string {
  const { r, g, b } = hexToRgb(scoreColor(score));
  return `rgba(${r},${g},${b},0.35)`;
}

export function trendColor(trend: 'up' | 'down' | 'stable'): string {
  if (trend === 'up') return '#C9B6FF';
  if (trend === 'down') return '#F97316';
  return '#CDC2EE';
}

export function trendArrow(trend: 'up' | 'down' | 'stable'): string {
  if (trend === 'up') return '↑';
  if (trend === 'down') return '↓';
  return '→';
}

export function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatDateLong(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

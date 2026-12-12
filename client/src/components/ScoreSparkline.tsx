import { HappinessEntry } from '../api/teams';
import { scoreColor, formatDate } from '../lib/scores';
import { theme } from '../lib/theme';

/**
 * Small graph of a person's last few scores, oldest to newest, on a fixed
 * 1-10 scale so rows can be compared at a glance. The newest point is
 * drawn larger. Handles 0, 1, 2 or more entries.
 */
export default function ScoreSparkline({
  entries,
  count = 4,
  width = 56,
  height = 24,
}: {
  entries: HappinessEntry[];
  count?: number;
  width?: number;
  height?: number;
}) {
  const recent = [...entries]
    .sort((a, b) => a.interaction_date.localeCompare(b.interaction_date))
    .slice(-count);

  const pad = 3; // keeps the end dots inside the box
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const x = (i: number) =>
    pad + (count > 1 ? (i + (count - recent.length)) * (innerW / (count - 1)) : innerW / 2);
  const y = (score: number) => pad + ((10 - score) / 9) * innerH;

  const label = recent.length
    ? `Last ${recent.length} score${recent.length !== 1 ? 's' : ''}: ` +
      recent.map(e => `${e.score} on ${formatDate(e.interaction_date)}`).join(', ')
    : 'No scores yet';

  const points = recent.map((e, i) => ({ x: x(i), y: y(e.score), score: e.score }));
  const latest = points[points.length - 1];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className="shrink-0"
    >
      <title>{label}</title>
      {/* Midline at 5.5 so a flat line can be read against the scale */}
      <line
        x1={pad}
        x2={width - pad}
        y1={y(5.5)}
        y2={y(5.5)}
        stroke={theme.line}
        strokeWidth={1}
        strokeDasharray="2 2"
      />
      {points.length >= 2 && (
        <polyline
          points={points.map(p => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke={theme.textMute}
          strokeWidth={1.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}
      {points.slice(0, -1).map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={1.75} fill={theme.textMute} />
      ))}
      {latest && (
        <circle cx={latest.x} cy={latest.y} r={3} fill={scoreColor(latest.score)} />
      )}
    </svg>
  );
}

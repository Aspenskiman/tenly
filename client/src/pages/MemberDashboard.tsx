import { useState, useRef, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import Layout from '../components/Layout';
import { getMemberEntries, getMyTeams, getTeamSummary, HappinessEntry } from '../api/teams';
import {
  scoreColor, trendArrow, trendColor, formatDate, formatDateLong,
} from '../lib/scores';
import { theme } from '../lib/theme';

type Range = '4w' | '8w' | '12w' | '16w';
const RANGES: { label: string; value: Range; weeks: number; days: number }[] = [
  { label: '4w',  value: '4w',  weeks: 4,  days: 35  },
  { label: '8w',  value: '8w',  weeks: 8,  days: 63  },
  { label: '12w', value: '12w', weeks: 12, days: 91  },
  { label: '16w', value: '16w', weeks: 16, days: 119 },
];

function formatFullDate(dateStr: string): string {
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });
}

function MemberChart({ entries, avg, color, weeks }: {
  entries: HappinessEntry[];
  avg: number | null;
  color: string;
  weeks: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<any>(null);

  useEffect(() => {
    let cancelled = false;

    function build() {
      if (cancelled || !canvasRef.current) return;

      function dateToDays(dateStr: string): number {
        const [y, m, d] = dateStr.split('-').map(Number);
        return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
      }
      function isoWeekStartDays(days: number): number {
        const dow = new Date(days * 86400000).getUTCDay();
        return days - (dow === 0 ? 6 : dow - 1);
      }
      function fmtDays(days: number): string {
        return new Date(days * 86400000).toLocaleDateString('en-US', {
          month: 'short', day: 'numeric', timeZone: 'UTC',
        });
      }

      const todayDays = Math.floor(Date.now() / 86400000);
      const cutoffDays = todayDays - weeks * 7;

      const weekStarts: number[] = [];
      let ws = isoWeekStartDays(cutoffDays);
      if (ws < cutoffDays) ws += 7;
      while (ws <= todayDays) { weekStarts.push(ws); ws += 7; }

      const memberData = entries
        .filter(e => dateToDays(e.interaction_date.slice(0, 10)) > cutoffDays)
        .sort((a, b) => a.interaction_date.localeCompare(b.interaction_date))
        .map(e => ({ x: dateToDays(e.interaction_date.slice(0, 10)), y: e.score, notes: e.notes }));

      const datasets: any[] = [
        {
          data: memberData,
          borderColor: color,
          backgroundColor: color + '20',
          borderWidth: 2,
          tension: 0,
          pointRadius: 3,
          pointHoverRadius: 5,
          spanGaps: false,
          fill: true,
          order: 0,
        },
      ];

      if (avg !== null) {
        datasets.push({
          data: [{ x: cutoffDays, y: avg }, { x: todayDays, y: avg }],
          borderColor: '#76679F',
          backgroundColor: 'transparent',
          borderWidth: 1,
          borderDash: [4, 4],
          pointRadius: 0,
          pointHoverRadius: 0,
          spanGaps: true,
          fill: false,
          order: 1,
        });
      }

      chartRef.current?.destroy();
      chartRef.current = null;

      const C = (window as any).Chart;
      if (!C) return;

      chartRef.current = new C(canvasRef.current, {
        type: 'line',
        data: { datasets },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'nearest', intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: '#251D3F',
              borderColor: '#76679F',
              borderWidth: 1,
              titleColor: '#CDC2EE',
              bodyColor: '#fff',
              padding: 10,
              filter: (item: any) => item.datasetIndex === 0,
              callbacks: {
                title: (items: any[]) => items.length ? fmtDays(items[0].parsed.x) : '',
                label: (item: any) => {
                  const pt = item.dataset.data[item.dataIndex] as any;
                  const score = `${item.parsed.y}/10`;
                  return pt?.notes ? `${score} — ${pt.notes}` : score;
                },
              },
            },
          },
          scales: {
            x: {
              type: 'linear',
              min: cutoffDays,
              max: todayDays,
              border: { display: false },
              grid: { display: false },
              afterBuildTicks: (scale: any) => { scale.ticks = weekStarts.map(v => ({ value: v })); },
              ticks: {
                color: '#ABA0D0',
                font: { size: 10 },
                callback: (val: any) => fmtDays(+val),
              },
            },
            y: {
              min: 1,
              max: 10,
              border: { display: false },
              grid: { color: theme.line },
              ticks: {
                color: '#ABA0D0',
                font: { size: 10 },
                stepSize: 2,
                callback: (v: any) => [1, 3, 5, 7, 9].includes(+v) ? v : '',
              },
            },
          },
        },
      });
    }

    if ((window as any).Chart) {
      build();
    } else if (!document.querySelector('script[data-chartjs]')) {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.min.js';
      s.setAttribute('data-chartjs', '');
      s.onload = build;
      document.head.appendChild(s);
    } else {
      document.querySelector('script[data-chartjs]')!.addEventListener('load', build, { once: true });
    }

    return () => {
      cancelled = true;
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [entries, avg, color, weeks]);

  return <canvas ref={canvasRef} />;
}

export default function MemberDashboard() {
  const { memberId } = useParams<{ memberId: string }>();
  const navigate = useNavigate();
  const [range, setRange] = useState<Range>('4w');
  const [selectedEntry, setSelectedEntry] = useState<HappinessEntry | null>(null);

  const rangeObj = RANGES.find(r => r.value === range)!;

  const { data: entries = [], isLoading: entriesLoading } = useQuery({
    queryKey: ['entries', memberId, rangeObj.days],
    queryFn: () => getMemberEntries(memberId!, rangeObj.days),
    enabled: !!memberId,
  });

  const { data: teams } = useQuery({ queryKey: ['teams'], queryFn: getMyTeams });
  const teamId = teams?.[0]?.id;
  const { data: summary } = useQuery({
    queryKey: ['team-summary', teamId],
    queryFn: () => getTeamSummary(teamId!),
    enabled: !!teamId,
    staleTime: 0,
  });
  const member = summary?.members.find(m => m.id === memberId);

  const avg = entries.length
    ? (entries.reduce((s, e) => s + e.score, 0) / entries.length)
    : null;

  const latestScore = entries[entries.length - 1]?.score ?? null;
  const trend = member?.trend ?? 'insufficient_data';

  const storySoFar = entries.length >= 4 && avg !== null ? (() => {
    const low = Math.min(...entries.map(e => e.score));
    const lowEntry = entries.find(e => e.score === low);
    return `In the last ${rangeObj.days} days, ${member?.name ?? 'this member'} has averaged ${avg.toFixed(1)}. ${entries.length} check-ins total. Lowest score was a ${low}${lowEntry ? ` on ${formatDate(lowEntry.interaction_date)}` : ''}.`;
  })() : null;

  const chartColor = latestScore ? scoreColor(latestScore) : '#C9B6FF';

  if (entriesLoading) {
    return (
      <Layout>
        <div className="space-y-4 mt-4">
          <div className="h-8 w-40 bg-card/50 rounded-lg animate-pulse" />
          <div className="h-48 bg-card/50 rounded-2xl animate-pulse" />
          <div className="h-32 bg-card/50 rounded-2xl animate-pulse" />
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-lg mx-auto space-y-5 pb-8">
        {/* Back + name */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="text-ink-mute hover:text-white transition text-sm"
          >
            ← Back
          </button>
          <h1 className="text-xl font-black text-white">{member?.name ?? 'Member'}</h1>
        </div>

        {/* Hero score */}
        <div className="bg-surface border border-line rounded-2xl p-5 flex items-center gap-5">
          <div className="relative">
            <div
              className="w-20 h-20 rounded-full flex items-center justify-center"
              style={{
                boxShadow: latestScore
                  ? `0 0 32px ${scoreColor(latestScore)}40, inset 0 0 0 1px rgba(255,255,255,0.12)`
                  : 'inset 0 0 0 1px rgba(255,255,255,0.12)',
                border: `2px solid ${latestScore ? scoreColor(latestScore) : '#76679F'}`,
              }}
            >
              <span
                className="text-4xl font-black"
                style={{ color: latestScore ? scoreColor(latestScore) : '#ABA0D0' }}
              >
                {latestScore ?? '—'}
              </span>
            </div>
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <span className="text-2xl font-black" style={{ color: trendColor(trend as 'up' | 'down' | 'stable') }}>
                {trendArrow(trend as 'up' | 'down' | 'stable')}
              </span>
              {avg !== null && (
                <span className="text-sm text-ink-mid">
                  Avg <span className="text-white font-bold">{avg.toFixed(1)}</span>
                </span>
              )}
            </div>
            <p className="text-xs text-ink-mute mt-1">{entries.length} check-ins</p>
          </div>
          <button
            onClick={() => navigate(`/log?memberId=${memberId}&memberName=${encodeURIComponent(member?.name ?? '')}`)}
            className="px-3 py-2 bg-accent text-white text-xs font-bold rounded-xl hover:bg-accent-hover transition"
          >
            Log score
          </button>
        </div>

        {/* Range toggle */}
        <div className="flex gap-1 bg-surface border border-line rounded-xl p-1">
          {RANGES.map(r => (
            <button
              key={r.value}
              onClick={() => setRange(r.value)}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-lg transition ${
                range === r.value
                  ? 'bg-accent text-white'
                  : 'text-ink-mute hover:text-white'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        {/* Chart */}
        {entries.length > 1 ? (
          <div className="bg-surface border border-line rounded-2xl p-4">
            <div style={{ height: 180 }}>
              <MemberChart entries={entries} avg={avg} color={chartColor} weeks={rangeObj.weeks} />
            </div>
          </div>
        ) : entries.length === 1 ? (
          <div className="bg-surface border border-line rounded-2xl p-5 text-center text-ink-mute text-sm">
            Only 1 entry — log more to see trends.
          </div>
        ) : (
          <div className="bg-surface border border-line rounded-2xl p-5 text-center text-ink-mute text-sm">
            No check-ins in this period.
          </div>
        )}

        {/* Story So Far */}
        {storySoFar && (
          <div
            className="rounded-2xl p-4 border-l-4 text-sm text-ink-mid italic bg-surface border-line"
            style={{ borderLeftColor: latestScore ? scoreColor(latestScore) : '#76679F' }}
          >
            {storySoFar}
          </div>
        )}

        {/* Check-in log */}
        {entries.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-ink-mid uppercase tracking-wider">Check-in history</p>
            <div className="bg-surface border border-line rounded-2xl divide-y divide-line">
              {[...entries].reverse().map(e => (
                <div
                  key={e.id}
                  className="flex items-start gap-3 px-4 py-3 cursor-pointer hover:bg-card/40 transition"
                  onClick={() => setSelectedEntry(e)}
                >
                  <span
                    className="text-lg font-black shrink-0 w-8 text-center"
                    style={{ color: scoreColor(e.score) }}
                  >
                    {e.score}
                  </span>
                  <div className="flex-1 min-w-0">
                    {e.notes && <p className="text-sm text-ink-mid truncate">{e.notes}</p>}
                    <p className="text-xs text-ink-mute">{formatDateLong(e.interaction_date)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Entry detail bottom sheet */}
      {selectedEntry && (
        <>
          <div
            className="fixed inset-0 z-50"
            style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}
            onClick={() => setSelectedEntry(null)}
          />
          <div
            className="fixed bottom-0 left-0 right-0 z-50 overflow-y-auto"
            style={{
              maxHeight: '70vh',
              backgroundColor: '#251D3F',
              border: '1px solid #76679F',
              borderBottom: 'none',
              borderRadius: '20px 20px 0 0',
            }}
          >
            <div className="p-5">
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div
                    className="w-14 h-14 rounded-full flex items-center justify-center shrink-0"
                    style={{
                      border: `2px solid ${scoreColor(selectedEntry.score)}`,
                      boxShadow: `0 0 20px ${scoreColor(selectedEntry.score)}40, inset 0 0 0 1px rgba(255,255,255,0.12)`,
                    }}
                  >
                    <span className="text-2xl font-black" style={{ color: scoreColor(selectedEntry.score) }}>
                      {selectedEntry.score}
                    </span>
                  </div>
                  <div>
                    <p className="text-xs text-ink-mid mt-0.5">
                      {formatFullDate(selectedEntry.interaction_date)}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedEntry(null)}
                  className="text-ink-mid hover:text-white transition text-2xl leading-none p-1 -mt-1"
                >
                  ×
                </button>
              </div>
              {selectedEntry.notes ? (
                <p className="text-sm text-ink-mid leading-relaxed">{selectedEntry.notes}</p>
              ) : (
                <p className="text-sm italic" style={{ color: '#ABA0D0' }}>No notes recorded.</p>
              )}
            </div>
          </div>
        </>
      )}
    </Layout>
  );
}

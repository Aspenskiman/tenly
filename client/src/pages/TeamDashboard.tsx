import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import Layout from '../components/Layout';
import { getMyTeams, getTeamSummary, MemberWithTrend } from '../api/teams';
import {
  scoreColor, trendArrow, trendColor, formatDate,
} from '../lib/scores';
import { theme } from '../lib/theme';

const CHART_COLORS = ['#C9B6FF','#34D399','#60A5FA','#F472B6','#FBBF24','#F87171','#38BDF8','#A3E635'];

type Range = '4w' | '8w' | '12w' | '16w';
const RANGES: { label: string; value: Range; weeks: number; days: number }[] = [
  { label: '4w',  value: '4w',  weeks: 4,  days: 35  },
  { label: '8w',  value: '8w',  weeks: 8,  days: 63  },
  { label: '12w', value: '12w', weeks: 12, days: 91  },
  { label: '16w', value: '16w', weeks: 16, days: 119 },
];

function TeamTrendChart({ members, teamAvg, weeks }: { members: MemberWithTrend[]; teamAvg: number | null; weeks: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<any>(null);
  const [hiddenIdx, setHiddenIdx] = useState<Set<number>>(new Set());

  useEffect(() => {
    let cancelled = false;

    function build() {
      if (cancelled || !canvasRef.current || !members.length) return;

      // Days-since-UTC-epoch helpers (timezone-safe)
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

      // ISO week starts within the window → x-axis tick positions
      const weekStarts: number[] = [];
      let ws = isoWeekStartDays(cutoffDays);
      if (ws < cutoffDays) ws += 7;
      while (ws <= todayDays) { weekStarts.push(ws); ws += 7; }
      if (!weekStarts.length) return;

      // Team avg: one averaged point per week at the week-start x position
      const avgData = weekStarts
        .map(weekStart => {
          const scores = members.flatMap(m =>
            m.entries
              .filter(e => { const d = dateToDays(e.interaction_date.slice(0, 10)); return d >= weekStart && d < weekStart + 7; })
              .map(e => e.score)
          );
          return scores.length
            ? { x: weekStart, y: +(scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2) }
            : null;
        })
        .filter((p): p is { x: number; y: number } => p !== null);

      const avgDataset = {
        label: `Team avg ${teamAvg !== null ? teamAvg.toFixed(1) : '—'}`,
        data: avgData,
        borderColor: '#FFFFFF',
        backgroundColor: 'rgba(255,255,255,0.04)',
        borderWidth: 3,
        tension: 0.4,
        pointRadius: 3,
        pointHoverRadius: 5,
        spanGaps: false,
        fill: true,
        order: 0,
      };

      // Member datasets: every individual entry as its own dot, in date order
      const memberDatasets = members.map((m, i) => ({
        label: m.name.split(' ')[0],
        data: m.entries
          .filter(e => dateToDays(e.interaction_date.slice(0, 10)) > cutoffDays)
          .sort((a, b) => a.interaction_date.localeCompare(b.interaction_date))
          .map(e => ({ x: dateToDays(e.interaction_date.slice(0, 10)), y: e.score })),
        borderColor: CHART_COLORS[i % CHART_COLORS.length],
        backgroundColor: 'transparent',
        borderWidth: 1.5,
        tension: 0,
        pointRadius: 3,
        pointHoverRadius: 5,
        spanGaps: false,
        fill: false,
        order: i + 1,
      }));

      chartRef.current?.destroy();
      chartRef.current = null;

      const C = (window as any).Chart;
      if (!C) return;

      chartRef.current = new C(canvasRef.current, {
        type: 'line',
        data: { datasets: [avgDataset, ...memberDatasets] },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'nearest', intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: '#2D244B',
              borderColor: '#3E335F',
              borderWidth: 1,
              titleColor: '#CDC2EE',
              bodyColor: '#fff',
              padding: 10,
              callbacks: {
                title: (items: any[]) => items.length ? fmtDays(items[0].parsed.x) : '',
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
                color: '#CDC2EE',
                font: { size: 10 },
                callback: (val: any) => fmtDays(+val),
              },
            },
            y: {
              min: 1,
              max: 10,
              border: { display: false },
              grid: {
                color: (ctx: any) => {
                  const v = ctx.tick?.value;
                  return (v === 3 || v === 6 || v === 9) ? '#4A3F70' : '#3E335F';
                },
              },
              ticks: {
                stepSize: 1,
                color: '#CDC2EE',
                font: { size: 10 },
                callback: (v: any) => Number.isInteger(+v) ? v : '',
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
  }, [members, teamAvg, weeks]);

  function toggleDataset(idx: number) {
    if (!chartRef.current) return;
    const meta = chartRef.current.getDatasetMeta(idx);
    meta.hidden = !meta.hidden;
    chartRef.current.update();
    setHiddenIdx(prev => {
      const next = new Set(prev);
      meta.hidden ? next.add(idx) : next.delete(idx);
      return next;
    });
  }

  const legendItems = [
    { label: `Team avg ${teamAvg !== null ? teamAvg.toFixed(1) : '—'}`, color: '#FFFFFF', isAvg: true },
    ...members.map((m, i) => ({
      label: m.name.split(' ')[0],
      color: CHART_COLORS[i % CHART_COLORS.length],
      isAvg: false,
    })),
  ];

  if (!members.length) return null;

  return (
    <div style={{ backgroundColor: theme.surface, borderRadius: 12, border: '1px solid #3E335F' }}>
      <div style={{ height: 200, padding: '16px 12px 8px 4px' }}>
        <canvas ref={canvasRef} />
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-2 px-4 pb-4">
        {legendItems.map((item, i) => (
          <button
            key={i}
            onClick={() => toggleDataset(i)}
            className="flex items-center gap-1.5 text-xs transition-opacity"
            style={{ opacity: hiddenIdx.has(i) ? 0.3 : 1, color: '#CDC2EE' }}
          >
            {item.isAvg ? (
              <span style={{ display: 'inline-block', width: 14, height: 2.5, backgroundColor: item.color, borderRadius: 2, flexShrink: 0 }} />
            ) : (
              <span style={{ display: 'inline-block', width: 7, height: 7, backgroundColor: item.color, borderRadius: '50%', flexShrink: 0 }} />
            )}
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function MemberRow({ member }: { member: MemberWithTrend }) {
  const navigate = useNavigate();
  const lastScore = member.lastEntry?.score ?? null;
  const prevScore = member.entries.length >= 2
    ? member.entries[member.entries.length - 2].score
    : null;

  return (
    <div
      className="flex items-center gap-3 py-3 px-4 border-b border-line last:border-0 cursor-pointer hover:bg-card/40 transition"
      onClick={() => navigate(`/members/${member.id}`)}
    >
      <div className="w-8 h-8 rounded-full bg-card flex items-center justify-center text-xs font-bold text-ink-mid shrink-0">
        {member.name.charAt(0).toUpperCase()}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-white truncate">{member.name}</p>
        <p className="text-xs text-ink-mute">
          {member.lastEntry ? formatDate(member.lastEntry.interaction_date) : 'No entries'}
        </p>
      </div>

      {/* Last 2 scores */}
      <div className="flex items-center gap-1.5 shrink-0">
        {prevScore !== null && (
          <span className="text-sm font-bold opacity-45" style={{ color: scoreColor(prevScore) }}>{prevScore}</span>
        )}
        {lastScore !== null && (
          <span className="text-base font-black" style={{ color: scoreColor(lastScore) }}>{lastScore}</span>
        )}
        {!lastScore && <span className="text-ink-mute text-sm">—</span>}
        <span className="text-sm font-bold ml-1" style={{ color: trendColor(member.trend as 'up' | 'down' | 'stable') }}>
          {trendArrow(member.trend as 'up' | 'down' | 'stable')}
        </span>
      </div>

      {/* Sparkline */}
      <div className="w-16 h-8 shrink-0">
        {member.entries.length >= 2 && (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={member.entries.slice(-8).map(e => ({ s: e.score }))}>
              <Line
                type="monotone"
                dataKey="s"
                stroke={lastScore ? scoreColor(lastScore) : '#76679F'}
                strokeWidth={1.5}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}

export default function TeamDashboard() {
  const navigate = useNavigate();
  const [range, setRange] = useState<Range>('4w');
  const rangeObj = RANGES.find(r => r.value === range)!;

  const { data: teams, isLoading } = useQuery({ queryKey: ['teams'], queryFn: getMyTeams });
  const teamId = teams?.[0]?.id;

  const { data: summary, isLoading: summaryLoading } = useQuery({
    queryKey: ['team-summary', teamId, rangeObj.days],
    queryFn: () => getTeamSummary(teamId!, rangeObj.days),
    enabled: !!teamId,
  });

  const members = summary?.members ?? [];

  const leanIn = members.filter(m => m.trend === 'down' || (m.recentAvg !== null && m.recentAvg < 5));
  const leanOut = members.filter(m => m.trend === 'up' || (m.recentAvg !== null && m.recentAvg >= 7));
  const stable = members.filter(m =>
    !leanIn.find(x => x.id === m.id) && !leanOut.find(x => x.id === m.id)
  );

  // Team average = the average of each person's latest score, so it never
  // goes blank when the last check-ins are more than two weeks old. It uses
  // the 90-day summary (the same one the Roster loads), so it does not move
  // when the chart range changes.
  const { data: heroSummary } = useQuery({
    queryKey: ['team-summary', teamId],
    queryFn: () => getTeamSummary(teamId!),
    enabled: !!teamId,
  });
  const heroMembers = heroSummary?.members ?? members;
  const latestEntries = heroMembers
    .map(m => m.lastEntry)
    .filter((e): e is NonNullable<typeof e> => e !== null);
  const teamAvg = latestEntries.length
    ? latestEntries.reduce((s, e) => s + e.score, 0) / latestEntries.length
    : null;
  const latestDate = latestEntries.length
    ? latestEntries.map(e => e.interaction_date).sort().slice(-1)[0]
    : null;

  if (isLoading || summaryLoading) {
    return (
      <Layout>
        <div className="space-y-4 mt-4">
          <div className="h-32 bg-card/50 rounded-2xl animate-pulse" />
          <div className="h-48 bg-card/50 rounded-2xl animate-pulse" />
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-lg mx-auto space-y-5 pb-20">
        {/* Team avg hero */}
        <div className="bg-surface border border-line rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <div>
              {teams?.[0]?.name && (
                <p className="text-sm font-bold text-white mb-1">{teams[0].name}</p>
              )}
              <p className="text-xs font-semibold text-ink-mute uppercase tracking-wider">Team Average</p>
              <div className="flex items-baseline gap-2 mt-1">
                <span
                  className="font-black leading-none"
                  style={{
                    fontSize: 64,
                    color: teamAvg !== null ? scoreColor(teamAvg) : '#76679F',
                    textShadow: teamAvg !== null ? `0 0 40px ${scoreColor(teamAvg)}50` : undefined,
                  }}
                >
                  {teamAvg !== null ? teamAvg.toFixed(1) : '—'}
                </span>
              </div>
              <p className="text-xs text-ink-mute mt-2">
                {teamAvg !== null && latestDate
                  ? `From each person's latest check-in, as of ${formatDate(latestDate)}` +
                    (latestEntries.length < heroMembers.length
                      ? ` (${latestEntries.length} of ${heroMembers.length} people)`
                      : '')
                  : 'No check-ins yet'}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-ink-mute">{members.length} members</p>
              <button
                onClick={() => navigate('/roster')}
                className="mt-2 text-xs text-ink-mute hover:text-white border border-edge px-2 py-1 rounded-lg transition"
              >
                Roster →
              </button>
            </div>
          </div>
        </div>

        {/* Trend chart */}
        {members.length > 0 && (
          <div className="space-y-2">
            {/* Range toggle */}
            <div
              className="flex gap-1 rounded-xl p-1"
              style={{ backgroundColor: '#2D244B', border: '1px solid #3E335F' }}
            >
              {RANGES.map(r => (
                <button
                  key={r.value}
                  onClick={() => setRange(r.value)}
                  className="flex-1 py-1.5 text-xs font-semibold rounded-lg transition"
                  style={
                    range === r.value
                      ? { backgroundColor: 'white', color: 'black' }
                      : { color: '#CDC2EE' }
                  }
                >
                  {r.label}
                </button>
              ))}
            </div>
            <TeamTrendChart members={members} teamAvg={teamAvg} weeks={rangeObj.weeks} />
          </div>
        )}

        {/* Direction buckets: trend only, never a judgement of the score */}
        {leanIn.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full" style={{ background: theme.accentLt }} />
              <p className="text-xs font-semibold text-ink-mid uppercase tracking-wider">Trending down</p>
            </div>
            <div className="bg-surface border border-line rounded-2xl overflow-hidden">
              {leanIn.map(m => <MemberRow key={m.id} member={m} />)}
            </div>
          </div>
        )}

        {stable.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full" style={{ background: theme.textMute }} />
              <p className="text-xs font-semibold text-ink-mid uppercase tracking-wider">Steady</p>
            </div>
            <div className="bg-surface border border-line rounded-2xl overflow-hidden">
              {stable.map(m => <MemberRow key={m.id} member={m} />)}
            </div>
          </div>
        )}

        {leanOut.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full" style={{ background: theme.accent }} />
              <p className="text-xs font-semibold text-ink-mid uppercase tracking-wider">Trending up</p>
            </div>
            <div className="bg-surface border border-line rounded-2xl overflow-hidden">
              {leanOut.map(m => <MemberRow key={m.id} member={m} />)}
            </div>
          </div>
        )}

        {members.length === 0 && (
          <div className="text-center py-16 text-ink-mute text-sm">
            <p>No team members yet.</p>
            <button
              onClick={() => navigate('/roster')}
              className="mt-3 text-white underline"
            >
              Go to Roster
            </button>
          </div>
        )}

        {/* FAB */}
        <button
          onClick={() => navigate('/log')}
          className="fixed bottom-6 right-6 w-14 h-14 bg-accent text-white rounded-full flex items-center justify-center text-2xl font-bold shadow-lg hover:bg-accent-hover transition z-40"
          title="Log a score"
        >
          +
        </button>
      </div>
    </Layout>
  );
}

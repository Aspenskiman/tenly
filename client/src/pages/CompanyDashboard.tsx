import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AreaChart, Area, ResponsiveContainer, YAxis, Tooltip, XAxis } from 'recharts';
import Layout from '../components/Layout';
import { getCompanyOverview, TeamOverview, Trend, WeeklyPoint } from '../api/company';
import { theme } from '../lib/theme';
import { trendArrow } from '../lib/scores';

// Company health, never leader performance. Teams are alphabetical, shown
// by name only, with the same violet for every team. No ranking, no
// colouring by score, no member names, no leader names, no alerts.

const PERIODS = [
  { days: 30, label: '30d' },
  { days: 90, label: '90d' },
  { days: 180, label: '180d' },
];

function trendLabel(t: Trend): string {
  if (t === 'up') return 'Trending up';
  if (t === 'down') return 'Trending down';
  if (t === 'stable') return 'Steady';
  return 'Not enough signals yet';
}

function fmt(n: number | null, digits = 1): string {
  return n === null ? '—' : n.toFixed(digits);
}

function pct(n: number | null): string {
  return n === null ? '—' : `${Math.round(n * 100)}%`;
}

function weekLabel(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function TrendChart({ points, height, id, showAxis }: { points: WeeklyPoint[]; height: number; id: string; showAxis?: boolean }) {
  const data = points.filter(p => p.average !== null).map(p => ({ week: weekLabel(p.weekStart), s: p.average }));
  if (data.length < 2) {
    return (
      <div style={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: theme.textMute, fontSize: 12 }}>Not enough signals for a trend line yet</p>
      </div>
    );
  }
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={theme.accent} stopOpacity={0.35} />
              <stop offset="100%" stopColor={theme.accent} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <YAxis domain={[1, 10]} hide />
          {showAxis && <XAxis dataKey="week" tick={{ fill: theme.textMute, fontSize: 10 }} axisLine={false} tickLine={false} />}
          <Tooltip
            contentStyle={{ background: theme.surface, border: `1px solid ${theme.border}`, borderRadius: 8, color: '#fff', fontSize: 12 }}
            formatter={(v: number) => [v.toFixed(1), 'Weekly average']}
            labelFormatter={(l) => `Week of ${l}`}
          />
          <Area type="monotone" dataKey="s" stroke={theme.accentLt} strokeWidth={2} fill={`url(#${id})`} dot={false} activeDot={{ r: 4, fill: theme.accentLt, strokeWidth: 0 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl px-5 py-4 flex-1 min-w-[140px]" style={{ background: theme.card, border: `1px solid ${theme.border}` }}>
      <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: theme.textMute }}>{label}</p>
      <p className="text-3xl font-black text-white mt-1" style={{ letterSpacing: '-0.03em' }}>{value}</p>
      {sub && <p className="text-xs mt-1" style={{ color: theme.textMid }}>{sub}</p>}
    </div>
  );
}

function TeamCard({ team }: { team: TeamOverview }) {
  return (
    <div className="rounded-2xl overflow-hidden flex flex-col" style={{ background: theme.card, border: `1px solid ${theme.border}` }}>
      <div className="px-5 pt-4 pb-2 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-white truncate">{team.name}</p>
          <p className="text-xs mt-0.5" style={{ color: theme.textMute }}>
            {team.memberCount} member{team.memberCount === 1 ? '' : 's'} · {pct(team.participation)} checked in
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-2xl font-black text-white" style={{ letterSpacing: '-0.03em' }}>{fmt(team.average)}</p>
          <p className="text-[11px]" style={{ color: theme.textMid }}>
            {trendArrow(team.trend === 'insufficient_data' ? 'stable' : team.trend)} {trendLabel(team.trend)}
          </p>
        </div>
      </div>
      <TrendChart points={team.weekly} height={72} id={`t-${team.id}`} />
    </div>
  );
}

export default function CompanyDashboard() {
  const [days, setDays] = useState(30);
  const { data, isLoading, isError } = useQuery({
    queryKey: ['company-overview', days],
    queryFn: () => getCompanyOverview(days),
  });

  return (
    <Layout>
      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '20px 0 60px' }} className="space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h1 className="text-xl font-black text-white">Company picture</h1>
            <p className="text-xs mt-0.5" style={{ color: theme.textMute }}>
              Team member names are never shared with company leadership.
            </p>
          </div>
          <div className="flex gap-0.5 p-0.5 rounded-xl" style={{ background: theme.card, border: `1px solid ${theme.border}` }}>
            {PERIODS.map(p => (
              <button
                key={p.days}
                onClick={() => setDays(p.days)}
                className="px-3 py-1.5 text-xs font-bold rounded-lg transition"
                style={days === p.days
                  ? { background: 'rgba(124,111,247,0.2)', color: theme.accentLt }
                  : { color: theme.textMute }}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {isLoading && (
          <div className="space-y-4">
            <div className="h-24 rounded-2xl animate-pulse" style={{ background: theme.card }} />
            <div className="h-48 rounded-2xl animate-pulse" style={{ background: theme.card }} />
          </div>
        )}

        {isError && (
          <p className="text-sm" style={{ color: theme.textMid }}>Couldn't load the company picture. Try again in a moment.</p>
        )}

        {data && (
          <>
            <div className="flex gap-3 flex-wrap">
              <Stat label="Company average" value={fmt(data.average)} sub={trendLabel(data.trend)} />
              <Stat label="Teams" value={String(data.teamCount)} />
              <Stat label="Team members" value={String(data.memberCount)} />
              <Stat label="Checked in" value={pct(data.participation)} sub={`in the last ${data.days} days`} />
            </div>

            <div className="rounded-2xl p-5" style={{ background: theme.card, border: `1px solid ${theme.border}` }}>
              <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: theme.textMute }}>Company trend</p>
              <p className="text-xs mb-2" style={{ color: theme.textMid }}>Weekly average across all linked teams</p>
              <TrendChart points={data.weekly} height={180} id="company" showAxis />
            </div>

            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest mb-3" style={{ color: theme.textMute }}>Teams</p>
              {data.teams.length === 0 ? (
                <p className="text-sm" style={{ color: theme.textMid }}>No teams yet.</p>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
                  {data.teams.map(t => <TeamCard key={t.id} team={t} />)}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}

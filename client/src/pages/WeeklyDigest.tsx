import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import Layout from '../components/Layout';
import { getMyTeams, getTeamSummary, MemberWithTrend } from '../api/teams';
import { formatDate, scoreColor, trendArrow, trendColor } from '../lib/scores';
import { theme } from '../lib/theme';

const DAY_MS = 24 * 60 * 60 * 1000;
// Trends compare the last 14 days with the 14 before (server trendService).
const TREND_WINDOW_DAYS = 14;

function daysSince(dateStr: string): number {
  return Math.floor((Date.now() - new Date(dateStr).getTime()) / DAY_MS);
}

function lastScoredLabel(dateStr: string): string {
  const days = daysSince(dateStr);
  const when = days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
  return `Last score ${formatDate(dateStr)} (${when})`;
}

function hasTrend(member: MemberWithTrend): member is MemberWithTrend & { trend: 'up' | 'down' | 'stable' } {
  return member.trend !== 'insufficient_data';
}

function DigestMemberRow({ member }: { member: MemberWithTrend }) {
  const navigate = useNavigate();
  const last = member.lastEntry;

  return (
    <div
      className="flex items-center gap-3 py-3.5 px-4 border-b border-line last:border-0 cursor-pointer hover:bg-card/40 transition"
      onClick={() => navigate(`/members/${member.id}`)}
    >
      <div className="w-8 h-8 rounded-full bg-card flex items-center justify-center text-xs font-bold text-ink-mid shrink-0">
        {member.name.charAt(0).toUpperCase()}
      </div>

      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-white truncate">{member.name}</p>
        <p className="text-xs text-ink-mute truncate">
          {last ? lastScoredLabel(last.interaction_date) : 'No scores in the last 90 days'}
        </p>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {last && (
          <span className="text-lg font-black" style={{ color: scoreColor(last.score) }}>
            {last.score}
          </span>
        )}
        {hasTrend(member) && (
          <span className="text-sm font-bold" style={{ color: trendColor(member.trend) }}>
            {trendArrow(member.trend)}
          </span>
        )}
      </div>
    </div>
  );
}

function DigestSection({
  label,
  dot,
  hint,
  members,
}: {
  label: string;
  dot: string;
  hint?: string;
  members: MemberWithTrend[];
}) {
  if (members.length === 0) return null;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <div className="w-2 h-2 rounded-full" style={{ background: dot }} />
        <p className="text-xs font-semibold text-ink-mid uppercase tracking-wider">{label}</p>
      </div>
      {hint && <p className="text-xs text-ink-mute">{hint}</p>}
      <div className="bg-surface border border-line rounded-2xl overflow-hidden">
        {members.map(m => <DigestMemberRow key={m.id} member={m} />)}
      </div>
    </div>
  );
}

export default function WeeklyDigest() {
  const navigate = useNavigate();

  const { data: teams, isLoading } = useQuery({ queryKey: ['teams'], queryFn: getMyTeams });
  const teamId = teams?.[0]?.id;

  const { data: summary, isLoading: summaryLoading } = useQuery({
    queryKey: ['team-summary', teamId],
    queryFn: () => getTeamSummary(teamId!),
    enabled: !!teamId,
  });

  const members = summary?.members ?? [];

  function hasThreeConsecutiveDrops(member: MemberWithTrend): boolean {
    const scores = member.entries.slice(-3).map(e => e.score);
    if (scores.length < 3) return false;
    return scores[1] < scores[0] && scores[2] < scores[1];
  }

  // Anyone without a trend (no score in the last 2 weeks, or too few scores
  // to compare) gets an honest section of their own instead of "Steady".
  const withTrend = members.filter(hasTrend);
  const notScoredRecently = members.filter(m =>
    !hasTrend(m) &&
    (!m.lastEntry || daysSince(m.lastEntry.interaction_date) >= TREND_WINDOW_DAYS)
  );
  const tooEarly = members.filter(m => !hasTrend(m) && !notScoredRecently.includes(m));

  const needsAttention = withTrend.filter(m =>
    (m.trend === 'down' && m.recentAvg !== null && m.recentAvg < 6) ||
    hasThreeConsecutiveDrops(m)
  );
  function hasThreeConsecutiveRises(member: MemberWithTrend): boolean {
    const scores = member.entries.slice(-3).map(e => e.score);
    if (scores.length < 3) return false;
    return scores[1] > scores[0] && scores[2] > scores[1];
  }

  const doingWell = withTrend.filter(m => !needsAttention.includes(m) && hasThreeConsecutiveRises(m));
  const holdingSteady = withTrend.filter(m => !needsAttention.includes(m) && !doingWell.includes(m));

  const today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  if (isLoading || summaryLoading) {
    return (
      <Layout>
        <div className="space-y-4 mt-4">
          <div className="h-16 bg-card/50 rounded-2xl animate-pulse" />
          <div className="h-40 bg-card/50 rounded-2xl animate-pulse" />
          <div className="h-40 bg-card/50 rounded-2xl animate-pulse" />
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="max-w-lg mx-auto space-y-5 pb-20">

        {/* Header */}
        <div className="pt-1">
          <h1 className="text-xl font-black text-white">Weekly Digest</h1>
          <p className="text-xs text-ink-mute mt-0.5">{today}</p>
        </div>

        <DigestSection label="Trending down" dot={theme.accentLt} members={needsAttention} />
        <DigestSection label="Steady" dot={theme.textMute} members={holdingSteady} />
        <DigestSection label="Trending up" dot={theme.accent} members={doingWell} />
        <DigestSection
          label="No score in the last 2 weeks"
          dot={theme.textMute}
          hint="Trends need a score in the last 2 weeks. Log one after your next 1:1."
          members={notScoredRecently}
        />
        <DigestSection
          label="Too early for a trend"
          dot={theme.textMute}
          hint="A trend shows once there are scores in two back-to-back 2-week periods."
          members={tooEarly}
        />

        {members.length === 0 && (
          <div className="text-center py-16 text-ink-mute text-sm">
            <p>No team members yet.</p>
            <button onClick={() => navigate('/roster')} className="mt-3 text-white underline">
              Go to Roster
            </button>
          </div>
        )}

      </div>
    </Layout>
  );
}

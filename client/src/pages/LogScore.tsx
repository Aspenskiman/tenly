import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Layout from '../components/Layout';
import { getMyTeams, getTeamSummary, logEntry, getMemberEntries, MemberWithTrend } from '../api/teams';
import { scoreColor, scoreTextColor, formatDate } from '../lib/scores';
import { theme } from '../lib/theme';
import { startLicense } from '../api/billing';

const SUGGESTIONS: Record<number, string> = {
  1: "You're already showing up for them. Is there anything they need right now?",
  2: "What's been the hardest part of this week?",
  3: "What would make next week even slightly better?",
  4: "What's one thing that would help you feel more supported right now?",
  5: "What would have made this week a 5 instead of a 4?",
  6: "What kept you from a 7 this week?",
  7: "What's been working well for you lately?",
  8: "What's been energizing you this week?",
  9: "What made this week so strong?",
  10: "What made this a perfect week — what do we protect?",
};

function getTeachingLine(score: number): string {
  if (score >= 9) return "High scores deserve curiosity too. Ask what made this week different.";
  if (score >= 7) return "Doing well doesn't mean nothing to explore. Ask what's working.";
  if (score >= 4) return "Ask what would have made it one higher. Then just listen.";
  return "They showed you something real. Respond with presence, not a plan.";
}

export default function LogScore() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const qc = useQueryClient();

  const preselectedId = searchParams.get('memberId');
  const preselectedName = searchParams.get('memberName');

  const [selectedMemberId, setSelectedMemberId] = useState(preselectedId ?? '');
  const [score, setScore] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [saved, setSaved] = useState(false);
  const [showNotePrompt, setShowNotePrompt] = useState(false);

  const { data: teams } = useQuery({ queryKey: ['teams'], queryFn: getMyTeams });
  const teamId = teams?.[0]?.id;

  const { data: summary } = useQuery({
    queryKey: ['team-summary', teamId],
    queryFn: () => getTeamSummary(teamId!),
    enabled: !!teamId,
  });

  const members = summary?.members ?? [];
  const selectedMember = members.find(m => m.id === selectedMemberId);

  // Recent entries for the selected member (last 3)
  const { data: recentEntries } = useQuery({
    queryKey: ['entries', selectedMemberId],
    queryFn: () => getMemberEntries(selectedMemberId, 30),
    enabled: !!selectedMemberId,
  });

  const last3 = (recentEntries ?? []).slice(-3).reverse();

  const logMutation = useMutation({
    mutationFn: () => logEntry(selectedMemberId, {
      score: score!,
      notes: notes.trim() || undefined,
      interaction_date: new Date().toISOString(),
    }),
    onSuccess: () => {
      const hadNoNotes = !notes.trim();
      qc.invalidateQueries({ queryKey: ['team-summary'] });
      qc.invalidateQueries({ queryKey: ['entries', selectedMemberId] });
      setSaved(true);
      setScore(null);
      setNotes('');
      if (hadNoNotes) setShowNotePrompt(true);
      setTimeout(() => {
        setSaved(false);
        setShowNotePrompt(false);
        navigate('/roster');
      }, hadNoNotes ? 2500 : 1200);
    },
  });

  const activeColor = score ? scoreColor(score) : theme.disabledText;

  return (
    <Layout>
      <div className="max-w-sm mx-auto space-y-6 pb-20">
        {/* Header */}
        <div>
          <h1 className="text-xl font-black text-white">Log a Score</h1>
          <p className="text-xs text-ink-mute mt-0.5">After every 1:1. One number. Real signal.</p>
        </div>

        {/* Member selector */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-ink-mid uppercase tracking-wider">Team member</label>
          <select
            value={selectedMemberId}
            onChange={e => { setSelectedMemberId(e.target.value); setScore(null); setNotes(''); }}
            className="w-full px-3 py-3 bg-surface border border-edge rounded-xl text-white text-sm focus:outline-none focus:border-accent-light appearance-none"
          >
            <option value="">Select a member…</option>
            {members.map(m => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </div>

        {/* Recent scores (last 3) */}
        {selectedMemberId && last3.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-ink-mid uppercase tracking-wider mb-2">Recent</p>
            <div className="flex gap-2">
              {last3.map((e, i) => (
                <div
                  key={e.id}
                  className={`flex-1 bg-surface border rounded-xl p-3 text-center ${i === 0 ? 'border-edge' : 'border-line opacity-75'}`}
                >
                  <span className="text-2xl font-black" style={{ color: scoreColor(e.score) }}>{e.score}</span>
                  <p className="text-xs text-ink-mute mt-0.5">{formatDate(e.interaction_date)}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Score grid */}
        {selectedMemberId && (
          <div className="space-y-2">
            <label className="text-xs font-semibold text-ink-mid uppercase tracking-wider">
              {`How is ${selectedMember?.name.split(' ')[0] ?? 'your team member'}'s whole life this week?`}
            </label>
            <div className="grid grid-cols-5 gap-2">
              {[1,2,3,4,5,6,7,8,9,10].map(n => {
                const color = scoreColor(n);
                const isSelected = score === n;
                return (
                  <button
                    key={n}
                    onClick={() => setScore(n)}
                    className={`h-14 rounded-xl text-lg font-black transition-all border-2 ${
                      isSelected
                        ? 'border-transparent scale-105'
                        : 'border-edge text-ink-mid hover:border-accent-light hover:text-white bg-surface'
                    }`}
                    style={isSelected ? {
                      backgroundColor: color,
                      borderColor: color,
                      color: scoreTextColor(n),
                      outline: '1px solid rgba(255,255,255,0.2)',
                      outlineOffset: '-1px',
                    } : {}}
                  >
                    {n}
                  </button>
                );
              })}
            </div>

            {/* Conversation suggestion card */}
            {score && (
              <div
                key={score}
                className="rounded-lg px-4 py-3"
                style={{
                  backgroundColor: theme.card,
                  border: `1px solid ${theme.border}`,
                  borderLeftWidth: '3px',
                  borderLeftColor: scoreColor(score),
                  animation: 'fadeIn 0.15s ease',
                }}
              >
                <p className="text-sm italic text-ink-mid">{SUGGESTIONS[score]}</p>
              </div>
            )}

            {/* Teaching moment */}
            {score && (
              <div className="text-center space-y-1 pt-1">
                <p className="text-xs" style={{ color: '#ABA0D0' }}>
                  {getTeachingLine(score)}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Notes */}
        {score !== null && (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-ink-mid uppercase tracking-wider">What do you want to remember from this conversation?</label>
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Even one sentence helps you remember what mattered."
              className="w-full px-3 py-2.5 bg-surface border border-edge rounded-xl text-sm text-white placeholder:text-ink-mute focus:outline-none focus:border-accent-light resize-none"
            />
            <p className="text-xs text-ink-mute text-right">{notes.length}/500</p>
          </div>
        )}

        {/* Save button */}
        <button
          onClick={() => logMutation.mutate()}
          disabled={!selectedMemberId || score === null || logMutation.isPending || saved}
          className="w-full py-4 rounded-xl font-black text-base transition-all"
          style={
            score !== null && selectedMemberId
              ? { backgroundColor: activeColor, color: scoreTextColor(score) }
              : { backgroundColor: theme.disabledBg, color: theme.disabledText }
          }
        >
          {saved ? '✓ Logged' : logMutation.isPending ? 'Logging…' : score !== null ? `Log ${score}/10` : 'Select a score'}
        </button>

        {/* Free period over and no license yet */}
        {(logMutation.error as any)?.response?.status === 402 && (
          <div className="bg-surface border border-line rounded-xl p-4 space-y-3">
            <p className="text-sm text-white">{(logMutation.error as any).response.data?.error}</p>
            <button
              onClick={async () => {
                try {
                  const r = await startLicense('/log');
                  if (r.kind === 'checkout') window.location.href = r.url;
                } catch { /* the message above already explains */ }
              }}
              className="w-full py-2.5 text-sm bg-accent text-white font-semibold rounded-xl hover:bg-accent-hover transition"
            >
              Start license $5.99/mo
            </button>
          </div>
        )}

        {/* Soft no-notes prompt */}
        {showNotePrompt && (
          <p className="text-xs text-center" style={{ color: '#ABA0D0' }}>
            A quick note now saves the conversation later.
          </p>
        )}

        {/* Cancel */}
        <button
          onClick={() => navigate('/roster')}
          className="w-full py-2 text-sm text-ink-mute hover:text-white transition"
        >
          Cancel
        </button>
      </div>
    </Layout>
  );
}

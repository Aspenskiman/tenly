import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import Layout from '../components/Layout';
import UpgradeModal from '../components/UpgradeModal';
import {
  getMyTeams, getTeamSummary, addMember, archiveMember,
  Team, MemberWithTrend,
} from '../api/teams';
import { scoreColor, trendArrow, trendColor, formatDate } from '../lib/scores';
import ScoreSparkline from '../components/ScoreSparkline';
import { useAuth } from '../context/AuthContext';
import { INCLUDED_MEMBERS, EXTRA_MEMBER_PRICE, extraMemberCost, formatTrialEnd, dollars } from '../lib/billing';
import { getSeats, buySeats, startLicense, openBillingPortal, SeatStatus } from '../api/billing';

const PENDING_KEY = 'pendingMember';

type Blocked = { code: 'SEAT_LIMIT' | 'LICENSE_REQUIRED'; message: string; seats: SeatStatus };

/** Shown in place of the add form when the server says member N+1 needs payment. */
function SeatPrompt({ blocked, onPaid, onCancel }: {
  blocked: Blocked;
  onPaid: () => void;
  onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const s = blocked.seats;
  const extra = dollars(s.extraMemberPriceCents);
  const leader = dollars(s.leaderPriceCents);
  const trialEnd = formatTrialEnd(s.trialEndsAt);
  const needsLicense = blocked.code === 'LICENSE_REQUIRED';
  const firstPayment = !s.hasSubscription;

  async function pay() {
    setBusy(true);
    setError(null);
    try {
      const result = needsLicense ? await startLicense('/roster') : await buySeats(1, '/roster');
      if (result.kind === 'checkout') {
        window.location.href = result.url;
        return;
      }
      onPaid();
    } catch (err: any) {
      setError(err?.response?.data?.error ?? 'Payment could not start. Please try again.');
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-white">{blocked.message}</p>
      {needsLicense ? (
        <p className="text-xs" style={{ color: '#ABA0D0' }}>
          Your leader license is {leader}/mo and covers {s.includedMembers} team members. Each one past that is {extra}/mo.
        </p>
      ) : firstPayment && s.inFreePeriod ? (
        <p className="text-xs" style={{ color: '#ABA0D0' }}>
          You'll add a card now. Nothing is charged until your free period ends{trialEnd ? ` on ${trialEnd}` : ''}. Then it's {leader}/mo for your license plus {extra}/mo for this member.
        </p>
      ) : firstPayment ? (
        <p className="text-xs" style={{ color: '#ABA0D0' }}>
          That's {leader}/mo for your license plus {extra}/mo for this member, starting today.
        </p>
      ) : (
        <p className="text-xs" style={{ color: '#ABA0D0' }}>
          We'll add {extra}/mo to your card on file{s.inFreePeriod && trialEnd ? `, first charged ${trialEnd}` : ''}.
        </p>
      )}
      {error && <p className="text-xs" style={{ color: '#F87171' }}>{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 py-2.5 text-sm border border-edge text-ink-mid rounded-xl hover:border-accent-light transition"
        >
          Not now
        </button>
        <button
          type="button"
          onClick={pay}
          disabled={busy}
          className="flex-1 py-2.5 text-sm bg-accent text-white font-semibold rounded-xl disabled:opacity-40 hover:bg-accent-hover transition"
        >
          {busy ? 'Opening…' : needsLicense ? `Start license ${leader}/mo` : `Add a seat ${extra}/mo`}
        </button>
      </div>
    </div>
  );
}

function MemberRow({ member, onLog, onArchive }: {
  member: MemberWithTrend;
  onLog: (m: MemberWithTrend) => void;
  onArchive: (id: string) => void;
}) {
  const navigate = useNavigate();
  const lastScore = member.lastEntry?.score ?? null;
  const lastDate = member.lastEntry?.interaction_date ?? null;

  return (
    <div className="flex items-center gap-3 py-3 border-b border-line last:border-0">
      {/* Avatar */}
      <div className="w-9 h-9 rounded-full bg-card flex items-center justify-center text-sm font-bold text-ink-mid shrink-0">
        {member.name.charAt(0).toUpperCase()}
      </div>

      {/* Name + last check-in */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-white truncate">{member.name}</p>
        <p className="text-xs text-ink-mute">
          {lastDate ? (
            <><span className="hidden sm:inline">Last check-in </span>{formatDate(lastDate)}</>
          ) : 'No check-ins yet'}
        </p>
      </div>

      {/* Last 4 scores, oldest to newest */}
      {member.entries.length > 0 && <ScoreSparkline entries={member.entries} />}

      {/* Score + trend */}
      <div className="flex items-center gap-2 shrink-0">
        {lastScore !== null ? (
          <div className={`flex items-center gap-1`}>
            <span className="text-lg font-black" style={{ color: scoreColor(lastScore) }}>{lastScore}</span>
            <span className="text-xs font-bold" style={{ color: trendColor(member.trend as 'up' | 'down' | 'stable') }}>
              {trendArrow(member.trend as 'up' | 'down' | 'stable')}
            </span>
          </div>
        ) : (
          <span className="text-xs text-ink-mute">—</span>
        )}
        {member.recentAvg !== null && (
          <span className="text-xs text-ink-mute hidden sm:block">
            avg {member.recentAvg.toFixed(1)}
          </span>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          onClick={() => onLog(member)}
          className="px-2.5 py-1 text-xs bg-accent text-white font-semibold rounded-lg hover:bg-accent-hover transition"
        >
          Log
        </button>
        <button
          onClick={() => navigate(`/members/${member.id}`)}
          className="px-2.5 py-1 text-xs border border-edge text-ink-mid rounded-lg hover:border-accent-light hover:text-white transition"
        >
          View
        </button>
        <button
          onClick={() => {
            if (confirm(`Archive ${member.name}? Their history will be preserved.`)) {
              onArchive(member.id);
            }
          }}
          className="p-1 text-ink-mute hover:text-orange-400 transition text-xs"
          title="Archive"
        >
          ×
        </button>
      </div>
    </div>
  );
}

function AddMemberModal({ teamId, memberCount, billingExempt, seats, onClose, onAdded, onUpgradeRequired }: {
  teamId: string;
  memberCount: number;
  billingExempt: boolean;
  seats: SeatStatus | undefined;
  onClose: () => void;
  onAdded: () => void;
  onUpgradeRequired: () => void;
}) {
  const [name, setName] = useState('');
  const [isPending, setIsPending] = useState(false);
  const [blocked, setBlocked] = useState<Blocked | null>(null);
  const qc = useQueryClient();

  async function handleAdd() {
    if (!name.trim()) return;
    setIsPending(true);
    try {
      await addMember(teamId, { name: name.trim() });
      qc.invalidateQueries({ queryKey: ['teams'] });
      qc.invalidateQueries({ queryKey: ['seats'] });
      onAdded();
      onClose();
    } catch (err: any) {
      const status = err?.response?.status;
      const data = err?.response?.data;
      const errorCode = data?.error;
      if (status === 402 && (data?.code === 'SEAT_LIMIT' || data?.code === 'LICENSE_REQUIRED')) {
        // Keep the name so we can add them once Stripe Checkout sends the leader back.
        localStorage.setItem(PENDING_KEY, JSON.stringify({ teamId, name: name.trim() }));
        setBlocked({ code: data.code, message: data.error, seats: data.seats });
      } else if (status === 403 || errorCode === 'UPGRADE_REQUIRED') {
        // Save pending member so we can auto-add after upgrade
        localStorage.setItem('pendingMember', JSON.stringify({
          teamId,
          name: name.trim(),
        }));
        onClose();
        onUpgradeRequired();
      }
    } finally {
      setIsPending(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/70 flex items-end sm:items-center justify-center z-50 p-4">
      <form
        onSubmit={e => { e.preventDefault(); if (!isPending) handleAdd(); }}
        className="bg-surface border border-line rounded-2xl w-full max-w-sm p-5 space-y-4"
      >
        <h3 className="text-base font-bold text-white">Add team member</h3>
        {blocked ? (
          <SeatPrompt
            blocked={blocked}
            onCancel={() => { localStorage.removeItem(PENDING_KEY); onClose(); }}
            onPaid={() => { localStorage.removeItem(PENDING_KEY); setBlocked(null); handleAdd(); }}
          />
        ) : (<>
        <div className="space-y-3">
          <input
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Name *"
            className="w-full px-3 py-2.5 bg-card border border-edge rounded-xl text-sm text-white placeholder:text-ink-mute focus:outline-none focus:border-accent-light"
            autoFocus
          />
          <p className="text-xs" style={{ color: '#ABA0D0' }}>Team members never get a login or an email. This is your record.</p>
          {!billingExempt && !seats?.billingEnabled && memberCount >= INCLUDED_MEMBERS && (
            <p className="text-xs" style={{ color: '#FBBF24' }}>
              This will be member {memberCount + 1}. Your license includes {INCLUDED_MEMBERS}; each one past that is ${EXTRA_MEMBER_PRICE.toFixed(2)}/mo after your free period.
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 text-sm border border-edge text-ink-mid rounded-xl hover:border-accent-light transition"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!name.trim() || isPending}
            className="flex-1 py-2.5 text-sm bg-accent text-white font-semibold rounded-xl disabled:opacity-40 hover:bg-accent-hover transition"
          >
            {isPending ? 'Adding…' : 'Add member'}
          </button>
        </div>
        </>)}
      </form>
    </div>
  );
}

export default function TeamRoster() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [addingToTeam, setAddingToTeam] = useState<string | null>(null);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const { user } = useAuth();
  const billingExempt = user?.billingExempt ?? false;
  const trialEnd = formatTrialEnd(user?.trialEndsAt);

  const { data: teams, isLoading } = useQuery({
    queryKey: ['teams'],
    queryFn: getMyTeams,
  });

  const { data: seats } = useQuery({ queryKey: ['seats'], queryFn: getSeats });

  // Back from Stripe Checkout: ?billing=done or ?billing=canceled.
  const [params, setParams] = useSearchParams();
  const billingReturn = params.get('billing');
  const [banner, setBanner] = useState<string | null>(null);
  const handledReturn = useRef(false);
  useEffect(() => {
    if (!billingReturn || handledReturn.current) return;
    handledReturn.current = true;
    const next = new URLSearchParams(params);
    next.delete('billing');
    setParams(next, { replace: true });
    if (billingReturn === 'canceled') {
      localStorage.removeItem(PENDING_KEY);
      setBanner('No payment was made.');
      return;
    }
    setBanner('Thanks. Your payment details are saved.');
    // Stripe tells our server by webhook, which can land a few seconds after the
    // redirect. Retry the saved member a few times before giving up.
    const pending = localStorage.getItem(PENDING_KEY);
    let tries = 0;
    async function addPending() {
      qc.invalidateQueries({ queryKey: ['seats'] });
      if (!pending) return;
      const { teamId: t, name } = JSON.parse(pending) as { teamId: string; name: string };
      try {
        await addMember(t, { name });
        localStorage.removeItem(PENDING_KEY);
        setBanner(`Thanks. ${name} is on your team.`);
        qc.invalidateQueries({ queryKey: ['teams'] });
        qc.invalidateQueries({ queryKey: ['team-summary'] });
        qc.invalidateQueries({ queryKey: ['seats'] });
      } catch (err: any) {
        if (err?.response?.status === 402 && ++tries < 6) {
          setTimeout(addPending, 2000);
        } else {
          localStorage.removeItem(PENDING_KEY);
          setBanner(`Payment saved, but ${name} wasn't added yet. Tap Add to try again.`);
        }
      }
    }
    addPending();
  }, [billingReturn, params, setParams, qc]);

  async function manageBilling() {
    try {
      const { url } = await openBillingPortal('/roster');
      window.location.href = url;
    } catch {
      setBanner('Billing settings could not open. Please try again.');
    }
  }

  // Fetch summaries for all teams
  const teamId = teams?.[0]?.id;
  const { data: summary, isLoading: summaryLoading } = useQuery({
    queryKey: ['team-summary', teamId],
    queryFn: () => getTeamSummary(teamId!),
    enabled: !!teamId,
  });

  const archiveMut = useMutation({
    mutationFn: archiveMember,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['team-summary', teamId] }),
  });

  if (isLoading || summaryLoading) {
    return (
      <Layout>
        <div className="space-y-3 mt-4">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-14 bg-card/50 rounded-xl animate-pulse" />
          ))}
        </div>
      </Layout>
    );
  }

  if (!teams?.length) {
    return (
      <Layout>
        <div className="text-center py-20 text-ink-mute">
          <p className="text-lg font-semibold text-white">No teams yet</p>
          <p className="text-sm mt-1">Create your first team to get started.</p>
        </div>
      </Layout>
    );
  }

  const team = teams[0];
  const members = summary?.members ?? [];
  const extraMembers = Math.max(0, members.length - INCLUDED_MEMBERS);
  const billingOn = !!seats?.billingEnabled;
  const capped = billingOn && seats!.allowedMembers !== null;

  return (
    <Layout>
      <div className="space-y-6">
        {banner && (
          <div className="flex items-start justify-between gap-3 bg-surface border border-line rounded-xl px-4 py-3">
            <p className="text-sm text-white">{banner}</p>
            <button onClick={() => setBanner(null)} className="text-ink-mute hover:text-white text-sm" aria-label="Dismiss">×</button>
          </div>
        )}
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-black text-white">{team.name}</h1>
            <p className="text-xs text-ink-mute mt-0.5">{members.length} member{members.length !== 1 ? 's' : ''}</p>
            {capped && (
              <p className="text-xs mt-1" style={{ color: '#ABA0D0' }}>
                {seats!.activeMembers} of {seats!.allowedMembers} team members on your license.
                {seats!.inFreePeriod && !seats!.hasSubscription && trialEnd ? ` Free until ${trialEnd}.` : ''}
              </p>
            )}
            {billingOn && seats!.hasSubscription && (
              <button onClick={manageBilling} className="text-xs mt-1 text-ink-mid underline hover:text-white">
                Manage billing
              </button>
            )}
            {!billingOn && !billingExempt && extraMembers > 0 && (
              <p className="text-xs mt-1" style={{ color: '#FBBF24' }}>
                Your license includes {INCLUDED_MEMBERS} team members. Your {extraMembers} extra will be {extraMemberCost(extraMembers)}/mo
                {trialEnd ? ` once your free period ends ${trialEnd}` : ' once your free period ends'}.
              </p>
            )}
            {members.length > 10 && (
              <p className="text-xs mt-1" style={{ color: '#ABA0D0' }}>Past 10 people, weekly 1:1s get hard to keep. No limit — just a heads-up.</p>
            )}
          </div>
          <button
            onClick={() => setAddingToTeam(team.id)}
            className="flex items-center gap-1.5 px-4 py-2 bg-accent text-white text-sm font-bold rounded-xl hover:bg-accent-hover transition"
          >
            <span className="text-base leading-none">+</span> Add
          </button>
        </div>

        {/* Members */}
        {members.length === 0 ? (
          <div className="text-center py-16 text-ink-mute">
            <p className="text-sm">No team members yet.</p>
            <button
              onClick={() => setAddingToTeam(team.id)}
              className="mt-3 text-sm text-white underline"
            >
              Add your first member
            </button>
          </div>
        ) : (
          <div className="bg-surface border border-line rounded-2xl px-4">
            {members.map(m => (
              <MemberRow
                key={m.id}
                member={m}
                onLog={(member) => navigate(`/log?memberId=${member.id}&memberName=${encodeURIComponent(member.name)}`)}
                onArchive={(id) => archiveMut.mutate(id)}
              />
            ))}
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

      {addingToTeam && (
        <AddMemberModal
          teamId={addingToTeam}
          memberCount={members.length}
          billingExempt={billingExempt}
          seats={seats}
          onClose={() => setAddingToTeam(null)}
          onAdded={() => qc.invalidateQueries({ queryKey: ['team-summary', teamId] })}
          onUpgradeRequired={() => setShowUpgrade(true)}
        />
      )}

      {showUpgrade && <UpgradeModal onClose={() => setShowUpgrade(false)} />}
    </Layout>
  );
}

import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import { getPlanStatus } from '../api/billing';
import { BILLING_ENABLED } from '../lib/billing';
import { theme } from '../lib/theme';
import PlanModal from './PlanModal';
import PricingModal from './PricingModal';

const PLAN_BADGE: Record<string, { label: string; color: string; bg: string }> = {
  FREE:            { label: 'Connect',   color: 'rgba(180,180,255,0.5)',  bg: 'rgba(180,180,255,0.08)' },
  SOLO:            { label: 'Listen',    color: '#A78BFA',                bg: 'rgba(124,111,247,0.12)' },
  GROWTH:          { label: 'Align',     color: '#F59E0B',                bg: 'rgba(245,158,11,0.1)'   },
  TEAM:            { label: 'Culture',   color: '#22C55E',                bg: 'rgba(34,197,94,0.1)'    },
  ENTERPRISE:      { label: 'Elevate',   color: '#E879F9',                bg: 'rgba(232,121,249,0.1)'  },
  ENTERPRISE_PLUS: { label: 'Architect', color: '#F97316',                bg: 'rgba(249,115,22,0.1)'   },
};

export default function Navbar() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [showPlan, setShowPlan] = useState(false);

  // Old tier badge; only consulted while billing is enabled (retired model).
  const { data: planStatus } = useQuery({
    queryKey: ['plan-status'],
    queryFn: getPlanStatus,
    enabled: !!user && BILLING_ENABLED,
    staleTime: 60_000,
  });

  const handleLogout = async () => {
    await signOut();
    navigate('/login');
  };

  const isLeader = user?.role === 'manager';
  const isCreator = user?.role === 'creator';

  const badge = BILLING_ENABLED
    ? (PLAN_BADGE[planStatus?.plan ?? 'FREE'] ?? PLAN_BADGE.FREE)
    : { label: 'Free period', color: theme.accentLt, bg: 'rgba(124,111,247,0.12)' };

  const navLinks = (isLeader || isCreator) ? [
    { to: '/dashboard', label: 'Picture' },
    { to: '/roster', label: 'Roster' },
    { to: '/log', label: '+ Log' },
    { to: '/digest', label: 'Digest' },
  ] : [];

  return (
    <>
      <nav style={{
        background: theme.surface,
        borderBottom: `1px solid ${theme.border}`,
        padding: '0 16px',
        height: 52,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
          <Link to="/" style={{
            fontSize: 18,
            fontWeight: 900,
            letterSpacing: '-0.03em',
            color: theme.accentLt,
            textDecoration: 'none',
            fontFamily: "'DM Sans', system-ui, sans-serif",
          }}>
            tenly
          </Link>

          {(isLeader || isCreator) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              {navLinks.map(link => {
                const active = location.pathname === link.to;
                return (
                  <Link
                    key={link.to}
                    to={link.to}
                    style={{
                      padding: '5px 12px',
                      fontSize: 13,
                      fontWeight: active ? 600 : 400,
                      borderRadius: 8,
                      textDecoration: 'none',
                      background: active ? 'rgba(124,111,247,0.15)' : 'transparent',
                      color: active ? theme.accentLt : 'rgba(180,180,255,0.4)',
                      transition: 'all 0.15s',
                    }}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {user && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 12, color: 'rgba(180,180,255,0.6)' }}>{user.name}</span>

            {/* Mode toggle for creator */}
            {isCreator && (() => {
              const onCreator = location.pathname === '/creator-dashboard';
              const tabStyle = (active: boolean): React.CSSProperties => ({
                fontSize: 11,
                fontWeight: active ? 700 : 400,
                padding: '3px 8px',
                borderRadius: 6,
                textDecoration: 'none',
                background: active ? 'rgba(124,111,247,0.25)' : 'transparent',
                color: active ? theme.accentLt : 'rgba(180,180,255,0.4)',
                transition: 'all 0.15s',
              });
              return (
                <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(124,111,247,0.08)', border: `1px solid rgba(124,111,247,0.2)`, borderRadius: 8, padding: '2px 3px', gap: 2 }}>
                  <Link to="/creator-dashboard" style={tabStyle(onCreator)}>Company</Link>
                  <Link to="/dashboard" style={tabStyle(!onCreator)}>Leader</Link>
                </div>
              );
            })()}

            {/* Plan / free-period badge */}
            <button
              onClick={() => setShowPlan(true)}
              title={BILLING_ENABLED ? `${badge.label} plan — click to manage` : 'Free for 90 days — see pricing'}
              style={{
                fontSize: 10,
                fontWeight: 600,
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
                color: badge.color,
                background: badge.bg,
                border: `1px solid ${badge.color}25`,
                borderRadius: 5,
                padding: '2px 6px',
                cursor: 'pointer',
                fontFamily: 'inherit',
                transition: 'all 0.15s',
                lineHeight: 1.6,
                opacity: 0.85,
              }}
              onMouseEnter={e => (e.currentTarget.style.opacity = '0.75')}
              onMouseLeave={e => (e.currentTarget.style.opacity = '1')}
            >
              {badge.label}
            </button>

            <button
              onClick={handleLogout}
              style={{
                fontSize: 12,
                color: 'rgba(180,180,255,0.35)',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                padding: 0,
                fontFamily: 'inherit',
                transition: 'color 0.15s',
              }}
              onMouseEnter={e => (e.currentTarget.style.color = 'rgba(255,255,255,0.8)')}
              onMouseLeave={e => (e.currentTarget.style.color = 'rgba(180,180,255,0.35)')}
            >
              Sign out
            </button>
          </div>
        )}
      </nav>

      {showPlan && (BILLING_ENABLED
        ? <PlanModal onClose={() => setShowPlan(false)} />
        : <PricingModal onClose={() => setShowPlan(false)} trialEndsAt={user?.trialEndsAt} />)}
    </>
  );
}

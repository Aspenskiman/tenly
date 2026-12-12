import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getPlanStatus, createCheckoutSession, PaidPlan } from '../api/billing';
import { TIERS, PLAN_COLORS, LAUNCH_PLAN_KEYS, LARGEST_SELF_SERVE_LIMIT, CONTACT_EMAIL, type PlanKey } from '../lib/plans';
import { theme } from '../lib/theme';

const APP_VERSION = '1.0.3';

interface Props {
  onClose: () => void;
}

export default function PlanModal({ onClose }: Props) {
  const [loading, setLoading] = useState<PaidPlan | null>(null);

  const { data: planStatus } = useQuery({
    queryKey: ['plan-status'],
    queryFn: getPlanStatus,
  });

  const currentPlan = (planStatus?.plan ?? 'FREE') as PlanKey;
  // Show the plans on sale, plus the company's own plan if it is not one of them.
  const visibleTiers = TIERS.filter(t => LAUNCH_PLAN_KEYS.includes(t.plan) || t.plan === currentPlan);
  const currentIdx = visibleTiers.findIndex(t => t.plan === currentPlan);

  async function handleUpgrade(plan: PaidPlan) {
    setLoading(plan);
    try {
      const { url } = await createCheckoutSession(plan);
      window.location.href = url;
    } catch {
      setLoading(null);
      alert('Something went wrong. Please try again.');
    }
  }

  return (
    <>
      <div className="fixed inset-0 bg-black/70 z-50" onClick={onClose} />

      <div className="fixed z-50 inset-x-0 bottom-0 sm:inset-0 sm:flex sm:items-center sm:justify-center sm:p-4">
        <div className="bg-surface border border-edge rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md p-5 space-y-4 max-h-[90vh] overflow-y-auto">

          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-black text-white">Your plan</h3>
              <p className="text-xs text-ink-mute mt-0.5">v{APP_VERSION}</p>
            </div>
            <button
              onClick={onClose}
              className="text-ink-mute hover:text-white transition text-xl leading-none"
            >
              ×
            </button>
          </div>

          <div className="space-y-2">
            {visibleTiers.map((tier, idx) => {
              const colors = PLAN_COLORS[tier.plan];
              const isCurrent = tier.plan === currentPlan;
              const isUpgrade = idx > currentIdx && (tier.plan === 'SOLO' || tier.plan === 'GROWTH');

              return (
                <div
                  key={tier.plan}
                  className="rounded-xl p-4 space-y-2 transition"
                  style={{
                    border: `1px solid ${isCurrent ? colors.border : '#3E335F'}`,
                    background: isCurrent ? colors.bg : 'transparent',
                    opacity: idx < currentIdx ? 0.4 : 1,
                  }}
                >
                  <div className="flex items-start justify-between">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold" style={{ color: colors.color }}>
                          {tier.customerName}
                        </span>
                        {isCurrent && (
                          <span
                            className="text-xs px-1.5 py-0.5 rounded-md font-semibold"
                            style={{ background: colors.bg, color: colors.color, border: `1px solid ${colors.border}` }}
                          >
                            Current
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ink-mid">
                        {tier.memberLimit ? `Up to ${tier.memberLimit} members` : '500+ members'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-lg font-black text-white">{tier.priceDisplay}</span>
                      {tier.priceNote && (
                        <span className="text-xs text-ink-mute">{tier.priceNote}</span>
                      )}
                    </div>
                  </div>

                  {isUpgrade && (
                    <button
                      onClick={() => handleUpgrade(tier.plan as PaidPlan)}
                      disabled={loading !== null}
                      className="w-full py-2 text-sm font-bold rounded-xl disabled:opacity-40 transition"
                      style={{ background: theme.accent, color: '#fff' }}
                    >
                      {loading === tier.plan ? 'Redirecting…' : `Upgrade to ${tier.customerName}`}
                    </button>
                  )}
                </div>
              );
            })}

            <a
              href={`mailto:${CONTACT_EMAIL}?subject=Tenly%20for%20a%20larger%20team`}
              className="flex items-center justify-between rounded-xl p-4 transition"
              style={{ border: '1px solid #3E335F' }}
            >
              <div className="space-y-0.5">
                <span className="text-sm font-bold text-white">Larger teams</span>
                <p className="text-xs text-ink-mid">
                  More than {LARGEST_SELF_SERVE_LIMIT} members
                </p>
              </div>
              <span className="text-sm font-bold text-accent-light">Talk to us →</span>
            </a>
          </div>

          <p className="text-xs text-center text-ink-mute">
            Powered by Stripe · Cancel anytime
          </p>
        </div>
      </div>
    </>
  );
}

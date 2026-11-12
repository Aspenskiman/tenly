import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getPlanStatus, createCheckoutSession, PaidPlan } from '../api/billing';
import { TIERS, PLAN_COLORS, LAUNCH_PLAN_KEYS, LARGEST_SELF_SERVE_LIMIT, CONTACT_EMAIL, type PlanKey } from '../lib/plans';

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
        <div className="bg-[#13132A] border border-[rgba(124,111,247,0.2)] rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md p-5 space-y-4 max-h-[90vh] overflow-y-auto">

          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-black text-white">Your plan</h3>
              <p className="text-xs text-[rgba(180,180,255,0.35)] mt-0.5">v{APP_VERSION}</p>
            </div>
            <button
              onClick={onClose}
              className="text-[rgba(180,180,255,0.35)] hover:text-white transition text-xl leading-none"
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
                    border: `1px solid ${isCurrent ? colors.border : 'rgba(124,111,247,0.1)'}`,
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
                      <p className="text-xs text-[rgba(180,180,255,0.4)]">
                        {tier.memberLimit ? `Up to ${tier.memberLimit} members` : '500+ members'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-lg font-black text-white">{tier.priceDisplay}</span>
                      {tier.priceNote && (
                        <span className="text-xs text-[rgba(180,180,255,0.35)]">{tier.priceNote}</span>
                      )}
                    </div>
                  </div>

                  {isUpgrade && (
                    <button
                      onClick={() => handleUpgrade(tier.plan as PaidPlan)}
                      disabled={loading !== null}
                      className="w-full py-2 text-sm font-bold rounded-xl disabled:opacity-40 transition"
                      style={{ background: '#fff', color: '#000' }}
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
              style={{ border: '1px solid rgba(124,111,247,0.1)' }}
            >
              <div className="space-y-0.5">
                <span className="text-sm font-bold text-white">Larger teams</span>
                <p className="text-xs text-[rgba(180,180,255,0.4)]">
                  More than {LARGEST_SELF_SERVE_LIMIT} members
                </p>
              </div>
              <span className="text-sm font-bold text-[#A78BFA]">Talk to us →</span>
            </a>
          </div>

          <p className="text-xs text-center text-[rgba(180,180,255,0.2)]">
            Powered by Stripe · Cancel anytime
          </p>
        </div>
      </div>
    </>
  );
}

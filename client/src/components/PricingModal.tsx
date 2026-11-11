import { theme } from '../lib/theme';
import { LOCKED_PRICING, formatTrialEnd } from '../lib/billing';

interface Props {
  onClose: () => void;
  trialEndsAt?: string | null;
}

// Read-only view of the locked pricing. No checkout: billing is off during
// the free period (see lib/billing.ts).
export default function PricingModal({ onClose, trialEndsAt }: Props) {
  const trialEnd = formatTrialEnd(trialEndsAt);

  return (
    <>
      <div className="fixed inset-0 bg-black/70 z-50" onClick={onClose} />
      <div className="fixed z-50 inset-x-0 bottom-0 sm:inset-0 sm:flex sm:items-center sm:justify-center sm:p-4">
        <div
          className="rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          style={{ backgroundColor: theme.surface, border: `1px solid ${theme.border}` }}
        >
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-base font-black text-white">Free for 90 days. No card needed.</h3>
              <p className="text-xs mt-0.5" style={{ color: theme.textMid }}>
                {trialEnd ? `Your free period runs through ${trialEnd}.` : 'Every leader starts with 90 days free.'}
              </p>
            </div>
            <button onClick={onClose} className="text-xl leading-none" style={{ color: theme.textMute }} aria-label="Close">
              ×
            </button>
          </div>

          <div className="space-y-2">
            {LOCKED_PRICING.map((row) => (
              <div
                key={row.item}
                className="rounded-xl p-4 flex items-start justify-between gap-3"
                style={{ border: `1px solid ${theme.border}`, backgroundColor: theme.card }}
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white">{row.item}</p>
                  <p className="text-xs" style={{ color: theme.textMid }}>{row.detail}</p>
                  <p className="text-xs mt-1" style={{ color: theme.textMute }}>{row.note}</p>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-lg font-black text-white">{row.price}</span>
                  <span className="text-xs" style={{ color: theme.textMute }}>{row.per}</span>
                </div>
              </div>
            ))}
          </div>

          <p className="text-xs" style={{ color: theme.textMute }}>
            Team members never need a license, login or email. Team member names are never shared with company leadership.
          </p>
        </div>
      </div>
    </>
  );
}

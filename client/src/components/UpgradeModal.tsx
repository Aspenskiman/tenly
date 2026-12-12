import { useState } from 'react';
import { createCheckoutSession, PaidPlan } from '../api/billing';

interface Props {
  onClose: () => void;
}

export default function UpgradeModal({ onClose }: Props) {
  const [loading, setLoading] = useState<PaidPlan | null>(null);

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
    <div className="fixed inset-0 bg-black/80 flex items-end sm:items-center justify-center z-50 p-4">
      <div className="bg-surface border border-edge rounded-2xl w-full max-w-sm p-6 space-y-5">

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-black text-white">Your team is growing.</h3>
            <button
              onClick={onClose}
              className="text-ink-mute hover:text-white transition text-lg leading-none"
            >
              ×
            </button>
          </div>
          <p className="text-sm text-ink-mid">
            Connect plan supports up to 5 members. Upgrade to add more.
          </p>
        </div>

        <div className="space-y-3">

          <div className="border border-edge rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-white">Listen</p>
                <p className="text-xs text-ink-mid">Up to 25 members · Full story</p>
              </div>
              <p className="text-lg font-black text-white">
                $15<span className="text-xs font-normal text-ink-mid">/mo</span>
              </p>
            </div>
            <button
              onClick={() => handleUpgrade('SOLO')}
              disabled={loading !== null}
              className="w-full py-2.5 text-sm bg-accent text-white font-bold rounded-xl hover:bg-accent-hover disabled:opacity-40 transition"
            >
              {loading === 'SOLO' ? 'Redirecting…' : 'Upgrade to Listen'}
            </button>
          </div>

          <div className="border border-line rounded-xl p-4 space-y-2 opacity-80">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-white">Align</p>
                <p className="text-xs text-ink-mid">Up to 75 members · All pictures</p>
              </div>
              <p className="text-lg font-black text-white">
                $49<span className="text-xs font-normal text-ink-mid">/mo</span>
              </p>
            </div>
            <button
              onClick={() => handleUpgrade('GROWTH')}
              disabled={loading !== null}
              className="w-full py-2.5 text-sm border border-edge text-ink-mid font-semibold rounded-xl hover:border-accent-light hover:text-white disabled:opacity-40 transition"
            >
              {loading === 'GROWTH' ? 'Redirecting…' : 'Upgrade to Align'}
            </button>
          </div>
        </div>

        <p className="text-xs text-center text-ink-mute">
          Powered by Stripe · Cancel anytime
        </p>
      </div>
    </div>
  );
}

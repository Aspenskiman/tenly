import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { theme } from '../lib/theme';
import { createPreAuthCheckoutSession, PreAuthPlan } from '../api/stripe';
import { PAID_TIERS, TIERS } from '../lib/plans';

const architectTier = TIERS.find(t => t.plan === 'ENTERPRISE_PLUS')!;

export default function SetupCompany() {
  const navigate = useNavigate();
  const [selectedPlan, setSelectedPlan] = useState<PreAuthPlan>('GROWTH');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleContinue() {
    setError('');
    setLoading(true);
    try {
      const { url } = await createPreAuthCheckoutSession(selectedPlan);
      window.location.href = url;
    } catch {
      setError('Failed to start checkout. Please try again.');
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12" style={{ background: theme.bg }}>
      <div className="w-full max-w-lg">

        <div className="text-center mb-8">
          <button
            onClick={() => navigate('/login')}
            className="text-xs mb-4 inline-block"
            style={{ color: theme.textMute }}
          >
            ← Back to sign in
          </button>
          <h1 className="text-4xl font-black tracking-tight mb-1" style={{ color: theme.accentLt }}>tenly</h1>
          <p className="text-sm" style={{ color: theme.textMid }}>Choose a plan to get started.</p>
        </div>

        <div className="space-y-2 mb-6">
          {PAID_TIERS.map(tier => {
            const selected = selectedPlan === tier.plan;
            return (
              <button
                key={tier.plan}
                onClick={() => setSelectedPlan(tier.plan as PreAuthPlan)}
                className="w-full text-left rounded-2xl p-4 transition-all"
                style={{
                  backgroundColor: theme.surface,
                  border: `2px solid ${selected ? theme.accent : theme.border}`,
                  boxShadow: selected ? `0 0 20px ${theme.accent}30` : 'none',
                }}
              >
                <div className="flex items-center justify-between mb-1">
                  <p className="text-xs font-bold uppercase tracking-widest"
                     style={{ color: selected ? theme.accentLt : theme.textMute }}>
                    {tier.customerName}
                  </p>
                  <div className="flex items-baseline gap-0.5">
                    <span className="text-xl font-black text-white">{tier.priceDisplay}</span>
                    <span className="text-xs" style={{ color: theme.textMid }}>{tier.priceNote}</span>
                  </div>
                </div>
                <p className="text-xs mb-2" style={{ color: theme.textMute }}>
                  Up to {tier.memberLimit} members
                </p>
                <div className="flex flex-wrap gap-x-3">
                  {tier.features.map(f => (
                    <span key={f} className="text-xs" style={{ color: theme.textMid }}>
                      ✓ {f}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}

          <a
            href="mailto:hello@tenly.app?subject=Architect%20plan%20inquiry"
            className="w-full text-left rounded-2xl p-4 flex items-center justify-between transition-all block"
            style={{ backgroundColor: theme.surface, border: `2px solid ${theme.border}` }}
          >
            <div>
              <p className="text-xs font-bold uppercase tracking-widest mb-0.5"
                 style={{ color: theme.textMute }}>
                {architectTier.customerName}
              </p>
              <p className="text-xs" style={{ color: theme.textMute }}>500+ members · Custom contract</p>
            </div>
            <span className="text-xs font-semibold" style={{ color: theme.accentLt }}>
              Contact us →
            </span>
          </a>
        </div>

        {error && (
          <p className="text-sm px-3 py-2 rounded-xl mb-3"
             style={{ color: '#EF4444', backgroundColor: theme.card, border: `1px solid rgba(239,68,68,0.2)` }}>
            {error}
          </p>
        )}

        <button
          onClick={handleContinue}
          disabled={loading}
          className="w-full py-2.5 rounded-xl font-semibold text-sm transition disabled:opacity-50"
          style={{ backgroundColor: theme.accent, color: '#FFFFFF' }}
        >
          {loading ? 'Redirecting to payment…' : 'Continue to Payment →'}
        </button>
      </div>
    </div>
  );
}

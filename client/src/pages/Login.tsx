import { useState, FormEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { login } from '../api/auth';
import { useAuth } from '../context/AuthContext';
import { theme } from '../lib/theme';
import { BILLING_ENABLED } from '../lib/billing';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { setUser } = useAuth();
  const navigate = useNavigate();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const user = await login(email, password);
      setUser(user);
      if (user.role === 'executive') navigate('/company');
      else if (user.role === 'creator') navigate('/creator-dashboard');
      else navigate('/dashboard');
    } catch {
      setError('Invalid email or password.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4" style={{ background: theme.bg }}>
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="flex justify-center mb-3">
            <img
              src="/tenlyiconapp.svg"
              alt=""
              width={72}
              height={72}
              className="rounded-2xl"
            />
          </div>
          <h1 className="text-4xl font-black tracking-tight mb-1" style={{ color: theme.accentLt }}>tenly</h1>
          <p className="text-sm" style={{ color: theme.textMid }}>Stop asking "How are you doing?" — start knowing.</p>
        </div>

        <div className="rounded-2xl p-8" style={{ backgroundColor: theme.surface, border: `1px solid ${theme.border}` }}>
          <h2 className="text-xl font-semibold text-white mb-6">Sign in</h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1" style={{ color: theme.textMid }}>Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl text-white text-sm focus:outline-none"
                style={{ backgroundColor: theme.surface, border: `1px solid ${theme.edge}` }}
                required
                autoComplete="email"
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-1" style={{ color: theme.textMid }}>Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl text-white text-sm focus:outline-none"
                style={{ backgroundColor: theme.surface, border: `1px solid ${theme.edge}` }}
                required
                autoComplete="current-password"
              />
            </div>

            {error && (
              <p className="text-sm px-3 py-2 rounded-xl" style={{ color: '#EF4444', backgroundColor: theme.card, border: `1px solid rgba(239,68,68,0.2)` }}>{error}</p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl font-semibold text-sm transition disabled:opacity-50"
              style={{ backgroundColor: theme.accent, color: '#FFFFFF' }}
            >
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <p className="text-center text-sm mt-4" style={{ color: theme.textMid }}>
            No account?{' '}
            <Link to="/register" className="font-medium hover:underline" style={{ color: theme.accentLt }}>
              Start for free
            </Link>
          </p>
        </div>

        {/* Retired checkout entry point: unreachable while billing is off */}
        {BILLING_ENABLED && (<>
        <div className="flex items-center gap-3 my-5">
          <div className="flex-1 h-px" style={{ backgroundColor: theme.border }} />
          <span className="text-xs font-medium" style={{ color: theme.textMute }}>or</span>
          <div className="flex-1 h-px" style={{ backgroundColor: theme.border }} />
        </div>

        <button
          onClick={() => navigate('/setup-company')}
          className="w-full py-2.5 rounded-xl font-semibold text-sm transition"
          style={{
            backgroundColor: 'transparent',
            border: `1px solid ${theme.border}`,
            color: theme.textMid,
          }}
          onMouseEnter={e => {
            (e.currentTarget as HTMLButtonElement).style.borderColor = theme.accent;
            (e.currentTarget as HTMLButtonElement).style.color = theme.accentLt;
          }}
          onMouseLeave={e => {
            (e.currentTarget as HTMLButtonElement).style.borderColor = theme.border;
            (e.currentTarget as HTMLButtonElement).style.color = theme.textMid;
          }}
        >
          Setup New Company →
        </button>
        </>)}

      </div>
    </div>
  );
}

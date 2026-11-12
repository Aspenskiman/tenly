import React from 'react';
import { theme } from '../lib/theme';
import { captureException } from '../lib/sentry';

interface State { hasError: boolean }

export default class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    captureException(error, { componentStack: info.componentStack });
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-screen flex items-center justify-center px-4" style={{ background: theme.bg }}>
        <div className="text-center space-y-3 max-w-sm">
          <h1 className="text-xl font-black text-white">Something went wrong.</h1>
          <p className="text-sm" style={{ color: theme.textMid }}>
            Reload the page. If it keeps happening, sign out and back in.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-xl text-sm font-semibold"
            style={{ backgroundColor: theme.accent, color: '#fff' }}
          >
            Reload
          </button>
        </div>
      </div>
    );
  }
}

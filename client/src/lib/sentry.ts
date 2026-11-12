import * as Sentry from '@sentry/react';

// No-op unless VITE_SENTRY_DSN is set at build time. Create the DSN at
// sentry.io → Projects → Create Project → React, then set VITE_SENTRY_DSN on Vercel.
let enabled = false;

export function initSentry(): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    tracesSampleRate: 0.1,
  });
  enabled = true;
}

export function captureException(err: unknown, extra?: Record<string, unknown>): void {
  if (enabled) Sentry.captureException(err, extra ? { extra } : undefined);
}

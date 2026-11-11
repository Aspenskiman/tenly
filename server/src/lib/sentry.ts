import * as Sentry from '@sentry/node';

// No-op unless SENTRY_DSN is set. Create the DSN at sentry.io →
// Projects → Create Project → Node.js/Express, then set SENTRY_DSN on Render.
let enabled = false;

export function initSentry(): void {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV ?? 'development',
    release: process.env.RENDER_GIT_COMMIT,
    tracesSampleRate: 0.1,
    // Never ship emails, cookies or tokens.
    beforeSend(event) {
      if (event.request) {
        delete event.request.cookies;
        if (event.request.headers) {
          delete event.request.headers.cookie;
          delete event.request.headers.authorization;
        }
      }
      if (event.user) delete event.user.email;
      return event;
    },
  });
  enabled = true;
}

export function captureException(err: unknown): void {
  if (enabled) Sentry.captureException(err);
}

export async function flushSentry(timeoutMs = 2000): Promise<void> {
  if (enabled) await Sentry.flush(timeoutMs);
}

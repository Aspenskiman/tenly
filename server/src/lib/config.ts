// Read-once view of the environment. Keep every process.env lookup that
// affects behaviour here so it is obvious what the deploy needs to set.

export function isBillingEnabled(): boolean {
  return process.env.BILLING_ENABLED === 'true';
}

// Exact-match CORS allowlist. Comma-separated origins, no wildcards,
// no substring matching. Falls back to CLIENT_URL when CORS_ORIGINS is unset.
export function corsOrigins(): string[] {
  const raw = process.env.CORS_ORIGINS ?? process.env.CLIENT_URL ?? '';
  return raw
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function clientUrl(): string {
  return (process.env.CLIENT_URL ?? corsOrigins()[0] ?? 'http://localhost:5173').replace(/\/+$/, '');
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

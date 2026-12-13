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

export function stripeSecretKey(): string | undefined {
  const k = process.env.STRIPE_SECRET_KEY?.trim();
  return k ? k : undefined;
}

// Called once at boot. A Stripe key is only required when billing is on;
// during the free period the server must start without one.
export function assertBillingConfig(): void {
  if (isBillingEnabled() && !stripeSecretKey()) {
    throw new Error('BILLING_ENABLED=true but STRIPE_SECRET_KEY is not set. Set the key or turn billing off.');
  }
  // Test copies set STRIPE_TEST_ONLY=true so a live key pasted by mistake
  // can never charge a real card there.
  const key = stripeSecretKey();
  if (process.env.STRIPE_TEST_ONLY === 'true' && key && !/^(sk|rk)_test_/.test(key)) {
    throw new Error('STRIPE_TEST_ONLY=true but STRIPE_SECRET_KEY is not a test key (sk_test_...). Refusing to start.');
  }
}

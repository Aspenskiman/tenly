import { describe, it, expect, vi, afterEach } from 'vitest';
import { sendWeeklyDigest, emailMode } from '../services/emailService.js';

const digest = {
  managerName: 'Pat',
  managerEmail: 'pat@example.com',
  teamName: 'Ops <team>',
  period: 'Dec 21, 2026',
  teamAvg: 7.25,
  trendingDown: [{ name: 'Sam', avg: 5, trend: 'down' }],
};

describe('email transport', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    vi.restoreAllMocks();
  });

  it('defaults to console (log only, no network)', async () => {
    delete process.env.EMAIL_TRANSPORT;
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    expect(emailMode()).toBe('console');
    await sendWeeklyDigest(digest);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('sends the digest through Resend from noreply@tenly.us', async () => {
    process.env.EMAIL_TRANSPORT = 'resend';
    process.env.RESEND_API_KEY = 're_test_key';
    delete process.env.EMAIL_FROM;
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify({ id: 'x' }), { status: 200 }));
    await sendWeeklyDigest(digest);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect((init!.headers as Record<string, string>).Authorization).toBe('Bearer re_test_key');
    const body = JSON.parse(init!.body as string);
    expect(body.from).toBe('Tenly <noreply@tenly.us>');
    expect(body.to).toBe('pat@example.com');
    expect(body.html).toContain('7.3');
    expect(body.html).toContain('Ops &lt;team&gt;');
    expect(body.html).toContain('Sam');
  });

  it('says so when a team logged no check-ins', async () => {
    process.env.EMAIL_TRANSPORT = 'resend';
    process.env.RESEND_API_KEY = 're_test_key';
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{}', { status: 200 }));
    await sendWeeklyDigest({ ...digest, teamAvg: null, trendingDown: [] });
    const body = JSON.parse(fetchSpy.mock.calls[0][1]!.body as string);
    expect(body.html).toContain('No check-ins were logged');
    expect(body.html).not.toContain('0.0');
  });

  it('throws when Resend refuses, so the caller can log it', async () => {
    process.env.EMAIL_TRANSPORT = 'resend';
    process.env.RESEND_API_KEY = 're_test_key';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('{"message":"The tenly.us domain is not verified"}', { status: 403 }),
    );
    await expect(sendWeeklyDigest(digest)).rejects.toThrow(/403/);
  });

  it('refuses resend mode without a key', async () => {
    process.env.EMAIL_TRANSPORT = 'resend';
    delete process.env.RESEND_API_KEY;
    await expect(sendWeeklyDigest(digest)).rejects.toThrow(/RESEND_API_KEY/);
  });
});

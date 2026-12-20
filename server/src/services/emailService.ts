import nodemailer from 'nodemailer';

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

let transporter: nodemailer.Transporter;

const DEFAULT_FROM = 'Tenly <noreply@tenly.us>';

function fromAddress(): string {
  return process.env.EMAIL_FROM || DEFAULT_FROM;
}

/** Which way mail goes out: 'resend' (Resend HTTP API), 'smtp', or 'console' (log only). */
export function emailMode(): 'resend' | 'smtp' | 'console' {
  const t = (process.env.EMAIL_TRANSPORT ?? '').trim().toLowerCase();
  if (t === 'resend') return 'resend';
  if (t === 'smtp') return 'smtp';
  return 'console';
}

interface OutgoingMail {
  to: string;
  subject: string;
  text?: string;
  html?: string;
}

// Resend's HTTP API. Uses RESEND_API_KEY. The sending domain (tenly.us) must be
// verified in Resend, or Resend refuses mail from noreply@tenly.us.
async function sendViaResend(mail: OutgoingMail): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('EMAIL_TRANSPORT=resend but RESEND_API_KEY is not set');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: fromAddress(), ...mail }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Resend refused the email (${res.status}): ${body.slice(0, 300)}`);
  }
}

async function deliver(mail: OutgoingMail): Promise<void> {
  if (emailMode() === 'resend') {
    await sendViaResend(mail);
    return;
  }
  await getTransporter().sendMail({ from: fromAddress(), ...mail });
}

function getTransporter() {
  if (transporter) return transporter;

  if (emailMode() === 'smtp') {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: Number(process.env.SMTP_PORT ?? 587) === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });
  } else {
    // Console transport for dev
    transporter = nodemailer.createTransport({ jsonTransport: true });
  }

  return transporter;
}

export interface DigestData {
  managerName: string;
  managerEmail: string;
  teamName: string;
  period: string;
  teamAvg: number | null;
  trendingDown: Array<{ name: string; avg: number; trend: string }>;
}

export interface InviteData {
  toEmail: string;
  companyName: string;
  inviterName: string;
  inviteUrl: string;
}

export async function sendInviteEmail(data: InviteData): Promise<void> {
  await deliver({
    to: data.toEmail,
    subject: `You've been invited to join ${data.companyName} on Tenly`,
    text: [
      `Hi,`,
      ``,
      `${data.inviterName} has invited you to lead a team at ${data.companyName} on Tenly.`,
      ``,
      `Accept your invitation here:`,
      data.inviteUrl,
      ``,
      `This link expires in 7 days.`,
      ``,
      `— The Tenly Team`,
    ].join('\n'),
  });

  if (emailMode() === 'console') {
    console.log('[EMAIL] Invite (console transport):');
    console.log(`  To: ${data.toEmail}`);
    console.log(`  Company: ${data.companyName}`);
    console.log(`  URL: ${data.inviteUrl}`);
  }
}

export async function sendWeeklyDigest(data: DigestData): Promise<void> {
  const trendingDownHtml =
    data.trendingDown.length === 0
      ? '<p>No one is trending down this week.</p>'
      : `<ul>${data.trendingDown.map((m) => `<li><strong>${escapeHtml(m.name)}</strong> — recent average ${m.avg.toFixed(1)}</li>`).join('')}</ul>`;

  const avgLine =
    data.teamAvg === null
      ? '<p>No check-ins were logged in the last two weeks.</p>'
      : `<p><strong>Team average score:</strong> ${data.teamAvg.toFixed(1)} / 10</p>`;

  await deliver({
    to: data.managerEmail,
    subject: `Tenly Weekly Digest — ${data.teamName} (${data.period})`,
    html: `
      <h2>Hi ${escapeHtml(data.managerName)},</h2>
      <p>Here's your weekly Tenly digest for <strong>${escapeHtml(data.teamName)}</strong>.</p>
      ${avgLine}
      <h3>Trending down this week</h3>
      ${trendingDownHtml}
      <p style="color:#888;font-size:12px;">You're receiving this because you're a leader on Tenly.</p>
    `,
  });

  if (emailMode() === 'console') {
    console.log('[EMAIL] Weekly digest (console transport):');
    console.log(`  To: ${data.managerEmail}`);
    console.log(`  Team: ${data.teamName} | Avg: ${data.teamAvg === null ? 'none' : data.teamAvg.toFixed(1)}`);
    console.log(`  Trending down: ${data.trendingDown.map((m) => m.name).join(', ') || 'none'}`);
  }
}

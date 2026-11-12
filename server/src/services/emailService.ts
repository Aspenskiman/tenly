import nodemailer from 'nodemailer';

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

let transporter: nodemailer.Transporter;

function getTransporter() {
  if (transporter) return transporter;

  if (process.env.EMAIL_TRANSPORT === 'smtp') {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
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
  teamAvg: number;
  trendingDown: Array<{ name: string; avg: number; trend: string }>;
}

export interface InviteData {
  toEmail: string;
  companyName: string;
  inviterName: string;
  inviteUrl: string;
}

export async function sendInviteEmail(data: InviteData): Promise<void> {
  const t = getTransporter();

  await t.sendMail({
    from: process.env.EMAIL_FROM ?? 'noreply@tenly.app',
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

  if (process.env.EMAIL_TRANSPORT !== 'smtp') {
    console.log('[EMAIL] Invite (console transport):');
    console.log(`  To: ${data.toEmail}`);
    console.log(`  Company: ${data.companyName}`);
    console.log(`  URL: ${data.inviteUrl}`);
  }
}

export async function sendWeeklyDigest(data: DigestData): Promise<void> {
  const t = getTransporter();

  const trendingDownHtml =
    data.trendingDown.length === 0
      ? '<p>No one is trending down this week.</p>'
      : `<ul>${data.trendingDown.map((m) => `<li><strong>${escapeHtml(m.name)}</strong> — recent average ${m.avg.toFixed(1)}</li>`).join('')}</ul>`;

  const info = await t.sendMail({
    from: process.env.EMAIL_FROM ?? 'noreply@tenly.app',
    to: data.managerEmail,
    subject: `Tenly Weekly Digest — ${data.teamName} (${data.period})`,
    html: `
      <h2>Hi ${escapeHtml(data.managerName)},</h2>
      <p>Here's your weekly Tenly digest for <strong>${escapeHtml(data.teamName)}</strong>.</p>
      <p><strong>Team average score:</strong> ${data.teamAvg.toFixed(1)} / 10</p>
      <h3>Trending down this week</h3>
      ${trendingDownHtml}
      <p style="color:#888;font-size:12px;">You're receiving this because you're a leader on Tenly.</p>
    `,
  });

  if (process.env.EMAIL_TRANSPORT !== 'smtp') {
    console.log('[EMAIL] Weekly digest (console transport):');
    console.log(`  To: ${data.managerEmail}`);
    console.log(`  Team: ${data.teamName} | Avg: ${data.teamAvg.toFixed(1)}`);
    console.log(`  Trending down: ${data.trendingDown.map((m) => m.name).join(', ') || 'none'}`);
  }
}

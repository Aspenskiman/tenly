import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../../lib/prisma.js';

// Fixture builders for authorization tests. Every test file that uses these
// runs against the DB in .env.test (tenly_test) and wipes it first.

export async function resetDb() {
  await prisma.happinessEntry.deleteMany();
  await prisma.license.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.invite.deleteMany();
  await prisma.teamMember.deleteMany();
  await prisma.team.deleteMany();
  await prisma.company.updateMany({ data: { created_by_user_id: null } });
  await prisma.user.deleteMany();
  await prisma.company.deleteMany();
}

export type Role = 'manager' | 'executive' | 'creator';

export async function makeCompany(name: string) {
  return prisma.company.create({ data: { name } });
}

export async function makeUser(companyId: string, role: Role, email: string) {
  return prisma.user.create({
    data: {
      company_id: companyId,
      name: email.split('@')[0],
      email,
      password_hash: await bcrypt.hash('password123', 4),
      role,
    },
  });
}

export async function makeTeam(companyId: string, managerId: string, name: string) {
  return prisma.team.create({ data: { company_id: companyId, manager_id: managerId, created_by_user_id: managerId, name } });
}

export async function makeMember(teamId: string, name: string) {
  return prisma.teamMember.create({ data: { team_id: teamId, name } });
}

export async function makeEntry(memberId: string, loggedBy: string, score: number, daysAgo: number, notes?: string) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return prisma.happinessEntry.create({
    data: { team_member_id: memberId, logged_by_user_id: loggedBy, score, notes: notes ?? null, interaction_date: d },
  });
}

export function cookieFor(user: { id: string; email: string; role: string; company_id: string }) {
  const token = jwt.sign(
    { userId: user.id, email: user.email, role: user.role, companyId: user.company_id },
    process.env.JWT_SECRET!,
    { expiresIn: '5m' }
  );
  return `access_token=${token}`;
}

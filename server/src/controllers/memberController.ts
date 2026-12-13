import { Response } from 'express';
import { prisma } from '../lib/prisma.js';
import { AuthRequest } from '../types/index.js';
import { getSeatStatus, lockLeaderSeats } from '../services/seatService.js';

export async function addMember(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { teamId } = req.params;
    const { name, email } = req.body;

    const team = await prisma.team.findFirst({
      where: { id: teamId, manager_id: req.user!.userId },
    });
    if (!team) {
      res.status(404).json({ error: 'Team not found' });
      return;
    }

    // Seat check. Each leader's license covers `included_members`
    // (5) across all their teams; past that, every member needs a paid extra
    // seat. While billing is off this check never blocks.
    const userId = req.user!.userId;
    const result = await prisma.$transaction(async (tx) => {
      await lockLeaderSeats(tx, userId);
      const seats = await getSeatStatus(userId, tx);
      if (!seats.canAddMember) return { blocked: seats, member: null };
      const created = await tx.teamMember.create({ data: { team_id: teamId, name, email } });
      return { blocked: null, member: created };
    });
    if (result.blocked) {
      const s = result.blocked;
      res.status(402).json(
        s.licenseActive
          ? { error: `Your license covers ${s.allowedMembers} team members. Add a paid seat to add another.`, code: 'SEAT_LIMIT', seats: s }
          : { error: 'Your free 90 days have ended. Start your license to add team members.', code: 'LICENSE_REQUIRED', seats: s }
      );
      return;
    }
    const member = result.member;
    res.status(201).json({ member });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to add member' });
  }
}

export async function archiveMember(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { memberId } = req.params;

    const member = await prisma.teamMember.findFirst({
      where: { id: memberId, team: { manager_id: req.user!.userId } },
    });
    if (!member) {
      res.status(404).json({ error: 'Member not found' });
      return;
    }

    const updated = await prisma.teamMember.update({
      where: { id: memberId },
      data: { archived_at: new Date() },
    });
    res.json({ member: updated });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to archive member' });
  }
}

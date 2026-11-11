import { Response } from 'express';
import { prisma } from '../lib/prisma.js';
import { AuthRequest } from '../types/index.js';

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

    // No team size cap. The locked pricing bills extra members; it never
    // blocks adding them. (UI shows a gentle note past 10.)
    const member = await prisma.teamMember.create({
      data: { team_id: teamId, name, email },
    });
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

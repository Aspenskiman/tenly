import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { getMyTeams, createTeam, updateTeam } from '../controllers/teamController.js';
import { addMember, archiveMember } from '../controllers/memberController.js';
import { logEntry, getMemberEntries, getTeamSummary } from '../controllers/entryController.js';

const router = Router();

const createTeamSchema = z.object({ name: z.string().min(1).max(100) });
const updateTeamSchema = z
  .object({
    name: z.string().min(1).max(100).optional(),
    managerId: z.string().uuid().optional(),
  })
  .strict();
const addMemberSchema = z.object({
  name: z.string().min(1).max(100),
  // Stored but never used: team members get no email, login or invite.
  email: z.string().email().optional(),
});
const logEntrySchema = z.object({
  score: z.number().int().min(1).max(10),
  notes: z.string().max(500).optional(),
  interaction_date: z.string().datetime().or(z.string().date()),
});

// Leader routes. A creator is also the leader of the teams they lead.
const leader = [requireAuth, requireRole('manager', 'creator')] as const;

router.get('/my', ...leader, getMyTeams);
router.post('/', ...leader, validate(createTeamSchema), createTeam);
router.patch('/:id', requireAuth, requireRole('creator'), validate(updateTeamSchema), updateTeam);
router.get('/:teamId/summary', ...leader, getTeamSummary);

// Members
router.post('/:teamId/members', ...leader, validate(addMemberSchema), addMember);
router.delete('/members/:memberId', ...leader, archiveMember);

// Entries (member-level: leaders only, and only for their own members)
router.post('/members/:memberId/entries', ...leader, validate(logEntrySchema), logEntry);
router.get('/members/:memberId/entries', ...leader, getMemberEntries);

export default router;

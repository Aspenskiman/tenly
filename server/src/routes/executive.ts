import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getAllTeams, getCompanyStats, getCompanyManagers } from '../controllers/teamController.js';
import { getCompanyOverview } from '../controllers/companyController.js';

const router = Router();

// Company roles only (executive = viewer, creator = admin). Leaders never
// see company-wide data. Every payload here is pre-aggregated or
// administrative; none carries member names, scores or notes.
router.get('/overview', requireAuth, requireRole('executive', 'creator'), getCompanyOverview);
router.get('/teams', requireAuth, requireRole('executive', 'creator'), getAllTeams);
router.get('/stats', requireAuth, requireRole('creator'), getCompanyStats);
router.get('/managers', requireAuth, requireRole('creator'), getCompanyManagers);

export default router;

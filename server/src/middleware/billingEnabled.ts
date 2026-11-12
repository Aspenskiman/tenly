import { Request, Response, NextFunction } from 'express';
import { isBillingEnabled } from '../lib/config.js';

// While billing is off (the free period), every checkout and payment route
// is unreachable. The code stays in place; only this gate changes.
export function requireBillingEnabled(_req: Request, res: Response, next: NextFunction): void {
  if (!isBillingEnabled()) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  next();
}

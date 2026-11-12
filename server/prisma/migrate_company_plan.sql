-- Run this AFTER 20260516000000_plan_enum_reconcile migration has been applied.
-- Migrates any COMPANY plan rows (old name) to GROWTH (new canonical name).
-- Safe to run multiple times (idempotent — no rows with plan='COMPANY' expected in production).
UPDATE "Company" SET plan = 'GROWTH', tier = 'growth' WHERE plan = 'COMPANY';

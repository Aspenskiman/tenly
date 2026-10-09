-- Pricing tier reconciliation — DDL only
-- ADD VALUE cannot share a transaction with DML that uses the new value.
-- The COMPANY→GROWTH data migration runs separately via migrate_company_plan.sql

-- Plan enum additions
ALTER TYPE "Plan" ADD VALUE IF NOT EXISTS 'GROWTH';
ALTER TYPE "Plan" ADD VALUE IF NOT EXISTS 'ENTERPRISE_PLUS';

-- Tier enum additions
ALTER TYPE "Tier" ADD VALUE IF NOT EXISTS 'growth';
ALTER TYPE "Tier" ADD VALUE IF NOT EXISTS 'enterprise_plus';

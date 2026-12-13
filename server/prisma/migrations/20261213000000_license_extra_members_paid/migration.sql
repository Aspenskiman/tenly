-- Additive only: paid extra-member seats on a leader's license.
ALTER TABLE "License" ADD COLUMN "extra_members_paid" INTEGER NOT NULL DEFAULT 0;

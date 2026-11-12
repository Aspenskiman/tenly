-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('trialing', 'active', 'past_due', 'canceled', 'incomplete');

-- CreateTable
CREATE TABLE "License" (
    "id" TEXT NOT NULL,
    "owner_user_id" TEXT NOT NULL,
    "paid_by_company_id" TEXT,
    "stripe_customer_id" TEXT,
    "stripe_subscription_id" TEXT,
    "stripe_item_base" TEXT,
    "stripe_item_extra_member" TEXT,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'trialing',
    "trial_started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "trial_ends_at" TIMESTAMP(3) NOT NULL,
    "included_members" INTEGER NOT NULL DEFAULT 5,
    "billing_exempt" BOOLEAN NOT NULL DEFAULT false,
    "current_period_end" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "License_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "License_owner_user_id_key" ON "License"("owner_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "License_stripe_subscription_id_key" ON "License"("stripe_subscription_id");

-- CreateIndex
CREATE INDEX "License_paid_by_company_id_idx" ON "License"("paid_by_company_id");

-- CreateIndex
CREATE INDEX "License_trial_ends_at_idx" ON "License"("trial_ends_at");

-- CreateIndex
CREATE INDEX "Company_stripe_subscription_id_idx" ON "Company"("stripe_subscription_id");

-- CreateIndex
CREATE INDEX "HappinessEntry_team_member_id_interaction_date_idx" ON "HappinessEntry"("team_member_id", "interaction_date");

-- CreateIndex
CREATE INDEX "HappinessEntry_logged_by_user_id_idx" ON "HappinessEntry"("logged_by_user_id");

-- CreateIndex
CREATE INDEX "Invite_company_id_idx" ON "Invite"("company_id");

-- CreateIndex
CREATE INDEX "Invite_team_id_idx" ON "Invite"("team_id");

-- CreateIndex
CREATE INDEX "Invite_email_team_id_idx" ON "Invite"("email", "team_id");

-- CreateIndex
CREATE INDEX "RefreshToken_user_id_idx" ON "RefreshToken"("user_id");

-- CreateIndex
CREATE INDEX "RefreshToken_expires_at_idx" ON "RefreshToken"("expires_at");

-- CreateIndex
CREATE INDEX "Team_company_id_idx" ON "Team"("company_id");

-- CreateIndex
CREATE INDEX "Team_manager_id_idx" ON "Team"("manager_id");

-- CreateIndex
CREATE INDEX "TeamMember_team_id_archived_at_idx" ON "TeamMember"("team_id", "archived_at");

-- CreateIndex
CREATE INDEX "User_company_id_idx" ON "User"("company_id");

-- AddForeignKey
ALTER TABLE "License" ADD CONSTRAINT "License_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "License" ADD CONSTRAINT "License_paid_by_company_id_fkey" FOREIGN KEY ("paid_by_company_id") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;


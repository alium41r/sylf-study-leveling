-- Resources is open only to accounts an administrator has approved. Every account, existing and new, starts PENDING. Additive only.
ALTER TABLE "User" ADD COLUMN "resourcesAccess" TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE "User" ADD CONSTRAINT user_resources_access_values CHECK ("resourcesAccess" IN ('PENDING','APPROVED','REVOKED'));

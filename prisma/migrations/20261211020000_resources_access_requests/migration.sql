-- Students can ask for Resources: REQUESTED joins PENDING, APPROVED and REVOKED, and the time of the request is kept so the
-- administrator's list shows who has waited longest. Additive only; existing values stay valid.
ALTER TABLE "User" DROP CONSTRAINT IF EXISTS user_resources_access_values;
ALTER TABLE "User" ADD CONSTRAINT user_resources_access_values CHECK ("resourcesAccess" IN ('PENDING','REQUESTED','APPROVED','REVOKED'));
ALTER TABLE "User" ADD COLUMN "resourcesRequestedAt" TIMESTAMP(3);
CREATE INDEX "User_resourcesAccess_resourcesRequestedAt_idx" ON "User" ("resourcesAccess", "resourcesRequestedAt");

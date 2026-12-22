-- Sylf World: a saved home island per scholar, with earlier copies kept for recovery.
-- Server-only tables: the application connects as the owner. Row level security is on with no policies, and the client
-- roles have no grants.
--
-- Rollback: DROP TABLE "WorldIslandVersion"; DROP TABLE "WorldIsland";

CREATE TABLE IF NOT EXISTS "WorldIsland" (
    "id" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "generator" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "bytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WorldIsland_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "WorldIsland_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "WorldIslandVersion" (
    "id" TEXT NOT NULL,
    "islandId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WorldIslandVersion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "WorldIslandVersion_islandId_fkey" FOREIGN KEY ("islandId") REFERENCES "WorldIsland"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "WorldIsland_userId_key" ON "WorldIsland"("userId");
CREATE INDEX IF NOT EXISTS "WorldIslandVersion_islandId_createdAt_idx" ON "WorldIslandVersion"("islandId", "createdAt");

ALTER TABLE "WorldIsland" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WorldIslandVersion" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON "WorldIsland", "WorldIslandVersion" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON "WorldIsland", "WorldIslandVersion" FROM authenticated;
  END IF;
END $$;

-- My library: a student's own folders, names and pins over the Resources work they have done (ink and worksheets).
CREATE TABLE "ResourceLibraryFolder" (
    "id" UUID NOT NULL,
    "userId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResourceLibraryFolder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ResourceLibraryItem" (
    "id" UUID NOT NULL,
    "userId" INTEGER NOT NULL,
    "documentKey" TEXT NOT NULL,
    "title" TEXT,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "folderId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResourceLibraryItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ResourceLibraryFolder_userId_name_key" ON "ResourceLibraryFolder"("userId", "name");
CREATE UNIQUE INDEX "ResourceLibraryItem_userId_documentKey_key" ON "ResourceLibraryItem"("userId", "documentKey");
CREATE INDEX "ResourceLibraryItem_folderId_idx" ON "ResourceLibraryItem"("folderId");

ALTER TABLE "ResourceLibraryFolder" ADD CONSTRAINT "ResourceLibraryFolder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ResourceLibraryItem" ADD CONSTRAINT "ResourceLibraryItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ResourceLibraryItem" ADD CONSTRAINT "ResourceLibraryItem_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "ResourceLibraryFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "ResourceLibraryFolder" ADD CONSTRAINT resource_library_folder_values CHECK (length("name") BETWEEN 1 AND 40 AND "position" >= 0);
ALTER TABLE "ResourceLibraryItem" ADD CONSTRAINT resource_library_item_values CHECK (
  "documentKey" ~ '^(pdf:[0-9a-f]{64}|worksheet:[0-9a-z-]{1,64})$' AND ("title" IS NULL OR length("title") BETWEEN 1 AND 120)
);

ALTER TABLE "ResourceLibraryFolder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ResourceLibraryItem" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON "ResourceLibraryFolder", "ResourceLibraryItem" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON "ResourceLibraryFolder", "ResourceLibraryItem" FROM authenticated;
  END IF;
END $$;

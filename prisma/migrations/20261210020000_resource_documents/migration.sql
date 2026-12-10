-- Resources: the library's documents (PDFs in the private R2 bucket, keyed by SHA-256) and a log of each student opening one. Additive only.
-- CreateTable
CREATE TABLE "ResourceDocument" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "title" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "pageCount" INTEGER,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResourceDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResourceFileOpen" (
    "id" UUID NOT NULL,
    "userId" INTEGER NOT NULL,
    "documentId" UUID NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResourceFileOpen_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ResourceDocument_sha256_key" ON "ResourceDocument"("sha256");

-- CreateIndex
CREATE INDEX "ResourceDocument_status_kind_idx" ON "ResourceDocument"("status", "kind");

-- CreateIndex
CREATE INDEX "ResourceFileOpen_userId_openedAt_idx" ON "ResourceFileOpen"("userId", "openedAt");

-- CreateIndex
CREATE INDEX "ResourceFileOpen_documentId_idx" ON "ResourceFileOpen"("documentId");

-- AddForeignKey
ALTER TABLE "ResourceFileOpen" ADD CONSTRAINT "ResourceFileOpen_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceFileOpen" ADD CONSTRAINT "ResourceFileOpen_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "ResourceDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Sane values: the kinds and states the app knows, a real SHA-256, and a PDF of at most 200 MiB.
ALTER TABLE "ResourceDocument" ADD CONSTRAINT resource_document_values CHECK (
  "kind" IN ('PAST_PAPER','TOPICAL','NOTE')
  AND "status" IN ('DRAFT','PUBLISHED')
  AND "sha256" ~ '^[0-9a-f]{64}$'
  AND "bytes" BETWEEN 1 AND 209715200
  AND ("pageCount" IS NULL OR "pageCount" BETWEEN 1 AND 1000)
  AND ("status" <> 'PUBLISHED' OR "publishedAt" IS NOT NULL)
);

-- Only the server reads and writes these; the browser never talks to them directly.
ALTER TABLE "ResourceDocument" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ResourceFileOpen" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
   REVOKE ALL ON "ResourceDocument" FROM anon; REVOKE ALL ON "ResourceFileOpen" FROM anon;
 END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
   REVOKE ALL ON "ResourceDocument" FROM authenticated; REVOKE ALL ON "ResourceFileOpen" FROM authenticated;
 END IF;
END $$;

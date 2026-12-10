-- Resources: a student's ink on a document, one page at a time, as Yjs updates in the sylf-pdf/1 page format. Additive only.

-- CreateTable
CREATE TABLE "ResourceAnnotation" (
    "id" UUID NOT NULL,
    "userId" INTEGER NOT NULL,
    "documentKey" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "update" BYTEA NOT NULL,
    "bytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResourceAnnotation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ResourceAnnotation_userId_documentKey_page_idx" ON "ResourceAnnotation"("userId", "documentKey", "page");

-- AddForeignKey
ALTER TABLE "ResourceAnnotation" ADD CONSTRAINT "ResourceAnnotation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Sane bounds: the key shapes lib/resources/annotation-keys.ts accepts, a real page, and an update that is not empty.
ALTER TABLE "ResourceAnnotation" ADD CONSTRAINT resource_annotation_bounds CHECK (
  "documentKey" ~ '^(pdf:[0-9a-f]{64}|worksheet:[0-9a-z-]{1,64})$'
  AND "page" BETWEEN 0 AND 999
  AND "bytes" BETWEEN 1 AND 16777216
  AND octet_length("update") = "bytes"
);

-- Only the server reads and writes ink; the browser never talks to this table directly.
ALTER TABLE "ResourceAnnotation" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON "ResourceAnnotation" FROM anon; END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON "ResourceAnnotation" FROM authenticated; END IF;
END $$;

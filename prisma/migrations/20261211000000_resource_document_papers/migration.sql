-- Resources: what each library document is (subject, session, year, paper, variant, file type), so papers can be browsed and paired. Additive only; the table is empty when this runs.
-- AlterTable
ALTER TABLE "ResourceDocument" ADD COLUMN     "component" TEXT,
ADD COLUMN     "fileType" TEXT,
ADD COLUMN     "session" TEXT,
ADD COLUMN     "sourceName" TEXT,
ADD COLUMN     "subjectCode" TEXT,
ADD COLUMN     "variant" TEXT,
ADD COLUMN     "year" INTEGER;

-- CreateIndex
CREATE INDEX "ResourceDocument_kind_subjectCode_year_idx" ON "ResourceDocument"("kind", "subjectCode", "year");


-- Sane values. A past paper always names its subject, session, year and file type; topicals and notes may carry a subject only.
ALTER TABLE "ResourceDocument" ADD CONSTRAINT resource_document_paper_values CHECK (
  ("subjectCode" IS NULL OR "subjectCode" ~ '^[0-9]{4}$')
  AND ("session" IS NULL OR "session" IN ('m','s','w'))
  AND ("year" IS NULL OR "year" BETWEEN 2000 AND 2100)
  AND ("component" IS NULL OR "component" ~ '^[0-9]$')
  AND ("variant" IS NULL OR "variant" ~ '^[0-9]$')
  AND ("fileType" IS NULL OR "fileType" ~ '^[a-z]{2}$')
  AND ("sourceName" IS NULL OR length("sourceName") BETWEEN 1 AND 255)
  AND ("kind" <> 'PAST_PAPER' OR ("subjectCode" IS NOT NULL AND "session" IS NOT NULL AND "year" IS NOT NULL AND "fileType" IS NOT NULL))
);

-- One file per past paper: 9231_s21_qp_12 can exist once. NULLS NOT DISTINCT so session-wide files (examiner reports,
-- grade thresholds), which have no paper or variant, are also one per session.
CREATE UNIQUE INDEX "ResourceDocument_past_paper_key" ON "ResourceDocument"("subjectCode", "year", "session", "component", "variant", "fileType") NULLS NOT DISTINCT WHERE "kind" = 'PAST_PAPER';

-- Resources: the question bank (questions and parts found in past papers, with their syllabus identity), students' generated
-- worksheets and their self-marked attempts. Additive only. Private like the rest of Resources: RLS on, no client grants;
-- the app reaches these tables only through its server, behind requireResourcesAccess and ownership checks.

-- CreateTable
CREATE TABLE "ResourceQuestion" (
    "id" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "markSchemeId" UUID,
    "subjectCode" TEXT NOT NULL,
    "component" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "session" TEXT NOT NULL,
    "variant" TEXT,
    "number" INTEGER NOT NULL,
    "marks" INTEGER NOT NULL,
    "regions" JSONB NOT NULL,
    "text" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PROPOSED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResourceQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResourceQuestionPart" (
    "id" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "subjectCode" TEXT NOT NULL,
    "component" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "marks" INTEGER NOT NULL,
    "regions" JSONB NOT NULL,
    "context" JSONB NOT NULL,
    "schemeRegions" JSONB NOT NULL,
    "text" TEXT NOT NULL,
    "chapterId" TEXT,
    "subtopicId" TEXT,
    "conceptIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "difficulty" DOUBLE PRECISION,
    "band" INTEGER,
    "familyId" TEXT,
    "standalone" BOOLEAN NOT NULL DEFAULT false,
    "tagSource" TEXT,
    "tagConfidence" DOUBLE PRECISION,
    "tagModel" TEXT,
    "taggedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'PROPOSED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResourceQuestionPart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResourceWorksheet" (
    "id" UUID NOT NULL,
    "userId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "subjectCode" TEXT NOT NULL,
    "request" JSONB NOT NULL,
    "origin" TEXT NOT NULL DEFAULT 'builder',
    "seed" INTEGER NOT NULL,
    "items" JSONB NOT NULL,
    "template" TEXT NOT NULL,
    "generatorVersion" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResourceWorksheet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResourceQuestionAttempt" (
    "id" UUID NOT NULL,
    "userId" INTEGER NOT NULL,
    "partId" UUID NOT NULL,
    "worksheetId" UUID,
    "marks" INTEGER NOT NULL,
    "maxMarks" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResourceQuestionAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ResourceQuestion_subjectCode_component_year_idx" ON "ResourceQuestion"("subjectCode", "component", "year");

-- CreateIndex
CREATE UNIQUE INDEX "ResourceQuestion_documentId_number_key" ON "ResourceQuestion"("documentId", "number");

-- CreateIndex
CREATE INDEX "ResourceQuestionPart_subjectCode_component_status_idx" ON "ResourceQuestionPart"("subjectCode", "component", "status");

-- CreateIndex
CREATE INDEX "ResourceQuestionPart_chapterId_idx" ON "ResourceQuestionPart"("chapterId");

-- CreateIndex
CREATE INDEX "ResourceQuestionPart_familyId_idx" ON "ResourceQuestionPart"("familyId");

-- CreateIndex
CREATE UNIQUE INDEX "ResourceQuestionPart_questionId_label_key" ON "ResourceQuestionPart"("questionId", "label");

-- CreateIndex
CREATE INDEX "ResourceWorksheet_userId_createdAt_idx" ON "ResourceWorksheet"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ResourceQuestionAttempt_userId_createdAt_idx" ON "ResourceQuestionAttempt"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ResourceQuestionAttempt_partId_idx" ON "ResourceQuestionAttempt"("partId");

-- AddForeignKey
ALTER TABLE "ResourceQuestion" ADD CONSTRAINT "ResourceQuestion_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "ResourceDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceQuestion" ADD CONSTRAINT "ResourceQuestion_markSchemeId_fkey" FOREIGN KEY ("markSchemeId") REFERENCES "ResourceDocument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceQuestionPart" ADD CONSTRAINT "ResourceQuestionPart_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "ResourceQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceWorksheet" ADD CONSTRAINT "ResourceWorksheet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceQuestionAttempt" ADD CONSTRAINT "ResourceQuestionAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceQuestionAttempt" ADD CONSTRAINT "ResourceQuestionAttempt_partId_fkey" FOREIGN KEY ("partId") REFERENCES "ResourceQuestionPart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceQuestionAttempt" ADD CONSTRAINT "ResourceQuestionAttempt_worksheetId_fkey" FOREIGN KEY ("worksheetId") REFERENCES "ResourceWorksheet"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Sane values.
ALTER TABLE "ResourceQuestion" ADD CONSTRAINT resource_question_values CHECK (
  "subjectCode" ~ '^[0-9]{4}$' AND "component" ~ '^[0-9]$' AND "session" IN ('m','s','w') AND "year" BETWEEN 2000 AND 2100
  AND "number" BETWEEN 1 AND 99 AND "marks" BETWEEN 0 AND 200 AND "status" IN ('PROPOSED','CONFIRMED','REJECTED')
);
ALTER TABLE "ResourceQuestionPart" ADD CONSTRAINT resource_question_part_values CHECK (
  "subjectCode" ~ '^[0-9]{4}$' AND "component" ~ '^[0-9]$' AND length("label") BETWEEN 1 AND 24 AND "marks" BETWEEN 0 AND 100
  AND ("difficulty" IS NULL OR "difficulty" BETWEEN 0 AND 1) AND ("band" IS NULL OR "band" BETWEEN 1 AND 4)
  AND ("tagConfidence" IS NULL OR "tagConfidence" BETWEEN 0 AND 1)
  AND "status" IN ('PROPOSED','CONFIRMED','REJECTED') AND cardinality("conceptIds") <= 8 AND cardinality("skills") <= 8
);
ALTER TABLE "ResourceWorksheet" ADD CONSTRAINT resource_worksheet_values CHECK (
  length("title") BETWEEN 1 AND 160 AND "subjectCode" ~ '^[0-9]{4}$' AND "origin" IN ('builder','sylvie')
  AND "template" IN ('questions','questions-then-answers','question-answer') AND jsonb_typeof("items") = 'array'
  AND jsonb_array_length("items") BETWEEN 1 AND 120
);
ALTER TABLE "ResourceQuestionAttempt" ADD CONSTRAINT resource_question_attempt_values CHECK (
  "maxMarks" BETWEEN 1 AND 100 AND "marks" BETWEEN 0 AND "maxMarks"
);

-- Concept lookups for the worksheet pool.
CREATE INDEX "ResourceQuestionPart_conceptIds_idx" ON "ResourceQuestionPart" USING GIN ("conceptIds");

ALTER TABLE "ResourceQuestion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ResourceQuestionPart" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ResourceWorksheet" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ResourceQuestionAttempt" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON "ResourceQuestion", "ResourceQuestionPart", "ResourceWorksheet", "ResourceQuestionAttempt" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON "ResourceQuestion", "ResourceQuestionPart", "ResourceWorksheet", "ResourceQuestionAttempt" FROM authenticated;
  END IF;
END $$;

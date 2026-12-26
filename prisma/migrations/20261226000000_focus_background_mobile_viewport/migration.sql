-- ============================================================================
-- Focus Timer Backdrops: Desktop & Mobile Viewport Separation
-- ============================================================================
-- 1. Adds viewport ('desktop' | 'mobile') to FocusBackground and UserFocusBackground.
-- 2. Adds independent mobile viewport preference columns to User.
-- 3. Adds FKs, indexes, and mutual-exclusivity CHECK constraints for mobile slot.
-- 4. Updates BEFORE DELETE trigger to reset both desktop and mobile selections
--    atomically when an official or custom backdrop is deleted.
-- ============================================================================

-- ── 1. Add viewport columns to FocusBackground & UserFocusBackground ─────────
ALTER TABLE public."FocusBackground"
  ADD COLUMN IF NOT EXISTS "viewport" TEXT NOT NULL DEFAULT 'desktop';

ALTER TABLE public."UserFocusBackground"
  ADD COLUMN IF NOT EXISTS "viewport" TEXT NOT NULL DEFAULT 'desktop';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'FocusBackground_viewport_check'
  ) THEN
    ALTER TABLE public."FocusBackground"
      ADD CONSTRAINT "FocusBackground_viewport_check"
      CHECK ("viewport" IN ('desktop', 'mobile'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'UserFocusBackground_viewport_check'
  ) THEN
    ALTER TABLE public."UserFocusBackground"
      ADD CONSTRAINT "UserFocusBackground_viewport_check"
      CHECK ("viewport" IN ('desktop', 'mobile'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "FocusBackground_categoryId_viewport_sortOrder_idx"
  ON public."FocusBackground"("categoryId", "viewport", "sortOrder");

CREATE INDEX IF NOT EXISTS "UserFocusBackground_userId_viewport_createdAt_idx"
  ON public."UserFocusBackground"("userId", "viewport", "createdAt");

-- ── 2. Add mobile preference columns to User ─────────────────────────────────
ALTER TABLE public."User"
  ADD COLUMN IF NOT EXISTS "mobileFocusBackgroundSource" TEXT NOT NULL DEFAULT 'classic';
ALTER TABLE public."User"
  ADD COLUMN IF NOT EXISTS "selectedMobileFocusBackgroundId" INTEGER;
ALTER TABLE public."User"
  ADD COLUMN IF NOT EXISTS "selectedMobileCustomBackgroundId" INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'User_selectedMobileFocusBackgroundId_fkey'
  ) THEN
    ALTER TABLE public."User"
      ADD CONSTRAINT "User_selectedMobileFocusBackgroundId_fkey"
      FOREIGN KEY ("selectedMobileFocusBackgroundId")
      REFERENCES public."FocusBackground"("id")
      ON DELETE SET NULL
      ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'User_selectedMobileCustomBackgroundId_fkey'
  ) THEN
    ALTER TABLE public."User"
      ADD CONSTRAINT "User_selectedMobileCustomBackgroundId_fkey"
      FOREIGN KEY ("selectedMobileCustomBackgroundId")
      REFERENCES public."UserFocusBackground"("id")
      ON DELETE SET NULL
      ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'User_mobileFocusBackgroundSource_check'
  ) THEN
    ALTER TABLE public."User"
      ADD CONSTRAINT "User_mobileFocusBackgroundSource_check"
      CHECK ("mobileFocusBackgroundSource" IN ('classic', 'official', 'custom'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'User_mobileFocusBackground_mutual_exclusivity_check'
  ) THEN
    ALTER TABLE public."User"
      ADD CONSTRAINT "User_mobileFocusBackground_mutual_exclusivity_check"
      CHECK (
        ("mobileFocusBackgroundSource" = 'classic' AND "selectedMobileFocusBackgroundId" IS NULL AND "selectedMobileCustomBackgroundId" IS NULL) OR
        ("mobileFocusBackgroundSource" = 'official' AND "selectedMobileFocusBackgroundId" IS NOT NULL AND "selectedMobileCustomBackgroundId" IS NULL) OR
        ("mobileFocusBackgroundSource" = 'custom' AND "selectedMobileCustomBackgroundId" IS NOT NULL AND "selectedMobileFocusBackgroundId" IS NULL)
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "User_selectedMobileFocusBackgroundId_idx"
  ON public."User"("selectedMobileFocusBackgroundId");
CREATE INDEX IF NOT EXISTS "User_selectedMobileCustomBackgroundId_idx"
  ON public."User"("selectedMobileCustomBackgroundId");
CREATE INDEX IF NOT EXISTS "User_mobileFocusBackgroundSource_idx"
  ON public."User"("mobileFocusBackgroundSource");

-- ── 3. Update Self-Healing Deletion Trigger for Desktop + Mobile Slots ───────
CREATE OR REPLACE FUNCTION public.handle_focus_background_deletion()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_TABLE_NAME = 'FocusBackground' THEN
    UPDATE public."User"
    SET "focusBackgroundSource" = 'classic',
        "selectedFocusBackgroundId" = NULL,
        "selectedCustomBackgroundId" = NULL,
        "focusBackgroundPreferenceVersion" = "focusBackgroundPreferenceVersion" + 1
    WHERE "selectedFocusBackgroundId" = OLD.id;

    UPDATE public."User"
    SET "mobileFocusBackgroundSource" = 'classic',
        "selectedMobileFocusBackgroundId" = NULL,
        "selectedMobileCustomBackgroundId" = NULL,
        "focusBackgroundPreferenceVersion" = "focusBackgroundPreferenceVersion" + 1
    WHERE "selectedMobileFocusBackgroundId" = OLD.id;
  ELSIF TG_TABLE_NAME = 'UserFocusBackground' THEN
    UPDATE public."User"
    SET "focusBackgroundSource" = 'classic',
        "selectedFocusBackgroundId" = NULL,
        "selectedCustomBackgroundId" = NULL,
        "focusBackgroundPreferenceVersion" = "focusBackgroundPreferenceVersion" + 1
    WHERE "selectedCustomBackgroundId" = OLD.id;

    UPDATE public."User"
    SET "mobileFocusBackgroundSource" = 'classic',
        "selectedMobileFocusBackgroundId" = NULL,
        "selectedMobileCustomBackgroundId" = NULL,
        "focusBackgroundPreferenceVersion" = "focusBackgroundPreferenceVersion" + 1
    WHERE "selectedMobileCustomBackgroundId" = OLD.id;
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

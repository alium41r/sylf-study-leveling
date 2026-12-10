import type { LucideIcon } from "lucide-react";
import { Atom, BookOpenText, Code, Dna, FlaskConical, Layers, Pi, ScrollText, Sigma, WandSparkles } from "lucide-react";
import type { ResourceSectionId } from "@/lib/resources/catalog";

/** Each Resources section's mark. */
export const SECTION_ICONS: Record<ResourceSectionId, LucideIcon> = {
  topicals: Layers,
  "past-papers": ScrollText,
  notes: BookOpenText,
  "worksheet-generator": WandSparkles,
};

/** Each subject's mark, by syllabus code; a subject without one shows its section's. */
export const SUBJECT_ICONS: Record<string, LucideIcon> = {
  "9709": Pi,
  "9231": Sigma,
  "9702": Atom,
  "9701": FlaskConical,
  "9700": Dna,
  "9618": Code,
};

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { resourceSection, resourceSubject, resourcesHref, type ResourceSectionId } from "@/lib/resources/catalog";
import s from "../Resources.module.css";
import { SECTION_ICONS, SUBJECT_ICONS } from "./resource-icons";

/** One subject within a section, e.g. Past papers › Physics. The library is not filled yet, so it says what will appear here. */
export default function ResourceSubjectScreen({ sectionId, subjectSlug }: { sectionId: ResourceSectionId; subjectSlug: string }) {
  const section = resourceSection(sectionId);
  const subject = resourceSubject(subjectSlug);
  if (!section || !subject) return null;
  const Icon = SUBJECT_ICONS[subject.code] ?? SECTION_ICONS[section.id];
  const empty = section.tool
    ? `The worksheet generator for ${subject.name} opens once its question bank is ready.`
    : `No ${section.plural} for ${subject.name} yet. They appear here as they are published.`;
  return (
    <div className={s.root}>
      <nav className={s.trail} aria-label="Breadcrumb">
        <Link href={resourcesHref(section.id)} className={s.back}>
          <ArrowLeft size={16} aria-hidden="true" />
          {section.title}
        </Link>
      </nav>
      <header className={s.pageHeader}>
        <span className={s.icon} aria-hidden="true">
          <Icon size={22} />
        </span>
        <div className={s.heading}>
          <h1>{subject.name}</h1>
          <p className={s.subtitle}>
            <span className={s.code}>{subject.code}</span> Cambridge International {subject.level} · {section.title}
          </p>
        </div>
      </header>
      <section className={s.empty} aria-label={`${section.title} for ${subject.name}`}>
        <p>{empty}</p>
      </section>
    </div>
  );
}

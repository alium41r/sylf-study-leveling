import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { resourceSection, resourceSubject, resourcesHref, type ResourceSectionId } from "@/lib/resources/catalog";
import { subjectSyllabus } from "@/lib/resources/syllabus";
import s from "../Resources.module.css";
import ResourceDocumentList from "./ResourceDocumentList";
import ResourcePaperGrid from "./ResourcePaperGrid";
import { SECTION_ICONS, SUBJECT_ICONS } from "./resource-icons";
import WorksheetBuilder from "./WorksheetBuilder";

/** One subject within a section: its papers (Past papers), its published documents (Topicals, Notes), or what the generator will offer. */
export default function ResourceSubjectScreen({ sectionId, subjectSlug }: { sectionId: ResourceSectionId; subjectSlug: string }) {
  const section = resourceSection(sectionId);
  const subject = resourceSubject(subjectSlug);
  if (!section || !subject) return null;
  const Icon = SUBJECT_ICONS[subject.code] ?? SECTION_ICONS[section.id];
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
          <p className={s.subtitle} data-simple-text="secondary">
            <span className={s.code}>{subject.code}</span> Cambridge International {subject.level} · {section.title}
          </p>
        </div>
      </header>
      {section.tool && subjectSyllabus(subject.code) ? (
        <WorksheetBuilder subject={subject} />
      ) : section.tool ? (
        <section className={s.empty} aria-label={`${section.title} for ${subject.name}`}>
          <p data-simple-hide>The worksheet generator for {subject.name} opens once its question bank is ready.</p>
          <p data-simple-only>Coming soon</p>
        </section>
      ) : section.id === "past-papers" ? (
        <ResourcePaperGrid subject={subject} />
      ) : (
        <ResourceDocumentList section={section} subject={subject} />
      )}
    </div>
  );
}

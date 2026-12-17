import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { RESOURCE_SUBJECTS, resourceSection, resourcesHref, type ResourceSectionId } from "@/lib/resources/catalog";
import s from "../Resources.module.css";
import { SECTION_ICONS, SUBJECT_ICONS } from "./resource-icons";

/** One Resources section (Past papers, Topicals, ...): the subjects it covers, one squircle card each. */
export default function ResourceSectionScreen({ sectionId }: { sectionId: ResourceSectionId }) {
  const section = resourceSection(sectionId);
  if (!section) return null;
  return (
    <div className={s.root}>
      <nav className={s.trail} aria-label="Breadcrumb">
        <Link href={resourcesHref()} className={s.back}>
          <ArrowLeft size={16} aria-hidden="true" />
          Resources
        </Link>
      </nav>
      <header className={s.pageHeader}>
        <div className={s.heading}>
          <h1>{section.title}</h1>
          <p className={s.subtitle} data-simple-text="secondary">Cambridge International AS &amp; A Level · STEM</p>
        </div>
      </header>
      <ul className={s.subjectGrid} aria-label={`${section.title} subjects`}>
        {RESOURCE_SUBJECTS.map((subject) => {
          const Icon = SUBJECT_ICONS[subject.code] ?? SECTION_ICONS[section.id];
          return (
            <li key={subject.code} className={s.cell}>
              <Link href={resourcesHref(section.id, subject.slug)} className={`aloft-surface ${s.card} ${s.subjectCard}`} data-level="raised" data-subject={subject.code}>
                <span className={s.icon} aria-hidden="true">
                  <Icon size={22} />
                </span>
                <span className={s.text}>
                  <span className={s.title}>{subject.name}</span>
                  <span className={s.detail} data-simple-text="secondary">
                    <span className={s.code}>{subject.code}</span> {subject.level}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

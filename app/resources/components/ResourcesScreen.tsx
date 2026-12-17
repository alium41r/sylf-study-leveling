import Link from "next/link";
import { LibraryBig } from "lucide-react";
import { RESOURCE_SECTIONS, RESOURCE_SUBJECTS, myLibraryHref, resourcesHref } from "@/lib/resources/catalog";
import s from "../Resources.module.css";
import { SECTION_ICONS } from "./resource-icons";

/** Workspace Resources: one squircle card per kind of resource, each opening its subjects. */
export default function ResourcesScreen() {
  return (
    <div className={s.root}>
      <header className={s.pageHeader}>
        <h1>Resources</h1>
        <Link href={myLibraryHref()} className={s.libraryLink} data-resource="my-library">
          <LibraryBig size={16} aria-hidden="true" />
          My library
        </Link>
      </header>
      <ul className={s.grid} aria-label="Resources">
        {RESOURCE_SECTIONS.map(({ id, title, detail, tool }) => {
          const Icon = SECTION_ICONS[id];
          return (
            <li key={id} className={s.cell}>
              <Link href={resourcesHref(id)} className={`aloft-surface ${s.card}`} data-level="raised" data-resource={id}>
                <span className={s.icon} data-tool={tool ? "true" : undefined} aria-hidden="true">
                  <Icon size={22} />
                </span>
                <span className={s.text}>
                  <span className={s.title}>{title}</span>
                  <span className={s.detail} data-simple-text="secondary">{detail}</span>
                  <span className={s.count} data-simple-hide>{RESOURCE_SUBJECTS.length} subjects</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

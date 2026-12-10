import type { LucideIcon } from "lucide-react";
import { BookOpenText, Layers, ScrollText, WandSparkles } from "lucide-react";
import s from "../Resources.module.css";

interface ResourceKind {
  id: string;
  title: string;
  detail: string;
  icon: LucideIcon;
  /** A tool that makes something, rather than a collection to browse. */
  tool?: boolean;
}

const RESOURCES: readonly ResourceKind[] = [
  { id: "topicals", title: "Topicals", detail: "Questions sorted by topic.", icon: Layers },
  { id: "past-papers", title: "Past papers", detail: "Full papers from past exams.", icon: ScrollText },
  { id: "notes", title: "Notes", detail: "Revision notes for each subject.", icon: BookOpenText },
  { id: "worksheet-generator", title: "Worksheet generator", detail: "Build a worksheet from any topic.", icon: WandSparkles, tool: true },
];

/** Workspace Resources: one squircle card per kind of resource. The cards open nothing yet. */
export default function ResourcesScreen() {
  return (
    <div className={s.root}>
      <header className={s.pageHeader}>
        <h1>Resources</h1>
      </header>
      <ul className={s.grid} aria-label="Resources">
        {RESOURCES.map(({ id, title, detail, icon: Icon, tool }) => (
          <li key={id} className={`aloft-surface ${s.card}`} data-level="raised" data-resource={id}>
            <span className={s.icon} data-tool={tool ? "true" : undefined} aria-hidden="true">
              <Icon size={22} />
            </span>
            <span className={s.text}>
              <h2 className={s.title}>{title}</h2>
              <p className={s.detail}>{detail}</p>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

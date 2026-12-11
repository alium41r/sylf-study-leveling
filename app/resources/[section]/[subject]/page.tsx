import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { parseResourcesPath } from "@/lib/resources/catalog";
import ResourceSubjectScreen from "../../components/ResourceSubjectScreen";

type Params = Promise<{ section: string; subject: string }>;

async function route(params: Params) {
  const { section, subject } = await params;
  const parsed = parseResourcesPath(`/resources/${section}/${subject}`);
  return parsed?.view === "subject" ? parsed : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const parsed = await route(params);
  return { title: parsed ? `${parsed.subject.name} · ${parsed.section.title}` : "Resources" };
}

export default async function ResourceSubjectPage({ params }: { params: Params }) {
  const parsed = await route(params);
  if (!parsed) notFound();
  return <ResourceSubjectScreen sectionId={parsed.section.id} subjectSlug={parsed.subject.slug} />;
}

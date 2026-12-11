import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { paperSlug, parseResourcesPath } from "@/lib/resources/catalog";
import ResourcePaperScreen from "../../../components/ResourcePaperScreen";

type Params = Promise<{ section: string; subject: string; paper: string }>;

async function route(params: Params) {
  const { section, subject, paper } = await params;
  const parsed = parseResourcesPath(`/resources/${section}/${subject}/${paper}`);
  return parsed?.view === "paper" ? parsed : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const parsed = await route(params);
  return { title: parsed ? `Paper ${parsed.paper.component} · ${parsed.subject.name} · Past papers` : "Resources" };
}

export default async function ResourcePaperPage({ params }: { params: Params }) {
  const parsed = await route(params);
  if (!parsed) notFound();
  return <ResourcePaperScreen subjectSlug={parsed.subject.slug} paper={paperSlug(parsed.paper.component)} />;
}

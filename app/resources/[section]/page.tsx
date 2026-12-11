import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { resourceSection } from "@/lib/resources/catalog";
import ResourceSectionScreen from "../components/ResourceSectionScreen";

type Params = Promise<{ section: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const section = resourceSection((await params).section);
  return { title: section ? `${section.title} · Resources` : "Resources" };
}

export default async function ResourceSectionPage({ params }: { params: Params }) {
  const section = resourceSection((await params).section);
  if (!section) notFound();
  return <ResourceSectionScreen sectionId={section.id} />;
}

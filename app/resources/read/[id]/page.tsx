import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isDocumentId } from "@/lib/resources/papers";
import ResourceReaderScreen from "../../components/ResourceReaderScreen";

export const metadata: Metadata = { title: "Reader · Resources" };

export default async function ResourceReaderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isDocumentId(id)) notFound();
  return <ResourceReaderScreen documentId={id} />;
}

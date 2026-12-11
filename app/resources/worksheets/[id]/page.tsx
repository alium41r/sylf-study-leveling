import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isDocumentId } from "@/lib/resources/papers";
import WorksheetScreen from "../../components/WorksheetScreen";

export const metadata: Metadata = { title: "Worksheet · Resources" };

export default async function WorksheetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isDocumentId(id)) notFound();
  return <WorksheetScreen worksheetId={id} />;
}

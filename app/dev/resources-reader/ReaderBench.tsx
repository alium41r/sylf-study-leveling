"use client";
import { useState } from "react";
import { useAuth } from "@/app/components/AuthProvider";
import { Button } from "@/app/components/aloft/ui";
import Reader from "@/app/components/pdf-reader/Reader";
import { sha256Hex, type PdfInput } from "@/app/components/pdf-reader/pdf-engine";
import { pdfAnnotationKey } from "@/lib/resources/annotation-keys";

const MAX_BYTES = 200 * 1024 * 1024;

export default function ReaderBench() {
  const { user } = useAuth();
  const [doc, setDoc] = useState<{ pdf: PdfInput; key: string; title: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_BYTES) { setError("Choose a PDF under 200 MB."); return; }
    setError(null);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const hash = await sha256Hex(bytes);
    setDoc({ pdf: { key: `sha256:${hash}`, bytes: async () => bytes }, key: pdfAnnotationKey(hash), title: file.name.replace(/\.pdf$/i, "") });
  };
  if (!user) return <p style={{ padding: 24 }}>Sign in to try the reader.</p>;
  if (doc) return <div style={{ height: "100dvh" }}><Reader pdf={doc.pdf} annotationKey={doc.key} owner={String(user.id)} title={doc.title} onClose={() => setDoc(null)} /></div>;
  return (
    <main style={{ padding: 24, display: "grid", gap: 12, maxWidth: 480 }}>
      <h1 style={{ margin: 0 }}>Resources reader</h1>
      <p style={{ margin: 0 }}>Open a PDF from this device. Your ink is kept under the file&apos;s fingerprint, so opening the same file again shows it.</p>
      <label>
        <input type="file" accept="application/pdf" onChange={(e) => void open(e.target.files?.[0])} />
      </label>
      {error ? <p role="alert">{error}</p> : null}
      <Button variant="ghost" onClick={() => history.back()}>Back</Button>
    </main>
  );
}

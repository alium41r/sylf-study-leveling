"use client";
// A library document in the Resources reader. The file route checks access, counts the open and hands back a presigned URL
// that the reader streams from the private bucket; ink is kept under the file's fingerprint (`pdf:<sha256>`).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/app/components/AuthProvider";
import Reader from "@/app/components/pdf-reader/Reader";
import { apiFetch } from "@/lib/api-transport";
import s from "../Resources.module.css";

type Opened = { url: string; key: string; title: string };
type Load = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; doc: Opened };

const SHA_KEY = /^pdf:([0-9a-f]{64})$/;

export default function ResourceReaderScreen({ documentId }: { documentId: string }) {
  const { user } = useAuth();
  const router = useRouter();
  const [load, setLoad] = useState<Load>({ state: "loading" });

  useEffect(() => {
    let live = true;
    apiFetch(`/api/resources/documents/${encodeURIComponent(documentId)}/file`, { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as Partial<Opened> & { error?: string };
        if (!live) return;
        if (response.ok && body.url && body.key && SHA_KEY.test(body.key)) {
          setLoad({ state: "ready", doc: { url: body.url, key: body.key, title: body.title ?? "Document" } });
        } else if (response.status === 404) {
          setLoad({ state: "error", message: "This document is not available." });
        } else {
          setLoad({ state: "error", message: body.error ?? "The document could not be opened." });
        }
      })
      .catch(() => live && setLoad({ state: "error", message: "The document could not be opened. Check your connection and try again." }));
    return () => {
      live = false;
    };
  }, [documentId]);

  const close = () => (window.history.length > 1 ? router.back() : router.push("/resources"));

  if (load.state === "ready" && user) {
    const sha = SHA_KEY.exec(load.doc.key)![1];
    return (
      <div className={s.reader}>
        <Reader pdf={{ key: `sha256:${sha}`, url: load.doc.url }} annotationKey={load.doc.key} owner={String(user.id)} title={load.doc.title} onClose={close} />
      </div>
    );
  }
  return (
    <div className={s.root}>
      {load.state === "error" ? (
        <div className={s.empty} role="alert">
          <p>
            {load.message} <Link href="/resources" className={s.retry}>Back to Resources</Link>
          </p>
        </div>
      ) : (
        <p className={s.status} aria-live="polite">Opening…</p>
      )}
    </div>
  );
}

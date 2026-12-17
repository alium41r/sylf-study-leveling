"use client";
// What a signed-in student sees of Resources before an administrator approves them: one calm card to ask for access, then a
// note that the request is waiting. Nothing of the library loads here; every Resources API still answers 404 until approval.
import { useState } from "react";
import { Check, LibraryBig, Lock } from "lucide-react";
import { Button } from "@/app/components/aloft/ui";
import { useAuth } from "@/app/components/AuthProvider";
import { apiFetch } from "@/lib/api-transport";
import s from "../Resources.module.css";

export type RequestStatus = "pending" | "requested" | "revoked";

export default function ResourcesRequestScreen({ status: initial }: { status: RequestStatus }) {
  const { refreshStats } = useAuth();
  const [status, setStatus] = useState<RequestStatus>(initial);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(false);

  const request = async () => {
    setSending(true);
    setError(false);
    try {
      const response = await apiFetch("/api/resources/access", { method: "POST" });
      const body = (await response.json().catch(() => ({}))) as { status?: string };
      if (body.status === "approved") window.location.reload();
      else if (response.ok) setStatus("requested");
      else if (body.status === "revoked") setStatus("revoked");
      else setError(true);
      void refreshStats();
    } catch {
      setError(true);
    } finally {
      setSending(false);
    }
  };

  const Icon = status === "revoked" ? Lock : status === "requested" ? Check : LibraryBig;
  return (
    <div className={s.root}>
      <header className={s.pageHeader}>
        <h1>Resources</h1>
      </header>
      <section className={`aloft-surface ${s.requestCard}`} data-level="raised" aria-live="polite">
        <span className={s.icon} aria-hidden="true">
          <Icon size={22} />
        </span>
        {status === "pending" && (
          <>
            <h2>Past papers, notes and worksheets</h2>
            <p>Resources opens once your account is approved.</p>
            <Button variant="solid" onClick={request} disabled={sending}>{sending ? "Sending…" : "Request access"}</Button>
            {error && <p className={s.requestError} role="alert">That didn’t go through. Try again in a moment.</p>}
          </>
        )}
        {status === "requested" && (
          <>
            <h2>Request sent</h2>
            <p data-simple-text="secondary">You’ll have access as soon as it’s approved.</p>
          </>
        )}
        {status === "revoked" && (
          <>
            <h2>Not available</h2>
            <p>Resources isn’t available on this account.</p>
          </>
        )}
      </section>
    </div>
  );
}

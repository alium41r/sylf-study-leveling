"use client";

import { lazy, Suspense } from "react";
import Link from "next/link";
import { useAuth } from "@/app/components/AuthProvider";
import type { ToolProps } from "./contract";
import s from "./ToolFill.module.css";

// pdf.js and the reader come with this chunk; it is only fetched for people who can open Resources.
const FocusResources = lazy(() => import("@/app/focus/components/tools/ResourcesTool"));

function ShelfShimmer() {
  return (
    <div className={s.shelf} aria-hidden="true">
      <div className={s.readout} style={{ height: 36 }} />
      {Array.from({ length: 7 }, (_, i) => <div key={i} className={s.line} style={{ width: `${92 - (i % 3) * 14}%` }} />)}
    </div>
  );
}

const COPY: Record<string, string> = {
  pending: "Your request is waiting for approval. It will appear here as soon as it is approved.",
  requested: "Your request is waiting for approval. It will appear here as soon as it is approved.",
  revoked: "Your access to Resources was withdrawn. You can look at your request in settings.",
};

export default function ResourcesTool(_props: ToolProps) {
  const { user } = useAuth();
  if (!user) return null;
  if (user.resources !== "approved") {
    return (
      <div className={s.gate} data-owns-wheel="scroll">
        <h3>Resources is by invitation</h3>
        <p>{COPY[user.resources ?? ""] ?? "Past papers, topicals and worksheets are open to approved accounts."}</p>
        <Link href="/settings/resources-access" className={s.link}>Resources access</Link>
      </div>
    );
  }
  return (
    <div className={s.fill} data-owns-wheel="scroll">
      <Suspense fallback={<ShelfShimmer />}>
        <FocusResources />
      </Suspense>
    </div>
  );
}

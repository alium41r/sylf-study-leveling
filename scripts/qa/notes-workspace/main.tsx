/** Isolated QA entry: real shared UI, repository and transport; synthetic HTTP is supplied by Playwright. Never imported by production. */
// Must run before anything else can call fetch: the hand-testing network (only with ?fake in the address).
import "./fake-network";
import React, { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { NavigationProvider } from "@/mobile/src/adapters/navigation/NavigationContext";
import { ThemeProvider } from "@/app/components/ThemeProvider";
import { AuthProvider, useAuth } from "@/app/components/AuthProvider";
import { AloftProvider } from "@/app/components/aloft/AloftProvider";
import { GlobalSystemWrapper } from "@/app/components/GlobalSystemWrapper";
import { applyAppearance } from "@/scripts/qa/appearance";
import { SylfAppShell } from "@/app/components/SylfAppShell";
import DangerZone from "@/app/settings/account/DangerZone";
import { usePathname } from "@/mobile/src/adapters/navigation/next-navigation";
import NotesScreen from "@/app/notes/components/NotesScreen";
import { NotesLibrary } from "@/lib/notes/library";
import { exportNotes, importNotes } from "@/lib/notes/portable";
import { initialRichTextUpdate } from "@/lib/notes/blocknote-adapter";
import { retainedNotesRecovery } from "@/lib/notes/engine";
import { InkModel } from "@/lib/notes/ink";
import { PdfMarkup, pdfPageMaps } from "@/lib/notes/pdf";
import { inspectPdf, openPdf } from "@/lib/notes/pdf-reader";
import { exportAnnotatedPdf } from "@/lib/notes/pdf-export";
import { InkScene, liveOutline } from "@/lib/notes/reader";
import { PageBoxes } from "@/lib/notes/text-boxes";
import { renderDrivePdf, renderNotesPagePreview } from "@/lib/notes/drive-pdf";
import { IndexedDbNotesRepository } from "@/lib/notes/repository";
import { createNotesVault } from "@/lib/notes/vault";
import { NotesSession } from "@/lib/notes/session";
import { NotesSynchronizer } from "@/lib/notes/sync";
import { GoogleDriveTransport } from "@/lib/notes/drive-transport";
import * as Y from "yjs";
import "@/app/globals.css";
const qa = window as unknown as { qa: Record<string, unknown> };
qa.qa = {
  IndexedDbNotesRepository,
  createNotesVault,
  NotesSession,
  NotesSynchronizer,
  GoogleDriveTransport,
  PdfMarkup,
  pdfPageMaps,
  inspectPdf,
  openPdf,
  exportAnnotatedPdf,
  InkModel,
  InkScene,
  liveOutline,
  renderDrivePdf,
  renderNotesPagePreview,
  PageBoxes,
  Y,
  exportNotes,
  importNotes,
  retainedNotesRecovery,
  initialRichTextUpdate,
  applyAppearance,
};
const unlock = NotesLibrary.unlock;
const bootstrap = NotesLibrary.bootstrap;
NotesLibrary.bootstrap = async (...args) => {
  const lib = await bootstrap.apply(NotesLibrary, args);
  if (lib) qa.qa.library = lib;
  return lib;
};
NotesLibrary.unlock = async (...args) => {
  const lib = await unlock.apply(NotesLibrary, args);
  qa.qa.library = lib;
  return lib;
};
const put = IDBObjectStore.prototype.put,
  add = IDBObjectStore.prototype.add;
IDBObjectStore.prototype.put = function (...args) {
  if (qa.qa.quota && this.name === "journal")
    throw new DOMException("QA quota fault", "QuotaExceededError");
  return put.apply(this, args);
};
IDBObjectStore.prototype.add = function (...args) {
  if (qa.qa.quota && this.name === "journal")
    throw new DOMException("QA quota fault", "QuotaExceededError");
  return add.apply(this, args);
};
function Access() {
  const auth = useAuth(),
    path = usePathname();
  useEffect(() => {
    qa.qa.auth = auth;
  }, [auth]);
  return path === "/settings/account-danger" ? <DangerZone /> : <NotesScreen />;
}
createRoot(document.getElementById("root")!).render(
  <NavigationProvider initialPath="/notes">
    <AloftProvider>
    <ThemeProvider>
      <AuthProvider>
        <GlobalSystemWrapper>
          <SylfAppShell>
            <Access />
          </SylfAppShell>
        </GlobalSystemWrapper>
      </AuthProvider>
    </ThemeProvider>
    </AloftProvider>
  </NavigationProvider>
);

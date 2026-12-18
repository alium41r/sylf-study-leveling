"use client";

import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Copy, Download, Upload, X } from "lucide-react";
import {
  MOTION_DURATION,
  MOTION_SPRING,
  backdropVariants,
  bottomSheetVariants,
  fadeVariants,
  modalDialogVariants,
  tabContentVariants,
} from "@/lib/motion";
import {
  DEFAULT_SERVER_DSL_SAMPLE,
  buildServerInviteUrl,
  decodeServerInvite,
  exportServerToDsl,
  isOfficialSylfInviteInput,
  parseServerDsl,
  type DslToken,
  type DslTokenType,
  type StudyServer,
} from "@/lib/social-rooms";
import { buildRealInviteLink, classifyInviteInput } from "@/lib/social-rooms/server-client";
import styles from "./RoomsModals.module.css";

function subscribeMobileMedia(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mql = window.matchMedia("(max-width: 767px)");
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

function getMobileMediaSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(max-width: 767px)").matches;
}

const viewerZoomVariants = {
  initial: { opacity: 0, scale: 0.94 },
  animate: { opacity: 1, scale: 1, transition: MOTION_SPRING.modal },
  exit: {
    opacity: 0,
    scale: 0.96,
    pointerEvents: "none" as const,
    transition: { duration: MOTION_DURATION.micro, ease: "easeIn" as const },
  },
};

export interface MotionRoomsDialogProps {
  open?: boolean;
  onClose: () => void;
  labelledBy: string;
  className?: string;
  variant?: "default" | "viewer";
  children: React.ReactNode;
}

const subscribeNoop = () => () => {};

export function useIsMounted(): boolean {
  return useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );
}

export function getSocialRootCssVars(): React.CSSProperties {
  if (typeof document === "undefined") return {};
  const root = document.querySelector<HTMLElement>('[data-social-rooms-root="true"]');
  if (!root) return {};
  const vars: Record<string, string> = {};
  for (let i = 0; i < root.style.length; i++) {
    const prop = root.style[i];
    if (prop.startsWith("--")) {
      vars[prop] = root.style.getPropertyValue(prop);
    }
  }
  return vars as React.CSSProperties;
}

/**
 * Framer Motion modal shell with AnimatePresence, backdrop fade,
 * mobile bottom-sheet spring, desktop modal spring, and reduced-motion support.
 */
export function MotionRoomsDialog({
  open = true,
  onClose,
  labelledBy,
  className,
  variant = "default",
  children,
}: MotionRoomsDialogProps) {
  const isMounted = useIsMounted();
  const reducedMotion = useReducedMotion() ?? false;
  const isMobile = useSyncExternalStore(
    subscribeMobileMedia,
    getMobileMediaSnapshot,
    () => false
  );

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const dialogVariants = reducedMotion
    ? fadeVariants
    : variant === "viewer"
      ? viewerZoomVariants
      : isMobile
        ? bottomSheetVariants
        : modalDialogVariants;

  if (!isMounted) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="rooms-dialog-overlay"
          className={styles.overlay}
          style={getSocialRootCssVars()}
          initial="initial"
          animate="animate"
          exit="exit"
        >
          <motion.div
            className={styles.backdrop}
            variants={backdropVariants}
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={labelledBy}
            variants={dialogVariants}
            className={
              className
                ? `${styles.dialog} ${styles.motionDialog} ${className}`
                : `${styles.dialog} ${styles.motionDialog}`
            }
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.panel}>{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

export interface AloftTabOption<T extends string> {
  id: T;
  label: string;
}

export function AloftTabBar<T extends string>({
  tabs,
  activeTab,
  onChange,
  ariaLabel,
}: {
  tabs: ReadonlyArray<AloftTabOption<T>>;
  activeTab: T;
  onChange: (id: T) => void;
  ariaLabel: string;
}) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Partial<Record<T, HTMLButtonElement | null>>>({});
  const [marker, setMarker] = useState<{ left: number; width: number }>({
    left: 0,
    width: 0,
  });

  const measure = useCallback(() => {
    const btn = btnRefs.current[activeTab];
    if (!btn) return;
    setMarker({ left: btn.offsetLeft, width: btn.offsetWidth });
  }, [activeTab]);

  useLayoutEffect(() => {
    measure();
  }, [measure, tabs]);

  useEffect(() => {
    const bar = barRef.current;
    if (!bar || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(bar);
    return () => ro.disconnect();
  }, [measure]);

  return (
    <div ref={barRef} className={styles.tabBar} role="tablist" aria-label={ariaLabel}>
      {tabs.map((t) => {
        const active = t.id === activeTab;
        return (
          <button
            key={t.id}
            ref={(el) => {
              btnRefs.current[t.id] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            className={[
              styles.tabBtn,
              active ? styles.tabBtnActive : "",
              active && marker.width === 0 ? styles.tabBtnFallbackActive : "",
            ]
              .filter(Boolean)
              .join(" ")}
            onClick={() => onChange(t.id)}
          >
            {t.label}
          </button>
        );
      })}
      {marker.width > 0 && (
        <span
          aria-hidden="true"
          className={styles.tabMarker}
          style={{
            width: `${marker.width}px`,
            transform: `translateX(${marker.left}px)`,
          }}
        />
      )}
    </div>
  );
}

const TOKEN_CLASS: Record<DslTokenType, string | undefined> = {
  keyword: styles.tokKeyword,
  property: styles.tokProperty,
  string: styles.tokString,
  number: styles.tokNumber,
  punctuation: styles.tokPunctuation,
  comment: styles.tokComment,
  unknown: styles.tokUnknown,
  identifier: undefined,
  whitespace: undefined,
};

export type ServerModalTab = "fresh" | "code" | "join";

export interface ServerModalProps {
  open?: boolean;
  initialTab?: ServerModalTab;
  initialInvite?: string;
  canRejoinOfficialSylf?: boolean;
  onRejoinOfficialSylf?: () => void | Promise<void>;
  onClose: () => void;
  onCreateFresh: (name: string) => void | Promise<void | boolean>;
  onCreateFromDsl: (source: string) => void | Promise<void | boolean>;
  onJoinByInvite: (inviteInput: string) => void | Promise<void | boolean>;
}

const SERVER_TABS: ReadonlyArray<AloftTabOption<ServerModalTab>> = [
  { id: "fresh", label: "Start fresh" },
  { id: "code", label: "From code" },
  { id: "join", label: "Join" },
];

export function ServerModal({
  open = true,
  initialTab = "fresh",
  initialInvite = "",
  canRejoinOfficialSylf = false,
  onRejoinOfficialSylf,
  onClose,
  onCreateFresh,
  onCreateFromDsl,
  onJoinByInvite,
}: ServerModalProps) {
  const titleId = useId();

  return (
    <MotionRoomsDialog
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      className={styles.dialogMd}
    >
      <ServerModalBody
        key={open ? `open:${initialTab}:${initialInvite}` : "closed"}
        titleId={titleId}
        initialTab={initialTab}
        initialInvite={initialInvite}
        canRejoinOfficialSylf={canRejoinOfficialSylf}
        onRejoinOfficialSylf={onRejoinOfficialSylf}
        onClose={onClose}
        onCreateFresh={onCreateFresh}
        onCreateFromDsl={onCreateFromDsl}
        onJoinByInvite={onJoinByInvite}
      />
    </MotionRoomsDialog>
  );
}

function ServerModalBody({
  titleId,
  initialTab,
  initialInvite,
  canRejoinOfficialSylf,
  onRejoinOfficialSylf,
  onClose,
  onCreateFresh,
  onCreateFromDsl,
  onJoinByInvite,
}: {
  titleId: string;
  initialTab: ServerModalTab;
  initialInvite: string;
  canRejoinOfficialSylf: boolean;
  onRejoinOfficialSylf?: () => void | Promise<void>;
  onClose: () => void;
  onCreateFresh: (name: string) => void | Promise<void | boolean>;
  onCreateFromDsl: (source: string) => void | Promise<void | boolean>;
  onJoinByInvite: (inviteInput: string) => void | Promise<void | boolean>;
}) {
  const reducedMotion = useReducedMotion() ?? false;
  const freshInputId = useId();
  const joinInputId = useId();
  const codeInputId = useId();

  const [tab, setTab] = useState<ServerModalTab>(initialTab);
  const [freshName, setFreshName] = useState("");
  const [dslSource, setDslSource] = useState(DEFAULT_SERVER_DSL_SAMPLE);
  const [inviteInput, setInviteInput] = useState(initialInvite);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const highlightRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);

  const parsedDsl = useMemo(() => parseServerDsl(dslSource), [dslSource]);

  const dslLines = useMemo(() => {
    const lineCount = dslSource.split(/\r?\n/).length;
    const grouped: DslToken[][] = Array.from({ length: lineCount }, () => []);
    for (const tok of parsedDsl.tokens) {
      const idx = Math.max(0, Math.min(lineCount - 1, tok.line - 1));
      grouped[idx].push(tok);
    }
    return grouped;
  }, [dslSource, parsedDsl.tokens]);

  const errorLineSet = useMemo(() => {
    const set = new Set<number>();
    for (const d of parsedDsl.diagnostics) {
      if (d.severity === "error") set.add(d.line);
    }
    return set;
  }, [parsedDsl.diagnostics]);

  const channelCount = useMemo(
    () => parsedDsl.categories.reduce((sum, cat) => sum + cat.channels.length, 0),
    [parsedDsl.categories]
  );

  const inviteInfo = useMemo<
    | null
    | { kind: "official" }
    | { kind: "real"; code: string }
    | { kind: "legacy"; decoded: Extract<ReturnType<typeof decodeServerInvite>, { ok: true }> }
    | { kind: "error"; error: string }
  >(() => {
    if (!inviteInput.trim()) return null;
    if (isOfficialSylfInviteInput(inviteInput)) return { kind: "official" };
    const classified = classifyInviteInput(inviteInput);
    if (classified.kind === "real") return { kind: "real", code: classified.code };
    if (classified.kind === "legacy") {
      const decoded = decodeServerInvite(inviteInput);
      return decoded.ok
        ? { kind: "legacy", decoded }
        : { kind: "error", error: decoded.error };
    }
    return { kind: "error", error: "Invite codes are 8 letters and numbers." };
  }, [inviteInput]);

  const syncScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = ta.scrollTop;
      highlightRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  };

  const handleLoadFile = async (file: File) => {
    try {
      const text = await file.text();
      setDslSource(text);
      setSubmitError(null);
    } catch {
      setSubmitError("Could not read the selected file.");
    }
  };

  const canSubmitFresh = freshName.trim().length > 0 && !busy;
  const canSubmitCode = parsedDsl.ok && !busy;
  const canSubmitJoin = Boolean(inviteInfo && inviteInfo.kind !== "error") && !busy;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setSubmitError(null);

    if (tab === "fresh") {
      const trimmed = freshName.trim();
      if (!trimmed) return;
      setBusy(true);
      try {
        const res = await onCreateFresh(trimmed);
        if (res !== false) onClose();
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : "Could not create server.");
      } finally {
        setBusy(false);
      }
      return;
    }

    if (tab === "code") {
      if (!parsedDsl.ok) return;
      setBusy(true);
      try {
        const res = await onCreateFromDsl(dslSource);
        if (res !== false) onClose();
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : "Could not create server.");
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!inviteInfo || inviteInfo.kind === "error") return;
    setBusy(true);
    try {
      const res = await onJoinByInvite(inviteInput.trim());
      if (res !== false) onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Could not join server.");
    } finally {
      setBusy(false);
    }
  };

  return (
      <form onSubmit={handleSubmit}>
        <div className={styles.header}>
          <h2 id={titleId} className={styles.title}>
            {tab === "join" ? "Join a server" : "Create a server"}
          </h2>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <AloftTabBar
          tabs={SERVER_TABS}
          activeTab={tab}
          onChange={(next) => {
            setTab(next);
            setSubmitError(null);
          }}
          ariaLabel="Server creation mode"
        />

        <motion.div
          key={tab}
          variants={reducedMotion ? fadeVariants : tabContentVariants}
          initial="initial"
          animate="animate"
        >
        {tab === "fresh" && (
          <div className={styles.body} role="tabpanel">
            <p className={styles.helper}>Name it. You can change it later.</p>
            <div className={styles.field}>
              <label htmlFor={freshInputId} className={styles.label}>
                Server name
              </label>
              <input
                id={freshInputId}
                type="text"
                className={styles.input}
                placeholder="The crew"
                value={freshName}
                maxLength={60}
                onChange={(e) => setFreshName(e.target.value)}
                autoFocus
              />
            </div>
            {submitError && (
              <p className={styles.errorText} role="alert">
                {submitError}
              </p>
            )}
          </div>
        )}

        {tab === "code" && (
          <div className={styles.body} role="tabpanel">
            <div className={styles.dslEditor}>
              <div ref={gutterRef} className={styles.dslGutter} aria-hidden="true">
                {dslLines.map((_, idx) => {
                  const lineNum = idx + 1;
                  return (
                    <span
                      key={lineNum}
                      className={
                        errorLineSet.has(lineNum)
                          ? `${styles.dslLineNum} ${styles.dslLineNumErr}`
                          : styles.dslLineNum
                      }
                    >
                      {lineNum}
                    </span>
                  );
                })}
              </div>

              <div className={styles.dslStage}>
                <pre
                  ref={highlightRef}
                  className={styles.dslHighlight}
                  aria-hidden="true"
                >
                  {dslLines.map((tokens, idx) => {
                    const lineNum = idx + 1;
                    return (
                      <span
                        key={lineNum}
                        className={
                          errorLineSet.has(lineNum)
                            ? `${styles.dslLine} ${styles.dslLineError}`
                            : styles.dslLine
                        }
                      >
                        {tokens.length === 0
                          ? " "
                          : tokens.map((tok, tIdx) => {
                              const cls = TOKEN_CLASS[tok.type];
                              return cls ? (
                                <span key={tIdx} className={cls}>
                                  {tok.value}
                                </span>
                              ) : (
                                <React.Fragment key={tIdx}>{tok.value}</React.Fragment>
                              );
                            })}
                      </span>
                    );
                  })}
                </pre>

                <textarea
                  id={codeInputId}
                  ref={textareaRef}
                  aria-label="Server DSL code"
                  className={styles.dslTextarea}
                  value={dslSource}
                  placeholder={DEFAULT_SERVER_DSL_SAMPLE}
                  onChange={(e) => setDslSource(e.target.value)}
                  onScroll={syncScroll}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoComplete="off"
                  autoCorrect="off"
                  autoFocus
                />
              </div>
            </div>

            <div className={styles.dslMetaRow}>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} />
                Load file
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.sylf,.dsl,.conf,text/plain"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleLoadFile(file);
                  e.target.value = "";
                }}
              />

              {parsedDsl.ok && (
                <span className={styles.summaryBadge}>
                  {parsedDsl.roles.length}{" "}
                  {parsedDsl.roles.length === 1 ? "role" : "roles"} ·{" "}
                  {parsedDsl.categories.length}{" "}
                  {parsedDsl.categories.length === 1 ? "category" : "categories"} ·{" "}
                  {channelCount} {channelCount === 1 ? "channel" : "channels"}
                </span>
              )}
            </div>

            {parsedDsl.diagnostics.length > 0 && (
              <div className={styles.diagnosticsList} role="status">
                {parsedDsl.diagnostics.map((diag, i) => (
                  <div
                    key={`${diag.line}-${diag.column}-${i}`}
                    className={
                      diag.severity === "warning"
                        ? `${styles.diagnosticItem} ${styles.diagnosticWarn}`
                        : styles.diagnosticItem
                    }
                  >
                    Line {diag.line}: {diag.message}
                  </div>
                ))}
              </div>
            )}

            {submitError && (
              <p className={styles.errorText} role="alert">
                {submitError}
              </p>
            )}
          </div>
        )}

        {tab === "join" && (
          <div className={styles.body} role="tabpanel">
            {canRejoinOfficialSylf && onRejoinOfficialSylf && (
              <div
                className={styles.previewCard}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                  <span className={styles.previewTitle}>Sylf Official Server</span>
                  <span className={styles.previewMeta}>
                    Rejoin the official Sylf community server
                  </span>
                </div>
                <button
                  type="button"
                  className={styles.btnPrimary}
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await onRejoinOfficialSylf();
                      onClose();
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Rejoin
                </button>
              </div>
            )}
            <p className={styles.helper}>Paste the invite link someone sent you.</p>
            <div className={styles.field}>
              <label htmlFor={joinInputId} className={styles.label}>
                Invite link or code
              </label>
              <input
                id={joinInputId}
                type="text"
                className={`${styles.input} ${styles.inputMono}`}
                placeholder="ABCD2345 or https://sylf.app/social?invite=ABCD2345"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value)}
                autoFocus
              />
            </div>

            {inviteInfo?.kind === "error" && (
              <p className={styles.errorText} role="alert">
                {inviteInfo.error}
              </p>
            )}
            {inviteInfo?.kind === "real" && (
              <div className={styles.previewCard}>
                <span className={styles.previewTitle}>Join with code {inviteInfo.code}</span>
                <span className={styles.previewMeta}>
                  You&apos;ll join the live server and see its channels and members.
                </span>
              </div>
            )}
            {inviteInfo?.kind === "official" && (
              <div className={styles.previewCard}>
                <span className={styles.previewTitle}>Sylf Official Server</span>
                <span className={styles.previewMeta}>The official Sylf community server.</span>
              </div>
            )}
            {inviteInfo?.kind === "legacy" && (
              <div className={styles.previewCard}>
                <span className={styles.previewTitle}>{inviteInfo.decoded.server.name}</span>
                <span className={`${styles.previewMeta} tabular-nums`}>
                  Older blueprint code: this creates your own server with{" "}
                  {inviteInfo.decoded.server.categories.reduce(
                    (sum, cat) => sum + cat.channels.length,
                    0
                  )}{" "}
                  channels. Ask for a new invite link to join the live one.
                </span>
              </div>
            )}

            {submitError && (
              <p className={styles.errorText} role="alert">
                {submitError}
              </p>
            )}
          </div>
        )}
        </motion.div>

        <div className={styles.footer}>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={styles.btnPrimary}
            disabled={
              tab === "fresh"
                ? !canSubmitFresh
                : tab === "code"
                  ? !canSubmitCode
                  : !canSubmitJoin
            }
          >
            {tab === "join" ? "Continue" : "Create server"}
          </button>
        </div>
      </form>
  );
}

export interface InviteExportModalProps {
  open?: boolean;
  server: StudyServer;
  origin?: string;
  onClose: () => void;
}

export function InviteExportModal({
  open = true,
  server,
  origin,
  onClose,
}: InviteExportModalProps) {
  const titleId = useId();
  const linkInputId = useId();
  const [copiedKind, setCopiedKind] = useState<"link" | "invite" | "code" | null>(null);

  const inviteUrl = useMemo(() => {
    const resolvedOrigin =
      origin ??
      (typeof window !== "undefined" && window.location.origin
        ? window.location.origin
        : "https://sylf.app");
    return classifyInviteInput(server.inviteCode).kind === "real"
      ? buildRealInviteLink(resolvedOrigin, server.inviteCode)
      : buildServerInviteUrl(server.inviteCode, resolvedOrigin);
  }, [server.inviteCode, origin]);

  const isRealInvite = classifyInviteInput(server.inviteCode).kind === "real";
  const dslCode = useMemo(() => exportServerToDsl(server), [server]);

  useEffect(() => {
    if (!copiedKind) return;
    const timer = window.setTimeout(() => setCopiedKind(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copiedKind]);

  const copyText = async (text: string, kind: "link" | "invite" | "code") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKind(kind);
    } catch {
      setCopiedKind(null);
    }
  };

  const downloadDsl = () => {
    const slug =
      server.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "server";
    const blob = new Blob([dslCode], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${slug}.sylf`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <MotionRoomsDialog
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      className={styles.dialogMd}
    >
      <div className={styles.header}>
        <h2 id={titleId} className={styles.title}>
          Invite &amp; export · {server.name}
        </h2>
        <button
          type="button"
          className={styles.closeBtn}
          onClick={onClose}
          aria-label="Close"
        >
          <X size={18} />
        </button>
      </div>

      <div className={styles.body}>
        <div className={styles.field}>
          <label htmlFor={linkInputId} className={styles.label}>
            Invite link
          </label>
          <div className={styles.copyRow}>
            <input
              id={linkInputId}
              type="text"
              readOnly
              className={`${styles.input} ${styles.inputMono}`}
              value={inviteUrl}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button
              type="button"
              className={styles.btnPrimary}
              onClick={() => void copyText(inviteUrl, "link")}
            >
              {copiedKind === "link" ? <Check size={14} /> : <Copy size={14} />}
              {copiedKind === "link" ? "Copied" : "Copy"}
            </button>
          </div>
        </div>

        {isRealInvite && (
          <div className={styles.field}>
            <span className={styles.label}>Invite code</span>
            <div className={styles.copyRow}>
              <input
                type="text"
                readOnly
                aria-label="Invite code"
                className={`${styles.input} ${styles.inputMono}`}
                value={server.inviteCode}
                onFocus={(e) => e.currentTarget.select()}
              />
              <button
                type="button"
                className={styles.btnPrimary}
                onClick={() => void copyText(server.inviteCode, "invite")}
              >
                {copiedKind === "invite" ? <Check size={14} /> : <Copy size={14} />}
                {copiedKind === "invite" ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        )}

        <div className={styles.field}>
          <div className={styles.labelRow}>
            <span className={styles.label}>Server DSL (.sylf)</span>
            <div className={styles.copyRow}>
              <button
                type="button"
                className={styles.btnGhostSmall}
                onClick={() => void copyText(dslCode, "code")}
              >
                {copiedKind === "code" ? <Check size={13} /> : <Copy size={13} />}
                {copiedKind === "code" ? "Copied" : "Copy code"}
              </button>
              <button
                type="button"
                className={styles.btnGhostSmall}
                onClick={downloadDsl}
              >
                <Download size={13} />
                Download .sylf
              </button>
            </div>
          </div>
          <pre className={styles.codeBox}>{dslCode}</pre>
        </div>
      </div>

      <div className={styles.footer}>
        <button
          type="button"
          className={styles.btnSecondary}
          onClick={onClose}
          autoFocus
        >
          Done
        </button>
      </div>
    </MotionRoomsDialog>
  );
}
